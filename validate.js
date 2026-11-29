import {createHash} from 'node:crypto';

export const idPattern=/^[a-f0-9]{32}$/;
export const visibilities=['public','unlisted','private'];
export const statuses=['Devam Ediyor','Tamamlandı','Ara Verdi','Yayımlandı'];
export const seriesKey=value=>value.trim().normalize().toLocaleLowerCase('tr');
export const seriesHash=name=>createHash('sha256').update(seriesKey(name)).digest('hex').slice(0,32);
export const chapterId=(name,number)=>
  createHash('sha256').update(JSON.stringify([seriesKey(name),String(Number(number))])).digest('hex').slice(0,32);

const text=(value,max)=>typeof value==='string'&&value.length<=max;

export function cleanMeta(input) {
  if(!input||typeof input!=='object')return null;
  const meta={
    altTitle:input.altTitle??'',author:input.author??'',artist:input.artist??'',
    synopsis:input.synopsis??'',status:input.status??'Devam Ediyor',genres:input.genres??[]
  };
  if(![meta.altTitle,meta.author,meta.artist].every(value=>text(value,120))||!text(meta.synopsis,2000))return null;
  if(!statuses.includes(meta.status))return null;
  if(!Array.isArray(meta.genres)||meta.genres.length>8||!meta.genres.every(g=>text(g,30)))return null;
  return {
    altTitle:meta.altTitle.trim(),author:meta.author.trim(),artist:meta.artist.trim(),
    synopsis:meta.synopsis.trim(),status:meta.status,
    genres:[...new Set(meta.genres.map(g=>g.trim()).filter(Boolean))]
  };
}

export function cleanTerms(terms) {
  if(!Array.isArray(terms)||terms.length>300)return null;
  const seen=new Set(),result=[];
  for(const term of terms) {
    if(!term||!text(term.en,80)||!text(term.tr,80))return null;
    const en=term.en.trim(),tr=term.tr.trim();
    if(!en||!tr)continue;
    const key=en.toLocaleLowerCase('en');
    if(seen.has(key))continue;
    seen.add(key);result.push({en,tr});
  }
  return result;
}

// Sözlükten, verilen metinlerde geçen terimleri seçer (istem boyutunu küçük tutar).
export function relevantTerms(terms,texts,limit=40) {
  const haystack=texts.join('\n').toLocaleLowerCase('en');
  return (terms||[]).filter(({en})=>haystack.includes(en.toLocaleLowerCase('en'))).slice(0,limit);
}
