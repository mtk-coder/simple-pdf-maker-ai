(function(root){
  "use strict";
  const D=typeof module!=="undefined"?require('./design.js'):root.PdfDesign;
  const P=typeof module!=="undefined"?require('./parts.js'):root.PdfParts;
  const T=typeof module!=="undefined"?require('./types.js'):root.PdfTypes;
  const S=typeof module!=="undefined"?require('./shapes.js'):root.PdfShapes;
  const L=typeof module!=="undefined"?require('./look.js'):root.PdfLook;
  const layouts=typeof module!=="undefined"?require('./layouts.json'):root.PageLayouts,slots={text:['above','title','subtitle','number','meta','flow'],image:['photo','flow'],shape:['panel','flow'],ink:['rule','flow'],part:['flow']};
  const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
  const num=(x,d)=>Number.isFinite(Number(x))?Number(x):d;
  const str=(x,d='',max=140)=>typeof x==='string'?x.slice(0,max):d;
  const id=()=>globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2);
  const hex=(x,d)=>/^#[\da-f]{6}$/i.test(x)?x:d;
  // method は、種類を選ばないときの生成の方法。新しく作るページだけに付け、印のない以前のページは前の方法のまま使う。
  const freshPage=(n)=>({title:`ページ ${n}`,background:'#ffffff',tone:'bg',method:'tools',blocks:[]});
  const fresh=()=>({version:1,title:'無題の資料',width:794,height:1123,design:D.fresh(),pages:[freshPage(1)]});
  const copy=v=>JSON.parse(JSON.stringify(v));
  const limits=Object.freeze({pages:100,blocks:400,text:16000,points:2500,title:140,description:1000,ask:4000});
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
        b.color=hex(s.color,'#ce2545'); b.stroke=L.value('stroke',num(s.stroke,L.fields.stroke.default));
        // starts は、何本かの線でできた絵の、2本目からの書き始めの番号。
        if(s.starts!==undefined){
          if(!Array.isArray(s.starts)||!s.starts.every((n,k)=>Number.isInteger(n)&&n>(k?s.starts[k-1]:0)&&n<s.points.length))throw new Error(where+'手描きの線の区切りが不正です。');
          if(s.starts.length)b.starts=[...s.starts];
        }
        // 手描きペンで描いた印。なめらかな曲線で描き、続けて書いた線を加える。
        if(s.note!==true&&s.hand===true)b.hand=true;
        // 図形ペンの図形。form は整えた形、corners は線の両端か三角の角、asDrawn は描いた線のまま見せる印。
        if(s.note!==true&&S.has(s.form)){
          b.form=s.form;if(s.asDrawn===true)b.asDrawn=true;
          const count={line:2,arrow:2,triangle:3}[s.form];
          if(Array.isArray(s.corners)&&s.corners.length===count&&s.corners.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)))b.corners=s.corners.map(p=>p.map(v=>clamp(v,0,1)));
        }
      }
      if(s.type==='part')Object.assign(b,P.normalize(s,where));
      D.extras(s,b,design);
      // ペンの絵と図形の指示に付けた説明。
      if(b.note&&['ink','shape'].includes(b.type)){const text=checkedString(s.description,'',limits.description,where+'説明');if(text.trim())b.description=text}
      if(!b.note)layoutMarks(s,b);
      return b;
    }),...layoutOf(p)};
  }
  // レイアウトの印。slot は役割、placed はアプリが置いた場所、scale は題と章の番号の大きさ（h1 の何倍か）、flow は中身の順番と横並びの道筋と、元の大きさ。壊れた値は、その項目だけを外す。
  function layoutMarks(s,b){
    if(slots[b.type]?.includes(s.slot))b.slot=s.slot;
    // drew は、AIが図形を置いた場所。利用者の図形は false（layout-drop.js）。
    if(b.type==='shape'&&(s.drew===false||s.drew&&['x','y','w','h'].every(k=>Number.isFinite(s.drew[k]))))b.drew=s.drew&&Object.fromEntries(['x','y','w','h'].map(k=>[k,clamp(s.drew[k],k==='x'||k==='y'?-4800:8,4800)]));
    if(b.slot&&s.placed&&['x','y','w','h'].every(k=>Number.isFinite(s.placed[k])))b.placed=Object.fromEntries(['x','y','w','h'].map(k=>[k,clamp(s.placed[k],k==='x'||k==='y'?-4800:8,4800)]));
    if(['title','number'].includes(b.slot)&&!b.level&&Number.isFinite(s.scale)&&s.scale>=.2&&s.scale<=23)b.scale=s.scale;
    if(b.slot==='flow'&&s.flow&&typeof s.flow.at==='string'&&s.flow.at.length<=200&&/^([ts]|[vbhg]\d+(\.\d+)?(-\d+)?(\/[vbhg]\d+(\.\d+)?(-\d+)?)*)$/.test(s.flow.at)&&['w','h','of'].every(k=>Number.isFinite(s.flow[k])))b.flow={at:s.flow.at,...Object.fromEntries(['w','h','of'].map(k=>[k,clamp(s.flow[k],8,4800)]))};
  }
  const layoutOf=p=>layouts.layouts.some(l=>l.id===p.layout)?{layout:p.layout}:{};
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
  // 右パネルの2つの指示欄。layout はブロック配置、design はデザインへの指示。done は反映済みの印、all は全ページに適用する印（デザインだけ）。
  // 以前の資料の指示は、紙面のブロック（note）のまま残り、ブロック配置への指示として扱う。
  function asksOf(asks,page){
    const out={};if(asks===null||typeof asks!=='object')return null;
    for(const [k,label] of [['layout','ブロック配置への指示'],['design','デザインへの指示']]){
      const a=asks[k];if(a===null||typeof a!=='object')continue;
      const text=checkedString(a.text,'',limits.ask,`${page}の「${label}」`),all=k==='design'&&a.all===true;
      if(text.trim()||all)out[k]={text,...(a.done===true&&text.trim()?{done:true}:{}),...(all?{all:true}:{})};
    }
    return Object.keys(out).length?out:null;
  }
  function pageExtras(p,page,title,design,blocks){
    const out=p.locked===true?{locked:true,design:D.normalize(design),...(p.frame&&typeof p.frame==='object'?{frame:{title:str(p.frame.title),cover:p.frame.cover===true}}:{})}:{};
    if(Object.hasOwn(layouts.roles,p.role??''))out.role=p.role;
    const asks=asksOf(p.asks,page),own=D.normalizeOwn(p.ownDesign);if(asks)out.asks=asks;if(own)out.ownDesign=own;
    if(p.before)try{out.before=pageBody(p.before,page,title,design)}catch{}
    if(p.candidate)out.candidate=candidateBody(p,page,title,design,blocks);
    return out;
  }
  // 採用前の、設定の変更案。1つずつの値は、当てるときに settings.js が確かめるので、ここでは形だけを見る。
  function settingPlan(s,pages){
    if(!s||typeof s!=='object')return null;
    const simple=(v,depth=0)=>v===null||['string','boolean'].includes(typeof v)||Number.isFinite(v)||depth<5&&typeof v==='object'&&Object.values(v).every(x=>simple(x,depth+1));
    const list=(v,max)=>(Array.isArray(v)?v:[]).slice(0,max),refs=v=>list(v,1000).filter(x=>typeof x==='string'&&/^p\d+[nd]\d+$/.test(x)),kinds=['document','page','look','form','block','blocks','pages','layout'],tracks=list(s.tracks,2).filter(t=>['layout','design'].includes(t));
    const steps=list(s.steps,300).filter(x=>x&&typeof x==='object'&&kinds.includes(x.kind)&&simple(x)&&(x.kind!=='blocks'||Array.isArray(x.blocks)&&x.blocks.length)).map(copy);
    const unable=list(s.unable,20).filter(x=>x&&typeof x==='object').map(x=>({note:str(x.note,'',20),what:str(x.what,'',200),reason:str(x.reason,'',300)}));if(!steps.length)return null;
    const assets=Object.fromEntries(Object.entries(s.assets&&typeof s.assets==='object'?s.assets:{}).filter(([k,v])=>/^[\w-]{1,40}$/.test(k)&&typeof v==='string'&&v.length<=1500000&&imageShape.test(v)).slice(0,5));
    return {mode:['page','all','range'].includes(s.mode)?s.mode:'page',page:clamp(Math.trunc(num(s.page,0)),0,pages-1),pages:list(s.pages,100).filter(Number.isInteger),steps,unable,layout:refs(s.layout),...(tracks.length?{tracks}:{}),...(['layout','design','both'].includes(s.run)?{run:s.run}:{}),...(Object.keys(assets).length?{assets}:{})};
  }
  // ロゴの画像。固定したページの写しと分け合えるよう、資料に1つだけ置き、設定からは番号で指す。使っていないものは残さない。
  const imageShape=/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;
  function withAssets(doc,source){
    const kept={};
    for(const design of [doc.design,...doc.pages.flatMap(p=>[p.design,p.ownDesign])]){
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
    withAssets(doc,m.assets);
    // ロゴの画像がなかったページだけの設定は、空になったら外す。
    for(const p of doc.pages)if(p.ownDesign&&!D.normalizeOwn(p.ownDesign))delete p.ownDesign;
    return doc;
  }
  // 何本かの線（ページの座標）を、1つの絵にする。
  function fromStrokes(strokes,color,stroke=L.fields.stroke.default,square=false){
    const box=S.boundsOf(strokes.flat());let x=box.x-4,y=box.y-4,w=Math.max(8,box.w+8),h=Math.max(8,box.h+8);
    if(square){const side=Math.max(w,h);x-=(side-w)/2;y-=(side-h)/2;w=h=side}
    let n=0;const starts=strokes.slice(0,-1).map(s=>n+=s.length);
    return {id:id(),type:'ink',x,y,w,h,color,stroke,points:strokes.flat().map(p=>[(p[0]-x)/w,(p[1]-y)/h]),...(starts.length?{starts}:{})};
  }
  const fromStroke=(points,color)=>fromStrokes([points],color);
  // 手描きペンの線のまとまり。太い線でも枠に収まるようにし、座標は紙面の約0.01pxまでに丸めて、保存する量を減らす。
  function fromHand(strokes,color,stroke){
    const box=S.boundsOf(strokes.flat()),pad=Math.max(4,stroke/2),round=(v,k)=>Math.round(v*k)/k,x=round(box.x-pad,100),y=round(box.y-pad,100),w=round(Math.max(8,box.w+pad*2),100),h=round(Math.max(8,box.h+pad*2),100);
    let n=0;const starts=strokes.slice(0,-1).map(s=>n+=s.length);
    return {id:id(),type:'ink',x,y,w,h,color,stroke,hand:true,points:strokes.flat().map(p=>[clamp(round((p[0]-x)/w,1e5),0,1),clamp(round((p[1]-y)/h,1e5),0,1)]),...(starts.length?{starts}:{})};
  }
  // 絵を、線ごとの点の並びに分ける。反転と角度も当てた、見えている位置にする。place が false なら、枠の中の0〜1の位置のまま返す。
  function strokesOf(b,place=true){
    const t=(b.angle??0)*Math.PI/180,c=Math.cos(t),s=Math.sin(t),side=(v,axis,size)=>(v-.5)*size*(b.flip?.includes(axis)?-1:1);
    const at=!place?p=>p:b.angle||b.flip?([x,y])=>{const dx=side(x,'x',b.w),dy=side(y,'y',b.h);return [b.x+b.w/2+dx*c-dy*s,b.y+b.h/2+dx*s+dy*c]}:([x,y])=>[b.x+x*b.w,b.y+y*b.h],cuts=[0,...(b.starts??[]),b.points.length];
    return cuts.slice(1).map((end,i)=>b.points.slice(cuts[i],end).map(at));
  }
  // 図形ペンの線。見分けられれば整えた形にし、見分けられなければ描いた線のまま置く。描いた線は、どちらでも残す。
  function fromDrawing(strokes,color,stroke=L.fields.stroke.default){
    const found=S.recognize(strokes),box=S.boundsOf(strokes.flat()),[a,z]=[box.w,box.h].sort((p,q)=>p-q);
    // 縦横がほぼ同じなら、正方形や円にそろえる。
    const b=fromStrokes(strokes,color,stroke,Boolean(found)&&!found.corners&&a>=z*.9);
    if(found){b.form=found.form;if(found.corners)b.corners=found.corners.map(([x,y])=>[clamp((x-b.x)/b.w,0,1),clamp((y-b.y)/b.h,0,1)])}
    return b;
  }
  const exports={clamp,num,str,id,freshPage,fresh,copy,limits,normalize,settingPlan,withAssets,findings,fromStroke,fromStrokes,fromHand,fromDrawing,strokesOf,hex};
  if(typeof module!=="undefined")module.exports=exports;else root.PdfModel=exports;
})(globalThis);
