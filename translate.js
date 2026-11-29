import {authorized,sameOrigin} from '../lib/session.js';
import {glossary} from '../lib/store.js';
import {relevantTerms} from '../lib/validate.js';
import {
  buildInstructions,cleanContext,providerName,regionId,validateTranslations,viaAnthropic,viaOpenAI
} from '../lib/translate-core.js';

export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  if(!authorized(req))return res.status(401).json({error:'Çeviri için yönetici girişi yap.'});
  const provider=providerName();
  if(req.method==='GET')return res.json({available:!!provider,provider});
  if(req.method!=='POST')return res.status(405).json({error:'Geçersiz istek.'});
  if(!sameOrigin(req))return res.status(403).json({error:'İstek reddedildi.'});
  if(!provider)return res.status(503).json({error:'Sunucu çevirisi yapılandırılmadı.'});
  const {lines,series,context,tone}=req.body||{};
  if(!Array.isArray(lines)||lines.length<1||lines.length>12||
     lines.some(line=>!line||typeof line.id!=='string'||!regionId.test(line.id)||
       typeof line.text!=='string'||!line.text.trim()||line.text.length>800)||
     new Set(lines.map(({id})=>id)).size!==lines.length||
     (series!==undefined&&(typeof series!=='string'||series.length>120))||
     (tone!==undefined&&!['natural','formal','casual'].includes(tone)))
    return res.status(400).json({error:'Çeviri metinleri geçersiz.'});
  try {
    const terms=series?.trim()?relevantTerms(await glossary(series).catch(()=>[]),lines.map(({text})=>text)):[];
    const instructions=buildInstructions({terms,context:cleanContext(context),tone});
    const raw=provider==='anthropic'
      ?await viaAnthropic(process.env.MANGA_ANTHROPIC_API_KEY,lines,instructions)
      :await viaOpenAI(process.env.MANGA_OPENAI_API_KEY,lines,instructions);
    return res.json({translations:validateTranslations(raw,lines),provider,glossaryTerms:terms.length});
  } catch(error) {
    if(error.provider)return res.status(502).json({error:error.message});
    return res.status(502).json({error:'Sunucu geçerli bir çeviri döndürmedi.'});
  }
}
