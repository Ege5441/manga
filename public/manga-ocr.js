(function () {
  const area=box=>(box.right-box.x)*(box.bottom-box.y);
  const intersection=(a,b)=>Math.max(0,Math.min(a.right,b.right)-Math.max(a.x,b.x))*
    Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y));
  const union=(a,b)=>({x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),right:Math.max(a.right,b.right),bottom:Math.max(a.bottom,b.bottom)});
  const clean=text=>text.replace(/([A-Za-z])-\s*\r?\n\s*([A-Za-z])/g,'$1$2')
    .replace(/(^|\s)\|(?=\s+(?:am|was|will|can|have|had|would|should|must)\b)/gi,'$1I')
    .replace(/\s+/g,' ').trim();
  const short=/^(?:I|a|oh|ah+|uh+|eh|um|hm+|ha+|no|yes|ok|hey|ow|go|hi|yo|why|what|ugh|huh|shh|wait|wow)[!?.,…]*$/i;

  function reliable(text,confidence,enclosed) {
    const words=text.match(/[A-Za-z]+(?:['’][A-Za-z]+)?/g)||[];
    if(short.test(text))return confidence>=(enclosed?40:64);
    if(words.length===1)return words[0].length>=3 && /[aeiouy]/i.test(words[0]) && confidence>=(enclosed?54:85);
    return words.length>1 && words.some(word=>word.length>=3 && /[aeiouy]/i.test(word)) && confidence>=(enclosed?48:69);
  }

  function lightRegions(data,width,height) {
    const seen=new Uint8Array(width*height);
    const queue=new Int32Array(seen.length);
    const rectangles=[];
    for(let origin=0;origin<seen.length;origin++) {
      if(seen[origin])continue;
      let length=0,head=0;
      const visit=i=>{
        if(seen[i])return;
        seen[i]=1;
        const p=i*4;
        if(Math.min(data[p],data[p+1],data[p+2])>=226)queue[length++]=i;
      };
      visit(origin);
      if(!length)continue;
      let left=width,right=0,top=height,bottom=0;
      while(head<length) {
        const i=queue[head++],x=i%width,y=Math.floor(i/width);
        left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
        if(x>0)visit(i-1);
        if(x+1<width)visit(i+1);
        if(y>0)visit(i-width);
        if(y+1<height)visit(i+width);
      }
      const w=right-left+1,h=bottom-top+1,fill=length/(w*h);
      if(left===0||top===0||right===width-1||bottom===height-1||w<16||h<13||
        w>width*.88||h>height*.55||fill<.48||fill>.99||w/h>7||h/w>4)continue;
      let ink=0;
      for(let y=top+Math.ceil(h*.2);y<bottom-h*.2;y++)for(let x=left+Math.ceil(w*.16);x<right-w*.16;x++){
        const p=(y*width+x)*4;
        if(Math.max(data[p],data[p+1],data[p+2])<165)ink++;
      }
      if(ink<Math.max(4,w*h*.008))continue;
      const dx=Math.round(w*.025),dy=Math.round(h*.025);
      const corners=[[left+dx,top+dy],[right-dx,top+dy],[left+dx,bottom-dy],[right-dx,bottom-dy]];
      const rectangular=fill>.84&&corners.every(([x,y])=>{
        const p=(y*width+x)*4;
        return Math.min(data[p],data[p+1],data[p+2])>=226;
      });
      rectangles.push({x:left,y:top,right:right+1,bottom:bottom+1,kind:rectangular?'text':'balloon'});
    }
    return rectangles.sort((a,b)=>area(b)-area(a)).slice(0,12);
  }

  function paragraphs(data,offset,scale,width,height) {
    const result=[];
    for(const block of data.blocks||[])for(const part of block.paragraphs||[]) {
      const text=clean(part.text||'');
      if(!text || !part.bbox)continue;
      const {x0,y0,x1,y1}=part.bbox;
      const box={x:Math.max(0,offset.x+Math.floor(x0/scale)-3),y:Math.max(0,offset.y+Math.floor(y0/scale)-3),
        right:Math.min(width,offset.x+Math.ceil(x1/scale)+3),bottom:Math.min(height,offset.y+Math.ceil(y1/scale)+3)};
      if(box.bottom>box.y && box.right>box.x)result.push({text,box,confidence:part.confidence||0});
    }
    return result.sort((a,b)=>a.box.y-b.box.y||a.box.x-b.box.x);
  }

  function joinNearby(groups) {
    const result=[];
    for(const group of groups) {
      const previous=result.at(-1);
      const a=previous?.box,b=group.box;
      if(a && !previous.region && !group.region){
        const gap=b.y-a.bottom,h=Math.min(a.bottom-a.y,b.bottom-b.y);
        const shared=Math.min(a.right,b.right)-Math.max(a.x,b.x);
        const widths=[a.right-a.x,b.right-b.x];
        if(gap>=-3 && gap<=h*.55 && shared>Math.min(...widths)*.72 &&
          Math.abs(a.x+a.right-b.x-b.right)<Math.max(...widths)*.35) {
          previous.box=union(a,b);
          previous.text=clean(previous.text+' '+group.text);
          continue;
        }
      }
      result.push({...group});
    }
    return result;
  }

  function readingOrder(a,b,rightToLeft) {
    const sameLine=Math.abs(a.box.y-b.box.y)<Math.min(24,(a.box.bottom-a.box.y)/2,(b.box.bottom-b.box.y)/2);
    return sameLine?(rightToLeft?b.box.x-a.box.x:a.box.x-b.box.x):a.box.y-b.box.y;
  }

  async function scan(worker,canvas,psm,signal,{rightToLeft=false}={}) {
    const slice=document.createElement('canvas'),scaled=document.createElement('canvas'),crop=document.createElement('canvas');
    const results=[],review=[];
    const W=canvas.width,H=canvas.height;
    const width=Math.min(300,W);
    let mode;
    async function recognize(input,next) {
      signal?.throwIfAborted();
      if(mode!==next){await worker.setParameters({tessedit_pageseg_mode:next});mode=next;}
      const {data}=await worker.recognize(input,{}, {blocks:true,text:false});
      return data;
    }
    const covered=box=>results.some(group=>intersection(group.box,box)/Math.min(area(group.box),area(box))>.65);
    let retryBudget=4;
    for(let top=0;top<H;top+=1600) {
      const from=Math.max(0,top-160),bottom=Math.min(H,top+1760);
      const belongs=box=>(box.y+box.bottom)/2>=top && (box.y+box.bottom)/2<top+1600;
      slice.width=W;slice.height=bottom-from;
      slice.getContext('2d').drawImage(canvas,0,-from);
      const ratio=width/W;
      scaled.width=width;scaled.height=Math.ceil(slice.height*ratio);
      const small=scaled.getContext('2d',{willReadFrequently:true});
      small.drawImage(slice,0,0,scaled.width,scaled.height);
      const regions=lightRegions(small.getImageData(0,0,scaled.width,scaled.height).data,scaled.width,scaled.height)
        .map(b=>({x:Math.floor(b.x/ratio),y:from+Math.floor(b.y/ratio),right:Math.min(W,Math.ceil(b.right/ratio)),bottom:Math.min(H,from+Math.ceil(b.bottom/ratio)),kind:b.kind}))
        .filter(belongs);
      const blocks=paragraphs(await recognize(slice,psm.SPARSE_TEXT),{x:0,y:from},1,W,H)
        .filter(group=>belongs(group.box));
      const inside=(box,region)=>intersection(box,region)/area(box)>.85;
      const retried=new Set();
      for(const region of regions) {
        const parts=blocks.filter(group=>inside(group.box,region));
        const combined=parts.length?{
          text:clean(parts.map(part=>part.text).join(' ')),
          confidence:parts.reduce((total,part)=>total+part.confidence,0)/parts.length,
          box:parts.map(part=>part.box).reduce(union)
        }:null;
        if(combined && reliable(combined.text,combined.confidence,true)){
          if(!covered(combined.box))results.push({...combined,region});
          for(const group of parts)retried.add(group);
          continue;
        }
        if(retryBudget===0 || !parts.length && regions.length>4)continue;
        retryBudget--;
        const w=region.right-region.x,h=region.bottom-region.y,scale=w<210?2:1;
        crop.width=w*scale;crop.height=h*scale;
        const ctx=crop.getContext('2d');
        ctx.filter='grayscale(1) contrast(1.35)';
        ctx.drawImage(canvas,region.x,region.y,w,h,0,0,crop.width,crop.height);
        const attempt=paragraphs(await recognize(crop,psm.SINGLE_BLOCK),region,scale,W,H);
        const candidate=attempt.length?{
          text:clean(attempt.map(part=>part.text).join(' ')),
          confidence:attempt.reduce((total,part)=>total+part.confidence,0)/attempt.length,
          box:attempt.map(part=>part.box).reduce(union)
        }:null;
        for(const group of parts)retried.add(group);
        if(candidate && reliable(candidate.text,candidate.confidence,true) && !covered(candidate.box)){
          results.push({...candidate,region});
        } else if(combined || candidate) {
          review.push({box:(candidate||combined).box,text:(candidate||combined).text,region});
        }
      }
      for(const group of blocks) {
        if(retried.has(group)||covered(group.box))continue;
        if(reliable(group.text,group.confidence,false))results.push(group);
        else if(group.confidence>=42 && /[A-Za-z]{3,}/.test(group.text) && group.text.split(' ').length>=2)
          review.push(group);
      }
    }
    for(const surface of [slice,scaled,crop])surface.width=surface.height=0;
    results.sort((a,b)=>readingOrder(a,b,rightToLeft));
    return {groups:joinNearby(results),review:review.filter(group=>!results.some(g=>intersection(g.box,group.box)/Math.min(area(g.box),area(group.box))>.65))};
  }
  globalThis.MangaOCR={scan,lightRegions,reliable,intersection,area,readingOrder};
})();
