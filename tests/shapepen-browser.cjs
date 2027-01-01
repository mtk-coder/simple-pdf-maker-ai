// 図形ペンで描いた図形が、整えた完成物としてPDFに残り、AIの生成でも消えないことを、実際の画面で確かめる。
// 場面の名前（shapes、switch、edit、keep、ai、range）か 1/3 などの引数で、分けて走らせられる。
const assert=require('node:assert/strict');
const run=require('./browser-helper.cjs');

const text=(y,value)=>({type:'text',x:64,y,w:280,h:60,text:value,font:20,color:'#1b2634',level:'h3',colorTone:'text'});
const sizes={h1:38,h2:27,h3:20,h4:16,h5:13};
const page=(title,more={})=>({title,background:'#ffffff',tone:'bg',blocks:[text(60,title+'の本文')],...more});
const doc=()=>({version:1,title:'架空の資料',width:794,height:1123,design:{template:'business',font:'gothic',line:'normal',sizes},pages:[page('一'),page('二',{method:'tools'}),page('三',{slideType:'message.bullets'})]});
const plain=v=>JSON.parse(JSON.stringify(v,(k,x)=>k==='id'?undefined:x));
const ellipse=(cx,cy,rx,ry)=>Array.from({length:33},(_,i)=>[cx+rx*Math.cos(i*Math.PI/16),cy+ry*Math.sin(i*Math.PI/16)]);
const ARROW=[[450,300],[620,300],[595,282],[620,300],[595,318]],RECT=[[450,400],[620,402],[618,500],[452,498],[450,404]];

const scenes={
 // 道具の見分けと、それぞれの形。
 async shapes({tab,drawn,forms,stroke,at,pressed,button,cursor,undo,load,shot}){
 // 3つの道具は、名前、場所、色、カーソルで見分けられる。図形ペンは「AIへの指示」の外にある。
 await load(doc());assert.deepEqual(await pressed(),['move']);
 assert.deepEqual(await tab.locator('#move,#draw,#drawShape').allTextContents(),['移動','指示ペン','図形ペン']);
 const inNotes=tab.getByRole('group',{name:'AIへの指示'});assert.equal(await inNotes.locator('#draw').count(),1);assert.equal(await inNotes.locator('#drawShape,#move').count(),0);
 await tab.click('#draw');const red=await tab.locator('#draw').evaluate(e=>getComputedStyle(e).backgroundColor);assert.equal(await cursor([100,80]),'crosshair');
 await tab.click('#drawShape');assert.deepEqual(await pressed(),['drawShape']);assert.notEqual(await tab.locator('#drawShape').evaluate(e=>getComputedStyle(e).backgroundColor),red);assert.match(await cursor([100,80]),/^url\(.*svg.*cell$/);

 // それぞれの形を整えて置く。置いたものは指示ではなくブロック。続けて描ける。
 await stroke(ARROW);await stroke(RECT);await stroke(ellipse(200,350,80,50));await stroke([[200,500],[280,620],[120,620],[200,503]]);await stroke([[350,640],[410,700],[350,760],[290,700],[348,642]]);await stroke([[80,800],[300,806]]);
 await stroke([[520,620],[600,620],...ellipse(600,640,20,20).slice(24),...ellipse(600,700,20,20).slice(0,9),[500,720],[480,700],[480,640],[500,620],[522,620]]);
 assert.deepEqual(await forms(),['arrow','rect','ellipse','triangle','diamond','line','round']);assert.deepEqual(await pressed(),['drawShape']);
 assert.equal(await tab.locator('#noteLayers option').count(),0);assert.deepEqual((await tab.locator('#layers option').allTextContents()).slice(0,2),['図形（角丸の四角）','図形（線）']);
 await shot('shapepen-shapes');

 // 見分けられない線は描いたまま。1回で戻り、Deleteキーでも消える。点は置かない。
 const seven=await drawn();await stroke([[350,850],[380,950],[410,860],[440,950],[470,850]]);assert.equal((await forms()).at(-1),null);assert.ok(await button('整えた形').isDisabled());
 await undo();assert.deepEqual(await drawn(),seven);await stroke(ARROW.map(([x,y])=>[x,y+600]));await tab.keyboard.press('Delete');assert.deepEqual(await drawn(),seven);await undo();await undo();assert.deepEqual(await drawn(),seven);
 const dot=await at([700,1000]);await tab.mouse.click(...dot);assert.deepEqual(await drawn(),seven);
 },
 // 描いたままと整えた形、分けて描いた線。
 async switch({tab,drawn,forms,stroke,pressed,button,undo,load,shot}){
 // 描いた直後に、描いたままと整えた形を切り替えられる。違う形にも直せる。
 await load(doc());await tab.click('#drawShape');await stroke(RECT);
  const shape=()=>tab.locator('#stage .drawn');
 assert.equal(await shape().locator('path').count(),2);const tidy=(await drawn())[0];
 await button('描いたまま').click();assert.equal(await shape().locator('path').count(),0);assert.equal(await shape().locator('polyline').count(),2);assert.equal((await drawn())[0].asDrawn,true);assert.deepEqual(await pressed(),['drawShape']);
 await shot('shapepen-as-drawn');await button('整えた形').click();assert.deepEqual((await drawn())[0],tidy);
 await tab.locator('#inspector [data-setting=form]').selectOption('ellipse');assert.deepEqual(await forms(),['ellipse']);assert.deepEqual((await drawn())[0].points,tidy.points);await undo();assert.deepEqual(await drawn(),[tidy]);
 // 矢印を2本に分けて描いても、四角を4本で描いても1つになる。「線ごとに分ける」で戻せる。十字は2本のまま。
 await stroke([[450,700],[620,700]]);assert.deepEqual(await forms(),['rect','line']);await stroke([[595,682],[620,700],[595,718]]);assert.deepEqual(await forms(),['rect','arrow']);
 await undo();assert.deepEqual(await forms(),['rect','line']);await tab.keyboard.press('Control+Shift+z');await button('線ごとに分ける').click();assert.deepEqual(await forms(),['rect','line',null]);await undo();
 for(const side of [[[100,500],[250,500]],[[250,500],[250,600]],[[250,600],[100,600]],[[100,600],[100,500]]])await stroke(side);assert.deepEqual(await forms(),['rect','arrow','rect']);
 await stroke([[100,750],[200,750]]);await stroke([[150,700],[150,800]]);assert.deepEqual(await forms(),['rect','arrow','rect','line','line']);

 },
 // 選ぶ、動かす、大きさ、色、太さ、PDF、保存。
 async edit({tab,saved,drawn,stroke,at,pressed,undo,load,pdf}){
  const shape=()=>tab.locator('#stage .drawn');
 // 図形の中の文字は、そのまま選べる。
 await load(doc());await tab.click('#drawShape');await stroke([[40,40],[380,40],[380,150],[40,150],[40,44]]);await tab.click('#move');
 await tab.mouse.click(...await at([150,80]));assert.equal(await tab.locator('#stage .selected').getAttribute('data-id'),(await saved()).pages[0].blocks[0].id);
 await tab.mouse.click(...await at([100,40]));let was=(await drawn())[0];assert.equal(await tab.locator('#stage .selected').getAttribute('data-id'),was.id);
 await tab.keyboard.down('Alt');await stroke([[200,40],[230,240]]);await tab.keyboard.up('Alt');let now=(await drawn())[0];assert.ok(Math.abs(now.x-was.x-30)<=1&&Math.abs(now.y-was.y-200)<=1&&now.w===was.w);await undo();assert.deepEqual(await drawn(),[was]);
 await tab.mouse.click(...await at([200,40]));const knob=await tab.locator('#stage .handle').boundingBox();await tab.mouse.move(knob.x+4,knob.y+4);await tab.mouse.down();await tab.mouse.move(knob.x+64,knob.y+44,{steps:4});await tab.mouse.up();
 now=(await drawn())[0];assert.ok(now.w>was.w+40&&now.h>was.h+30&&now.x===was.x);await undo();
 await tab.mouse.click(...await at([200,40]));await tab.getByLabel('線の色').fill('#aa3300');await tab.getByLabel('線の色').dispatchEvent('change');await tab.getByLabel('線の太さ').fill('9');await tab.getByLabel('線の太さ').press('Tab');
 now=(await drawn())[0];assert.deepEqual([now.color,now.stroke],['#aa3300',9]);const look=await shape().locator('path').first().evaluate(e=>[e.getAttribute('stroke'),e.getAttribute('stroke-width')]);assert.deepEqual(look,['#aa3300','9']);

 // 色は右パネルの「色」の一覧にあり、テーマの色に戻せる。選んでいない図形は、テーマを変えると一緒に変わる。
 assert.deepEqual(now.own,{color:'accent'});await tab.click('#themeColors');assert.deepEqual([(await drawn())[0].color,(await drawn())[0].colorTone],[was.color,'accent']);
 await tab.click('#tabSettings');await tab.locator('#designTemplate').selectOption('pop');assert.notEqual((await drawn())[0].color,was.color);assert.equal(await tab.inputValue('#shapeColor'),(await drawn())[0].color);await tab.click('#undo');await tab.click('#undo');assert.deepEqual(await drawn(),[now]);await tab.click('#tabPage');
 // 図形ペンの色を選ぶと、その色で描く。
 await tab.click('#drawShape');await tab.fill('#shapeColor','#008844');await stroke([[450,700],[600,800]]);const green=(await drawn())[1];assert.deepEqual([green.color,green.own],['#008844',{color:'accent'}]);await undo();await tab.click('#move');

 // PDFに、線の図形として出る。再読込、JSON、複製でも残る。
 const printed=await pdf('shapes.pdf');assert.match(printed.text,/一の本文/);assert.equal(await tab.locator('#printer .drawn path').count(),1);assert.equal(await tab.locator('#printer .touch').count(),0);assert.doesNotMatch(printed.raw,/\/Subtype ?\/Image/);
 const kept=plain((await saved()).pages);await tab.reload();assert.deepEqual(plain((await saved()).pages),kept);assert.deepEqual(await pressed(),['move']);
 await load({...await saved()});assert.deepEqual(plain((await saved()).pages),kept);await tab.click('#dupPage');assert.deepEqual(plain((await saved()).pages[1].blocks),kept[0].blocks);await undo();

 },
 // 書きかけ、固定、中止。
 async keep({tab,saved,drawn,stroke,pressed,undo,notice,note,openPage,framed}){
  await framed();
 // Escキーで書きかけを捨てて移動に戻る。固定したページでも描ける。
 await openPage(1);await tab.click('#drawShape');await stroke([[450,700],[600,800]],false);await tab.keyboard.press('Escape');await tab.mouse.up();assert.deepEqual(await pressed(),['move']);assert.equal((await drawn()).length,1);
 await tab.click('#lock');await tab.click('#drawShape');await stroke([[450,700],[600,800]]);assert.equal((await drawn()).length,2);await undo();await undo();assert.ok(!(await saved()).pages[0].locked);
 // 生成を中止すると図形ペンのまま。
 await note('遅い処理');await tab.click('#drawShape');await tab.click('#generate');await tab.locator('#busy').waitFor();await tab.click('#cancelAi');await notice('中止しました');assert.deepEqual(await pressed(),['drawShape']);await undo();await undo();

 },
 // どのページの生成でも、AIが返さなくても、元の形のまま残る。消すのは指示したときだけ。
 async ai({tab,requests,saved,undo,notice,note,openPage,everywhere}){
 const {one,same,inked}=await everywhere();
 const ask=async(n,words)=>{await openPage(n);await note(words);requests.length=0;await tab.click('#generate');await notice('修正案ができました');const p=(await saved()).pages[n-1];await tab.click('#discard');await undo();await undo();await undo();return p};
 for(const n of [1,2]){
  same(inked(await ask(n,'見出しを付けて'))[0],`${n}ページ目`);assert.deepEqual(requests[0].blocks.filter(b=>b.type==='asset').map(b=>[b.kind,b.form]),[['手描き','四角']]);
  const left=inked(await ask(n,'図形を忘れて'));assert.equal(left.length,1);same(left[0],'返答から漏れた図形');assert.ok(Math.abs(left[0].w-one.w)<20&&Math.abs(left[0].y-one.y)<1);
  assert.deepEqual(inked(await ask(n,'図形を消して')),[],`${n}ページ目で、指示どおりに消える`);
 }
 },
 // 比較中、範囲指定、全ページ修正。
 async range({tab,saved,drawn,pressed,notice,idle,note,openPage,everywhere}){
 const {one,same,inked}=await everywhere();
 // 比較中は、どの道具も使えない。
 await openPage(1);await tab.click('#drawShape');await note('短くして');await tab.click('#drawShape');await tab.click('#generate');await notice('修正案ができました');
 assert.deepEqual(await pressed(),['move']);assert.ok(await tab.locator('#drawShape').isDisabled());same((await drawn())[0],'比較中の元の内容');await tab.click('#discard');
 // 範囲指定と全ページ修正。
 await tab.click('#addShape');for(const [i,v] of [30,30,370,130].entries()){await tab.locator('#inspector .geom input').nth(i).fill(String(v));await tab.keyboard.press('Tab')}
 await tab.click('#generateRange');await notice('修正案ができました');let p=(await saved()).pages[0];assert.equal(p.candidate.mode,'range');same(inked(p)[0],'範囲指定');assert.deepEqual([inked(p)[0].x,inked(p)[0].w],[one.x,one.w]);await tab.click('#discard');
 await openPage(3);await tab.click('#lock');const locked=plain((await saved()).pages[2]);await tab.click('#generateAll');await idle();
 const end=(await saved()).pages;same(inked(end[0])[0],'全ページ');same(inked(end[1])[0],'全ページ');assert.deepEqual(plain(end[2]),locked);
 },
};
run.scenes('the shape pen leaves tidy shapes in the PDF, and AI keeps them unless told to remove them',Object.fromEntries(Object.entries(scenes).map(([name,scene])=>[name,kit=>{
 const {tab,saved,load}=kit;
 const drawn=async(n=0)=>(await saved()).pages[n].blocks.filter(b=>b.type==='ink'&&!b.note),forms=async n=>(await drawn(n)).map(b=>b.form??null);
 const at=async([x,y])=>{const r=await tab.locator('#stage').boundingBox(),k=r.width/794;return [r.x+x*k,r.y+y*k]};
 const stroke=async(points,up=true)=>{await tab.mouse.move(...await at(points[0]));await tab.mouse.down();for(const p of points.slice(1))await tab.mouse.move(...await at(p),{steps:6});if(up)await tab.mouse.up()};
 // 本文を囲む四角を1つ描き、色と太さを選ぶ。
 const framed=async()=>{
  await load(doc());await tab.click('#drawShape');await stroke([[40,40],[380,40],[380,150],[40,150],[40,44]]);await tab.click('#move');await tab.mouse.click(...await at([200,40]));
  await tab.getByLabel('線の色').fill('#aa3300');await tab.getByLabel('線の色').dispatchEvent('change');await tab.getByLabel('線の太さ').fill('9');await tab.getByLabel('線の太さ').press('Tab');
  const all=await drawn();assert.deepEqual(all.map(b=>[b.form,b.color,b.stroke]),[['rect','#aa3300',9]]);return all[0];
 };
 // 同じ四角を、作り方の違う3つのページに置く。
 const everywhere=async()=>{
  const one=await framed(),full=await saved();for(const p of full.pages.slice(1))p.blocks.push(one);await load(full);
  return {one,same:(b,name)=>{assert.ok(b,name);for(const k of ['form','color','stroke','points'])assert.deepEqual(b[k],one[k],name)},inked:p=>p.candidate.blocks.filter(b=>b.type==='ink')};
 };
 return scene({...kit,drawn,forms,at,stroke,framed,everywhere,
  pressed:()=>tab.evaluate(()=>['move','draw','drawShape'].filter(id=>document.getElementById(id).getAttribute('aria-pressed')==='true')),
  button:name=>tab.locator('#inspector').getByRole('button',{name,exact:true}),
  cursor:async p=>{const q=await at(p);await tab.mouse.move(...q);return tab.evaluate(([x,y])=>getComputedStyle(document.elementFromPoint(x,y)).cursor,q)},
  undo:()=>tab.keyboard.press('Control+z')});
}])));
