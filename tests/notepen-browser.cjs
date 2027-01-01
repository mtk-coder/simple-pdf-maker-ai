// 指示ペンの絵に付ける説明と、線のまとまりを、実際の画面で確かめる。
const assert=require('node:assert/strict');
const path=require('node:path');
const run=require('./browser-helper.cjs');

const text=(y,value)=>({type:'text',x:64,y,w:280,h:60,text:value,font:20,color:'#1b2634',level:'h3',colorTone:'text'});
const sizes={h1:38,h2:27,h3:20,h4:16,h5:13};
const doc=()=>({version:1,title:'架空の資料',width:794,height:1123,design:{template:'business',font:'gothic',line:'normal',sizes},pages:[
 {title:'一',background:'#ffffff',tone:'bg',blocks:[text(60,'本文の一つ目'),text(260,'本文の二つ目')]},
 {title:'二',background:'#ffffff',tone:'bg',method:'tools',blocks:[text(60,'二ページ目の本文')]},
 {title:'三',background:'#ffffff',tone:'bg',slideType:'message.bullets',blocks:[text(60,'三ページ目の本文')]}]});
const plain=v=>JSON.parse(JSON.stringify(v,(k,x)=>k==='id'?undefined:x));

run('pen drawings group by nearness, take a description, and carry it through every kind of request',async({tab,requests,saved,notice,openPage,load,pdf})=>{
 const shot=name=>process.env.SHOTS&&tab.screenshot({path:path.join(process.env.SHOTS,name+'.png')});
 const notes=async(n=0)=>(await saved()).pages[n].blocks.filter(b=>b.note),count=async n=>(await notes(n)).map(b=>1+(b.starts?.length??0));
 const options=id=>tab.locator(`#${id} option`).allTextContents();
 const at=async([x,y])=>{const r=await tab.locator('#stage').boundingBox(),k=r.width/794;return [r.x+x*k,r.y+y*k]};
 const stroke=async points=>{await tab.mouse.move(...await at(points[0]));await tab.mouse.down();for(const p of points.slice(1))await tab.mouse.move(...await at(p),{steps:5});await tab.mouse.up()};
 const describe=async v=>{await tab.getByLabel('説明',{exact:true}).fill(v);await tab.getByLabel('説明',{exact:true}).press('Tab')};
 const button=name=>tab.locator('#inspector').getByRole('button',{name});

 // 続けて近くに書いた線は1つの絵。離れた線、色の違う線は別の絵になる。
 await load(doc());await tab.click('#draw');
 await stroke([[450,300],[620,300]]);await stroke([[590,280],[620,300],[590,320]]);assert.deepEqual(await count(),[2]);
 assert.deepEqual(await options('noteLayers'),['ペン線']);assert.equal(await tab.locator('#stage .note polyline').count(),2);
 await stroke([[450,600],[560,600]]);assert.deepEqual(await count(),[2,1]);
 await tab.fill('#inkColor','#0000ff');await stroke([[450,610],[560,615]]);assert.deepEqual(await count(),[2,1,1]);
 // 書いている間の「元に戻す」は線1本ずつ。足した線だけが取れる。
 await stroke([[450,620],[560,625]]);assert.deepEqual(await count(),[2,1,2]);await tab.keyboard.press('Control+z');assert.deepEqual(await count(),[2,1,1]);
 await tab.keyboard.press('Control+z');await tab.keyboard.press('Control+z');assert.deepEqual(await count(),[2]);await tab.fill('#inkColor','#ce2545');

 // 説明を書くと、一覧に先頭が出て、次の線からは新しい絵になる。
 await tab.locator('#noteLayers').selectOption({index:0});await describe('ここに右向きの矢印\n大きめに');
 assert.equal((await notes())[0].description,'ここに右向きの矢印\n大きめに');assert.deepEqual(await options('noteLayers'),['ここに右向きの矢印']);
 await shot('notepen-description');
 await tab.click('#draw');await stroke([[450,330],[620,330]]);assert.deepEqual(await count(),[2,1]);
 // 手でも分けたり、まとめたりできる。説明は、分けると最初の線に残り、まとめるとつながる。
 await button('近くの絵とまとめる').click();assert.deepEqual(await count(),[3]);assert.match((await notes())[0].description,/^ここに右向きの矢印/);
 await tab.keyboard.press('Control+z');assert.deepEqual(await count(),[2,1]);await tab.keyboard.press('Control+z');
 const before=await notes();await tab.locator('#noteLayers').selectOption({index:0});await button('線ごとに分ける').click();
 assert.deepEqual(await count(),[1,1]);assert.deepEqual((await notes()).map(b=>Boolean(b.description)),[true,false]);await tab.keyboard.press('Control+z');assert.deepEqual(await notes(),before);
 // 「次の線から新しい絵」を押すと、近くでも分かれる。
 await tab.click('#draw');await stroke([[100,800],[200,800]]);await button('次の線から新しい絵').click();await stroke([[100,810],[200,810]]);assert.deepEqual(await count(),[2,1,1]);
 await tab.keyboard.press('Control+z');await tab.keyboard.press('Control+z');

 // 選択、移動、Deleteキー、元に戻すは、まとまりで働く。
 await tab.click('#move');const old=(await notes())[0];
 await stroke([[500,300],[540,340]]);let now=(await notes())[0];assert.ok(Math.abs(now.x-old.x-40)<=1&&Math.abs(now.y-old.y-40)<=1);assert.deepEqual([now.points,now.starts,now.description],[old.points,old.starts,old.description]);
 await tab.keyboard.press('Control+z');assert.deepEqual(await notes(),[old]);
 await tab.mouse.click(...await at([520,300]));await tab.keyboard.press('Delete');assert.deepEqual(await notes(),[]);await tab.keyboard.press('Control+z');assert.deepEqual(await notes(),[old]);

 // 図形の指示にも説明を付けられる。入力中のDeleteキーは文字だけを消す。
 await tab.click('#addShape');await describe('ロゴを置く場所');assert.deepEqual(await options('noteLayers'),['ロゴを置く場所','ここに右向きの矢印']);
 const field=tab.getByLabel('説明',{exact:true});await field.focus();await tab.keyboard.press('Home');await tab.keyboard.press('Delete');assert.equal(await field.inputValue(),'ゴを置く場所');
 await field.fill('ロゴを置く場所');await field.press('Tab');

 // 説明は紙面にもPDFにも出ない。再読込、JSON、複製で残る。
 const printed=await pdf('notes.pdf');assert.match(printed.text,/本文の一つ目/);assert.doesNotMatch(printed.text,/矢印|ロゴ/);
 const kept=plain((await saved()).pages);await tab.reload();assert.deepEqual(plain((await saved()).pages),kept);
 const download=tab.waitForEvent('download');await tab.click('#save');const file=await (await download).path();
 await load(JSON.parse(await require('node:fs/promises').readFile(file,'utf8')));assert.deepEqual(plain((await saved()).pages),kept);
 await tab.click('#dupPage');assert.deepEqual(plain((await saved()).pages[1].blocks),kept[0].blocks);await tab.click('#undo');

 // どの生成でも、説明は絵の位置と形と一緒に届く。
 const check=r=>{
  const pen=r.notes.find(n=>n.kind==='pen'),shape=r.notes.find(n=>n.kind==='shape');
  assert.equal(pen.description,'ここに右向きの矢印\n大きめに');assert.equal(pen.strokes.length,2);assert.ok(!pen.points&&Math.abs(pen.strokes[0][0][0]-450)<3&&Math.abs(pen.x-446)<3);
  assert.equal(shape.description,'ロゴを置く場所');assert.match(r.snapshot,/^data:image\/png/);
 };
 await openPage(1);requests.length=0;await tab.click('#generate');await notice('修正案ができました');await tab.click('#redoAi');await notice('修正案ができました');
 assert.equal(requests.length,2);requests.forEach(check);assert.doesNotMatch(JSON.stringify((await saved()).pages[0].candidate),/矢印|ロゴ/);await tab.click('#discard');
 for(const [i,v] of [50,50,310,80].entries()){if(!i)await tab.locator('#noteLayers').selectOption({index:0});await tab.locator('#inspector .geom input').nth(i).fill(String(v));await tab.keyboard.press('Tab')}
 requests.length=0;await tab.click('#generateRange');await notice('修正案ができました');assert.equal(requests[0].mode,'range');check(requests[0]);await tab.click('#discard');
 // 残りのページにも同じ指示を置き、全ページで確かめる。
 const all=await saved();for(const p of all.pages.slice(1))p.blocks.push(...all.pages[0].blocks.filter(b=>b.note));await load(all);
 requests.length=0;await tab.click('#generateAll');await tab.locator('#busy').waitFor();await tab.waitForFunction(()=>document.querySelector('#busy').hidden);
 assert.equal(requests.length,3);requests.forEach(check);assert.ok(requests.some(r=>r.method==='tools')&&requests.some(r=>r.slideType));
 // 採用すると、絵のまとまりごと反映済みになる。次の線は加わらない。
 await openPage(1);await tab.click('#adopt');await openPage(1);const done=await notes();assert.ok(done.length===2&&done.every(b=>b.done&&b.description));
 assert.ok((await options('noteLayers')).includes('［反映済み］ここに右向きの矢印'));
 await tab.locator('#noteLayers').selectOption('' + done.find(b=>b.type==='ink').id);await tab.click('#draw');await stroke([[450,310],[600,310]]);assert.equal((await notes()).length,3);
});
