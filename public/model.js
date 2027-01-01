(function(root){
  "use strict";
  const D=typeof module!=="undefined"?require('./design.js'):root.PdfDesign;
  const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
  const num=(x,d)=>Number.isFinite(Number(x))?Number(x):d;
  const str=(x,d='',max=140)=>typeof x==='string'?x.slice(0,max):d;
  const id=()=>globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2);
  const hex=(x,d)=>/^#[\da-f]{6}$/i.test(x)?x:d;
  const freshPage=(n)=>({title:`ページ ${n}`,background:'#ffffff',tone:'bg',blocks:[]});
  const fresh=()=>({version:1,title:'無題の資料',width:794,height:1123,design:D.fresh(),pages:[freshPage(1)]});
  const copy=v=>JSON.parse(JSON.stringify(v));
  // 背景色の名前、固定、生成前の内容、採用前の修正案。控えの中にさらに控えは持たせない。
  function pageExtras(p,design){
    const out=D.tones.includes(p.tone)?{tone:p.tone}:{};
    if(p.locked===true)Object.assign(out,{locked:true,design:D.normalize(p.design??design)});
    for(const k of ['before','candidate'])if(p[k])try{
      const {title,background,tone,blocks}=p[k];
      out[k]=normalize({version:1,pages:[{title,background,tone,blocks}]}).pages[0];
      if(k==='candidate')out[k].mode=['page','all','range'].includes(p[k].mode)?p[k].mode:'page';
    }catch{}
    return out;
  }
  function normalize(m){
    if(m?.version!==1 || !Array.isArray(m.pages)||!m.pages.length) throw new Error('対応するレイアウトJSONではありません');
    return {version:1,design:D.normalize(m.design),title:str(m.title,'無題の資料'),width:clamp(num(m.width,794),120,2400),height:clamp(num(m.height,1123),120,2400),pages:m.pages.slice(0,100).map((p,i)=>{
      if(!p || !Array.isArray(p.blocks)) throw new Error('ページの blocks がありません');
      return {title:str(p.title,`ページ ${i+1}`),background:hex(p.background,'#ffffff'),...pageExtras(p,m.design),blocks:p.blocks.slice(0,400).map(s=>{
        if(!s || !['text','shape','image','ink'].includes(s.type)) return null;
        const b={id:id(),type:s.type,x:clamp(num(s.x,20),-4800,4800),y:clamp(num(s.y,20),-4800,4800),w:clamp(num(s.w,200),8,4800),h:clamp(num(s.h,70),8,4800)};
        if(s.type==='text') Object.assign(b,{text:str(s.text,'',16000),font:clamp(num(s.font,24),8,180),color:hex(s.color,'#1e2230'),fill:hex(s.fill,'transparent'),bold:s.bold===true});
        if(s.type==='shape') Object.assign(b,{shape:['rect','round','ellipse'].includes(s.shape)?s.shape:'rect',fill:hex(s.fill,'#dcecfb')});
        if(s.type==='image'){
          if(typeof s.src!=='string' || s.src.length>6000000 || !/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(s.src))return null;
          b.src=s.src;
        }
        if(s.type==='ink'){
          if(!Array.isArray(s.points)) return null;
          b.points=s.points.slice(0,2500).filter(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)).map(p=>p.map(v=>clamp(v,0,1)));
          if(!b.points.length) return null;
          b.color=hex(s.color,'#ce2545'); b.stroke=clamp(num(s.stroke,4),1,22);
        }
        D.extras(s,b);
        return b;
      }).filter(Boolean)};
    })};
  }
  function fromStroke(points,color){
    const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);const x=Math.min(...xs)-4,y=Math.min(...ys)-4,w=Math.max(8,Math.max(...xs)-x+4),h=Math.max(8,Math.max(...ys)-y+4);
    return {id:id(),type:'ink',x,y,w,h,color,stroke:4,points:points.map(p=>[(p[0]-x)/w,(p[1]-y)/h])};
  }
  const exports={clamp,num,str,id,freshPage,fresh,copy,normalize,fromStroke,hex};
  if(typeof module!=="undefined")module.exports=exports;else root.PdfModel=exports;
})(globalThis);
