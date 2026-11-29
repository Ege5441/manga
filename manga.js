import {randomBytes} from 'node:crypto';
import {del,put} from '../lib/blob.js';
import {authorized,ready,sameOrigin,sessionCookie,validLogin} from '../lib/session.js';
import {blocked,clientIp,fail,success} from '../lib/ratelimit.js';
import {
  catalog,deleteChapter,deleteSeries,glossary,imageBlobs,invalidate,manifest,
  allSeriesMeta,saveGlossary,saveManifest,saveSeriesMeta,seriesMeta
} from '../lib/store.js';
import {chapterId,cleanMeta,cleanTerms,idPattern,seriesKey,visibilities} from '../lib/validate.js';

const imageTypes=new Set(['image/webp','image/png','image/jpeg','image/gif','image/avif']);
const error=(res,status,message)=>res.status(status).json({error:message});
const scope=id=>'manga/images/'+id+'/';
const validName=value=>typeof value==='string'&&!!value.trim()&&value.length<=120;
const validBase64=value=>typeof value==='string'&&value.length<=4000000&&/^[A-Za-z0-9+/]+=*$/.test(value);

function validReview(review,missing) {
  if(!Array.isArray(review)||review.length!==missing.length||review.length>1000)return false;
  const ids=new Set();
  for(const entry of review) {
    if(!entry||typeof entry.text!=='string'||entry.text.length>6000||
      (entry.reason!==undefined&&(typeof entry.reason!=='string'||entry.reason.length>200))||
      (entry.tr!==undefined&&(typeof entry.tr!=='string'||entry.tr.length>2000)))return false;
    if(entry.id!==undefined){
      if(typeof entry.id!=='string'||!/^[bm]-[1-9]\d{0,3}$/.test(entry.id)||ids.has(entry.id)||!entry.box)return false;
      ids.add(entry.id);
    }
    if(entry.box!==undefined) {
      const {x,y,right,bottom}=entry.box||{};
      if(![x,y,right,bottom].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=100000)||x>=right||y>=bottom)return false;
    }
  }
  return true;
}
function body(req) {
  const value=typeof req.body==='string'?JSON.parse(req.body):req.body;
  return value&&typeof value==='object'?value:{};
}
const publicEntry=({visibility})=>visibility==='public'||visibility===undefined;

export default async function handler(req,res) {
  const route=typeof req.query.route==='string'?req.query.route:'';
  const method=req.method;
  const admin=authorized(req);
  // Yönetici görünümü yalnızca ?scope=admin ile istenir; böylece CDN önbelleği yönetici yanıtını karıştırmaz.
  const adminView=admin && req.query.scope==='admin';
  res.setHeader('Cache-Control',adminView||method!=='GET'?'private, no-store':
    'public, s-maxage=10, stale-while-revalidate=30');
  try {
    if(method==='GET' && route==='session') {
      res.setHeader('Cache-Control','private, no-store');
      return res.json({admin});
    }
    if(method==='GET' && route==='health') {
      res.setHeader('Cache-Control','private, no-store');
      return res.json({ok:true,configured:ready(),translation:!!(process.env.MANGA_ANTHROPIC_API_KEY||process.env.MANGA_OPENAI_API_KEY)});
    }
    if(method==='GET' && route==='chapters') {
      const entries=await catalog();
      return res.json(adminView?entries:entries.filter(publicEntry));
    }
    if(method==='GET' && route==='series') {
      const entries=await catalog();
      const visible=new Set((adminView?entries:entries.filter(publicEntry)).map(({name})=>seriesKey(name)));
      const metas=await allSeriesMeta();
      return res.json(metas.filter(meta=>visible.has(meta.key)));
    }
    const id=route.match(/^chapters\/([a-f0-9]{32})$/)?.[1];
    if(method==='GET' && id) {
      const chapter=await manifest(id);
      if(!chapter||(chapter.visibility==='private'&&!adminView))return error(res,404,'Bölüm bulunamadı.');
      if(chapter.visibility==='unlisted')res.setHeader('X-Robots-Tag','noindex');
      return res.json(chapter);
    }
    if(method==='GET' && route==='glossary') {
      if(!adminView)return error(res,401,'Bu işlem için yönetici girişi yap.');
      if(!validName(req.query.name))return error(res,400,'Seri adı geçersiz.');
      return res.json({terms:await glossary(req.query.name)});
    }
    if(method!=='POST')return error(res,404,'Sayfa bulunamadı.');
    if(!sameOrigin(req))return error(res,403,'İstek reddedildi.');
    if(route==='login') {
      if(!ready())return error(res,503,'Vercel yönetici ayarları eksik.');
      const key='login:'+clientIp(req);
      if(blocked(key))return error(res,429,'Çok fazla hatalı deneme. On dakika sonra tekrar dene.');
      if(!validLogin(body(req))) {
        fail(key);
        return error(res,401,'Kullanıcı adı veya şifre hatalı.');
      }
      success(key);
      res.setHeader('Set-Cookie',sessionCookie(true));
      return res.json({admin:true});
    }
    if(route==='logout') {
      res.setHeader('Set-Cookie',sessionCookie(false));
      return res.json({admin:false});
    }
    if(!admin)return error(res,401,'Bu işlem için yönetici girişi yap.');
    const input=body(req);

    if(route==='series/delete' || route==='series/cover' || route==='series/meta') {
      if(!validName(input.name))return error(res,400,'Seri adı geçersiz.');
      const chapters=(await catalog()).filter(chapter=>seriesKey(chapter.name)===seriesKey(input.name));
      if(!chapters.length)return error(res,404,'Seri bulunamadı.');
      if(route==='series/delete') {
        await deleteSeries(input.name,chapters.map(({id})=>id));
        return res.json({deleted:true});
      }
      if(route==='series/meta') {
        const meta=cleanMeta(input.meta);
        if(!meta)return error(res,400,'Seri bilgileri geçersiz.');
        await saveSeriesMeta(input.name,meta);
        return res.json({saved:true,meta});
      }
      if(!['image/png','image/jpeg','image/webp'].includes(input.type)||!validBase64(input.data))
        return error(res,400,'PNG, JPEG veya WebP kapak seç. Dosya en fazla 3 MB olabilir.');
      const cover=await put('manga/covers/'+randomBytes(16).toString('hex')+'.'+input.type.split('/')[1],
        Buffer.from(input.data,'base64'),{access:'public',contentType:input.type});
      for(const {id} of chapters) {
        const chapter=await manifest(id);
        if(!chapter)continue;
        const {updatedAt,...rest}=chapter;
        await saveManifest({...rest,cover:cover.url},true);
      }
      return res.json({saved:true});
    }

    if(route==='glossary' || route==='glossary/add') {
      if(!validName(input.name))return error(res,400,'Seri adı geçersiz.');
      let terms;
      if(route==='glossary')terms=cleanTerms(input.terms);
      else {
        const next=cleanTerms([{en:input.en,tr:input.tr}]);
        if(!next||!next.length)return error(res,400,'Sözlük terimi geçersiz.');
        const current=await glossary(input.name);
        terms=cleanTerms([...next,...current]);
      }
      if(!terms)return error(res,400,'Sözlük geçersiz. En fazla 300 terim, her biri 80 karakteri geçmemeli.');
      await saveGlossary(input.name,terms);
      return res.json({saved:true,terms});
    }

    if(route==='chapters/delete' || route==='chapters/visibility') {
      if(typeof input.id!=='string'||!idPattern.test(input.id))return error(res,400,'Bölüm kimliği geçersiz.');
      const chapter=await manifest(input.id);
      if(!chapter)return error(res,404,'Bölüm bulunamadı.');
      if(route==='chapters/delete') {
        await deleteChapter(input.id);
        return res.json({deleted:true});
      }
      if(!visibilities.includes(input.visibility))return error(res,400,'Görünürlük geçersiz.');
      const {updatedAt,...rest}=chapter;
      await saveManifest({...rest,visibility:input.visibility},true);
      return res.json({saved:true,visibility:input.visibility});
    }

    if(route==='image') {
      if(typeof input.id!=='string'||!idPattern.test(input.id)||!imageTypes.has(input.type)||!validBase64(input.data))
        return error(res,400,'Görsel geçersiz veya çok büyük.');
      const pathname=scope(input.id)+randomBytes(16).toString('hex')+'.'+input.type.split('/')[1];
      const blob=await put(pathname,Buffer.from(input.data,'base64'),{access:'public',contentType:input.type});
      return res.json({blob:blob.url,pathname});
    }

    if(route==='chapters') {
      if(typeof input.id!=='string'||!idPattern.test(input.id)||!validName(input.name)||
        typeof input.number!=='string'||!Number.isFinite(Number(input.number))||Number(input.number)<=0||
        !Array.isArray(input.pages)||!input.pages.length||input.pages.length>350||!Array.isArray(input.unavailable)||
        input.unavailable.length>350||input.unavailable.some(n=>!Number.isSafeInteger(n)||n<1||n>350)||
        (input.visibility!==undefined&&!visibilities.includes(input.visibility))||
        input.pages.some(p=>!p||!Number.isSafeInteger(p.number)||p.number<1||p.number>350||!Array.isArray(p.missing)||
          (p.review!==undefined&&!validReview(p.review,p.missing))||
          !p.missing.every(x=>typeof x==='string')||typeof p.pathname!=='string'||!p.pathname.startsWith(scope(input.id))))
        return error(res,400,'Bölüm verisi geçersiz.');
      const allNumbers=input.pages.map(({number})=>number).concat(input.unavailable);
      if(new Set(allNumbers).size!==allNumbers.length)return error(res,400,'Bir sayfa numarası birden fazla kez kullanılmış.');
      const sourceErrors=Object.fromEntries(input.unavailable.flatMap(number=>{
        const message=input.sourceErrors?.[number];
        return typeof message==='string'&&message.length<=300?[[number,message]]:[];
      }));
      if(input.id!==chapterId(input.name,input.number))return error(res,400,'Manga ve bölüm numarası uyuşmuyor.');
      const existing=await manifest(input.id);
      if(existing && input.replace!==true)return error(res,409,'Bu manga ve bölüm zaten var.');
      if(!existing && input.replace===true)return error(res,404,'Düzenlenecek bölüm bulunamadı.');
      const allowed=new Map();
      for(const blob of await imageBlobs(input.id))allowed.set(blob.pathname,blob.url);
      if(input.pages.some(p=>!allowed.has(p.pathname)) || (input.coverPath && !allowed.has(input.coverPath)))
        return error(res,400,'Bir sayfa veya kapak depoda bulunamadı.');
      const cover=input.coverPath?allowed.get(input.coverPath):existing?.cover;
      const format=input.format==='manhwa'?'manhwa':input.format==='manga'?'manga':existing?.format||'manga';
      const visibility=input.visibility||existing?.visibility||'public';
      const pages=input.pages.map(({number,missing,pathname,review})=>({
        number,missing,pathname,blob:allowed.get(pathname),review:review?.map(({id,text,tr,box,reason})=>({id,text,tr,box,reason}))
      }));
      const chapter={id:input.id,name:input.name,number:input.number,pages,unavailable:input.unavailable,sourceErrors,cover,format,visibility};
      try {
        await saveManifest(chapter,input.replace===true);
      } catch (cause) {
        if(input.replace!==true && await manifest(input.id))return error(res,409,'Bu manga ve bölüm zaten var.');
        throw cause;
      }
      // Güncellemede artık kullanılmayan eski görselleri temizle.
      if(input.replace===true) {
        const keep=new Set([...pages.map(page=>page.blob),cover].filter(Boolean));
        const stale=[...allowed.values()].filter(url=>!keep.has(url));
        for(let i=0;i<stale.length;i+=100)await del(stale.slice(i,i+100)).catch(()=>{});
      }
      return res.json({saved:true,chapter});
    }
    return error(res,404,'Sayfa bulunamadı.');
  } catch(err) {
    invalidate();
    console.error(err.name,err.message);
    if(err instanceof SyntaxError)return error(res,400,'İstek gövdesi geçersiz.');
    return error(res,500,'İstek tamamlanamadı. Vercel Blob bağlantısını kontrol et.');
  }
}
