import test from 'node:test';
import assert from 'node:assert/strict';
import {buildInstructions,reconcileTranslations} from '../lib/translate-core.js';

await import('../public/manga-ocr.js');
const {order}=globalThis.MangaOCR;
const box=(name,x,y,w=100,h=60)=>({name,box:{x,y,right:x+w,bottom:y+h}});

test('manga (RTL): sütunlar sağdan sola, sütun içi yukarıdan aşağıya',()=>{
  const items=[box('solUst',50,40),box('sagUst',700,30),box('sagAlt',690,400),box('ortaUst',380,60),box('solAlt',60,500)];
  assert.deepEqual(order(items,true).map(i=>i.name),['sagUst','sagAlt','ortaUst','solUst','solAlt']);
});

test('manhwa: yukarıdan aşağıya, aynı satırda soldan sağa (eski davranış)',()=>{
  const items=[box('b',400,30),box('a',50,40),box('c',60,400)];
  assert.deepEqual(order(items,false).map(i=>i.name),['a','b','c']);
});

test('RTL sıralaması sonrası kimlikler okuma sırasına göre numaralanır',async()=>{
  globalThis.localStorage??={getItem:()=>null,setItem(){},removeItem(){}};
  await import('../public/manga-translate.js');
  const ordered=order([{...box('sol',50,40),kind:'balloon'},{...box('sag',700,30),kind:'balloon'}],true);
  const ids=globalThis.MangaTranslate.identify(ordered);
  assert.deepEqual(ids.map(r=>[r.name,r.id]),[['sag','b-1'],['sol','b-2']]);
});

test('reconcileTranslations: eksikler boş, fazlalar ve yinelenenler yoksayılır',()=>{
  const lines=[{id:'b-1',text:'a'},{id:'b-2',text:'b'},{id:'m-1',text:'c'}];
  const r=reconcileTranslations([{id:'b-1',text:' Bir '},{id:'b-9',text:'x'},{id:'m-1',text:'Üç'},{id:'m-1',text:'Başka'}],lines);
  assert.deepEqual(r.translations,[{id:'b-1',text:'Bir'},{id:'b-2',text:''},{id:'m-1',text:''}]);
  assert.deepEqual(r.missing,['b-2','m-1']);
  assert.ok(r.extra.includes('b-9'));
  assert.deepEqual(reconcileTranslations(undefined,lines).missing,['b-1','b-2','m-1']);
});

test('buildInstructions sonraki satırları ayrı bağlam olarak ekler',()=>{
  const text=buildInstructions({nextLines:['[b-3] Run!']});
  assert.match(text,/Upcoming lines of this page \(not yet translated, for context only — do not translate them\): \["\[b-3\] Run!"\]\.$/);
});
