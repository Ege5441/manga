// Vercel Blob sarmalayıcı. MANGA_LOCAL_BLOB_DIR tanımlıysa dosya sistemi kullanılır
// (yerel geliştirme ve testler için); aksi halde @vercel/blob kullanılır.
import {mkdir,readFile,readdir,rm,stat,writeFile} from 'node:fs/promises';
import {dirname,join,resolve,sep} from 'node:path';

const dir=()=>process.env.MANGA_LOCAL_BLOB_DIR;
export const isLocal=()=>!!dir();
let real;
const vercel=async()=>real||=await import('@vercel/blob');

function safePath(pathname) {
  if(typeof pathname!=='string'||!pathname||pathname.includes('..')||pathname.startsWith('/')||pathname.includes('\\'))
    throw Error('Geçersiz blob yolu.');
  const root=resolve(dir()),file=resolve(root,pathname);
  if(!file.startsWith(root+sep))throw Error('Geçersiz blob yolu.');
  return file;
}
const base=()=>(process.env.MANGA_LOCAL_BASE||'http://localhost:3000')+'/_blob/';
const encodePath=pathname=>pathname.split('/').map(encodeURIComponent).join('/');

async function walk(root,prefix='') {
  const out=[];
  let entries=[];
  try{entries=await readdir(join(root,prefix),{withFileTypes:true});}catch{return out;}
  for(const entry of entries) {
    const rel=prefix?prefix+'/'+entry.name:entry.name;
    if(entry.isDirectory())out.push(...await walk(root,rel));else out.push(rel);
  }
  return out;
}

export async function put(pathname,body,options={}) {
  if(!isLocal())return (await vercel()).put(pathname,body,options);
  const file=safePath(pathname);
  let exists=true;
  try{await stat(file);}catch{exists=false;}
  if(exists&&!options.allowOverwrite)throw Error('Blob zaten var.');
  await mkdir(dirname(file),{recursive:true});
  await writeFile(file,typeof body==='string'?body:Buffer.from(body));
  return {url:base()+encodePath(pathname),pathname,contentType:options.contentType};
}

export async function list(options={}) {
  if(!isLocal())return (await vercel()).list(options);
  const root=resolve(dir()),prefix=options.prefix||'';
  const names=(await walk(root)).filter(name=>name.startsWith(prefix)).sort();
  const blobs=[];
  for(const pathname of names.slice(0,options.limit||1000)) {
    const info=await stat(join(root,pathname));
    blobs.push({pathname,url:base()+encodePath(pathname),size:info.size,uploadedAt:info.mtime});
  }
  return {blobs,hasMore:false,cursor:undefined};
}

export async function del(target) {
  if(!isLocal())return (await vercel()).del(target);
  for(const item of Array.isArray(target)?target:[target]) {
    const pathname=item.startsWith('http')?decodeURIComponent(new URL(item).pathname.replace(/^\/_blob\//,'')):item;
    await rm(safePath(pathname),{force:true});
  }
}

export async function readLocal(pathname) {
  return readFile(safePath(pathname));
}
