// AIへ渡す内容の組み立てと、返答を完成物へ変える処理。画面には依存しない。
(function(root){
  "use strict";
  const node=typeof module!=="undefined";
  const D=node?require('./design.js'):root.PdfDesign,M=node?require('./model.js'):root.PdfModel,T=node?require('./types.js'):root.PdfTypes,P=node?require('./parts.js'):root.PdfParts;
  const finished=p=>p.blocks.filter(b=>!b.note), pending=p=>p.blocks.filter(b=>b.note&&!b.done);
  // AIが番号で位置と大きさだけを変えられる要素。表とグラフの中身は、AIに変えさせない。
  // カードに載せた画像は、種類を選んだページだけで渡す。ほかの生成では、カードと一緒に残す。
  const isTyped=(p,mode)=>mode!=='range'&&Boolean(p.slideType);
  const shown=(p,typed)=>typed?finished(p):P.visible(finished(p));
  const assets=(p,typed)=>shown(p,typed).filter(b=>['image','ink','part'].includes(b.type));
  const partLabel=P.labels;
  // 種類を選んだページは、フォームの入力だけでも生成できる。目次は、ほかのページの見出しから作れる。
  const hasWork=p=>finished(p).length>0||pending(p).length>0||Boolean(T.ready(p.slideType)&&(T.hasInput(p)||T.find(p.slideType).fromOutline));
  // 利用枠を使う前に分かる不足。生成できるときは null。
  function shortage(p){
    if(!p.slideType)return null;
    const type=T.ready(p.slideType);
    if(!type)return 'この版では使えない種類です。「種類を選ぶ」で選び直してください。';
    if(type.numbers==='required'&&!/[0-9０-９〇一二三四五六七八九十百千]/.test(JSON.stringify([T.current(p),pending(p).map(b=>b.text??''),finished(p).map(b=>b.text??b.data??'')])))
      return `「${type.label}」には数値が必要です。「内容を入力」か、ページ上の指示に数値を書いてください。`;
    if(type.assets==='required'&&!finished(p).some(b=>['image','ink'].includes(b.type)))return `「${type.label}」には画像が必要です。「＋ 画像」で追加してください。`;
    return null;
  }
  const box=b=>({x:Math.round(b.x),y:Math.round(b.y),w:Math.round(b.w),h:Math.round(b.h)});

  const theme=node?require('./theme.js'):root.PdfTheme;
  // テーマと、本文に使える縦の範囲は、設定した資料だけに入れる。設定のない資料では、渡す内容を変えない。
  function describeDesign(doc,p){
    const {design,width}=doc,t=D.templates[design.template],frame=D.frame(doc,p),given=theme.describe(design.theme,frame);
    return {template:t.label,guide:t.guide,colors:Object.fromEntries(Object.entries(D.palette(design)??{}).filter(([k])=>!k.endsWith('Text')&&(!/highlight/i.test(k)||design.theme?.accentColor))),font:D.fonts[design.font].label,lineHeight:D.lineHeight(design),margin:D.margin(width,design),
      levels:Object.fromEntries(Object.entries(D.levels).map(([k,l])=>[k,{use:l.label,size:design.sizes[k]}])),
      ...(D.headingInset[design.theme?.headingStyle]?{headingInset:D.headingInset[design.theme.headingStyle]}:{}),
      ...(given?{theme:given}:{}),...(frame?{contentArea:{top:frame.top||D.margin(width,design),bottom:doc.height-(frame.bottom||D.margin(width,design)),clear:[frame.top,doc.height-frame.bottom]}}:{})};
  }
  function describeNote(b){
    if(b.type==='text')return {kind:'text',...box(b),text:b.text};
    if(b.type==='shape')return {kind:'shape',...box(b),shape:b.shape};
    const step=Math.max(1,Math.ceil(b.points.length/40));
    return {kind:'pen',...box(b),points:b.points.filter((_,i)=>i%step===0||i===b.points.length-1).map(([x,y])=>[Math.round(b.x+x*b.w),Math.round(b.y+y*b.h)])};
  }

  // 範囲指定。閉じたペンの線と図形の指示を、囲みとして扱う。
  function outlineOf(b){
    const at=([x,y])=>[b.x+x*b.w,b.y+y*b.h];
    if(b.type==='shape'&&b.shape==='ellipse')return Array.from({length:36},(_,i)=>at([.5+.5*Math.cos(i*Math.PI/18),.5+.5*Math.sin(i*Math.PI/18)]));
    if(b.type==='shape')return [[0,0],[1,0],[1,1],[0,1]].map(at);
    if(b.type!=='ink'||b.points.length<4)return null;
    const line=b.points.map(at),[a,z]=[line[0],line.at(-1)];
    return Math.hypot(a[0]-z[0],a[1]-z[1])<=Math.hypot(b.w,b.h)*.3?line:null;
  }
  function inside([x,y],poly){
    let hit=false;
    poly.forEach(([ax,ay],i)=>{const [bx,by]=poly.at(i-1);if((ay>y)!==(by>y)&&x<(bx-ax)*(y-ay)/(by-ay)+ax)hit=!hit});
    return hit;
  }
  function crosses(a,b,c,d){
    const side=(p,q,r)=>Math.sign((q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]));
    return side(a,b,c)*side(a,b,d)<0&&side(c,d,a)*side(c,d,b)<0;
  }
  // 囲みに少しでもかかっているか。
  function touches(b,poly){
    const corners=[[b.x,b.y],[b.x+b.w,b.y],[b.x+b.w,b.y+b.h],[b.x,b.y+b.h]];
    return poly.some(([x,y])=>x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h)||corners.some(c=>inside(c,poly))
      ||poly.some((q,i)=>corners.some((c,j)=>crosses(poly.at(i-1),q,corners.at(j-1),c)));
  }
  function range(doc,p){
    const outlines=pending(p).map(outlineOf).filter(Boolean),all=P.visible(finished(p));
    const targets=all.filter(b=>outlines.some(o=>touches(b,o)));
    if(!targets.length)return {outlines:outlines.length,targets};
    const xs=targets.flatMap(b=>[b.x,b.x+b.w]),ys=targets.flatMap(b=>[b.y,b.y+b.h]);
    for(const o of outlines)for(const [x,y] of o){xs.push(x);ys.push(y)}
    const x=M.clamp(Math.floor(Math.min(...xs)),0,doc.width-8),y=M.clamp(Math.floor(Math.min(...ys)),0,doc.height-8);
    const w=M.clamp(Math.ceil(Math.max(...xs)),x+8,doc.width)-x,h=M.clamp(Math.ceil(Math.max(...ys)),y+8,doc.height)-y;
    // 文章が伸びてよい下端。すぐ下にある対象外の要素の手前まで。
    const below=all.filter(b=>!targets.includes(b)&&b.y>=y+h&&b.x<x+w&&b.x+b.w>x).map(b=>b.y);
    return {outlines:outlines.length,targets,area:{x,y,w,h},limit:Math.min(doc.height,...below)};
  }

  // ratioOf は、画像の元の縦横比を返す。
  function request(doc,index,mode,ratioOf=b=>b.w/b.h){
    const p=doc.pages[index],typed=isTyped(p,mode),kept=assets(p,typed),part=mode==='range'?range(doc,p):null;
    const mark=b=>part?{target:part.targets.includes(b),...(part.targets.includes(b)?{number:part.targets.indexOf(b)+1}:{})}:{};
    const number=ref=>{const b=kept.find(b=>b.type==='image'&&b.ref===ref);return b?kept.indexOf(b)+1:0};
    return {mode,...(typed?{slideType:p.slideType,input:T.current(p,number)}:{}),documentTitle:doc.title,outline:doc.pages.map(q=>q.title),page:index+1,width:doc.width,height:doc.height,
      design:describeDesign(doc,p),...(part?{area:part.area}:{}),assetCount:kept.length,notes:pending(p).map(describeNote),
      blocks:shown(p,typed).map(b=>{
        if(b.type==='text')return {...mark(b),type:'text',...box(b),text:b.text,bold:b.bold,...(b.level?{level:b.level}:{fontSize:b.font})};
        if(b.type==='shape')return {...mark(b),type:'shape',...box(b),shape:b.shape,fill:b.fillTone??b.fill};
        return {...mark(b),type:'asset',...box(b),asset:kept.indexOf(b)+1,kind:b.type==='part'?partLabel[b.part]:b.type==='image'?'画像':'手描き',...(typed&&b.type==='part'?{data:b.part==='cards'?{...b.data,cards:b.data.cards.map(c=>c.image?{...c,image:number(c.image)}:c)}:b.data}:{}),...(typed&&b.type==='image'?{ratio:ratioOf(b)}:{})};
      })};
  }

  // 文字の下にある面の色を調べ、読めない組み合わせを直す。
  function readable(blocks,text){
    const dark={accent:'onAccent',highlight:'onHighlight'};
    if(text.fillTone)return dark[text.fillTone];
    const cx=text.x+text.w/2,cy=text.y+text.h/2;
    const under=blocks.slice(0,blocks.indexOf(text)).filter(b=>b.fillTone&&b.x<=cx&&b.x+b.w>=cx&&b.y<=cy&&b.y+b.h>=cy).at(-1);
    return dark[under?.fillTone];
  }
  // 返答の段階が5種類のどれでもないときは、置き換える文字の段階か、本文にする。
  const levelOf=(level,before)=>typeof level==='string'&&Object.hasOwn(D.levels,level)?level:before??'h3';
  // part があるときは範囲指定。対象外の要素は返答を使わず、元のデータをそのまま並べ直す。
  function convert(result,doc,index,part=null){
    const p=doc.pages[index],typed=isTyped(p,part?'range':''),kept=assets(p,typed),used=new Set(),blocks=[],slots=new Map();
    // アクセントの色は、テーマで選んだ資料だけで使える。
    const extra=doc.design.theme?.accentColor?['highlight','onHighlight']:[];
    const area=part?.area??{x:0,y:0,w:doc.width,h:doc.height},right=area.x+area.w,bottom=area.y+area.h;
    const add=(b,s)=>{blocks.push(b);slots.set(b.id,part?.targets[s.replaces-1]??null)};
    // カードの画像を、ページの画像の番号から、変わらない番号（ref）に直す。画像のブロックは、カードと同じ場所に小さく残す。
    const withImages=(s,at)=>({...s,data:{...s.data,cards:(s.data?.cards??[]).map(({image,...card},i)=>{
      const original=kept[image-1];if(original?.type!=='image'||used.has(original))return card;
      used.add(original);const b={...M.copy(original),id:M.id()},h=Math.max(8,Math.min(at.h,120));b.ref??='img-'+M.id().slice(0,13);delete b.fit;
      Object.assign(b,{w:M.clamp(Math.round(h*original.w/original.h),8,at.w),h,x:at.x,y:at.y});blocks.push(b);return {...card,image:b.ref};
    })}});
    for(const s of Array.isArray(result?.blocks)?result.blocks:[]){
      if(!s||!['x','y','w','h'].every(k=>Number.isFinite(s[k])))continue;
      const x=M.clamp(Math.round(s.x),area.x,right-8),y=M.clamp(Math.round(s.y),area.y,bottom-8);
      const at={x,y,w:M.clamp(Math.round(s.w),8,right-x),h:M.clamp(Math.round(s.h),8,bottom-y)};
      const fillTone=['bg','surface','accent',...extra].includes(s.fill)?s.fill:null;
      if(s.type==='asset'){
        const original=kept[s.asset-1];
        if(!original||used.has(original)||(part&&!part.targets.includes(original)))continue;
        used.add(original);const b={...M.copy(original),...at,id:M.id()};
        if(b.type==='image'&&s.fit==='cover')b.fit='cover';else if(s.fit==='contain')delete b.fit;
        add(b,s);
      }else if(s.type==='part'&&Array.isArray(result.missing)){ // 新しい部品を作れるのは、ツールで組み立てたときだけ
        add({id:M.id(),type:'part',...at,...P.normalize(s.part==='cards'?withImages(s,at):s,'AIの返答の')},s);
      }else if(s.type==='shape'&&fillTone){
        add({id:M.id(),type:'shape',...at,shape:['rect','round','ellipse'].includes(s.shape)?s.shape:'rect',fill:'#ffffff',fillTone},s);
      }else if(s.type==='text'&&typeof s.text==='string'&&s.text.trim()){
        const b={id:M.id(),type:'text',...at,text:s.text.trim().slice(0,M.limits.text),font:24,color:'#1e2230',fill:'transparent',bold:s.bold===true,
          level:levelOf(s.level,part?.targets[s.replaces-1]?.level),colorTone:['text','muted','accent','onAccent',...extra].includes(s.color)?s.color:'text'};
        if(fillTone)b.fillTone=fillTone;
        add(b,s);
      }
    }
    // 今のカードを残したときは、載せてある画像も一緒に残す。
    if(!part){const inside=P.inCard([...blocks,...finished(p).filter(b=>b.type==='image')]),more=finished(p).filter(b=>inside(b)&&!used.has(b));more.forEach(b=>used.add(b));blocks.push(...more.map(b=>({...M.copy(b),id:M.id()})))}
    if(!part&&!blocks.some(b=>b.type!=='shape'))throw new Error('AIの返答に紙面の内容がありませんでした。');
    const merge=fresh=>part?place(p,part,fresh,slots):fresh,all=merge(blocks);
    if(all.length>M.limits.blocks)throw new Error('AIの返答の要素が多すぎました。');
    for(const b of blocks)if(b.type==='text'){
      const on=readable(all,b);
      if(on)b.colorTone=on;else if(['onAccent','onHighlight'].includes(b.colorTone))b.colorTone='text';
    }
    // 新しい表やグラフに置き換わった古い部品は、外れた素材に数えない。
    const replaced=b=>b.type==='part'&&blocks.some(n=>n.type==='part'&&n.part===b.part);
    return {blocks,merge,dropped:(part?kept.filter(b=>part.targets.includes(b)):kept).filter(b=>!used.has(b)&&!replaced(b)).length};
  }
  // 直した要素を、置き換える要素があった重なり順に入れる。新しい面は対象の背面、新しい文字は前面に置く。
  function place(p,part,fresh,slots){
    const [first,last]=[part.targets[0],part.targets.at(-1)];
    const home=b=>slots.get(b.id)??(b.type==='shape'?first:last);
    return finished(p).flatMap(b=>part.targets.includes(b)?fresh.filter(f=>home(f)===b):[b]);
  }

  // 内容の左右の端を、共通の余白にそろえる。端まで伸ばした帯や画像と、意図して片側に寄せた配置は動かさない。
  function align(blocks,width,design){
    const m=D.margin(width,design),bleeds=b=>!['text','part'].includes(b.type)&&(b.x<=4||b.x+b.w>=width-4);
    const pad=b=>b.type==='text'&&!b.fillTone?5:0; // 面のない文字は、枠の内側の余白の分だけ外に出す
    const left=b=>b.x+pad(b),right=b=>b.x+b.w-pad(b),body=blocks.filter(b=>!bleeds(b));
    if(!body.length)return blocks;
    const l=Math.min(...body.map(left)),r=Math.max(...body.map(right));
    const toL=l<=m*2?m:l,toR=r>=width-m*2?width-m:r;
    if(toR-toL<8||r-l<8)return blocks;
    const k=(toR-toL)/(r-l),at=x=>x-l<=8?toL:r-x<=8?toR:toL+(x-l)*k;
    return blocks.map(b=>{
      if(bleeds(b))return b;
      const asset=['image','ink'].includes(b.type),small=b.type==='shape'&&b.w<(r-l)*.3&&k>1;
      if(asset||small){
        const s=Math.min(1,k),w=Math.round(b.w*s),h=asset?Math.round(b.h*s):b.h;
        const x=left(b)-l<=8?toL:r-right(b)<=8?toR-w:toL+(b.x+b.w/2-l)*k-w/2;
        return {...b,x:Math.round(x),w,h};
      }
      const x=Math.round(at(left(b))),end=Math.round(at(right(b)));
      return {...b,x:x-pad(b),w:Math.max(8,end-x+pad(b)*2)};
    });
  }

  // 返答から、ページの修正案を作る。measure は、各文章に必要な高さを返す。
  function propose(result,doc,index,mode,measure){
    const p=doc.pages[index],part=mode==='range'?range(doc,p):null,findings=M.findings(result);
    // 作れる部分がなく、足りない情報だけが返った。修正案は作らない。
    if(findings.missing&&!result.blocks?.length)return {candidate:null,dropped:0,missing:findings.missing};
    const {blocks,merge,dropped}=convert(result,doc,index,part);
    D.apply({design:doc.design,pages:[{blocks}]});
    const aligned=part?blocks:align(blocks,doc.width,doc.design);
    const fitted=reflow(aligned,measure(aligned),part?part.limit:doc.height-(D.frame(doc,p)?.bottom??0));
    const look=part?{background:p.background,...(p.tone?{tone:p.tone}:{})}:{background:p.background,tone:'bg'};
    return {candidate:{title:p.title,...look,blocks:M.copy(merge(fitted)),mode,...findings},dropped};
  }

  // 枠からあふれる文字や表の分だけ枠を広げ、下の要素を下げる。ページに収まらなければ元の配置を返す。
  function reflow(blocks,needed,pageHeight){
    const out=blocks.map(b=>({...b}));
    const order=out.filter(b=>['text','part'].includes(b.type)).sort((a,b)=>a.y-b.y),done=new Set();
    for(const first of order){
      if(done.has(first))continue;
      const row=order.filter(b=>!done.has(b)&&Math.abs(b.y-first.y)<=4);
      row.forEach(b=>done.add(b));
      const grow=row.map(b=>[b,Math.ceil((needed.get(b.id)??0)-b.h)]).filter(([,d])=>d>0);
      if(!grow.length)continue;
      const d=Math.max(...grow.map(([,v])=>v)),top=Math.min(...grow.map(([b])=>b.y)),bottom=Math.min(...grow.map(([b])=>b.y+b.h));
      const grown=new Map(grow);
      for(const b of out){
        if(grown.has(b))b.h+=grown.get(b);
        else if(b.y>=bottom-1)b.y+=d;
        else if(b.type==='shape'&&b.y<=top&&b.y+b.h>=bottom-1)b.h=b.h>=pageHeight*.9?b.h:b.h+d;
      }
    }
    return out.some(b=>b.y+b.h>pageHeight)?blocks:out;
  }

  // 修正案を採用する。生成前の内容を before に残し、使った指示は反映済みにする。
  function adopt(p){
    const {blocks,background,tone}=p.candidate;delete p.candidate;
    const notes=p.blocks.filter(b=>b.note);
    p.before={title:p.title,background:p.background,blocks:M.copy(p.blocks),...(p.tone?{tone:p.tone}:{})};
    const room=Math.max(0,M.limits.blocks-blocks.length);
    p.blocks=[...blocks,...(room?notes.slice(-room):[]).map(b=>({...b,done:true}))];
    p.background=background;
    if(tone)p.tone=tone;else delete p.tone;
  }
  function revert(p){
    const {background,blocks,tone}=p.before;
    Object.assign(p,{background,blocks});
    if(tone)p.tone=tone;else delete p.tone;
    delete p.before;
  }
  const exports={finished,pending,hasWork,shortage,range,request,convert,align,reflow,propose,adopt,revert};
  if(node)module.exports=exports;else root.PdfGeneration=exports;
})(globalThis);
