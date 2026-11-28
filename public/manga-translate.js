(function () {
  const normalize=text=>text.normalize('NFKC').replace(/\s+/g,' ').trim().toLocaleLowerCase('en');
  const unchanged = (source,output) => normalize(source)===normalize(output);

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
    if(!Array.isArray(result?.translations)||result.translations.length!==lines.length ||
      result.translations.some(text=>typeof text!=='string'))throw Error('Çeviri sayısı kaynak metinle uyuşmuyor.');
    return result.translations;
  }

  async function browserBatch(translator,lines,signal) {
    const input=lines.map((text,i)=>'['+(i+1)+'] '+text).join('\n');
    const output=await translator.translate(input,{signal});
    const matches=[...output.matchAll(/\[\s*(\d+)\s*\]\s*([\s\S]*?)(?=\[\s*\d+\s*\]|$)/g)];
    if(matches.length===lines.length && matches.every((match,i)=>Number(match[1])===i+1 && match[2].trim()))
      return matches.map(match=>match[2].trim());
    const result=[];
    for(const line of lines) {
      signal?.throwIfAborted();
      try {result.push(await translator.translate(line,{signal}));}
      catch(error){signal?.throwIfAborted();result.push('');}
    }
    return result;
  }

  async function translate(groups,state) {
    const {signal,onError}=state;
    const result=[];
    for(let i=0;i<groups.length;i+=8){
      signal?.throwIfAborted();
      const batch=groups.slice(i,i+8);
      const eligible=batch.filter(group=>group.text.trim()&&group.text.length<=800);
      const lines=eligible.map(group=>group.text);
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
      if(lines.length && !translations && state.browser && !state.browserFailed) {
        try {translations=await browserBatch(state.browser,lines,AbortSignal.any([signal,AbortSignal.timeout(9000)]));}
        catch(error){signal.throwIfAborted();state.browserFailed=true;onError(Error('Tarayıcı çevirisi durdu. '+error.message));}
      }
      for(const group of batch){
        const tr=translations?.[eligible.indexOf(group)]?.trim()||'';
        result.push({...group,tr:tr && !unchanged(group.text,tr)?tr:''});
      }
    }
    return result;
  }
  globalThis.MangaTranslate={translate,serverAvailable};
})();
