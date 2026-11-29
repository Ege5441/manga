(function () {
  const normalize=text=>text.normalize('NFKC').replace(/\s+/g,' ').trim().toLocaleLowerCase('en');
  const unchanged = (source,output) => normalize(source)===normalize(output);
  const regionId=/^[bm]-[1-9]\d{0,3}$/;
  function translationInput(text) {
    const cleaned=text.replace(/\b(IT|THAT|HE|SHE|WHAT|WHO|WHERE|WHEN|HERE|THERE)[’']6\b/gi,"$1'S");
    if(/[a-z]/.test(cleaned)||!/[A-Z]/.test(cleaned))return cleaned;
    return cleaned.toLowerCase().replace(/(^|[.!?]\s+)([a-z])/g,(_,prefix,letter)=>prefix+letter.toUpperCase())
      .replace(/\bi\b/g,'I').replace(/\b(?:xp|hp|mp)\b/g,word=>word.toUpperCase());
  }

  // Çeviri belleği: elle düzeltilen çeviriler tarayıcıda saklanır ve sonraki sayfalarda yeniden kullanılır.
  const memoryKey='manga_tm';
  const memoryNorm=text=>text.normalize('NFKC').toLocaleLowerCase('en').replace(/\s+/g,' ').replace(/^[\s"'“”‘’.!?…,-]+|[\s"'“”‘’.!?…,-]+$/g,'');
  const memory={
    read(){try{return JSON.parse(localStorage.getItem(memoryKey)||'{}');}catch{return {};}},
    lookup(text){const value=memory.read()[memoryNorm(text)];return typeof value==='string'?value:'';},
    remember(text,tr){
      const key=memoryNorm(text);
      if(!key||!tr?.trim()||key.length>200)return;
      const data=memory.read();
      delete data[key];data[key]=tr.trim();
      const keys=Object.keys(data);
      for(const old of keys.slice(0,Math.max(0,keys.length-2000)))delete data[old];
      try{localStorage.setItem(memoryKey,JSON.stringify(data));}catch{}
    },
    size(){return Object.keys(memory.read()).length;},
    clear(){try{localStorage.removeItem(memoryKey);}catch{}}
  };

  const contextLine=({id,text},tr)=>('['+id+'] '+text+(tr?' => '+tr:'')).slice(0,200);

  // Kaynak metin tamamen büyük harfse (çizgi roman yazısı) Türkçe metin de Türkçe kurallarla büyütülür (i→İ, ı→I).
  function matchCase(source,tr) {
    const letters=String(source||'').replace(/[^A-Za-z]/g,'');
    return letters.length>=3&&letters===letters.toUpperCase()?String(tr).toLocaleUpperCase('tr'):String(tr);
  }

  // Balona sığmayan çeviriyi bir kez kısaltır. Cümlenin başı korunur; kesim, hedef
  // uzunluğun en az %60'ına ulaşan son kelime sınırında yapılır (erken cümle sonu kabul edilmez).
  // Sığacak bir sınır bulunamazsa null döner.
  function shortenToFit(text,maxChars) {
    const source=String(text||'').replace(/\s+/g,' ').trim();
    const limit=Math.floor(Number(maxChars)||0);
    if(!source||limit<8||source.length<=limit)return source;
    const budget=limit-1; // sona eklenecek "…" için yer
    const minCut=Math.max(8,Math.ceil(budget*.6));
    const head=source.slice(0,budget);
    let cut=-1;
    for(const match of head.matchAll(/\s+/g))if(match.index>=minCut)cut=match.index;
    if(cut<0){
      const boundary=head.search(/[.!?…](?=\s|$)/);
      if(boundary+1>=minCut)cut=boundary+1;
    }
    if(cut<0)return null;
    return head.slice(0,cut).replace(/[\s,;:–—-]+$/,'')+'…';
  }

  // Satır kaydırma: measure(metin)→genişlik. 25 karakterden uzun ve satıra sığmayan kelime
  // sığana kadar bölünür, sonuna "-" eklenir ve kalanı yeni satıra geçer. Sığdırılamazsa null döner.
  function wrapLines(measure,text,maxWidth,{longWord=25}={}) {
    const lines=[];
    let line='';
    for(let word of String(text).split(/\s+/).filter(Boolean)) {
      if(word.length>longWord&&measure(word)>maxWidth) {
        if(line){
          let k=0;
          for(let j=word.length-2;j>=2;j--)if(measure(line+' '+word.slice(0,j)+'-')<=maxWidth){k=j;break;}
          if(k){lines.push(line+' '+word.slice(0,k)+'-');word=word.slice(k);}
          else lines.push(line);
          line='';
        }
        while(measure(word)>maxWidth) { // uzun kelimenin kalan parçaları da sığana kadar bölünür
          let k=0;
          for(let j=word.length-2;j>=2;j--)if(measure(word.slice(0,j)+'-')<=maxWidth){k=j;break;}
          if(!k)return null;
          lines.push(word.slice(0,k)+'-');
          word=word.slice(k);
        }
      }
      const next=line?line+' '+word:word;
      if(line&&measure(next)>maxWidth){lines.push(line);line=word;}
      else line=next;
    }
    if(line)lines.push(line);
    return lines;
  }

  // Kaynak site reklamı/filigranı: URL, alan adı, "read at…", tarayıcı-çeviri grubu künyeleri (genel kurallar, siteye özel değil).
  function isAdText(text) {
    const t=String(text||'').normalize('NFKC').replace(/\s+/g,' ').trim();
    if(!t)return false;
    if(/https?:\/\/|www\s*\.|\b[a-z0-9-]{2,}\s*\.\s*(?:com|net|org|io|co|me|to|cc|xyz|site|online|club|top|info|fun|app|gg|tv|moe|ink|link|vip|pro|us|uk|ru|id)\b/i.test(t))return true;
    if(/\b(?:read|reading|read it|visit|support us|join us|follow us)\b.{0,30}\b(?:at|on)\b/i.test(t)&&/\b(?:site|website|discord|patreon|first|only|free|latest|chapters?)\b/i.test(t))return true;
    if(/\b(?:scanlat\w*|scans?|translator|translated by|tl\s*:|pr\s*:|cleaner|redrawer|typesetter|ts\s*:|qc\s*:|raw provider|discord\.gg|patreon|ko-?fi)\b/i.test(t))return true;
    return false;
  }
  function identify(regions) {
    const counts={b:0,m:0};
    return regions.map(region=>{
      const type=region.kind==='balloon'?'b':'m';
      return {...region,id:type+'-'+(++counts[type])};
    });
  }

  function matchTranslations(entries,expected) {
    const ids=new Set(expected.map(({id})=>id));
    const translations=new Map(),duplicates=new Set();
    for(const {id,text} of entries) {
      if(!ids.has(id)||typeof text!=='string'||duplicates.has(id))continue;
      if(translations.has(id)){
        translations.delete(id);
        duplicates.add(id);
      }else translations.set(id,text.trim());
    }
    return translations;
  }

  async function serverAvailable(signal) {
    const response=await fetch('/api/translate',{cache:'no-store',signal:AbortSignal.any([signal,AbortSignal.timeout(5000)])});
    if(!response.ok)return false;
    return (await response.json()).available===true;
  }

  async function serverBatch(lines,signal,extra={}) {
    const response=await fetch('/api/translate',{method:'POST',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({lines,...extra}),signal});
    const result=await response.json().catch(()=>null);
    if(!response.ok)throw Error(result?.error||'Sunucu çevirisi başarısız.');
    if(!Array.isArray(result?.translations)||result.translations.some(entry=>!entry||!regionId.test(entry.id)||typeof entry.text!=='string'))
      throw Error('Sunucu geçerli bölge kimlikleri döndürmedi.');
    return matchTranslations(result.translations,lines);
  }

  async function browserBatch(translator,lines,signal) {
    if(lines.length===1){
      const [{id,text}]=lines;
      return new Map([[id,await translator.translate(text,{signal})]]);
    }
    const input=lines.map(({id,text})=>'['+id+'] '+text).join('\n');
    const output=await translator.translate(input,{signal});
    const matches=[...output.matchAll(/\[\s*([bm])\s*[-–]\s*([1-9]\d{0,3})\s*\]\s*([\s\S]*?)(?=\[[^\]\n]{1,20}\]|$)/gi)];
    const mapped=matchTranslations(matches.map(([,type,number,text])=>({id:type.toLowerCase()+'-'+number,text})),lines);
    for(const {id,text} of lines) {
      if(mapped.get(id))continue;
      signal?.throwIfAborted();
      try {mapped.set(id,await translator.translate(text,{signal}));}
      catch(error){signal?.throwIfAborted();mapped.set(id,'');}
    }
    return mapped;
  }

  async function translate(groups,state) {
    const {signal,onError}=state;
    const result=[];
    let serverFailedHere=false,browserFailedHere=false;
    const pageLines=groups.map(({id,text})=>({id,text:translationInput(String(text||''))}));
    const translatedOnPage=new Map();
    for(let i=0;i<groups.length;i+=8){
      signal?.throwIfAborted();
      const batch=groups.slice(i,i+8);
      const lines=batch.filter(group=>regionId.test(group.id)&&group.text.trim()&&group.text.length<=800)
        .map(({id,text})=>({id,text:translationInput(text)}));
      let translations=new Map();
      const pending=[];
      for(const line of lines){
        const remembered=state.useMemory===false?'':memory.lookup(line.text);
        if(remembered)translations.set(line.id,remembered);else pending.push(line);
      }
      if(pending.length&&state.server&&!serverFailedHere){
        try {
          const extra={};
          if(state.series)extra.series=state.series;
          if(state.tone&&state.tone!=='natural')extra.tone=state.tone;
          // Bağlam: aynı sayfada bu gruptan ÖNCE ve SONRA gelen satırlar (kimlik + metin).
          // Sayfanın ilk grubunda önceki satır yoksa bölümdeki son çeviriler süreklilik için kullanılır.
          const before=pageLines.slice(Math.max(0,i-6),i).map(line=>contextLine(line,translatedOnPage.get(line.id)));
          const after=pageLines.slice(i+8,i+14).map(line=>contextLine(line));
          const context=before.length?before:(state.history||[]).slice(-6);
          if(context.length)extra.context=context;
          if(after.length)extra.nextLines=after;
          const fromServer=await serverBatch(pending,AbortSignal.any([signal,AbortSignal.timeout(14000)]),extra);
          translations=new Map([...translations,...fromServer]);
          state.serverFailures=0;
        } catch(error){
          signal.throwIfAborted();
          serverFailedHere=true;
          state.serverFailures=(state.serverFailures||0)+1;
          if(state.serverFailures>=2)state.server=false;
          onError(Error((state.server?'Bu sayfada sunucu çevirisi tamamlanamadı. ':'Sunucu çevirisi durdu. ')+error.message));
        }
      }
      const remaining=lines.filter(({id})=>!translations.get(id));
      if(remaining.length && state.browser && !state.browserFailed && !browserFailedHere) {
        try {
          const fallback=await browserBatch(state.browser,remaining,AbortSignal.any([signal,AbortSignal.timeout(9000)]));
          translations=new Map([...(translations||[]),...fallback]);
          state.browserFailures=0;
        } catch(error){
          signal.throwIfAborted();
          browserFailedHere=true;
          state.browserFailures=(state.browserFailures||0)+1;
          if(state.browserFailures>=2)state.browserFailed=true;
          onError(Error((state.browserFailed?'Tarayıcı çevirisi durdu. ':'Bu sayfada tarayıcı çevirisi tamamlanamadı. ')+error.message));
        }
      }
      for(const group of batch){
        const tr=translations?.get(group.id)?.trim()||'';
        result.push({...group,tr:tr && !unchanged(group.text,tr)?tr:''});
        if(tr)translatedOnPage.set(group.id,tr);
        if(tr&&(state.history||=[]))state.history.push(tr.slice(0,200));
      }
      if(state.history?.length>12)state.history.splice(0,state.history.length-12);
    }
    return result;
  }
  globalThis.MangaTranslate={wrapLines,shortenToFit,matchCase,isAdText,identify,translate,serverAvailable,memory,memoryNorm};
})();
