(function () {
  function mount(image,url,eager=true) {
    image.closest('.manga-picture')?.replaceWith(image);
    image.hidden=false;
    const picture=document.createElement('div');
    picture.className='manga-picture';
    const status=document.createElement('p');
    status.textContent=image.alt+' yükleniyor…';
    status.setAttribute('role','status');
    image.before(picture);
    picture.append(status,image);
    image.loading=eager?'eager':'lazy';
    image.decoding='async';
    let fallback=false;
    image.addEventListener('load',()=>{
      if(!picture.isConnected)return;
      status.hidden=true;
      if(image.naturalHeight>image.naturalWidth*3)image.classList.add('long-page');
    },{once:true});
    image.addEventListener('error',async()=>{
      if(!picture.isConnected)return;
      if(fallback)return;
      fallback=true;
      try {
        const result=await fetch(url,{signal:AbortSignal.timeout(8000)});
        if(!result.ok)throw Error('Failed to load image');
        const bitmap=await createImageBitmap(await result.blob());
        try{
          if(!picture.isConnected || image.src!==new URL(url,location.href).href)return;
          const fragment=document.createDocumentFragment();
          for(let y=0;y<bitmap.height;y+=4096){
            const canvas=document.createElement('canvas');
            canvas.width=bitmap.width;canvas.height=Math.min(4096,bitmap.height-y);
            canvas.style.cssText='display:block;width:100%;height:auto';
            canvas.setAttribute('aria-label',image.alt);
            canvas.getContext('2d').drawImage(bitmap,0,y,canvas.width,canvas.height,0,0,canvas.width,canvas.height);
            fragment.append(canvas);
          }
          image.hidden=true;
          status.hidden=true;
          picture.append(fragment);
        }finally{bitmap.close();}
      }catch {
        if(!picture.isConnected)return;
        status.textContent=image.alt+' yüklenemedi. ';
        const link=document.createElement('a');
        link.href=url;link.textContent='Görseli aç';
        link.addEventListener('click',event=>event.stopPropagation());
        status.append(link);
      }
    },{once:true});
    image.src=url;
  }
  globalThis.MangaPictures={mount};
})();
