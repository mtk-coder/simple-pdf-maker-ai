// 自動保存を、実際の画面で確かめる。再読込、タブの開き直し、アプリとブラウザーの再起動、大きい資料、容量不足、壊れたデータ、2つのタブ、古い資料。
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {spawn}=require('node:child_process');
const {raw,put,settled,ready,waitOnLoad}=require('./browser-helper.cjs');
const LEGACY='simple-pdf-maker-project.v1';
const text=(value,more={})=>({type:'text',x:64,y:100,w:400,h:60,text:value,font:20,...more});
const page=(title,...blocks)=>({title,background:'#ffffff',tone:'bg',blocks});
const doc=(title,...pages)=>({version:1,title,width:794,height:1123,design:{template:'business',font:'gothic',line:'normal'},pages});

async function serve(port=0){
 const child=spawn(process.env.PYTHON||(process.platform==='win32'?'python':'python3'),['tests/fake_server.py','--port',String(port)],{stdio:['ignore','pipe','ignore']});
 const url=await new Promise((ok,no)=>{child.stdout.once('data',s=>ok(s.toString().match(/http:\/\/127\.0\.0\.1:\d+/)[0]));child.once('exit',no);child.once('error',no)});
 return {url,stop:()=>new Promise(ok=>{child.once('exit',ok);child.kill()})};
}
const scenarios={
 'reload, reopened tab, app and browser restart':async({context,url,restart})=>{
  let tab=await open(context,url);
  await load(tab,doc('架空の資料',page('一',text('本文1')),page('二',text('直す',{note:true})),page('三')));
  await openPage(tab,2);await tab.click('#generate');await notice(tab,'修正案ができました');
  await openPage(tab,3);await tab.click('#lock');await tab.click('#tabSettings');await tab.click('#setText');
  const same=async()=>{
   const d=JSON.parse(await raw(tab));assert.deepEqual([d.pages.length,Boolean(d.pages[1].candidate),d.pages[2].locked],[3,true,true]);
   assert.match(await tab.locator('#outline li').nth(2).innerText(),/固定/);assert.ok(await tab.locator('#outline li').nth(2).locator('.active').count());
   assert.ok(await tab.locator('#panelText').isVisible());assert.match(await state(tab),/^保存済み/);
  };
  await settled(tab);await same();await tab.reload();await same();
  const next=await open(context,url);await tab.close();tab=next;await same();
  context=await restart();tab=await open(context,url);await same();
  // 入力欄を離れる前の文字と、待ち時間の前の変更も残る。
  await tab.click('#tabPage');await openPage(tab,1);await tab.locator('#layers').selectOption({index:0});await tab.fill('#inspector textarea','確定前の文字');await tab.reload();
  assert.equal(JSON.parse(await raw(tab)).pages[0].blocks[0].text,'確定前の文字');assert.equal(await tab.evaluate(()=>Object.keys(localStorage).filter(k=>k.includes('exit')).length),0);
  await tab.click('#addText');await tab.close();tab=await open(context,url);assert.equal(JSON.parse(await raw(tab)).pages[0].blocks.length,2);
  // 生成中に再読込しても、元のページは無事。
  await tab.fill('#inspector textarea','').catch(()=>{});await tab.locator('#noteLayers').selectOption({index:0});await tab.fill('#inspector textarea','遅い処理');await tab.press('#inspector textarea','Tab');
  const before=JSON.parse(await raw(tab)).pages[0];await tab.click('#generate');await tab.locator('#busy').waitFor();await tab.reload();
  assert.deepEqual(JSON.parse(await raw(tab)).pages[0],before);assert.ok(await tab.locator('#busy').isHidden());assert.ok(await tab.locator('#generate').isEnabled());
 },
 'half-filled form comes back, and cancelling it changes nothing':async({context,url})=>{
  const tab=await open(context,url),field=()=>tab.locator('#typeForm [data-field="common.message"] textarea');
  await tab.click('#addPage');await tab.click('.picker-auto');await tab.click('#chooseType');await tab.locator('#typePicker .picker-type').first().click();
  await tab.click('#fillType');await tab.reload();assert.ok(await tab.locator('#typeForm').isHidden(),'変えていなければ開き直さない');
  await tab.click('#fillType');await field().fill('書きかけ');const before=await raw(tab);
  for(let i=0;i<2;i++){await tab.reload();await notice(tab,'開き直しました');assert.equal(await field().inputValue(),'書きかけ')}
  assert.deepEqual(plain(await raw(tab)),plain(before));
  await tab.keyboard.press('Escape');await tab.reload();assert.ok(await tab.locator('#typeForm').isHidden());
  await tab.click('#fillType');await field().fill('残す入力');await tab.reload();await tab.locator('#typeForm button[type=submit]').click();
  assert.equal(JSON.parse(await raw(tab)).pages[1].input.common.message,'残す入力');
 },
 '100 pages with more images than localStorage could hold':async({context,url})=>{
  const tab=await open(context,url),src=await noise(tab,500,400),image=()=>({type:'image',x:20,y:200,w:300,h:200,src});
  const big=doc('大きい資料',...Array.from({length:100},(_,i)=>page(`章${i+1}`,text(`本文${i+1}`),...(i%8===0?[image()]:[]))));
  assert.ok(JSON.stringify(big).length>8e6);
  await load(tab,big);await settled(tab);assert.match(await state(tab),/^保存済み/);
  await openPage(tab,100);await tab.fill('#pageTitle','最後');await tab.press('#pageTitle','Tab');await settled(tab);await tab.reload();
  const d=JSON.parse(await raw(tab));assert.deepEqual([d.pages.length,d.pages[99].title,d.pages.flatMap(p=>p.blocks).filter(b=>b.src===src).length],[100,'最後',13]);
  // 控えに入らない大きさで、保存の前に閉じようとしたら引き止める。
  await tab.fill('#docTitle','まだ保存していない');await tab.press('#docTitle','Tab');
  let asked=false;tab.once('dialog',async d=>{asked=d.type()==='beforeunload';await d.dismiss()});
  await tab.close({runBeforeUnload:true});await tab.waitForTimeout(500);assert.ok(asked);
  await settled(tab);assert.equal(JSON.parse(await raw(tab)).title,'まだ保存していない');
 },
 'full storage keeps the last saved copy, points to JSON, and recovers':async({context,url})=>{
  // 実際の容量制限は再現できないため、決めた長さを超える資料の書き込みを、容量不足の中断に置き換える。
  await context.addInitScript(()=>{const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(value,key){
   const limit=Number(localStorage.getItem('test-limit')??Infinity),request=put.call(this,value,key);
   if(key==='doc'&&value.length>limit){Object.defineProperty(this.transaction,'error',{value:new DOMException('full','QuotaExceededError')});queueMicrotask(()=>this.transaction.abort())}
   return request;
  }});
  const tab=await open(context,url),quota=n=>tab.evaluate(n=>n?localStorage.setItem('test-limit',n):localStorage.removeItem('test-limit'),n),title=async v=>{await tab.fill('#docTitle',v);await tab.press('#docTitle','Tab')};
  await load(tab,doc('容量',page('一',text('直す',{note:true}))));await tab.click('#generate');await notice(tab,'修正案ができました');await tab.click('#adopt');await notice(tab,'採用しました');
  await title('控えあり');const good=await raw(tab),size=good.length;assert.ok(JSON.parse(good).pages[0].before);
  // 控えを除けば入るときは、本体を保存し、除いたものを知らせる。
  await quota(size-50);await title('控えなし');await tab.locator('#saveAlert').filter({hasText:'「生成前に戻す」の控えを除いて保存しました'}).waitFor();
  const slim=await raw(tab);assert.deepEqual([JSON.parse(slim).title,'before' in JSON.parse(slim).pages[0]],['控えなし',false]);
  await quota(10);await title('入らない');
  await tab.locator('#saveAlert').filter({hasText:'保存容量を超えた'}).waitFor();assert.equal(await state(tab),'保存できません');assert.equal(await raw(tab),slim);
  const download=tab.waitForEvent('download');await tab.locator('#saveAlert button',{hasText:'JSONを保存'}).click();assert.equal(JSON.parse(await fs.readFile(await (await download).path(),'utf8')).title,'入らない');
  // 保存できないまま再読込を繰り返しても、控えから続けられ、控えは増えない。
  await tab.reload();await tab.click('#addText');await tab.reload();assert.equal(await tab.locator('#layers option,#noteLayers option').count(),JSON.parse(slim).pages[0].blocks.length+1);assert.ok(await tab.locator('#saveOthers').isHidden());assert.equal(await tab.inputValue('#docTitle'),'入らない');await tab.locator('#saveAlert').filter({hasText:'保存容量を超えた'}).waitFor();
  await quota();await title('入った');await tab.locator('#saveBox[data-state=saved]').waitFor();assert.ok(await tab.locator('#saveAlert').isHidden());
  const last=JSON.parse(await raw(tab));assert.deepEqual([last.title,Boolean(last.pages[0].before)],['入った',true]);
 },
 'broken data and an unusable database never stop the app or lose the original':async({context,url})=>{
  let tab=await open(context,url);await settled(tab);
  for(const broken of ['{"version":1','null','{"version":9,"pages":[{}]}']){
   await put(tab,broken);await tab.reload();await notice(tab,'自動保存を停止しました');
   await tab.click('#addText');await tab.reload();assert.equal(await raw(tab),broken);
   // 止まっている間の変更は、上書きせずに別の控えとして差し出す。
   await tab.locator('#saveOthers').filter({hasText:'控えが残っています'}).waitFor();
   const download=tab.waitForEvent('download');await tab.getByText('前に保存しきれなかった変更を退避').click();assert.equal(JSON.parse(await fs.readFile(await (await download).path(),'utf8')).pages[0].blocks.length,1);
   tab.once('dialog',d=>d.accept());await tab.getByText('この控えを消す').click();assert.ok(await tab.locator('#saveOthers').isHidden());
  }
  // 読めない資料に続く控えがあっても、元のデータは上書きしない。
  await put(tab,'{壊れた');await tab.reload();await tab.evaluate(json=>new Promise(ok=>{const r=indexedDB.open('simple-pdf-maker',1);r.onsuccess=()=>{const q=r.result.transaction('autosave').objectStore('autosave').get('meta');q.onsuccess=()=>{localStorage.setItem('simple-pdf-maker-exit.test',JSON.stringify({base:q.result.rev,tab:'test',at:1})+'\n'+json);r.result.close();ok()}}}),JSON.stringify(doc('続き',page('一'))));
  await tab.reload();await notice(tab,'自動保存を停止しました');await tab.locator('#saveOthers').filter({hasText:'控えが残っています'}).waitFor();assert.equal(await raw(tab),'{壊れた');
  tab.once('dialog',d=>d.accept());await tab.click('#saveState');await tab.click('#eraseSaved');await notice(tab,'保存した内容を消しました');
  assert.equal(await raw(tab),null);assert.ok(await tab.locator('#saveOthers').isHidden());assert.equal(await tab.getByText('自動保存を再開',{exact:true}).count(),0);
  await tab.click('#addText');assert.equal(JSON.parse(await raw(tab)).pages[0].blocks.length,1);await tab.close();
  tab=await context.newPage();await tab.addInitScript(()=>{IDBFactory.prototype.open=()=>{throw Error('使えない')}});waitOnLoad(tab);await tab.goto(url);
  await notice(tab,'自動保存を利用できません');assert.equal(await state(tab),'保存できません');await tab.click('#addText');assert.equal(await tab.locator('#stage .block').count(),1);
 },
 'two tabs never overwrite each other silently':async({context,url})=>{
  const title=async(tab,value)=>{await tab.fill('#docTitle',value);await tab.press('#docTitle','Tab')},alert=tab=>tab.locator('#saveAlert').filter({hasText:'別のタブ'});
  const a=await open(context,url);await load(a,doc('最初',page('一',text('本文'))));await settled(a);
  const b=await open(context,url);await title(b,'Bの題');await settled(b);await alert(a).waitFor();
  await title(a,'Aの題');await a.waitForTimeout(800);assert.equal(JSON.parse(await raw(b)).title,'Bの題');
  await a.click('#saveAlert button:has-text("読み込む")');await notice(a,'別のタブの内容を読み込みました');assert.equal(await a.inputValue('#docTitle'),'Bの題');
  await a.click('#undo');assert.equal(await a.inputValue('#docTitle'),'Aの題');await settled(a);assert.equal(JSON.parse(await raw(a)).title,'Aの題');
  await alert(b).waitFor();await title(b,'Bの二つ目');b.once('dialog',d=>d.dismiss());await b.click('#saveAlert button:has-text("上書き")');assert.equal(JSON.parse(await raw(a)).title,'Aの題');
  // 選ばずに閉じても、その変更は控えとして残り、今の資料は変わらない。
  await b.reload();assert.equal(await b.inputValue('#docTitle'),'Aの題');await b.getByText('前に保存しきれなかった変更を退避').waitFor();
  await title(a,'Aの次');await settled(a);await alert(b).waitFor();await title(b,'Bで上書き');b.once('dialog',d=>d.accept());await b.click('#saveAlert button:has-text("上書き")');
  await b.locator('#saveBox[data-state=saved]').waitFor();assert.equal(JSON.parse(await raw(b)).title,'Bで上書き');await alert(a).waitFor();
 },
 'documents saved by the previous version move over once':async({context,url})=>{
  const tab=await open(context,url),legacy=v=>tab.evaluate(([k,v])=>localStorage.setItem(k,v),[LEGACY,v]),left=()=>tab.evaluate(k=>localStorage.getItem(k),LEGACY);
  const old=doc('以前の版の資料',page('一',text('以前の本文')));old.pages[0].before={background:'#ffffff',blocks:[text('生成前')]};
  await legacy(JSON.stringify(old));await tab.reload();assert.equal(await tab.inputValue('#docTitle'),'以前の版の資料');
  const d=JSON.parse(await raw(tab));assert.equal(d.pages[0].before.blocks[0].text,'生成前');assert.equal(await left(),null);
  await tab.reload();assert.equal(await tab.inputValue('#docTitle'),'以前の版の資料');
  // 保存先に資料があるときに以前の版が書いた内容は、混ぜずに差し出す。
  await legacy(JSON.stringify(doc('古い画面の変更',page('一'))));await tab.reload();assert.equal(await tab.inputValue('#docTitle'),'以前の版の資料');await tab.getByText('前に保存しきれなかった変更を退避').waitFor();assert.ok(await left());
  tab.once('dialog',d=>d.accept());await tab.click('#saveState');await tab.click('#eraseSaved');await notice(tab,'保存した内容を消しました');assert.equal(await left(),null);
  // 読めない以前の資料も、消さずに止まる。
  await legacy('{壊れた');await tab.reload();await notice(tab,'自動保存を停止しました');await tab.click('#addText');assert.equal(await left(),'{壊れた');assert.equal(await raw(tab),null);
  tab.once('dialog',d=>d.accept());await tab.getByText('自動保存を再開',{exact:true}).click();await notice(tab,'自動保存を再開しました');assert.equal(await left(),null);assert.ok(await raw(tab));
 },
};
const errors=[];
async function open(context,url){const tab=waitOnLoad(await context.newPage());tab.setDefaultTimeout(8000);tab.on('pageerror',e=>errors.push(e.message));await tab.goto(url);return tab}
const notice=(tab,value)=>tab.locator('#notice').filter({hasText:value}).waitFor();
const state=tab=>tab.textContent('#saveState');
const plain=json=>JSON.parse(json,(k,v)=>k==='id'?undefined:v);
const openPage=(tab,n)=>tab.locator('#outline li').nth(n-1).locator('button').first().click();
const load=async(tab,value)=>{await tab.setInputFiles('#open',{name:'a.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(value))});await notice(tab,'JSONを読み込みました')};
const noise=(tab,w,h)=>tab.evaluate(([w,h])=>{const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d'),d=g.createImageData(w,h);for(let i=0;i<d.data.length;i++)d.data[i]=i%4===3?255:Math.random()*256;g.putImageData(d,0,0);return c.toDataURL('image/png')},[w,h]);

// シナリオごとに、別のサーバーと一時的なブラウザーを使う。同時に4つまで。
async function runOne([name,test]){
 const folder=await fs.mkdtemp(path.join(os.tmpdir(),'pdf-maker-test-'));let server=await serve(),context;const {url}=server;
 const launch=async()=>context=await chromium.launchPersistentContext(folder,{executablePath:process.env.CHROMIUM,viewport:{width:1440,height:1000}});
 try{
  await test({context:await launch(),url,restart:async()=>{await context.close();await server.stop();server=await serve(new URL(url).port);return launch()}});
  console.log('PASS: '+name);
 }catch(e){console.error('FAIL: '+name);console.error(e);process.exitCode=1}
 finally{await context?.close();await server.stop();await fs.rm(folder,{recursive:true,force:true,maxRetries:5})}
}
(async()=>{
 const queue=Object.entries(scenarios).filter(([name])=>name.includes(process.argv[2]??''));
 await Promise.all(Array.from({length:4},async()=>{while(queue.length)await runOne(queue.shift())}));
 assert.deepEqual(errors,[]);
})().catch(e=>{console.error(e);process.exitCode=1});
