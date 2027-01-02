// ページのレイアウト。今ある紙面のブロックを、AIを使わずに、決まった場所へ並べ直す（docs/13-layouts.md）。
// 一覧は layouts.json。画面、AIの変更案（settings.js）、テストが、同じ計算を使う。画面には依存しない。
// 文章、画像、自分で選んだ色には触れない。入りきらないとき、重なるときは、そのページを変えずに理由を返す。
(function(root){
  "use strict";
  const node=typeof module!=="undefined";
  const D=node?require('./design.js'):root.PdfDesign,T=node?require('./theme.js'):root.PdfTheme,L=node?require('./look.js'):root.PdfLook,A=node?require('./arrange.js'):root.PdfArrange,P=node?require('./parts.js'):root.PdfParts,M=node?require('./model.js'):root.PdfModel,B=node?require('./layout-body.js'):root.PdfLayoutBody,O=node?require('./layout-drop.js'):root.PdfLayoutDrop;
  const defs=node?require('./layouts.json'):root.PageLayouts,COVER='structure.cover',SECTION='structure.section',FULL=.9;
  const R=Math.round,list=defs.layouts,find=id=>list.find(l=>l.id===id)??null,ofRole=role=>list.filter(l=>l.role===role);

  // ---- どのページを、何と見なすか ----
  // 利用者が選んだ役割があれば、それを使う。なければ種類で決める。見た目からは推測しない。
  const autoRole=(doc,p)=>p.slideType===SECTION?'section':D.isCover(doc,doc.pages.indexOf(p))?'cover':'body';
  const roleOf=(doc,p)=>Object.hasOwn(defs.roles,p.role??'')?p.role:autoRole(doc,p);
  const setRole=(doc,p,role)=>{if(!role||role===autoRole(doc,p))delete p.role;else p.role=role};

  // ---- アプリが置いたものと、手で直したものの見分け ----
  const BOX=['x','y','w','h'],shifted=b=>Boolean(b.placed)&&BOX.some(k=>Math.abs(b[k]-b.placed[k])>.5);
  const moved=p=>p.blocks.some(shifted);
  // アプリが足した帯、色の面、線。色や位置を手で直したものは、利用者のものとして扱う。
  const isDecor=b=>['panel','rule'].includes(b.slot)&&['shape','ink'].includes(b.type),edited=b=>shifted(b)||Boolean(b.own||b.look||b.pin||b.angle||b.group);

  // ---- 高さの見積もり ----
  // 画面では、実際に描いて測る関数に差し替える（editor.js）。見積もりだけでは、教科書体などで1行ずれることがある。
  // 返すのは {h: 要る高さ, narrow: 横に入らないか, less: 省いた数値や名前の知らせの数, size: 図の中のいちばん小さい文字}。
  const guess=(doc,p,blocks)=>{const design=D.of(doc,p),lh=D.lineHeight(design);return blocks.map(b=>b.type==='part'?P.guess(b,design):{narrow:false,less:0,h:b.text.split('\n').reduce((n,l)=>n+Math.max(1,Math.ceil(T.textWidth(l,b.font)/Math.max(b.font,b.w-10-b.font*.6))),0)*b.font*lh+12})};
  let heights=guess;const measureWith=f=>{heights=f??guess};

  // block は、じゃまをしているブロック。
  class Stay extends Error{constructor(why,hint='',block=null){super(why);this.hint=hint;this.block=block}}
  // 章の番号に見える文字。「2」「第2章」「Chapter 2」など。
  const NUMBER=/^(第\s*[\d０-９〇一二三四五六七八九十百]+\s*[章部節編話回]?|[\d０-９]{1,3}\s*[章部節編.．]?|(chapter|part|section|no\.?)\s*\d{1,3}|[ivxIVX]{1,5}[.．]?)$/i,isNumber=b=>NUMBER.test(b.text.normalize('NFKC').trim()),bare=b=>/^\d{1,3}$/.test(b.text.normalize('NFKC').trim());
  const same=(a,b)=>typeof b==='string'&&b.trim()!==''&&a.replace(/\s/g,'')===b.replace(/\s/g,'');

  // ---- ブロックの役割分け ----
  const big=l=>[...l].sort((a,b)=>b.font-a.font||a.y-b.y||a.x-b.x)[0];
  const titleOf=(words,given={})=>{const plain=words.filter(b=>!isNumber(b));return words.find(b=>b.slot==='title')??words.find(b=>same(b.text,given.common?.title))??big(plain.length?plain:words)};
  function sort(doc,p,layout){
    const shown=new Set(P.visible(p.blocks.filter(b=>!b.note))),seen=p.blocks.filter(b=>shown.has(b)),stuck=b=>Boolean(b.pin||b.angle||b.group),given=p.input??{};
    if(!seen.length)throw new Stay('まだ何も置いていないため');
    const decor=seen.filter(isDecor),words=seen.filter(b=>b.type==='text'&&b.text.trim()),title=titleOf(words,given);
    if(!title)throw new Stay('題になる文字がないため','題を足すと使えます');
    if(stuck(title))throw new Stay('題を、固定しているか、傾けているか、グループにしているため','それをやめると使えます');
    const free=words.filter(b=>b!==title&&!stuck(b)),role=layout.role,number=role!=='section'?null:free.find(b=>b.slot==='number')??free.find(b=>same(b.text,given.content?.number))??big(free.filter(isNumber))??null;
    const rest=free.filter(b=>b!==number).sort((a,b)=>a.y-b.y||a.x-b.x),order=b=>b.slot?{above:0,subtitle:2,meta:3}[b.slot]??null:null;
    const isAbove=b=>order(b)===0||order(b)===null&&b.y+b.h<=title.y+Math.min(title.h,b.h)/2,above=rest.filter(isAbove),below=rest.filter(b=>!isAbove(b));
    const subtitle=below.find(b=>b.slot==='subtitle')??below.find(b=>same(b.text,given.content?.[role==='cover'?'subtitle':'lead']))??(below.length&&!below.some(b=>b.slot)&&below.every(b=>b.font<=below[0].font)&&!/^\d{4}[年./-]/.test(below[0].text.normalize('NFKC'))?below[0]:null);
    const area=b=>b.w*b.h/(doc.width*doc.height),logo=given.content?.logo,pictures=seen.filter(b=>b.type==='image'&&area(b)>=.08&&(!logo||b.ref!==logo)).sort((a,b)=>Number(b.slot==='photo')-Number(a.slot==='photo')||area(b)-area(a));
    if(layout.needs==='photo'){
      if(!pictures.length)throw new Stay('写真がないため','写真を足すと使えます');
      if(!pictures.some(b=>!stuck(b)))throw new Stay('写真を、固定しているか、傾けているか、グループにしているため','それをやめると使えます');
    }
    if(layout.needs==='number'&&!number)throw new Stay('章の番号の文字がないため','番号の文字を足すと使えます');
    return {seen,decor,title,number,above,subtitle,meta:below.filter(b=>b!==subtitle),photo:layout.needs==='photo'?pictures.find(b=>!stuck(b)):null,pictures};
  }

  // ---- 紙面の使える範囲 ----
  // J は、色の面や写真を置ける範囲。枠のある土台では枠の内側、ほかは紙面の端まで。
  function room(doc,p){
    const design=D.of(doc,p),{width:W,height:H}=doc,f=D.frame(doc,p),e=D.baseOf(design)?.edge??{x:0,top:0,bottom:0},m=D.margin(W,design),has=up=>(f?.items??[]).some(i=>up?i.y<H/2:i.y>H/2),bleed=!e.x;
    const J=bleed?{l:0,t:0,r:W,b:H}:{l:e.x-12,t:e.top-4,r:W-e.x+12,b:H-e.bottom+4};
    return {W,H,M:m,J,bleed,tall:H>W,top:Math.max(f?.top||m,Math.min(72,R(H*.1))),bottom:H-Math.max(f?.bottom||m,R(H*.06)),sizes:design.sizes,lh:D.lineHeight(design),
      // ヘッダーやフッターがあるときは、写真を、その内側に収める。
      inner:{t:has(true)?Math.max(J.t,f.top||0):J.t,b:has(false)?Math.min(J.b,H-(f.bottom||0)):J.b}};
  }
  // 地の色に合わせた、文字と面の色の名前。page は紙面に直接載る文字、face は色の面の上の文字。
  function tonesOf(doc,p){
    const design=D.of(doc,p),c=D.colorsOf(design),plain={main:'text',sub:'muted',number:'accent'},on=t=>({main:t,sub:t,number:t});
    const dark=p.tone==='accent'?'onAccent':p.tone==='highlight'?'onHighlight':!p.tone&&T.contrast(c.text,p.background)<4.5?'onAccent':null;
    return dark?{page:on(dark),face:plain,panel:'bg'}:{page:plain,face:on('onAccent'),panel:'accent'};
  }

  // ---- 1ページの並べ直し ----
  // 写しの上で並べ、{blocks} か、変えない理由 {why, hint} を返す。資料は変えない。
  // moved は、手で動かしたページも並べ直すか。waiting は、採用前の修正案があっても並べるか（その案と一緒に採用するとき）。
  // drop は、じゃまになる飾りの図形を外してもよいか。外したときは、外した図形（gone）と、色を変えた文字（colors）も返す。
  function plan(doc,page,id,{moved=false,waiting=false,drop=false}={}){
    const go=gone=>{try{return {blocks:arrange(doc,page,id,moved,waiting,gone)}}catch(e){if(!(e instanceof Stay))throw e;return {why:e.message,hint:e.hint,block:e.block}}},first=go([]);
    return first.blocks||!drop?first:without(doc,page,first,go);
  }
  // 外さなくても並ぶページは、ここに来ない。文字の下にあるものと、並べた後に重なるものだけを外す。それで並ばないときだけ、飾りを全部外す。
  function without(doc,page,first,go){
    const role=roleOf(doc,page),words=page.blocks.filter(b=>!b.note&&b.type==='text'&&b.text.trim()),shapes=O.sort(doc,page,{role,heads:[titleOf(words,page.input),role==='section'?words.find(b=>b.slot==='number')??words.find(b=>same(b.text,page.input?.content?.number))??big(words.filter(isNumber)):null],mine:isDecor}),free=shapes.filter(s=>s.kind==='drop').map(s=>s.b),others=shapes.filter(s=>['keep','unsure'].includes(s.kind)).map(s=>s.b);
    if(!free.length&&!others.length)return first;
    // 図形を全部外しても並ばなければ、図形のせいではない。
    const bare=go([...free,...others]);if(!bare.blocks)return bare;
    // 決められない図形が1つでもあれば、変えない。表紙と章の区切りでは、文字だけを動かすと、文字の入った図形が空になるので、それも変えない。
    const stop=shapes.find(s=>s.kind==='unsure')??(role==='body'?null:shapes.find(s=>s.kind==='keep'||s.kind==='own'&&s.texts.length));
    if(stop)return {why:stop.kind==='unsure'?`飾りかどうか決められない図形（${stop.why}）があるため`:`外せない図形（${stop.why}）があるため`,hint:'その図形を動かすか消すと使えます',block:stop.b};
    if(!free.length)return first;
    const content=page.blocks.filter(b=>!b.note&&b.type!=='shape'&&!isDecor(b)).map(O.ink),gone=new Set(free.filter(s=>content.some(q=>O.meets(q,s))));let r=gone.size?go([...gone]):first;
    while(!r.blocks){const next=free.find(s=>s.id===r.block?.id&&!gone.has(s));if(!next)break;gone.add(next);r=go([...gone])}
    if(!r.blocks&&gone.size<free.length){for(const s of free)gone.add(s);r=go([...gone])}
    if(!r.blocks)return r;
    const was=new Map(page.blocks.map(b=>[b.id,b]));
    return {...r,gone:page.blocks.filter(b=>gone.has(b)),colors:r.blocks.filter(b=>b.type==='text'&&!b.note&&was.has(b.id)&&was.get(b.id).color!==b.color).map(b=>({id:b.id,text:b.text,from:was.get(b.id).color,to:b.color}))};
  }
  function arrange(source,page,id,force,waiting,gone){
    const layout=find(id),role=layout&&defs.roles[layout.role].label;
    if(!layout)throw new Stay('ないレイアウトのため');
    if(page.locked)throw new Stay('固定したページのため','「固定を外す」と使えます');
    if(page.candidate&&!waiting)throw new Stay('採用していない修正案があるため','先に、案を採用するか、元のままにします');
    if(roleOf(source,page)!==layout.role)throw new Stay(`${role}と見なしていないページのため`);
    if(!force&&moved(page))throw new Stay('手で動かしたブロックがあるため','「手で動かしたページも並べ直す」を選ぶと使えます');
    const p={...page,blocks:page.blocks.filter(b=>!gone.includes(b)).map(b=>({...b,...(b.look?{look:{...b.look}}:{}),...(b.placed?{placed:{...b.placed}}:{})}))},doc={...source,pages:source.pages.map(q=>q===page?p:q)};
    if(layout.role==='body')body(doc,p,layout,!moved(page));else open(doc,p,layout,id);
    if(gone.length){
      const bad=O.legible(doc,p,page.blocks,gone,tonesOf(doc,p).page.main);
      if(bad)throw new Stay(bad.why==='photo'?`図形を外すと、写真の上の${nameOf(bad.b)}が読みにくくなるおそれがあるため`:`図形を外すと、色を自分で選んだ${nameOf(bad.b)}が読みにくくなるため`,bad.why==='photo'?'文字を写真の外へ動かすと使えます':'色をテーマの色に合わせると使えます',bad.b);
    }
    return p.blocks;
  }
  // 表紙と章の区切り。
  function open(doc,p,layout,id){
    const s=sort(doc,p,layout),c=room(doc,p),tones=tonesOf(doc,p),{W,H,M:m,J,tall}=c,w=W-2*m,out=new Map();let panel=null,rule=null,ok=true;
    const measure=(b,width,font)=>heights(doc,p,[{...b,w:R(width),font}])[0].h;
    // 題は、長さに合わせて3段階の大きさ。h1 の 1.7倍、1.35倍、1倍。3行までに収まる、いちばん大きいもの。
    // 最後の行に4文字までしか残らず、小さくすると行が減るときは、1段小さくする。
    const fitted=(b,width)=>{
      const steps=[1.7,1.35,1].map(k=>{const font=sized(k),h=measure(b,width,font);return {k,font,h,n:R((h-12)/(font*c.lh))}}),space=f=>width-10-f*.6,tail=({font,n})=>n>1&&!b.text.includes('\n')&&T.textWidth(b.text,font)-(n-1)*space(font)<=font*4.5;
      return steps.find((t,i)=>i===2||t.n<=3&&!(tail(t)&&steps[i+1].n<t.n));
    };
    const sized=k=>M.clamp(R(c.sizes.h1*k),8,180);
    // 置くものの一覧。part は、色の面の上に載るか。
    const row=(b,tone,more={})=>({b,tone,gap:10,...more}),big=(b,k,tone,more)=>row(b,tone,{k,...more});
    const head=(width,more={})=>{const t=fitted(s.title,width);return [...s.above.map(b=>row(b,'sub',{gap:0})),big(s.title,t.k,'main',{h:t.h,...more}),...(s.subtitle?[row(s.subtitle,'sub',{gap:12})]:[])]};
    const meta=(gap=28)=>s.meta.map((b,i)=>row(b,'sub',{gap:i?0:gap}));
    const chapter=(k=c.sizes.h3/c.sizes.h1,more)=>s.number?[big(s.number,bare(s.number)?Math.max(k,1.35):k,'number',more)]:[];
    // 上から順に積む。高さの合計を先に出し、縦の位置を決める。
    const stack=(items,x,width,{at=.5,from=c.top,to=c.bottom,y,align,face=false}={})=>{
      const all=items.map(i=>{if(i.rule)return {...i,h:i.rule};const font=i.k?sized(i.k):i.b.font;return {...i,font,h:Math.ceil(i.h??measure(i.b,width,font))}}),sum=all.reduce((n,i,k)=>n+i.h+(k?i.gap:0),0),start=y??Math.max(from,from+(to-from-sum)*at);let q=start;
      all.forEach((i,k)=>{if(k)q+=i.gap;if(i.rule)rule={x:x+(width-i.w)/2,y:q+i.rule/2,w:i.w,stroke:i.rule};else out.set(i.b,{x,y:q,w:width,h:i.h,k:i.k,font:i.font,tone:i.tone,align,face});q+=i.h});
      return {top:start,bottom:q,fits:sum<=to-from+1};
    };
    const picture=(l,t,r,b)=>out.set(s.photo,{x:l,y:t,w:r-l,h:b-t,photo:true}),need=v=>{ok=ok&&v};
    const inset=c.bleed?0:12;
    ({
      'cover-left'(){need(stack([...head(w*.86),...meta()],m,w*.86,{at:.44}).fits)},
      'cover-center'(){need(stack([...head(w),...meta()],m,w,{at:.46,align:'center'}).fits)},
      'cover-photo'(){
        if(tall){const y=R(H*.52);picture(J.l,c.inner.t,J.r,y);need(stack([...head(w),...meta()],m,w,{from:y+28,at:.35}).fits)}
        else{const x=R(W*.56),q=x-m-28;picture(x,c.inner.t,J.r,c.inner.b);need(stack([...head(q),...meta()],m,q,{at:.46}).fits)}
      },
      'cover-band'(){
        const l=c.bleed?0:J.l,r=c.bleed?W:J.r,x=m+inset,q=w-2*inset,a=stack(head(q),x,q,{at:.38,face:true});
        panel={x:l,y:a.top-30,w:r-l,h:a.bottom-a.top+60};need(a.fits&&a.top-30>=J.t&&a.bottom+30<=J.b&&stack(meta(),x,q,{y:a.bottom+54}).bottom<=c.bottom+1);
      },
      'cover-apart'(){
        const a=stack(head(w),m,w,{y:c.top+(tall?40:12)}),b=stack(meta(),m,w,{at:1,to:c.bottom-8});
        if(s.meta.length)rule={x:m+5,y:b.top-14,w:w-10,stroke:2};need(a.bottom+30<(s.meta.length?b.top:c.bottom+30));
      },
      'section-number'(){
        // 題が長くて入らないときは、番号を先に小さくする。
        const q=w*.9,wide=k=>T.textWidth(s.number.text.trim(),sized(k))+10+sized(k)*.1<=q;
        for(const k of [tall?6.4:5.4,3.2,2]){
          if(k!==2&&!wide(k))continue;const size=sized(k)/c.sizes.h1,names=head(q);
          out.clear();if(stack([big(s.number,size,'number',{h:sized(size)*c.lh+12}),{...names[0],gap:4},...names.slice(1),...meta()],m,q,{at:.42}).fits&&wide(k))return;
        }
        need(false);
      },
      'section-full'(){panel={x:J.l,y:J.t,w:J.r-J.l,h:J.b-J.t};const q=w-2*inset;need(stack([...chapter(),...head(q),...meta()],m+inset,q,{at:.45,face:true}).fits)},
      'section-photo'(){
        if(tall){const y=R(H*.5);picture(J.l,y,J.r,c.inner.b);need(stack([...chapter(),...head(w),...meta()],m,w,{to:y-28,at:.6}).fits)}
        else{const x=R(W*.42),q=W-m-x-36;picture(J.l,c.inner.t,x,c.inner.b);need(stack([...chapter(),...head(q),...meta()],x+36,q,{at:.45}).fits)}
      },
      'section-panel'(){
        const pw=R((J.r-J.l)*(tall?.36:.34)),x=J.l+pw,q=W-m-x-32,ems=Math.max(1,T.textWidth(s.number.text.trim(),100)/100),font=Math.min(c.sizes.h1*4.4,pw*.5,(pw-34)/ems/1.06);
        panel={x:J.l,y:J.t,w:pw,h:J.b-J.t};need(font>=c.sizes.h3&&stack([big(s.number,font/c.sizes.h1,'number')],J.l+8,pw-16,{at:.45,align:'center',face:true}).fits);
        need(stack([...head(q),...meta()],x+32,q,{at:.45}).fits);
      },
      'section-quiet'(){const names=head(w);need(stack([...chapter(c.sizes.h2/c.sizes.h1),...(s.number?[{rule:3,w:56,gap:12}]:[]),{...names[0],gap:18},...names.slice(1),...meta()],m,w,{at:.45,align:'center'}).fits)}
    })[id]();
    if(!ok)throw new Stay('文字が入りきらないため','「AIによる生成」で短くするか、文字サイズを小さくすると入ります');

    // ここから、写しのブロックに当てる。
    const box=boxed;
    for(const [b,q] of out){
      Object.assign(b,box(q));
      if(q.photo){b.slot='photo';if(b.fit!=='cover'){b.fit='cover';delete b.cropX;delete b.cropY}}
      else{
        b.slot=b===s.title?'title':b===s.number?'number':b===s.subtitle?'subtitle':s.above.includes(b)?'above':'meta';
        if(q.k){delete b.level;b.scale=Math.round(q.k*1000)/1000;b.font=sized(b.scale)}
        L.set(b,'align',q.align,D.fonts);if(b.look&&!Object.keys(b.look).length)delete b.look;
        // 自分で選んだ色と、元の資料の色のままの文字は変えない。色の面の上で読めなければ、このページは変えない。
        const own=b.own?.color||!b.colorTone,faced=D.faceOf(b);if(!own&&!faced)b.colorTone=tones[q.face?'face':'page'][q.tone];
      }
      b.placed=box(b);delete b.flow;
    }
    const made=decorate(doc,p,s.decor,{panel,rule},tones);
    check(doc,p,s,out,made,tones);
  }
  const boxed=q=>Object.fromEntries(BOX.map(k=>[k,Math.max(['w','h'].includes(k)?8:-4800,R(q[k]))]));
  // 帯、色の面、線を足す。前のレイアウトのものは、手で直していなければ外す。直したものは、色などを残して使い回す。
  function decorate(doc,p,decor,{panel,rule},tones,before=0){
    const colors=D.colorsOf(D.of(doc,p)),box=boxed,make=(slot,q)=>{
      const old=decor.find(b=>b.slot===slot),keep=old&&edited(old)?old:null;
      if(!q){if(keep)throw new Stay('前のレイアウトの帯か線を、手で直しているため','その帯か線を消すと使えます');return null}
      if(keep&&(keep.pin||keep.angle||keep.group))throw new Stay('帯か線を、固定しているか、傾けているか、グループにしているため','それをやめると使えます');
      const b=keep??{id:old?.id??M.id(),...(slot==='panel'?{type:'shape',shape:'rect',fill:colors[tones.panel],fillTone:tones.panel}:{type:'ink',points:[[0,.5],[1,.5]],color:colors[tones.page.number]??colors.accent,stroke:q.stroke,form:'line',corners:[[0,.5],[1,.5]],colorTone:tones.page.number}),slot};
      Object.assign(b,box(slot==='panel'?q:{...q,y:q.y-4,h:8}));b.placed=box(b);return b;
    };
    const made=[make('panel',panel),make('rule',rule)].filter(Boolean),blocks=p.blocks.filter(b=>!isDecor(b));blocks.splice(typeof before==='function'?Math.max(0,blocks.findIndex(before)):0,0,...made);p.blocks=blocks;
    if(blocks.length>M.limits.blocks)throw new Stay(`1ページのブロックが${M.limits.blocks}個を超えるため`);
    D.apply({...doc,pages:[...doc.pages]});return made;
  }

  // ---- 中身 ----
  const bodies=B.make({Stay,nameOf:b=>nameOf(b),same});
  // 測った結果の控え。同じブロックを、同じ幅と高さとデザインで、二度測らない。
  const kept=new Map(),LIMIT=20000;
  function body(doc,p,layout,reuse){
    const shown=new Set(P.visible(p.blocks.filter(b=>!b.note))),all=p.blocks.filter(b=>shown.has(b));if(!all.length)throw new Stay('まだ何も置いていないため');
    const decor=all.filter(isDecor),seen=all.filter(b=>!isDecor(b)),was=new Map(p.blocks.map(b=>[b,{x:b.x,y:b.y,w:b.w,h:b.h,flow:b.flow}])),c=room(doc,p),tones=tonesOf(doc,p);
    for(const b of seen)if(b.type==='text'&&b.scale){b.level='h1';delete b.scale}
    const look=JSON.stringify([D.of(doc,p),D.isCover(doc,doc.pages.indexOf(p)),p.tone,p.background,doc.width,doc.height]),names=new Map(),name=b=>{let n=names.get(b);if(!n){const {id,x,y,w,h,flow,placed,slot,src,...rest}=b;names.set(b,n=look+JSON.stringify(rest))}return n};
    // 足りない分は見積もりで進め、まとめて測ってからやり直す。
    let r,error;
    for(let round=0;round<9;round++){
      const miss=new Map(),need=(b,w,h)=>{const key=`${name(b)}|${w}|${b.type==='text'||b.part==='table'?0:Math.round(h)}`,hit=kept.get(key);if(hit)return hit;const ask={...b,w,h:Math.round(h)};miss.set(key,ask);return guess(doc,p,[ask])[0]};
      r=error=null;for(const b of seen){const q=was.get(b);if(q.flow)b.flow={...q.flow};else delete b.flow}
      try{r=bodies.arrange({doc,p,id:layout.id,room:c,need,seen,reuse})}catch(e){if(!(e instanceof Stay))throw e;error=e}
      if(!miss.size)break;if(kept.size>LIMIT)kept.clear();const list=[...miss];heights(doc,p,list.map(([,b])=>b)).forEach((v,i)=>kept.set(list[i][0],v));
    }
    if(error)throw error;
    for(const [b,q] of r.out){const kept=b.drew&&!O.handled(b);Object.assign(b,boxed(q));if(kept)O.draw(b);b.slot=b===r.title?'title':r.above.includes(b)?'above':'flow';if(b.slot!=='flow')delete b.flow;b.placed=boxed(b)}
    for(const b of r.still){b.slot='flow';b.placed=boxed(b)}
    // 紙面に置いた指示は、指しているものと一緒に動かす。
    for(const n of p.blocks.filter(b=>b.note)){
      const q=A.bounds(n),on=b=>{const o=was.get(b);return Math.max(0,Math.min(q.x+q.w,o.x+o.w)-Math.max(q.x,o.x))*Math.max(0,Math.min(q.y+q.h,o.y+o.h)-Math.max(q.y,o.y))},to=[...r.out.keys()].sort((a,b)=>on(b)-on(a))[0];
      if(to&&on(to)>0){const o=was.get(to);n.x=R(M.clamp(n.x+to.x-o.x,0,Math.max(0,doc.width-n.w)));n.y=R(M.clamp(n.y+to.y-o.y,0,Math.max(0,doc.height-n.h)))}
    }
    const made=decorate(doc,p,decor,{panel:tones.panel==='accent'?r.panel:null,rule:null},{...tones,panel:'surface'},b=>r.out.has(b));
    check(doc,p,{seen,photo:null},r.out,made,tones,{was,backdrop:r.backdrop});
  }
  const meet=(a,b)=>a.x<b.x+b.w-2&&a.x+a.w>b.x+2&&a.y<b.y+b.h-2&&a.y+a.h>b.y+2;
  const nameOf=b=>b.type==='text'?`文字「${b.text.trim().replace(/\s+/g,' ').slice(0,16)}」`:b.type==='part'?P.labels[b.part]:b.type==='image'?'画像':b.type==='shape'?'図形':b.form?'図形ペンの図形':'手描き';
  // 動かさなかったものとの重なりと、面の上の文字の読みやすさ。
  function check(doc,p,s,out,made,tones,{was,backdrop=[]}={}){
    const {width:W,height:H}=doc,still=s.seen.filter(b=>!out.has(b)&&!isDecor(b)&&(b.type!=='text'||b.text.trim()||D.faceOf(b))),placed=[...[...out.keys()].map(b=>b.type==='text'?D.inkBox(b):b),...made];
    for(const b of still){
      const q=A.bounds(b);if(!placed.some(o=>meet(o,q)))continue;
      // 中身を全部載せた面は、並べた後も全部が載っていれば、そのままでよい。
      const holds=o=>o.x>=q.x-2&&o.y>=q.y-2&&o.x+o.w<=q.x+q.w+2&&o.y+o.h<=q.y+q.h+2;if(backdrop.includes(b)&&[...out.keys()].every(o=>holds(was.get(o))&&p.blocks.indexOf(o)>p.blocks.indexOf(b))&&placed.every(holds))continue;
      if(q.w>=W*FULL&&q.h>=H*FULL)throw new Stay(`ページ全体を覆う${nameOf(b)}があるため`,'背景の色に置き換えて消すと使えます',b);
      if(b.type==='image'&&!was)throw new Stay('写真か画像が文字と重なるため',s.photo?'重なる画像を動かすと使えます':`写真のあるページでは「${list.find(l=>l.role===roleOf(doc,p)&&l.needs==='photo').label}」が使えます`);
      throw new Stay(`動かせない${nameOf(b)}と重なるため`,'それを動かすか消すと使えます',b);
    }
    const panel=made.find(b=>b.slot==='panel');
    if(was&&panel)for(const b of out.keys())if(b.type==='text'&&(b.own?.color||!b.colorTone)&&!D.faceOf(b)&&meet(b,panel)&&T.contrast(b.color,panel.fill)<(b.font>=24?3:4.5))throw new Stay(`色を自分で選んだ${nameOf(b)}が、脇の面の上で読みにくくなるため`,'文字の色をテーマの色に合わせると使えます');
    for(const [b,q] of out)if(b.type==='text'&&q.face&&!D.faceOf(b)&&T.contrast(b.color,panel.fill)<(b.font>=24?3:4.5))throw new Stay(`色を自分で選んだ${nameOf(b)}が、色の面の上で読みにくくなるため`,'文字の色をテーマの色に合わせると使えます');
    if(was&&placed.some(b=>{const q=A.bounds(b);return q.x<-1||q.y<-1||q.x+q.w>W+1||q.y+q.h>H+1}))throw new Stay('紙面からはみ出すため');
    if(D.groundHits(doc,p,placed.filter(b=>b.type!=='shape'&&b.slot!=='photo')).length)throw new Stay('デザインの枠と重なるため');
  }

  // 並べ直した結果を、資料に当てる。ブロックは同じものを使い続け、変えるのは中の値だけ。変わったら true、同じなら false、変えられなければ理由を返す。
  const sorted=v=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[z])=>a<z?-1:1)):v,plainOf=blocks=>JSON.stringify(blocks.map(({id,src,...b})=>b),(k,v)=>sorted(v));
  function put(doc,p,id,options){
    const r=plan(doc,p,id,options);if(!r.blocks)return r;
    const changed=plainOf(r.blocks)!==plainOf(p.blocks)||p.layout!==id,now=new Map(p.blocks.map(b=>[b.id,b]));
    if(changed){
      p.blocks=r.blocks.map(b=>{const old=now.get(b.id);if(!old)return b;for(const k of Object.keys(old))if(!(k in b))delete old[k];return Object.assign(old,b)});p.layout=id;
    }
    return {changed,...(r.gone?{gone:r.gone,colors:r.colors}:{})};
  }
  // 選んだレイアウトを、合う役割の全ページ（pages があれば、そのページだけ）に当てる。chosen は {cover:id, body:id, section:id}。
  // 変わったページ（done）、もう同じだったページ（same）、変えなかったページと理由（kept）、飾りの図形を外したページと外した図形（removed）を、番号で返す。
  function run(doc,chosen,{pages=null,moved=false,drop=false}={}){
    const done=[],kept=[],equal=[],removed=[];
    for(const p of pages?pages.map(i=>doc.pages[i]):doc.pages){
      const id=chosen[roleOf(doc,p)];if(!id)continue;const r=put(doc,p,id,{moved,drop}),n=doc.pages.indexOf(p)+1;if(r.gone?.length)removed.push({page:n,shapes:r.gone,colors:r.colors});
      if(r.why)kept.push({page:n,why:r.why,hint:r.hint});else(r.changed?done:equal).push(n);
    }
    return {done,kept,same:equal,removed};
  }
  // AIが作り直した紙面を、そのページで選んであるレイアウトに並べる。並べられなければ null。
  function again(doc,p,blocks){
    if(!p.layout||moved(p))return null;const q={...p,blocks},copy={...doc,pages:doc.pages.map(o=>o===p?q:o)};delete q.candidate;return plan(copy,q,p.layout,{moved:true}).blocks??null;
  }
  // 印だけを外す。見えている大きさは残す。
  function forget(blocks){for(const b of blocks){delete b.slot;delete b.placed;delete b.flow;if(b.scale){delete b.scale;b.level??='h1'}}return blocks}
  // 土台、文字サイズ、用紙などを変えた後、当て直すと並びが変わるページの番号。
  const stale=doc=>doc.pages.flatMap((p,i)=>{if(!p.layout||p.locked||p.candidate||moved(p)||find(p.layout)?.role!==roleOf(doc,p))return [];const r=plan(doc,p,p.layout);if(!r.blocks)return [];
    // 書体の高さのわずかな違いでは知らせない。
    const now=new Map(p.blocks.map(b=>[b.id,b]));return r.blocks.length!==p.blocks.length||r.blocks.some(b=>{const o=now.get(b.id);return !o||BOX.some(k=>Math.abs(o[k]-b[k])>16)})?[i+1]:[]});

  // 選ぶ画面の見本と、テストで使う架空のページ。photo は画像のデータ。
  function sample({width,height,design},id,photo,words={}){
    const layout=find(id),t={cover:{title:'窓口の改善と来年度の進め方',subtitle:'待ち時間を半分にした取り組み',meta:['架空サービス株式会社 業務改善チーム','2027年4月']},section:{number:'2',title:'来年度の進め方',subtitle:'4月から3つの段階に分けて、全部の窓口へ広げます。',meta:[]},body:{title:'待ち時間は半分になりました',meta:[],text:'受付の手順を見直し、3つあった窓口を1つにまとめました。来る前に用紙を書けるようにして、窓口での記入も減らしています。',chart:true,points:'・朝の混雑がなくなった\n・問い合わせが3割減った\n・残業が月8時間減った'}}[layout.role],c={...t,...words};
    const text=(slot,text,level,y)=>({id:`${id}-${slot}-${y}`,type:'text',slot,text,level,x:60,y,w:400,h:40,font:design.sizes[level],color:'#000000',colorTone:'text',fill:'transparent',bold:['title','number'].includes(slot)});
    const p={title:layout.label,background:'#ffffff',tone:'bg',slideType:{cover:COVER,section:SECTION,body:'message.explanation'}[layout.role],blocks:[...(c.number?[text('number',c.number,'h1',40)]:[]),text('title',c.title,'h1',90),...(c.subtitle?[text('subtitle',c.subtitle,'h3',140)]:[]),...c.meta.map((m,i)=>text('meta',m,'h4',190+i*40)),...(layout.needs==='photo'?[{id:id+'-photo',type:'image',slot:'photo',src:photo,x:60,y:300,w:400,h:300}]:[]),...(layout.role==='body'?[text('text',c.text,'h4',140),...(c.chart?[{id:id+'-chart',type:'part',part:'chart',x:60,y:200,w:400,h:250,data:{kind:'bar',direction:'vertical',title:'平均の待ち時間（分）',categories:['4月','5月','6月','7月'],series:[{name:'待ち時間',values:[18,15,11,9]}],emphasis:[3]}}]:[]),text('points',c.points,'h4',470)]:[])]},doc={version:1,title:c.title,width,height,design,pages:[p]};
    D.apply(doc);const r=put(doc,p,id);return {doc,...r};
  }
  const exports={defs,list,find,ofRole,autoRole,roleOf,setRole,moved,shifted,measureWith,plan,put,run,again,forget,stale,sample};
  if(node)module.exports=exports;else root.PdfLayouts=exports;
})(globalThis);
