import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {writeFileSync,mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {publicIPv4} from '../lib/net.js';
import {cleanMeta,cleanTerms,relevantTerms,chapterId} from '../lib/validate.js';
import {buildInstructions,cleanContext,validateTranslations} from '../lib/translate-core.js';
import {blocked,fail,reset} from '../lib/ratelimit.js';

test('SSRF: özel adresler reddedilir',()=>{
  for(const ip of ['127.0.0.1','10.1.2.3','192.168.0.5','172.16.0.1','169.254.169.254','100.64.0.1','0.0.0.0','224.0.0.1','::1','abc'])
    assert.equal(publicIPv4(ip),false,ip);
  for(const ip of ['8.8.8.8','93.184.216.34','172.32.0.1'])assert.equal(publicIPv4(ip),true,ip);
});

test('seri bilgisi doğrulaması',()=>{
  assert.equal(cleanMeta({status:'hatalı'}),null);
  assert.equal(cleanMeta({genres:Array(9).fill('a')}),null);
  assert.equal(cleanMeta({synopsis:'x'.repeat(2001)}),null);
  assert.equal(cleanMeta({}).status,'Devam Ediyor');
});

test('sözlük temizleme ve ilgili terim seçimi',()=>{
  assert.deepEqual(cleanTerms([{en:' A ',tr:'b'},{en:'a',tr:'c'},{en:'',tr:'x'}]),[{en:'A',tr:'b'}]);
  assert.equal(cleanTerms('x'),null);
  const terms=[{en:'Awakener',tr:'Uyanan'},{en:'Karma',tr:'Karma'}];
  assert.deepEqual(relevantTerms(terms,['the awakeners are here']),[terms[0]]);
});

test('bölüm kimliği büyük/küçük harf duyarsız ve kararlı',()=>{
  assert.equal(chapterId('İstanbul','1'),chapterId(' istanbul ','1.0'));
  assert.notEqual(chapterId('A','1'),chapterId('A','2'));
});

test('çeviri istemi sözlük, bağlam ve ton içerir',()=>{
  const text=buildInstructions({terms:[{en:'Awakener',tr:'Uyanan'}],context:['Merhaba'],tone:'casual'});
  assert.match(text,/"Awakener" => "Uyanan"/);
  assert.match(text,/Merhaba/);
  assert.match(text,/casual/);
  assert.equal(cleanContext(Array(10).fill('x'.repeat(500))).length,6);
  assert.equal(cleanContext('x').length,0);
});

test('sağlayıcı yanıtı doğrulanır',()=>{
  const lines=[{id:'b-1',text:'hi'},{id:'m-1',text:'yo'}];
  assert.deepEqual(validateTranslations([{id:'b-1',text:' Selam '},{id:'m-1',text:'Hey'}],lines),
    [{id:'b-1',text:'Selam'},{id:'m-1',text:'Hey'}]);
  assert.throws(()=>validateTranslations([{id:'b-1',text:'x'}],lines));
  assert.throws(()=>validateTranslations([{id:'b-1',text:'x'},{id:'b-1',text:'y'}],lines));
  assert.throws(()=>validateTranslations([{id:'b-1',text:'x'},{id:'zzz',text:'y'}],lines));
});

test('hız sınırlayıcı eşikte kilitler ve süre sonunda açar',()=>{
  reset();
  for(let i=0;i<7;i++)fail('k',{limit:8,now:1000});
  assert.equal(blocked('k',1001),false);
  fail('k',{limit:8,now:1000});
  assert.equal(blocked('k',1001),true);
  assert.equal(blocked('k',1000+600001),false);
});

test('CBZ/ZIP üretici geçerli arşiv yazar',async()=>{
  await import('../public/manga-zip.js');
  const data=globalThis.MangaZip.zip([{name:'001.txt',data:new TextEncoder().encode('merhaba')},
    {name:'002.bin',data:new Uint8Array([0,1,2,255])}]);
  const dir=mkdtempSync(join(tmpdir(),'zip-'));
  writeFileSync(join(dir,'a.zip'),data);
  const out=execFileSync('python3',['-c','import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);print(z.testzip(),len(z.namelist()))',join(dir,'a.zip')]);
  assert.equal(out.toString().trim(),'None 2');
});
