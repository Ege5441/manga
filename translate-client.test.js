import test from 'node:test';
import assert from 'node:assert/strict';

const store=new Map();
globalThis.localStorage={getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)};
await import('../public/manga-translate.js');
const {translate,memory,identify}=globalThis.MangaTranslate;
const regions=texts=>identify(texts.map(text=>({text,kind:'balloon'})));

test('çeviri belleği: elle düzeltme sonraki çağrıda sağlayıcıya gitmez',async()=>{
  memory.clear();
  memory.remember('Awakener!','Uyanan!');
  const calls=[];
  const browser={translate:async text=>{calls.push(text);return 'TR:'+text;}};
  const out=await translate(regions(['awakener','Hello']),{signal:new AbortController().signal,browser,onError(){}});
  assert.equal(out[0].tr,'Uyanan!');
  assert.match(out[1].tr,/^TR:/);
  assert.deepEqual(calls,['Hello'],'yalnızca bellekte olmayan satır çevrilmeli');
});

test('useMemory=false belleği devre dışı bırakır',async()=>{
  memory.clear();memory.remember('Hello','Selam');
  const browser={translate:async text=>'TR:'+text};
  const out=await translate(regions(['Hello']),{signal:new AbortController().signal,browser,useMemory:false,onError(){}});
  assert.equal(out[0].tr,'TR:Hello');
});

test('sunucu isteği seri, ton ve önceki satır bağlamını taşır',async()=>{
  memory.clear();
  const bodies=[];
  globalThis.fetch=async(url,init)=>{
    const body=JSON.parse(init.body);bodies.push(body);
    return {ok:true,json:async()=>({translations:body.lines.map(({id,text})=>({id,text:'TR '+text}))})};
  };
  const state={signal:new AbortController().signal,server:true,series:'Demo',tone:'casual',onError(){}};
  const lines=Array.from({length:9},(_,i)=>'Line number '+i);
  await translate(regions(lines),state);
  assert.equal(bodies.length,2);
  assert.equal(bodies[0].series,'Demo');assert.equal(bodies[0].tone,'casual');
  assert.equal(bodies[0].context,undefined,'ilk grupta bağlam yok');
  assert.equal(bodies[1].context.length,6,'ikinci grupta önceki çeviriler bağlam olur');
  assert.match(bodies[1].context[0],/^TR /);
});

test('bellek 2000 kayıtla sınırlanır ve temizlenebilir',()=>{
  memory.clear();
  for(let i=0;i<2105;i++)memory.remember('metin '+i,'çeviri '+i);
  assert.equal(memory.size(),2000);
  assert.equal(memory.lookup('metin 5'),'');
  assert.equal(memory.lookup('metin 2104'),'çeviri 2104');
  memory.clear();assert.equal(memory.size(),0);
});
