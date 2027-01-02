// 指示とブロックを別の箱で見分けられることと、Deleteキーでの削除を、実際の画面で確かめる。
const assert=require('node:assert/strict');
const path=require('node:path');
const run=require('./browser-helper.cjs');

const text=(y,value,extra={})=>({type:'text',x:64,y,w:280,h:50,text:value,font:20,color:'#1b2634',level:'h3',colorTone:'text',...extra});
const memo=(y,value,extra={})=>({type:'text',note:true,x:400,y,w:300,h:60,text:value,font:20,color:'#7a1733',fill:'transparent',...extra});
const line=(x,y)=>({type:'ink',note:true,x,y,w:60,h:40,color:'#ce2545',stroke:4,points:[[0,0],[1,1]]});
const doc=()=>({version:1,title:'架空の資料',width:794,height:1123,design:{template:'business',font:'gothic',line:'normal',sizes:{h1:38,h2:27,h3:20,h4:16,h5:13}},pages:[
 {title:'一',background:'#ffffff',tone:'bg',blocks:[text(60,'本文の一つ目'),text(160,'本文の二つ目'),text(260,'本文の三つ目'),memo(60,'秘密の指示'),memo(4,'上端の指示',{x:64,w:200,h:30}),{type:'shape',note:true,shape:'rect',x:400,y:200,w:200,h:80,fill:'#dcecfb'},line(400,400),line(470,400),line(400,800),memo(900,'済んだ指示',{done:true})]},
 {title:'二',background:'#ffffff',tone:'bg',blocks:[text(60,'二ページ目の本文')]}]});

run('instructions have their own box; Delete removes notes and blocks, never while typing; undo and reload agree',async({tab,requests,saved,notice,note,openPage,load,pdf})=>{
 const shot=name=>process.env.SHOTS&&tab.screenshot({path:path.join(process.env.SHOTS,name+'.png')});
 const options=id=>tab.locator(`#${id} option`).allTextContents();
 const blocks=async(n=0)=>(await saved()).pages[n].blocks;
 const pick=async value=>{const b=(await blocks()).find(b=>b.text===value);await tab.locator(`#stage [data-id="${b.id}"]`).click()};
 const has=async value=>(await blocks()).some(b=>b.text===value);

 // 一覧は2つの箱に分かれ、どちらにも見出しがある。紙面の指示には「AIへの指示」と付き、ブロックには付かない。
 await load(doc());await shot('instructions-page');
 assert.deepEqual(await options('noteLayers'),['［反映済み］済んだ指示','ペン線','ペン線','ペン線','図形','上端の指示','秘密の指示']);
 assert.deepEqual(await options('layers'),['本文の三つ目','本文の二つ目','本文の一つ目']);
 assert.equal(await tab.getByRole('region',{name:'ブロック配置への指示'}).locator('#noteLayers').count(),1);assert.equal(await tab.getByRole('region',{name:'ブロック'}).locator('#layers').count(),1);
 assert.deepEqual(await tab.locator('.note-tag').allTextContents(),Array(5).fill('AIへの指示'),'続けて書いたペンの線は1つにまとめ、離れた線には付ける');
 assert.equal(await tab.locator('#stage .preview-block:not(.note) .note-tag').count(),0);
 const paper=await tab.locator('#stage').boundingBox();
 for(const tag of await tab.locator('.note-tag').all())assert.ok((await tag.boundingBox()).y>=paper.y-1,'上端の指示の見出しも紙面の中に出る');
 // 反映済みの指示は、一覧で選ぶと表示する。指示を隠していても、選べば見える。
 await tab.uncheck('#showNotes');assert.equal(await tab.locator('#stage .note').count(),0);
 await tab.locator('#noteLayers').selectOption({index:0});assert.ok(await tab.isChecked('#showNotes'));
 assert.equal(await tab.locator('.note-tag').filter({hasText:'反映済みの指示'}).count(),1);assert.match(await tab.textContent('#inspector'),/^選んだ指示/);
 await tab.locator('#layers').selectOption({index:0});assert.equal(await tab.inputValue('#noteLayers'),'');assert.match(await tab.textContent('#inspector'),/^選んだブロック/);

 // 指示も見出しも、PDFに出ない。
 const printed=await pdf('boxes.pdf');assert.match(printed.text,/本文の一つ目/);assert.doesNotMatch(printed.text,/指示/);
 assert.equal(await tab.locator('#printer .note,#printer .note-tag').count(),0);

 // 紙面で選んで削除。指示もブロックも、1回で消えて1回で戻る。
 const before=await blocks();
 for(const value of ['秘密の指示','本文の二つ目']){
  await pick(value);await tab.keyboard.press('Delete');
  assert.deepEqual(await blocks(),before.filter(b=>b.text!==value));
  await tab.keyboard.press('Control+z');assert.deepEqual(await blocks(),before);
 }
 // 一覧で選んで削除。続けて選べば、いくつでも消せる。
 for(const id of ['noteLayers','layers']){await tab.locator('#'+id).selectOption({index:1});await tab.focus('#'+id);await tab.keyboard.press('Delete')}
 assert.equal((await blocks()).length,before.length-2);assert.ok(!await has('本文の二つ目'));
 await tab.keyboard.press('Delete');assert.equal((await blocks()).length,before.length-2,'何も選んでいなければ消えない');
 await tab.keyboard.press('Control+z');await tab.keyboard.press('Control+z');assert.deepEqual(await blocks(),before);
 // 追加した直後と、追加のボタンや入力欄を使った後に紙面で選んだときも効く。画面のボタンでも消せる。
 await tab.click('#addShape');assert.equal((await blocks()).length,before.length+1);await tab.keyboard.press('Delete');assert.deepEqual(await blocks(),before);
 await tab.fill('#docTitle','直した資料名');await pick('本文の一つ目');assert.equal((await saved()).title,'直した資料名');
 await tab.keyboard.press('Delete');assert.ok(!await has('本文の一つ目'));await tab.click('#undo');
 await pick('秘密の指示');await tab.click('#delete');assert.ok(!await has('秘密の指示'));await tab.click('#undo');assert.deepEqual(await blocks(),before);

 // 入力欄、変換中、ダイアログの中では、要素を消さない。
 await pick('秘密の指示');
 const field=tab.locator('#inspector textarea');
 await field.focus();await tab.keyboard.press('Home');await tab.keyboard.press('Delete');assert.equal(await field.inputValue(),'密の指示');
 await tab.keyboard.press('Tab');assert.ok(await has('密の指示'));await tab.click('#undo');assert.deepEqual(await blocks(),before);
 await pick('本文の一つ目');
 for(const at of ['#docTitle','#pageTitle','#inspector .geom input >> nth=0','#inspector select','#inspector input[type=checkbox] >> nth=0','#zoom','#showNotes','#chooseType']){await tab.focus(at);await tab.keyboard.press('Delete');assert.equal((await blocks()).length,before.length,at)}
 await tab.evaluate(()=>{document.activeElement.blur();document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'Delete',isComposing:true,bubbles:true}))});assert.equal((await blocks()).length,before.length);
 await tab.click('#chooseType');await tab.locator('.picker-groups button').first().focus();await tab.keyboard.press('Delete');await tab.keyboard.press('Control+z');
 await tab.keyboard.press('Escape');assert.deepEqual(await blocks(),before);assert.equal((await saved()).title,'直した資料名');

 // 固定したページは、手での編集と同じく削除でき、戻せる。
 await tab.click('#lock');await pick('本文の三つ目');await tab.keyboard.press('Delete');
 assert.ok(!await has('本文の三つ目')&&(await saved()).pages[0].locked);
 await tab.keyboard.press('Control+z');assert.deepEqual(await blocks(),before);await tab.click('#lock');

 // 削除は自動保存に残り、消した指示はAIへ渡らない。AIへ渡す形は変わらない。
 await pick('上端の指示');await tab.keyboard.press('Delete');const kept=await saved();
 await tab.reload();assert.deepEqual(plain(await saved()),plain(kept));assert.ok(!(await options('noteLayers')).includes('上端の指示'));
 await tab.click('#generate');await notice('修正案ができました');
 assert.deepEqual(requests[0].notes.flatMap(n=>n.text??[]),['秘密の指示']);assert.equal(requests[0].notes.length,5);
 // 比較中は選べず、消えない。
 assert.ok(await tab.locator('#noteLayers').isDisabled()&&await tab.locator('#delete').isDisabled());
 const waiting=await saved();await tab.keyboard.press('Delete');assert.deepEqual(await saved(),waiting);await tab.click('#discard');

 // 生成中は消えない。
 await openPage(2);assert.ok(await tab.isVisible('#noNotes')&&!await tab.isVisible('#noteLayers'));
 await note('遅い処理');const busy=await saved();await tab.click('#generate');await tab.locator('#busy').waitFor();
 await tab.keyboard.press('Delete');await tab.evaluate(()=>document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'Delete',bubbles:true})));
 await tab.click('#cancelAi');await notice('中止しました');assert.deepEqual(await saved(),busy);
});
const plain=v=>JSON.parse(JSON.stringify(v,(k,x)=>k==='id'?undefined:x));
