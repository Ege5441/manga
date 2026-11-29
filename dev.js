// Yerel geliştirme sunucusu: Vercel gerekmeden tüm uygulamayı çalıştırır.
//   npm run dev        → http://localhost:3000
// Veriler .local-blob/ klasöründe tutulur. Yönetici: MANGA_ADMIN_PASSWORD (varsayılan "dev-password").
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {extname,join,normalize} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const port=Number(process.env.PORT||3000);
process.env.MANGA_LOCAL_BLOB_DIR||=join(root,'.local-blob');
process.env.MANGA_LOCAL_BASE||='http://localhost:'+port;
process.env.MANGA_ADMIN_PASSWORD||='dev-password';
process.env.MANGA_SESSION_SECRET||='dev-secret-dev-secret-dev-secret-0123456789';

const {default:manga}=await import('../api/manga.js');
const {default:source}=await import('../api/source.js');
const {default:translate}=await import('../api/translate.js');
const {readLocal}=await import('../lib/blob.js');
const handlers={'/api/manga':manga,'/api/source':source,'/api/translate':translate,
  '/api/health':(req,res)=>{req.query.route='health';return manga(req,res);}};
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json',
  '.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.css':'text/css','.png':'image/png',
  '.jpeg':'image/jpeg','.jpg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.avif':'image/avif',
  '.gz':'application/gzip','.wasm':'application/wasm','.txt':'text/plain'};

function decorate(res) {
  res.status=code=>{res.statusCode=code;return res;};
  res.json=value=>{
    if(!res.getHeader('Content-Type'))res.setHeader('Content-Type','application/json; charset=utf-8');
    res.end(JSON.stringify(value));return res;
  };
}
async function readBody(req) {
  const chunks=[];
  for await(const chunk of req)chunks.push(chunk);
  const text=Buffer.concat(chunks).toString('utf8');
  if(!text)return undefined;
  return (req.headers['content-type']||'').includes('json')?text:text;
}

createServer(async(req,res)=>{
  decorate(res);
  const url=new URL(req.url,'http://localhost');
  try {
    const handler=handlers[url.pathname];
    if(handler) {
      req.query=Object.fromEntries(url.searchParams);
      req.body=await readBody(req);
      return await handler(req,res);
    }
    if(url.pathname.startsWith('/_blob/')) {
      const data=await readLocal(decodeURIComponent(url.pathname.slice(7)));
      res.setHeader('Content-Type',types[extname(url.pathname)]||'application/octet-stream');
      res.setHeader('Access-Control-Allow-Origin','*');
      return res.end(data);
    }
    let path=decodeURIComponent(url.pathname);
    if(/^\/[^/]+\.html$/.test(path)&&!['/index.html','/yonetim.html'].includes(path))path='/index.html';
    if(path==='/')path='/index.html';
    const file=normalize(join(root,'public',path));
    if(!file.startsWith(join(root,'public')))throw Object.assign(Error('yasak'),{code:'EACCES'});
    if((await stat(file)).isDirectory())throw Object.assign(Error('yok'),{code:'ENOENT'});
    res.setHeader('Content-Type',types[extname(file)]||'application/octet-stream');
    res.end(await readFile(file));
  } catch(error) {
    if(res.headersSent)return res.end();
    res.statusCode=error.code==='ENOENT'||error.code==='ENOTDIR'?404:error.code==='EACCES'?403:500;
    res.setHeader('Content-Type','text/plain; charset=utf-8');
    res.end(res.statusCode===404?'Bulunamadı':'Sunucu hatası: '+error.message);
  }
}).listen(port,()=>console.log('Manga Atölyesi hazır → http://localhost:'+port+'\nYönetici: '+
  (process.env.MANGA_ADMIN_USERNAME||'Sakarya')+' / '+process.env.MANGA_ADMIN_PASSWORD));
