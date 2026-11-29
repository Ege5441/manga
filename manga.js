import {put,list,del} from '@vercel/blob';
import {createHash,randomBytes} from 'node:crypto';
import {authorized,ready,sessionCookie,validLogin} from '../lib/session.js';

const idPattern=/^[a-f0-9]{32}$/;
const imageTypes=new Set(['image/webp','image/png','image/jpeg','image/gif','image/avif']);
const error=(res,status,message)=>res.status(status).json({error:message});
const scope=id=>'manga/images/'+id+'/';
const seriesKey=value=>value.trim().normalize().toLocaleLowerCase('tr');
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
async function manifest(id) {
  const pathname='manga/catalog/'+id+'.json';
  const {blobs}=await list({prefix:pathname,limit:1});
  const blob=blobs.find(item=>item.pathname===pathname);
  if(!blob)return null;
  const result=await fetch(blob.url+'?v='+encodeURIComponent(String(blob.uploadedAt)),{cache:'no-store'});
  if(!result.ok)throw Error('Bölüm okunamadı.');
  return result.json();
}
async function catalog() {
  const entries=[];
  let cursor;
  do {
    const page=await list({prefix:'manga/catalog/',cursor});
    entries.push(...page.blobs);
    cursor=page.hasMore?page.cursor:undefined;
  } while(cursor);
  entries.sort((a,b)=>new Date(b.uploadedAt)-new Date(a.uploadedAt));
  return Promise.all(entries.map(async blob=>{
    const result=await fetch(blob.url+'?v='+encodeURIComponent(String(blob.uploadedAt)),{cache:'no-store'});
    if(!result.ok)throw Error('Kitaplık okunamadı.');
    const {id,name,number,pages,cover,format}=await result.json();
    return {id,name,number,cover:cover||pages?.[0]?.blob,customCover:!!cover,format};
  }));
}
function body(req) {
  return typeof req.body==='string'?JSON.parse(req.body):req.body;
}
export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  const route=typeof req.query.route==='string'?req.query.route:'';
  const method=req.method;
  try {
    if(method==='GET' && route==='session')return res.json({admin:authorized(req)});
    if(method==='GET' && route==='chapters')return res.json(await catalog());
    const id=route.match(/^chapters\/([a-f0-9]{32})$/)?.[1];
    if(method==='GET' && id) {
      const chapter=await manifest(id);
      return chapter?res.json(chapter):error(res,404,'Bölüm bulunamadı.');
    }
    if(method!=='POST')return error(res,404,'Sayfa bulunamadı.');
    if(req.headers.origin!=='https://'+req.headers.host)return error(res,403,'İstek reddedildi.');
    if(route==='login') {
      if(!ready())return error(res,503,'Vercel yönetici ayarları eksik.');
      if(!validLogin(body(req)))return error(res,401,'Kullanıcı adı veya şifre hatalı.');
      res.setHeader('Set-Cookie',sessionCookie(true));
      return res.json({admin:true});
    }
    if(route==='logout') {
      res.setHeader('Set-Cookie',sessionCookie(false));
      return res.json({admin:false});
    }
    if(!authorized(req))return error(res,401,'Bu işlem için yönetici girişi yap.');
    const input=body(req);
    if(route==='series/delete' || route==='series/cover') {
      if(typeof input?.name!=='string'||!input.name.trim()||input.name.length>120)
        return error(res,400,'Seri adı geçersiz.');
      const chapters=(await catalog()).filter(chapter=>seriesKey(chapter.name)===seriesKey(input.name));
      if(!chapters.length)return error(res,404,'Seri bulunamadı.');
      if(route==='series/delete') {
        for(let index=0;index<chapters.length;index+=100)
          await del(chapters.slice(index,index+100).map(chapter=>'manga/catalog/'+chapter.id+'.json'));
        return res.json({deleted:true});
      }
      if(!['image/png','image/jpeg','image/webp'].includes(input.type)||typeof input.data!=='string'||
        input.data.length>4000000||!/^[A-Za-z0-9+/]+=*$/.test(input.data))
        return error(res,400,'PNG, JPEG veya WebP kapak seç. Dosya en fazla 3 MB olabilir.');
      const cover=await put('manga/covers/'+randomBytes(16).toString('hex')+'.'+input.type.split('/')[1],
        Buffer.from(input.data,'base64'),{access:'public',contentType:input.type});
      for(const {id} of chapters) {
        const chapter=await manifest(id);
        if(!chapter)continue;
        await put('manga/catalog/'+id+'.json',JSON.stringify({...chapter,cover:cover.url}),
          {access:'public',contentType:'application/json',allowOverwrite:true,cacheControlMaxAge:60});
      }
      return res.json({saved:true});
    }
    if(route==='image') {
      if(typeof input?.id!=='string'||!idPattern.test(input.id)||!imageTypes.has(input.type)||
        typeof input.data!=='string'||input.data.length>4000000||!/^[A-Za-z0-9+/]+=*$/.test(input.data))
        return error(res,400,'Görsel geçersiz veya çok büyük.');
      const pathname=scope(input.id)+randomBytes(16).toString('hex')+'.'+input.type.split('/')[1];
      const blob=await put(pathname,Buffer.from(input.data,'base64'),{access:'public',contentType:input.type});
      return res.json({blob:blob.url,pathname});
    }
    if(route==='chapters') {
      if(typeof input?.id!=='string'||!idPattern.test(input.id)||typeof input.name!=='string'||!input.name.trim()||
        input.name.length>120||typeof input.number!=='string'||!Number.isFinite(Number(input.number))||Number(input.number)<=0||
        !Array.isArray(input.pages)||!input.pages.length||input.pages.length>350||!Array.isArray(input.unavailable)||
        input.unavailable.length>350||input.unavailable.some(n=>!Number.isSafeInteger(n)||n<1||n>350)||
        input.pages.some(p=>!p||!Number.isSafeInteger(p.number)||p.number<1||p.number>350||!Array.isArray(p.missing)||
          (p.review!==undefined&&!validReview(p.review,p.missing))||
          !p.missing.every(x=>typeof x==='string')||typeof p.pathname!=='string'||!p.pathname.startsWith(scope(input.id))))
        return error(res,400,'Bölüm verisi geçersiz.');
      const allNumbers=input.pages.map(({number})=>number).concat(input.unavailable);
      if(new Set(allNumbers).size!==allNumbers.length)return error(res,400,'Bir sayfa numarası birden fazla kez kullanılmış.');
      const sourceErrors=Object.fromEntries(input.unavailable.flatMap(number=>{
        const error=input.sourceErrors?.[number];
        return typeof error==='string'&&error.length<=300?[[number,error]]:[];
      }));
      const key=input.name.trim().normalize().toLocaleLowerCase('tr');
      const expectedId=createHash('sha256').update(JSON.stringify([key,String(Number(input.number))])).digest('hex').slice(0,32);
      if(input.id!==expectedId)return error(res,400,'Manga ve bölüm numarası uyuşmuyor.');
      const existing=await manifest(input.id);
      if(existing && input.replace!==true)return error(res,409,'Bu manga ve bölüm zaten var.');
      if(!existing && input.replace===true)return error(res,404,'Düzenlenecek bölüm bulunamadı.');
      const allowed=new Map();
      let cursor;
      do {
        const result=await list({prefix:scope(input.id),cursor});
        for(const blob of result.blobs)allowed.set(blob.pathname,blob.url);
        cursor=result.hasMore?result.cursor:undefined;
      }while(cursor);
      if(input.pages.some(p=>!allowed.has(p.pathname)) || (input.coverPath && !allowed.has(input.coverPath)))return error(res,400,'Bir sayfa veya kapak depoda bulunamadı.');
      const cover=input.coverPath?allowed.get(input.coverPath):existing?.cover;
      const format=input.format==='manhwa'?'manhwa':input.format==='manga'?'manga':existing?.format||'manga';
      const pages=input.pages.map(({number,missing,pathname,review})=>({
        number,missing,pathname,blob:allowed.get(pathname),review:review?.map(({id,text,tr,box,reason})=>({id,text,tr,box,reason}))
      }));
      const chapter={id:input.id,name:input.name,number:input.number,pages,unavailable:input.unavailable,sourceErrors,cover,format};
      try {
        await put('manga/catalog/'+input.id+'.json',JSON.stringify(chapter),
          {access:'public',contentType:'application/json',allowOverwrite:input.replace===true,cacheControlMaxAge:60});
      } catch (cause) {
        if(input.replace!==true && await manifest(input.id))return error(res,409,'Bu manga ve bölüm zaten var.');
        throw cause;
      }
      return res.json({saved:true,chapter});
    }
    return error(res,404,'Sayfa bulunamadı.');
  } catch(err) {
    console.error(err.name,err.message);
    return error(res,500,'İstek tamamlanamadı. Vercel Blob bağlantısını kontrol et.');
  }
}
