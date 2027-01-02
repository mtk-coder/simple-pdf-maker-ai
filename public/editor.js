(() => {
 "use strict";
 const M=PdfModel,D=PdfDesign,P=PdfParts,G=PdfGeneration,T=PdfTypes,H=PdfTheme,S=PdfShapes,L=PdfLook,A=PdfArrange,V=PdfSettings,K=PdfLayouts,$=id=>document.getElementById(id),make=(tag,cls)=>{const e=document.createElement(tag);if(cls)e.className=cls;return e};
 const SVG="http://www.w3.org/2000/svg",stage=$('stage');let doc=M.fresh(),pi=0,sel=null,more={of:null,ids:[]},tool='move',scale=1,drag=null,undo=[],redo=[];
 let restoreFailed=false;
 // 編集の道具。カーソル、ドラッグの動き、ボタンの表示は、すべて tool から決める。'move' は選ぶ・動かす・大きさを変える、'pen' はAIへの指示を書く、'hand' は描いたままPDFに残す、'shape' はPDFに残る図形を描く。
 const tools={move:'move',pen:'draw',hand:'drawHand',shape:'drawShape'};
 function setTool(next){if(next!==tool){recent=[];writing=null}tool=next;render()}
 // 図形ペンで続けて描いた線。矢印の軸と矢じりのように、分けて描いた線を1つの図形にまとめるために使う。
 let recent=[];
 // 手描きペンで書いている途中のまとまり。lines は紙面の座標の線、floor は1本ずつ戻せる下限、undone は戻した線。
 // 書いている間は、線ごとに資料全体の控えを取らず、ここだけで戻す。書き終えると、まとまりが1回で戻る。
 let writing=null;
 // ペンごとの、最後に使った色と太さ。このブラウザーに覚える。色が null なら、テーマの色（手描きペンは文字の色、図形ペンは主な色）に従う。
 const PENS='simple-pdf-maker-pens',penFields={pen:['inkColor','inkStroke'],hand:['handColor','handStroke'],shape:['shapeColor','shapeStroke']},penTone={hand:'text',shape:'accent'};
 const pens=Object.fromEntries(Object.keys(penFields).map(k=>[k,{color:k==='pen'?'#ce2545':null,stroke:L.fields.stroke.default}]));
 try{const kept=JSON.parse(localStorage.getItem(PENS))??{};for(const [k,pen] of Object.entries(pens)){pen.color=M.hex(kept[k]?.color,pen.color);pen.stroke=L.value('stroke',kept[k]?.stroke)??pen.stroke}}catch{}
 const themeInk=k=>{const c=D.colorsOf(D.of(doc,page())),tone=penTone[k];return c[tone+'Text']??c[tone]},penColor=k=>pens[k].color??themeInk(k);
 const paint=(b,k)=>pens[k].color?{...b,own:{color:penTone[k]}}:{...b,colorTone:penTone[k]};
 const inkedBy=(b,k)=>b.color===penColor(k)&&b.stroke===pens[k].stroke&&Boolean(b.own)===Boolean(pens[k].color);
 function setPen(k,more){
  Object.assign(pens[k],more);if(penTone[k]&&pens[k].color===themeInk(k))pens[k].color=null;
  try{localStorage.setItem(PENS,JSON.stringify(pens))}catch{}
  showPens();
 }
 function showPens(){for(const [k,[color,stroke]] of Object.entries(penFields)){$(color).value=penColor(k);$(stroke).value=pens[k].stroke}}
 // ペンを使っている間に、右パネルで色か太さを変えたら、次の線にも使う。
 function keepPen(b){const k=b.type!=='ink'?null:b.note?'pen':b.hand?'hand':'shape';if(k&&k===tool)setPen(k,{color:b.note||b.own?b.color:null,stroke:b.stroke})}
 const notify=(text='',error=false)=>{$('notice').textContent=text;$('notice').dataset.error=String(error)};
 const on=(k,fn)=>$(k).addEventListener('click',fn),field=(k,fn)=>$(k).addEventListener('change',e=>fn(e.target.value));
 // 保存するJSONには、生成前の内容と採用前の修正案を含めない。
 const without=(...keys)=>(k,v)=>keys.includes(k)?undefined:v;
 const page=()=>doc.pages[pi], selected=()=>page().blocks.find(b=>b.id===sel);
 // 選んだもの。sel は最後に選んだ1つで、複数のときだけ more に全部を持つ。sel が変われば、more は自然に外れる。
 const picked=()=>{const ids=more.of===sel?more.ids:[sel];return page().blocks.filter(b=>ids.includes(b.id))};
 function pick(ids,main=ids.at(-1)??null){sel=main;more={of:main,ids}}
 // グループの1つを選ぶと、全部を選ぶ。
 const unitOf=b=>b.group?page().blocks.filter(q=>q.group===b.group).map(q=>q.id):[b.id];
 // 自動保存。資料の中身はここで、置き場所と順番は autosave.js で扱う。
 const store=PdfAutosave.create({serialize:omitted=>JSON.stringify(doc,without(...omitted)),show:showSave});
 let alertKind=null;
 function showAlert(kind,text='',actions=[]){
  alertKind=kind;const box=$('saveAlert');box.hidden=!kind;
  const line=make('div','line');line.append(...actions.map(([label,f])=>{const b=make('button');b.textContent=label;b.onclick=f;return b}));
  box.replaceChildren(...(kind?[text,...(actions.length?[line]:[])]:[]));
 }
 function showSave({state,dirty,full,omitted=[],at}){
  const lost=omitted.length>1?'採用前の修正案と、「生成前に戻す」の控え':'「生成前に戻す」の控え';
  $('saveState').textContent={saving:'保存中…',saved:at?`保存済み ${String(at.getHours()).padStart(2,'0')}:${String(at.getMinutes()).padStart(2,'0')}`:'保存済み',empty:'保存した内容はありません',conflict:'自動保存を停止中',paused:'自動保存を停止中'}[state]??'保存できません';
  $('saveBox').dataset.state=state;
  const json=['JSONを保存',()=>$('save').click()];
  if(state==='conflict')showAlert(state,'別のタブで保存した内容が変わったため、この画面からの自動保存を止めました。どちらの内容を使うか選んでください。'+(dirty?'この画面の変更は、まだ自動保存していません。':''),[['別のタブの内容を読み込む',useOther],['この画面の内容で上書き',overwriteOther],json]);
  else if(state==='failed')showAlert(state,(full?'ブラウザーの保存容量を超えたため、自動保存できません。':'自動保存に失敗しました。')+'閉じる前に「JSONを保存」を使ってください。',[json]);
  else if(state==='saved'&&omitted.length)showAlert(state,`容量が足りないため、${lost}を除いて保存しました。再読込すると、除いたものは消えます。`);
  else if(state!=='saving'&&alertKind)showAlert(null);
 }
 async function useOther(){
  try{if(!await store.takeOther(json=>{const model=M.normalize(JSON.parse(json));remember();doc=model;pi=Math.min(pi,doc.pages.length-1);sel=null;render();notify('別のタブの内容を読み込みました。「元に戻す」で、この画面の前の内容に戻せます。')}))notify('別のタブで、保存した内容が消されています。続けるときは「この画面の内容で上書き」を選んでください。',true)}
  catch{notify('別のタブの内容を読み込めませんでした。この画面の内容は変わっていません。',true)}
 }
 async function overwriteOther(){if(confirm('別のタブで保存した内容を、この画面の内容で上書きしますか？'))await store.overwrite()}
 function autosave(){
  store.changed();thumbs.changed();
  if(restoreFailed)notify('自動保存を停止中です。閉じる前に「JSONを保存」を使ってください。',true);
 }
 // 読めなかった資料や、続きとして使えなかった控えを、ファイルに残せるようにする。
 function rescueLink(text,json){
  const link=make('a');link.href=URL.createObjectURL(new Blob([json],{type:'application/json'}));link.download='recovery.json';link.textContent=text;return link;
 }
 let endPause=()=>{},untouched=false;
 function pauseFor(json){
  restoreFailed=true;store.pause();showSave({state:'paused'});
  const link=rescueLink('復元できなかった資料を退避',json),resume=make('button');
  resume.textContent='自動保存を再開';
  endPause=()=>{restoreFailed=false;URL.revokeObjectURL(link.href);$('savePaused').hidden=true;$('savePaused').replaceChildren();endPause=()=>{}};
  resume.onclick=async()=>{
   if(!confirm('元のJSONを退避しましたか？現在の資料で自動保存を上書きします。'))return;
   if(!await store.resume()){notify('自動保存を再開できません。「JSONを保存」を使ってください。',true);return}
   endPause();notify('自動保存を再開しました。');
  };
  $('savePaused').replaceChildren(link,resume);$('savePaused').hidden=false;
  notify('復元に失敗したため自動保存を停止しました。元のJSONを退避してから再開してください。',true);
 }
 function offerOthers(list){
  const box=$('saveOthers');
  box.replaceChildren(...list.map(e=>{
   const row=make('div','line'),link=rescueLink('前に保存しきれなかった変更を退避',e.json),remove=make('button');remove.textContent='この控えを消す';
   remove.onclick=()=>{if(!confirm('この控えを消しますか？元に戻せません。'))return;store.drop(e.key);URL.revokeObjectURL(link.href);row.remove();box.hidden=!box.children.length};
   row.append(link,remove);return row;
  }));
  if(list.length)box.prepend('今の資料に続けられない控えが残っています。必要ならファイルに退避し、「JSONを開く」で中身を確かめてください。');
  box.hidden=!list.length;
 }
 async function restore(){
  const {record,error,next,others}=await store.start(),parse=json=>{try{return M.normalize(JSON.parse(json))}catch{return null}};
  const model=next&&parse(next.json);
  if(error){
   restoreFailed=true;showSave({state:'unavailable'});
   notify('自動保存を利用できません。閉じる前に「JSONを保存」を使ってください。',true);
  }
  const saved=record&&parse(record.json);
  // 保存した資料が読めないときは、続きの控えが読めても、元のデータを上書きしない。
  if(record&&!saved){if(next)others.push(next);pauseFor(record.json)}
  else if(model){doc=model;if(!error){store.continueFrom(next.key);store.changed()}}
  else if(saved){doc=saved;if(next)others.push(next);showSave({state:'saved'})}
  else if(next){store.consume(next.key);pauseFor(next.json)}
  else if(!error){showSave({state:'empty'});untouched=!others.length}
  offerOthers(others);
  const view=store.view();
  if(view&&typeof view==='object'){
   pi=M.clamp(Math.trunc(M.num(view.page,0)),0,doc.pages.length-1);
   for(const id of Array.isArray(view.tabs)?view.tabs:[]){const tab=document.getElementById(String(id));if(tab?.matches('#tabSettings,#panelSettings [role=tab]'))tab.click()}
  }
 }
 // 入力欄を離れる前の文字も確定してから、閉じる直前の変更を控える。
 function leave(){
  if(!document.documentElement.dataset.ready)return true;
  document.activeElement?.blur?.();
  store.saveView({page:pi,tabs:[settingsOpen()?'tabSettings':'tabPage',...[...document.querySelectorAll('#panelSettings [role=tab][aria-selected=true]')].map(t=>t.id)]});
  const form=PdfTypeDialogs.draft(),kept=store.draft(form&&{...form,page:pi,type:page().slideType,title:page().title,before:page().input??null});
  return store.exit()&&kept;
 }
 // 書きかけのフォームを、同じページで開き直す。
 function reopenDraft(){
  const d=store.takeDraft();if(!d)return;
  const same=p=>p&&p.slideType===d.type&&p.title===d.title&&JSON.stringify(p.input??null)===JSON.stringify(d.before)&&!p.candidate,i=same(doc.pages[d.page])?d.page:doc.pages.findIndex(same);
  try{
   if(i<0)throw Error();
   const added=M.normalize({version:1,pages:[{blocks:d.added}]}).pages[0].blocks.filter(b=>b.type==='image'&&b.ref);
   pi=i;sel=null;render();fillForm({input:d.input??undefined,added});notify('入力の途中だったフォームを開き直しました。「入力を保存」を押すまで、資料には入りません。');
  }catch{notify('書きかけだったフォームの入力は、元のページが変わったため戻せませんでした。',true)}
 }
 let edits=0;const thumbs=PdfPanels.thumbs($('outline'),(p,w,h)=>thumbImage(p,w,h));
 function remember(){
  writing=null;edits++;undo.push({doc:M.copy(doc),pi,sel,more});if(undo.length>20)undo.shift();redo=[];
 }
 function history(to,from){
  if(!from.length)return;
  edits++;to.push({doc:M.copy(doc),pi,sel,more,writing});({doc,pi,sel,more,writing=null}=from.pop());autosave();render()
 }
 // 手描きペンで書いている途中だけは、最後の1本を戻す。
 const current=()=>writing&&sel===writing.id?selected():null;
 function stepBack(){
  const b=current();if(!b||writing.lines.length<=writing.floor)return history(redo,undo);
  edits++;writing.undone.push(writing.lines.pop());redrawHand(b,writing.lines);autosave();render();
 }
 function stepForward(){
  const b=current();if(!b||!writing.undone.length)return history(undo,redo);
  edits++;writing.lines.push(writing.undone.pop());redrawHand(b,writing.lines);autosave();render();
 }
 function change(f){remember();f();D.apply(doc);autosave();render()}
 // 資料の写しを、いまの資料と同じ方法で描くか測る。設定の変更案の見本に使う。
 function inDoc(other,f){const keep=doc;doc=other;try{return f()}finally{doc=keep}}
 const planned=()=>doc.settingPlan?V.apply(doc,doc.settingPlan):null;
 const px=n=>n+'px';
 function geom(el,b){Object.assign(el.style,{left:px(b.x),top:px(b.y),width:px(b.w),height:px(b.h)})}
 // ペンの線と、図形ペンの図形。touch のときは、線の上だけを選べるように、見えない太い線を重ねる。
 const tidy=b=>b.type==='ink'&&Boolean(b.form)&&!b.asDrawn;
 function svgLine(b,touch=false){
  const svg=document.createElementNS(SVG,'svg');
  svg.setAttribute('viewBox',`0 0 ${b.w} ${b.h}`);svg.setAttribute('preserveAspectRatio','none');
  const add=(tag,attrs)=>{const el=document.createElementNS(SVG,tag);for(const [k,v] of Object.entries({...attrs,'stroke-linecap':'round','stroke-linejoin':'round',fill:'none'}))el.setAttribute(k,v);svg.append(el)};
  // 破線と点線の矢印も、矢じりは切れ目なく描く。選ぶための線（touch）にも、切れ目を作らない。
  const dash=L.dash(b)?{'stroke-dasharray':L.dash(b)}:{},parts=b.form==='arrow'&&L.dash(b)?S.path(b).split(/(?=M)/):null;
  const lines=b.hand&&!tidy(b)?handPaths(b).map(([d,dots])=>['path',{d},dots?{}:dash]):tidy(b)?(parts??[S.path(b)]).map((d,i)=>['path',{d},i?{}:dash]):M.strokesOf(b,false).map(s=>{const points=s.map(([x,y])=>`${x*b.w},${y*b.h}`);if(points.length===1)points.push(points[0]);return ['polyline',{points:points.join(' ')},dash]});
  for(const s of L.lineShadow(b))for(const [tag,attrs,dash] of lines)add(tag,{...attrs,...dash,stroke:'#000000','stroke-opacity':s.alpha,'stroke-width':s.width,transform:`translate(${s.x} ${s.y})`});
  for(const [tag,attrs,dash] of lines){add(tag,{...attrs,...dash,stroke:b.color,'stroke-width':b.stroke});if(touch)add(tag,{...attrs,class:'touch',stroke:'transparent','stroke-width':Math.max(16,b.stroke+6)})}
  return svg;
 }
 // 手描きペンの線。何本あっても、線と点の2つの path にまとめる。点は、破線でも消えないように分ける。
 const handCache=new WeakMap();
 function handPaths(b){
  const had=handCache.get(b.points),key=`${b.w},${b.h},${b.starts}`;if(had?.key===key)return had.paths;
  const all=M.strokesOf(b,false).map(s=>s.map(([x,y])=>[x*b.w,y*b.h])),join=(list,dots)=>list.length?[[list.map(s=>S.curve(s)).join(''),dots]]:[];
  const paths=[...join(all.filter(s=>s.length>1),false),...join(all.filter(s=>s.length<2),true)];
  handCache.set(b.points,{key,paths});return paths;
 }
 // p は要素のあるページ。表とグラフ、見出しの飾りは、元データと共通デザインからここで描く。
 // faces は、背景のうち、文字の色を変えて載せる面。
 function blockEl(b,interactive,p,images,faces=[]){
  const design=p&&D.of(doc,p),look=p&&!b.note?D.look(doc,p,b):{box:{},text:{},inner:{}},el=make('div','block'+(interactive?' preview-block':''));
  geom(el,b);
  if(b.note){el.classList.add('note');if(b.done)el.classList.add('done')}
  if(interactive){
   el.dataset.id=b.id;
   const all=picked();
   if(all.includes(b)){el.classList.add('selected');if(all.length===1&&!b.pin){const h=make('div','handle');h.title='拡大縮小（Shiftキーで縦横の比を保つ）';el.append(h)}}
  }
  if(b.type==='text'){
   el.style.background=b.fill;
   const t=make('div','textbody');if(b.look?.list)t.append(...L.lines(b.text,b.look.list).map(listLine));else t.textContent=b.text;t.style.fontSize=px(b.font);t.style.color=b.color;t.style.fontWeight=b.bold?'700':'400';el.append(t);
   const heading=p&&D.headingOf(doc,p,b,faces),face=p&&D.onFace(faces,b),ink=face&&D.inkOn(design,face,b);if(ink)t.style.color=ink;
   if(heading)dressHeading(t,heading,design,b);
   // 見出しの飾りは左右の余白を使うので、余白の設定は上下だけに効かせる。
   const {padding,...text}=look.text;Object.assign(t.style,text,padding===undefined?{}:heading?{paddingBlock:padding}:{padding});
  }else if(b.type==='shape'){
   el.style.background=b.fill;el.classList.add(b.shape)
  }else if(b.type==='image'){
   const img=make('img');img.src=b.src;img.alt='';img.draggable=false;Object.assign(img.style,look.inner);el.append(img)
  }else if(b.type==='ink'){if(!b.note)el.classList.add('drawn');if(b.hand)el.classList.add('hand');if(tidy(b))el.classList.add('tidy');if(b.look?.shadow)el.classList.add('shaded');const line=svgLine(b,interactive&&!b.note);Object.assign(line.style,look.inner);el.append(line)}
  else if(b.type==='part'){if(b.colors?.fill)el.style.background=b.colors.fill;const room=2*L.inset(b);el.append(P.element(room?{...b,w:Math.max(8,b.w-room),h:Math.max(8,b.h-room)}:b,design,images))}
  Object.assign(el.style,look.box);return el;
 }
  // 見出しの飾り。下線、帯、左線は文章の箱に付け、土台だけの飾りは、文章を包む箱の中の要素で描く。PPTXでも、要素を図形として読む。
 function dressHeading(t,kind,design,b){
  const c=D.colorsOf(design);
  if(['underline','band','left'].includes(kind)){t.classList.add('heading-'+kind);t.style.setProperty('--accent',c.accent);if(kind==='band')t.style.color=c.onAccent;return}
  const wrap=make('div','heading-wrap heading-'+kind),deco=(name,color)=>{const e=make('i','heading-deco '+name);if(color)e.style.background=color;wrap.append(e);return e};
  Object.assign(wrap.style,{fontSize:t.style.fontSize,lineHeight:t.style.lineHeight});t.replaceWith(wrap);
  const draw=(name,box,d,fill,stroke,width)=>{const svg=document.createElementNS(SVG,'svg'),shape=document.createElementNS(SVG,'path');svg.setAttribute('class','heading-deco '+name);svg.setAttribute('viewBox',box);svg.setAttribute('preserveAspectRatio','none');shape.setAttribute('d',d);shape.setAttribute('fill',fill);if(stroke)for(const [k,v] of Object.entries({stroke,'stroke-width':width,'stroke-linecap':'round','stroke-linejoin':'round'}))shape.setAttribute(k,v);svg.append(shape);wrap.append(svg);return svg};
  if(kind==='tag'){deco('body',c.accent);draw('tip','0 0 16 100','M0 0L16 50L0 100Z',c.accent);t.style.color=c.onAccent}
  if(kind==='square'){deco('big',c.accent);deco('small',c.highlight)}
  if(kind==='double'){deco('thick',c.accent);deco('thin',c.accent)}
  if(kind==='chalk'){deco('long',c.accent);deco('less',c.accent)}
  if(kind==='short')deco('bar',c.accent);
  if(kind==='tape')deco('body',D.tintOf(design));
  if(kind==='sticker'){const e=deco('body',c.highlight);e.style.borderColor=c.text;t.style.color=c.onHighlight}
  if(['marker','brush'].includes(kind)){const fill=D.tintOf(design);if(kind==='marker')deco('body',fill);else draw('body',`0 0 100 40`,'M1 9Q24 2 52 5Q78 8 99 6Q101 14 97 22Q94 29 98 35Q70 39 44 36Q20 34 3 37Q-1 30 2 22Q4 15 1 9Z',fill)}
  if(kind==='center'){deco('bar',c.accent);t.style.textAlign='center'}
  if(kind==='diamond'){deco('bar',c.accent);draw('gem','0 0 12 12','M6 0L12 6L6 12L0 6Z',c.accent);t.style.textAlign='center'}
  if(kind==='lines'){deco('thick',c.accent);deco('thin',c.highlight)}
  if(kind==='bracket')for(const n of ['top across','top down','end across','end down'])deco(n,c.accent);
  if(kind==='pill'||kind==='ribbon'){if(kind==='ribbon'){const tail=H.mix(c.accent,'#000000',.25);draw('tail left','0 0 20 40','M0 0H20V40H0L9 20Z',tail);draw('tail right','0 0 20 40','M0 0H20L11 20L20 40H0Z',tail)}deco('body',c.accent);t.style.color=c.onAccent}
  if(kind==='penline'){deco('long',c.accent);deco('less',c.highlight)}
  if(kind==='stamp'){deco('body').style.borderColor=c.accent;t.style.color=c.accentText}
  if(kind==='angle')draw('tip','0 0 20 20','M0 1H5L12 10L5 19H0L7 10ZM8 1H13L20 10L13 19H8L15 10Z',c.accent);
  // 季節と業種の飾り。小さい絵は grounds.js の icons を使う。
  const art=(name,fill)=>draw('art','0 0 100 100',D.icons[name],fill);
  if(kind==='blossom')art('blossom',c.accent);
  if(kind==='buoy'){art('buoy',c.accent);art('ring',c.highlight)}
  if(kind==='crystal')draw('art','0 0 100 100',D.icons.crystal,'none',c.accent,7);
  if(kind==='tree'){art('tree',c.accent);art('star',c.highlight)}
  if(kind==='leafline'){deco('line',c.accent);art('maple',c.highlight)}
  if(kind==='cords'){deco('thick',c.accent);deco('thin',c.highlight);draw('tie','0 0 100 44',D.icons.knot,'none',c.accent,5)}
  if(kind==='pulse'){deco('line',c.accent);draw('beat','0 0 70 24','M0 18H10Q15 10 20 18H25L28 21L34 2L40 23L44 18H49Q55 8 61 18H70','none',c.accent,2)}
  if(kind==='dimension'){deco('line',c.accent);deco('tick from',c.accent);deco('tick to',c.accent);draw('arrow from','0 0 10 8','M0 4L10 0V8Z',c.accent);draw('arrow to','0 0 10 8','M10 4L0 0V8Z',c.accent)}
  if(kind==='pencil'){deco('rubber',c.highlight);deco('metal','#b4bac1');deco('body',c.accent);draw('tip','0 0 16 6','M0 0L16 3L0 6Z','#ecd0a4');draw('lead','0 0 16 6','M10 1.9L16 3L10 4.1Z',H.mix(c.accent,'#000000',.45))}
  if(kind==='cutlery'){deco('bar from',c.accent);deco('bar to',c.accent);draw('tools','0 0 44 10','M2 1H8Q12 1 12 5Q12 9 8 9H2M2 5H20M24 5H42Q38 .8 31 1.5V5','none',c.accent,1.5);t.style.textAlign='center'}
  if(kind==='house'){deco('plate',c.accent);draw('home','0 0 100 100','M50 16L88 50H77V84H58V62H42V84H23V50H12Z',c.onAccent)}
  if(kind==='tab'){deco('body',c.surface);deco('top',c.accent);deco('cursor',c.highlight)}
  // 点線と波線は、文字の長さに合わせて、点や波の数を決める。
  if(kind==='dotline'||kind==='wobble'){
   const step=kind==='dotline'?11:24,n=Math.max(3,Math.floor(Math.min(b.w-10,Math.max(...b.text.split('\n').map(l=>H.textWidth(l,b.font))))/step)),w=n*step;let d='';
   for(let i=0;i<n;i++)d+=kind==='dotline'?`M${i*step} 3a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0Z`:`${i?'':'M0 4'}Q${i*step+step/2} ${i%2?8:0} ${(i+1)*step} 4`;
   const line=draw('line',`0 0 ${w} 8`,d,kind==='dotline'?c.accent:'none');line.style.width=px(w);if(kind==='wobble'){const p=line.firstChild;p.setAttribute('stroke',c.accent);p.setAttribute('stroke-width','2.6');p.setAttribute('stroke-linecap','round')}
  }
  wrap.append(t);
 }
 // 土台の背景。ページの中身をよけて描くので、中身が変わるたびに作り直す。
 function groundEl(g){
  const svg=document.createElementNS(SVG,'svg');svg.setAttribute('class','ground');svg.setAttribute('aria-hidden','true');svg.setAttribute('viewBox',`0 0 ${doc.width} ${doc.height}`);svg.setAttribute('width',doc.width);svg.setAttribute('height',doc.height);
  if(g.fade){svg.style.background=`linear-gradient(to bottom right, ${g.fade.join(', ')})`;svg.dataset.fade=g.fade.join()}
  for(const {d,fill='none',stroke,width,round,dash} of g.paths){const e=document.createElementNS(SVG,'path');for(const [k,v] of Object.entries({d,fill,...(stroke?{stroke,'stroke-width':width}:{}),...(round?{'stroke-linecap':'round','stroke-linejoin':'round'}:{}),...(dash?{'stroke-dasharray':dash.join(' ')}:{})}))e.setAttribute(k,v);svg.append(e)}
  return svg;
 }
 // 箇条書きの1行。印も文字として出すので、PDFでも選べる。
 function listLine({mark,text}){
  const line=make('div','list-line');if(!mark){line.textContent='\u200b';return line}
  const sign=make('span','list-mark');sign.textContent=mark;line.append(sign,text);return line;
 }
 // プレビュー、印刷、AIへ渡す画像で、同じ書体と行間を使う。
 function applyType(el,p){const design=D.of(doc,p);el.style.fontFamily=D.family(design);el.style.setProperty('--line',D.lineHeight(design))}
 function paperEl(p,blocks,background=p.background,cls='paper',images=P.imagesOf(blocks),faces=[]){
  const paper=make('section',cls);Object.assign(paper.style,{width:px(doc.width),height:px(doc.height),background});
  applyType(paper,p);paper.append(...P.visible(blocks).map(b=>blockEl(b,false,p,images,faces)));return paper;
 }
 // アプリが描くロゴ、ヘッダー、フッター。下にある面や背景の色に合わせて、読める文字色を選ぶ。
 function frameEls(p,blocks,background,faces=[]){
  const design=D.of(doc,p),colors=D.colorsOf(design),pattern=D.groundsOf(design);
  return (D.frame(doc,p)?.items??[]).map(i=>{
   const el=make('div','frame-item');geom(el,i);
   if(i.kind==='rule'){el.style.background=colors.line;return el}
   if(i.kind==='logo'){const img=make('img');img.src=doc.assets?.[i.id]??'';img.alt='';img.draggable=false;el.append(img);return el}
   const cx=i.x+i.w/2,cy=i.y+i.h/2,under=blocks.filter(b=>D.faceOf(b)&&b.x<=cx&&b.x+b.w>=cx&&b.y<=cy&&b.y+b.h>=cy).at(-1),face=D.onFace(faces,i);
   Object.assign(el.style,{fontSize:px(i.size),lineHeight:px(i.h),textAlign:i.align,color:H.pick([colors.muted,colors.text,'#ffffff','#1b2634'],under?[D.faceOf(under)]:face?[face.color]:[background,...pattern])});
   if(i.badge)Object.assign(el.style,{background:colors.accent,color:colors.onAccent,borderRadius:i.badge==='circle'?px(i.h/2):'0',fontWeight:'700'});
   el.textContent=i.text;return el;
  });
 }
 // side は、見ている内容。ページそのものか、修正案。
 function sheetEl(p,blocks,side=p){
  const {background}=side,seen=P.visible(blocks.filter(b=>!b.note)),g=D.ground(doc,p,seen,side),paper=paperEl(p,blocks,background,'paper',P.imagesOf(blocks),g?.faces);
  if(g)paper.prepend(groundEl(g));paper.append(...frameEls(p,blocks,background,g?.faces));return paper;
 }
 // 紙面の倍率。「全体」は、n枚を横に並べても、どれも全体が見える大きさ。「幅に合わせる」は、縦だけを動かして見る大きさ。
 function fitScale(n=1,caption=0){
  const work=$('work'),mode=$('zoom').value,gaps=40+(n-1)*24;if(!['fit','width'].includes(mode))return Number(mode);
  const wide=((mode==='width'?work.offsetWidth-18:work.clientWidth)-gaps)/n/doc.width,tall=mode==='width'?1:(work.clientHeight-40-caption)/doc.height;
  return Math.min(1,Math.max(.1,Math.min(wide,tall)));
 }
 // 前に描いたときの倍率。入れ物の大きさが変わっても、倍率が同じなら描き直さない。
 const fits=()=>fitScale()+','+fitScale(2,26);let fitted='';
 function stageLayout(){
  scale=fitScale();
  Object.assign($('stageBox').style,{width:px(doc.width*scale),height:px(doc.height*scale)});
  Object.assign(stage.style,{width:px(doc.width),height:px(doc.height),transform:`scale(${scale})`,background:page().background});
  applyType(stage,page());
 }
 // 修正前と修正後を並べる。採用するまで、資料本体は修正前のまま。
 function renderCompare(){
  const p=page(),c=p.candidate,waiting=doc.pages.filter(q=>q.candidate).length,plan=doc.settingPlan,comparing=Boolean(c||plan);
  document.querySelector('main').classList.toggle('comparing',comparing);
  for(const id of ['compare','compareTitle','review'])$(id).hidden=!comparing;
  for(const id of ['stageBox','editTools','ask','blockBox','toolHint'])$(id).hidden=comparing;
  // 設定の変更案がある間は、ページの操作も使えないので出さない。
  for(const id of ['pageTools','allTools'])$(id).hidden=Boolean(plan);
  $('dropPlan').hidden=!plan||!waiting;$('plan').hidden=!plan;
  $('adoptAll').hidden=waiting<2;$('adoptAll').textContent=`すべて採用（${waiting}ページ）`;
  $('reviewHint').textContent='採用するまで、元の内容は変わりません。採用した後でも'+(plan?'、「元に戻す」1回で戻せます。':'「生成前に戻す」で戻せます。');
  renderFindings(c);renderAsked(c||plan?.pages.includes(pi+1)?p:null);
  if(plan){renderPlan(plan);return}
  if(!c){$('panes').replaceChildren();return}
  $('compareTitle').textContent=`${pi+1}ページ目の修正前と修正後`;
  $('panes').replaceChildren(pane('修正前（今のページ）',p,p),pane('修正後（AIの案）',p,c));
 }
 // 見比べる紙面の片方。p がなければ、そのページがないことを書く。
 function pane(name,p,side,empty=''){
  const s=fitScale(2,26);
  const figure=make('figure'),caption=make('figcaption'),frame=make('div','frame');caption.textContent=name;Object.assign(frame.style,{width:px(doc.width*s),height:px(doc.height*s)});
  if(p){const paper=sheetEl(p,G.finished(side),side);paper.style.transform=`scale(${s})`;frame.append(paper)}else{const box=make('div','no-page');box.textContent=empty;frame.append(box)}
  figure.append(caption,frame);return figure;
 }
 // 設定の変更案があるとき。どのページを選んでも、変更の前と後を見比べられる。新しいページは「見本を見る」から開く。
 let sample={of:-1,at:0};
 function renderPlan(plan){
  const result=planned(),{doc:next,origins,removed}=result,home=origins.indexOf(pi),at=sample.of===pi&&sample.plan===plan&&next.pages[sample.at]?sample.at:home,after=next.pages[at],old=origins[at]??null,before=at<0?page():old===null?null:doc.pages[old];
  const known=new Set(overflowIds().flat().map(b=>b.id)),over=inDoc(next,()=>overflowIds().flatMap((list,i)=>list.some(b=>!known.has(b.id))?[i+1]:[]));
  const warn=over.length?[`${over.join('、')}ページ目に、変更で枠に収まらなくなる文字があります。採用した後、「AIによる生成」で整えるか、枠を広げてください。`]:[];
  PdfSettingsPanel.render($('plan'),{result,unable:plan.unable,shown:at,notes:warn,open:i=>{const from=origins[i];if(from!==null&&from!==undefined)pi=from;sample={of:pi,at:i,plan};render();$('plan').querySelector('[aria-pressed=true]')?.focus()}});
  $('compareTitle').textContent=at<0?`${pi+1}ページ目は消します`:old===null?`新しい${at+1}ページ目`:`${old+1}ページ目の変更前と変更後${at===old?'':`（変更後は${at+1}ページ目）`}`;
  $('panes').replaceChildren(pane('変更前',before,before,'新しいページです'),inDoc(next,()=>pane('変更後',after,after?.candidate??after,'このページは消えます')));
 }
 // 案を見比べるときに、何を頼んだかを横に出す。右パネルの欄の文は、番号の代わりに欄の名前を付ける。
 function renderAsked(p){
  const notes=p?G.pending(p):[],numbers=noteNumbers(p),seen=new Set(),asks=p?TRACKS.map(t=>[t,V.ask(p,t)]).filter(([,a])=>a):[];$('asked').hidden=!notes.length&&!asks.length;
  const words=asks.map(([t,a])=>{const li=make('li','asked-words'),name=make('strong');name.textContent=`${V.tracks[t].ask}${a.all?'（全ページ）':''}：`;li.append(name,a.text.trim().slice(0,300));return li});
  $('asked').querySelector('ol').replaceChildren(...words,...notes.filter(b=>!seen.has(numbers.get(b.id))&&seen.add(numbers.get(b.id))).map(b=>{const li=make('li');li.value=numbers.get(b.id);li.textContent=nameOf(b);return li}));
 }
 // まだ送っていない指示の番号。紙面と一覧で同じ番号を出す。続けて書いたペンの線は、最初の線と同じ番号にする。
 function noteNumbers(p){
  const numbers=new Map(),lines=[];let n=0;if(!p)return numbers;
  for(const b of G.pending(p)){
   const near=b.type==='ink'&&!b.description?lines.find(q=>nearBox(q,b)):null;if(b.type==='ink')lines.push(b);
   numbers.set(b.id,near?numbers.get(near.id):++n);
  }
  return numbers;
 }
 // 足りない情報と食い違いを、修正案の上に出す。
 function renderFindings(c){
  const box=$('findings'),join=(...parts)=>parts.filter(Boolean).join(' — ');
  const groups=c?[['図や表の変わった中身',c.changed],['足りない情報',c.missing?.map(m=>join(m.what,m.reason,m.handling))],['食い違いがあります',c.conflicts?.map(m=>join(m.field,m.detail))],
   ['入力で確かめられない数値',c.unverified?.length?[`${c.unverified.join('、')}（文章の中の数値です。正しいか確かめてください）`]:null],
   ['使われなかった入力',c.unused?.length?[c.unused.join('、')]:null],
   ['選んだ色が、テーマの色に戻ったブロック',c.recolored?.length?[`${c.recolored.join('、')}（中身が変わったか、色の指示があるためです。採用した後、右側の「色」で選び直せます）`]:null],
   ['設定が外れたブロック',c.restyled?.length?[...c.restyled,'AIが中身を作り直したか、消したためです。採用した後、右側で付け直せます']:null]].filter(([,items])=>items?.length):[];
  box.hidden=!groups.length;
  box.replaceChildren(...groups.flatMap(([title,items])=>{
   const head=make('strong'),list=make('ul');head.textContent=title;
   list.append(...items.map(text=>{const li=make('li');li.textContent=text;return li}));return [head,list];
  }));
  if(groups.some(([title])=>!/^(選んだ色|設定が外れた)/.test(title))){const tip=make('p','hint');tip.textContent='直すときは「元のままにする」を選び、'+(page().slideType?'「内容を入力」か':'')+'ページ上の指示を直して、もう一度生成します。';box.append(tip)}
 }
 let stageFaces;
 function renderStage(){
  renderCompare();stageLayout();fitted=fits();
  const images=P.imagesOf(page().blocks),shown=[...P.visible(G.finished(page())),...($('showNotes').checked?page().blocks.filter(b=>b.note&&(!b.done||b.id===sel)):[])];
  const g=D.ground(doc,page(),P.visible(G.finished(page())));stageFaces=g?.faces;
  stage.replaceChildren(...(g?[groundEl(g)]:[]),...shown.map(b=>blockEl(b,true,page(),images,stageFaces)),...frameEls(page(),G.finished(page()),page().background,stageFaces));
  // 範囲指定の対象になる要素を示す。
  const targets=$('showNotes').checked&&!page().locked?G.range(doc,page()).targets:[];
  for(const el of stage.children)if(targets.some(b=>b.id===el.dataset.id))el.classList.add('in-range');
  tagNotes(shown.filter(b=>b.note));turnHandle();
  stage.dataset.tool=tool;
 }
 // 角度を変えるつまみ。箱の外に出すので、箱とは別に置く。紙面の上に出るときは、下側に付ける。
 function turnHandle(){
  stage.querySelector('.turn')?.remove();const all=picked(),b=all[0];if(all.length!==1||b.note||b.pin||!P.visible(page().blocks).includes(b))return;
  const [a,c,d,e]=A.corners(b),mid=(p,q)=>[(p[0]+q[0])/2,(p[1]+q[1])/2],top=mid(a,c),bottom=mid(d,e),h=Math.hypot(top[0]-bottom[0],top[1]-bottom[1])||1,out=20/scale;
  const at=(p,q)=>[p[0]+(p[0]-q[0])/h*out,p[1]+(p[1]-q[1])/h*out],inside=([x,y])=>x>6/scale&&y>6/scale&&x<doc.width-6/scale&&y<doc.height-6/scale,up=at(top,bottom),down=at(bottom,top),under=!inside(up)&&inside(down),[x,y]=under?down:up;
  const el=make('div','turn');el.title='回す（Shiftキーで15°ずつ）';el.dataset.under=String(under);Object.assign(el.style,{left:px(x),top:px(y),width:px(14/scale),height:px(14/scale),margin:`${px(-7/scale)} 0 0 ${px(-7/scale)}`});stage.append(el);
 }
 // 指示の箱に見出しを付ける。編集画面だけに出し、AIへ渡す画像とPDFには入れない。続けて書いたペンの線は、最初の線にだけ付ける。
 function tagNotes(notes){
  stage.style.setProperty('--tag',px(11/scale));
  const lines=[],numbers=noteNumbers(page());
  for(const b of notes){
   const follows=b.type==='ink'&&!b.description&&lines.some(q=>nearBox(q,b));if(b.type==='ink')lines.push(b);
   if(follows&&b.id!==sel)continue;
   const tag=make('span','note-tag');tag.textContent=b.done?'反映済みの指示':'AIへの指示';if(numbers.has(b.id))tag.dataset.n=numbers.get(b.id);tag.classList.toggle('inside',b.y*scale<20);
   [...stage.children].find(el=>el.dataset.id===b.id).append(tag);
  }
 }
 function input(label,value,type,f,target,opts={}){
  const wrapper=make('label');wrapper.textContent=label;
  const el=make(type==='textarea'?'textarea':type==='select'?'select':'input');
  if(el.tagName==='INPUT')el.type=type;
  if(type==='select')for(const [val,name] of opts.options){const o=make('option');o.value=val;o.textContent=name;el.append(o)}
  for(const k of ['min','max','step','maxLength'])if(opts[k]!=null)el[k]=opts[k];
  // 指示のブロックの欄には、設定ではなく、指示の欄の印を付ける。
  if(opts.note||opts.setting&&selected()?.note)el.dataset.note='';else if(opts.setting)el.dataset.setting=opts.setting;
  if(type==='checkbox')el.checked=value;else el.value=value;
  el.addEventListener('change',()=>f(type==='checkbox'?el.checked:el.value));wrapper.append(el);target.append(wrapper);
 }
 // 一覧に出す名前。
 const nameOf=q=>(q.done?'［反映済み］':'')+(q.type==='text'?(q.text.trim().slice(0,24)||'テキスト'):q.type==='part'?P.labels[q.part]+(q.data.title?'：'+q.data.title.slice(0,20):''):q.note&&q.description?q.description.trim().split('\n')[0].slice(0,24):q.type==='ink'&&!q.note?(tidy(q)?`図形（${S.forms[q.form]}）`:q.hand?`手描き（${(q.starts?.length??0)+1}本）`:'描いた線'):({shape:'図形',ink:'ペン線',image:'画像'})[q.type]);
 let placeOpen=false,shownPick='';
 function renderInspector(){
  fillInspector();
  // 紙面で選び直したら、設定の欄を上に出す。一覧で選んでいる間は動かさない。
  const key=picked().map(b=>b.id).join(),panel=$('blockBox');if(key===shownPick)return;
  shownPick=key;panel.scrollTop=!key||document.activeElement===$('layers')?0:$('arrange').offsetTop-panel.offsetTop-8;
 }
 function fillInspector(){
  const b=selected(),box=$('inspector');box.replaceChildren();
  const rows={layers:[],noteLayers:[]},numbers=noteNumbers(page()),all=picked(),ids=all.map(b=>b.id);
  for(const q of [...page().blocks].reverse()){
   const o=make('option'),n=numbers.get(q.id);o.value=q.id;o.textContent=nameOf(q);if(n)o.label=`${n}  ${o.textContent}`;rows[q.note?'noteLayers':'layers'].push(o);
  }
  // 並びが同じなら作り直さない。Shiftキーや矢印キーで続けて選べるようにするため。
  for(const k of Object.keys(rows)){
   const now=[...$(k).options];if(now.length!==rows[k].length||now.some((o,i)=>o.value!==rows[k][i].value))$(k).replaceChildren(...rows[k]);else now.forEach((o,i)=>{const next=rows[k][i];if(o.textContent!==next.textContent)o.textContent=next.textContent;if(next.hasAttribute('label'))o.label=next.label;else o.removeAttribute('label')});
   for(const o of $(k).options)if(o.selected!==ids.includes(o.value))o.selected=ids.includes(o.value);
  }
  $('noteLayers').hidden=!$('noteLayers').options.length;$('noNotes').hidden=!$('noteLayers').hidden;
  renderArrange(all);
  if(!b){const hint=make('p');hint.textContent='紙面か一覧で選ぶと、ここで直せます。Shiftキーを押しながら選ぶか、空いた所から囲むと、複数を選べます。';box.append(hint);return}
  const head=make('strong');head.textContent=all.length>1?`${all.length}個を選択中`:b.note?'選んだ指示':'選んだブロック';box.append(head);
  if(all.length>1){
   if(all.some(q=>q.note)){const hint=make('p');hint.textContent='まとめて動かすか、削除できます。';box.append(hint);if(all.every(q=>q.type==='ink'&&q.note&&!q.done)){const line=make('div','line');press('1つの絵にまとめる',()=>joinNotes(b,all.filter(q=>q!==b)),line);box.append(line)}}else{if(all.every(V.isHand)){const line=make('div','line');press('1つのまとまりにする',()=>joinHand([b,...all.filter(q=>q!==b)]),line).dataset.setting='join';box.append(line)}lookPanel(box,all)}
   return;
  }
  if(b.note&&['ink','shape'].includes(b.type))describer(b,box);
  if(b.type==='ink'&&!b.note)shaper(b,box);
  const set=(k,v)=>change(()=>{b[k]=v;if(k==='font'){delete b.level;delete b.scale}});
  if(b.type==='text'){
   input('テキスト',b.text,'textarea',v=>set('text',v),box,{maxLength:M.limits.text,setting:'text'});const row=make('div','size-line');box.append(row);
   // 完成物の文字は5段階から選ぶ。指示の文字はPDFに出ないので、数値のままにする。
   if(b.note)input('文字サイズ',b.font,'number',v=>set('font',M.clamp(M.num(v,b.font),8,180)),row,{min:8,max:180,note:true});
   else input('文字サイズ',b.level??'','select',v=>{if(v)restyle(()=>{b.level=v;delete b.scale})},row,{setting:'level',options:[...(b.level?[]:[['',`${b.scale?'レイアウト':'元'}の大きさ（${b.font}px）`]]),...Object.entries(D.of(doc,page()).sizes).map(([k,n])=>[k,`${k} ${D.levels[k].label}（${n}px）`])]});
   if(b.note)input('文字色',b.color,'color',v=>set('color',v),row,{note:true});input('太字',b.bold,'checkbox',v=>set('bold',v),row,{setting:'bold'});
  }
  if(b.type==='shape')input('形',b.shape,'select',v=>change(()=>{b.shape=v;if(!b.note)b.drew=false}),box,{setting:'shape',options:Object.entries(V.blocks.get('shape').options)});
  if(!b.note){
   if(A.outside(b,doc.width,doc.height))say('紙面からはみ出しています。はみ出した部分は、PDFに出ません。',box);
   if(P.inCard(page().blocks)(b))say('この画像は、カードの中に表示しています。',box);
   // よく使う設定、色、中身を先に出し、位置と大きさ、細かい設定は折りたたむ。
   lookPanel(box,[b],()=>{
    colorEditor(b,box);if(b.type==='part')partEditor(b,box);
    const more=make('details','look-more'),head=make('summary'),now=make('span','now');head.append('位置と大きさ',now);now.textContent=`横${Math.round(b.x)} 縦${Math.round(b.y)}`;
    more.id='place';more.open=placeOpen;more.append(head);more.addEventListener('toggle',()=>{placeOpen=more.open});placeEditor(b,more);box.append(more);
   });
   return;
  }
  if(['shape','text'].includes(b.type)){
   const row=make('div','size-line');box.append(row);input('塗り',M.hex(b.fill,'#ffffff'),'color',v=>set('fill',v),row,{note:true});
   if(b.type==='text')input('背景を透明にする',b.fill==='transparent','checkbox',v=>set('fill',v?'transparent':'#ffffff'),row,{note:true});
  }
  if(b.type==='ink'){
   const f=L.fields.stroke,row=make('div','size-line');box.append(row);input('ペンの色',b.color,'color',v=>{set('color',v);keepPen(b)},row,{note:true});input(f.label,b.stroke,'number',v=>{set('stroke',L.value('stroke',M.num(v,b.stroke)));keepPen(b)},row,{min:f.min,max:f.max,note:true});
  }
  placeEditor(b,box);
  if(b.type==='text'&&!b.done&&b.text.trim())press('「デザインへの指示」に移す',()=>{
   const was=V.ask(page(),'design')?.text.trim(),text=[was,b.text.trim()].filter(Boolean).join('\n');if(text.length>M.limits.ask){notify(`「デザインへの指示」は${M.limits.ask}文字までなので、移せません。元のままです。`,true);return}
   change(()=>{setAsk(page(),'design',{text});page().blocks=page().blocks.filter(q=>q!==b);sel=null});notify('「デザインへの指示」に移しました。');seeAsk('design');$('askDesign').focus();
  },box);
  input('反映済み（次の生成に使わない）',b.done===true,'checkbox',v=>change(()=>{if(v)b.done=true;else delete b.done}),box,{note:true});
 }
 // 位置と大きさ、角度の欄。
 function placeEditor(b,box){
  const g=make('div','geom');box.append(g);
  for(const [title,k,min,max] of [['横位置','x',-4800,4800],['縦位置','y',-4800,4800],['幅','w',8,4800],['高さ','h',8,4800]]){
   input(title,Math.round(b[k]),'number',v=>{const n=M.clamp(M.num(v,b[k]),min,max),other=k==='w'?'h':k==='h'?'w':null;change(()=>{if(b.ratio&&other)b[other]=M.clamp(Math.round(b[other]*n/b[k]),8,4800);b[k]=n})},g,{min,max,step:1,setting:k});
   if(b.pin)g.lastChild.lastChild.disabled=true;
  }
  if(!b.note){
   input('角度（°）',b.angle??0,'number',v=>change(()=>L.set(b,'angle',M.num(v,0)||undefined,D.fonts)),g,{min:-180,max:180,step:1,setting:'angle'});if(b.pin)g.lastChild.lastChild.disabled=true;
  }
 }
 const say=(text,box)=>{const p=make('p','hint');p.textContent=text;box.append(p)};
 const press=(text,f,box,on)=>{const el=make('button');el.type='button';if(selected()?.note)el.dataset.note='';el.textContent=text;el.onclick=f;if(on!==undefined)el.setAttribute('aria-pressed',String(on));box.append(el);return el};
 // ペンの絵と図形の指示に付ける説明。線のまとまりも、ここで分けたり、まとめたりする。
 function describer(b,box){
  input('説明',b.description??'','textarea',v=>change(()=>{if(v.trim())b.description=v;else delete b.description}),box,{maxLength:M.limits.description,note:true});
  const area=box.querySelector('textarea');area.rows=3;area.placeholder='例: ここに右向きの矢印 / ロゴを置く場所';
  say('絵の場所と形と一緒に、AIに送ります。紙面には載りません。',box);
  if(b.type!=='ink')return;
  const line=make('div','line'),others=nearNotes(b);
  if(tool==='pen'&&!b.done&&!b.description){say('続けて近くに書いた線は、この絵に加わります。説明を書くと、次の線からは新しい絵になります。',box);press('次の線から新しい絵',()=>{sel=null;render()},line)}
  if(b.starts)press('線ごとに分ける',()=>splitInk(b),line);
  if(others.length)press('近くの絵とまとめる',()=>joinNotes(b,others),line);
  if(line.children.length)box.append(line);
 }
 // 図形ペンの図形の見せ方。見分けた形が違うときも、ここで直せる。
 function shaper(b,box){
  const line=make('div','line');line.setAttribute('role','group');line.setAttribute('aria-label','見せ方');
  const show=f=>{recent=[];change(f)};
  const drawn=press('描いたまま',()=>show(()=>{b.asDrawn=true}),line,!tidy(b)),neat=press('整えた形',()=>b.form?show(()=>{delete b.asDrawn}):tidyHand(b),line,tidy(b));
  drawn.disabled=!b.form;neat.disabled=!b.form&&!b.hand;for(const el of [drawn,neat])el.dataset.setting='asDrawn';box.append(line);
  if(b.hand&&!b.form)say('描いたままPDFに残ります。四角や矢印などは、「整えた形」か下の「形」で、図形に直せます。',box);
  else if(!b.form)say('図形として見分けられなかったので、描いた線のまま置きました。下の「形」で選ぶと整えます。',box);
  input('形',b.form??'','select',v=>{if(v)show(()=>V.reshape(b,v))},box,{setting:'form',options:[...(b.form?[]:[['','選んでください']]),...Object.entries(S.forms)]});
  const more=make('div','line'),others=V.isHand(b)?page().blocks.filter(q=>q!==b&&V.isHand(q)&&nearBox(q,b,HAND_NEAR)):[];
  if(tool==='hand'&&V.isHand(b)){say('続けて近くに書いた線は、このまとまりに加わります。',box);press('次の線から新しいまとまり',()=>{sel=null;writing=null;render()},more).dataset.pen=''}
  if(b.starts)press('線ごとに分ける',()=>splitInk(b),more).dataset.setting='split';
  if(others.length)press('近くの手描きとまとめる',()=>joinHand([b,...others]),more).dataset.setting='join';
  if(more.children.length)box.append(more);
 }
 // 手描きペンの線を、図形ペンと同じ見分け方で整える。描いた線と枠は変えない。
 function tidyHand(b){
  const found=V.formOf(b);if(!found){notify('図形として見分けられませんでした。描いたままです。下の「形」で選ぶと整えます。',true);return}
  change(()=>V.tidyUp(b,found));
 }
 // 説明のない、まだ送っていない絵のうち、離れていても NEAR まで近いもの。
 const NEAR=24,nearBox=(a,b,near=NEAR)=>a.x<b.x+b.w+near&&b.x<a.x+a.w+near&&a.y<b.y+b.h+near&&b.y<a.y+a.h+near;
 const nearNotes=b=>b.done?[]:page().blocks.filter(q=>q!==b&&q.type==='ink'&&q.note&&!q.done&&nearBox(q,b));
 // 絵の線を入れ替える。番号、説明、重なり順は変えない。
 function redraw(b,strokes){const {id,...rest}=M.fromStrokes(strokes,b.color,b.stroke);delete b.starts;Object.assign(b,rest)}
 function splitInk(b){
  const [first,...more]=M.strokesOf(b);if(page().blocks.length+more.length>M.limits.blocks){notify('1ページにつき'+M.limits.blocks+'ブロックまでなので、分けられません。',true);return}
  recent=[];change(()=>{
   if(!b.note){V.split(page(),b);return}
   const made=more.map(s=>note(M.fromStrokes([s],b.color,b.stroke)));redraw(b,[first]);
   page().blocks.splice(page().blocks.indexOf(b)+1,0,...made);
  });
 }
 function joinNotes(b,others){
  const all=page().blocks.filter(q=>q===b||others.includes(q)),text=all.map(q=>q.description?.trim()).filter(Boolean).join('\n');
  if(all.reduce((n,q)=>n+q.points.length,0)>M.limits.points||text.length>M.limits.description){notify('線か説明が長すぎるため、1つにまとめられません。元のままです。',true);return}
  change(()=>{const lines=all.flatMap(q=>M.strokesOf(q));redraw(b,lines);if(text)b.description=text;page().blocks=page().blocks.filter(q=>!others.includes(q));pick([b.id])});
 }
 // 手描きを1つのまとまりにする。色、太さ、見た目は、最初のものに合わせる。
 function joinHand(list){const no=V.cannotJoin(list);if(no){notify(no+'元のままです。',true);return}change(()=>{V.join(page(),list);pick([list[0].id])})}
 // 指示ペンの線。選んでいる絵のそばに、同じ色で続けて書けば、その絵に加える。説明を書いた絵には加えない。
 function addNote(points){
  const b=picked().length===1?selected():null,line=M.fromStrokes([points],pens.pen.color,pens.pen.stroke);$('showNotes').checked=true;
  if(b?.type==='ink'&&b.note&&!b.done&&!b.description&&b.color===line.color&&b.stroke===line.stroke&&nearBox(b,line)&&b.points.length+points.length<=M.limits.points)change(()=>redraw(b,[...M.strokesOf(b),points]));
  else put(note(line));
 }
 // 字の間や行の間も1つのまとまりになるよう、指示ペンより広く見る。
 const HAND_NEAR=48;
 function redrawHand(b,lines){const {id,...rest}=M.fromHand(lines,b.color,b.stroke);delete b.starts;Object.assign(b,rest)}
 // 書き足せる手描き。1つだけ選んでいて、ペンと同じ色と太さで、傾きも固定もないもの。
 const writable=()=>{const all=picked(),b=all[0];return all.length===1&&V.isHand(b)&&!b.angle&&!b.flip&&!b.pin&&inkedBy(b,'hand')?b:null};
 // 書いている途中の線。長くても重くならないよう、CHUNK 点ごとにならして確定し、後ろだけを描き直す。
 function handLine(){
  const CHUNK=300,el=make('div','block hand'),svg=document.createElementNS(SVG,'svg'),pen={fill:'none',stroke:penColor('hand'),'stroke-width':pens.hand.stroke,'stroke-linecap':'round','stroke-linejoin':'round'};let done=[],tail=[],path=null;
  geom(el,{x:0,y:0,w:doc.width,h:doc.height});svg.setAttribute('viewBox',`0 0 ${doc.width} ${doc.height}`);el.append(svg);
  const draw=points=>{if(!path){path=document.createElementNS(SVG,'path');for(const [k,v] of Object.entries(pen))path.setAttribute(k,v);svg.append(path)}path.setAttribute('d',S.curve(points))};
  const join=points=>done.length?[...done,...points.slice(1)]:points;
  return {el,points:()=>join(S.steady(tail)),add(p){
   const last=tail.at(-1);if(last&&Math.hypot(p[0]-last[0],p[1]-last[1])<.5)return;
   tail.push(p);if(tail.length<CHUNK){draw(tail);return}
   const s=S.steady(tail);draw(s);done=join(s);tail=[p];path=null;
  }};
 }
 // 手描きペンの線。選んでいるまとまりの近くなら書き足す。1つに入る点の数を超えたら、続きを同じグループの新しいブロックにして、線を捨てない。
 function addHand(points){
  const {blocks,points:most}=M.limits,b=writable(),full=page().blocks.length>=blocks,close=b&&(full||nearBox(b,S.boundsOf(points),HAND_NEAR));
  if(close&&b.points.length+points.length<=most){
   if(current()===b){edits++;writing.lines.push(points);writing.undone=[];redo=[]}
   else{const lines=[...M.strokesOf(b),points];remember();writing={id:b.id,lines,floor:lines.length,undone:[]}}
   redrawHand(b,writing.lines);autosave();render();return;
  }
  const parts=[];for(let i=0;!i||i<points.length-1;i+=most-1)parts.push(points.slice(i,i+most));
  if(page().blocks.length+parts.length>blocks){notify(`1ページにつき${blocks}ブロックまでなので、今の線は置けませんでした。前に書いた線は残っています。要らないブロックを消すか、ページを分けてください。`,true);return}
  change(()=>{
   const made=parts.map(s=>paint(M.fromHand([s],penColor('hand'),pens.hand.stroke),'hand')),group=close?b.group??=M.id():made.length>1?M.id():null;
   if(group)for(const q of made)q.group=group;
   page().blocks.push(...made);sel=made.at(-1).id;
  });
  writing={id:sel,lines:[parts.at(-1)],floor:1,undone:[]};
 }
 // 図形ペンの線。続けて描いた線と合わせて1つの図形に見えれば、まとめて置き直す。
 function addShape(points){
  const color=penColor('shape'),stroke=pens.shape.stroke,box=S.boundsOf(points);if(Math.hypot(box.w,box.h)<3)return;
  let b=M.fromDrawing([points],color,stroke),used=[];
  if(!b.form||b.form==='line'){
   const before=recent.map(id=>page().blocks.find(q=>q.id===id)),from=before.findLastIndex(q=>!q||q.look||q.angle||q.flip||q.group||q.pin||!inkedBy(q,'shape')||(tidy(q)&&q.form!=='line'))+1;
   for(let i=Math.max(from,before.length-3);i<before.length;i++){
    const strokes=[...before.slice(i).flatMap(q=>M.strokesOf(q)),points];if(strokes.length>4||strokes.flat().length>M.limits.points)continue;
    const whole=M.fromDrawing(strokes,color,stroke);if(whole.form&&whole.form!=='line'){b=whole;used=before.slice(i);break}
   }
  }
  b=paint(b,'shape');recent=[...recent.filter(id=>!used.some(q=>q.id===id)),b.id].slice(-4);
  if(used.length)change(()=>{page().blocks=[...page().blocks.filter(q=>!used.includes(q)),b];sel=b.id});else put(b);
 }
 // ブロックごとの設定の欄。文字の入る量が変わる項目は、あふれたら知らせる。
 function lookPanel(box,blocks,middle){
  const run=(keys,f)=>keys.some(k=>L.fields[k]?.flow)?restyle(f):change(f);
  PdfLookPanel.render(box,blocks,{middle,fonts:D.fonts,colors:D.colorsOf(D.of(doc,page())),scale:k=>change(()=>A.scale(blocks,k)),
   apply:(key,v)=>{run([key],()=>{for(const b of blocks)L.set(b,key,v,D.fonts)});if(key==='stroke'&&blocks.length===1)keepPen(blocks[0])},reset:()=>run(blocks.flatMap(b=>Object.keys(b.look??{})),()=>{for(const b of blocks)delete b.look})});
 }
 // そろえる、重なり、グループ、スタイルのボタン。
 let alignTo=null,style=null,manyNow=false;
 const basis=all=>A.units(all).length>1?alignTo??'each':alignTo==='margin'?'margin':'page';
 function renderArrange(all){
  const done=all.filter(b=>!b.note),none=!all.length,mixed=done.length!==all.length,units=none?0:A.units(all).length,many=all.length>1;
  // 複数を選んだときは、そろえるとグループを先に、開いて出す。
  for(const id of ['arrange','arrangeMore'])$(id).hidden=none;$('styleTools').hidden=none||mixed;
  if(many!==manyNow){manyNow=many;$('arrangeMore').open=many;if(many)$('inspector').before($('arrangeMore'));else $('inspector').after($('arrangeMore'))}
  for(const key of ['back','front','backward','forward','delete','duplicate'])$(key).disabled=none;
  $('alignTo').value=none?'page':basis(all);$('alignTo').options[2].disabled=units<2;
  for(const el of document.querySelectorAll('[data-align]'))el.disabled=none||mixed||all.every(b=>b.pin);
  $('spaceX').disabled=$('spaceY').disabled=mixed||units<3;
  $('group').disabled=mixed||units<2;$('ungroup').disabled=!all.some(b=>b.group);
  $('copyStyle').disabled=all.length!==1||mixed;$('pasteStyle').disabled=!style||none||mixed;
 }
 // 色の欄。項目は design.js の一覧から作る。色を選んでいないブロックは、テーマに従う。
 function colorEditor(b,box){
  const p=page(),design=D.of(doc,p),images=P.imagesOf(p.blocks),fields=b.type==='part'?P.colorFields(b,design,images):D.colorFields(b);if(!fields.length)return;
  const group=make('fieldset','colors'),legend=make('legend'),theme=D.colorsOf(design),now=b.type==='part'?D.colorsFor(design,b):null,trouble=()=>D.colorTrouble(doc,p,P.visible(G.finished(p)),b);legend.textContent='色';group.append(legend);
  const say=(text,cls='hint')=>{const el=make('p',cls);el.textContent=text;group.append(el)};
  const pick=(key,value)=>{change(()=>D.setColor(b,key,value));keepPen(b);notify(trouble(),true)};
  for(const f of fields){
   const value=f.look?L.borderColor(b,theme):now?b.colors?.[f.key]??(f.key==='fill'?'transparent':now[f.from]):b[f.key],clear=value==='transparent';
   input(f.label,clear?theme.surface:value,'color',v=>pick(f.key,v),group);group.lastChild.className='color-row';group.lastChild.lastChild.dataset.color=f.key;
   if(f.clear){input(`${f.label}なし（透明）`,clear,'checkbox',v=>pick(f.key,v?'transparent':theme.surface),group);group.lastChild.className='clear-row';group.lastChild.lastChild.dataset.clear=f.key}
  }
  const text=trouble();if(text)say(text,'color-trouble');
  const chosen=D.hasOwnColors(b),own=chosen||Boolean(b.look?.borderColor),loose=D.isLoose(b),linked=!chosen||b.type==='part'||Object.values(b.own).some(v=>D.tones.includes(v)),back=make('button','full');back.type='button';back.id='themeColors';
  back.textContent=loose?'テーマの色に合わせる':linked?'テーマの色に戻す':'元の色に戻す';back.disabled=!own&&!(loose&&D.palette(design));
  back.onclick=()=>{change(()=>loose?D.followTheme(b,P.visible(G.finished(p))):D.resetColors(b,design));keepPen(b);notify();($('themeColors')?.disabled?$('inspector').querySelector('.colors input'):$('themeColors'))?.focus()};
  say(own?'選んだ色は、テーマを変えても変わりません。AIが中身を作り直すと、テーマの色に戻ります。':loose?'元の資料の色のままです。テーマを変えても変わりません。':'テーマの色に合わせています。');
  group.append(back);box.append(group);
 }
 // 部品の中身を直す欄。行ごとに開く。直すたびに検証し、不正なら元の値に戻す。
 const openRows=new Set();
 function partEditor(b,box){
  const say=text=>{const p=make('p','hint');p.textContent=text;box.append(p)},names=P.editable(b);
  say(P.labels[b.part]+'は、位置と大きさを変えられます。棒の長さ、合計、線や矢印の位置は、元の内容から計算しています。');
  // 紙面だけを描き直し、入力中の欄は作り直さない。続けてTabで次の欄へ進めるようにするため。
  const save=(f,again=false)=>{
   const next=M.copy(b.data);let data;
   try{f(next);data=P.normalize({part:b.part,data:next}).data}
   catch(error){notify(error.message+'元の値に戻しました。',true);return false}
   remember();b.data=data;autosave();
   if(again)render();else{$('undo').disabled=false;$('redo').disabled=true;renderStage()}
   if(!notifyCut())notify();return true;
  };
  const button=(text,f,target)=>{const el=make('button');el.type='button';el.dataset.field='';el.textContent=text;el.onclick=f;target.append(el)};
  names.sections.forEach((s,i)=>{
   const row=make('details','part-row'),summary=make('summary'),id=b.id+':'+s.key;summary.textContent=s.label(b.data);row.append(summary);
   const fill=()=>{
    if(row.children.length>1)return;
    for(const f of s.fields){
     const label=make('label'),el=make(f.options?'select':f.long?'textarea':'input');label.append(f.label);if(f.options)el.append(...f.options.map(o=>new Option(o.label,o.id)));else{if(f.long)el.rows=3;else el.type='text';el.maxLength=f.max}
     el.dataset.field=s.key+'.'+f.key;el.value=f.get(b.data);
     el.addEventListener('change',()=>{if(save(d=>f.set(d,el.value)))summary.textContent=s.label(b.data);el.value=f.get(b.data)});
     label.append(el);row.append(label);
    }
    if(s.remove)button(s.remove.label,()=>{for(const k of [...openRows])if(k.startsWith(b.id+':'))openRows.delete(k);save(s.remove.run,true)},row);
   };
   row.addEventListener('toggle',()=>{if(row.open){openRows.add(id);fill()}else openRows.delete(id)});
   if(openRows.has(id)){row.open=true;fill()}
   box.append(row);
  });
  if(names.add)button(names.add.label,()=>{openRows.add(b.id+':'+names.add.key(b.data));save(names.add.run,true)},box);
  for(const a of names.more??[])button(a.label,()=>{openRows.add(b.id+':'+a.key(b.data));save(a.run,true)},box);
  if(page().slideType&&page().input)say('「内容を入力」に同じ項目があるときは、次のAI生成でフォームの値に戻ります。フォームも直してください。');
 }
 // ---- 2つの指示欄 ----
 const TRACKS=['layout','design'],askField={layout:'askLayout',design:'askDesign'};
 // 欄の文を直したら、反映済みの印を外す。空にしたら欄ごと消す。
 function setAsk(p,track,more){
  const {done,...a}={text:'',...p.asks?.[track],...more},asks={...p.asks,[track]:a};if(!a.all)delete a.all;
  if(!a.text.trim()&&!a.all)delete asks[track];if(Object.keys(asks).length)p.asks=asks;else delete p.asks;
 }
 for(const t of TRACKS){
  $(askField[t]).addEventListener('change',e=>{const text=e.target.value;if(text!==(page().asks?.[t]?.text??''))change(()=>setAsk(page(),t,{text}))});
  on(t==='layout'?'reuseLayout':'reuseDesign',()=>{change(()=>setAsk(page(),t,{}));$(askField[t]).focus()});
 }
 $('designAll').addEventListener('change',e=>{const all=e.target.checked;change(()=>setAsk(page(),'design',{all}))});
 // 3色。「全ページに適用」を選んでいれば資料全体、選んでいなければこのページだけを変える。全体の値は「設定」の「色」と同じもの。
 const threeFields=H.three.map(k=>V.document.get(k)),wideDesign=()=>page().asks?.design?.all===true;
 for(const f of threeFields){
  const label=make('label'),el=make('input');label.textContent=f.label;el.type='color';el.id='look-'+f.key;label.append(el);$('threeColors').append(label);
  el.addEventListener('change',()=>{
   const v=el.value;
   if(wideDesign())setTheme(f,v,()=>{for(const p of doc.pages)if(!p.locked)D.followDocument(doc,p,[f.key])});
   else restyle(()=>D.setOwn(doc,page(),f.key,v),()=>colorMessages(D.of(doc,page()),[pi]));
  });
 }
 // デザインを選ぶ画面。選んだら、ふつうの設定の変更として1回で当てる。
 async function chooseDesign(from,whole){
  const p=page(),got=await PdfDesignPicker.pick({doc,at:pi,whole,kind:p.slideType?T.label(p.slideType):'',names:k=>V.document.get(k).label,render:(d,i,w,h)=>inDoc(d,()=>thumbImage(d.pages[i],w,h))});
  if(got==='layout'){await chooseLayout();$(from).focus();return}
  if(got)restyle(()=>{D.adoptBase(doc,{id:got.id,colors:got.colors,page:got.all?null:p,keep:got.keep});if(got.all!==wideDesign()&&!p.locked)setAsk(p,'design',{all:got.all})},()=>colorMessages(got.all?doc.design:D.of(doc,p),got.all?doc.pages.keys():[pi]));
  $(from).focus();
 }
 on('chooseDesign',()=>chooseDesign('chooseDesign',!page().ownDesign?.template));on('browseDesigns',()=>chooseDesign('browseDesigns',true));
 // 表紙と章の区切りのレイアウトを選ぶ画面。役割の変更と並べ直しを、1回の履歴で当てる（docs/13-layouts.md）。高さは、見積もらずに描いて測る。
 K.measureWith((d,p,blocks)=>inDoc(d,()=>{const list=blocks.map((b,i)=>({...b,id:'m'+i})),need=textHeights([...list,...p.blocks.filter(b=>b.type==='image'&&b.ref)],p);return list.map(b=>({h:need.get(b.id),narrow:need.narrow.has(b.id),less:need.less.get(b.id)??0,size:need.least.get(b.id)??99}))}));
 async function chooseLayout(from){
  const got=await PdfLayoutPicker.pick({doc,at:pi,render:(d,i,w,h)=>inDoc(d,()=>thumbImage(d.pages[i],w,h))});
  if(got){
   let r;change(()=>{for(const [i,role] of got.roles)K.setRole(doc,doc.pages[i],role);r=K.run(doc,got.chosen,{pages:got.pages,moved:got.moved,drop:got.drop});sel=null});
   const messages=[r.done.length?`${r.done.join('、')}ページ目を並べ直しました。「元に戻す」1回で戻せます。`:'ページの役割を変えました。',...(r.removed.length?[`外した飾りの図形：${r.removed.map(g=>`${g.page}ページ目 ${g.shapes.length}個`).join('、')}。`]:[]),...r.kept.map(k=>`${k.page}ページ目は、${k.why}変えていません。${k.hint?k.hint+'。':''}`)];
   notify([...messages,...frameMessages(i=>r.done.includes(i+1))].join('\n'),r.kept.length>0);
  }
  if(from)$(from).focus();
 }
 on('chooseLayout',()=>chooseLayout('chooseLayout'));
 // 土台や文字サイズなどを変えても、ブロックは動かさない。当て直すと並びが変わるページを知らせる。
 const staleMessages=()=>{const list=K.stale(doc);return list.length?[`${list.join('、')}ページ目は、レイアウトを当て直すと、変えた後のデザインに合います。「レイアウトを選ぶ」で、今のレイアウトのまま並べ直せます。`]:[]};
 // 低い画面では、2つの指示の欄を切り替えて出す。高い画面では、両方を並べる（style.css）。
 function seeAsk(track){$('ask').dataset.see=track;for(const [id,t] of [['seeLayout','layout'],['seeDesign','design']])$(id).setAttribute('aria-pressed',String(t===track))}
 on('seeLayout',()=>seeAsk('layout'));on('seeDesign',()=>seeAsk('design'));seeAsk('layout');
 on('followDesign',()=>{restyle(()=>D.followDocument(doc,page()));notify('このページだけのデザインをやめ、資料全体に合わせました。')});
 function renderAsks(comparing){
  const p=page(),locked=p.locked===true,own=D.ownKeys(p),colors=D.colorsOf(D.of(doc,p)),names=[...new Set(own.map(k=>{const f=V.document.get(k);return ['色','文字サイズ'].includes(f.group)?f.group:f.label}))];
  for(const t of TRACKS){$(askField[t]).value=p.asks?.[t]?.text??'';$(askField[t]).disabled=comparing;$(t+'Done').hidden=!p.asks?.[t]?.done}
  $('layoutName').textContent=$('layoutName').title=K.find(p.layout)?.label??'指定なし';$('chooseLayout').disabled=comparing;
  const shown=D.of(doc,p),base=D.baseOf(shown);$('designName').textContent=base?.label??D.designs[shown.template].label;$('chooseDesign').disabled=comparing;
  $('designSketch').replaceChildren(...[colors.bg,colors.accent,colors.highlight??colors.accent].map(c=>{const e=make('i');e.style.background=c;return e}));
  $('seeLayout').firstElementChild.hidden=!G.asked(p).length;$('seeDesign').firstElementChild.hidden=!V.ask(p,'design');
  $('designAll').checked=wideDesign();$('designAll').disabled=comparing;
  for(const f of threeFields){const el=$('look-'+f.key);el.value=colors[f.tone]??colors.accent;el.disabled=comparing||locked&&!wideDesign()}
  $('threeColors').title=wideDesign()?'全ページの色を変えます':'このページだけの色を変えます';
  $('ownDesign').hidden=!own.length||locked;$('ownDesign').firstElementChild.textContent=`このページだけの設定：${names.join('、')}`;
  for(const id of ['generateLayout','generateDesign'])$(id).disabled=comparing||locked;
 }
 function render(){
  const plan=Boolean(doc.settingPlan),comparing=plan||Boolean(page().candidate),locked=page().locked===true,waiting=plan||doc.pages.some(p=>p.candidate);
  if(comparing){sel=null;tool='move'}
  showPens();$('docTitle').value=doc.title;$('pageTitle').value=page().title;$('background').value=page().background;
  const ds=`${doc.width},${doc.height}`;$('size').value=[...$('size').options].some(o=>o.value===ds)?ds:'custom';
  for(const k of Object.keys(designFields))$(designFields[k][0]).value=doc.design[k];
  renderTheme();
  for(const k of Object.keys(D.levels))sizeInput(k).value=doc.design.sizes[k];
  $('resetSizes').disabled=Object.entries(D.defaultSizes()).every(([k,n])=>doc.design.sizes[k]===n);
  $('revert').disabled=comparing||locked||!page().before;$('revertAll').hidden=$('revertAll').disabled=plan||!doc.pages.some(canRevert);
  $('lock').textContent=locked?'固定を外す':'ページを固定';$('lock').setAttribute('aria-pressed',String(locked));$('lock').disabled=comparing;
  for(const k of ['addText','addShape','move','draw','drawHand','drawShape','image','layers','noteLayers','background'])$(k).disabled=comparing;
  $('image').parentElement.classList.toggle('disabled',comparing);
  $('generate').disabled=$('generateRange').disabled=comparing||locked;$('size').disabled=waiting;
  renderAsks(comparing);$('lockHint').hidden=!locked;$('sentLine').hidden=locked;
  const kind=page().slideType,group=make('small');group.textContent=kind?`${T.group(T.find(kind)?.group)?.label??'不明'} / `:'';
  $('typeName').replaceChildren(...(kind?[group]:[]),kind?T.label(kind):'AIに任せる');$('typeSketch').hidden=!T.find(kind)?.sketch;$('typeSketch').replaceChildren(...(T.find(kind)?[PdfTypeDialogs.sketch(T.find(kind),sampleColors(D.of(doc,page())))]:[]));
  $('fillState').textContent=!T.ready(kind)?'種類を選ぶと入力できます':T.hasInput(page())?'入力済み':'未入力';
  $('chooseType').disabled=comparing;$('fillType').disabled=comparing||!T.ready(kind);
  renderOutline();
  $('pageUp').disabled=plan||pi===0;$('pageDown').disabled=plan||pi===doc.pages.length-1;$('delPage').disabled=plan||doc.pages.length===1;
  $('addPage').disabled=$('dupPage').disabled=plan||doc.pages.length>=M.limits.pages;
  $('undo').disabled=!undo.length;$('redo').disabled=!redo.length&&!(current()&&writing.undone.length);for(const [name,id] of Object.entries(tools))$(id).setAttribute('aria-pressed',String(tool===name));
  for(const el of document.querySelectorAll('.pen-options'))el.hidden=el.dataset.tool!==tool;$('toolHint').textContent=toolHints[tool];renderStage();renderInspector();
 }
 const toolHints={move:'選ぶ、動かす、大きさを変える道具です。Shiftキーを押しながら選ぶか、空いた所から囲むと、複数を選べます。',pen:'指示ペンで書いたものは、AIへの指示です。PDFには残りません。「移動」かEscキーで終わります。',hand:'手描きペンで描いたものは、描いたままPDFに残ります。続けて書くと、1つのまとまりになります。「移動」かEscキーで終わります。',shape:'図形ペンで描いたものは、PDFに残ります。四角、円、矢印などは形を整えます。「移動」かEscキーで終わります。'};
 // ページの一覧。縮小図、見出し、種類、状態を並べる。
 let shownPage=null;
 function renderOutline(){
  const outline=$('outline'),pics=thumbs.elements(doc.pages,doc.height/doc.width),at=document.activeElement?.closest?.('#outline button'),kept=at&&[[...outline.children].indexOf(at.closest('li')),at.className.includes('page-ai')];
  outline.replaceChildren(...doc.pages.map((p,i)=>{
   const li=make('li',i===pi?'current':''),number=make('span','page-number'),b=make('button',i===pi?'active':''),title=make('span','page-title'),kind=make('small','page-type'),ai=make('button','page-ai');
   number.textContent=i+1;number.setAttribute('aria-hidden','true');title.textContent=p.title;kind.textContent=p.slideType?T.label(p.slideType):'AIに任せる';b.title=p.title;b.append(title,kind);
   const notes=new Set(noteNumbers(p).values()).size+TRACKS.filter(t=>V.ask(p,t)).length,states=[...(p.locked?['固定']:[]),...(p.candidate?['未採用の案']:notes?[`指示 ${notes}件`]:[])];
   if(states.length){const state=make('small','page-state');state.textContent=states.join('、');b.append(state)}
   b.setAttribute('aria-label',[`${i+1}ページ目`,p.title,kind.textContent,...states].join('、'));if(i===pi)b.setAttribute('aria-current','page');
   b.addEventListener('click',()=>{pi=i;sel=null;render()});
   ai.textContent='AI生成';ai.hidden=Boolean(doc.settingPlan||p.candidate);ai.disabled=Boolean(doc.settingPlan||p.locked||p.candidate);ai.setAttribute('aria-label',`${i+1}ページ目をAIで生成`);ai.addEventListener('click',()=>{pi=i;sel=null;render();generate([i],'page')});
   li.append(number,pics[i],b,ai);return li;
  }));
  if(kept)outline.children[kept[0]]?.querySelector(kept[1]?'.page-ai':'button')?.focus({preventScroll:true});
  if(shownPage!==page()){shownPage=page();outline.children[pi].scrollIntoView({block:'nearest'})}
 }
 // 置いたものは、すぐ動かせるように移動の道具に戻す。ペンの線は、続けて書けるように戻さない。
 function put(b){if(page().blocks.length>=M.limits.blocks){notify('1ページにつき'+M.limits.blocks+'ブロックまでです。',true);return}change(()=>{page().blocks.push(b);sel=b.id;if(b.type!=='ink')tool='move'})}
 const note=b=>({...b,note:true});
 function base(type){return {id:M.id(),type,x:30,y:30,w:Math.min(doc.width-40,300),h:70}}
 function pos(e){const r=stage.getBoundingClientRect();return [M.clamp((e.clientX-r.left)/scale,0,doc.width),M.clamp((e.clientY-r.top)/scale,0,doc.height)]}
 let pressed={};
 stage.addEventListener('pointerdown',e=>{
  if(e.button!==0)return;
  // 手のひらが先に触れていても、ペンで書き始められるようにする。
  if(drag){if(drag.temp&&drag.touch&&e.pointerType==='pen')end({pointerId:drag.pointer},true);else return}
  // 入力中の文字を確定し、続けてDeleteキーを使えるように、ボタンや入力欄から離れる。
  document.activeElement?.blur();
  if(tool!=='move'){
   if(page().blocks.length>=M.limits.blocks&&!(tool==='hand'&&writable())){notify(`1ページにつき${M.limits.blocks}ブロックまでなので、新しい線は置けません。要らないブロックを消すか、ページを分けてください。`,true);return}
   const touch=e.pointerType==='touch';
   if(tool==='hand'){const line=handLine();line.add(pos(e));stage.append(line.el);drag={mode:'hand',pointer:e.pointerId,line,temp:line.el,touch}}
   else{const color=penColor(tool),stroke=pens[tool].stroke,points=[pos(e)],temp=blockEl(M.fromStrokes([points],color,stroke),false);stage.append(temp);drag={mode:'ink',pointer:e.pointerId,points,temp,color,stroke,touch}}
  }else{
   const more=e.shiftKey||e.ctrlKey||e.metaKey,turning=e.target.classList.contains('turn'),mode=turning?'turn':e.target.classList.contains('handle')?'resize':'move';
   // 押すたびに紙面を描き直すので、ダブルクリックは自分で見分ける。グループの中の1つを選び、文章なら入力欄へ移る。
   const target=page().blocks.find(b=>b.id===e.target.closest('.preview-block')?.dataset.id),before=picked().map(b=>b.id),twice=Boolean(target)&&!more&&pressed.id===target.id&&Date.now()-pressed.at<400;let only=null;pressed={id:target?.id,at:twice?0:Date.now()};
   if(mode==='move'){
    if(!target){if(!more)pick([]);drag={mode:'area',pointer:e.pointerId,origin:pos(e),keep:more?before:[],changed:false}}
    else{
     const unit=unitOf(target);
     if(more)before.includes(target.id)?pick(before.filter(id=>!unit.includes(id))):pick([...before,...unit],target.id);
     else if(before.includes(target.id)&&before.length>1){only=unit;pick(before,target.id)}else pick(unit,target.id);
     if(twice){only=null;pick([target.id])}
    }
   }
   renderStage();renderInspector();
   if(!drag){
    const items=picked().filter(b=>!b.pin);if(!items.length||(more&&mode==='move'))return;
    drag={mode,b:selected(),items:items.map(b=>({b,before:{x:b.x,y:b.y,w:b.w,h:b.h,angle:b.angle}})),box:A.union(items.map(A.bounds)),only,twice,pointer:e.pointerId,origin:pos(e),changed:false};
   }
  }
  e.preventDefault();stage.setPointerCapture(e.pointerId);
 });
 stage.addEventListener('pointermove',e=>{
  if(!drag||drag.pointer!==e.pointerId)return;
  // 速く書いた線が角ばらないよう、まとめて届いた途中の点も使う。
  if(drag.mode==='hand'){const all=e.getCoalescedEvents?.()??[];for(const q of all.length?all:[e])drag.line.add(pos(q));return}
  const p=pos(e);
  if(drag.mode==='ink'){
   if(drag.points.length>=M.limits.points)return;
   const last=drag.points.at(-1);if(Math.hypot(p[0]-last[0],p[1]-last[1])<1)return;
   drag.points.push(p);const b=M.fromStrokes([drag.points],drag.color,drag.stroke);geom(drag.temp,b);drag.temp.replaceChildren(svgLine(b));return;
  }
  const [dx,dy]=p.map((v,i)=>v-drag.origin[i]);
  if(!drag.changed){if(Math.hypot(dx,dy)<2)return;if(drag.mode!=='area')remember();drag.changed=true}
  if(drag.mode==='area'){
   const box={x:Math.min(p[0],drag.origin[0]),y:Math.min(p[1],drag.origin[1]),w:Math.abs(dx),h:Math.abs(dy)};drag.box=box;
   drag.el??=stage.appendChild(make('div','area'));geom(drag.el,box);return;
  }
  if(drag.mode==='move')moveBy(dx,dy,e.altKey);
  else{
   const {b,before}=drag.items[0];
   if(drag.mode==='turn')L.set(b,'angle',A.rotate(before,p,e.shiftKey?15:0),D.fonts);else Object.assign(b,A.resize(before,dx,dy,b.ratio||e.shiftKey));
  }
  for(const {b} of drag.items){
   const el=elOf(b);if(!el)continue;
   if(drag.mode==='move'||b.note){geom(el,b);if(b.type==='ink'&&drag.mode!=='move')el.querySelector('svg')?.replaceWith(svgLine(b,!b.note))}
   else el.replaceWith(blockEl(b,true,page(),P.imagesOf(page().blocks),stageFaces));
  }
  turnHandle();
 });
 const elOf=b=>[...stage.children].find(el=>el.dataset.id===b.id);
 // まとめて動かす。完成物は、紙面の端と中央、余白、ほかのブロックの端と中央に吸い付け、目安線を出す。
 function moveBy(dx,dy,free){
  const {items,box}=drag,near={dx:0,dy:0,guides:[]};
  if(!free&&!items.every(i=>i.b.note)){
   const m=D.margin(doc.width,D.of(doc,page())),moving=items.map(i=>i.b),others=P.visible(G.finished(page())).filter(b=>!moving.includes(b)).map(A.bounds);
   Object.assign(near,A.snap({...box,x:box.x+dx,y:box.y+dy},others,{x:[0,m,doc.width/2,doc.width-m,doc.width],y:[0,doc.height/2,doc.height]},5/scale));
  }
  const x=M.clamp(dx+near.dx,8-box.x-box.w,doc.width-8-box.x),y=M.clamp(dy+near.dy,8-box.y-box.h,doc.height-8-box.y);
  for(const {b,before} of items){b.x=Math.round(before.x+x);b.y=Math.round(before.y+y)}
  for(const el of stage.querySelectorAll('.guide'))el.remove();
  for(const g of near.guides){const el=make('div','guide '+g.axis);el.style[g.axis==='x'?'left':'top']=px(g.at);el.style[g.axis==='x'?'width':'height']=px(1/scale);stage.append(el)}
 }
 function end(e,cancel=false){
  if(!drag||drag.pointer!==e.pointerId)return;
  const d=drag;drag=null;
  if(d.mode==='hand'){d.temp.remove();if(!cancel){d.line.add(pos(e));addHand(d.line.points())}return}
  if(d.mode==='ink'){d.temp.remove();if(!cancel)(tool==='shape'?addShape:addNote)(d.points);return}
  if(d.mode==='area'){
   d.el?.remove();if(!d.changed||cancel)return;
   const r=d.box,inside=P.visible(page().blocks).filter(b=>{const q=A.bounds(b);return elOf(b)&&q.x>=r.x&&q.y>=r.y&&q.x+q.w<=r.x+r.w&&q.y+q.h<=r.y+r.h});
   pick([...new Set([...d.keep,...inside.flatMap(unitOf)])]);render();return;
  }
  if(d.changed){if(cancel){for(const {b,before} of d.items){Object.assign(b,before);if(before.angle===undefined)delete b.angle}undo.pop()}else autosave();render()}
  else if(d.twice&&!cancel){render();if(d.b.type==='text')$('inspector').querySelector('textarea')?.focus()}
  else if(d.only&&!cancel){pick(d.only,d.b.id);render()}
 }
 stage.addEventListener('pointerup', e=>end(e));
 stage.addEventListener('pointercancel',e=>end(e,true));
 // 指やペンの長押しで、書いている途中にメニューを出さない。
 stage.addEventListener('contextmenu',e=>{if(tool!=='move')e.preventDefault()});
 field('docTitle',v=>change(()=>doc.title=v.trim()||'無題の資料'));
 field('pageTitle',v=>change(()=>page().title=v.trim()||'無題のページ'));
 field('background',v=>change(()=>{page().background=v;delete page().tone}));field('zoom',renderStage);
 for(const [value,name] of Object.entries(V.document.get('paper').options)){const o=make('option');o.value=value;o.textContent=name;$('size').lastChild.before(o)}
 field('size',v=>{if(v==='custom')return; const [w,h]=v.split(',').map(Number);change(()=>V.resize(doc,w,h));if(!notifyCut()){const list=staleMessages();if(list.length)notify(list.join('\n'),true)}});
 // 一覧で選ぶのは、直すか動かすため。移動の道具に戻す。
 for(const id of ['layers','noteLayers'])$(id).addEventListener('change',()=>{pick([...$(id).selectedOptions].map(o=>o.value));if(id==='noteLayers')$('showNotes').checked=true;setTool('move')});
 // 種類の見本図の色。3色を変えた資料とページだけ、紙面と同じ配色で描く。
 const sampleColors=design=>D.derives(design)?D.colorsOf(design):undefined;
 // 新しく作るページは、先に種類を選ぶ。やめたときは作らない。作ることと種類の選択は、1回の履歴にする。
 async function startPage(make,{used=[],declined=''}={}){
  const from=document.activeElement,type=await PdfTypeDialogs.pick({used,isNew:true,colors:sampleColors(doc.design)});
  if(type===undefined){if(declined)notify(declined);from?.focus?.();return}
  if(make||type)change(()=>{make?.();if(type)page().slideType=type;notify(type?`種類を「${T.label(type)}」にしました。種類と内容は、右側の「AIに頼む」で変えられます。`:'')});
  if(type)await fillForm(undefined,true);else from?.focus?.();
 }
 on('addPage',()=>startPage(()=>{doc.pages.splice(pi+1,0,M.freshPage(doc.pages.length+1));pi++;sel=null},{used:doc.pages.map(q=>q.slideType),declined:'ページは追加しませんでした。'}));
 // このブラウザーで初めて開いたときだけ、最初のページの種類を聞く。やめても、ページは種類なしのまま使える。
 const WELCOMED='simple-pdf-maker-welcomed';
 function welcome(){
  try{if(localStorage.getItem(WELCOMED))return;localStorage.setItem(WELCOMED,'1')}catch{return}
  startPage(null);
 }
 on('dupPage',()=>change(()=>{doc.pages.splice(pi+1,0,V.copyPage(page()));pi++;sel=null}));
 on('delPage',()=>{if(doc.pages.length>1)change(()=>{doc.pages.splice(pi,1);pi=Math.min(pi,doc.pages.length-1);sel=null})});
 function shiftPage(dir){const to=pi+dir;if(to<0||to>=doc.pages.length)return;change(()=>{const [p]=doc.pages.splice(pi,1);doc.pages.splice(to,0,p);pi=to})}
 on('pageUp',()=>shiftPage(-1));on('pageDown',()=>shiftPage(1));
 on('addText',e=>{$('showNotes').checked=true;put(note({...base('text'),text:'指示を入力',font:20,color:'#7a1733',fill:'transparent',bold:false}));writeNext(e)});
 on('addShape',e=>{$('showNotes').checked=true;put(note({...base('shape'),shape:'rect',fill:'#dcecfb'}));writeNext(e)});
 // キーボードで足したときは、続けて言葉を書けるように、入力欄へ移る。
 function writeNext(e){if(e.detail===0&&e.isTrusted){const area=$('inspector').querySelector('textarea');area?.focus();area?.select()}}
 $('showNotes').addEventListener('change',()=>{if(selected()?.note)sel=null;render()});
 for(const [name,id] of Object.entries(tools))on(id,()=>setTool(name));
 for(const [k,[color,stroke]] of Object.entries(penFields)){
  const {min,max,step}=L.fields.stroke;Object.assign($(stroke),{min,max,step});
  field(color,v=>setPen(k,{color:v}));field(stroke,v=>setPen(k,{stroke:v.trim()?L.value('stroke',M.num(v,pens[k].stroke)):pens[k].stroke}));
 }
 on('undo',stepBack);on('redo',stepForward);
 on('delete',()=>{const all=picked();if(all.length)change(()=>{page().blocks=page().blocks.filter(b=>!all.includes(b));sel=null})});
 for(const to of ['back','front','backward','forward'])on(to,()=>{const all=picked();if(all.length)change(()=>page().blocks=A.order(page().blocks,all,to))});
 function duplicate(){
  const all=picked();if(!all.length||page().candidate)return;
  const no=V.cannotCopy(page(),all);if(no){notify(no,true);return}
  change(()=>pick(V.duplicate(page(),all).map(b=>b.id)));
 }
 on('duplicate',duplicate);
 // そろえる。計算は settings.js にあり、AIへの指示でも同じものを使う。
 $('alignTo').addEventListener('change',e=>{alignTo=e.target.value});
 for(const el of document.querySelectorAll('[data-align]'))el.addEventListener('click',()=>{
  const all=picked(),to=basis(all);if(!all.length)return;
  change(()=>V.align(doc,page(),all,el.dataset.align,to));
 });
 on('spaceX',()=>change(()=>A.distribute(picked(),'x')));on('spaceY',()=>change(()=>A.distribute(picked(),'y')));
 on('group',()=>change(()=>{const id=M.id();for(const b of picked())b.group=id}));
 on('ungroup',()=>change(()=>{for(const b of picked())delete b.group}));
 on('copyStyle',()=>{style=M.copy(selected());renderArrange(picked());notify('スタイルをコピーしました。写す先を選んで「スタイルを貼り付け」を押してください。')});
 on('pasteStyle',()=>{const all=picked();if(style&&all.length)restyle(()=>V.copyStyle(style,all))});
 on('new',()=>{if(confirm('新規資料を開きますか？現在の資料は先にJSON保存できます。'))startPage(()=>{doc=M.fresh();pi=0;sel=null},{declined:'新しい資料は作りませんでした。今の資料は変わっていません。'})});
 on('eraseSaved',async()=>{
  if(!confirm('このブラウザーに保存した内容をすべて消し、新しい資料にしますか？元に戻せません。必要なら、先に「JSONを保存」を使ってください。'))return;
  try{await store.erase()}catch{notify('保存した内容を消せませんでした。',true);return}
  endPause();restoreFailed=false;offerOthers([]);doc=M.fresh();pi=0;sel=null;undo=[];redo=[];$('saveBox').open=false;thumbs.changed();render();notify('保存した内容を消しました。');
 });
 const fileName=()=>doc.title.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_')||'layout';
 on('save',()=>{
  const a=make('a'),url=URL.createObjectURL(new Blob([JSON.stringify(doc,without('before','candidate','settingPlan'),2)],{type:'application/json'}));
  a.href=url;a.download=fileName()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
 });
 function readFile(k,fn){
  $(k).addEventListener('change',async e=>{
   const file=e.target.files[0];e.target.value='';if(!file)return;if(k==='image')e.target.blur();
   try{await ready;await fn(file)}catch(error){notify(error instanceof Error?error.message:'ファイルを読み込めませんでした',true)}
  });
 }
 readFile('open',async f=>{
  if(f.size>28*1024*1024)throw Error('JSONは28 MiBまでです');
  let model;
  try{model=M.normalize(JSON.parse(await f.text()))}
  catch(error){
   const reason=error instanceof SyntaxError?'JSONの書式を確認してください。':error.message;
   throw new Error('JSONを読み込めません。'+reason+' 現在の資料は変更していません。');
  }
  change(()=>{doc=model;pi=0;sel=null;notify('JSONを読み込みました')});notifyCut('JSONを読み込みました。');
 });
 readFile('pptx',async f=>{
  if(f.size>24*1024*1024)throw Error('PPTXは24 MiBまでです');
  notify('PPTXを読み込み中…');
  const r=await fetch('/api/pptx',{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:f});const result=await r.json();
  if(!r.ok)throw Error(result.error||'PPTXを読み込めませんでした');
  const model=M.normalize(result.model);model.title=f.name.replace(/\.pptx$/i,'').slice(0,140);
  change(()=>{doc=model;pi=0;sel=null;notify('PPTXを読み込みました。'+result.warnings.join('。')+'。')});
 });
 async function readImage(f){
  if(f.size>4*1024*1024||!['image/png','image/jpeg','image/webp','image/gif'].includes(f.type))throw Error('PNG／JPEG／WebP／GIF（4 MiB以下）を選んでください');
  const src=await new Promise((ok,no)=>{const reader=new FileReader();reader.onload=()=>ok(reader.result);reader.onerror=no;reader.readAsDataURL(f)});
  const img=new Image();img.src=src;await img.decode();const b=base('image');
  b.h=M.clamp(Math.round(b.w*img.naturalHeight/img.naturalWidth),8,doc.height-40);return {...b,src};
 }
 readFile('image',async f=>put(await readImage(f)));
 // ページの種類と、フォームの入力。どちらも保存するだけで、紙面は変えない。
 on('chooseType',async()=>{
  const p=page(),choice=await PdfTypeDialogs.pick({current:p.slideType,colors:sampleColors(D.of(doc,p)),used:doc.pages.map(q=>q.slideType)});
  if(choice!==undefined&&choice!==(p.slideType??null))change(()=>{if(choice)p.slideType=choice;else delete p.slideType;notify()});
  $('chooseType').focus();
 });
 on('fillType',()=>fillForm());
 async function fillForm(draft,isNew=false){
  const p=page(),design=D.of(doc,p),images=p.blocks.filter(b=>b.type==='image');
  const theme=`${D.designs[design.template].label??design.template}、${D.fonts[design.font].label}、行間 ${D.lines[design.line].label??design.line}、${Object.entries(design.sizes).map(([k,n])=>`${k} ${n}px`).join('、')}`;
  const given=Object.fromEntries(H.fields.filter(f=>design.theme?.[f.key]!==undefined&&['writing','notation'].includes(f.ai)).map(f=>[f.key,f.type==='choice'?f.options.find(o=>o.id===design.theme[f.key]).label:design.theme[f.key]]));
  const words=H.fields.filter(f=>given[f.key]).map(f=>`${f.label}: ${given[f.key]}`).join('、');
  const result=await PdfTypeDialogs.fill({page:draft?{...p,input:draft.input}:p,added:draft?.added,theme:theme+(words?`\n${words}`:''),given,isNew,images,readImage,room:M.limits.blocks-p.blocks.length});
  if(result&&(result.added.length||JSON.stringify(result.input)!==JSON.stringify(p.input)))change(()=>{
   // 選んだ画像に、変わらない番号を付ける。生成前の控えにある同じ画像にも付け、戻した後も通じるようにする。
   for(const [b,ref] of result.refs)for(const same of [b,...(p.before?.blocks??[]).filter(q=>q.type==='image'&&q.src===b.src&&!q.ref)])same.ref=ref;
   p.blocks.push(...result.added);
   if(result.input)p.input=result.input;else delete p.input;
   notify('入力を保存しました。紙面は、次の生成で変わります。');
  });
  $('fillType').focus();
 }
 // 共通デザイン設定
 const designFields={template:['designTemplate',D.designs],font:['designFont',D.fonts],line:['designLine',D.lines]};
 for(const [k,[fieldId,options]] of Object.entries(designFields)){
  const into=Object.entries(options).map(([value,o])=>{const el=make('option');el.value=value;el.textContent=o.label??value;return [el,Boolean(o.base)]}),pick=base=>into.filter(x=>x[1]===base).map(x=>x[0]);
  if(k==='template')for(const [base,label] of [[true,'土台（背景の絵付き）'],[false,'これまでのデザイン']]){const g=make('optgroup');g.label=label;g.append(...pick(base));$(fieldId).append(g)}else $(fieldId).append(...pick(false));
  field(fieldId,v=>k==='template'&&D.bases[v]?restyle(()=>D.adoptBase(doc,{id:v}),()=>colorMessages(doc.design,doc.pages.keys())):restyle(()=>doc.design[k]=v));
 }
 function sizeInput(k){return $('size-'+k)}
 for(const [k,level] of Object.entries(D.levels)){
  const label=make('label','size-row'),el=make('input');label.textContent=`${k} ${level.label}`;
  Object.assign(el,{id:'size-'+k,type:'number',step:1,required:true,...D.sizeRange});
  el.addEventListener('change',()=>{
   const error=D.sizeError(doc.design.sizes,k,el.value);
   if(error){el.value=doc.design.sizes[k];notify(error,true);return}
   if(Number(el.value)!==doc.design.sizes[k])restyle(()=>doc.design.sizes={...doc.design.sizes,[k]:Number(el.value)});
  });
  label.append(el);$('resetSizes').before(label);
 }
 on('resetSizes',()=>restyle(()=>doc.design.sizes=D.defaultSizes()));
 // 設定は、左のページ一覧と入れ替えて出す。紙面を見ながら変えられる。
 const settingsOpen=()=>!$('panelSettings').hidden;
 function showSettings(open){
  $('panelSettings').hidden=!open;$('panelPage').hidden=open;$('tabSettings').setAttribute('aria-expanded',String(open));document.querySelector('main').classList.toggle('setting',open);renderStage();
 }
 on('tabSettings',()=>{const open=!settingsOpen();showSettings(open);if(open&&document.documentElement.dataset.ready)$('tabPage').focus()});
 on('tabPage',()=>{showSettings(false);$('tabSettings').focus()});
 $('panelSettings').addEventListener('keydown',e=>{if(e.key==='Escape'&&!e.isComposing&&tool==='move'&&!e.target.matches('select')){e.preventDefault();e.target.blur();$('tabPage').click()}});
 // 設定の分類のタブ。矢印、Home、End でも切り替える。
 const showSetting=tabList([['setLook','panelLook'],['setText','panelText'],['setFrame','panelFrame'],['setAi','panelAi']]);
 // 状態を調べるのは、見えているときだけ。再読込で同じタブに戻ったときも、ここを通る。
 const connection=PdfConnection($('panelAi'),ai=>{$('sentTo').textContent=ai.chosen==='claude'?'AnthropicのClaudeへ送られ、使った分の料金がかかります。':'OpenAIのCodexへ送られます。'});for(const id of ['tabSettings','setAi'])on(id,()=>{if($('panelAi').checkVisibility())connection.refresh()});
 const guideToConnection=()=>{showSettings(true);showSetting('setAi');$('setAi').focus();connection.refresh()};
 function tabList(tabs){
 function showTab(id){for(const [tab,panel] of tabs){const on=tab===id;$(tab).setAttribute('aria-selected',String(on));$(tab).tabIndex=on?0:-1;$(panel).hidden=!on}}
 tabs.forEach(([id],i)=>{
  on(id,()=>showTab(id));
  $(id).addEventListener('keydown',e=>{
   const to={ArrowLeft:i-1,ArrowRight:i+1,Home:0,End:tabs.length-1}[e.key];if(to==null)return;
   e.preventDefault();const next=$(tabs[(to+tabs.length)%tabs.length][0]);next.click();next.focus();
  });
 });
 return showTab;
 }
 // 画面外に実寸で並べ、各文章と部品に必要な高さを測る。横に収まらない部品は、どの高さでも足りないとみなす。
 function textHeights(blocks,p){
  const texts=blocks.filter(b=>['text','part'].includes(b.type)&&!b.note),paper=paperEl(p,texts,'','paper measure',P.imagesOf(blocks));document.body.append(paper);
  const heights=new Map(texts.map((b,i)=>[b.id,paper.children[i].firstChild.offsetHeight+2*L.inset(b)])),narrow=new Set(texts.filter((b,i)=>paper.children[i].firstChild.dataset.fits==='false').map(b=>b.id)),less=new Map(texts.flatMap((b,i)=>b.type==='part'?[[b.id,P.omissions(paper.children[i].textContent)]]:[]));const size=new Map(texts.flatMap((b,i)=>b.type==='part'?[[b.id,Math.min(99,...[...paper.children[i].querySelectorAll('text')].map(t=>+t.getAttribute('font-size')))]]:[]));paper.remove();return Object.assign(heights,{narrow,less,least:size});
 }
 const tooBig=(p,blocks)=>{const need=textHeights(blocks,p);return blocks.filter(b=>need.get(b.id)>b.h+2||need.narrow.has(b.id))};
 const overflowIds=()=>doc.pages.map(p=>p.locked?[]:tooBig(p,(p.candidate??p).blocks));
 // 表やグラフが切れるページを知らせる。切れたままPDFに出ると、行や数値が抜けるため。
 function notifyCut(before=''){
  const cut=doc.pages.map(p=>tooBig(p,G.finished(p)).filter(b=>b.type==='part')),pages=cut.flatMap((c,i)=>c.length?[i+1]:[]),all=new Set(cut.flat().map(b=>b.part));
  const names=[...(all.has('table')||all.has('chart')?['表かグラフ']:[]),...Object.keys(P.labels).filter(k=>!['table','chart'].includes(k)&&all.has(k)).map(k=>P.labels[k])].join('、');
  if(pages.length)notify(`${before}${pages.join('、')}ページ目に、枠に収まらない${names}があります。枠を大きくするか、文字サイズを小さくしてください。`,true);
  return pages.length>0;
 }
 // 枠に収まらない文字のあるページ。段階のない文字は、known にない（新しくあふれた）ときだけ数える。
 const overflowing=known=>overflowIds().flatMap((over,i)=>over.some(b=>b.level||b.type==='part'||(known&&!known.has(b.id)))?[i+1]:[]);
 // 見た目の設定を変え、あふれる文字があれば知らせる。枠は動かさない。
 function restyle(f,extra=()=>[]){
  const known=new Set(overflowIds().flat().map(b=>b.id)),design=()=>JSON.stringify([doc.design,doc.pages.map(p=>p.ownDesign)]),was=design();change(f);
  const pages=overflowing(known),messages=[...(pages.length?[overflowMessage(pages)]:[]),...extra(),...frameMessages(),...(design()===was?[]:staleMessages())];notify(messages.join('\n'),messages.length>0);
 }
 const overflowMessage=pages=>`${pages.join('、')}ページ目に、枠に収まらない文字があります（表、グラフ、カード、図の中を含む）。「AIによる生成」で整えるか、文字サイズや行間を小さくしてください。`;

 // ロゴやヘッダー、フッターと重なるページ、文字が並びきらないページ。
 function frameMessages(only=()=>true){
  const at=test=>doc.pages.flatMap((p,i)=>!p.locked&&only(i)&&test(p)?[i+1]:[]),messages=[];
  const hits=at(p=>D.frameHits(doc,p,P.visible((p.candidate??p).blocks)).length),long=at(p=>D.frame(doc,p)?.fits===false);
  if(hits.length)messages.push(`${hits.join('、')}ページ目で、ロゴやヘッダー、フッターが本文と重なっています。「AIによる生成」で整えるか、位置を変えてください。`);
  const solid=at(p=>{const side=p.candidate??p;return D.groundHits(doc,p,P.visible(side.blocks),side).length});
  if(solid.length)messages.push(`${solid.join('、')}ページ目で、デザインの枠が中身と重なっています。中身を内側へ動かすか、「AIによる生成」で整えてください。`);
  if(long.length)messages.push(`${long.join('、')}ページ目で、ヘッダーかフッターの文字が長く、重なるか切れています。文字を短くするか、位置を分けてください。`);
  return messages;
 }

 // テーマ設定の画面。項目は theme.js の定義から作る。
 const themeInputs=new Map();
 const setTheme=(f,value,more=()=>{})=>restyle(()=>{H.set(doc.design,f.key,value);more()},()=>f.kind==='color'?colorMessages(doc.design,doc.pages.keys()):[]);
 // 色を変えた後に知らせること。選んだ3色は変えず、文字の側で読めるようにする。only は、見るページ。
 function colorMessages(design,only){
const names=H.colorWarnings(D.colorsOf(design)),colors=D.colorsOf(design),messages=[D.baseAdvice(design)].filter(Boolean),seen=new Set(only);
   if(names.length)messages.push(`${names.join('と')}の色は、背景の上では文字が読みにくいため、文字に使うときだけ読める濃さに変えています。`);
   const own=doc.pages.flatMap((p,i)=>seen.has(i)&&!p.locked&&p.tone&&G.finished(p).some(b=>b.type==='text'&&!b.colorTone&&!M.hex(b.fill,'')&&H.contrast(b.color,colors.bg)<3)?[i+1]:[]);
   if(own.length)messages.push(`${own.join('、')}ページ目に、個別に色を付けた文字で読みにくいものがあります。文字色を直すか、「AIによる生成」で整えてください。`);
   return messages;
 }
 const readLogo=async f=>logoFrom((await readImage(f)).src);
 async function logoFrom(source){
  const img=new Image();img.src=source;await img.decode();
  // 紙面では小さく出すだけなので、縮めてから資料に入れる。固定したページの分も容量を使わないよう、資料に1つだけ置く。
  const k=Math.min(1,600/img.naturalWidth,240/img.naturalHeight),canvas=make('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*k));canvas.height=Math.max(1,Math.round(img.naturalHeight*k));
  canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
  return {src:canvas.toDataURL('image/png'),ratio:M.clamp(img.naturalWidth/img.naturalHeight,.05,50)};
 }
 function buildTheme(){
  const panels={look:'panelLook',text:'panelText',frame:'panelFrame'};
  for(const [tab,panel] of Object.entries(panels)){
   const own=H.fields.filter(f=>f.tab===tab),groups=new Map(),more=make('details'),summary=make('summary');summary.textContent='詳しい設定';more.append(summary);
   for(const f of own){
    const id=(f.detail?'detail:':'')+f.group;
    if(!groups.has(id)){
     const box=make('fieldset','theme'),legend=make('legend'),when=make('p','when');legend.textContent=f.group;when.textContent=f.now?'すぐに全ページへ反映':'次のAI生成・修正で反映';
     box.append(legend,when);groups.set(id,box);(f.detail?more:$(panel)).append(box);
    }
    groups.get(id).append(themeInput(f));
   }
   if(more.children.length>1)$(panel).append(more);
  }
  for(const [k,text] of [['色','面積の目安は、ベース70%、メイン25%、アクセント5%です。文字、淡い面、罫線、グラフの色は、この3色から読みやすい濃さに計算します。「ベース」は、共通デザインの色を使うページに反映します。取り込んだPPTXや以前の資料の色は変わりません。'],['ヘッダー・フッター','表紙は、種類が「タイトル（表紙）」のページです。そのページがない資料では、種類を選んでいない1ページ目を表紙とみなします。固定したページは、ページ番号だけが今の番号に変わります。'],['ロゴ','ロゴ、ヘッダー、フッターはアプリが描きます。'],
   ['余白','ヘッダーとフッターの左右の位置は、すぐに変わります。'],['見出し','表題（h1）と見出し（h2）に、アプリが描きます。表紙、面に載せた文字、個別に色を変えた文字には付きません。AIが前に描いた線や帯は、次のAI生成で整います。'],['図形','共通デザインの色を使う面に反映します。紙面の端まで伸ばした帯は変わりません。'],['表とグラフ','「系列の色」は、系列が2つ以上のグラフに使います。選べる色は、色覚の違いがあっても見分けられる組み合わせです。'],
   ['言語','AIが書く文章だけに効きます。アプリの画面、資料名、ヘッダーとフッターの文字は変わりません。'],['表記のルール','表、グラフ、ヘッダーの日付は、アプリがすぐにこの書き方で表示します。入力した値は変わりません。']]){
   const box=[...document.querySelectorAll('fieldset.theme')].find(b=>b.firstChild.textContent===k),hint=make('p','hint');hint.textContent=text;box.append(hint);
  }
 }
 function themeInput(f){
  const label=make('label'),id='theme-'+f.key;label.append(f.label);
  const el=make(f.type==='choice'?'select':f.type==='textarea'?'textarea':'input');el.id=id;if(f.type==='textarea')el.rows=2;
  if(f.type==='choice')for(const o of [{id:'',label:f.auto??(f.now?'デザインに合わせる':'AIに任せる')},...f.options]){const x=make('option');x.value=o.id;x.textContent=o.label;el.append(x)}
  if(f.type==='boolean')el.type='checkbox';
  if(f.type==='color')el.type='color';
  if(f.type==='text'||f.type==='textarea'){el.maxLength=H.limitOf(f);el.placeholder=f.now?'':'AIに任せる'}
  if(f.type==='date')el.placeholder='2027年4月1日';
  if(f.suggest){const list=make('datalist');list.id=id+'-list';for(const s of f.suggest){const o=make('option');o.value=s;list.append(o)}el.setAttribute('list',list.id);label.append(list)}
  let show=()=>{};
  if(f.type==='logo'){
   const button=make('span','btn'),remove=make('button'),preview=make('img');button.textContent='画像を選ぶ';el.type='file';el.accept='image/png,image/jpeg,image/gif,image/webp';
   remove.type='button';remove.textContent='外す';remove.onclick=e=>{e.preventDefault();restyle(()=>{H.set(doc.design,'logo');M.withAssets(doc,doc.assets)})};preview.alt='';preview.className='logo-preview';
   label.append(preview,button,el);const box=make('div','logo-field');box.append(label,remove);
   el.addEventListener('change',async()=>{
    const file=el.files[0];el.value='';if(!file)return;
    try{const {src,ratio}=await readLogo(file),logo='logo-'+M.id().slice(0,13);restyle(()=>{H.set(doc.design,'logo',{id:logo,ratio});M.withAssets(doc,{...doc.assets,[logo]:src})})}
    catch(error){notify(error instanceof Error&&error.name==='Error'?error.message:'画像を読み込めませんでした。',true)}
   });
   show=()=>{const src=doc.assets?.[doc.design.theme?.logo?.id];preview.hidden=!src;if(src)preview.src=src;remove.hidden=!src};
   themeInputs.set(f.key,show);return box;
  }
  label.append(el);
  if(f.type==='color'){
   const reset=make('button');reset.type='button';reset.textContent='戻す';reset.setAttribute('aria-label',f.label+'をデザインの色に戻す');reset.onclick=e=>{e.preventDefault();setTheme(f)};label.append(reset);label.className='color-row';
   show=()=>{el.value=doc.design.theme?.[f.key]??D.colorsOf(doc.design)[f.tone]??D.colorsOf(doc.design).accent;reset.disabled=!doc.design.theme?.[f.key]};
  }else if(f.type==='boolean')show=()=>el.checked=doc.design.theme?.[f.key]===true;
  else if(f.type==='date')show=()=>{const v=doc.design.theme?.[f.key];el.value=v?T.showDate(v):''};
  else show=()=>el.value=doc.design.theme?.[f.key]??'';
  el.addEventListener('change',()=>{
   let value=f.type==='boolean'?el.checked||undefined:el.value.trim()||undefined;
   if(f.type==='date'&&value){value=T.parseDate(value);if(!value){notify('日付は「2027年4月」や「2027年4月1日」のように入力してください。元の値に戻しました。',true);show();return}}
   if(value!==doc.design.theme?.[f.key])setTheme(f,value);
  });
  themeInputs.set(f.key,show);return label;
 }
 const renderTheme=()=>{for(const show of themeInputs.values())show()};

 // AIによる生成
 let busy=null;
 const css=fetch('/style.css').then(r=>r.ok?r.text():'').catch(()=>'');
 // 指示を重ねたページの画像。作れないときは、座標の情報だけで生成する。
 async function snapshot(p){
  const {width,height}=doc;
  try{
   const canvas=make('canvas');canvas.width=width;canvas.height=height;canvas.getContext('2d').drawImage(await picture(sheetEl(p,[...G.finished(p),...G.pending(p)])),0,0);
   return canvas.toDataURL('image/png');
  }catch{return null}
 }
 // 紙面を、文字ごと1枚の画像にする。
 async function picture(paper,width=doc.width,height=doc.height){
  // 待つ間に doc は元に戻る（inDoc）ので、大きさは先に読む。
  const {width:w,height:h}=doc,style=make('style');style.textContent=(await css).split('@media')[0];
  const rootEl=make('div');rootEl.append(style,paper);
  const svg=`<svg xmlns="${SVG}" width="${width}" height="${height}" viewBox="0 0 ${w} ${h}"><foreignObject width="${w}" height="${h}">${new XMLSerializer().serializeToString(rootEl)}</foreignObject></svg>`;
  const img=new Image();img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);await img.decode();return img;
 }
 // 縮小図に使う画像。大きな写真は、先に小さくしておく。
 const smallImages=new Map();
 async function smallImage(src){
  if(src.length<40000)return src;
  if(!smallImages.has(src)){
   const img=new Image();img.src=src;await img.decode();const k=Math.min(1,160/img.naturalWidth,160/img.naturalHeight),canvas=make('canvas');
   canvas.width=Math.max(1,Math.round(img.naturalWidth*k));canvas.height=Math.max(1,Math.round(img.naturalHeight*k));canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
   if(smallImages.size>=200)smallImages.clear();smallImages.set(src,canvas.toDataURL());
  }
  return smallImages.get(src);
 }
 async function thumbImage(p,width,height){
  try{const paper=sheetEl(p,G.finished(p));for(const img of paper.querySelectorAll('img'))img.src=await smallImage(img.src);return await picture(paper,width,height)}catch{return null}
 }
 async function post(place,body,signal,provider,spent){
  let r;
  try{r=await fetch('/api/ai/'+place,{method:'POST',headers:{'Content-Type':'application/json',...(provider==='codex'?{}:{'X-AI-Provider':provider})},body,signal})}
  catch(e){if(signal.aborted)throw e;throw Object.assign(Error('アプリのサーバーに接続できません。起動しているか確認してください。'),{stop:true})}
  const result=await r.json().catch(()=>({}));
  if(Number.isFinite(result.cost))spent.push(result.cost);
  if(!r.ok)throw Object.assign(Error(result.error||'AIの処理に失敗しました。'),{stop:['unavailable','limit','login','changed','busy','prepare'].includes(result.code),connect:['unavailable','login','changed'].includes(result.code)});
  return result;
 }
 // 書いた指示のうち、設定の変更で済むものを案にする。全ページの修正でも1回だけ聞くので、資料全体の設定は1つに決まる。なければ null。
 // track は、ブロック配置（layout）かスライドのデザイン（design）。サーバーは、その系統の道具だけをAIに渡す。
 async function requestSettings(targets,mode,track,signal,provider,spent){
  const part=mode==='range'?G.range(doc,doc.pages[targets[0]]).targets:null,result=await post('settings',JSON.stringify(V.request(doc,targets,mode,track,part)),signal,provider,spent);
  if(!result.steps?.length&&!result.unable?.length)return null;
  const assets={},steps=[];
  for(const s of result.steps){
   const at=['document','look'].includes(s.kind)&&s.key==='logo'&&typeof s.value==='string'?/^p(\d+)b(\d+)$/.exec(s.value):null;if(!at){steps.push(s);continue}
   const {src,ratio}=await logoFrom(doc.pages[at[1]-1].blocks[at[2]-1].src),id='logo-'+M.id().slice(0,13);assets[id]=src;steps.push({...s,value:{id,ratio}});
  }
  return {pages:targets.map(i=>i+1),steps,unable:result.unable,layout:result.layout,...(Object.keys(assets).length?{assets}:{})};
 }
 // base は、設定の変更案を当てた資料の写し。なければ今の資料。i はその中の番号。
 async function requestPage(base,i,mode,signal,provider,spent,applied,share){
  const ratios=new Map(await Promise.all(G.finished(base.pages[i]).filter(b=>b.type==='image').map(async b=>{const img=new Image();img.src=b.src;try{await img.decode();return [b.id,img.naturalWidth/img.naturalHeight]}catch{return [b.id,b.w/b.h]}})));
  const body=JSON.stringify({...G.request(base,i,mode,b=>ratios.get(b.id)||b.w/b.h,applied),...(share?{spent:share}:{}),snapshot:await inDoc(base,()=>snapshot(base.pages[i]))});
  const result=await post('page',body,signal,provider,spent);
  return G.propose(result,base,i,mode,blocks=>inDoc(base,()=>textHeights(blocks,base.pages[i])),applied);
 }
 // 使っていたボタンが消えたり、押せなくなったりしたときに、次に使う所へ移る。キーボードで続けられるようにするため。
 function backTo(from){
  const now=document.activeElement;if(now&&now!==document.body&&now.checkVisibility())return;
  if(from?.isConnected&&from!==document.body&&!from.disabled&&from.checkVisibility())from.focus();else $(page().candidate||doc.settingPlan?'reviewHead':'askHead').focus({preventScroll:true});
 }
 function setBusy(next){
  busy=next;$('busy').hidden=!busy;
  for(const el of document.querySelectorAll('header,main'))el.inert=Boolean(busy);
  if(busy)$('cancelAi').focus();
 }
 // run は、どちらの系統を実行するか。both は、ブロック配置、スライドのデザインの順に行う。片方が失敗しても、もう片方の案は残す。
 async function generate(targets,mode,redo=false,run='both'){
  if(busy||drag)return;
  // デザインのない古い資料では、紙面を作れない。デザインは、「設定」か「デザインへの指示」で選べる。
  const plainPage=(d,i)=>!D.designs[D.of(d,d.pages[i]).template].colors,choose='先に、「設定」か「デザインへの指示」でデザインを選んでください。',toDesign=()=>{showSettings(true);showSetting('setLook');$('designTemplate').focus()};
  // 全ページの案のうち1ページだけをやり直すときは、設定の案を残し、その上で紙面だけを作り直す。
  const old=redo?doc.settingPlan:null,keep=old?.mode==='all'&&targets.length===1&&doc.pages[targets[0]].candidate?old:null;
  if(mode==='range'||keep)run='layout';
  if(doc.settingPlan&&!redo){notify('先に、設定の変更案を「採用」するか「元のままにする」を選んでください。',true);return}
  const open=targets.filter(i=>!doc.pages[i].locked&&(redo||!doc.pages[i].candidate));
  if(!open.length){notify(targets.some(i=>doc.pages[i].candidate)?'先に、修正案を「採用」するか「元のままにする」を選んでください。':'ページが固定されています。「固定を外す」を押すと、AIで生成できます。',true);return}
  if(mode==='range'){
   const part=G.range(doc,doc.pages[open[0]]);
   if(!part.outlines){notify('先に、直したい部分を指示ペンか図形の指示で囲んでください。',true);return}
   if(!part.targets.length){notify('囲みの中に、直せる要素がありません。囲みの位置を確かめてください。',true);return}
  }
  const styled=run==='layout'?[]:open.filter(i=>V.ask(doc.pages[i],'design'));
  if(run==='design'&&!styled.length){notify(mode==='all'?'「デザインへの指示」を書いたページがありません。変えたいことを書いてから、もう一度実行してください。':'先に、「デザインへの指示」に変えたいことを書いてください。',true);if(mode!=='all'){seeAsk('design');$('askDesign').focus()}return}
  // 1ページの両方の実行で、配置への指示がなければ、できている紙面は作り直さず、デザインだけを変える。
  const needless=i=>run==='both'&&mode==='page'&&styled.length>0&&!G.asked(doc.pages[i]).length&&G.finished(doc.pages[i]).length>0;
  const work=run==='design'?[]:open.filter(i=>!needless(i)&&(G.hasWork(doc.pages[i])||(mode!=='range'&&doc.pages[i].slideType&&!T.ready(doc.pages[i].slideType))));
  if(!work.length&&!styled.length){notify(mode!=='range'&&open.some(i=>doc.pages[i].slideType)?'先に、「内容を入力」で入力するか、「ブロック配置への指示」の欄か紙面に指示を書いてください。':'先に、「ブロック配置への指示」の欄か紙面に指示を書いてください。',true);return}
  const from=document.activeElement;
  const started=Date.now(),source=doc,controller=new AbortController(),results=new Map(),errors=new Map();
  // 明らかに足りないページは、利用枠を使わずに知らせる。言葉の指示があるページは、設定だけの指示かもしれないので、読み分けてから確かめる。
  const asked=keep?[]:work.filter(i=>V.asked(doc.pages[i],'layout')),lacks=(d,i,at=i)=>{const short=mode==='range'?null:G.shortage(d.pages[at]);if(short)errors.set(i,short);else if(plainPage(d,at))errors.set(i,choose)};
  for(const i of work)if(!asked.includes(i))lacks(doc,i);
  if(work.length&&errors.size===work.length&&!styled.length){report({mode,run,work,results,errors});if([...errors.values()].includes(choose))toDesign();return}
  // 途中で選び直されても、この生成は始めたときのAIだけを使う。違っていれば、サーバーが止める。
  const {chosen:provider,limit,settings:small}=connection.state,spent=[],extra=[],count=work.length-errors.size;
  if(provider==='claude'&&mode==='all'&&!confirm(count?`Claudeで${count}ページを生成しますか？\n\n使った分の料金がかかります。上限は1ページ約${connection.money(limit)}、${count}ページで約${connection.money(limit*count)}です（${styled.length?'デザインの変更も含みます。':''}最後の返答の分だけ、少し超えることがあります）。`:`Claudeで、デザインの変更案を作りますか？\n\n使った分の料金がかかります。上限は約${connection.money(small)}です（最後の返答の分だけ、少し超えることがあります）。`)){notify('生成しませんでした。元の内容は変わっていません。');return}
  let cancelled=false,stopped=null,connect=false,layoutPlan=keep,designPlan=null,designError=null,stage=asked.length?'read':'page';
  const progress=()=>{
   const where=stage==='design'?'デザインの変更案を作成中…':stage==='read'&&mode==='all'?'全ページの指示を読み分けています…':mode==='all'?`全ページを修正中… ${results.size+errors.size} / ${work.length}ページ`:`${open[0]+1}ページ目${mode==='range'?'の範囲を修正':'を生成'}中…`;
   $('busyText').textContent=`${where}（${Math.floor((Date.now()-started)/1000)}秒）`;
  };
  if(!work.length)stage='design';
  notify();progress();const timer=setInterval(progress,1000);
  setBusy({cancel(){cancelled=true;controller.abort()}});
  let queue=[],base=doc,origins=null,applied=[],share=0,readFailed=false;
  const fail=(e,list)=>{for(const i of list)errors.set(i,e.message);if(e.stop)stopped=e.message;connect||=Boolean(e.connect)};
  // 設定の案を当てた写しを作り、紙面も作り直すページを決める。設定だけの指示なら、本文と配置には触れない。
  const prepare=()=>{
   queue=work.filter(i=>!errors.has(i));if(!layoutPlan){for(const i of asked)lacks(doc,i);queue=queue.filter(i=>!errors.has(i));return}
   const r=V.apply(doc,layoutPlan,{work:true}),at=i=>r.origins.indexOf(i);base=r.doc;origins=r.origins;applied=r.lines.filter(l=>layoutPlan.layout.includes(l.note)).map(l=>`${l.page?l.page+'ページ目の':'資料全体の'}${l.block?l.block+'の':''}${l.label}：${[l.from,l.to].filter(Boolean).join(' → ')}`);
   queue=queue.filter(i=>at(i)>=0&&G.hasWork(base.pages[at(i)])&&(keep||layoutPlan.layout.length||!G.finished(base.pages[at(i)]).length));
   for(const i of queue)lacks(base,i,at(i));queue=queue.filter(i=>!errors.has(i));
  };
  // 今の値と同じ変更しかなければ、案にしないで知らせる。
  const useful=(next,track)=>{if(!next?.steps.length)return next;const r=V.apply(doc,{...next,tracks:[track]});return r.lines.length?next:{...next,steps:[],unable:[...next.unable,...(r.failed.length?r.failed.map(f=>({what:f.what,reason:f.reason+'変えませんでした'})):[{what:'指示の設定は、もうその値になっています',reason:''}])]}};
  const worker=async()=>{
   while(queue.length&&!cancelled&&!stopped){
    const i=queue.shift();
    try{results.set(i,await requestPage(base,origins?origins.indexOf(i):i,mode,controller.signal,provider,spent,applied,share))}
    catch(e){if(cancelled)return;fail(e,[i])}
    progress();
   }
  };
  try{
   if(asked.length)try{layoutPlan=useful(await requestSettings(asked,mode,'layout',controller.signal,provider,extra),'layout')}catch(e){if(!cancelled){readFailed=true;fail(e,work.filter(i=>!errors.has(i)))}}
   // 1ページの上限を超えないよう、読み分けで使った分と、この後のデザインの分を、先に引いておく。
   stage='page';if(count>0)share=((extra[0]??0)+(styled.length&&provider==='claude'?small:0))/count;
   if(work.length&&!cancelled&&!stopped){prepare();progress();await Promise.all(Array.from({length:Math.min(3,work.length)},worker))}
   if(styled.length&&!cancelled){
    stage='design';progress();
    if(stopped)designError=stopped;
    else try{designPlan=useful(await requestSettings(styled,mode,'design',controller.signal,provider,extra),'design')}catch(e){if(!cancelled){designError=e.message;connect||=Boolean(e.connect)}}
   }
  }
  finally{clearInterval(timer);setBusy(null);backTo(from)}
  if(cancelled||doc!==source){notify('生成を中止しました。元の内容は変わっていません。'+(provider==='claude'?'中止するまでに使った分の料金は、かかることがあります。':''));return}
  // 足りない情報だけが返ったページ。元の内容は変えない。
  const lacking=new Map([...results].filter(([,r])=>!r.candidate));for(const i of lacking.keys())results.delete(i);
  // やり直しで片方だけが失敗したときは、その系統の前の案を残す。
  const before=track=>{const steps=old&&!keep?old.steps.filter(s=>(s.track??'layout')===track):[];return steps.length?{steps,pages:old.pages,unable:[],layout:track==='layout'?old.layout:[],...(old.assets?{assets:old.assets}:{})}:null};
  const layoutKept=readFailed?before('layout'):layoutPlan,designKept=designError?before('design'):designPlan,parts=[['layout',layoutKept,work.length>0&&!readFailed],['design',designKept,styled.length>0&&!designError]].filter(([,p])=>p);
  const steps=parts.flatMap(([track,p])=>p.steps.map(s=>s.track||p===old?s:{...s,track})),unable=parts.flatMap(([,p])=>p.unable);
  const made=keep??(!parts.length?null:{mode,run,page:targets[0],pages:[...new Set(parts.flatMap(([,p])=>p.pages))].sort((a,b)=>a-b),steps,unable,layout:layoutKept?.layout??[],tracks:parts.filter(([,p,ok])=>ok||p.steps.length).map(([t])=>t),...(parts.some(([,p])=>p.assets)?{assets:Object.assign({},...parts.map(([,p])=>p.assets))}:{})});
  const kept=made?.steps.length?made:null,read=work.length>0&&(!errors.size||layoutPlan);
  if(results.size||kept)change(()=>{
   sel=null;if(old&&!keep&&read)for(const i of work)delete doc.pages[i].candidate;
   if(kept)doc.settingPlan=kept;else delete doc.settingPlan;
   for(const [i,r] of results)doc.pages[i].candidate=r.candidate;if(designPlan?.steps.length)refit([...results.keys()]);
   if(results.size&&!page().candidate&&!kept)pi=Math.min(...results.keys());
  });
  backTo(from);
  report({mode,run,work:layoutPlan&&!keep?work.filter(i=>results.has(i)||errors.has(i)||lacking.has(i)):work,results,errors,stopped,lacking,paid:provider==='claude'?{spent,extra,count:results.size+lacking.size}:null,plan:keep?null:made,designError,styled,tried:work.length>0});
  if(connect)guideToConnection();else if([...errors.values()].includes(choose)&&!designPlan?.steps.length)toDesign();
 }
 // デザインの案で文字や行間が大きくなるときに、できたばかりの紙面の案の枠を、新しい大きさに合わせて広げる。
 function refit(list){
  const r=planned();if(!r)return;
  for(const i of list){
   const at=r.origins.indexOf(i),p=r.doc.pages[at],c=p?.candidate,own=doc.pages[i].candidate;if(!c)continue;
   const foot=D.frame(r.doc,p)?.bottom??0,next=inDoc(r.doc,()=>G.reflow(c.blocks,textHeights(c.blocks,p),r.doc.height-foot));
   if(next.length===own.blocks.length)next.forEach((b,k)=>{for(const key of ['x','y','w','h'])own.blocks[k][key]=b[key]});
  }
 }
 function report({mode,run,work,results,errors,stopped=null,lacking=new Map(),paid=null,plan=null,designError=null,styled=[],tried=true}){
  const messages=[],failed=work.filter(i=>!results.has(i)&&!lacking.has(i)).map(i=>i+1),both=tried&&styled.length>0,sheet=mode==='all'&&work.length>1?`${results.size}ページの修正案`:`${work[0]+1}ページ目の修正案`;
  const layoutSteps=plan?.steps.some(s=>s.track!=='design'),designSteps=plan?.steps.some(s=>s.track==='design'),what=layoutSteps||!designSteps?'設定の変更案':'デザインの変更案';
  if(plan?.steps.length)messages.push(`${what}ができました。`+(results.size?'紙面の修正案と一緒に採用します。':`${plan.layout.length||errors.size||!layoutSteps&&tried?'':layoutSteps?plan.steps.some(s=>s.kind==='layout')?'変えるのは置く場所で、文章と画像は変えていません。':'設定だけの指示なので、本文と配置は変えていません。':run==='both'&&mode==='page'&&!tried?'配置への指示がないので、本文と配置は変えていません。':'本文と配置は変えていません。'}見比べて選んでください。採用するまで、元の内容は変わりません。`));
  else if(plan&&!results.size&&!designError)messages.push('変えられる設定がありませんでした。元の内容は変わっていません。');
  if(plan&&!plan.steps.length)messages.push(...plan.unable.map(u=>'・'+[u.what,u.reason].filter(Boolean).join(' — ')));
  if(results.size)messages.push(`${sheet}ができました。見比べて選んでください。`+(plan?.steps.length?'':'採用するまで、元の内容は変わりません。'));
  // 設定と紙面の両方の案は、1行で知らせる。行が増えると、見比べる紙面が小さくなる。
  if(plan?.steps.length&&results.size)messages.splice(0,2,messages.slice(0,2).join(''));
  // 両方を頼んで片方だけができなかったときは、どちらが失敗したかを、系統の名前で知らせる。
  const reasons=stopped??[...new Set(errors.values())].join(' '),left=ok=>ok?'できた案は残しています。':'元の内容は変わっていません。';
  if(failed.length)messages.push(both?`「ブロック配置」は、${failed.join('、')}ページ目で失敗しました。${left(results.size||designSteps)}${reasons}`:`${failed.join('、')}ページ目は${mode==='all'?'修正':'生成'}できませんでした。元の内容は変わっていません。${reasons}`);
  if(designError)messages.push(both?`「スライドのデザイン」は${stopped?'実行しませんでした':'失敗しました'}。${left(results.size||layoutSteps)}${stopped&&failed.length?'':designError}${stopped?'':'採用した後、「デザインだけ実行」でもう一度試せます。'}`:`デザインの変更案を作れませんでした。元の内容は変わっていません。${designError}`);
  for(const [i,r] of lacking)messages.push(`${i+1}ページ目は、情報が足りないため作りませんでした。元の内容は変わっていません。\n${r.missing.map(m=>`・${[m.what,m.reason].filter(Boolean).join(' — ')}`).join('\n')}`);
  const dropped=[...results].filter(([,r])=>r.dropped).map(([i])=>i+1);
  if(dropped.length)messages.push(`${dropped.join('、')}ページ目で、画像、手描き、表、グラフのどれかが外されました。意図と違うときは「やり直し」を使ってください。`);
  const covered=[...results].filter(([,r])=>r.covered).map(([i])=>i+1);
  if(covered.length)messages.push(`${covered.join('、')}ページ目で、手描きに文字や図の枠が重なっています。読みにくいときは、採用した後に動かすか、「やり直し」を使ってください。`);
  // 設定の案があるときは、比較画面の一覧が、収まらないページを知らせる。
  if(!doc.settingPlan){const over=overflowing().filter(n=>results.has(n-1));if(over.length)messages.push(overflowMessage(over));messages.push(...frameMessages(i=>results.has(i)))}
  if(paid?.spent.length||paid?.extra?.length){const total=[...paid.spent,...paid.extra].reduce((a,b)=>a+b,0);messages.push(`今回の費用の目安: 約${connection.money(total)}${paid.spent.length<paid.count?'（分かった分だけ）':''}。実際の請求は、Claude Consoleで確かめてください。`)}
  else if(paid&&results.size)messages.push('今回の費用は確かめられませんでした。Claude Consoleで確かめてください。');
  notify(messages.join('\n'),failed.length+lacking.size>0||Boolean(designError)||Boolean(plan&&!plan.steps.length&&!results.size));
 }
 on('generate',()=>generate([pi],'page'));
 on('generateLayout',()=>generate([pi],'page',false,'layout'));on('generateDesign',()=>generate([pi],'page',false,'design'));
 on('generateRange',()=>generate([pi],'range'));
 on('generateAll',()=>generate(doc.pages.map((_,i)=>i),'all',false,$('allTrack').value));
 on('cancelAi',()=>busy?.cancel());
 // 前後比較
 const nextWaiting=()=>{const i=doc.pages.findIndex((p,n)=>n>pi&&p.candidate);const j=i<0?doc.pages.findIndex(p=>p.candidate):i;if(j>=0)pi=j};
 function notifyAdopted(adopted,message){const over=overflowing().filter(n=>adopted.includes(n));notify([message,...(over.length?[overflowMessage(over)]:[])].join('\n'))}
 // 設定の案と紙面の案を、1回の履歴で反映する。全ページの案は、設定と一緒に、選んだページの紙面から採用できる。
 function adoptPlan(all){
  const plan=doc.settingPlan,source=doc,r=planned(),danger=V.dangers(r);
  if(danger.length&&!confirm(`次の変更も採用しますか？\n\n${danger.join('\n')}\n\n採用した後も、「元に戻す」1回で戻せます。`))return;
  const mine=i=>all||(plan.mode==='all'?i===pi:true),done=[];
  change(()=>{
   doc=r.doc;r.origins.forEach((from,i)=>{const p=doc.pages[i];if(from===null||!p.candidate||!mine(from))return;
    const q=source.pages[from];G.adopt(p);p.before={title:q.title,background:q.background,blocks:M.copy(q.blocks),...(q.tone?{tone:q.tone}:{})};done.push(i+1)});
   const here=r.origins.indexOf(pi);pi=here<0?Math.min(pi,doc.pages.length-1):here;sel=null;if(done.length&&!page().candidate)nextWaiting();
   notifyAdopted(done.length?done:r.affected.map(i=>i+1),`設定の変更${done.length?`と、${done.join('、')}ページ目の修正案`:''}を採用しました。「元に戻す」1回で戻せます。`);
  });
 }
 on('adopt',()=>{if(doc.settingPlan)adoptPlan(false);else if(page().candidate)change(()=>{const n=pi+1;G.adopt(page());nextWaiting();notifyAdopted([n],`${n}ページ目の修正案を採用しました。`)});backTo()});
 on('dropPlan',()=>{change(()=>{delete doc.settingPlan;notify('設定の変更だけをやめました。紙面の修正案は残っています。')});backTo()});
 on('adoptAll',()=>{if(doc.settingPlan)adoptPlan(true);else change(()=>{const waiting=doc.pages.flatMap((p,i)=>p.candidate?[i+1]:[]);waiting.forEach(n=>G.adopt(doc.pages[n-1]));notifyAdopted(waiting,`${waiting.length}ページの修正案を採用しました。`)});backTo()});
 on('redoAi',()=>{const plan=doc.settingPlan;if(plan&&!(plan.mode==='all'&&page().candidate))generate(plan.mode==='all'?doc.pages.map((_,i)=>i):[plan.page],plan.mode,true,plan.run??(plan.steps.some(s=>s.track!=='design')||doc.pages.some(p=>p.candidate)?'layout':'design'));else if(page().candidate)generate([pi],page().candidate.mode,true,'layout')});
 // 設定の案は、紙面の案を残したまま「設定の変更だけやめる」でもやめられる。
 on('discard',()=>{
  const plan=doc.settingPlan;
  if(plan&&(plan.mode!=='all'||!page().candidate||doc.pages.filter(p=>p.candidate).length<2)){change(()=>{delete doc.settingPlan;if(plan.mode!=='all')delete doc.pages[plan.page]?.candidate;delete page().candidate;notify('設定の変更をやめ、元のままにしました。')});backTo();return}
  if(page().candidate)change(()=>{const n=pi+1;delete page().candidate;nextWaiting();notify(`${n}ページ目は元のままにしました。`)});backTo()});
 on('lock',()=>{if(!page().candidate)change(()=>{const p=page();if(p.locked){D.unlock(p);notify('固定を外しました。共通デザインが、このページにも反映されます。')}else{D.lock(doc,p);notify('ページを固定しました。AIの修正と共通デザインの変更は、このページに反映されません。')}})});
 const canRevert=p=>p.before&&!p.locked&&!p.candidate&&!doc.settingPlan;
 on('revert',()=>{if(canRevert(page()))change(()=>{G.revert(page());sel=null;notify('このページを生成前に戻しました。')})});
 on('revertAll',()=>change(()=>{for(const p of doc.pages)if(canRevert(p))G.revert(p);sel=null;notify('全ページを生成前に戻しました。')}));
 function buildPrinter(){
  let css=$('pageFormat');if(!css){css=make('style');css.id='pageFormat';document.head.append(css)}
  css.textContent=`@page { size: ${doc.width}px ${doc.height}px; margin: 0; }`;
  $('printer').replaceChildren(...doc.pages.map(p=>{
   return sheetEl(p,G.finished(p));
  }));
 }
 // PPTXで保存。採用していない修正案の扱いと、知らせ方は、PDFと同じにする。
 let exporting=false;
 on('savePptx',async()=>{
  if(exporting)return;exporting=true;$('savePptx').disabled=true;const n=doc.pages.length;
  // 書き出しの途中で資料を直しても、混ざらないように、押した時点の内容を使う。
  const copy=M.copy(doc),warn=copy.settingPlan||copy.pages.some(p=>p.candidate)?'まだ採用していない修正案があります。そのページは、修正前の内容がPPTXに出ます。':'';
  try{
   const bytes=await PdfPptxExport.build({doc:copy,sheet:p=>inDoc(copy,()=>sheetEl(p,G.finished(p))),blocksOf:p=>P.visible(G.finished(p)),progress:(i,all)=>{notify(`PPTXを書き出し中…（${i} / ${all}ページ）`);return new Promise(ok=>setTimeout(ok))}});
   const url=URL.createObjectURL(new Blob([bytes],{type:PdfPptxExport.type})),a=make('a');a.href=url;a.download=fileName()+'.pptx';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
   notify([`PPTXを保存しました（${n}ページ）。文字の折り返しは、PowerPointで少し変わることがあります。`,copy.pages.some(p=>D.ground(copy,p,P.visible(G.finished(p))))?'デザインの背景は、スライドの後ろに固定しました（直すときは、PowerPointの「スライドマスター」）。このPPTXをこのアプリで開き直すと、背景は付きません。続きを直すときは「JSONを保存」も使ってください。':'',warn].filter(Boolean).join('\n'),Boolean(warn));
  }catch(error){console.error(error);notify(`PPTXを保存できませんでした。資料は変わっていません。もう一度試すか、PDFで保存してください。（${error instanceof Error?error.message:'原因不明'}）`,true)}
  finally{exporting=false;$('savePptx').disabled=false}
 });
 on('print',()=>{if(doc.settingPlan||doc.pages.some(p=>p.candidate))notify('まだ採用していない修正案があります。そのページは、修正前の内容がPDFに出ます。',true);else if(!notifyCut()){const clash=frameMessages();if(clash.length)notify(clash.join('\n'),true)}buildPrinter();window.print()});window.addEventListener('beforeprint',buildPrinter);
 // 窓の大きさ、知らせの行、左右の幅が変わったら、紙面を合わせ直す。
 new ResizeObserver(()=>{if(!drag&&fitted!==fits())renderStage()}).observe($('work'));
 window.addEventListener('keydown',e=>{
  // 文字の入力中、日本語の変換中、フォームやダイアログの操作中は、資料を変えない。
  const at=e.target,list=at.matches('#layers,#noteLayers');
  // Escキーは移動に戻す。書きかけの線は捨てる。文字の入力中だけは、入力を優先する。
  if(e.key==='Escape'&&tool!=='move'&&!e.isComposing&&!busy&&!document.querySelector('dialog[open]')&&!at.matches('textarea,input:not([type=color],[type=checkbox])')){if(drag)end({pointerId:drag.pointer},true);setTool('move');return}
  if((at.matches('input,select,textarea')&&!list)||e.isComposing||drag||busy||document.querySelector('dialog[open]'))return;
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?stepForward():stepBack()}
  if(e.key==='Delete'&&selected()&&(list||at===document.body||at.closest('#work,#toolbar,#noteTools,#arrange,#arrangeMore,#styleTools,#inspector'))){e.preventDefault();$('delete').click()}
  if(!selected()||!(at===document.body||at.closest('#work,#toolbar,#noteTools,#arrange,#arrangeMore,#styleTools')))return;
  if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&!e.altKey&&e.key.toLowerCase()==='d'){e.preventDefault();duplicate();return}
  const step={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
  if(step&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!page().candidate){e.preventDefault();nudge(...step.map(n=>n*(e.shiftKey?10:1)))}
 });
 // 矢印キーの微調整。続けて押した分は、1回の操作として戻せる。
 let nudged={};
 function nudge(dx,dy){
  const all=picked().filter(b=>!b.pin),ids=all.map(b=>b.id).join();if(!all.length)return;
  if(nudged.edits!==edits||nudged.ids!==ids||Date.now()-nudged.at>1000)remember();
  const box=A.union(all.map(A.bounds)),x=box.x+dx<8-box.w||box.x+dx>doc.width-8?0:dx,y=box.y+dy<8-box.h||box.y+dy>doc.height-8?0:dy;
  for(const b of all){b.x+=x;b.y+=y}nudged={edits,ids,at:Date.now()};autosave();render();
 }
 window.addEventListener('beforeunload',e=>{if(!leave())e.preventDefault()});
 window.addEventListener('pagehide',leave);
 window.addEventListener('pageshow',e=>{if(e.persisted)store.check()});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)store.flush();else store.check()});
 // 復元が終わるまでは操作を受け付けず、空の資料を見せない。
 const parts=document.querySelectorAll('header,main');for(const el of parts){el.inert=true;el.classList.add('starting')}
 PdfPanels.menus();buildTheme();connection.load();
 const ready=restore().catch(()=>{restoreFailed=true;store.pause();notify('自動保存を利用できません。閉じる前に「JSONを保存」を使ってください。',true)}).then(()=>{
  for(const el of parts){el.inert=false;el.classList.remove('starting')}
  render();reopenDraft();document.documentElement.dataset.ready='true';
  if(untouched&&!document.querySelector('dialog[open]'))welcome();
 });
})();
