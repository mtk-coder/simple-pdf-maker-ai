// 手描きペンで書いた字や絵が、描いたままPDFに残り、まとまりとして扱え、AIの生成でも消えないことを、実際の画面で確かめる。
// 場面の名前（writing、pens、limits、output、ai）を付けると、分けて走らせられる。
const assert=require('node:assert/strict'),path=require('node:path');
const run=require('./browser-helper.cjs'),M=require('../public/model.js');

const text=(y,value,more={})=>({type:'text',x:64,y,w:280,h:60,text:value,font:20,color:'#1b2634',fill:'transparent',level:'h3',colorTone:'text',...more});
const sizes={h1:28,h2:24,h3:20,h4:16,h5:13};
const page=(title,more={})=>({title,background:'#ffffff',tone:'bg',blocks:[text(60,title+'の本文')],...more});
const doc=(pages=[page('一'),page('二',{method:'tools'}),page('三',{slideType:'message.bullets'})])=>({version:1,title:'架空の資料',width:794,height:1123,design:{template:'business',font:'gothic',line:'normal',sizes},pages});
const plain=v=>JSON.parse(JSON.stringify(v,(k,x)=>k==='id'?undefined:x));
const hand=(strokes,more={})=>({...M.fromHand(strokes,'#1b2634',4),colorTone:'text',...more});
const walk=p=>p.slice(1).flatMap((b,i)=>Array.from({length:10},(_,k)=>[p[i][0]+(b[0]-p[i][0])*k/10,p[i][1]+(b[1]-p[i][1])*k/10])).concat([p.at(-1)]);
// 「い」「i」「。」のような、細かい線と点。1字は30pxほど。
const I=(x,y)=>[[[x,y+10],[x+1,y+28]],[[x,y]]],KANA=(x,y)=>[[[x,y],[x+1,y+16],[x+6,y+22],[x+9,y+16]],[[x+20,y+2],[x+26,y+14]]];

const scenes={
 // 書く、まとまり、元に戻す、選ぶ、動かす、分ける、整える。
 async writing({tab,drawn,stroke,tap,at,undo,redo,button,load,saved,shot,pressed}){
  const counts=async()=>(await drawn()).map(b=>(b.starts?.length??0)+1);
  await load(doc());await tab.click('#drawHand');assert.deepEqual(await pressed(),['drawHand']);
  for(const s of [...KANA(450,300),...KANA(490,300)])await stroke(s);await stroke(I(540,300)[0]);await tap([540,300]);
  assert.deepEqual(await counts(),[6]);let b=(await drawn())[0];assert.ok(b.hand&&!b.form&&!b.note);assert.equal(b.colorTone,'text');assert.equal(b.points.length-b.starts.at(-1),1,'点も1本として残る');
  assert.equal((await tab.locator('#layers option').allTextContents())[0],'手描き（6本）');assert.equal(await tab.locator('#noteLayers option').count(),0);
  await shot('handpen-writing');
  // 書いている途中は1本ずつ戻り、やり直せる。四角を書いても形は直さない。
  const six=await drawn();await undo();await undo();assert.deepEqual(await counts(),[4]);await redo();await redo();assert.deepEqual(await drawn(),six);assert.ok(await tab.locator('#redo').isDisabled());
  for(let i=0;i<6;i++)await undo();assert.deepEqual(await counts(),[]);for(let i=0;i<6;i++)await redo();assert.deepEqual(await drawn(),six,'最初の1本から全部やり直せる');
  await undo();await stroke(I(560,300)[0]);assert.ok(await tab.locator('#redo').isDisabled());assert.deepEqual(await counts(),[6]);await undo();await stroke([[450,420],[600,420],[600,500],[450,500],[450,422]]);assert.deepEqual(await counts(),[5,1]);assert.ok((await drawn()).every(q=>!q.form));
  // 書き終えると、まとまりが1回で戻る。「次の線から新しいまとまり」で、近くでも分けられる。
  await tab.click('#move');await undo();assert.deepEqual(await counts(),[5]);await undo();assert.deepEqual(await counts(),[]);await redo();assert.deepEqual(await counts(),[5]);
  await tab.click('#drawHand');await stroke([[450,345],[500,346]]);assert.deepEqual(await counts(),[6],'選んでいる手描きに書き足せる');await undo();assert.deepEqual(await counts(),[5]);await button('次の線から新しいまとまり').click();await stroke([[450,345],[500,346]]);assert.deepEqual(await counts(),[5,1]);
  await button('近くの手描きとまとめる').click();assert.deepEqual(await counts(),[6]);await undo();assert.deepEqual(await counts(),[5,1]);
  // 線の上を押して全体を選び、動かす、複製する、消す。どれも1回で戻る。
  await tab.click('#move');await tab.mouse.click(...await at([700,900]));const two=await drawn();await tab.mouse.click(...await at([450,308]));assert.equal(await tab.locator('#stage .selected').getAttribute('data-id'),two[0].id);
  await tab.keyboard.down('Alt');await stroke([[450,308],[480,408]]);await tab.keyboard.up('Alt');b=(await drawn())[0];assert.ok(Math.abs(b.x-two[0].x-30)<=1&&Math.abs(b.y-two[0].y-100)<=1);assert.deepEqual([b.points,b.w,b.starts],[two[0].points,two[0].w,two[0].starts]);await undo();assert.deepEqual(await drawn(),two);
  await tab.keyboard.press('Control+d');assert.equal((await drawn()).length,3);await undo();await tab.locator('#layers').selectOption({index:1});await tab.keyboard.press('Delete');assert.equal((await drawn()).length,1);await undo();assert.deepEqual(await drawn(),two);
  // 囲んで両方を選び、1つにする。線ごとにも分けられる。
  await stroke([[400,250],[640,420]]);assert.match(await tab.locator('#inspector').textContent(),/2個を選択中/);await button('1つのまとまりにする').click();assert.deepEqual(await counts(),[6]);await button('線ごとに分ける').click();assert.deepEqual(await counts(),[1,1,1,1,1,1]);assert.ok((await drawn()).every(q=>q.hand&&!q.form));await undo();await undo();
  // 後から、図形ペンと同じ操作で整えられる。描いたままに戻せば、元と同じ。
  await load(doc());await tab.click('#drawHand');await stroke([[450,420],[600,421],[601,500],[450,500],[450,423]]);const raw=(await drawn())[0];await button('整えた形').click();assert.equal((await drawn())[0].form,'rect');assert.equal(await tab.locator('#stage .drawn path').count(),2);
  await button('描いたまま').click();b=(await drawn())[0];assert.deepEqual([b.points,b.x,b.y,b.w,b.h,b.asDrawn],[raw.points,raw.x,raw.y,raw.w,raw.h,true]);await undo();await undo();assert.deepEqual(await drawn(),[raw]);
  await button('次の線から新しいまとまり').click();await stroke([[200,420],[230,480],[260,430],[290,480]]);await button('整えた形').click();assert.match(await tab.locator('#notice').textContent(),/見分けられませんでした/);assert.ok(!(await drawn())[1].form);
  // Escキーで書きかけを捨てる。固定したページでも書ける。
  const n=(await drawn()).length;await stroke([[450,700],[600,800]],false);await tab.keyboard.press('Escape');await tab.mouse.up();assert.deepEqual(await pressed(),['move']);assert.equal((await drawn()).length,n);
  await tab.click('#lock');await tab.click('#drawHand');await stroke([[450,700],[600,800]]);assert.equal((await drawn()).length,n+1);assert.ok((await saved()).pages[0].locked);
 },
 // 4つの道具の見分け、ペンごとの色と太さ、ペンと指の入力。
 async pens({tab,drawn,stroke,at,undo,load,saved,shot,pressed}){
  await load(doc());assert.deepEqual(await tab.locator('#move,#draw,#drawHand,#drawShape').allTextContents(),['移動','指示ペン','手描きペン','図形ペン']);
  const made=tab.getByRole('group',{name:'PDFに残るもの'});assert.equal(await made.locator('#drawHand,#drawShape').count(),2);assert.equal(await made.locator('#draw').count(),0);
  const looks=[];for(const id of ['draw','drawHand','drawShape']){await tab.click('#'+id);assert.deepEqual(await pressed(),[id]);const q=await at([100,80]);await tab.mouse.move(...q);looks.push(await tab.evaluate(([x,y,id])=>getComputedStyle(document.elementFromPoint(x,y)).cursor+getComputedStyle(document.getElementById(id)).backgroundColor,[...q,id]))}assert.equal(new Set(looks).size,3);
  // 書く前の色と太さ。ペンごとに別で、再読込の後も覚えている。
  const set=async(id,v)=>{await tab.fill('#'+id,String(v));await tab.locator('#'+id).blur()};await set('handColor','#aa3300');await set('handStroke',9);await set('shapeStroke',2);await set('inkStroke',6);
  await tab.click('#drawHand');await stroke([[450,300],[600,340]]);let b=(await drawn())[0];assert.deepEqual([b.color,b.stroke,b.own],['#aa3300',9,{color:'text'}]);
  await tab.click('#drawShape');await stroke([[450,500],[600,500]]);b=(await drawn())[1];assert.deepEqual([b.stroke,b.form,b.colorTone],[2,'line','accent']);await tab.click('#draw');await stroke([[100,500],[200,560]]);assert.deepEqual((await saved()).pages[0].blocks.filter(q=>q.note).map(q=>[q.color,q.stroke]),[['#ce2545',6]]);
  const values=()=>tab.evaluate(()=>['inkColor','inkStroke','handColor','handStroke','shapeStroke'].map(id=>document.getElementById(id).value));assert.deepEqual(await values(),['#ce2545','6','#aa3300','9','2']);await tab.reload();assert.deepEqual(await values(),['#ce2545','6','#aa3300','9','2']);
  // 書いた後に変えると、続きの線も同じ色と太さになり、同じまとまりに入る。範囲外は端に寄せ、空なら元に戻す。
  await load(doc());await tab.click('#drawHand');await stroke([[450,300],[600,340]]);await tab.locator('#inspector [data-setting=stroke]').fill('14');await tab.keyboard.press('Tab');await tab.getByLabel('線の色').fill('#ffcc00');await tab.getByLabel('線の色').blur();assert.deepEqual((await values()).slice(2,4),['#ffcc00','14']);
  await stroke([[450,360],[600,370]]);assert.equal((await drawn()).length,1);assert.deepEqual([(await drawn())[0].color,(await drawn())[0].stroke],['#ffcc00',14]);await set('handStroke',99);assert.equal((await values())[3],'22');await set('handStroke','');assert.equal((await values())[3],'22');
  // 色か太さが違えば、別のまとまり。蛍光ペンは、透明度で作る。線が重なっても濃くならない。
  await stroke([[70,80],[200,80]]);await stroke([[70,84],[200,84]]);assert.equal((await drawn()).length,2);await tab.evaluate(()=>document.querySelectorAll('#inspector details').forEach(d=>d.open=true));await tab.locator('#inspector [data-setting=clear]').fill('60');await tab.keyboard.press('Tab');
  b=(await drawn())[1];assert.deepEqual([b.stroke,b.look],[22,{clear:60}]);assert.equal(await tab.locator('#stage .selected').evaluate(e=>e.style.opacity),'0.4');await stroke([[70,90],[200,90]]);assert.equal((await drawn())[1].starts.length,2,'透けた線にも書き足せる');await shot('handpen-marker');
  // テーマの色に戻すと、テーマに従う。
  await tab.click('#themeColors');assert.equal((await drawn())[1].colorTone,'text');await tab.click('#tabSettings');const was=(await drawn())[1].color;await tab.locator('#designTemplate').selectOption('pop');const now=(await drawn())[1].color;assert.notEqual(now,was);assert.equal(await tab.inputValue('#handColor'),now);
  // ペンと指。紙面は動かさない。手のひらの後からペンで書ける。途中の点も使う。
  await load(doc());await tab.click('#drawHand');assert.equal(await tab.locator('#stage').evaluate(e=>getComputedStyle(e).touchAction),'none');
  const send=(list)=>tab.evaluate(list=>{const el=document.getElementById('stage');el.setPointerCapture=()=>{};return list.map(([type,pointerType,pointerId,x,y,between=[]])=>{const make=(x,y)=>({bubbles:true,cancelable:true,button:type==='pointermove'?-1:0,buttons:1,isPrimary:true,pointerType,pointerId,clientX:x,clientY:y});return el.dispatchEvent(new PointerEvent(type,{...make(x,y),coalescedEvents:between.map(p=>new PointerEvent('pointermove',make(...p)))}))})},list);
  const [x,y]=await at([450,300]);
  for(const kind of ['pen','touch']){await send([['pointerdown',kind,5,x,y],['pointermove',kind,5,x+60,y,[[x+20,y+30],[x+40,y+30],[x+60,y]]],['pointerup',kind,5,x+60,y]]);b=(await drawn())[0];assert.ok(b.points.length>=4&&b.h>25,kind+'の途中の点');await undo();assert.equal((await drawn()).length,0)}
  await send([['pointerdown','touch',1,x-200,y+200],['pointerdown','pen',2,x,y],['pointermove','touch',1,x-180,y+220],['pointermove','pen',2,x+50,y+20],['pointerup','touch',1,x-180,y+220],['pointerup','pen',2,x+50,y+20]]);b=await drawn();assert.equal(b.length,1);assert.ok(b[0].x>400);
  await send([['pointerdown','touch',3,x,y+90],['pointermove','touch',3,x+50,y+90],['pointercancel','touch',3,x+50,y+90]]);assert.equal((await drawn())[0].starts,undefined,'取り消された指の線は残さない');
  assert.deepEqual(await tab.evaluate(()=>['contextmenu'].map(t=>document.getElementById('stage').dispatchEvent(new MouseEvent(t,{bubbles:true,cancelable:true})))),[false]);
 },
 // 100本を超える線、長い線、点の数とブロック数の上限。
 async limits({tab,drawn,load,undo,redo,at,stroke,saved}){
  // 画面の中で続けて書く。1本ごとの時間も測る。
  const write=async lines=>{const [ox,oy]=await at([0,0]),k=(await at([1,0]))[0]-ox;return tab.evaluate(([lines,k,ox,oy])=>{const el=document.getElementById('stage');el.setPointerCapture=()=>{};const go=(type,[x,y])=>el.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,button:type==='pointermove'?-1:0,pointerType:'pen',pointerId:7,clientX:ox+x*k,clientY:oy+y*k}));return lines.map(s=>{const t=performance.now();go('pointerdown',s[0]);for(const p of s.slice(1))go('pointermove',p);go('pointerup',s.at(-1));return performance.now()-t})},[lines,k,ox,oy])};
  const letters=Array.from({length:160},(_,i)=>{const x=100+i%20*28,y=300+Math.floor(i/20)*34;return [[x,y],[x+8,y+2],[x+3,y+12],[x+12,y+20],[x+18,y+8]]});
  await load(doc());await tab.click('#drawHand');const time=await write(letters);let all=await drawn();assert.equal(all.length,1,'160本が1つのまとまり');assert.equal(all[0].starts.length,159);assert.equal(await tab.locator('#stage .drawn path').count(),2);
  const late=time.slice(-20).reduce((a,b)=>a+b)/20;assert.ok(late<150,`1本 ${late.toFixed(1)}ms`);
  // 20回を超えて書いても、書く前の内容まで戻せる。
  for(let i=0;i<30;i++)await tab.click('#undo');assert.equal((await drawn())[0].starts.length,129);for(let i=0;i<30;i++)await tab.click('#redo');assert.deepEqual(await drawn(),all);await tab.click('#move');await undo();assert.equal((await drawn()).length,0);await redo();assert.deepEqual(await drawn(),all);
  const kept=plain((await saved()).pages);await tab.reload();assert.deepEqual(plain((await saved()).pages),kept);
  // 1つのまとまりの点の上限を超えたら、同じグループの次のブロックへ続く。線は1本も消えない。
  const zig=(y,n)=>Array.from({length:n},(_,i)=>[60+i%2*6+i/n*660,y+(i%4<2?0:9)]);const full=hand([zig(300,M.limits.points-20)]);await load(doc([page('一',{blocks:[text(60,'本文'),full]})]));
  await tab.locator('#layers').selectOption({index:0});await tab.click('#drawHand');await write([zig(330,60),zig(345,60)]);all=await drawn();assert.deepEqual(all.map(b=>(b.starts?.length??0)+1),[1,2]);assert.ok(all[0].group&&all[0].group===all[1].group);assert.deepEqual(all[0].points,(await tab.evaluate(p=>p,full.points)));
  await tab.click('#move');await tab.mouse.click(...await at([700,950]));await stroke([[20,280],[780,380]]);assert.match(await tab.locator('#inspector').textContent(),/2個を選択中/,'1つのまとまりとして選べる');
  // 1本で上限を超える長い線も、途切れずに残る。
  await load(doc());await tab.click('#drawHand');const long=Array.from({length:6000},(_,i)=>[60+i%2*9+(i%600),200+Math.floor(i/600)*60+(i%4<2?0:20)]),[took]=await write([long]);all=await drawn();assert.ok(all.length>1&&new Set(all.map(b=>b.group)).size===1);assert.ok(took<15000,`長い線 ${took.toFixed(0)}ms`);
  const ends=all.map(b=>M.strokesOf(b)[0]);for(let i=1;i<ends.length;i++)assert.ok(Math.hypot(ends[i][0][0]-ends[i-1].at(-1)[0],ends[i][0][1]-ends[i-1].at(-1)[1])<.1,'つなぎ目');assert.ok(Math.hypot(ends.at(-1).at(-1)[0]-long.at(-1)[0],ends.at(-1).at(-1)[1]-long.at(-1)[1])<1);await undo();assert.equal((await drawn()).length,0);
  // ブロック数の上限。選んでいるまとまりには書き足せ、置けないときは黙って消さずに知らせる。
  const many=Array.from({length:M.limits.blocks-1},(_,i)=>({type:'shape',shape:'rect',x:20+i%20*8,y:900+Math.floor(i/20)*8,w:8,h:8,fill:'#eaf1f8',fillTone:'surface'}));await load(doc([page('一',{blocks:[...many,hand([[[450,300],[500,300]]])]})]));
  await tab.locator('#layers').selectOption({index:0});await tab.click('#drawHand');await write([[[100,700],[200,720]]]);assert.deepEqual((await drawn()).map(b=>b.starts?.length),[1]);await tab.click('#move');await tab.mouse.click(...await at([700,800]));await tab.click('#drawHand');await write([[[100,750],[200,770]]]);
  assert.match(await tab.locator('#notice').textContent(),/400ブロックまで/);assert.deepEqual((await drawn()).map(b=>b.starts?.length),[1]);
 },
 // ブロックの設定、PDF、保存。
 async output({tab,drawn,load,saved,pdf,at,stroke,undo,shot}){
  const lines=[...KANA(450,300),...KANA(490,300),...I(540,300)].map(walk),dots=[...lines.slice(0,-1),[[540,300]]],sign=more=>hand(dots,more);
  // 点の数だけの字でも、PDFに線のまま出る。拡大した画像で、点と線を確かめる。
  const d=doc([page('一',{blocks:[text(60,'一の本文'),sign({}),hand([walk([[64,112],[150,113]])],{stroke:18,color:'#ffcc00',own:{color:'text'},colorTone:undefined,look:{clear:60}}),sign({...Object.fromEntries(['x','y'].map(k=>[k,{x:445,y:500}[k]])),look:{borderStyle:'dashed',shadow:45,shadowBlur:6},angle:15})]})]);
  await load(d);const out=await pdf('hand.pdf');assert.match(out.text,/一の本文/);assert.equal(out.pages,1);assert.doesNotMatch(out.raw,/\/Subtype ?\/Image/);assert.equal(await tab.locator('#printer .hand').count(),3);assert.equal(await tab.locator('#printer .touch').count(),0);
  if(process.env.SHOTS)await tab.pdf({path:path.join(process.env.SHOTS,'handpen.pdf'),preferCSSPageSize:true,printBackground:true});
  const ink=await tab.evaluate(async()=>{const svg=document.querySelector('#printer .hand svg').cloneNode(true),b=svg.viewBox.baseVal,c=document.createElement('canvas'),k=4;svg.setAttribute('xmlns','http://www.w3.org/2000/svg');svg.setAttribute('width',b.width*k);svg.setAttribute('height',b.height*k);const img=new Image();img.src='data:image/svg+xml,'+encodeURIComponent(svg.outerHTML);await img.decode();c.width=b.width*k;c.height=b.height*k;const g=c.getContext('2d');g.drawImage(img,0,0);const p=g.getImageData(0,0,c.width,c.height).data;return {w:c.width,k,box:[b.width,b.height],alpha:[...p].filter((_,i)=>i%4===3).map(v=>v>128?1:0)}});
  const b=(await drawn())[0],filled=([x,y])=>ink.alpha[Math.round((y-b.y)*ink.k)*ink.w+Math.round((x-b.x)*ink.k)];assert.equal(filled([540,300]),1,'点が見える');assert.equal(filled([541,320]),1);assert.equal(filled([520,300]),0);
  await shot('handpen-print');
  // 右パネルの設定。効いて、1回で戻る。点は破線でも消えない。
  await tab.locator('#layers').selectOption({index:2});await tab.evaluate(()=>document.querySelectorAll('#inspector details').forEach(d=>d.open=true));const set=key=>tab.locator(`#inspector [data-setting=${key}]`),was=await drawn();
  assert.equal(await set('corner').count(),0);await set('borderStyle').selectOption('dashed');assert.deepEqual(await tab.evaluate(()=>[...document.querySelectorAll('#stage .selected path:not(.touch)')].map(p=>p.hasAttribute('stroke-dasharray'))),[true,false]);await undo();
  await set('shadow-preset').selectOption('35');assert.ok(await tab.locator('#stage .selected path').count()>4);await undo();assert.deepEqual(await drawn(),was);
  for(const [key,v,read] of [['flip','x',q=>q.flip]]){await tab.evaluate(()=>document.querySelectorAll('#inspector details').forEach(d=>d.open=true));await set(key).selectOption(v);assert.equal(read((await drawn())[0]),v);await undo()}
  await tab.getByLabel('角度（°）').fill('30');await tab.keyboard.press('Tab');assert.equal((await drawn())[0].angle,30);await tab.click('#drawHand');await stroke([[450,340],[500,340]]);assert.equal((await drawn()).length,4,'傾けたものには書き足さない');await undo();await tab.click('#move');await undo();assert.deepEqual(await drawn(),was);
  // 整列、スタイルのコピー、複数選択での移動と削除。
  await tab.locator('#layers').selectOption({index:2});await tab.locator('#arrangeMore summary').click();await tab.click('[data-align=left]');assert.equal((await drawn())[0].x,0);await undo();await tab.locator('#layers').selectOption({index:1});await tab.click('#copyStyle');await tab.locator('#layers').selectOption({index:2});await tab.click('#pasteStyle');let q=(await drawn())[0];assert.deepEqual([q.stroke,q.color,q.look],[18,'#ffcc00',{clear:60}]);assert.ok(q.hand);await undo();
  await tab.locator('#layers').selectOption([{index:0},{index:1},{index:2}]);await tab.keyboard.press('Delete');assert.equal((await drawn()).length,0);await undo();assert.deepEqual(await drawn(),was);
  // 再読込、JSON、複製、固定。
  const kept=plain((await saved()).pages);await tab.reload();assert.deepEqual(plain((await saved()).pages),kept);await load(await saved());assert.deepEqual(plain((await saved()).pages),kept);await tab.click('#dupPage');assert.deepEqual(plain((await saved()).pages[1].blocks),kept[0].blocks);await undo();
  await tab.click('#lock');await tab.click('#tabSettings');await tab.locator('#designTemplate').selectOption('pop');assert.deepEqual(plain(await drawn()),plain(was));
 },
 // どの生成の方法でも、描いたまま残る。消えるのは指示したときだけ。
 async ai({tab,drawn,requests,load,saved,note,notice,openPage,undo,stroke,shot}){
  const one=hand([...KANA(450,700),...KANA(490,700)].map(walk),{look:{clear:20}}),pages=doc().pages;for(const p of pages)p.blocks.push(one);await load(doc(pages));const ink=(await drawn())[0];
  const same=(b,name)=>{assert.ok(b,name);for(const k of ['hand','color','stroke','points','starts','w','h','look'])assert.deepEqual(b[k],ink[k],`${name} ${k}`)},inked=p=>p.candidate.blocks.filter(b=>b.type==='ink');
  const ask=async(n,words)=>{await openPage(n);await note(words);requests.length=0;await tab.click('#generate');await notice('修正案ができました');const p=(await saved()).pages[n-1];await tab.click('#discard');await undo();await undo();await undo();return p};
  for(const n of [1,2]){
   const moved=inked(await ask(n,'見出しを付けて'));assert.equal(moved.length,1);same(moved[0],`${n}ページ目`);const sent=requests[0].blocks.filter(b=>b.type==='asset');assert.deepEqual(sent.map(b=>[b.kind,b.hand,b.keep,b.over]),[['手描き',true,true,undefined]]);assert.equal(sent[0].strokes.length,4);assert.match(requests[0].snapshot,/^data:image\/png/);
   const left=inked(await ask(n,'図形を忘れて'));same(left[0],'返答から漏れた手描き');assert.equal(left[0].x,ink.x);assert.ok(left[0].y>=ink.y,'伸びた文章の分だけ、ほかと一緒に下がる');assert.deepEqual(inked(await ask(n,'図形を消して')),[]);
  }
  // 比較して採用しても残る。生成前に戻せる。
  await openPage(3);await note('3つの要点');await tab.click('#generate');await notice('修正案ができました');assert.ok(await tab.locator('#drawHand').isDisabled());assert.equal(await tab.locator('#panes .hand').count(),2);await shot('handpen-compare');await tab.click('#adopt');same((await drawn(2))[0],'採用の後');await tab.click('#revert');same((await drawn(2))[0],'生成前');
  // 範囲指定と全ページ修正。固定したページは変わらない。
  await load(doc(pages));await tab.click('#addShape');for(const [i,v] of [30,30,370,130].entries()){await tab.locator('#inspector .geom input').nth(i).fill(String(v));await tab.keyboard.press('Tab')}
  await tab.click('#generateRange');await notice('修正案ができました');const p=(await saved()).pages[0];same(inked(p)[0],'範囲の外');assert.deepEqual([inked(p)[0].x,inked(p)[0].y],[ink.x,ink.y]);await tab.click('#discard');
  await openPage(3);await tab.click('#lock');const locked=plain((await saved()).pages[2]);await tab.click('#generateAll');await tab.locator('#busy').waitFor();await tab.waitForFunction(()=>document.querySelector('#busy').hidden);const end=(await saved()).pages;same(inked(end[0])[0],'全ページ');same(inked(end[1])[0],'全ページ');assert.deepEqual(plain(end[2]),locked);
 },
};

const only=process.argv.slice(2);
for(const name of only)if(!scenes[name])throw new Error('場面がありません: '+name);
run(`the freehand pen keeps handwriting as drawn (${only.join(', ')||'all'})`,async kit=>{
 const {tab,saved}=kit;
 const at=async([x,y])=>{const r=await tab.locator('#stage').boundingBox(),k=r.width/794;return [r.x+x*k,r.y+y*k]};
 const more={at,
  drawn:async(n=0)=>(await saved()).pages[n].blocks.filter(b=>b.type==='ink'&&!b.note),
  stroke:async(points,up=true)=>{await tab.mouse.move(...await at(points[0]));await tab.mouse.down();for(const p of points.slice(1))await tab.mouse.move(...await at(p),{steps:6});if(up)await tab.mouse.up()},
  tap:async p=>tab.mouse.click(...await at(p)),
  undo:()=>tab.click('#undo'),redo:()=>tab.click('#redo'),
  button:name=>tab.locator('#inspector').getByRole('button',{name,exact:true}),
  pressed:()=>tab.evaluate(()=>['move','draw','drawHand','drawShape'].filter(id=>document.getElementById(id).getAttribute('aria-pressed')==='true')),
  shot:name=>process.env.SHOTS&&tab.screenshot({path:path.join(process.env.SHOTS,name+'.png')}),
 };
 for(const name of only.length?only:Object.keys(scenes)){const from=Date.now();await scenes[name]({...kit,...more});console.log(`  ${name} ${((Date.now()-from)/1000).toFixed(0)}秒`)}
});
