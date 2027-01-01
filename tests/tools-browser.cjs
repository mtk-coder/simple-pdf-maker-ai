// 編集の道具（移動とペン）の切り替えと、置いた指示の位置がAIへの依頼に入ることを、実際の画面で確かめる。
const assert=require('node:assert/strict');
const path=require('node:path');
const run=require('./browser-helper.cjs');

const text=(y,value,extra={})=>({type:'text',x:64,y,w:280,h:60,text:value,font:20,color:'#1b2634',level:'h3',colorTone:'text',...extra});
const memo=(x,y,value)=>({type:'text',note:true,x,y,w:300,h:60,text:value,font:20,color:'#7a1733',fill:'transparent'});
const doc=()=>({version:1,title:'架空の資料',width:794,height:1123,design:{template:'business',font:'gothic',line:'normal',sizes:{h1:38,h2:27,h3:20,h4:16,h5:13}},pages:[
 {title:'一',background:'#ffffff',tone:'bg',blocks:[text(60,'本文の一つ目'),text(260,'本文の二つ目'),memo(400,60,'もっと短く')]},
 {title:'二',background:'#ffffff',tone:'bg',method:'tools',blocks:[text(60,'二ページ目の本文'),memo(470,960,'ここに注意書きを足して')]},
 {title:'三',background:'#ffffff',tone:'bg',slideType:'message.bullets',blocks:[text(60,'三ページ目の本文'),memo(64,500,'大きくして')]}]});
const PIXEL=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64');

run('one tool at a time: the pen only draws, even over boxes; move selects; positions reach every kind of request',async({tab,requests,saved,notice,note,openPage,load})=>{
 const shot=name=>process.env.SHOTS&&tab.screenshot({path:path.join(process.env.SHOTS,name+'.png')});
 const blocks=async(n=0)=>(await saved()).pages[n].blocks,boxes=async n=>(await blocks(n)).filter(b=>b.type!=='ink'),lines=async n=>(await blocks(n)).filter(b=>b.type==='ink');
 const pressed=()=>tab.evaluate(()=>['move','draw'].filter(id=>document.getElementById(id).getAttribute('aria-pressed')==='true'));
 const at=async(x,y)=>{const r=await tab.locator('#stage').boundingBox(),k=r.width/794;return [r.x+x*k,r.y+y*k]};
 const cursor=async(x,y)=>{const p=await at(x,y);await tab.mouse.move(...p);return tab.evaluate(([x,y])=>getComputedStyle(document.elementFromPoint(x,y)).cursor,p)};
 const drag=async(from,to,up=true)=>{await tab.mouse.move(...await at(...from));await tab.mouse.down();await tab.mouse.move(...await at(...to),{steps:5});if(up)await tab.mouse.up()};
 const BODY=[100,80],MEMO=[450,80],HANDLE=[340,116],EMPTY=[200,800];

 // 初めは移動。箱の上は移動、つまみの上はサイズ変更のカーソル。
 await load(doc());assert.deepEqual(await pressed(),['move']);
 await tab.mouse.click(...await at(...BODY));
 assert.deepEqual([await cursor(...BODY),await cursor(...MEMO),await cursor(...HANDLE)],['move','move','nwse-resize']);

 // ペンでは、どこでもペンのカーソル。箱の上から書いても、選択も移動も大きさの変更もされず、続けて何本も書ける。
 await tab.click('#draw');assert.deepEqual(await pressed(),['draw']);
 for(const p of [BODY,MEMO,HANDLE,EMPTY])assert.equal(await cursor(...p),'crosshair',String(p));
 await shot('tools-pen');const before=await boxes();
 for(const [n,p] of [BODY,MEMO,HANDLE,EMPTY].entries()){
  await drag(p,[p[0]+60,p[1]+50]);
  assert.equal((await lines()).length,n+1);assert.deepEqual(await boxes(),before);assert.deepEqual(await pressed(),['draw']);
  assert.equal(await tab.locator('#stage .selected[data-id="'+before[0].id+'"]').count(),0);
  for(const q of [BODY,MEMO,HANDLE])assert.equal(await cursor(...q),'crosshair');
 }
 // 書いた直後の線は、Deleteキーでも「元に戻す」でも消せて、ペンのまま。ボタンをもう一度押しても、ペンのまま。
 await tab.keyboard.press('Delete');assert.equal((await lines()).length,3);
 await tab.keyboard.press('Control+z');assert.equal((await lines()).length,4);
 await tab.keyboard.press('Control+z');assert.equal((await lines()).length,3);assert.deepEqual(await pressed(),['draw']);
 await tab.click('#draw');assert.deepEqual(await pressed(),['draw']);

 // 「移動」かEscキーで戻る。戻ったら、選んで動かせる。
 await tab.click('#move');assert.deepEqual(await pressed(),['move']);assert.equal(await cursor(100,300),'move');
 await drag([100,300],[150,340]);let moved=await boxes();assert.ok(moved[1].x>before[1].x&&moved[1].y>before[1].y);assert.equal((await lines()).length,3);
 await tab.click('#undo');
 await tab.click('#draw');await tab.keyboard.press('Escape');assert.deepEqual(await pressed(),['move']);
 // 色や表示の欄を使った後でも効く。書きかけの線は捨てる。文字の入力中は、入力を変えない。
 for(const id of ['#inkColor','#showNotes','#zoom']){await tab.click('#draw');await tab.focus(id);await tab.keyboard.press('Escape');assert.deepEqual(await pressed(),['move'],id)}
 await tab.click('#draw');await drag(EMPTY,[300,850],false);await tab.keyboard.press('Escape');await tab.mouse.up();
 assert.deepEqual(await pressed(),['move']);assert.equal((await lines()).length,3);assert.equal(await tab.locator('#stage > .block:not(.preview-block)').count(),0);
 await tab.click('#draw');await tab.fill('#docTitle','書きかけ');await tab.keyboard.press('Escape');assert.equal(await tab.inputValue('#docTitle'),'書きかけ');assert.deepEqual(await pressed(),['draw']);
 await tab.evaluate(()=>{document.activeElement.blur();document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',isComposing:true,bubbles:true}))});assert.deepEqual(await pressed(),['draw']);

 // 追加と、一覧での選択は、すぐ動かせるように移動に戻す。
 for(const add of [()=>tab.click('#addText'),()=>tab.click('#addShape'),()=>tab.setInputFiles('#image',{name:'p.png',mimeType:'image/png',buffer:PIXEL}),()=>tab.locator('#layers').selectOption({index:0}),()=>tab.locator('#noteLayers').selectOption({index:0})]){
  await tab.click('#draw');await add();await tab.waitForFunction(()=>document.querySelector('#move').getAttribute('aria-pressed')==='true');
  assert.deepEqual(await pressed(),['move']);assert.equal(await tab.locator('#stage .selected .handle').count(),1);
 }

 // ページの切り替え、固定、元に戻すでは変えない。再読込と、比較では移動に戻る。
 await load(doc());await tab.click('#draw');
 await openPage(2);assert.deepEqual(await pressed(),['draw']);await openPage(1);
 await tab.click('#lock');assert.deepEqual(await pressed(),['draw']);await drag(BODY,[200,200]);assert.equal((await lines()).length,1);
 await tab.click('#undo');await tab.click('#undo');assert.deepEqual(await pressed(),['draw']);assert.ok(!(await saved()).pages[0].locked);
 await tab.reload();assert.deepEqual(await pressed(),['move']);

 // 生成を中止すると、ペンのまま。比較中は移動に戻り、どちらも押せない。
 await note('遅い処理');await tab.click('#draw');await tab.click('#generate');await tab.locator('#busy').waitFor();await tab.click('#cancelAi');await notice('中止しました');
 assert.deepEqual(await pressed(),['draw']);await tab.click('#undo');await tab.click('#undo');assert.ok(!(await blocks()).some(b=>b.text==='遅い処理'));
 requests.length=0;await tab.click('#generate');await notice('修正案ができました');
 assert.deepEqual(await pressed(),['move']);assert.ok(await tab.locator('#move').isDisabled()&&await tab.locator('#draw').isDisabled());
 await tab.click('#redoAi');await notice('修正案ができました');await tab.click('#discard');

 // どの生成でも、文字の指示は、置いた位置と大きさ、指示を重ねた画像と一緒に届く。
 const place=(r,value)=>{const n=r.notes.find(n=>n.text===value);return [n.kind,n.x,n.y,n.w,n.h]},SHORT=['text',400,60,300,60];
 assert.equal(requests.length,2);for(const r of requests){assert.equal(r.mode,'page');assert.ok(!r.method&&!r.slideType);assert.deepEqual(place(r,'もっと短く'),SHORT);assert.match(r.snapshot,/^data:image\/png/)}
 await tab.click('#addShape');
 for(const [i,v] of [50,50,310,80].entries()){await tab.locator('#inspector .geom input').nth(i).fill(String(v));await tab.keyboard.press('Tab')}
 requests.length=0;await tab.click('#generateRange');await notice('修正案ができました');
 assert.equal(requests[0].mode,'range');assert.deepEqual(place(requests[0],'もっと短く'),SHORT);assert.match(requests[0].snapshot,/^data:image\/png/);
 await tab.click('#discard');requests.length=0;
 await tab.click('#generateAll');await tab.locator('#busy').waitFor();await tab.waitForFunction(()=>document.querySelector('#busy').hidden);
 const sent=new Map(requests.map(r=>[r.page,r]));assert.deepEqual([...sent.keys()].sort(),[1,2,3]);assert.ok(requests.every(r=>r.mode==='all'&&/^data:image\/png/.test(r.snapshot)));
 assert.deepEqual(place(sent.get(1),'もっと短く'),SHORT);
 assert.equal(sent.get(2).method,'tools');assert.deepEqual(place(sent.get(2),'ここに注意書きを足して'),['text',470,960,300,60]);
 assert.equal(sent.get(3).slideType,'message.bullets');assert.deepEqual(place(sent.get(3),'大きくして'),['text',64,500,300,60]);

 // いつ送られるかを、指示の箱に書く。
 assert.match(await tab.textContent('#noteBox'),/「AIによる生成」などを押すと、AIに送られます/);
});
