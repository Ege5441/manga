// KuroManga hizmet çalışanı: uygulama kabuğu + okunan bölümler çevrimdışı çalışır.
const VERSION='v2';
const SHELL='shell-'+VERSION,PAGES='api-'+VERSION,IMAGES='images-'+VERSION,LIBS='libs-'+VERSION;
const MAX_IMAGES=400;
const isBlob=url=>url.hostname.endsWith('.public.blob.vercel-storage.com')||url.pathname.startsWith('/_blob/');
const isLib=url=>['cdn.tailwindcss.com','cdnjs.cloudflare.com','fonts.googleapis.com','fonts.gstatic.com'].includes(url.hostname);

self.addEventListener('install',event=>{
  event.waitUntil(caches.open(SHELL).then(cache=>cache.addAll(['/','/manifest.webmanifest','/icon.svg','/live.js','/manga-pictures.js'])).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  const keep=new Set([SHELL,PAGES,IMAGES,LIBS]);
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>!keep.has(key)).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});

async function networkFirst(request,name) {
  const cache=await caches.open(name);
  try {
    const response=await fetch(request);
    if(response.ok)cache.put(request,response.clone());
    return response;
  } catch(error) {
    const cached=await cache.match(request);
    if(cached)return cached;
    throw error;
  }
}
async function staleWhileRevalidate(request,name) {
  const cache=await caches.open(name);
  const cached=await cache.match(request);
  const update=fetch(request).then(response=>{if(response.ok||response.type==='opaque')cache.put(request,response.clone());return response;}).catch(()=>cached);
  return cached||update;
}
async function cacheImage(request) {
  const cache=await caches.open(IMAGES);
  const cached=await cache.match(request.url);
  if(cached)return cached;
  try {
    // CORS ile alınan yanıtlar kotayı şişirmez; başarısız olursa doğrudan ağa düşülür.
    const response=await fetch(request.url,{mode:'cors',credentials:'omit'});
    if(response.ok){
      cache.put(request.url,response.clone());
      const keys=await cache.keys();
      for(const key of keys.slice(0,Math.max(0,keys.length-MAX_IMAGES)))cache.delete(key);
    }
    return response;
  } catch {return fetch(request);}
}

self.addEventListener('fetch',event=>{
  const {request}=event;
  if(request.method!=='GET')return;
  const url=new URL(request.url);
  if(url.origin===location.origin) {
    if(url.pathname.startsWith('/yonetim')||url.pathname.startsWith('/api/translate')||url.pathname.startsWith('/api/source'))return;
    if(url.pathname==='/api/manga') {
      const route=url.searchParams.get('route')||'';
      if(url.searchParams.get('scope')==='admin'||route==='session'||route==='glossary'||route==='health')return;
      return event.respondWith(networkFirst(request,PAGES));
    }
    if(url.pathname.startsWith('/_blob/'))return event.respondWith(cacheImage(request));
    if(request.mode==='navigate')return event.respondWith(networkFirst(request,SHELL).catch(()=>caches.match('/')));
    if(/\.(?:js|webmanifest|svg)$/.test(url.pathname)&&!url.pathname.startsWith('/ocr/'))return event.respondWith(staleWhileRevalidate(request,SHELL));
    return;
  }
  if(isBlob(url)&&request.destination==='image')return event.respondWith(cacheImage(request));
  if(isLib(url))return event.respondWith(staleWhileRevalidate(request,LIBS));
});
