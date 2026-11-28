(function () {
  const normalize=text=>text.normalize('NFKC').replace(/\s+/g,' ').trim().toLocaleLowerCase('en');
  const unchanged = (source,output) => normalize(source)===normalize(output);
  const regionId=/^[bm]-[1-9]\d{0,3}$/;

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
    for(let i=0;i<groups.length;i+=8){
      signal?.throwIfAborted();
      const batch=groups.slice(i,i+8);
      const lines=batch.filter(group=>regionId.test(group.id)&&group.text.trim()&&group.text.length<=800)
        .map(({id,text})=>({id,text}));
      let translations;
      if(lines.length&&state.server){
        try {
          translations=await serverBatch(lines,AbortSignal.any([signal,AbortSignal.timeout(14000)]));
        } catch(error){
          signal.throwIfAborted();
          state.server=false;
          onError(Error('Sunucu çevirisi durdu. '+error.message));
        }
      }
      const remaining=lines.filter(({id})=>!translations?.get(id));
      if(remaining.length && state.browser && !state.browserFailed) {
        try {
          const fallback=await browserBatch(state.browser,remaining,AbortSignal.any([signal,AbortSignal.timeout(9000)]));
          translations=new Map([...(translations||[]),...fallback]);
        }
        catch(error){signal.throwIfAborted();state.browserFailed=true;onError(Error('Tarayıcı çevirisi durdu. '+error.message));}
      }
      for(const group of batch){
        const tr=translations?.get(group.id)?.trim()||'';
        result.push({...group,tr:tr && !unchanged(group.text,tr)?tr:''});
      }
    }
    return result;
  }
  globalThis.MangaTranslate={identify,translate,serverAvailable};
})();
