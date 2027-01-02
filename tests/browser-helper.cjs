// 画面のテストで共通に使う準備。サーバーは本物で、Codexだけを模擬する。
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {spawn,execFileSync}=require('node:child_process');
const {STALL,until,step,pick}=require('./waiting.cjs');

// 自動保存の中身を直接読み書きする。put は版も変えるので、ほかのタブが保存したのと同じになる。
const db=(tab,json)=>tab.evaluate(json=>new Promise((ok,no)=>{
 const r=indexedDB.open('simple-pdf-maker',1);r.onupgradeneeded=()=>r.result.createObjectStore('autosave');r.onerror=()=>no(r.error);
 r.onsuccess=()=>{const d=r.result,t=d.transaction('autosave',json===undefined?'readonly':'readwrite'),s=t.objectStore('autosave'),q=json===undefined?s.get('doc'):s.put(json,'doc');if(json!==undefined)s.put({rev:crypto.randomUUID(),at:Date.now()},'meta');t.oncomplete=()=>{d.close();ok(json===undefined?q.result??null:null)};t.onabort=()=>no(t.error)};
}),json);
const ready=tab=>tab.waitForFunction(()=>document.documentElement.dataset.ready==='true');
// 保存を待ってから読む。止まっているときは、残っている元のデータを返す。
const settled=tab=>tab.waitForFunction(()=>document.documentElement.dataset.ready==='true'&&document.querySelector('#saveBox').dataset.state!=='saving');
// メニューや折りたたみの中の部品は、使う人と同じように、見出しを押して開いてから使う。開いたままのメニューは、外のものを使う前に閉じる。
async function reach(tab,selector){
 const at=tab.locator(selector).first();if(!await at.count())return;
 const mark=(mine,name)=>at.evaluate((el,[mine,name])=>{
  const inside=e=>mine===e.contains(el);document.querySelectorAll('[data-reach]').forEach(e=>delete e.dataset.reach);
  const found=[...document.querySelectorAll(name)].find(d=>inside(d)&&d.open!==mine&&!(mine&&d.querySelector('summary').contains(el))&&d.checkVisibility());
  if(found)found.querySelector('summary').dataset.reach='';return Boolean(found);
 },[mine,name]);
 if(await mark(false,'details.menu'))await tab.locator('[data-reach]').click();
 if(await mark(true,'details.menu,#arrangeMore,#place'))await tab.locator('[data-reach]').click();
}
function withMenus(tab){
 for(const name of ['click','fill','selectOption']){const original=tab[name].bind(tab);tab[name]=async(selector,...args)=>{
  // 「設定」と「設定を閉じる」。テストでは、もうその状態なら何もしない。
  const wanted={'#tabSettings':'true','#tabPage':'false'}[selector];if(name==='click'&&wanted&&await tab.getAttribute('#tabSettings','aria-expanded')===wanted)return;
  await reach(tab,selector);return original(selector,...args);
 }}
 return tab;
}
// 開いた直後と再読込の直後は、復元が終わるまで待つ。
// 初めて開いたときの種類の選択は、page-start-browser.cjs だけで確かめる。ほかのテストは、使ったことのあるブラウザーとして始める。
// 1つの操作や表示を待つ上限は、進み具合が止まったと見なす時間と同じにする。
function waitOnLoad(tab){tab.setDefaultTimeout(STALL);tab.addInitScript(()=>{try{localStorage.setItem('simple-pdf-maker-welcomed','1')}catch{}});for(const name of ['goto','reload']){const original=tab[name].bind(tab);tab[name]=async(...args)=>{const r=await original(...args);await ready(tab);return r}}return withMenus(tab)}
const raw=async tab=>{await settled(tab);return db(tab)};
const put=async(tab,json)=>{await settled(tab);await db(tab,json)};
// 生成の終わりとお知らせは、進み具合（「n / mページ」など）が動いている間は待ち、止まったら失敗にする。
const watch=(tab,done,what)=>until(async()=>{
 if(await done())return {done:true};
 const [busy,told]=await tab.evaluate(()=>[document.querySelector('#busy').hidden?'':document.querySelector('#busyText').textContent,document.querySelector('#notice').textContent]);
 return {step:step(busy),about:`${what}。進み具合: ${busy||'生成中ではない'}。今のお知らせ: ${told}`};
});
const notice=(tab,text)=>watch(tab,()=>tab.locator('#notice').filter({hasText:text}).isVisible(),`「${text}」のお知らせが出ない`);
const idle=tab=>watch(tab,()=>tab.locator('#busy').isHidden(),'生成が終わらない');
async function run(name,test){
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'pdf-maker-test-'));
 const server=spawn(process.env.PYTHON||(process.platform==='win32'?'python':'python3'),['tests/fake_server.py','--port','0'],{stdio:['ignore','pipe','pipe']});
 // 失敗の段階と種類だけの記録。ほかの出力は出さない。
 require('node:readline').createInterface({input:server.stderr}).on('line',s=>{if(s.startsWith('[AI] '))console.error(s)});
 let browser;
 try{
  const url=await new Promise((ok,bad)=>{server.stdout.once('data',s=>ok(s.toString().match(/http:\/\/127\.0\.0\.1:\d+/)[0]));server.once('exit',bad);server.once('error',bad)});
  browser=await chromium.launch({executablePath:process.env.CHROMIUM});
  const tab=waitOnLoad(await browser.newPage({viewport:{width:1440,height:1400}})),errors=[],requests=[];
  tab.on('pageerror',e=>errors.push(e.message));
  tab.on('request',r=>{if(r.url().endsWith('/api/ai/page'))requests.push(r.postDataJSON())});
  const saved=()=>raw(tab).then(JSON.parse);
  const note=async value=>{await tab.click('#addText');await tab.fill('#inspector textarea',value);await tab.press('#inspector textarea','Tab')};
  // 「デザインへの指示」の欄に書く。all は「全ページに適用」。
  const wish=async(value,all=true)=>{await tab.setChecked('#designAll',all);await tab.fill('#askDesign',value);await tab.press('#askDesign','Tab')};
  const openPage=n=>tab.locator('#outline li').nth(n-1).locator('button').first().click();
  const setSize=async(level,value)=>{await tab.click('#tabSettings');await tab.fill('#size-'+level,String(value));await tab.press('#size-'+level,'Tab')};
  // 資料の座標で、ペンの線を引く。
  const pen=async points=>{
   await tab.click('#draw');
   const box=await tab.locator('#stage').boundingBox(),scale=box.width/(await saved()).width;
   const at=([x,y])=>[box.x+x*scale,box.y+y*scale];
   await tab.mouse.move(...at(points[0]));await tab.mouse.down();
   for(const p of points.slice(1))await tab.mouse.move(...at(p),{steps:5});
   await tab.mouse.up();await tab.click('#move');
  };
  const load=async doc=>{
   await tab.setInputFiles('#open',{name:'test.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});
   await notice(tab,'JSONを読み込みました');
  };
  const pdf=async file=>{
   const target=path.join(temp,file);
   await tab.evaluate(()=>{window.print=()=>{}});await tab.click('#print');
   await tab.pdf({path:target,preferCSSPageSize:true,printBackground:true});
   const text=execFileSync('pdftotext',['-enc','UTF-8',target,'-'],{encoding:'utf8'});
   const plain=s=>s.normalize('NFKC').replace(/\s/g,'');
   return {text:plain(text),sheets:text.split('\f').map(plain),pages:text.split('\f').length-1,raw:(await fs.readFile(target)).toString('latin1')};
  };
  await tab.goto(url);
  await test({tab,temp,requests,saved,notice:text=>notice(tab,text),idle:()=>idle(tab),note,wish,openPage,pen,load,pdf,setSize,raw:()=>raw(tab),put:json=>put(tab,json)});
  assert.deepEqual(errors,[]);
  console.log('PASS: '+name);
 }finally{if(browser)await browser.close();server.kill();await fs.rm(temp,{recursive:true,force:true})}
}
module.exports=(name,test)=>run(name,test).catch(e=>{console.error(e);process.exitCode=1});
// 場面ごとに、別のサーバーとブラウザーで順に走らせる。引数の書き方は waiting.cjs の pick。
module.exports.scenes=async(title,scenes)=>{
 for(const name of pick(Object.keys(scenes),process.argv[2]))await module.exports(`${title}: ${name}`,t=>scenes[name]({...t,shot:n=>process.env.SHOTS&&t.tab.screenshot({path:path.join(process.env.SHOTS,n+'.png')})}));
};
Object.assign(module.exports,{reach,notice,pick,raw,put,settled,ready,waitOnLoad});
