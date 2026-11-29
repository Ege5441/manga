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
        if (!groups.has(key)) groups.set(key, {
            id:groups.size+1, title:record.name, cover:record.cover, customCover:record.customCover, altTitle:'', author:'', artist:'',
            synopsis:'', genres:[], status:'Yayımlandı', updatedAt:'', rating:0, popularity:0,
            latestChapter:0, addedOrder:records.length-groups.size, chapters:[]
        });
        const series=groups.get(key);
        if(!series.customCover && record.customCover){series.cover=record.cover;series.customCover=true;}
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
