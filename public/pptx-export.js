// 「PPTXで保存」の進行。紙面を1ページずつ見えない場所に描き、読み取り、ファイルにする。すべてこのPCのブラウザーの中で行い、外へ送らない。
(function(root){
  "use strict";
  const W=root.PdfPptx;
  const bytesOf=src=>{const s=atob(src.slice(src.indexOf(',')+1)),out=new Uint8Array(s.length);for(let i=0;i<s.length;i++)out[i]=s.charCodeAt(i);return out};
  // JPEGの付属情報（撮影場所、機種、日時、コメントなど）を外す。向きの指定があるときは turned を返す。
  function plainJpeg(b){
    const keep=[b.subarray(0,2)];let at=2,turned=false;
    while(at+4<=b.length&&b[at]===0xff){
      const kind=b[at+1];if(kind===0xff){at++;continue}if(kind===0xda)break;const size=2+(b[at+2]<<8|b[at+3]),part=b.subarray(at,at+size);
      if(kind===0xe1)turned||=rotated(part);
      // 残すのは、画像を正しく表示するためのもの（JFIF、色の変換、色空間、本体の表）だけ。
      if(!(kind>=0xe1&&kind<=0xef&&kind!==0xe2&&kind!==0xee)&&kind!==0xfe)keep.push(part);
      at+=size;
    }
    keep.push(b.subarray(at));return {bytes:join(keep),turned};
  }
  function rotated(p){
    if(String.fromCharCode(...p.subarray(4,8))!=='Exif')return false;
    const v=new DataView(p.buffer,p.byteOffset+10,p.length-10),little=v.byteLength>8&&v.getUint16(0)===0x4949;
    try{const from=v.getUint32(4,little),n=v.getUint16(from,little);for(let i=0;i<n;i++){const o=from+2+i*12;if(v.getUint16(o,little)===0x112)return v.getUint16(o+8,little)!==1}}catch{}
    return false;
  }
  function plainPng(b){
    const keep=[b.subarray(0,8)],v=new DataView(b.buffer,b.byteOffset,b.length);let at=8;
    while(at+12<=b.length){const size=v.getUint32(at)+12,name=String.fromCharCode(...b.subarray(at+4,at+8));if(!['tEXt','zTXt','iTXt','eXIf','tIME'].includes(name))keep.push(b.subarray(at,at+size));at+=size;if(name==='IEND')break}
    return join(keep);
  }
  function join(list){const out=new Uint8Array(list.reduce((n,p)=>n+p.length,0));let o=0;for(const p of list){out.set(p,o);o+=p.length}return out}
  // 画像をそのまま入れられる形にする。PowerPointで開けないことのある WebP と、動くGIFは、PDFと同じ1枚の絵に直す。
  async function media(src){
    const b=bytesOf(src);
    if(b[0]===0x89&&b[1]===0x50)return {bytes:plainPng(b),ext:'png'};
    if(b[0]===0xff&&b[1]===0xd8){const {bytes,turned}=plainJpeg(b);return turned?redraw(src,'image/jpeg'):{bytes,ext:'jpeg'}}
    return redraw(src,'image/png');
  }
  async function redraw(src,type){
    const img=new Image();img.src=src;await img.decode();const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;c.getContext('2d').drawImage(img,0,0);
    const blob=await new Promise(ok=>c.toBlob(ok,type,.95));if(!blob)throw new Error('画像を変換できませんでした。');return {bytes:new Uint8Array(await blob.arrayBuffer()),ext:type==='image/png'?'png':'jpeg'};
  }
  const sources=i=>i.kind==='pic'?[i.src]:i.kind==='group'?i.items.flatMap(sources):[];
  // sheet(p) は、プレビューとPDFで使う紙面を作る関数。blocksOf(p) は、そこに描いたブロック。
  async function build({doc,sheet,blocksOf,progress=()=>{}}){
    const D=root.PdfDesign,host=document.createElement('div'),slides=[],found={};host.id='pptxStage';host.setAttribute('aria-hidden','true');host.inert=true;
    Object.assign(host.style,{position:'fixed',left:'0',top:'0',width:'0',height:'0',overflow:'hidden',visibility:'hidden',zIndex:'-1'});document.body.append(host);
    try{
      for(const [i,page] of doc.pages.entries()){
        await progress(i+1,doc.pages.length);
        const paper=sheet(page);host.replaceChildren(paper);await Promise.all([...paper.querySelectorAll('img')].map(img=>img.decode().catch(()=>{throw new Error(`${i+1}ページ目の画像を読み込めませんでした。`)})));
        for(const n of paper.querySelectorAll('image')){const img=new Image();img.src=n.getAttribute('href');await img.decode();n.dataset.size=`${img.naturalWidth},${img.naturalHeight}`}
        const slide=root.PdfPptxPage.read({paper,blocks:blocksOf(page),doc,page,number:i+1,background:page.background});
        if(slide.ground)slide.ground.name='デザイン '+(D.baseOf(D.of(doc,page))?.label??'');
        for(const src of slide.items.flatMap(sources))found[src]??=await media(src);
        slides.push(slide);
      }
    }finally{host.remove()}
    const design=doc.design,c=D.colorsOf(design),font=D.fonts[design.font]?.family.split(',')[0].replace(/"/g,'').replace('system-ui','Yu Gothic UI');
    return W.write({title:doc.title,width:doc.width,height:doc.height,font,colors:{text:c.text,bg:c.bg,accent:c.accent,surface:c.surface,muted:c.muted},series:D.seriesOf(design),slides,media:found});
  }
  root.PdfPptxExport={build,media,plainJpeg,plainPng,type:'application/vnd.openxmlformats-officedocument.presentationml.presentation'};
})(globalThis);
