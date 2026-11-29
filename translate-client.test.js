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
  assert.equal(bodies[0].context,undefined,'ilk grupta önceki satır yok');
  assert.deepEqual(bodies[0].nextLines,['[b-9] Line number 8'],'ilk grupta sayfadaki sonraki satır gönderilir');
  assert.equal(bodies[1].context.length,6,'ikinci grupta sayfadaki önceki 6 satır bağlam olur');
  assert.equal(bodies[1].context[0],'[b-3] Line number 2 => TR Line number 2');
  assert.equal(bodies[1].context[5],'[b-8] Line number 7 => TR Line number 7');
  assert.equal(bodies[1].nextLines,undefined,'son grupta sonraki satır yok');
});

test('bellek 2000 kayıtla sınırlanır ve temizlenebilir',()=>{
  memory.clear();
  for(let i=0;i<2105;i++)memory.remember('metin '+i,'çeviri '+i);
  assert.equal(memory.size(),2000);
  assert.equal(memory.lookup('metin 5'),'');
  assert.equal(memory.lookup('metin 2104'),'çeviri 2104');
  memory.clear();assert.equal(memory.size(),0);
});

test('reklam/filigran metni genel kurallarla algılanır',()=>{
  const {isAdText}=globalThis.MangaTranslate;
  for(const t of ['Read at mangasite.com','www . example . net','READ FIRST AT OUR SITE','Translated by XYZ Scans','discord.gg/abc'])assert.equal(isAdText(t),true,t);
  for(const t of ['What are you doing?','I will read it at home.','He went to the shop.'])assert.equal(isAdText(t),false,t);
});

test('sayfanın ilk grubunda önceki satır yoksa bölüm geçmişi bağlam olur',async()=>{
  memory.clear();
  const bodies=[];
  globalThis.fetch=async(url,init)=>{const body=JSON.parse(init.body);bodies.push(body);
    return {ok:true,json:async()=>({translations:body.lines.map(({id,text})=>({id,text:'TR '+text}))})};};
  const state={signal:new AbortController().signal,server:true,history:['Önceki sayfa satırı'],onError(){}};
  await translate(regions(['Next page line']),state);
  assert.deepEqual(bodies[0].context,['Önceki sayfa satırı']);
});

test('wrapLines: 25 karakterden uzun sığmayan kelime kısa çizgiyle bölünür',()=>{
  const {wrapLines}=globalThis.MangaTranslate;
  const measure=text=>text.length*10; // her karakter 10px
  const word='Çekoslovakyalılaştıramadıklarımızdanmışsınız'; // 44 karakter
  const lines=wrapLines(measure,'Siz '+word+' değil mi',150);
  assert.ok(lines.every(line=>measure(line)<=150),JSON.stringify(lines));
  assert.ok(lines.slice(0,-1).some(line=>line.endsWith('-')));
  assert.equal(lines.join('').replace(/-/g,'').replace(/ /g,''),('Siz'+word+'değilmi'));
  assert.deepEqual(wrapLines(measure,'kısa kelimeler burada',150),['kısa kelimeler','burada']);
  assert.deepEqual(wrapLines(measure,'Merhabalarımızdanmışsınız',100),['Merhabalarımızdanmışsınız'],'25 karakter ve altı bölünmez (yazı küçültülür)');
});

test('shortenToFit başı korur ve erken cümle sonunda kesmez',()=>{
  const {shortenToFit}=globalThis.MangaTranslate;
  const kaynak='Kısa. Sonra çok uzun bir devam cümlesi buradan devam eder durur';
  const out=shortenToFit(kaynak,40);
  assert.ok(out,'kısaltma üretilemedi');
  assert.ok(out.startsWith('Kısa. Sonra'),'baş korunmalı: '+out);
  assert.ok(out.endsWith('…'),out);
  assert.ok(out.length<kaynak.length);
  assert.notEqual(out,'Kısa.');
  assert.equal(shortenToFit('zaten kısa',40),'zaten kısa','sığan metne dokunulmaz');
  assert.equal(shortenToFit('KelimeSiniriOlmayanCokUzunMetinParcasi',20),null,'sınır yoksa kısaltılamaz');
});

test('matchCase: büyük harfli kaynakta Türkçe büyük harf kuralları',()=>{
  const {matchCase}=globalThis.MangaTranslate;
  assert.equal(matchCase('WHAT IS THIS?','bu işte ılık şey'),'BU İŞTE ILIK ŞEY');
  assert.equal(matchCase('What is this?','bu işte'),'bu işte');
});
