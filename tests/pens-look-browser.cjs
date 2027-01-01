// 指示ペン、図形ペンと、ブロックごとの設定、複数選択、目安線、AIの生成を、一緒に使ったときの動きを確かめる。
const assert=require('node:assert/strict'),path=require('node:path');
const run=require('./browser-helper.cjs'),M=require('../public/model.js');
const walk=p=>p.slice(1).flatMap((b,i)=>Array.from({length:10},(_,k)=>[p[i][0]+(b[0]-p[i][0])*k/10,p[i][1]+(b[1]-p[i][1])*k/10])).concat([p.at(-1)]);
const text=(x,y,w,h,value,more={})=>({type:'text',x,y,w,h,text:value,font:20,color:'#1b2634',fill:'transparent',level:'h3',colorTone:'text',...more});
const shape=(x,y,w,h,more={})=>({type:'shape',shape:'rect',x,y,w,h,fill:'#eaf1f8',fillTone:'surface',...more});
const ink=(strokes,more={})=>({...M.fromDrawing(strokes.map(walk),'#17456e'),colorTone:'accent',...more});
const ring=(cx,cy,rx,ry)=>Array.from({length:40},(_,i)=>[cx+rx*Math.cos(i*Math.PI/20),cy+ry*Math.sin(i*Math.PI/20)]).concat([[cx+rx,cy]]);
const doc=(blocks,more={})=>({version:1,title:'架空の資料',width:794,height:1123,design:{template:'business',font:'gothic',line:'normal',sizes:{h1:28,h2:24,h3:20,h4:16,h5:13}},pages:[{title:'一',background:'#ffffff',tone:'bg',method:'tools',blocks,...more}]});
const plain=v=>JSON.parse(JSON.stringify(v,(k,x)=>k==='id'?undefined:x));
const ARROW=[[[300,300],[500,300],[475,280],[500,300],[475,320]]],BOX=[[[100,500],[300,500],[300,600],[100,600],[100,503]]];
// 両方の機能を使った見本。画面とPDFの見比べにも使う。
const sample=()=>{const head=(x,y,w,value)=>text(x,y,w,30,value,{font:16,level:'h4'}),s=(dx,dy,strokes)=>strokes.map(l=>l.map(([x,y])=>[x+dx,y+dy]));return doc([
 text(59,40,676,46,'申し込みから受け取りまで',{font:28,level:'h1',bold:true,look:{align:'center'}}),
 text(64,120,190,90,'申し込む',{fill:'#eaf1f8',fillTone:'surface',look:{align:'center',valign:'middle',corner:16,shadow:35}}),text(302,120,190,90,'確かめる',{fill:'#eaf1f8',fillTone:'surface',look:{align:'center',valign:'middle',corner:16,border:3,borderStyle:'dashed'}}),text(540,120,190,90,'受け取る',{fill:'#17456e',fillTone:'accent',color:'#ffffff',colorTone:'onAccent',look:{align:'center',valign:'middle',corner:16}}),
 ink([[[260,165],[297,165]],[[285,155],[297,165],[285,175]]]),ink([[[498,165],[535,165]],[[523,155],[535,165],[523,175]]],{look:{borderStyle:'dashed'}}),
 head(64,250,200,'影'),ink(s(-36,-210,BOX),{look:{shadow:55,shadowX:6,shadowY:6,shadowBlur:14}}),
 head(302,250,200,'角の丸みと破線'),ink(s(206,-210,BOX),{look:{corner:30,borderStyle:'dashed'},stroke:5}),
 head(540,250,200,'点線'),ink([ring(640,340,95,50)],{look:{borderStyle:'dotted'},stroke:6}),
 head(64,440,200,'角度'),ink(s(-230,230,ARROW),{angle:-20,stroke:8}),
 head(302,440,200,'左右の反転と透明度'),ink(s(0,230,ARROW),{flip:'x',look:{clear:50},stroke:10,color:'#b3261e',own:{color:'accent'}}),
 head(540,440,200,'描いたまま・影'),ink([[[545,500],[590,570],[640,495],[680,570],[730,500]]],{look:{shadow:45,shadowX:4,shadowY:5,shadowBlur:6}}),
 head(64,640,200,'図形の枠線'),shape(66,680,190,90,{look:{border:5,borderStyle:'dashed',shadow:35,corner:14}}),
 head(302,640,200,'同じ設定の図形ペン'),ink(s(206,182,BOX),{look:{borderStyle:'dashed',shadow:35,corner:14},stroke:5}),
 head(540,640,200,'傾けた三角と影'),ink([[[640,690],[710,770],[570,770],[640,690]]],{angle:12,look:{shadow:35}}),
])};

const scenes={
 // 右パネルの設定が図形ペンの図形に効き、1回で戻り、保存とPDFに残る。
 async settings({tab,saved,load,pdf,shot}){
  const now=async(i=0)=>(await saved()).pages[0].blocks[i],el=key=>tab.locator(`#inspector [data-setting=${key}]`),open=()=>tab.evaluate(()=>document.querySelectorAll('#inspector details').forEach(d=>d.open=true));
  const fill=async(key,v)=>{await open();await el(key).fill(String(v));await tab.keyboard.press('Tab')};
  await load(doc([ink(BOX),shape(450,500,200,100),ink(ARROW)]));const pick=i=>tab.locator('#layers').selectOption({index:2-i});
  await pick(0);await open();assert.equal(await tab.getByLabel('線の太さ').count(),1);assert.equal(await tab.getByLabel('線の色').count(),1);
  await fill('stroke',9);await fill('corner',20);await el('shadow-preset').selectOption('35');await open();await el('borderStyle').selectOption('dashed');await fill('clear',30);await fill('shadowX',5);
  let b=await now();assert.deepEqual([b.stroke,b.look],[9,{corner:20,shadow:35,borderStyle:'dashed',clear:30,shadowX:5}]);
  const paint=()=>tab.evaluate(()=>{const e=document.querySelector('#stage .selected'),p=[...e.querySelectorAll('path')];return {opacity:e.style.opacity,css:e.style.boxShadow,all:p.length,dash:p.every(q=>q.classList.contains('touch')||q.hasAttribute('stroke-dasharray')),round:/a/.test(p[0].getAttribute('d'))}});
  let seen=await paint();assert.ok(seen.opacity==='0.7'&&!seen.css&&seen.all>3&&seen.dash&&seen.round,JSON.stringify(seen));
  // 形を角のないものに変えると、角の丸みは外れて、欄もなくなる。1回で戻る。
  await tab.locator('#inspector label',{hasText:/^形/}).locator('select').selectOption('ellipse');assert.ok(!('corner' in (await now()).look));assert.equal(await el('corner').count(),0);await tab.click('#undo');assert.deepEqual(await now(),b);
  await tab.getByRole('button',{name:'描いたまま'}).click();assert.equal(await tab.locator('#stage .selected polyline').count(),seen.all);await tab.click('#undo');
  // スタイルのコピー。図形ペンどうしは全部、図形の枠線とは、太さ、色、種類を写し合う。
  await tab.locator('#arrangeMore summary').click();await tab.getByLabel('線の色').fill('#aa3300');await tab.getByLabel('線の色').blur();await tab.click('#copyStyle');await pick(2);await tab.click('#pasteStyle');
  b=await now(2);assert.deepEqual([b.stroke,b.color,b.look],[9,'#aa3300',{shadow:35,borderStyle:'dashed',clear:30,shadowX:5}]);assert.equal(b.form,'arrow');
  // 破線の矢印でも、矢じりは切れ目なく描く。
  assert.deepEqual(await tab.evaluate(()=>[...document.querySelectorAll('#stage .selected path:not(.touch)')].slice(-2).map(p=>p.hasAttribute('stroke-dasharray'))),[true,false]);
  await pick(1);await tab.click('#pasteStyle');b=await now(1);assert.deepEqual([b.look.border,b.look.borderColor,b.look.borderStyle,b.look.corner,b.fillTone],[9,'#aa3300','dashed',20,'surface']);
  await open();await el('border').fill('3');await tab.keyboard.press('Tab');await tab.click('#themeColors');await tab.click('#copyStyle');await pick(2);await tab.click('#pasteStyle');b=await now(2);assert.deepEqual([b.stroke,b.colorTone,b.own],[3,'accent',undefined]);
  // 「見た目をテーマに戻す」で見た目だけが外れる。
  await tab.getByRole('button',{name:'見た目をテーマに戻す'}).click();b=await now(2);assert.deepEqual([b.look,b.stroke,b.form],[undefined,3,'arrow']);
  const styled=plain((await saved()).pages);await tab.reload();assert.deepEqual(plain((await saved()).pages),styled);
  // 見本。影を付けてもPDFに画像を作らない。文字は選べる。
  const d=sample();await load(d);const page=plain((await saved()).pages);assert.deepEqual(page[0].blocks.map(b=>[b.look,b.angle,b.flip,b.stroke]),plain(d.pages)[0].blocks.map(b=>[b.look,b.angle,b.flip,b.stroke]));await load(doc(page[0].blocks.filter(b=>b.type==='ink')));
  const out=await pdf('lines.pdf');assert.doesNotMatch(out.raw,/\/Subtype ?\/Image/);
  await load(d);assert.match((await pdf('all.pdf')).text,/申し込みから受け取りまで/);assert.equal(await tab.locator('#printer .touch,#printer .turn,#printer .handle').count(),0);
  if(process.env.SHOTS){await tab.pdf({path:path.join(process.env.SHOTS,'pens-look.pdf'),preferCSSPageSize:true,printBackground:true})}
  await tab.locator('#layers').selectOption({index:10});await shot('pens-look-screen');
 },
 // 3つの道具と、複数選択、グループ、整列、目安線、角度、元に戻す。
 async picking({tab,saved,load,shot}){
  const at=async([x,y])=>{const r=await tab.locator('#stage').boundingBox(),k=r.width/794;return [r.x+x*k,r.y+y*k]},blocks=async()=>(await saved()).pages[0].blocks,chosen=()=>tab.locator('#stage .selected').count();
  const stroke=async(points,up=true)=>{await tab.mouse.move(...await at(points[0]));await tab.mouse.down();for(const p of points.slice(1))await tab.mouse.move(...await at(p),{steps:5});if(up)await tab.mouse.up()},click=async(p,o)=>{const q=await at(p);if(o)await tab.keyboard.down(o);await tab.mouse.click(...q);if(o)await tab.keyboard.up(o)};
  await load(doc([text(100,100,200,60,'文章'),shape(400,100,150,80)]));
  // ペンの間は、つまみも目安線も囲みも出ない。描いた図形は、続けて選ばれていても重ねて描ける。
  await tab.click('#drawShape');await stroke(BOX[0]);assert.equal(await tab.locator('#stage .turn:visible,#stage .handle:visible').count(),0);await stroke([[150,550],[250,550]],false);assert.equal(await tab.locator('.area,.guide').count(),0);await tab.mouse.up();
  await tab.click('#draw');await stroke([[500,600],[600,600]]);await stroke([[500,610],[600,612]]);await stroke([[500,800],[600,800]]);assert.deepEqual((await blocks()).map(b=>[b.type,Boolean(b.note),b.starts?.length??0]),[['text',false,0],['shape',false,0],['ink',false,0],['ink',false,0],['ink',true,1],['ink',true,0]]);
  await tab.click('#move');const start=await blocks();
  // 何本かの線の絵も、図形ペンの図形も、1つとして囲める。まとめて動かし、消し、1回で戻る。
  await click([700,1000]);await stroke([[60,440],[680,860]]);assert.equal(await chosen(),4);assert.ok(await tab.locator('#group').isDisabled());await shot('pens-look-area');
  await stroke([[200,500],[240,530]]);let b=await blocks();assert.deepEqual(b.map((q,i)=>[Math.round(q.x-start[i].x),Math.round(q.y-start[i].y)]),[[0,0],[0,0],[40,30],[40,30],[40,30],[40,30]]);assert.deepEqual(b.map(q=>q.points),start.map(q=>q.points));await tab.keyboard.press('Control+z');assert.deepEqual(await blocks(),start);
  assert.equal(await chosen(),4);await tab.keyboard.press('Delete');assert.equal((await blocks()).length,2);await tab.keyboard.press('Control+z');assert.deepEqual(await blocks(),start);
  // 選んだ指示の絵を1つにまとめ、1つだけが選ばれた状態になる。1回で戻る。
  await click([700,1000]);await click([550,600]);await click([550,800],'Shift');assert.equal(await chosen(),2);await tab.getByRole('button',{name:'1つの絵にまとめる'}).click();b=await blocks();assert.equal(b.length,5);assert.equal(b.at(-1).starts.length,2);assert.equal(await chosen(),1);assert.equal(await tab.getByLabel('説明').count(),1);await tab.keyboard.press('Control+z');assert.deepEqual(await blocks(),start);
  // 複数を選んだまま指示ペンで書いても、どれかの絵に混ざらない。
  await tab.click('#draw');await stroke([[505,620],[590,622]]);b=await blocks();assert.equal(b.length,7);assert.deepEqual(b.slice(0,6),start);await tab.keyboard.press('Control+z');await tab.click('#move');
  // 図形ペンの図形と文字をグループにして、線の上を押すと両方が動く。図形の中を押しても、下のものを選べる。
  await click([700,1000]);await click([200,130]);await click([200,500],'Shift');await tab.locator('#arrangeMore summary').click();await tab.click('#group');await click([700,1000]);await click([100,550]);assert.equal(await chosen(),2);
  await tab.keyboard.press('ArrowRight');b=await blocks();assert.deepEqual([b[0].x,b[2].x],[start[0].x+1,start[2].x+1]);await tab.keyboard.press('Control+z');await tab.click('#ungroup');
  // 紙面の中央と、ほかのブロックの端にそろう。目安線は動かす間だけ出る。
  await click([700,1000]);await click([100,550]);assert.equal(await chosen(),1);await tab.click('[data-align=center]');b=(await blocks())[2];assert.ok(Math.abs(b.x+b.w/2-397)<=1);await tab.keyboard.press('Control+z');
  await stroke([[100,550],[103,700]],false);await tab.mouse.move(...await at([106,700]));assert.ok(await tab.locator('.guide').count()>0);await shot('pens-look-guides');await tab.mouse.up();b=(await blocks())[2];assert.ok([100,64].includes(b.x)||[100,64].includes(Math.round(b.x)),String(b.x));assert.equal(await tab.locator('.guide').count(),0);await tab.keyboard.press('Control+z');
  // つまみで傾ける。傾けた図形も線の上で選べて、線ごとに分けても見た目の位置が変わらない。
  await click([700,1000]);await click([100,550]);const k=await tab.locator('.turn').boundingBox();await tab.mouse.move(k.x+k.width/2,k.y+k.height/2);await tab.mouse.down();await tab.keyboard.down('Shift');await tab.mouse.move(...await at([330,420]),{steps:4});await tab.mouse.up();await tab.keyboard.up('Shift');b=(await blocks())[2];assert.ok(b.angle&&b.angle%15===0&&b.form==='rect');
  await load(doc([ink([[[300,300],[500,300]],[[475,280],[500,300],[475,320]]],{angle:90,look:{borderStyle:'dashed'},pin:true})]));await tab.locator('#layers').selectOption({index:0});const was=M.strokesOf((await blocks())[0]);await tab.getByRole('button',{name:'線ごとに分ける'}).click();b=await blocks();
  assert.equal(b.length,2);b.forEach((q,i)=>{assert.deepEqual([q.angle,q.look,q.pin],[undefined,{borderStyle:'dashed'},true]);M.strokesOf(q)[0].forEach((p,j)=>p.forEach((v,n)=>assert.ok(Math.abs(v-was[i][j][n])<.01)))});
  await tab.keyboard.press('Control+z');assert.equal((await blocks()).length,1);
  // 続けて描いた線でも、設定を変えた線は、次の図形に取り込まない。
  await load(doc([]));await tab.click('#drawShape');await stroke([[300,300],[500,300]]);await tab.evaluate(()=>document.querySelectorAll('#inspector details').forEach(d=>d.open=true));await tab.locator('[data-setting=borderStyle]').selectOption('dotted');await stroke([[475,280],[500,300],[475,320]]);assert.deepEqual((await blocks()).map(b=>b.look??null),[{borderStyle:'dotted'},null]);
 },
 // どの生成でも、図形と設定の両方が残る。指示した設定だけが変わる。
 async ai({tab,saved,load,note,notice,requests,shot}){
  const arrow=ink(ARROW,{look:{shadow:35,borderStyle:'dashed'},stroke:7,angle:20,group:'g-1'}),keep=b=>b&&plain({look:b.look,stroke:b.stroke,angle:b.angle,group:b.group,form:b.form,points:b.points}),want=keep(arrow);
  const ask=async(words,more={},button='#generate')=>{await load(doc([text(100,290,180,60,'受付',{look:{align:'center'}}),arrow],more));await note(words);if(button!=='#generate')for(const [i,v] of [90,240,440,140].entries()){await tab.locator('#inspector .geom input').nth(i).fill(String(v));await tab.keyboard.press('Tab')}requests.length=0;
   if(button!=='#generate'){await tab.click('#addShape');for(const [i,v] of [90,200,440,220].entries()){await tab.locator('#inspector .geom input').nth(i).fill(String(v));await tab.keyboard.press('Tab')}}
   await tab.click(button);await notice('修正案ができました');const c=(await saved()).pages[0].candidate;return c.blocks.filter(b=>b.type==='ink')};
  for(const more of [{method:'tools'},{method:undefined},{method:undefined,slideType:'message.bullets'}])for(const words of ['見出しを付けて','図形を忘れて']){const [b]=await ask(words,more);assert.deepEqual(keep(b),want,JSON.stringify([more,words]))}
  assert.deepEqual(keep((await ask('短くして',{},'#generateRange'))[0]),want);assert.deepEqual(requests[0].blocks.find(b=>b.kind==='手描き').style,{shadow:35,borderStyle:'dashed',stroke:7,angle:20});
  const changed={...want,stroke:12,look:{shadow:35,borderStyle:'dotted'}};
  assert.deepEqual(keep((await ask('図形の見た目 stroke:12 borderStyle:dotted'))[0]),changed);await shot('pens-look-compare');assert.deepEqual(keep((await ask('図形の見た目 stroke:12 borderStyle:dotted',{},'#generateRange'))[0]),changed);
  await tab.click('#adopt');assert.deepEqual(keep((await saved()).pages[0].blocks.find(b=>b.type==='ink'&&!b.note)),changed);
  assert.deepEqual(await ask('図形を消して'),[]);assert.deepEqual((await saved()).pages[0].candidate.restyled.filter(s=>!s.startsWith('文字')),[]);
 },
};
const only=process.argv[2];
(async()=>{for(const [name,scene] of Object.entries(scenes))if(!only||only===name)await run('pens and block settings together: '+name,t=>scene({...t,shot:n=>process.env.SHOTS&&t.tab.screenshot({path:path.join(process.env.SHOTS,n+'.png')})}))})();
