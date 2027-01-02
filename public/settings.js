// 設定の変更案。画面で変えられる設定を一覧から引き、AIの案（steps）を確かめて資料の写しに当てる。画面には依存しない。
// 一覧は document-settings.json（資料全体、ページ、ページの操作）と block-settings.json（ブロック）。決まりは docs/09-ai-settings.md。
(function(root){
  "use strict";
  const node=typeof module!=="undefined";
  const D=node?require('./design.js'):root.PdfDesign,M=node?require('./model.js'):root.PdfModel,L=node?require('./look.js'):root.PdfLook,T=node?require('./types.js'):root.PdfTypes,A=node?require('./arrange.js'):root.PdfArrange,P=node?require('./parts.js'):root.PdfParts,S=node?require('./shapes.js'):root.PdfShapes,H=node?require('./theme.js'):root.PdfTheme,K=node?require('./layouts.js'):root.PdfLayouts;
  const defs=node?require('./document-settings.json'):root.DocumentSettings,own=node?require('./block-settings.json'):root.BlockSettings;
  const index=list=>new Map(list.map((f,i)=>[f.key??f.op,{...f,order:i}]));
  const document=index(defs.document),pages=index(defs.page),pageOps=index(defs.operations),blocks=index([...own.basic,...own.settings]),blockOps=index(own.operations);
  const finished=p=>p.blocks.filter(b=>!b.note),pending=p=>p.blocks.filter(b=>b.note&&!b.done);
  // 言葉で書いた指示。囲みや矢印だけの指示には、設定の指示が入らない。
  const words=b=>b.type==='text'?b.text:b.description??'',spoken=b=>words(b).trim()!=='';
  const nameOf=b=>b.type==='text'?`文字「${b.text.trim().replace(/\s+/g,' ').slice(0,24)}」`:b.type==='part'?P.labels[b.part]+(b.data.title?`「${b.data.title.slice(0,20)}」`:''):b.type==='ink'&&!b.note?(tidy(b)?`図形（${S.forms[b.form]}）`:b.hand?`手描き（${(b.starts?.length??0)+1}本）`:'描いた線'):({shape:'図形',image:'画像',ink:'ペン線'})[b.type];
  // 図形ペンの線のうち、整えた形で見せているもの。
  const tidy=b=>b.type==='ink'&&Boolean(b.form)&&!b.asDrawn;
  // 手描きペンで描いたままの線。図形に整えたものは含まない。
  const isHand=b=>b.type==='ink'&&!b.note&&Boolean(b.hand)&&!b.form;

  // ---- 画面と、AIの案の、両方で使う操作 ----
  // 用紙の大きさを変え、位置と大きさを同じ割合で直す。
  function resize(doc,width,height){
    const sx=width/doc.width,sy=height/doc.height;
    for(const p of doc.pages)for(const b of p.blocks){for(const q of [b,b.placed,b.drew].filter(Boolean)){q.x=Math.round(q.x*sx);q.y=Math.round(q.y*sy);q.w=Math.max(8,Math.round(q.w*sx));q.h=Math.max(8,Math.round(q.h*sy))}if(b.flow){const k=b.type==='image'?Math.min(sx,sy):0;b.flow.w=Math.max(8,Math.round(b.flow.w*(k||sx)));b.flow.h=Math.max(8,Math.round(b.flow.h*(k||sy)));b.flow.of=Math.max(8,Math.round(b.flow.of*sx))}if(b.type==='text')b.font=M.clamp(Math.round(b.font*Math.min(sx,sy)),8,180)}
    doc.width=width;doc.height=height;
  }
  // そろえる。余白にそろえるとき、面のない文章は、AIが置くときと同じく文字の端をそろえる。
  function align(doc,p,list,side,to){
    const {width,height}=doc,m=D.margin(width,D.of(doc,p)),frame=D.frame(doc,p),top=frame?.top||m;
    const area={page:{x:0,y:0,w:width,h:height},margin:{x:m,y:top,w:width-m*2,h:height-top-(frame?.bottom||m)}}[to];
    A.align(list,side,area,b=>to==='margin'&&['left','right'].includes(side)&&b.type==='text'&&b.fill==='transparent'&&!b.look?.border&&!b.angle?b.look?.pad??5:0);
  }
  // スタイルのコピー。位置、大きさ、角度、中身は写さない。文字の大きさや色は、同じ種類のブロックにだけ写す。
  const styleKeys={text:['level','font','bold','color','colorTone','fill','fillTone','own'],shape:['shape','fill','fillTone','own'],ink:['color','colorTone','own','stroke'],image:['fit','cropX','cropY'],part:['colors']};
  function copyStyle(from,list){
    for(const b of list){
      if(b.type===from.type)for(const k of styleKeys[b.type])if(from[k]===undefined)delete b[k];else b[k]=M.copy(from[k]);
      if(b.type===from.type)delete b.scale;
      delete b.look;for(const [k,v] of Object.entries(from.look??{}))L.set(b,k,v,D.fonts);
      // 描いた線と枠線の間では、太さと色を写し合う。
      const line=L.lineOf(from);
      if(line&&b.type!==from.type){
        if(b.type==='ink'){L.set(b,'stroke',line.width,D.fonts);if(line.color[0]==='#')D.setColor(b,'color',line.color);else{delete b.own;b.colorTone=line.color}}
        else if(from.type==='ink'){L.set(b,'border',line.width,D.fonts);L.set(b,'borderColor',line.color,D.fonts)}
      }
    }
  }
  // 図形ペンの形を変える。形が変わって効かなくなった設定は外す。
  const fitLook=b=>{if(b.look?.corner!==undefined&&!L.supports(b,'corner')){delete b.look.corner;if(!Object.keys(b.look).length)delete b.look}};
  function reshape(b,form){const pair=f=>['line','arrow'].includes(f);if(form!==b.form&&!(pair(form)&&pair(b.form)))delete b.corners;b.form=form;delete b.asDrawn;fitLook(b)}
  // 手描きペンの線を、図形ペンと同じ見分け方で整える。見分けられなければ null。描いた線と枠は変えない。
  const formOf=b=>S.recognize(M.strokesOf({...b,angle:0,flip:undefined}));
  function tidyUp(b,found){b.form=found.form;if(found.corners)b.corners=found.corners.map(([x,y])=>[M.clamp((x-b.x)/b.w,0,1),M.clamp((y-b.y)/b.h,0,1)])}
  // 手描きを1つのまとまりにする。見えている位置のまま、色、太さ、見た目は list の最初のものに合わせる。
  function cannotJoin(list){
    if(list.length<2||!list.every(isHand))return '2つ以上の、描いたままの手描きが要ります。';
    return list.reduce((n,b)=>n+b.points.length,0)>M.limits.points?'線が長すぎるため、1つにまとめられません。':'';
  }
  function join(p,list){
    const b=list[0],{id,...rest}=M.fromHand(p.blocks.filter(q=>list.includes(q)).flatMap(q=>M.strokesOf(q)),b.color,b.stroke);
    for(const k of ['starts','angle','flip'])delete b[k];Object.assign(b,rest);p.blocks=p.blocks.filter(q=>q===b||!list.includes(q));
  }
  // 図形ペンと手描きペンの線を、線ごとに分ける。見えている位置のまま、見た目、グループ、固定を引き継ぐ。
  function split(p,b){
    const remake=s=>(b.hand?M.fromHand:M.fromDrawing)([s],b.color,b.stroke),[first,...more]=M.strokesOf(b),made=more.map(s=>({...remake(s),...Object.fromEntries(['colorTone','own','look','group','pin','ratio'].filter(k=>b[k]!==undefined).map(k=>[k,M.copy(b[k])]))})),{id,...rest}=remake(first);
    for(const k of ['starts','form','corners','asDrawn','angle','flip'])delete b[k];Object.assign(b,rest);for(const q of [b,...made])fitLook(q);
    p.blocks.splice(p.blocks.indexOf(b)+1,0,...made);
  }
  // 複製できない理由。できるときは空の文字列。
  function cannotCopy(p,list){
    const parts=l=>l.filter(b=>b.type==='part').length;
    if(p.blocks.length+list.length>M.limits.blocks)return `1ページにつき${M.limits.blocks}ブロックまでです。`;
    return parts(list)&&parts(p.blocks)+parts(list)>P.limits.perPage?`1ページに置ける表、グラフ、カード、図は、合わせて${P.limits.perPage}個までです。`:'';
  }
  // 画像の番号はフォームやカードから1枚を指すものなので、写さない。グループは新しく作る。
  function duplicate(p,list){
    const groups=new Map(),made=list.map(b=>{const c={...M.copy(b),id:M.id(),x:b.x+16,y:b.y+16};for(const k of ['ref','slot','placed','scale','flow'])delete c[k];if(c.type==='shape'&&!c.note)c.drew=false;if(c.group){if(!groups.has(c.group))groups.set(c.group,M.id());c.group=groups.get(c.group)}return c});
    p.blocks.push(...made);return made;
  }
  function copyPage(source){
    const p=M.copy(source);delete p.candidate;if(p.title.length+'（複製）'.length<=M.limits.title)p.title+='（複製）';for(const b of p.blocks)b.id=M.id();return p;
  }

  // ---- 値の読み書きと、見せ方 ----
  const UNSET='指定なし';
  // 同じ名前の項目を見分けられるよう、色や文字サイズにはまとまりの名前を添える。
  const label=f=>['色','文字サイズ'].includes(f.group)?`${f.group}（${f.label}）`:f.label;
  function show(f,v){
    if(f.kind==='flag')return v?'オン':'オフ';
    if(v===undefined||v===null||v==='')return f.auto?`${UNSET}（${f.auto}）`:UNSET;
    if(f.kind==='choice')return f.options[v]??v;
    if(f.kind==='font')return D.fonts[v]?.label??v;
    if(f.kind==='color')return v==='transparent'?'なし（透明）':own.tones[v]??v;
    if(f.kind==='date')return T.showDate(v);
    if(f.kind==='logo')return 'あり';
    if(f.kind==='slideType')return T.label(v);
    return typeof v==='number'?String(v):`「${v.replace(/\s+/g,' ').slice(0,60)}」`;
  }
  const ofDocument=(doc,f)=>f.key==='title'?doc.title:f.key==='paper'?`${doc.width},${doc.height}`:f.at==='sizes'?doc.design.sizes[f.key]:f.at==='design'?doc.design[f.key]:doc.design.theme?.[f.key];
  // 色は、選んでいないときも、今見えている色を返す。
  const colorKey=(b,f)=>b.type==='part'?f.part??f.key:f.key;
  function ofBlock(b,f){
    if(f.key==='asDrawn'&&isHand(b))return true;
    if(own.settings.some(s=>s.key===f.key))return L.get(b,f.key);
    return b.type==='part'&&f.kind==='color'?b.colors?.[colorKey(b,f)]:b[f.key];
  }
  const can=(b,f)=>f.types.includes(b.type)&&(!L.fields[f.key]||L.supports(b,f.key))&&!(b.type==='part'&&f.kind==='color'&&f.key!=='borderColor'&&!D.colorFields(b).some(c=>c.key===colorKey(b,f)));

  // ---- 2つの系統（ブロック配置とスライドのデザイン） ----
  // 割り当ては document-settings.json の tracks だけで決める。サーバーと同じ決まりで、画面の側でも範囲の外の変更を断る。
  const tracks=defs.tracks,mine=(track,scope,key)=>tracks[track][scope]==='*'||tracks[track][scope].includes(key);
  const allows=(track,s)=>{
    if(!Object.hasOwn(tracks,track))return false;
    if(s.kind==='look')return track==='design'&&mine('design','document',s.key)&&!document.get(s.key)?.whole;
    if(s.kind==='form')return tracks[track].form;
    if(s.kind==='layout')return tracks[track].layout===true;
    return ['document','page','block','blocks','pages'].includes(s.kind)&&mine(track,s.kind,['blocks','pages'].includes(s.kind)?s.op:s.key);
  };
  // 右パネルの指示欄。まだ反映していない文だけを返す。
  const ask=(p,track)=>{const a=p.asks?.[track];return a&&!a.done&&a.text.trim()?a:null};
  // そのページに、その系統への言葉の指示があるか。紙面に置いた指示は、ブロック配置への指示。
  const asked=(p,track)=>Boolean(ask(p,track))||track==='layout'&&pending(p).some(spoken);
  // このページで見えているデザインの値。
  const ofPage=(doc,p,f)=>{const d=D.of(doc,p);return f.at==='sizes'?d.sizes[f.key]:f.at==='design'?d[f.key]:d.theme?.[f.key]};

  // ---- AIへ渡す内容 ----
  // 番号は、ページが p2、その中のブロックと指示が p2b3、p2n4。後ろの数は p.blocks の並びの番号なので、そのまま引ける。
  const round=b=>Object.fromEntries(['x','y','w','h'].map(k=>[k,Math.round(b[k])]));
  function set(doc,track){return Object.fromEntries([...document.values()].filter(f=>mine(track,'document',f.key)).flatMap(f=>{const v=ofDocument(doc,f);return v===undefined?[]:[[f.key,f.kind==='logo'?'あり':v]]}))}
  // デザインの実行には、デザインへの指示と、デザインの値と、ロゴにできる画像だけを渡す。紙面の文章と、ブロック配置への指示は渡さない。
  function request(doc,targets,mode,track,part=null){
    return {mode:'settings',track,for:mode,document:set(doc,track),width:doc.width,height:doc.height,margin:D.margin(doc.width,doc.design),colors:D.colorsOf(doc.design),
      pages:doc.pages.map((p,i)=>{
        const out={page:i+1,title:p.title,...(p.locked?{locked:true}:{}),...(p.slideType?{slideType:p.slideType}:{}),background:p.background,...(track==='layout'?{role:K.roleOf(doc,p),...(p.layout?{layout:p.layout}:{})}:{})};
        if(track==='design'){
          const look=Object.fromEntries(D.ownKeys(p).map(k=>{const f=document.get(k),v=ofPage(doc,p,f);return [k,f.kind==='logo'&&v?'あり':v??null]}));
          if(Object.keys(look).length&&!p.locked)out.look=look;
          const a=ask(p,'design');if(!targets.includes(i)||p.locked||!a)return out;
          return {...out,notes:[{ref:`p${i+1}d0`,kind:'ask',text:a.text,reach:a.all?'all':'page'}],blocks:p.blocks.flatMap((b,k)=>b.type==='image'?[{ref:`p${i+1}b${k+1}`,type:'image',name:nameOf(b),...round(b)}]:[])};
        }
        if(!targets.includes(i)||p.locked)return out;
        const seen=new Set(P.visible(finished(p))),a=ask(p,'layout');
        return {...out,input:T.current(p),
          notes:[...(a?[{ref:`p${i+1}n0`,kind:'ask',text:a.text}]:[]),...p.blocks.flatMap((b,k)=>b.note&&!b.done?[{ref:`p${i+1}n${k+1}`,kind:b.type==='ink'?'pen':b.type,...round(b),...(spoken(b)?{text:words(b)}:{})}]:[])],
          blocks:p.blocks.flatMap((b,k)=>!seen.has(b)?[]:[{ref:`p${i+1}b${k+1}`,type:b.type,name:nameOf(b),...round(b),...(isHand(b)?{hand:true}:{}),...(b.pin?{pin:true}:{}),...(b.group?{group:b.group}:{}),...(part?{target:part.includes(b)}:{}),
            values:Object.fromEntries([...blocks.values()].flatMap(f=>{const v=['x','y','w','h','text'].includes(f.key)||!can(b,f)?undefined:ofBlock(b,f);return v===undefined||v===false?[]:[[f.key,v]]}))}])};
      })};
  }

  // ---- 変更案を当てる ----
  const isObject=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
  const refOf=ref=>{const m=/^p(\d+)([bn])(\d+)$/.exec(ref);return m&&{page:m[1]-1,kind:m[2],at:m[3]-1}};
  class No extends Error{}
  function valid(f,v){
    if(f.kind==='flag')return typeof v==='boolean';
    if(f.kind==='choice')return typeof v==='string'&&Object.hasOwn(f.options,v);
    if(f.kind==='number')return Number.isFinite(v)&&v>=f.min&&v<=f.max;
    if(f.kind==='color')return H.isHex(v)||Boolean(f.clear)&&v==='transparent';
    if(f.kind==='slideType')return Boolean(T.ready(v));
    return typeof v==='string'&&v.trim()!==''&&v.length<=(f.limit??60);
  }
  function setDocument(doc,f,v){
    if(f.at==='theme'){
      const before=JSON.stringify(doc.design.theme?.[f.key]);H.set(doc.design,f.key,v??undefined);
      if(v!==null&&v!==false&&JSON.stringify(doc.design.theme?.[f.key])!==JSON.stringify(v)){H.set(doc.design,f.key,before&&JSON.parse(before));throw new No('使えない値のため')}
      return;
    }
    if(v===null?f.fixed||f.at==='doc':!valid(f,v))throw new No('使えない値のため');
    if(f.key==='title')doc.title=v.trim();
    else if(f.key==='paper')resize(doc,...v.split(',').map(Number));
    else doc.design[f.key]=v;
  }
  // このページだけのデザイン。inherit は、資料全体に合わせる。
  function setLook(doc,p,f,v){
    if(f.whole||f.at==='doc'||v===null&&f.fixed)throw new No('資料全体でしか変えられないため');
    if(!D.setOwn(doc,p,f.key,v==='inherit'?undefined:v))throw new No('使えない値のため');
  }
  function setPage(doc,p,f,v){
    if(f.key==='locked'){if(typeof v!=='boolean')throw new No('使えない値のため');if(v&&!p.locked)D.lock(doc,p);else if(!v)D.unlock(p);return}
    if(v===null?f.fixed:!valid(f,v))throw new No('使えない値のため');
    if(f.key==='title')p.title=v.trim();
    else if(f.key==='background'){if(v===null)p.tone='bg';else{p.background=v;delete p.tone}}
    else if(f.key==='role')K.setRole(doc,p,v);
    else if(v===null)delete p.slideType;else p.slideType=v;
  }
  function setForm(p,key,v){
    const type=T.ready(p.slideType),[layer,name]=key.split('.'),l=type&&T.layers(type).find(l=>l.layer===layer),f=l?.fields.find(f=>f.key===name);
    if(!f)throw new No('このページのフォームにない項目のため');
    const next=v===null?undefined:T.trimmed(f,v),bad=next===undefined?null:T.problem(f,next);if(bad)throw new No(bad);
    const before=T.stored(p.input,l)[name],values=Object.fromEntries(T.layers(type).map(x=>[x.layer,{...T.stored(p.input,x)}]));values[layer][name]=next;
    const input=T.merge(p.input,type,values);if(JSON.stringify(input??{}).length>T.limits.total)throw new No('フォームの入力が多すぎるため');
    if(input)p.input=input;else delete p.input;
    const text=v=>v===undefined?'空欄':typeof v==='boolean'?(v?'はい':'いいえ'):f.type==='choice'?f.options.find(o=>o.id===v)?.label??v:f.type==='date'?T.showDate(v):Array.isArray(v)?`${v.length}${f.type==='rows'?'行':'個'}`:isObject(v)?`${v.rows.length}行`:`「${v.replace(/\s+/g,' ').slice(0,60)}」`;
    const cells=v=>f.type==='rows'&&v?'（'+v.slice(0,3).map(r=>Object.values(r).join(' ')).join('、').slice(0,80)+'）':isObject(v)?'（'+v.rows.slice(0,3).map(r=>r.join(' ')).join('、').slice(0,80)+'）':'';
    return {label:`フォームの「${f.label}」`,from:text(before)+cells(before),to:text(next)+cells(next)};
  }
  function setBlock(doc,p,b,f,v){
    if(b.pin&&['x','y','w','h','angle'].includes(f.key))throw new No('位置を固定しているため');
    if(!can(b,f))throw new No('この種類のブロックでは使えないため');
    if(L.fields[f.key]){
      if(v!==null&&v!==false&&L.value(f.key,v,D.fonts)===undefined&&v!==0)throw new No('使えない値のため');
      L.set(b,f.key,v===null||v===false?undefined:v,D.fonts);if(f.key==='angle')A.keepInside(b,doc.width,doc.height);return;
    }
    if(f.kind==='color'){
      const key=colorKey(b,f);
      if(v===null)D.resetColor(b,key,D.of(doc,p));else if(!valid(f,v))throw new No('使えない値のため');
      else if(D.colorFields(b).some(c=>c.key===key))D.setColor(b,key,v);else b[key]=v;
      return;
    }
    if(v===null||!valid(f,v))throw new No('使えない値のため');
    if(f.key==='form'){reshape(b,v);return}
    if(f.key==='asDrawn'&&isHand(b)){if(v)return;const found=formOf(b);if(!found)throw new No('図形として見分けられないため。形の名前を指示すると整えます');tidyUp(b,found);return}
    if(f.key==='asDrawn'){if(!b.form)throw new No('形を見分けられなかった線のため。先に「線を整える形」を選びます');if(v)b.asDrawn=true;else delete b.asDrawn;return}
    const other=f.key==='w'?'h':f.key==='h'?'w':null;if(b.ratio&&other)b[other]=M.clamp(Math.round(b[other]*v/b[f.key]),8,4800);
    b[f.key]=v;if(f.key==='level')delete b.scale;if(f.key==='shape')b.drew=false;
  }
  function runBlocks(doc,p,list,s){
    const loose=list.filter(b=>!b.pin),moves=['left','center','right','top','middle','bottom','spaceX','spaceY','scale'];
    if(moves.includes(s.op)&&!loose.length)throw new No('位置を固定しているため');
    if(blockOps.get(s.op).to){const many=A.units(list).length>1;align(doc,p,list,s.op,['page','margin'].includes(s.to)?s.to:many?'each':'page')}
    else if(s.op==='spaceX'||s.op==='spaceY'){if(A.units(list).length<3)throw new No('3つ以上のブロックが要るため');A.distribute(list,s.op==='spaceX'?'x':'y')}
    else if(['front','back','forward','backward'].includes(s.op))p.blocks=A.order(p.blocks,list,s.op);
    else if(s.op==='group'){if(A.units(list).length<2)throw new No('2つ以上のブロックが要るため');const id=M.id();for(const b of list)b.group=id}
    else if(s.op==='ungroup')for(const b of list)delete b.group;
    else if(s.op==='scale'){if(!(s.value>=10&&s.value<=1000))throw new No('使えない値のため');A.scale(list,s.value/100)}
    else if(s.op==='resetLook')for(const b of list)delete b.look;
    else if(s.op==='resetColors')for(const b of list)D.isLoose(b)?D.followTheme(b,P.visible(finished(p))):D.resetColors(b,D.of(doc,p));
    else if(s.op==='duplicate'){const no=cannotCopy(p,list);if(no)throw new No(no);duplicate(p,list)}
    else if(s.op==='split'){const many=list.filter(b=>b.type==='ink'&&b.starts);if(!many.length)throw new No('何本かの線でできた図形や手描きではないため');if(p.blocks.length+many.reduce((n,b)=>n+b.starts.length,0)>M.limits.blocks)throw new No(`1ページにつき${M.limits.blocks}ブロックまでのため`);for(const b of many)split(p,b)}
    else if(s.op==='join'){const no=cannotJoin(list);if(no)throw new No(no);join(p,list)}
    else if(s.op==='delete')p.blocks=p.blocks.filter(b=>!list.includes(b));
  }
  // 大きさは5つの大小の決まりがあるので、まとめて確かめる。
  function setSizes(doc,steps){
    const next={...doc.design.sizes};for(const s of steps)next[s.key]=s.value===null?D.defaultSizes()[s.key]:s.value;
    if(JSON.stringify(D.normalize({sizes:next}).sizes)!==JSON.stringify(next))throw new No('8から180までの整数で、h1からh5へ順に小さくする決まりに合わないため');
    doc.design.sizes=next;
  }

  // plan を資料の写しに当てる。元の資料は変えない。
  // origins は、結果の各ページの元の番号（新しいページは null）。lines は変わる項目、failed は使えなかった項目、affected は影響するページ。
  // work は、続けて紙面を作るための写し。済んだ指示だけを外し、囲みと矢印は残す。
  function apply(source,plan,{work=false}={}){
    const doc=M.copy(source);delete doc.settingPlan;if(plan.assets)doc.assets={...doc.assets,...plan.assets};
    const first=doc.pages.slice(),lines=[],failed=[],all=new Set(),some=new Set(),removed=[];
    const at=p=>first.indexOf(p)+1,from=s=>({quote:s.quote??'',note:s.note});
    const skip=(what,reason)=>failed.push({what,reason});
    const attempt=(what,f)=>{try{f()}catch(e){if(!(e instanceof No))throw e;skip(what,e.message)}};
    const pageOf=(s,free=false)=>{const p=first[s.page-1];if(!p)throw new No('ページがないため');if(p.locked&&!free)throw new No('固定したページのため。先に「固定を外す」が要ります');return p};
    // 系統の印がある変更は、その系統の範囲だけを使う。印のない、以前に作った案は、そのまま使う。
    const steps=plan.steps.filter(s=>{if(s.track===undefined||allows(s.track,s))return true;skip('範囲の外の変更',`「${tracks[s.track]?.label??'不明な系統'}」では変えられない設定のため`);return false}),kind=k=>steps.filter(s=>s.kind===k);
    const sizes=kind('document').filter(s=>document.get(s.key)?.at==='sizes');
    // 固定を外す指示は、そのページへのほかの変更より先に当てる。固定するのは、最後に当てる。
    const lock=value=>{for(const s of kind('page').filter(s=>s.key==='locked'&&s.value===value))attempt(`${s.page}ページ目の固定`,()=>{const p=pageOf(s,true),was=p.locked===true;if(was===value)return;setPage(doc,p,pages.get('locked'),value);some.add(p);lines.push({page:at(p),label:'ページの固定',from:show({kind:'flag'},was),to:show({kind:'flag'},value),...from(s)})})};
    lock(false);
    const documentLine=(f,before,s)=>{const now=ofDocument(doc,f);if(JSON.stringify(now)===JSON.stringify(before))return;for(const p of doc.pages)if(!p.locked||f.key==='paper')all.add(p);
      lines.push({page:0,label:label(f),from:show(f,before),to:show(f,now),...(f.kind==='color'?{colors:[before??D.colorsOf(source.design)[f.tone]??null,now??null]}:{}),...(f.now?{}:{later:true}),...from(s)})};
    if(sizes.length){const before={...doc.design.sizes};attempt('文字サイズ',()=>{setSizes(doc,sizes);for(const s of sizes)documentLine(document.get(s.key),before[s.key],s)})}
    for(const s of kind('document').filter(s=>!sizes.includes(s))){const f=document.get(s.key);if(f)attempt(label(f),()=>{const before=ofDocument(doc,f);setDocument(doc,f,s.value);documentLine(f,before,s)})}
    // 全ページに適用するデザインは、ページだけに決めてあった同じ項目も、資料全体に合わせる。
    const wide=kind('document').filter(s=>s.track==='design'&&document.get(s.key)).map(s=>s.key);
    if(wide.length)for(const p of doc.pages.filter(p=>!p.locked&&p.ownDesign)){
      const was=new Map(wide.map(k=>[k,ofPage(doc,p,document.get(k))]));
      for(const k of D.followDocument(doc,p,wide)){const f=document.get(k);if(!was.has(k))continue;some.add(p);lines.push({page:at(p),label:`このページだけの${label(f)}`,from:show(f,was.get(k)),to:'資料全体に合わせる'})}
    }
    const looks=kind('look'),lookLine=(p,f,before,s)=>{
      const now=ofPage(doc,p,f);if(JSON.stringify(now)===JSON.stringify(before)&&s.value!=='inherit')return;some.add(p);
      lines.push({page:at(p),label:label(f),from:show(f,before),to:s.value==='inherit'?'資料全体に合わせる':show(f,now),...(f.kind==='color'?{colors:[before??null,now??null]}:{}),...(f.now?{}:{later:true}),...from(s)});
    };
    // 文字サイズは、ページごとに5つの大小をまとめて確かめる。
    for(const n of new Set(looks.map(s=>s.page))){
      const list=looks.filter(s=>s.page===n&&document.get(s.key)?.at==='sizes');if(!list.length)continue;
      attempt(`${n}ページ目の文字サイズ`,()=>{const p=pageOf({page:n}),before={...D.of(doc,p).sizes},next={...before};for(const s of list)next[s.key]=s.value==='inherit'?doc.design.sizes[s.key]:s.value;
        if(!D.setOwn(doc,p,'sizes',next))throw new No('8から180までの整数で、h1からh5へ順に小さくする決まりに合わないため');for(const s of list)lookLine(p,document.get(s.key),before[s.key],s)});
    }
    for(const s of looks){const f=document.get(s.key);if(f&&f.at!=='sizes')attempt(`${s.page}ページ目の${label(f)}`,()=>{
      const p=pageOf(s),colored=f.kind==='color',seen=()=>ofPage(doc,p,f)??(colored?D.colorsOf(D.of(doc,p))[f.tone]:undefined),before=seen();setLook(doc,p,f,s.value);lookLine(p,f,before,s)})}
    M.withAssets(doc,doc.assets);for(const p of doc.pages)if(p.ownDesign&&!D.normalizeOwn(p.ownDesign))delete p.ownDesign;D.apply(doc);
    for(const s of kind('page').filter(s=>s.key!=='locked')){const f=pages.get(s.key);if(f)attempt(`${s.page}ページ目の${f.label}`,()=>{
      const p=pageOf(s),was=f.key==='background'&&p.tone?null:p[f.key],shown=p[f.key];setPage(doc,p,f,s.value);D.apply(doc);if((p[f.key]??null)===(shown??null)&&was===s.value)return;
      some.add(p);lines.push({page:at(p),label:f.label,from:f.kind==='slideType'&&!shown?'AIに任せる':show(f,shown),to:f.kind==='slideType'&&!p[f.key]?'AIに任せる':show(f,p[f.key]),...(f.kind==='color'?{colors:[shown,p[f.key]]}:{}),...(f.kind==='slideType'?{later:true}:{}),...from(s)})})}
    for(const s of kind('form'))attempt(`${s.page}ページ目のフォーム`,()=>{const p=pageOf(s),line=setForm(p,s.field,s.value);if(line.from===line.to&&s.value===null)return;some.add(p);lines.push({page:at(p),...line,later:true,...from(s)})});
    // ブロックは、並べ方より先に、一覧の順で設定を当てる（枠線の太さは色より先）。元の並びで引くので、先に全部を引いておく。
    const before=first.map(p=>p.blocks.slice()),find=ref=>{const r=refOf(ref),b=r&&r.kind==='b'?before[r.page]?.[r.at]:null;if(!b||b.note)throw new No('ブロックがないため');return {p:pageOf({page:r.page+1}),b}};
    const settings=kind('block').filter(s=>blocks.has(s.key)).sort((a,b)=>blocks.get(a.key).order-blocks.get(b.key).order);
    // 場所、大きさ、角度、位置の固定は、レイアウトの後に当てる。ブロックを指した指示を、レイアウトより優先するため。
    const late=s=>['x','y','w','h','angle','pin'].includes(s.key),setOne=s=>{const f=blocks.get(s.key);let name='ブロック';attempt(`${s.block}の${f.label}`,()=>{
      const {p,b}=find(s.block);name=nameOf(b);const was=ofBlock(b,f),seen=f.kind==='color'&&b.type!=='part'&&f.key!=='borderColor'?b[f.key]:was;
      try{setBlock(doc,p,b,f,s.value)}catch(e){if(e instanceof No)e.message=`${name}：${e.message}`;throw e}
      const now=ofBlock(b,f);if(JSON.stringify(now)===JSON.stringify(was))return;
      some.add(p);lines.push({page:at(p),block:name,label:f.label,from:show(f,seen),to:show(f,now),...(f.kind==='color'?{colors:[H.isHex(seen)?seen:null,H.isHex(now)?now:null]}:{}),...from(s)})})};
    settings.filter(s=>!late(s)).forEach(setOne);
    // レイアウト。page が 0 なら、その役割の全ページ。1ページへの指示を後に当てる。並べるのはアプリで、AIは場所を書かない。
    for(const s of kind('layout').sort((a,b)=>(a.page?1:0)-(b.page?1:0))){const l=K.find(s.value);attempt('レイアウト',()=>{
      if(!l)throw new No('ないレイアウトのため');const list=s.page?[first[s.page-1]]:first.filter(p=>K.roleOf(doc,p)===l.role);if(!list[0])throw new No(s.page?'ページがないため':`${K.defs.roles[l.role].label}と見なすページがないため`);D.apply(doc);
      for(const p of list){
        const n=at(p),was=K.find(p.layout)?.label??UNSET,r=K.put(doc,p,l.id,{waiting:plan.pages.includes(n)});
        if(r.why){skip(`${n}ページ目のレイアウト「${l.label}」`,r.why+(r.hint?`（${r.hint}）`:'')+'、');continue}
        if(r.changed){some.add(p);lines.push({page:n,label:'レイアウト',from:was,to:l.label,...from(s)})}
      }})}
    settings.filter(late).forEach(setOne);
    for(const s of kind('blocks')){const o=blockOps.get(s.op);if(o)attempt(o.label,()=>{
      const list=s.blocks.map(find),p=list[0]?.p;if(!p||list.some(x=>x.p!==p))throw new No('1つのページの中だけでできるため');
      if(s.op==='copyStyle')copyStyle(find(s.from).b,list.map(x=>x.b));else runBlocks(doc,p,list.map(x=>x.b),s);
      some.add(p);lines.push({page:at(p),block:list.map(x=>nameOf(x.b)).slice(0,3).join('、')+(list.length>3?` ほか${list.length-3}個`:''),label:o.label,from:'',to:[s.op==='scale'?`${s.value}％`:'',{page:'紙面を基準に',margin:'余白の内側に',each:'選んだものどうしで'}[s.to]??'',s.op==='copyStyle'?nameOf(find(s.from).b)+'と同じ':''].filter(Boolean).join(' ')||'する',...from(s)})})}
    // ページの操作。番号は、どれも元の資料のページを指す。
    const added=new Map();
    for(const s of kind('pages')){const o=pageOps.get(s.op);if(o)attempt(o.label,()=>{
      if(['add','duplicate'].includes(s.op)&&doc.pages.length>=M.limits.pages)throw new No(`資料は${M.limits.pages}ページまでのため`);
      if(s.op==='add'){
        const p=M.freshPage(doc.pages.length+1);if(s.title)p.title=String(s.title).slice(0,M.limits.title);if(T.ready(s.type))p.slideType=s.type;
        // 最後のページの後なら、並べ替えや削除があっても末尾に足す。同じ所へ続けて足すときは、指示の順に並べる。
        const after=added.get(s.page)??(s.page?pageOf(s,true):null),end=s.page===first.length,near=end?doc.pages.length-1:after?doc.pages.indexOf(after):-1;if(after&&near<0)throw new No('消すページのため');
        added.set(s.page,p);doc.pages.splice(near+1,0,p);some.add(p);lines.push({page:0,label:o.label,from:'',to:`${s.page?`${s.page}ページ目の後`:'先頭'}に「${p.title}」${p.slideType?`（${T.label(p.slideType)}）`:''}`,...from(s)});return;
      }
      const p=pageOf(s,s.op!=='delete'),i=doc.pages.indexOf(p);if(i<0)throw new No('消すページのため');
      if(s.op==='duplicate'){const c=copyPage(p);doc.pages.splice(i+1,0,c);some.add(c)}
      else if(s.op==='move'){const to=M.clamp(Math.trunc(s.to),1,doc.pages.length)-1;if(to===i)return;doc.pages.splice(i,1);doc.pages.splice(to,0,p);some.add(p)}
      else{if(doc.pages.length<2)throw new No('最後の1ページは消せないため');doc.pages.splice(i,1);removed.push(first.indexOf(p));some.delete(p);all.delete(p)}
      lines.push({page:at(p),label:o.label,from:'',to:s.op==='move'?`${M.clamp(Math.trunc(s.to),1,doc.pages.length)}ページ目へ`:s.op==='delete'?`「${p.title}」を消す`:'すぐ後に作る',...(o.confirm?{danger:true}:{}),...from(s)})})}
    lock(true);D.apply(doc);
    settle(before,plan,work);settleAsks(first,plan,work);
    return {doc,origins:doc.pages.map(p=>{const i=first.indexOf(p);return i<0?null:i}),lines,failed,removed,affected:doc.pages.flatMap((p,i)=>all.has(p)||some.has(p)?[i]:[])};
  }
  // 使い終えた指示に、反映済みの印を付ける。紙面を作り直す指示と、できなかった指示は残す。
  function settle(pages,plan,work){
    if(plan.tracks&&!plan.tracks.includes('layout'))return; // 紙面に置いた指示は、ブロック配置への指示
    const layout=new Set(plan.layout),kept=new Set(plan.unable.map(u=>u.note));
    pages.forEach((blocks,i)=>{
      const notes=blocks.flatMap((b,k)=>b.note&&!b.done?[{b,ref:`p${i+1}n${k+1}`}]:[]),said=notes.filter(n=>spoken(n.b));if(!plan.pages.includes(i+1)||!said.length)return;
      for(const n of said)if(!layout.has(n.ref)&&(work||!kept.has(n.ref)))n.b.done=true;
      if(!work&&said.every(n=>n.b.done))for(const n of notes)n.b.done=true;
    });
  }
  // 右パネルの指示欄。実行できた系統の文だけを反映済みにする。文は消さない。
  // 紙面を作り直す指示は、紙面の案を採用したとき（G.adopt）に反映済みにする。
  function settleAsks(pages,plan,work){
    const layout=new Set(plan.layout),kept=new Set(plan.unable.map(u=>u.note)),ran=plan.tracks??['layout'];
    pages.forEach((p,i)=>{
      if(!plan.pages.includes(i+1))return;
      for(const [track,letter] of [['layout','n'],['design','d']]){
        const a=ask(p,track),ref=`p${i+1}${letter}0`;if(!a||!ran.includes(track)||track==='layout'&&layout.has(ref))continue;
        if(work&&track==='layout'||!kept.has(ref))a.done=true;
      }
    });
  }
  // 採用の前に、もう一度確かめる変更。消すものと、守りを外すもの。
  const dangers=result=>result.lines.filter(l=>l.danger||l.label==='ページの固定'&&l.to==='オフ').map(l=>`・${l.page}ページ目: ${l.danger?l.to:'固定を外す'}`);
  const exports={tracks,allows,ask,asked,ofPage,defs,document,pages,pageOps,blocks,blockOps,UNSET,spoken,nameOf,label,show,resize,align,copyStyle,cannotCopy,duplicate,copyPage,reshape,fitLook,isHand,formOf,tidyUp,cannotJoin,join,split,request,apply,dangers};
  if(node)module.exports=exports;else root.PdfSettings=exports;
})(globalThis);
