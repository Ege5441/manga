import {del,list,put} from './blob.js';
import {seriesHash,seriesKey} from './validate.js';

const TTL=10000;
let cache=null;
export const invalidate=()=>{cache=null;};

const bust=blob=>blob.url+(blob.url.includes('?')?'&':'?')+'v='+encodeURIComponent(String(blob.uploadedAt));
async function readBlob(blob) {
  const result=await fetch(bust(blob),{cache:'no-store'});
  if(!result.ok)throw Error('Depo okunamadı.');
  return result.json();
}
async function listAll(prefix) {
  const blobs=[];
  let cursor;
  do {
    const page=await list({prefix,cursor});
    blobs.push(...page.blobs);
    cursor=page.hasMore?page.cursor:undefined;
  } while(cursor);
  return blobs;
}
async function mapLimit(items,limit,fn) {
  const out=new Array(items.length);
  let next=0;
  await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{
    while(next<items.length){const i=next++;out[i]=await fn(items[i],i);}
  }));
  return out;
}

export async function manifest(id) {
  const pathname='manga/catalog/'+id+'.json';
  const {blobs}=await list({prefix:pathname,limit:1});
  const blob=blobs.find(item=>item.pathname===pathname);
  return blob?{...await readBlob(blob),updatedAt:new Date(blob.uploadedAt).toISOString()}:null;
}

// Kitaplık özeti: bölümlerin hafif kayıtları. Kısa süreli bellek önbelleği vardır.
export async function catalog() {
  if(cache&&cache.expires>Date.now())return cache.value;
  const entries=await listAll('manga/catalog/');
  entries.sort((a,b)=>new Date(b.uploadedAt)-new Date(a.uploadedAt));
  const value=await mapLimit(entries,8,async blob=>{
    const {id,name,number,pages,cover,format,visibility}=await readBlob(blob);
    return {id,name,number,cover:cover||pages?.[0]?.blob,customCover:!!cover,format,
      visibility:visibility||'public',pages:pages?.length||0,updatedAt:new Date(blob.uploadedAt).toISOString()};
  });
  cache={value,expires:Date.now()+TTL};
  return value;
}

export async function saveManifest(chapter,overwrite) {
  await put('manga/catalog/'+chapter.id+'.json',JSON.stringify(chapter),
    {access:'public',contentType:'application/json',allowOverwrite:overwrite,cacheControlMaxAge:60});
  invalidate();
}

export async function imageBlobs(id) {
  return listAll('manga/images/'+id+'/');
}

export async function deleteChapter(id) {
  const images=await imageBlobs(id);
  const urls=images.map(blob=>blob.url);
  for(let i=0;i<urls.length;i+=100)await del(urls.slice(i,i+100));
  await del('manga/catalog/'+id+'.json');
  invalidate();
}

async function readJSONAt(pathname) {
  const {blobs}=await list({prefix:pathname,limit:1});
  const blob=blobs.find(item=>item.pathname===pathname);
  return blob?readBlob(blob):null;
}
async function writeJSONAt(pathname,value) {
  await put(pathname,JSON.stringify(value),
    {access:'public',contentType:'application/json',allowOverwrite:true,cacheControlMaxAge:30});
}

// Seri bilgisi (özet, yazar, türler…) — manga/series/<hash>.json
export async function seriesMeta(name) {
  return readJSONAt('manga/series/'+seriesHash(name)+'.json');
}
export async function allSeriesMeta() {
  const blobs=await listAll('manga/series/');
  return mapLimit(blobs,8,readBlob);
}
export async function saveSeriesMeta(name,meta) {
  await writeJSONAt('manga/series/'+seriesHash(name)+'.json',{name:name.trim(),key:seriesKey(name),...meta});
}

// Seri sözlüğü — manga/glossary/<hash>.json
export async function glossary(name) {
  return (await readJSONAt('manga/glossary/'+seriesHash(name)+'.json'))?.terms||[];
}
export async function saveGlossary(name,terms) {
  await writeJSONAt('manga/glossary/'+seriesHash(name)+'.json',{name:name.trim(),terms});
}

export async function deleteSeries(name,ids) {
  for(const id of ids)await deleteChapter(id);
  await del(['manga/series/'+seriesHash(name)+'.json','manga/glossary/'+seriesHash(name)+'.json']).catch(()=>{});
  invalidate();
}
