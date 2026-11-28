import {lookup} from 'node:dns/promises';
import {request} from 'node:https';
import {isIP} from 'node:net';
import {authorized} from '../lib/session.js';

function publicIPv4(address) {
  if(isIP(address)!==4)return false;
  const [a,b,c]=address.split('.').map(Number);
  return a>0 && a<224 && ![10,127].includes(a) &&
    !(a===100 && b>=64 && b<=127) && !(a===169 && b===254) &&
    !(a===172 && b>=16 && b<=31) &&
    !(a===192 && (b===168 || (b===0 && (c===0 || c===2)) || (b===88 && c===99))) &&
    !(a===198 && (b===18 || b===19 || (b===51 && c===100))) &&
    !(a===203 && b===0 && c===113);
}

async function load(address,kind,signal) {
  let url=new URL(address);
  for(let hop=0;hop<=4;hop++) {
    const host=url.hostname;
    if(url.protocol!=='https:' || url.port || url.username || url.password ||
       isIP(host) || !host.includes('.') || host.endsWith('.')) {
      throw Error('Herkese açık bir HTTPS adresi gir.');
    }
    const records=await lookup(host,{family:4,all:true});
    if(!records.length || !records.every(record=>publicIPv4(record.address)))throw Error('Kaynak adresi kullanılamıyor.');
    const ip=records[0].address;
    const result=await new Promise((resolve,reject)=>{
      const req=request(url,{agent:false,family:4,signal,
        lookup:(_host,options,callback)=>options.all?callback(null,[{address:ip,family:4}]):callback(null,ip,4),
        headers:{'accept-encoding':'identity',accept:kind==='html'?'text/html':'image/*'}},response=>{
        response.on('error',reject);
        if([301,302,303,307,308].includes(response.statusCode)&&response.headers.location) {
          response.destroy();
          return resolve({redirect:response.headers.location});
        }
        if(response.statusCode!==200) {
          response.destroy();
          const error=Error('Kaynak HTTP '+response.statusCode+' yanıtını verdi.'+
            ([401,403].includes(response.statusCode)?' Bölümü tarayıcıda açıp MHTML olarak kaydedebilirsin.':''));
          error.sourceStatus=response.statusCode;
          return reject(error);
        }
        const type=(response.headers['content-type']||'').split(';')[0].trim().toLowerCase();
        const accepted=kind==='html'?['text/html','application/xhtml+xml']:['image/png','image/jpeg','image/webp','image/gif','image/avif'];
        if(!accepted.includes(type)) {
          response.destroy();
          return reject(Error('Kaynak beklenen dosya türünü vermedi.'));
        }
        const parts=[];
        let size=0;
        response.on('data',chunk=>{
          size+=chunk.length;
          if(size>4*1024*1024) {
            response.destroy(Error('Kaynak dosyası 4 MB sınırını aşıyor.'));
          } else parts.push(chunk);
        });
        response.on('end',()=>resolve({type,body:Buffer.concat(parts)}));
      });
      req.on('error',reject);
      req.end();
    });
    if(result.redirect)url=new URL(result.redirect,url);
    else return {...result,url:url.href};
  }
  throw Error('Kaynak çok fazla yönlendirme yaptı.');
}

export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Content-Security-Policy',"default-src 'none'; sandbox");
  if(!authorized(req))return res.status(401).json({error:'Bölüm hazırlamak için yönetici girişi yap.'});
  const {url,kind}=req.query;
  if(req.method!=='GET'||!['html','image'].includes(kind)||typeof url!=='string'||url.length>4096)
    return res.status(400).json({error:'Geçersiz kaynak isteği.'});
  try {
    const result=await load(url,kind,AbortSignal.timeout(12000));
    res.setHeader('X-Source-URL',result.url);
    res.setHeader('Content-Type',kind==='html'?'text/plain; charset=utf-8':result.type);
    return res.status(200).end(result.body);
  } catch(error) {
    const message=error.code==='ENOTFOUND'?'Kaynak alan adı bulunamadı.':
      error.name==='AbortError'?'Kaynak zamanında yanıt vermedi.':
      error.code?'Kaynak sunucusuna bağlanılamadı.':error.message;
    return res.status(502).json({error:message,sourceStatus:error.sourceStatus});
  }
}
