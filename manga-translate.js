(function () {
  const normalize=text=>text.normalize('NFKC').replace(/\s+/g,' ').trim().toLocaleLowerCase('en');
  const unchanged = (source,output) => normalize(source)===normalize(output);
  const regionId=/^[bm]-[1-9]\d{0,3}$/;
  const creditLine=/^(?:(?:read|visit|follow|support)\s+(?:(?:the|our|this)\s+)?(?:official (?:site|release)|(?:(?:us|series|chapter|comic|manga|manhwa)\s+)?(?:at|on)\s+(?:https?:\/\/|www\.|[^\s]+\.[a-z]{2,}\b))|(?:translation|typesetting|proofreading|cleaning|scanlation)\s+by\b)/i;
  function translationInput(text) {
    const cleaned=text.replace(/\b(IT|THAT|HE|SHE|WHAT|WHO|WHERE|WHEN|HERE|THERE)[’']6\b/gi,"$1'S");
    if(/[a-z]/.test(cleaned)||!/[A-Z]/.test(cleaned))return cleaned;
    return cleaned.toLowerCase().replace(/(^|[.!?]\s+)([a-z])/g,(_,prefix,letter)=>prefix+letter.toUpperCase())
      .replace(/\bi\b/g,'I').replace(/\b(?:xp|hp|mp)\b/g,word=>word.toUpperCase());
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

  async function serverBatch(lines,signal) {
    const response=await fetch('/api/translate',{method:'POST',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({lines}),signal});
    const result=await response.json().catch(()=>null);
    if(!response.ok)throw Error(result?.error||'Sunucu çevirisi başarısız.');
    if(!Array.isArray(result?.translations)||result.translations.some(entry=>!entry||!regionId.test(entry.id)||typeof entry.text!=='string'))
      throw Error('Sunucu geçerli bölge kimlikleri döndürmedi.');
    return matchTranslations(result.translations,lines);
  }

  async function browserBatch(translator,lines,signal) {
    const translations=new Map();
    let rejection;
    for(let i=0;i<lines.length;i+=3){
      const batch=lines.slice(i,i+3);
      const results=await Promise.allSettled(batch.map(async ({text})=>translator.translate(text,{signal})));
      for(const [index,result] of results.entries()){
        if(result.status==='fulfilled')translations.set(batch[index].id,result.value);
        else rejection=result.reason;
      }
      if(signal.aborted)break;
    }
    if(!translations.size&&rejection)throw rejection;
    return translations;
  }

  async function translate(groups,state) {
    const {signal,onError}=state;
    const result=[];
    let serverFailedHere=false,browserFailedHere=false;
    for(let i=0;i<groups.length;i+=8){
      signal?.throwIfAborted();
      const batch=groups.slice(i,i+8);
      const lines=batch.filter(group=>regionId.test(group.id)&&group.text.trim()&&group.text.length<=800)
        .map(({id,text})=>({id,text:translationInput(text)}));
      let translations;
      if(lines.length&&state.server&&!serverFailedHere){
        try {
          translations=await serverBatch(lines,AbortSignal.any([signal,AbortSignal.timeout(14000)]));
          state.serverFailures=0;
        } catch(error){
          signal.throwIfAborted();
          serverFailedHere=true;
          state.serverFailures=(state.serverFailures||0)+1;
          if(state.serverFailures>=2)state.server=false;
          onError(Error((state.server?'Bu sayfada sunucu çevirisi tamamlanamadı. ':'Sunucu çevirisi durdu. ')+error.message));
        }
      }
      const remaining=lines.filter(({id,text})=>!translations?.get(id)||unchanged(text,translations.get(id)));
      for(const {id} of remaining)translations?.delete(id);
      if(remaining.length && !state.browserFailed && !browserFailedHere) {
        try {
          const browser=state.browser||await state.getBrowser?.();
          if(browser){
            const fallback=await browserBatch(browser,remaining,AbortSignal.any([signal,AbortSignal.timeout(9000)]));
            signal.throwIfAborted();
            translations=new Map([...(translations||[]),...fallback]);
            state.browserFailures=0;
          }
        } catch(error){
          signal.throwIfAborted();
          browserFailedHere=true;
          state.browserFailures=(state.browserFailures||0)+1;
          if(state.browserFailures>=2)state.browserFailed=true;
          onError(Error((state.browserFailed?'Tarayıcı çevirisi durdu. ':'Bu sayfada tarayıcı çevirisi tamamlanamadı. ')+error.message));
        }
      }
      for(const group of batch){
        const value=translations?.get(group.id);
        const tr=typeof value==='string'?value.trim():'';
        result.push({...group,tr:tr && !unchanged(group.text,tr)?tr:''});
      }
    }
    return result;
  }
  globalThis.MangaTranslate={identify,translate,serverAvailable,isCredit:text=>creditLine.test(text)};
})();
