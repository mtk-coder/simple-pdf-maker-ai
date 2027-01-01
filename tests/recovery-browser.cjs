// JSONの検証と自動保存の復旧で、共通デザイン・指示・修正案・固定が失われないことを、実際の画面で確かめる。
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const run=require('./browser-helper.cjs');

const text=(y,value)=>({type:'text',x:64,y,w:500,h:44,text:value,font:20,level:'h3',colorTone:'text'});
const page=n=>({title:`章${n}`,background:'#ffffff',tone:'bg',blocks:[text(100,`本文${n}`)]});
const plain=v=>JSON.parse(JSON.stringify(v,(k,x)=>k==='id'?undefined:x));
const edit=(v,f)=>{const c=JSON.parse(JSON.stringify(v));f(c);return JSON.stringify(c)};

run('strict import and autosave recovery keep the shared design, notes, pending proposal and page lock',async({tab,saved,notice,note,openPage,load,pdf,setSize,KEY})=>{
 const raw=()=>tab.evaluate(k=>localStorage.getItem(k),KEY);
 const restart=async value=>{await tab.evaluate(([k,v])=>localStorage.setItem(k,v),[KEY,value]);await tab.reload()};
 const upload=body=>tab.setInputFiles('#open',{name:'a.json',mimeType:'application/json',buffer:Buffer.from(body)});
 // 守るべき状態を画面で作る: 1ページ目に指示、2ページ目に修正案、3ページ目を固定。
 await load({version:1,title:'架空の資料',width:794,height:1123,design:{template:'natural',font:'mincho',line:'wide',sizes:{h1:46,h2:32,h3:24,h4:20,h5:16}},pages:[1,2,3].map(page)});
 await note('見出しを大きく');
 await openPage(3);await tab.click('#lock');await tab.click('#tabSettings');await tab.selectOption('#designTemplate','pop');await tab.click('#tabPage');
 await openPage(2);await tab.click('#generate');await notice('修正案ができました');
 const good=await saved(),goodRaw=await raw();
 assert.ok(good.pages[0].blocks[1].note&&good.pages[1].candidate&&good.pages[2].locked);
 assert.deepEqual([good.design.template,good.pages[2].design.template],['pop','natural']);

 // 壊れたJSONを開いても、今の資料は変わらない。
 for(const [body,message] of [['{','JSONの書式'],
  [edit(good,d=>{d.pages[0].blocks[1].text=42}),'1ページ目の2番目のブロック'],
  [edit(good,d=>{d.pages[1].candidate.blocks[0].type='video'}),'2ページ目の修正案の1番目のブロック']]){
  await upload(body);await notice(message);await notice('現在の資料は変更していません');
  assert.equal(await raw(),goodRaw);assert.equal(await tab.locator('#panes figure').count(),2);
 }
 // 以前の形式は開ける。元に戻すと、開く前の状態がすべて戻る。
 await load({version:1,title:'旧',pages:[{blocks:[{type:'text',text:'旧い本文',font:33}]}]});
 const old=await saved();assert.deepEqual([old.design.template,old.pages[0].blocks[0].font],['original',33]);
 await tab.click('#undo');assert.deepEqual(await saved(),good);

 // 本体、修正案のどちらが壊れていても、自動保存を止めて元のデータを残す。
 for(const broken of [edit(good,d=>{d.pages[0].blocks[0].type='video'}),edit(good,d=>{d.pages[1].candidate.blocks=null})]){
  await restart(broken);await notice('自動保存を停止しました');
  await note('停止中の指示');await tab.click('#generate');await notice('修正案ができました');
  await tab.click('#adopt');await notice('自動保存を停止中');await tab.click('#lock');await setSize('h1',50);await tab.click('#tabPage');
  assert.equal(await raw(),broken,'停止中は、生成・採用・固定・デザインの変更でも上書きしない');
  const download=tab.waitForEvent('download');await tab.getByText('復元できなかった資料を退避').click();
  assert.equal(await fs.readFile(await (await download).path(),'utf8'),broken);
  // 退避したJSONを直して開き、自動保存を再開すると、すべて元どおりになる。
  await upload(goodRaw);await tab.locator('#outline li').nth(2).waitFor();
  tab.once('dialog',d=>d.accept());await tab.getByText('自動保存を再開',{exact:true}).click();await notice('自動保存を再開しました');
  assert.deepEqual(plain(await saved()),plain(good));
  await tab.reload();await tab.click('#pageDown');await tab.click('#undo');
  assert.deepEqual(plain(await saved()),plain(good),'再読込して保存し直しても同じ');
  assert.equal(await tab.getByText('自動保存を再開',{exact:true}).count(),0);
 }
 // 復旧した後も、それぞれの機能が続きから使える。
 assert.match(await tab.locator('#outline').innerText(),/未採用[\s\S]*固定/);
 assert.equal(await tab.locator('#layers option').filter({hasText:'［指示］見出しを大きく'}).count(),1);
 await openPage(2);await tab.click('#adopt');await notice('採用しました');
 await openPage(3);assert.ok(await tab.locator('#generate').isDisabled());
 const out=await pdf('recovered.pdf');
 assert.equal(out.pages,3);assert.match(out.text,/生成した表題2/);assert.doesNotMatch(out.text,/見出しを大きく/);

 // 以前の形式の自動保存も、止まらずに復元できる。
 await restart(JSON.stringify({version:1,title:'旧',width:794,height:1123,pages:[{title:'1',background:'#ffffff',blocks:[{type:'text',text:'旧い本文'}]}]}));
 assert.match(await tab.locator('#stage').textContent(),/旧い本文/);assert.equal(await tab.textContent('#notice'),'');
 // 見出しが上限の長さでも、複製したページを含めて復元できる。
 await load({version:1,pages:[{title:'題'.repeat(140),blocks:[]}]});await tab.click('#dupPage');await tab.reload();
 assert.equal(await tab.locator('#outline li').count(),2);assert.equal(await tab.textContent('#notice'),'');
});
