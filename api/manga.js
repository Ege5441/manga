import {put,list} from '@vercel/blob';
import {randomBytes} from 'node:crypto';
import {authorized,ready,sessionCookie,validLogin} from '../lib/session.js';

const idPattern=/^[a-f0-9]{32}$/;
const imageTypes=new Set(['image/webp','image/png','image/jpeg','image/gif','image/avif']);
const error=(res,status,message)=>res.status(status).json({error:message});
const scope=id=>'manga/images/'+id+'/';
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
  return Promise.all(entries.map(async blob=>{
    const result=await fetch(blob.url+'?v='+encodeURIComponent(String(blob.uploadedAt)),{cache:'no-store'});
    if(!result.ok)throw Error('Kitaplık okunamadı.');
    const {id,name,number}=await result.json();
    return {id,name,number};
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
        !Array.isArray(input.pages)||!input.pages.length||!Array.isArray(input.unavailable)||
        input.pages.some(p=>!p||!Number.isSafeInteger(p.number)||p.number<1||!Array.isArray(p.missing)||
          !p.missing.every(x=>typeof x==='string')||typeof p.pathname!=='string'||!p.pathname.startsWith(scope(input.id))))
        return error(res,400,'Bölüm verisi geçersiz.');
      const allowed=new Map();
      let cursor;
      do {
        const result=await list({prefix:scope(input.id),cursor});
        for(const blob of result.blobs)allowed.set(blob.pathname,blob.url);
        cursor=result.hasMore?result.cursor:undefined;
      }while(cursor);
      if(input.pages.some(p=>!allowed.has(p.pathname)))return error(res,400,'Bir sayfa depoda bulunamadı.');
      const pages=input.pages.map(({number,missing,pathname})=>({number,missing,pathname,blob:allowed.get(pathname)}));
      await put('manga/catalog/'+input.id+'.json',JSON.stringify({id:input.id,name:input.name,number:input.number,pages,unavailable:input.unavailable}),
        {access:'public',contentType:'application/json',allowOverwrite:true,cacheControlMaxAge:60});
      return res.json({saved:true});
    }
    return error(res,404,'Sayfa bulunamadı.');
  } catch(err) {
    console.error(err.name,err.message);
    return error(res,500,'İstek tamamlanamadı. Vercel Blob bağlantısını kontrol et.');
  }
}
