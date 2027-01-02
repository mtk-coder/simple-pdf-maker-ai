// AIへ渡す内容の組み立てと、返答を完成物へ変える処理。画面には依存しない。
(function(root){
  "use strict";
  const node=typeof module!=="undefined";
  const D=node?require('./design.js'):root.PdfDesign,M=node?require('./model.js'):root.PdfModel,L=node?require('./look.js'):root.PdfLook,T=node?require('./types.js'):root.PdfTypes,A=node?require('./arrange.js'):root.PdfArrange,S=node?require('./shapes.js'):root.PdfShapes,P=node?require('./parts.js'):root.PdfParts,K=node?require('./layouts.js'):root.PdfLayouts,O=node?require('./layout-drop.js'):root.PdfLayoutDrop;
  const finished=p=>p.blocks.filter(b=>!b.note), pending=p=>p.blocks.filter(b=>b.note&&!b.done);
  // ブロック配置への指示の全部。紙面に置いた指示と、右パネルの欄の文。欄の文は場所を持たないので、最後に置く。
  const asked=p=>{const a=p.asks?.layout;return [...pending(p),...(a&&!a.done&&a.text.trim()?[{type:'ask',text:a.text}]:[])]};
  // AIが番号で位置と大きさだけを変えられる要素。表とグラフの中身は、AIに変えさせない。
  // カードに載せた画像は、ツールで組み立てるページだけで渡す。ほかの生成では、カードと一緒に残す。
  // ツールで組み立てるのは、種類を選んだページと、印（method）の付いた新しいページ。範囲指定では使わない。
  const usesTools=(p,mode)=>mode!=='range'&&Boolean(p.slideType||p.method==='tools');
  const shown=(p,typed)=>typed?finished(p):P.visible(finished(p));
  const assets=(p,typed)=>shown(p,typed).filter(b=>['image','ink','part'].includes(b.type));
  const partLabel=P.labels;
  const tidy=b=>b.type==='ink'&&Boolean(b.form)&&!b.asDrawn;
  // 種類を選んだページは、フォームの入力だけでも生成できる。目次は、ほかのページの見出しから作れる。
  const hasWork=p=>finished(p).length>0||asked(p).length>0||Boolean(T.ready(p.slideType)&&(T.hasInput(p)||T.find(p.slideType).fromOutline));
  // 利用枠を使う前に分かる不足。生成できるときは null。
  function shortage(p){
    if(!p.slideType)return null;
    const type=T.ready(p.slideType);
    if(!type)return 'この版では使えない種類です。「種類を選ぶ」で選び直してください。';
    const ranked=type.tools?.put_frame?.form==='map'; // 順番が書いてあれば、数値がなくても位置が決まる
    if(type.numbers==='required'&&!(ranked?/[0-9０-９〇一二三四五六七八九十百千順<>＜＞→]/:/[0-9０-９〇一二三四五六七八九十百千]/).test(JSON.stringify([T.current(p),asked(p).map(b=>b.text??b.description??''),finished(p).map(b=>b.text??b.data??'')])))
      return `「${type.label}」には数値${ranked?'か順番（「価格の安い順に…」など）':''}が必要です。「内容を入力」か、ページ上の指示に${ranked?'':'数値を'}書いてください。`;
    if(type.assets==='required'&&!finished(p).some(b=>b.type==='image'||(b.type==='ink'&&!tidy(b))))return `「${type.label}」には画像が必要です。「＋ 画像」で追加してください。`;
    return null;
  }
  // 描いたままの手描き。図形に整えたものは、図形ペンの図形と同じに扱う。
  const isHand=b=>b.type==='ink'&&Boolean(b.hand)&&!tidy(b);
  // 枠どうしが重なるか。端が触れるくらいは数えない。
  const meets=(a,b,slack=3)=>{const p=A.bounds(a),q=A.bounds(b);return p.x+p.w>q.x+slack&&q.x+q.w>p.x+slack&&p.y+p.h>q.y+slack&&q.y+q.h>p.y+slack};
  // 手描きが、今の文字や図に重ねて書いてあるか。下線、丸囲み、蛍光ペンなど。
  const marked=(b,blocks)=>blocks.some(q=>!q.note&&['text','part','image'].includes(q.type)&&meets(b,q));
  // 手描きの大きさは、大きさについての指示があるときだけ変える。そのときも縦横比は保つ。
  // 大きさの指示を、もう設定の変更で反映していれば（applied）、ここでは変えない。
  const asksSize=(p,applied=[])=>!applied.some(a=>/大きさ|文字サイズ|ページサイズ|拡大|幅|高さ/.test(a.split('：')[0]))&&asked(p).some(b=>/大き|小さ|拡大|縮小|サイズ|縮め|広げ|倍/.test(b.text??b.description??''));
  // AIの示した枠の中央に、元の大きさのまま置く。場所が同じなら、元の値をそのまま使う。
  function handBox(b,at,area,resize){
    if(['x','y','w','h'].every(k=>Math.abs(at[k]-b[k])<=1))return {x:b.x,y:b.y,w:b.w,h:b.h};
    const k=resize?Math.max(8/b.w,8/b.h,Math.min(at.w/b.w,at.h/b.h)):1,w=b.w*k,h=b.h*k,put=(from,size,own,low,room)=>own>room?low:M.clamp(Math.round(from+(size-own)/2),low,low+room-own);
    return {x:put(at.x,at.w,w,area.x,area.w),y:put(at.y,at.h,h,area.y,area.h),w,h};
  }
  // 手描きのおおまかな形。長い線から順に12本まで、点は全体で40くらいに減らす。
  function sketch(b){
    const size=s=>{const q=S.boundsOf(s);return Math.hypot(q.w,q.h)},all=M.strokesOf(b),most=new Set([...all].sort((p,q)=>size(q)-size(p)).slice(0,12)),lines=all.filter(s=>most.has(s)),step=Math.max(1,Math.ceil(lines.flat().length/40));
    return lines.map(s=>s.filter((_,i)=>i%step===0||i===s.length-1).map(p=>p.map(Math.round)));
  }
  const box=b=>({x:Math.round(b.x),y:Math.round(b.y),w:Math.round(b.w),h:Math.round(b.h)});

  const theme=node?require('./theme.js'):root.PdfTheme;
  // テーマと、本文に使える縦の範囲は、設定した資料だけに入れる。設定のない資料では、渡す内容を変えない。
  function describeDesign(doc,p){
    const {width}=doc,design=D.of(doc,p),t=D.designs[design.template],base=D.baseOf(design),style=D.headingStyle(design),frame=D.frame(doc,p),given=theme.describe(design.theme,frame);
    return {template:t.label,guide:t.guide,colors:Object.fromEntries(Object.entries(D.palette(design)??{}).filter(([k])=>!k.endsWith('Text')&&k!=='line'&&(!/highlight/i.test(k)||design.theme?.accentColor||base))),font:D.fonts[design.font].label,lineHeight:D.lineHeight(design),margin:D.margin(width,design),
      levels:Object.fromEntries(Object.entries(D.levels).map(([k,l])=>[k,{use:l.label,size:design.sizes[k]}])),
      ...(D.headingInset[style]?{headingInset:D.headingInset[style]}:{}),...(base?{base:true}:{}),
      ...(given?{theme:given}:{}),...(frame?{contentArea:{top:frame.top||D.margin(width,design),bottom:doc.height-(frame.bottom||D.margin(width,design)),clear:[frame.top,doc.height-frame.bottom]}}:{})};
  }
  function describeNote(b){
    if(b.type==='ask')return {kind:'ask',text:b.text};
    if(b.type==='text')return {kind:'text',...box(b),text:b.text};
    const said=b.description?{description:b.description}:{};
    if(b.type==='shape')return {kind:'shape',...box(b),shape:b.shape,...said};
    // 何本かの線でできた絵は、線の区切りも渡す。点の数は、絵全体で40くらいに減らす。
    const step=Math.max(1,Math.ceil(b.points.length/40)),lines=M.strokesOf(b).map(s=>s.filter((_,i)=>i%step===0||i===s.length-1).map(p=>p.map(Math.round)));
    return {kind:'pen',...box(b),...(lines.length>1?{strokes:lines}:{points:lines[0]}),...said};
  }

  // 範囲指定。閉じたペンの線と図形の指示を、囲みとして扱う。何本かの線でできた絵は、1本ずつ見る。
  function outlinesOf(b){
    const at=([x,y])=>[b.x+x*b.w,b.y+y*b.h];
    if(b.type==='shape'&&b.shape==='ellipse')return [Array.from({length:36},(_,i)=>at([.5+.5*Math.cos(i*Math.PI/18),.5+.5*Math.sin(i*Math.PI/18)]))];
    if(b.type==='shape')return [[[0,0],[1,0],[1,1],[0,1]].map(at)];
    if(b.type!=='ink')return [];
    const strokes=M.strokesOf(b);
    return strokes.filter(line=>{
      if(line.length<4)return false;
      const [a,z]=[line[0],line.at(-1)],size=strokes.length>1?S.boundsOf(line):b;
      return Math.hypot(a[0]-z[0],a[1]-z[1])<=Math.hypot(size.w,size.h)*.3;
    });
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
    const corners=A.corners(b);
    return poly.some(([x,y])=>b.angle?inside([x,y],corners):x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h)||corners.some(c=>inside(c,poly))
      ||poly.some((q,i)=>corners.some((c,j)=>crosses(poly.at(i-1),q,corners.at(j-1),c)));
  }
  function range(doc,p){
    const outlines=pending(p).flatMap(outlinesOf),all=P.visible(finished(p));
    const targets=all.filter(b=>outlines.some(o=>touches(b,o)));
    if(!targets.length)return {outlines:outlines.length,targets};
    const boxes=targets.map(A.bounds),xs=boxes.flatMap(b=>[b.x,b.x+b.w]),ys=boxes.flatMap(b=>[b.y,b.y+b.h]);
    for(const o of outlines)for(const [x,y] of o){xs.push(x);ys.push(y)}
    const x=M.clamp(Math.floor(Math.min(...xs)),0,doc.width-8),y=M.clamp(Math.floor(Math.min(...ys)),0,doc.height-8);
    const w=M.clamp(Math.ceil(Math.max(...xs)),x+8,doc.width)-x,h=M.clamp(Math.ceil(Math.max(...ys)),y+8,doc.height)-y;
    // 文章が伸びてよい下端。すぐ下にある対象外の要素の手前まで。
    const below=all.filter(b=>!targets.includes(b)).map(A.bounds).filter(b=>b.y>=y+h&&b.x<x+w&&b.x+b.w>x).map(b=>b.y);
    return {outlines:outlines.length,targets,area:{x,y,w,h},limit:Math.min(doc.height,...below)};
  }

  // 範囲指定で直せる、部品の中身の一覧。key は右パネルの欄と同じ。
  const fieldsOf=b=>P.editable(b).sections.flatMap(s=>s.fields.map(f=>({key:`${s.key}.${f.key}`,label:`${s.label(b.data)} / ${f.label}`,value:f.get(b.data)})));
  // AIの返した変更を、1つずつ確かめながら当てる。使えない変更は当てずに、理由を返す。
  function applyEdits(b,edits){
    let data=M.copy(b.data);const list=()=>P.editable({part:b.part,data}).sections,changed=[],rejected=[],fresh=[],given=[],name=P.labels[b.part],quote=v=>v.trim()?`「${v.replace(/\s+/g,' ').slice(0,60)}」`:'空欄';
    const attempt=f=>{const next=M.copy(data);f(next);data=P.normalize({part:b.part,data:next}).data};
    // 足した行は new1、new2 と呼ぶ。今の場所は fresh に持つ。
    const rowOf=key=>{const m=/^new(\d+)$/.exec(key);return m?fresh[m[1]-1]===undefined?null:'r'+fresh[m[1]-1]:/^r\d+$/.test(key)?'r'+origin[key.slice(1)]:key};
    const origin=Object.fromEntries(list().filter(s=>/^r\d+$/.test(s.key)).map(s=>[s.key.slice(1),Number(s.key.slice(1))]));
    const add=e=>{
      if(!P.editable({part:b.part,data}).add)throw new Error('行を足せない部品のため');
      const count=list().filter(s=>/^r\d+$/.test(s.key)).length,after=e.key==='head'?-1:/^r\d+$/.test(e.key)?origin[e.key.slice(1)]:count-1,to=(after??count-1)+1;
      attempt(d=>{P.editable({part:b.part,data}).add.run(d);if(to<count)P.move({part:b.part,data:d},count,to)});
      for(const k of Object.keys(origin))if(origin[k]>=to)origin[k]++;
      fresh.forEach((n,i)=>{if(n>=to)fresh[i]++});fresh.push(to);given.push(new Set());
      // 仮の名前は残さない。中身は、続く set で入れる。
      changed.push({add:true,at:fresh.length-1,key:`new${fresh.length}`});
    };
    const set=e=>{
      const [row,...rest]=e.key.split('.'),section=list().find(s=>s.key===rowOf(row)),field=section?.fields.find(f=>f.key===rest.join('.'));if(!field)throw new Error('その欄がないため');
      const made=/^new(\d+)$/.exec(row);
      // 同じ欄のほかの値に桁区切りがあれば、書き方をそろえる。
      const peers=list().flatMap(s=>s.fields.filter(f=>f.key===field.key).map(f=>f.get(data))),commas=peers.some(v=>/^[+-]?\d{1,3}(,\d{3})+/.test(v.trim()));
      const before=field.get(data),value=(commas?e.value.trim().replace(/^([+-]?)(\d{4,})(?=(\.\d+)?$)/,(m,sign,n)=>sign+n.replace(/\B(?=(\d{3})+$)/g,',')):e.value).slice(0,field.max),where=`${name} ${section.label(data)} / ${field.label}`;if(before===value){if(made)given[made[1]-1].add(field.key);return}
      attempt(d=>field.set(d,value));const now=list().find(s=>s.key===rowOf(row)).fields.find(f=>f.key===field.key).get(data);
      if(made)given[made[1]-1].add(field.key);
      if(now!==before)changed.push({text:made?`${name} 足した行 / ${field.label}: ${quote(now)}`:`${where}: ${quote(before)}→${quote(now)}`,label:`${name} ${field.label}`,before:made?'':before,now,...(made?{made:Number(made[1])}:{})});
    };
    for(const e of edits.filter(e=>e.op==='add'))try{add(e)}catch(error){rejected.push([e,error.message])}
    // 開始と終了のように、片方だけでは決まりに合わないものがあるので、残りをもう一度試す。
    let left=edits.filter(e=>e.op==='set');for(let pass=0;left.length&&pass<3;pass++){const failed=[];for(const e of left)try{set(e)}catch(error){failed.push([e,error.message])}if(pass===2)rejected.push(...failed);left=failed.map(([e])=>e)}
    // 足した行で中身が決まらなかったものは、仮の名前や前の行の日付が紙面に出ないように外す。
    const needs={chart:['name'],frame:['name','x','y'],relation:['name'],flow:['head'],timeline:['date','head',...(data.items?.some(s=>s.end)?['end']:[]),...(data.form==='lanes'?['lane']:[])]}[b.part]??[];
    fresh.forEach((at,i)=>{
      if(given[i].size&&needs.every(k=>given[i].has(k))){const drop=b.part==='cards'?'head':b.part==='timeline'?'lane':null;if(drop&&!given[i].has(drop))attempt(d=>{delete (d.cards??d.items)[at][drop]});return}
      const lacks=P.editable({part:b.part,data}).sections.find(s=>s.key==='r'+at).fields.filter(f=>needs.includes(f.key)&&!given[i].has(f.key)).map(f=>f.label).join('、');
      attempt(d=>P.editable({part:b.part,data}).sections.find(s=>s.key==='r'+at).remove.run(d));changed.splice(changed.findIndex(c=>c.add&&c.at===i),1);
      for(let k=changed.length-1;k>=0;k--)if(changed[k].made===i+1)changed.splice(k,1);
      fresh.forEach((n,k)=>{if(n>at)fresh[k]--});for(const k of Object.keys(origin))if(origin[k]>at)origin[k]--;
      rejected.push([{key:'行の追加'},`足す行の${lacks||'中身'}が指示から決まらないため`]);
    });
    const gone=[...new Set(edits.filter(e=>e.op==='remove').map(e=>e.key))].map(key=>[key,rowOf(key)]).sort((x,y)=>Number(y[1]?.slice(1))-Number(x[1]?.slice(1)));
    for(const [key,row] of gone)try{
      const s=list().find(s=>s.key===row);if(!s?.remove)throw new Error('その行がないため');const values=s.fields.map(f=>f.get(data)).filter(v=>v.trim()),text=`${name} ${s.label(data)}: 削除`;attempt(s.remove.run);changed.push({text,label:name,removed:values});
    }catch(error){rejected.push([{key},error.message])}
    return {data,changed:changed.map(c=>c.add?{...c,text:`${name}: 行を追加`}:c),rejected:rejected.map(([e,reason])=>({what:`${name}の変更（${e.key}${e.value?`: ${quote(e.value)}`:''}）`,reason,handling:'この変更は使わず、元のままにしました'}))};
  }
  // フォームの値が、直した結果に残っているか。残らないものは、次の生成で元に戻ると知らせる。
  function formConflicts(p,changes){
    if(!T.ready(p.slideType)||!p.input)return [];
    const plain=v=>{const s=String(v).normalize('NFKC').trim(),date=P.readDate(s);return date??(P.cellNumber(s)??s)},leaves=new Map(),out=new Map();let rows=false;
    const walk=(v,label)=>{if(typeof v==='string'){if(v.trim())leaves.set(plain(v),{label,text:v})}else if(Array.isArray(v))v.forEach(x=>walk(x,label));else if(v&&typeof v==='object')Object.values(v).forEach(x=>walk(x,label))};
    const now=T.current(p);for(const l of T.layers(T.find(p.slideType)))for(const f of l.fields){const v=now[l.layer]?.[f.key];if(v===undefined||['choice','image','boolean','multi'].includes(f.type))continue;if(['rows','table','numberTable'].includes(f.type))rows=true;walk(v,f.label)}
    const say=(field,detail)=>out.set(field+detail,{field,detail:detail+'。フォームも直さないと、次のAI生成で元に戻ります'});
    for(const c of changes){
      if(c.add){if(rows)say('行の数','フォームにない行を足しました');continue}
      if(c.removed){const hit=c.removed.map(v=>leaves.get(plain(v))).find(Boolean);if(hit)say(hit.label,`フォームにある「${hit.text.slice(0,60)}」の行を消しました`);continue}
      const before=plain(c.before),after=plain(c.now),exact=leaves.get(before);
      if(exact&&before!==after){say(exact.label,`フォームは「${exact.text.slice(0,60)}」、この修正案は${c.now.trim()?`「${c.now.slice(0,60)}」`:'空欄'}です`);continue}
      for(const [value,leaf] of leaves)if(value.length>1&&!/^[-\d.]+$/.test(value)&&before.includes(value)&&!after.includes(value))say(leaf.label,`フォームの「${leaf.text.slice(0,60)}」が、この修正案では変わっています`);
    }
    return [...out.values()];
  }

  // ratioOf は、画像の元の縦横比を返す。
  // applied は、先に反映した設定の説明。同じ指示に、設定と紙面の両方が書いてあるときだけ渡す。
  function request(doc,index,mode,ratioOf=b=>b.w/b.h,applied=[]){
    const p=doc.pages[index],typed=usesTools(p,mode),kept=assets(p,typed),part=mode==='range'?range(doc,p):null;
    const aimed=b=>part?{target:part.targets.includes(b),...(part.targets.includes(b)?{number:part.targets.indexOf(b)+1}:{})}:{};
    const number=ref=>{const b=kept.find(b=>b.type==='image'&&b.ref===ref);return b?kept.indexOf(b)+1:0};
    return {mode,...(!typed?{}:p.slideType?{slideType:p.slideType,input:T.current(p,number)}:{method:p.method}),documentTitle:doc.title,outline:doc.pages.map(q=>q.title),page:index+1,width:doc.width,height:doc.height,
      design:describeDesign(doc,p),...(part?{area:part.area}:{}),assetCount:kept.length,notes:asked(p).map(describeNote),...(applied.length?{applied}:{}),
      blocks:shown(p,typed).map(b=>{
        const style=typed||part?L.describe(b):null,mark=b=>({...aimed(b),...(style?{style}:{})});
        if(b.type==='text')return {...mark(b),type:'text',...box(b),text:b.text,bold:b.bold,...(b.level||b.scale?{level:b.level??'h1'}:{fontSize:b.font})};
        if(b.type==='shape')return {...mark(b),type:'shape',...box(b),shape:b.shape,fill:b.fillTone??b.fill};
        return {...mark(b),type:'asset',...box(b),asset:kept.indexOf(b)+1,kind:b.type==='part'?partLabel[b.part]:b.type==='image'?'画像':'手描き',...(tidy(b)?{form:S.forms[b.form],...(b.form==='arrow'?{direction:S.facing(b)}:{})}:{}),...(isHand(b)?{hand:true,...(marked(b,finished(p))?{over:true}:{}),...(asksSize(p,applied)?{}:{keep:true}),strokes:sketch(b)}:{}),...(typed&&b.type==='part'?{data:b.part==='cards'?{...b.data,cards:b.data.cards.map(c=>c.image?{...c,image:number(c.image)}:c)}:b.data}:{}),...(typed&&b.type==='image'?{ratio:ratioOf(b)}:{}),...(part&&b.type==='part'&&part.targets.includes(b)?{fields:fieldsOf(b)}:{})};
      })};
  }

  // 文字の下にある面の色を調べ、読めない組み合わせを直す。
  // page は、下に何もない文字が載る、紙面の地の色。デザインの色に合わせていないページでだけ渡す。
  function readable(blocks,text,colors,page=null){
    const dark={accent:'onAccent',highlight:'onHighlight'};
    if(text.fillTone)return dark[text.fillTone];
    const cx=text.x+text.w/2,cy=text.y+text.h/2;
    // 利用者が色を選んだ面の上では、本文と白抜きのうち、読めるほうを使う。
    const below=D.under(blocks,text),ground=D.faceOf(text)??(own=>own?.own?.fill||own?.colors?.fill?D.faceOf(own):null)(below)??(below?null:page);
    if(ground)return theme.contrast(colors[text.colorTone+'Text']??colors[text.colorTone]??colors.text,ground)>=4.5?undefined:['text','onAccent'].sort((a,b)=>theme.contrast(colors[b],ground)-theme.contrast(colors[a],ground))[0];
    const under=blocks.slice(0,blocks.indexOf(text)).filter(b=>b.fillTone&&b.x<=cx&&b.x+b.w>=cx&&b.y<=cy&&b.y+b.h>=cy).at(-1);
    return dark[under?.fillTone];
  }
  // 利用者がブロックに選んだ色の引き継ぎ。中身が同じまま残ったブロックには、選んだ色を付け直す。
  // 中身が変わったもの、色についての指示があるときの文字と図形は、テーマの色のままにし、その名前を返す。部品の色はAIが変えられないので、指示があっても残す。
  const asksColor=p=>asked(p).some(b=>/色|カラー|colou?r|(赤|青|緑|黄|黒|白|紫|橙|灰|ピンク|オレンジ|グレー)(く|に|で|の)/i.test(b.text??b.description??''));
  // 中身が同じまま残ったブロックか。
  const kin=(o,n)=>n.type===o.type&&(o.type==='text'?n.text===o.text.trim():o.type==='part'?n.part===o.part&&JSON.stringify(n.data)===JSON.stringify(o.data):n.shape===o.shape&&['x','y','w','h'].every(k=>Math.abs(o[k]-n[k])<=12));
  // ブロックごとの設定の引き継ぎ。AIが元のブロックを示したもの（sources）と、中身が同じまま残ったものに付け直し、そのうえで、AIの返した変更（styles）を当てる。
  // 行き先のない設定は、外れたことを知らせるために名前を返す。
  function carryLooks(doc,originals,blocks,used,sources,styles){
    const taken=new Set(sources.keys()),lost=[];
    for(const [n,o] of sources)L.inherit(n,o,D.fonts);
    for(const o of originals){
      if(o.type==='ink')continue; // 描いた図形は、設定も含めて元のまま残る。消えるのは、指示で消したときだけ
      const names=L.names(o,k=>D.fonts[k].label);if(!names.length&&!o.group||used.has(o)||[...sources.values()].includes(o))continue;
      const n=blocks.find(n=>!taken.has(n)&&kin(o,n));if(n){taken.add(n);L.inherit(n,o,D.fonts)}
      else if(names.length)lost.push(`${o.type==='text'?`文字「${o.text.trim().replace(/\s+/g,' ').slice(0,24)}」`:o.type==='part'?P.labels[o.part]:'図形'}の${names.join('、')}`);
    }
    for(const [n,style] of styles){const before=n.angle;L.change(n,style,D.fonts);if(n.angle&&n.angle!==before&&!n.pin)A.keepInside(n,doc.width,doc.height)}
    return lost;
  }
  function carryColors(p,originals,blocks,used,slots){
    const asked=asksColor(p),taken=new Set(),lost=[],near=(a,b)=>['x','y','w','h'].every(k=>Math.abs(a[k]-b[k])<=12);
    for(const o of originals.filter(D.hasOwnColors)){
      if(used.has(o)||o.type==='ink')continue; // 図形ペンの図形は、色も含めて元のまま残る
      const same=n=>!taken.has(n)&&n.type===o.type&&!D.hasOwnColors(n)&&(o.type==='text'?n.text===o.text.trim():o.type==='part'?n.part===o.part&&JSON.stringify(n.data)===JSON.stringify(o.data):n.shape===o.shape&&(slots.get(n.id)===o||near(n,o)));
      const next=asked&&o.type!=='part'?null:blocks.find(same);
      if(!next){lost.push(o.type==='text'?`文字「${o.text.trim().replace(/\s+/g,' ').slice(0,24)}」`:o.type==='part'?P.labels[o.part]:'図形');continue}
      taken.add(next);
      if(o.type==='part')next.colors=M.copy(o.colors);else for(const key of Object.keys(o.own))D.setColor(next,key,o[key]);
    }
    return lost;
  }
  // 返答の段階が5種類のどれでもないときは、置き換える文字の段階か、本文にする。
  const levelOf=(level,before)=>typeof level==='string'&&Object.hasOwn(D.levels,level)?level:before??'h3';
  // part があるときは範囲指定。対象外の要素は返答を使わず、元のデータをそのまま並べ直す。
  function convert(result,doc,index,part=null,applied=[]){
    const p=doc.pages[index],typed=usesTools(p,part?'range':''),kept=assets(p,typed),used=new Set(),blocks=[],slots=new Map(),mine=new Set(),sources=new Map(),styles=new Map(),before=part?part.targets:shown(p,typed),report={changes:[],missing:[],recolored:[],restyled:[]};
    const origin=new Map(); // 手描きなどの素材が、どれの続きか
    // 範囲の中の部品の中身。位置が返らなくても、直した部品は元の場所に残す。
    const edited=new Map();
    if(part)part.targets.forEach((b,i)=>{
      const edits=(Array.isArray(result?.edits)?result.edits:[]).filter(e=>e&&e.target===i+1&&typeof e.key==='string'&&typeof e.value==='string');if(b.type!=='part'||!edits.length)return;
      const {data,changed,rejected}=applyEdits(b,edits);edited.set(b,data);report.changes.push(...changed);report.missing.push(...rejected);
    });
    // アクセントの色は、テーマで選んだ資料だけで使える。
    const design=D.of(doc,p),extra=design.theme?.accentColor||D.baseOf(design)?['highlight','onHighlight']:[];
    const area=part?.area??{x:0,y:0,w:doc.width,h:doc.height},right=area.x+area.w,bottom=area.y+area.h;
    const add=(b,s)=>{
      const o=before[(part?s.replaces:typed?s.source:0)-1];if(o&&b.type!=='part'&&!used.has(o))sources.set(b,o);if(s.style)styles.set(b,s.style);
      // 利用者が置いたか手直しした図形は、AIが返し直しても、利用者のもの。
      if(b.type==='shape'&&[before[(part?s.replaces:typed?s.source:0)-1],...before.filter(o=>kin(o,b))].some(o=>o?.type==='shape'&&O.owned(o)))mine.add(b.id);
      // レイアウトの印を引き継ぐ。題と章の番号は、AIが段階を変えないかぎり、レイアウトの大きさのままにする。
      const from=before[(part?s.replaces:typed?s.source:0)-1];
      if(from?.slot&&from.type===b.type&&['text','shape'].includes(b.type)){b.slot=from.slot;if(from.placed)b.placed=part?{...from.placed}:box(b);if(part&&from.flow)b.flow={...from.flow};if(from.scale&&b.level==='h1'){delete b.level;b.scale=from.scale}}
      blocks.push(b);slots.set(b.id,part?.targets[s.replaces-1]??null)};
    // カードの画像を、ページの画像の番号から、変わらない番号（ref）に直す。画像のブロックは、カードと同じ場所に小さく残す。
    const withImages=(s,at)=>({...s,data:{...s.data,[s.part==='cards'?'cards':'nodes']:(s.data?.[s.part==='cards'?'cards':'nodes']??[]).map(({image,...card},i)=>{
      const original=kept[image-1];if(original?.type!=='image'||used.has(original))return card;
      used.add(original);const b={...M.copy(original),id:M.id()},h=Math.max(8,Math.min(at.h,120));b.ref??='img-'+M.id().slice(0,13);delete b.fit;
      Object.assign(b,{w:M.clamp(Math.round(h*original.w/original.h),8,at.w),h,x:at.x,y:at.y});blocks.push(b);return {...card,image:b.ref};
    })}});
    for(const s of Array.isArray(result?.blocks)?result.blocks:[]){
      if(!s||!['x','y','w','h'].every(k=>Number.isFinite(s[k])))continue;
      const x=M.clamp(Math.round(s.x),area.x,right-8),y=M.clamp(Math.round(s.y),area.y,bottom-8);
      const at={x,y,w:M.clamp(Math.round(s.w),8,right-x),h:M.clamp(Math.round(s.h),8,bottom-y)};
      // 傾けたブロックの枠は、回す前の形で持つ。見た目が範囲に収まるなら、範囲からはみ出す枠も認める。位置を固定したものは動かさない。
      const held=s.type==='asset'?kept[s.asset-1]:before[(part?s.replaces:typed?s.source:0)-1];
      if(held?.pin)Object.assign(at,box(held));
      else if(held?.angle){const given={...box(s),angle:held.angle},r=A.bounds(given);Object.assign(at,given.w>=8&&given.h>=8&&r.x>=area.x-4&&r.y>=area.y-4&&r.x+r.w<=right+4&&r.y+r.h<=bottom+4?box(given):box(held))}
      if(held&&isHand(held)&&!held.pin)Object.assign(at,handBox(held,box(s),area,asksSize(p,applied)));
      const fillTone=['bg','surface','accent',...extra].includes(s.fill)?s.fill:null;
      if(s.type==='asset'){
        const original=kept[s.asset-1];
        if(!original||used.has(original)||(part&&!part.targets.includes(original)))continue;
        used.add(original);const b={...M.copy(original),...at,id:M.id()};origin.set(b.id,original);if(edited.has(original))b.data=edited.get(original);
        if(b.type==='image'&&s.fit==='cover')b.fit='cover';else if(s.fit==='contain'&&b.fit!=='contain')for(const k of ['fit','cropX','cropY'])delete b[k];
        add(b,s);
      }else if(s.type==='part'&&Array.isArray(result.missing)){ // 新しい部品を作れるのは、ツールで組み立てたときだけ
        add({id:M.id(),type:'part',...at,...P.normalize(['cards','relation'].includes(s.part)?withImages(s,at):s,'AIの返答の')},s);
      }else if(s.type==='shape'&&Object.hasOwn(S.arrows,s.shape)){ // 説明付きの絵の指示から作る矢印。図形ペンの矢印と同じものにする
        const ends=M.copy(S.arrows[s.shape]);add({id:M.id(),type:'ink',...at,points:ends,corners:M.copy(ends),form:'arrow',color:'#17456e',colorTone:fillTone==='highlight'?'highlight':'accent',stroke:L.fields.stroke.default},s);
      }else if(s.type==='shape'&&fillTone){
        add({id:M.id(),type:'shape',...at,shape:['rect','round','ellipse'].includes(s.shape)?s.shape:'rect',fill:'#ffffff',fillTone},s);
      }else if(s.type==='text'&&typeof s.text==='string'&&s.text.trim()){
        const b={id:M.id(),type:'text',...at,text:s.text.trim().slice(0,M.limits.text),font:24,color:'#1e2230',fill:'transparent',bold:s.bold===true,
          level:levelOf(s.level,part?.targets[s.replaces-1]?.level),colorTone:['text','muted','accent','onAccent',...extra].includes(s.color)?s.color:'text'};
        if(fillTone)b.fillTone=fillTone;
        add(b,s);
      }
    }
    const answered=blocks.some(b=>!['shape','ink'].includes(b.type));
    for(const [original,data] of edited)if(!used.has(original)){used.add(original);const b={...M.copy(original),id:M.id(),data};blocks.push(b);slots.set(b.id,original)}
    // 図形ペンの図形と手描きの線は完成物。指示で消すと返答に書かれたもののほかは、返答から漏れても元の場所に残す。
    const gone=asked(p).length&&Array.isArray(result?.removed)?result.removed:[];
    kept.forEach((b,i)=>{if(b.type!=='ink'||used.has(b)||gone.includes(i+1)||(part&&!part.targets.includes(b)))return;used.add(b);const same={...M.copy(b),id:M.id()};origin.set(same.id,b);blocks.push(same);slots.set(same.id,b)});
    // 手描きは、AIが後から面を敷いても隠れないように、いちばん前に置く。利用者が文字や図の後ろに回していたものは、面のすぐ前に置く。
    if(!part){
      const was=finished(p),behind=b=>was.slice(was.indexOf(b)+1).some(q=>q.type!=='ink'&&meets(b,q)),hands=was.filter(isHand).flatMap(b=>{const n=blocks.find(n=>origin.get(n.id)===b);return n?[[n,behind(b)]]:[]});
      const low=hands.filter(([,back])=>back).map(([n])=>n),top=hands.filter(([,back])=>!back).map(([n])=>n),rest=blocks.filter(b=>!low.includes(b)&&!top.includes(b)),first=rest.findIndex(b=>b.type!=='shape'),at=first<0?rest.length:first;
      blocks.splice(0,blocks.length,...rest.slice(0,at),...low,...rest.slice(at),...top);
    }
    // 今のカードを残したときは、載せてある画像も一緒に残す。
    if(!part){const inside=P.inCard([...blocks,...finished(p).filter(b=>b.type==='image')]),more=finished(p).filter(b=>inside(b)&&!used.has(b));more.forEach(b=>used.add(b));blocks.push(...more.map(b=>({...M.copy(b),id:M.id()})))}
    if(!part&&!answered)throw new Error('AIの返答に紙面の内容がありませんでした。');
    report.restyled=carryLooks(doc,before,blocks,used,sources,styles);
    report.recolored=carryColors(p,part?part.targets:finished(p),blocks,used,slots);
    const merge=fresh=>part?place(p,part,fresh,slots):fresh,all=merge(blocks);
    if(all.length>M.limits.blocks)throw new Error('AIの返答の要素が多すぎました。');
    const colors=D.colorsOf(design),ground=p.tone||part||p.background===colors.bg?null:p.background;
    for(const b of blocks)if(b.type==='text'&&!b.own?.color){
      const on=readable(all,b,colors,ground);
      if(on)b.colorTone=on;else if(['onAccent','onHighlight'].includes(b.colorTone))b.colorTone='text';
    }
    // 新しい表やグラフに置き換わった古い部品は、外れた素材に数えない。
    const replaced=b=>b.type==='part'&&blocks.some(n=>n.type==='part'&&n.part===b.part);
    return {blocks,merge,mine,report,dropped:(part?kept.filter(b=>part.targets.includes(b)):kept).filter(b=>!used.has(b)&&!replaced(b)).length};
  }
  // 直した要素を、置き換える要素があった重なり順に入れる。新しい面は対象の背面、新しい文字は前面に置く。
  function place(p,part,fresh,slots){
    const [first,last]=[part.targets[0],part.targets.at(-1)];
    const home=b=>slots.get(b.id)??(b.type==='shape'?first:last);
    return finished(p).flatMap(b=>part.targets.includes(b)?fresh.filter(f=>home(f)===b):[b]);
  }

  // 内容の左右の端を、共通の余白にそろえる。端まで伸ばした帯や画像と、意図して片側に寄せた配置は動かさない。
  function align(blocks,width,design){
    // 傾けたものと、位置を固定したものも動かさない。
    const m=D.margin(width,design),bleeds=b=>b.angle||b.pin||isHand(b)||!['text','part'].includes(b.type)&&(b.x<=4||b.x+b.w>=width-4);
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
  function propose(result,doc,index,mode,measure,applied=[]){
    const p=doc.pages[index],part=mode==='range'?range(doc,p):null,findings=M.findings(result);
    // 作れる部分がなく、足りない情報だけが返った。修正案は作らない。
    if(findings.missing&&!result.blocks?.length)return {candidate:null,dropped:0,missing:findings.missing};
    const {blocks,merge,mine,dropped,report}=convert(result,doc,index,part,applied);
    if(part){
      // 置き換えた文章も、フォームの値と照らし合わせる。
      const texts=(result.blocks??[]).flatMap(s=>{const old=part.targets[s?.replaces-1];return old?.type==='text'&&s.type==='text'&&typeof s.text==='string'?[{before:old.text,now:s.text}]:[]});
      const lines=report.changes.map(c=>c.text),more=M.findings({changed:lines.length>20?[...lines.slice(0,19),`ほか${lines.length-19}件`]:lines,conflicts:formConflicts(p,[...report.changes,...texts]),
        missing:[...report.missing,...(Array.isArray(result.rejected)?result.rejected:[]),...(Array.isArray(result.unable)?result.unable:[]).filter(t=>typeof t==='string'&&t.trim()).map(what=>({what,reason:'範囲指定では直せないため',handling:'この部分は元のままです'}))]});
      Object.assign(findings,more);
    }
    if(report.restyled.length)findings.restyled=report.restyled.slice(0,20);
    if(report.recolored.length)findings.recolored=report.recolored.slice(0,20);
    const design=D.of(doc,p);D.apply({design,pages:[{blocks}]});
    const aligned=part?blocks:align(blocks,doc.width,design);
    const fitted=reflow(aligned,measure(aligned),part?part.limit:doc.height-(D.frame(doc,p)?.bottom??0));
    // 背景はスライドのデザインの範囲なので、ブロック配置では変えない。
    const look={background:p.background,...(p.tone?{tone:p.tone}:{})};
    // 元は離れていた手描きに、文字や図の枠が重なったか。
    // レイアウトを選んであるページは、AIが決めた文章を、同じレイアウトに並べ直す。入りきらなければ、AIの並べ方のまま見せて、印を外す。
    const ranged=part?null:K.again(doc,p,fitted),placed=part?fitted:ranged??K.forget(fitted),layout=part||ranged?p.layout:null;
    for(const b of placed)if(b.type==='shape'&&b.slot!=='panel')O.draw(b,mine.has(b.id));
    const all=merge(placed),apart=finished(p).filter(b=>isHand(b)&&!marked(b,finished(p))).map(b=>JSON.stringify(b.points)),covered=all.some(b=>isHand(b)&&apart.includes(JSON.stringify(b.points))&&marked(b,all));
    return {candidate:{title:p.title,...look,blocks:M.copy(all),...(layout?{layout}:{}),mode,...findings},dropped,...(covered?{covered}:{})};
  }

  // 枠からあふれる文字や表の分だけ枠を広げ、下の要素を下げる。ページに収まらなければ元の配置を返す。
  function reflow(blocks,needed,pageHeight){
    const out=blocks.map(b=>({...b}));
    const order=out.filter(b=>['text','part'].includes(b.type)&&!b.angle&&!b.pin).sort((a,b)=>a.y-b.y),done=new Set();
    for(const first of order){
      if(done.has(first))continue;
      const row=order.filter(b=>!done.has(b)&&Math.abs(b.y-first.y)<=4);
      row.forEach(b=>done.add(b));
      const grow=row.map(b=>[b,Math.ceil((needed.get(b.id)??0)-b.h)]).filter(([,d])=>d>0);
      if(!grow.length)continue;
      const d=Math.max(...grow.map(([,v])=>v)),top=Math.min(...grow.map(([b])=>b.y)),bottom=Math.min(...grow.map(([b])=>b.y+b.h));
      const grown=new Map(grow);
      for(const b of out){
        if(b.pin)continue;
        if(grown.has(b))b.h+=grown.get(b);
        else if(b.y>=bottom-1)b.y+=d;
        else if(b.type==='shape'&&b.y<=top&&b.y+b.h>=bottom-1)b.h=b.h>=pageHeight*.9?b.h:b.h+d;
      }
    }
    // 傾けた文章は、ほかを動かさずに枠だけを広げる。
    for(const b of out)if(b.angle&&!b.pin)b.h=Math.max(b.h,Math.ceil(needed.get(b.id)??0));
    return out.some(b=>!b.angle&&!b.pin&&b.y+b.h>pageHeight)?blocks:out;
  }

  // 修正案を採用する。生成前の内容を before に残し、使った指示は反映済みにする。
  function adopt(p){
    const {blocks,background,tone,layout}=p.candidate;delete p.candidate;
    const notes=p.blocks.filter(b=>b.note);
    p.before={title:p.title,background:p.background,blocks:M.copy(p.blocks),...(p.tone?{tone:p.tone}:{}),...(p.layout?{layout:p.layout}:{})};
    if(layout)p.layout=layout;else delete p.layout;
    const room=Math.max(0,M.limits.blocks-blocks.length);
    p.blocks=[...blocks,...(room?notes.slice(-room):[]).map(b=>({...b,done:true}))];
    p.background=background;
    if(tone)p.tone=tone;else delete p.tone;
    if(p.asks?.layout?.text.trim())p.asks={...p.asks,layout:{...p.asks.layout,done:true}};
  }
  function revert(p){
    const {background,blocks,tone,layout}=p.before;
    p.blocks=blocks;if(layout)p.layout=layout;else delete p.layout;
    // このページだけのベースの色を選んでいれば、背景はデザインの側に任せる。
    if(p.ownDesign?.theme?.bgColor){if(!tone&&!p.ownDesign.ground)p.ownDesign.ground=background}
    else{p.background=background;if(tone)p.tone=tone;else delete p.tone}
    // 生成前に戻すと、使った指示も、もう一度使える。
    if(p.asks?.layout?.done)p.asks={...p.asks,layout:{text:p.asks.layout.text}};
    delete p.before;
  }
  const exports={finished,pending,asked,hasWork,shortage,range,request,convert,align,reflow,propose,adopt,revert};
  if(node)module.exports=exports;else root.PdfGeneration=exports;
})(globalThis);
