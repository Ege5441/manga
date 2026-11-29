import {authorized,sameOrigin} from '../lib/session.js';
import {glossary} from '../lib/store.js';
import {relevantTerms} from '../lib/validate.js';
import {
  buildInstructions,cleanContext,providerName,reconcileTranslations,regionId,viaAnthropic,viaOpenAI
} from '../lib/translate-core.js';

const validContextList=value=>Array.isArray(value)&&value.length<=6&&
  value.every(line=>typeof line==='string'&&line.length<=200);

export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  if(!authorized(req))return res.status(401).json({error:'Çeviri için yönetici girişi yap.'});
  const provider=providerName();
  if(req.method==='GET')return res.json({available:!!provider,provider});
  if(req.method!=='POST')return res.status(405).json({error:'Geçersiz istek.'});
  if(!sameOrigin(req))return res.status(403).json({error:'İstek reddedildi.'});
  if(!provider)return res.status(503).json({error:'Sunucu çevirisi yapılandırılmadı.'});
  const {lines,series,context,nextLines,tone}=req.body||{};
  if(!Array.isArray(lines)||lines.length<1||lines.length>12||
     lines.some(line=>!line||typeof line.id!=='string'||!regionId.test(line.id)||
       typeof line.text!=='string'||!line.text.trim()||line.text.length>800)||
     new Set(lines.map(({id})=>id)).size!==lines.length||
     (context!==undefined&&!validContextList(context))||
     (nextLines!==undefined&&!validContextList(nextLines))||
     (series!==undefined&&(typeof series!=='string'||series.length>120))||
     (tone!==undefined&&!['natural','formal','casual'].includes(tone)))
    return res.status(400).json({error:'Çeviri metinleri geçersiz.'});
  try {
    const terms=series?.trim()?relevantTerms(await glossary(series).catch(()=>[]),lines.map(({text})=>text)):[];
    const instructions=buildInstructions({terms,context:cleanContext(context),nextLines:cleanContext(nextLines),tone});
    const call=()=>provider==='anthropic'
      ?viaAnthropic(process.env.MANGA_ANTHROPIC_API_KEY,lines,instructions)
      :viaOpenAI(process.env.MANGA_OPENAI_API_KEY,lines,instructions);
    let result=reconcileTranslations(await call(),lines);
    if(result.missing.length||result.extra.length) {
      console.warn('[translate] Kimlik uyuşmazlığı, yeniden deneniyor. Eksik:',result.missing,'Fazla:',result.extra);
      const retry=reconcileTranslations(await call(),lines);
      // Daha az eksik olan denemeyi kullan.
      if(retry.missing.length<=result.missing.length)result=retry;
      if(result.missing.length||result.extra.length)
        console.warn('[translate] İkinci denemede de uyuşmazlık; kısmi çeviri kabul edildi. Eksik (boş):',result.missing,'Yoksayılan:',result.extra);
    }
    return res.json({translations:result.translations,provider,glossaryTerms:terms.length,
      ...(result.missing.length?{missing:result.missing}:{})});
  } catch(error) {
    if(error.provider)return res.status(502).json({error:error.message});
    return res.status(502).json({error:'Sunucu geçerli bir çeviri döndürmedi.'});
  }
}
