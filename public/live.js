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

function generateMangaCoverSVG(manga) {
    if (!manga.cover) return '<div class="h-full grid place-items-center bg-rose-950 text-rose-200"><i class="fa-solid fa-book-open text-4xl"></i></div>';
    return '<img loading="lazy" class="w-full h-full object-cover object-top" alt="" src="'+escapeText(manga.cover)+'">';
}
function generateMangaPageSVG(_manga, _chapter, index) {
    const page = state.reader.pages[index];
    if (!page?.blob) return '<p class="p-10 text-center text-rose-300">Sayfa '+(page?.number || index+1)+' eksik</p>';
    return '<img class="w-full h-auto" src="'+escapeText(page.blob)+'" alt="Sayfa '+page.number+'">';
}
async function loadPublishedCatalog() {
    const records = await live('chapters');
    const groups = new Map();
    for (const record of records) {
        const key = seriesKey(record.name);
        if (!groups.has(key)) groups.set(key, {
            id:groups.size+1, title:record.name, cover:record.cover, altTitle:'', author:'', artist:'',
            synopsis:'', genres:[], status:'Yayımlandı', updatedAt:'', rating:0, popularity:0,
            latestChapter:0, addedOrder:records.length-groups.size, chapters:[]
        });
        const series=groups.get(key);
        const number=Number(record.number);
        series.latestChapter=Math.max(series.latestChapter,number);
        series.chapters.push({id:record.id,number,title:'',date:''});
    }
    MANGA_DATA=[...groups.values()];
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
    updateFavBadge();
    renderMangaGrid();
    renderTopSidebar();
}
function reloadPublished() {
    loadPublishedCatalog().catch(error=>showToast('Katalog alınamadı: '+error.message,'info'));
}
