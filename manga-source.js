(function () {
  const reader = '#chapter-reader,#chapter-images,.chapter-images,.reader-pages,.reading-content,#readerarea,.chapter-content,.chapter-reader,.wp-manga-chapter-img,.page-break';
  const chrome = 'header,footer,nav,aside,[role="navigation"],.comments,.related,.chapter-navigation';
  const imageAttrs = ['data-src', 'data-original', 'data-lazy-src', 'data-url', 'data-original-src', 'data-lazy'];
  const junk = /(?:^|[/_.-])(?:logo|avatar|banner|placeholder|spacer|spinner|loading|advertisement|favicon|icon|pixel)(?:[/_.-]|$)/i;

  function urlsFor(img, base) {
    const urls = new Set();
    const add = value => {
      if (!value || junk.test(value.split('?')[0])) return;
      try {
        const url = new URL(value, base||undefined);
        if (/^(https:|data:|cid:)$/.test(url.protocol) &&
            (url.protocol !== 'data:' || /^data:image\/(?:png|jpe?g|webp|avif|gif);/i.test(value))) urls.add(url.href);
      } catch {}
    };
    const addSet = value => {
      if (!value) return;
      const entries = value.split(/,(?=\s*(?:https?:|\/|[\w.-]+\.(?:png|jpe?g|webp|avif)))/i)
        .map(entry => entry.trim().split(/\s+/))
        .sort((a,b) => (parseFloat(b[1])||0)-(parseFloat(a[1])||0));
      for(const [url] of entries)add(url);
    };
    for(const attr of imageAttrs)add(img.getAttribute(attr));
    for(const source of img.closest('picture')?.querySelectorAll('source') || []) {
      addSet(source.getAttribute('data-srcset'));
      addSet(source.getAttribute('srcset'));
    }
    addSet(img.getAttribute('data-srcset'));
    addSet(img.getAttribute('srcset'));
    add(img.getAttribute('src'));
    return [...urls];
  }

  function pageList(html, base) {
    const template = document.createElement('template');
    template.innerHTML = html;
    const baseHref=template.content.querySelector('base[href]')?.getAttribute('href');
    if(baseHref) {
      try {const candidate=new URL(baseHref,base);if(candidate.protocol==='https:')base=candidate.href;} catch {}
    }
    const images=[...template.content.querySelectorAll('img')].filter(img=>!img.closest(chrome));
    const indexed=images.filter(img=>/^\d{1,4}$/.test(img.getAttribute('data-page-index')||''));
    const labeled=images.filter(img=>/^(?:page|sayfa)\s*\d+/i.test(img.getAttribute('alt')||''));
    const contained=images.filter(img=>img.closest(reader));
    const pool=indexed.length?indexed:labeled.length?labeled:contained.length?contained:images;
    if(!indexed.length && !labeled.length && !contained.some(img=>urlsFor(img,base).length)) {
      const alternatives=[];
      const seen=new Set();
      for(const markup of template.content.querySelectorAll('noscript')) {
        if(!markup.closest(reader))continue;
        const fallback=document.createElement('template');
        fallback.innerHTML=markup.firstElementChild?markup.innerHTML:markup.textContent;
        for(const img of fallback.content.querySelectorAll('img')) {
          const urls=urlsFor(img,base);
          if(urls.length&&!seen.has(urls[0])){
            alternatives.push(urls);
            seen.add(urls[0]);
          }
        }
      }
      if(alternatives.length>350)throw Error('Bir bölümde en fazla 350 sayfa işlenebilir.');
      if(alternatives.length)return alternatives.map((urls,index)=>({number:index+1,urls}));
    }
    if(indexed.length || labeled.length) {
      const pages=new Map();
      const key=img=>indexed.length?Number(img.getAttribute('data-page-index')):Number(img.getAttribute('alt').match(/\d+/)[0]);
      const offset=pool.some(img=>key(img)===0)?1:0;
      for(const img of pool) {
        const number=key(img)+offset;
        if(number>350)throw Error('Kaynakta geçersiz sayfa numarası bulundu.');
        pages.set(number,[...new Set([...(pages.get(number)||[]),...urlsFor(img,base)])]);
      }
      return Array.from({length:Math.max(...pages.keys())},(_,i)=>({number:i+1,urls:pages.get(i+1)||[]}));
    }
    const seen=new Set();
    const candidates=pool.map(img=>({img,urls:urlsFor(img,base)})).filter(({img,urls})=>{
      if(contained.length)return true;
      return urls.some(url=>/\/(?:chapters?|manga|webtoons?)\//i.test(url)) ||
        Number(img.getAttribute('width'))>=400 || Number(img.getAttribute('height'))>=550;
    });
    const pages=[];
    for(const {urls} of candidates) {
      const main=urls[0];
      if(main && seen.has(main))continue;
      if(main)seen.add(main);
      pages.push({number:pages.length+1,urls});
    }
    if(pages.length>350)throw Error('Bir bölümde en fazla 350 sayfa işlenebilir.');
    return pages;
  }

  async function fetchSource(kind,url,signal) {
    const abort=AbortSignal.timeout(15500);
    const response=await fetch('/api/source?kind='+kind+'&url='+encodeURIComponent(url),
      {signal:signal?AbortSignal.any([signal,abort]):abort,cache:'no-store'});
    if(!response.ok) {
      const details=await response.json().catch(()=>null);
      const error=Error(details?.error||'Kaynak isteği başarısız (HTTP '+response.status+').');
      error.status=details?.sourceStatus||response.status;
      error.sessionExpired=response.status===401;
      throw error;
    }
    return response;
  }

  async function loadPicture(page,archive,decodePart,signal) {
    const deadline=AbortSignal.timeout(16000);
    const requestSignal=signal?AbortSignal.any([signal,deadline]):deadline;
    let failure;
    for(const url of page.urls.slice(0,4)) {
      if(signal?.aborted)throw signal.reason;
      if(deadline.aborted)break;
      try {
        const embedded=archive.images.get(url)||archive.images.get(url.split(/[?#]/)[0]);
        let blob;
        if(embedded) blob=new Blob([decodePart(embedded.body,embedded.encoding)],{type:embedded.type});
        else if(url.startsWith('data:'))blob=await (await fetch(url,{signal:requestSignal})).blob();
        else if(url.startsWith('https:'))blob=await (await fetchSource('image',url,requestSignal)).blob();
        else continue;
        const bitmap=await createImageBitmap(blob);
        if(bitmap.width>=160 && bitmap.height>=180)return {blob,bitmap};
        bitmap.close();
        failure=Error('Gelen görsel bir manga sayfası boyutunda değil.');
      } catch(error) {
        if(signal?.aborted)throw signal.reason;
        if(error.sessionExpired)throw error;
        failure=error;
      }
    }
    throw deadline.aborted?Error('Sayfa görseli zamanında yanıt vermedi.'):failure||Error('Sayfa için görsel adresi bulunamadı.');
  }
  globalThis.MangaSource={pageList,fetchSource,loadPicture};
})();
