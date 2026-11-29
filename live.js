const live = async route => {
    const response = await fetch('/api/manga?route=' + encodeURIComponent(route), {cache:'no-store'});
    const result = await response.json();
    if (!response.ok) throw Error(result.error || 'Sunucu yanıt vermedi.');
    return result;
};
const escapeText = value => String(value).replace(/[&<>"']/g, char => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
})[char]);
const seriesKey = name => name.trim().normalize().toLocaleLowerCase('tr');
let readerRequest = 0;
const seriesPath=name=>'/'+encodeURIComponent(name.trim().replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-+|-+$/g,'')||'seri')+'.html';


function generateMangaCoverSVG(manga) {
    if (!manga.cover) return '<div class="h-full grid place-items-center bg-rose-950 text-rose-200"><i class="fa-solid fa-book-open text-4xl"></i></div>';
    return '<img loading="lazy" class="w-full h-full object-cover object-top" alt="" src="'+escapeText(manga.cover)+'">';
}
function generateMangaPageSVG(_manga, _chapter, index) {
    const page = state.reader.pages[index];
    if (!page?.blob) return '<p class="p-10 text-center text-rose-300">Sayfa '+(page?.number || index+1)+' eksik</p>';
    return '<img class="w-full h-auto" data-page-image="'+escapeText(page.blob)+'" alt="Sayfa '+page.number+'">';
}
function mountReaderImages(container) {
    container.querySelectorAll('[data-page-image]').forEach((image,index)=>
        MangaPictures.mount(image,image.dataset.pageImage,index<2));
}
async function loadPublishedCatalog(expected) {
    let records;
    const metas = new Map((await live('series').catch(() => [])).map(meta => [meta.key, meta]));
    const fmt = iso => iso ? new Date(iso).toLocaleDateString('tr-TR', {day:'numeric', month:'short', year:'numeric'}) : '';
    for (let attempt=0; attempt<5; attempt++) {
        records=await live('chapters');
        if (!expected || records.some(record=>record.id===expected)) break;
        if (attempt<4) await new Promise(resolve=>setTimeout(resolve,1000));
    }
    if (expected && !records.some(record=>record.id===expected))
        throw Error('Bölüm henüz sunucu kataloğunda görünmüyor. Biraz sonra bağlantıyı tekrar aç.');
    const groups = new Map();
    for (const record of records) {
        const key = seriesKey(record.name);
        const stamp = Date.parse(record.updatedAt) || 0;
        if (!groups.has(key)) {
            const meta = metas.get(key) || {};
            groups.set(key, {
                id:groups.size+1, title:record.name, cover:record.cover, customCover:record.customCover,
                altTitle:meta.altTitle||'', author:meta.author||'', artist:meta.artist||'',
                synopsis:meta.synopsis||'', genres:meta.genres||[], status:meta.status||'Yayımlandı', updatedAt:'',
                rating:0, popularity:0, latestChapter:0, addedOrder:Infinity, chapters:[]
            });
        }
        const series=groups.get(key);
        if (stamp > series.popularity) { series.popularity = stamp; series.updatedAt = fmt(record.updatedAt); }
        series.addedOrder = Math.min(series.addedOrder, stamp) || stamp;
        if(!series.customCover && record.customCover){series.cover=record.cover;series.customCover=true;}
        const number=Number(record.number);
        series.latestChapter=Math.max(series.latestChapter,number);
        series.chapters.push({id:record.id,number,title:'',date:fmt(record.updatedAt),format:record.format});
    }
    MANGA_DATA=[...groups.values()].map(series => ({...series, addedOrder:series.addedOrder === Infinity ? 0 : series.addedOrder}));
    state.favorites=MANGA_DATA.filter(manga=>favoriteNames.includes(seriesKey(manga.title))).map(manga=>manga.id);
    MANGA_DATA.sort((a, b) => b.popularity - a.popularity);
    MANGA_DATA.forEach((manga, index) => { manga.id = index + 1; });
    state.favorites=MANGA_DATA.filter(manga=>favoriteNames.includes(seriesKey(manga.title))).map(manga=>manga.id);
    const series=MANGA_DATA[0];
    const hero=document.getElementById('heroSection');
    hero.classList.toggle('hidden',!series);
    if(series){
        document.getElementById('featuredTitle').textContent=series.title;
        document.getElementById('featuredDetails').textContent='Bölüm '+series.latestChapter;
        document.getElementById('featuredCover').innerHTML=generateMangaCoverSVG(series);
        document.getElementById('featuredRead').onclick=()=>openReader(series.id,series.latestChapter);
        for(const id of ['featuredCover','featuredSeries'])document.getElementById(id).onclick=()=>openSeriesModal(series.id);
    }
    renderGenrePills();
    renderContinueReading();
    updateFavBadge();
    renderMangaGrid();
    renderTopSidebar();
}
function reloadPublished() {
    loadPublishedCatalog().catch(error=>showToast('Katalog alınamadı: '+error.message,'info'));
}

function saveProgress(chapterId, page, total) {
    if (!chapterId) return;
    progress[chapterId] = page;
    if (total && page >= total - 1) { readChapters.add(chapterId); delete progress[chapterId]; }
    writeJSON('manga_progress', progress);
    writeJSON('manga_read', [...readChapters].slice(-2000));
    writeJSON('manga_last', {chapterId, at: Date.now()});
}
function renderContinueReading() {
    const last = readJSON('manga_last', null);
    const host = document.getElementById('continueCard');
    if (!host) return;
    host.hidden = true;
    if (!last) return;
    for (const manga of MANGA_DATA) {
        const chapter = manga.chapters.find(item => item.id === last.chapterId);
        if (!chapter) continue;
        const page = Number(progress[chapter.id] || 0);
        host.hidden = false;
        host.querySelector('[data-continue-text]').textContent = manga.title + ' · Bölüm ' + chapter.number + (page ? ' · sayfa ' + (page + 1) : '');
        host.querySelector('button').onclick = () => openReader(manga.id, chapter.number);
        return;
    }
}
fetch('/api/manga?route=session', {cache:'no-store'}).then(r => r.json()).then(v => {
    document.getElementById('adminLink').hidden = !v.admin;
}).catch(() => {});
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
