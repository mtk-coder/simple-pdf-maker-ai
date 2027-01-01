(function(root){
  "use strict";
  const D=typeof module!=="undefined"?require('./design.js'):root.PdfDesign;
  const P=typeof module!=="undefined"?require('./parts.js'):root.PdfParts;
  const T=typeof module!=="undefined"?require('./types.js'):root.PdfTypes;
  const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
  const num=(x,d)=>Number.isFinite(Number(x))?Number(x):d;
  const str=(x,d='',max=140)=>typeof x==='string'?x.slice(0,max):d;
  const id=()=>globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2);
  const hex=(x,d)=>/^#[\da-f]{6}$/i.test(x)?x:d;
  // method は、種類を選ばないときの生成の方法。新しく作るページだけに付け、印のない以前のページは前の方法のまま使う。
  const freshPage=(n)=>({title:`ページ ${n}`,background:'#ffffff',tone:'bg',method:'tools',blocks:[]});
  const fresh=()=>({version:1,title:'無題の資料',width:794,height:1123,design:D.fresh(),pages:[freshPage(1)]});
  const copy=v=>JSON.parse(JSON.stringify(v));
  const limits=Object.freeze({pages:100,blocks:400,text:16000,points:2500,title:140});
  function checkedString(value,fallback,max,label){
    if(value===undefined)return fallback;
    if(typeof value!=='string')throw new Error(label+'は文字列で指定してください。');
    if(value.length>max)throw new Error(label+'は'+max+'文字までです。');
    return value;
  }
  // ページと修正案に共通の中身。不正な要素は読み飛ばさず、場所を付けて知らせる。
  function pageBody(p,page,title,design){
    if(!Array.isArray(p?.blocks))throw new Error(page+'の blocks がありません。');
    if(p.blocks.length>limits.blocks)throw new Error(`${page}のブロックは${limits.blocks}個までです（現在${p.blocks.length}個）。`);
    const parts=p.blocks.filter(s=>s?.type==='part').length;
    if(parts>P.limits.perPage)throw new Error(`${page}の表、グラフ、カード、図は、合わせて${P.limits.perPage}個までです（現在${parts}個）。`);
    return {title:checkedString(p.title,title,limits.title,page+'の見出し'),background:hex(p.background,'#ffffff'),...(D.tones.includes(p.tone)?{tone:p.tone}:{}),blocks:p.blocks.map((s,j)=>{
      const where=`${page}の${j+1}番目のブロック：`;
      if(!['text','shape','image','ink','part'].includes(s?.type))throw new Error(where+'未対応の種類です。');
      const b={id:id(),type:s.type,x:clamp(num(s.x,20),-4800,4800),y:clamp(num(s.y,20),-4800,4800),w:clamp(num(s.w,200),8,4800),h:clamp(num(s.h,70),8,4800)};
      if(s.type==='text') Object.assign(b,{text:checkedString(s.text,'',limits.text,where+'本文'),font:clamp(num(s.font,24),8,180),color:hex(s.color,'#1e2230'),fill:hex(s.fill,'transparent'),bold:s.bold===true});
      if(s.type==='shape') Object.assign(b,{shape:['rect','round','ellipse'].includes(s.shape)?s.shape:'rect',fill:hex(s.fill,'#dcecfb')});
      if(s.type==='image'){
        if(typeof s.src!=='string' || s.src.length>6000000 || !/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(s.src))throw new Error(where+'埋め込み画像の形式または容量を確認してください。');
        b.src=s.src;
        // ref は、フォームから画像を指す変わらない番号。fit（枠を埋めるか、全体を見せるか）は、look.js が確かめる。
        if(typeof s.ref==='string'&&/^[\w-]{1,40}$/.test(s.ref))b.ref=s.ref;
      }
      if(s.type==='ink'){
        if(!Array.isArray(s.points)||!s.points.length)throw new Error(where+'手描きの座標がありません。');
        if(s.points.length>limits.points)throw new Error(where+'手描きの線は'+limits.points+'点までです。');
        b.points=s.points.map((point,k)=>{
          if(!Array.isArray(point)||point.length!==2||!point.every(Number.isFinite))
            throw new Error(where+(k+1)+'点目の座標が不正です。');
          return point.map(v=>clamp(v,0,1));
        });
        b.color=hex(s.color,'#ce2545'); b.stroke=clamp(num(s.stroke,4),1,22);
      }
      if(s.type==='part')Object.assign(b,P.normalize(s,where));
      D.extras(s,b,design);
      return b;
    })};
  }
  // 固定、生成前の内容、採用前の修正案。生成前の内容は控えなので、壊れていれば省く。修正案は失わないよう、壊れていれば知らせる。
  // 以前の形式の修正案は、採用で5種類にそろうよう、AIが直した文字に段階を付ける。範囲外の、元と同じ文字は変えない。
  function candidateBody(p,page,title,design,blocks){
    const out={...pageBody(p.candidate,page+'の修正案',title,design),mode:['page','all','range'].includes(p.candidate.mode)?p.candidate.mode:'page'};
    const plain=b=>JSON.stringify({...b,id:''}),kept=new Set(out.mode==='range'?blocks.map(plain):[]);
    p.candidate.blocks.forEach((s,i)=>{const b=out.blocks[i],level=D.legacyLevel(s,design);if(level&&!b.note&&!kept.has(plain(b))){b.level=level;b.font=D.normalize(design).sizes[level]}});
    return {...out,...findings(p.candidate)};
  }
  // AIが知らせた、足りない情報、食い違い、確かめられない数値、使われなかった入力。修正案と一緒に残す。
  function findings(s){
    const list=(v,keys)=>(Array.isArray(v)?v:[]).slice(0,20).flatMap(x=>keys?(x&&typeof x==='object'?[Object.fromEntries(keys.map(k=>[k,str(x[k],'',300)]))]:[]):typeof x==='string'?[x.slice(0,300)]:[]);
    const out={missing:list(s?.missing,['what','reason','handling']),conflicts:list(s?.conflicts,['field','detail']),unverified:list(s?.unverified),unused:list(s?.unused),changed:list(s?.changed),recolored:list(s?.recolored),restyled:list(s?.restyled)};
    return Object.fromEntries(Object.entries(out).filter(([,v])=>v.length));
  }
  function pageExtras(p,page,title,design,blocks){
    const out=p.locked===true?{locked:true,design:D.normalize(design),...(p.frame&&typeof p.frame==='object'?{frame:{title:str(p.frame.title),cover:p.frame.cover===true}}:{})}:{};
    if(p.before)try{out.before=pageBody(p.before,page,title,design)}catch{}
    if(p.candidate)out.candidate=candidateBody(p,page,title,design,blocks);
    return out;
  }
  // 採用前の、設定の変更案。1つずつの値は、当てるときに settings.js が確かめるので、ここでは形だけを見る。
  function settingPlan(s,pages){
    if(!s||typeof s!=='object')return null;
    const simple=(v,depth=0)=>v===null||['string','boolean'].includes(typeof v)||Number.isFinite(v)||depth<5&&typeof v==='object'&&Object.values(v).every(x=>simple(x,depth+1));
    const list=(v,max)=>(Array.isArray(v)?v:[]).slice(0,max),refs=v=>list(v,1000).filter(x=>typeof x==='string'&&/^p\d+n\d+$/.test(x)),kinds=['document','page','form','block','blocks','pages'];
    const steps=list(s.steps,300).filter(x=>x&&typeof x==='object'&&kinds.includes(x.kind)&&simple(x)&&(x.kind!=='blocks'||Array.isArray(x.blocks)&&x.blocks.length)).map(copy);
    const unable=list(s.unable,20).filter(x=>x&&typeof x==='object').map(x=>({note:str(x.note,'',20),what:str(x.what,'',200),reason:str(x.reason,'',300)}));if(!steps.length)return null;
    const assets=Object.fromEntries(Object.entries(s.assets&&typeof s.assets==='object'?s.assets:{}).filter(([k,v])=>/^[\w-]{1,40}$/.test(k)&&typeof v==='string'&&v.length<=1500000&&imageShape.test(v)).slice(0,5));
    return {mode:['page','all','range'].includes(s.mode)?s.mode:'page',page:clamp(Math.trunc(num(s.page,0)),0,pages-1),pages:list(s.pages,100).filter(Number.isInteger),steps,unable,layout:refs(s.layout),...(Object.keys(assets).length?{assets}:{})};
  }
  // ロゴの画像。固定したページの写しと分け合えるよう、資料に1つだけ置き、設定からは番号で指す。使っていないものは残さない。
  const imageShape=/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;
  function withAssets(doc,source){
    const kept={};
    for(const design of [doc.design,...doc.pages.map(p=>p.design)]){
      const id=design?.theme?.logo?.id;if(!id)continue;
      const src=source&&Object.hasOwn(source,id)?source[id]:undefined;
      if(src===undefined){const {logo,...rest}=design.theme;if(Object.keys(rest).length)design.theme=rest;else delete design.theme;continue}
      if(typeof src!=='string'||src.length>1500000||!imageShape.test(src))throw new Error('ロゴの画像の形式または容量を確認してください。');
      kept[id]=src;
    }
    delete doc.assets;if(Object.keys(kept).length)doc.assets=kept;
    return doc;
  }
  function normalize(m){
    if(m?.version!==1 || !Array.isArray(m.pages)||!m.pages.length) throw new Error('対応するレイアウトJSONではありません');
    if(m.pages.length>limits.pages)throw new Error(`資料は${limits.pages}ページまでです（現在${m.pages.length}ページ）。`);
    const doc={version:1,design:D.normalize(m.design),title:checkedString(m.title,'無題の資料',limits.title,'資料名'),width:clamp(num(m.width,794),120,2400),height:clamp(num(m.height,1123),120,2400),pages:m.pages.map((p,i)=>{
      const page=`${i+1}ページ目`,title=`ページ ${i+1}`;
      const design=p?.locked===true?p.design??m.design:m.design,body=pageBody(p,page,title,design);
      return {...body,...(p.method==='tools'?{method:'tools'}:{}),...T.normalizePage(p,page),...pageExtras(p,page,title,design,body.blocks)};
    })};
    const plan=settingPlan(m.settingPlan,doc.pages.length);if(plan)doc.settingPlan=plan;
    return withAssets(doc,m.assets);
  }
  function fromStroke(points,color){
    const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);const x=Math.min(...xs)-4,y=Math.min(...ys)-4,w=Math.max(8,Math.max(...xs)-x+4),h=Math.max(8,Math.max(...ys)-y+4);
    return {id:id(),type:'ink',x,y,w,h,color,stroke:4,points:points.map(p=>[(p[0]-x)/w,(p[1]-y)/h])};
  }
  const exports={clamp,num,str,id,freshPage,fresh,copy,limits,normalize,settingPlan,withAssets,findings,fromStroke,hex};
  if(typeof module!=="undefined")module.exports=exports;else root.PdfModel=exports;
})(globalThis);
