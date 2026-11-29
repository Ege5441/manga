import test from 'node:test';
import assert from 'node:assert/strict';
import {setupEnv,mockReq,mockRes} from './helpers.js';
setupEnv();
// fetch yalnızca yerel blob sunucusu için taklit edilir
const {readLocal}=await import('../lib/blob.js');
globalThis.fetch=async url=>{
  const path=decodeURIComponent(new URL(url).pathname.replace(/^\/_blob\//,''));
  try{const data=await readLocal(path);return {ok:true,status:200,json:async()=>JSON.parse(data.toString())};}
  catch{return {ok:false,status:404};}
};
const {default:handler}=await import('../api/manga.js');
const {sessionCookie}=await import('../lib/session.js');
const {chapterId}=await import('../lib/validate.js');
const {reset}=await import('../lib/ratelimit.js');

const origin='https://site.test';
const call=async opts=>{const res=mockRes();await handler(mockReq(opts),res);return res;};
const cookieHeader=()=>sessionCookie(true).split(';')[0];
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

async function publish(name,number,visibility,extra={}) {
  const admin={cookie:cookieHeader(),origin};
  const id=chapterId(name,number);
  const image=await call({method:'POST',route:'image',body:{id,type:'image/png',data:png},...admin});
  assert.equal(image.statusCode,200,JSON.stringify(image.body));
  const res=await call({method:'POST',route:'chapters',...admin,body:{
    id,name,number:String(number),visibility,unavailable:[],
    pages:[{number:1,missing:[],pathname:image.body.pathname}],...extra}});
  return {res,id,image};
}

test('oturum yoksa yönetici işlemleri reddedilir',async()=>{
  const res=await call({method:'POST',route:'chapters',origin,body:{}});
  assert.equal(res.statusCode,401);
});

test('yanlış origin reddedilir',async()=>{
  const res=await call({method:'POST',route:'login',origin:'https://evil.test',body:{}});
  assert.equal(res.statusCode,403);
});

test('giriş denemeleri sınırlanır',async()=>{
  reset();
  for(let i=0;i<8;i++)await call({method:'POST',route:'login',origin,body:{username:'Sakarya',password:'x'}});
  const res=await call({method:'POST',route:'login',origin,body:{username:'Sakarya',password:'pw-test'}});
  assert.equal(res.statusCode,429);
  reset();
  const ok=await call({method:'POST',route:'login',origin,body:{username:'Sakarya',password:'pw-test'}});
  assert.equal(ok.statusCode,200);
});

test('görünürlük: private yalnızca yöneticiye, unlisted listede yok ama okunur',async()=>{
  const pub=await publish('Test Seri',1,'public');
  const unl=await publish('Test Seri',2,'unlisted');
  const priv=await publish('Test Seri',3,'private');
  assert.equal(pub.res.statusCode,200,JSON.stringify(pub.res.body));
  assert.equal(unl.res.statusCode,200);assert.equal(priv.res.statusCode,200);
  const visitor=await call({route:'chapters'});
  assert.deepEqual(visitor.body.map(c=>c.number),['1']);
  assert.match(visitor.headers['cache-control'],/s-maxage/);
  const admin=await call({route:'chapters',query:{scope:'admin'},cookie:cookieHeader()});
  assert.equal(admin.body.length,3);
  assert.equal(admin.headers['cache-control'],'private, no-store');
  assert.equal((await call({route:'chapters/'+unl.id})).statusCode,200);
  assert.equal((await call({route:'chapters/'+priv.id})).statusCode,404);
  assert.equal((await call({route:'chapters/'+priv.id,query:{scope:'admin'},cookie:cookieHeader()})).statusCode,200);
});

test('görünürlük değiştirilebilir',async()=>{
  const {id}=await publish('Gorunur',1,'private');
  const set=await call({method:'POST',route:'chapters/visibility',origin,cookie:cookieHeader(),body:{id,visibility:'public'}});
  assert.equal(set.statusCode,200);
  assert.equal((await call({route:'chapters/'+id})).statusCode,200);
  const bad=await call({method:'POST',route:'chapters/visibility',origin,cookie:cookieHeader(),body:{id,visibility:'x'}});
  assert.equal(bad.statusCode,400);
});

test('bölüm silinince görseller de silinir',async()=>{
  const {id}=await publish('Silinecek',1,'public');
  const {imageBlobs}=await import('../lib/store.js');
  assert.equal((await imageBlobs(id)).length,1);
  const del=await call({method:'POST',route:'chapters/delete',origin,cookie:cookieHeader(),body:{id}});
  assert.equal(del.statusCode,200);
  assert.equal((await imageBlobs(id)).length,0);
  assert.equal((await call({route:'chapters/'+id,query:{scope:'admin'},cookie:cookieHeader()})).statusCode,404);
});

test('güncellemede eski görseller temizlenir',async()=>{
  const first=await publish('Guncel',1,'public');
  const admin={cookie:cookieHeader(),origin};
  const image2=await call({method:'POST',route:'image',body:{id:first.id,type:'image/png',data:png},...admin});
  const res=await call({method:'POST',route:'chapters',...admin,body:{
    id:first.id,name:'Guncel',number:'1',replace:true,unavailable:[],
    pages:[{number:1,missing:[],pathname:image2.body.pathname}]}});
  assert.equal(res.statusCode,200,JSON.stringify(res.body));
  const {imageBlobs}=await import('../lib/store.js');
  const left=await imageBlobs(first.id);
  assert.deepEqual(left.map(b=>b.pathname),[image2.body.pathname]);
  assert.equal(res.body.chapter.visibility,'public');
});

test('seri bilgisi ve sözlük kaydedilir; doğrulama çalışır',async()=>{
  await publish('Meta Seri',1,'public');
  const admin={cookie:cookieHeader(),origin};
  const meta=await call({method:'POST',route:'series/meta',...admin,body:{name:'Meta Seri',meta:{
    synopsis:'Bir <hikaye>',author:'A',genres:['Aksiyon','Aksiyon','Dram'],status:'Tamamlandı'}}});
  assert.equal(meta.statusCode,200,JSON.stringify(meta.body));
  assert.deepEqual(meta.body.meta.genres,['Aksiyon','Dram']);
  const list=await call({route:'series'});
  assert.equal(list.body.find(m=>m.name==='Meta Seri').synopsis,'Bir <hikaye>');
  const bad=await call({method:'POST',route:'series/meta',...admin,body:{name:'Meta Seri',meta:{status:'yok'}}});
  assert.equal(bad.statusCode,400);
  const gl=await call({method:'POST',route:'glossary',...admin,body:{name:'Meta Seri',terms:[{en:'Awakener',tr:'Uyanan'},{en:'awakener',tr:'x'}]}});
  assert.deepEqual(gl.body.terms,[{en:'Awakener',tr:'Uyanan'}]);
  await call({method:'POST',route:'glossary/add',...admin,body:{name:'Meta Seri',en:'Karma',tr:'Karma'}});
  const read=await call({route:'glossary',query:{name:'Meta Seri',scope:'admin'},cookie:cookieHeader()});
  assert.equal(read.body.terms.length,2);
  assert.equal((await call({route:'glossary',query:{name:'Meta Seri'}})).statusCode,401);
});

test('seri silinince bölümler, görseller ve meta temizlenir',async()=>{
  const a=await publish('Gidecek Seri',1,'public');
  await call({method:'POST',route:'series/meta',cookie:cookieHeader(),origin,body:{name:'Gidecek Seri',meta:{synopsis:'x'}}});
  const del=await call({method:'POST',route:'series/delete',cookie:cookieHeader(),origin,body:{name:'Gidecek Seri'}});
  assert.equal(del.statusCode,200);
  const {imageBlobs}=await import('../lib/store.js');
  assert.equal((await imageBlobs(a.id)).length,0);
  const series=await call({route:'series'});
  assert.ok(!series.body.some(m=>m.name==='Gidecek Seri'));
});

test('geçersiz JSON 400 döndürür',async()=>{
  const res=await call({method:'POST',route:'image',origin,cookie:cookieHeader(),body:'{bozuk'});
  assert.equal(res.statusCode,400);
});
