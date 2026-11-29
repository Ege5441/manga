// Bağımlılıksız, sıkıştırmasız (store) ZIP üretici — CBZ dışa aktarma için.
(function () {
  const table=new Uint32Array(256).map((_,n)=>{
    let c=n;
    for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;
    return c>>>0;
  });
  const crc32=bytes=>{
    let c=0xffffffff;
    for(let i=0;i<bytes.length;i++)c=table[(c^bytes[i])&255]^(c>>>8);
    return (c^0xffffffff)>>>0;
  };
  const encoder=new TextEncoder();

  // files: [{name:string, data:Uint8Array}] → Uint8Array
  function zip(files) {
    const chunks=[],central=[];
    let offset=0;
    const now=new Date();
    const time=(now.getHours()<<11)|(now.getMinutes()<<5)|(now.getSeconds()>>1);
    const date=((now.getFullYear()-1980)<<9)|((now.getMonth()+1)<<5)|now.getDate();
    for(const {name,data} of files) {
      const nameBytes=encoder.encode(name),crc=crc32(data);
      const local=new DataView(new ArrayBuffer(30));
      local.setUint32(0,0x04034b50,true);local.setUint16(4,20,true);local.setUint16(6,0x0800,true);
      local.setUint16(8,0,true);local.setUint16(10,time,true);local.setUint16(12,date,true);
      local.setUint32(14,crc,true);local.setUint32(18,data.length,true);local.setUint32(22,data.length,true);
      local.setUint16(26,nameBytes.length,true);local.setUint16(28,0,true);
      chunks.push(new Uint8Array(local.buffer),nameBytes,data);
      const entry=new DataView(new ArrayBuffer(46));
      entry.setUint32(0,0x02014b50,true);entry.setUint16(4,20,true);entry.setUint16(6,20,true);
      entry.setUint16(8,0x0800,true);entry.setUint16(10,0,true);entry.setUint16(12,time,true);entry.setUint16(14,date,true);
      entry.setUint32(16,crc,true);entry.setUint32(20,data.length,true);entry.setUint32(24,data.length,true);
      entry.setUint16(28,nameBytes.length,true);entry.setUint32(42,offset,true);
      central.push(new Uint8Array(entry.buffer),nameBytes);
      offset+=30+nameBytes.length+data.length;
    }
    const size=central.reduce((sum,part)=>sum+part.length,0);
    const end=new DataView(new ArrayBuffer(22));
    end.setUint32(0,0x06054b50,true);end.setUint16(8,files.length,true);end.setUint16(10,files.length,true);
    end.setUint32(12,size,true);end.setUint32(16,offset,true);
    const parts=[...chunks,...central,new Uint8Array(end.buffer)];
    const out=new Uint8Array(parts.reduce((sum,part)=>sum+part.length,0));
    let position=0;
    for(const part of parts){out.set(part,position);position+=part.length;}
    return out;
  }
  globalThis.MangaZip={zip,crc32};
})();
