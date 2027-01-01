// 「AIの接続」の画面。Codexは模擬で、ログインの状態は一時フォルダーのファイルで決める。本物のログインには触らない。
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'fake-codex-'));
process.env.FAKE_CODEX_HOME=home;
const run=require('./browser-helper.cjs');
const {until}=require('./waiting.cjs');
const put=(name,text)=>fs.writeFileSync(path.join(home,name),text),drop=name=>fs.rmSync(path.join(home,name),{force:true});
const calls=name=>{try{return fs.readFileSync(path.join(home,'calls'),'utf8').split(/\r?\n/).filter(l=>l===name).length}catch{return 0}};
const began=n=>until(async()=>({done:calls('login')>=n,step:`${n}回目のログインが始まらない`})); // 画面の表示より、模擬のCodexの起動が遅れることがある

run('AI connection: missing, logged out, waiting, cancel, timeout, failure, retry, success, logout, guidance from generation, tabs',async({tab,temp,saved,notice,note,requests})=>{
 const whole=tab.locator('#panelAi'),panel=whole.locator('[data-provider=codex]'),button=key=>panel.locator(`[data-action=${key}]`),says=text=>panel.locator('[role=status]').filter({hasText:text}).waitFor();
 const auth=async text=>panel.locator('dd').nth(2).filter({hasText:text}).waitFor();
 const shot=async name=>{if(process.env.SHOTS)await tab.screenshot({path:path.join(process.env.SHOTS,`ai-connect-${name}.png`),clip:{x:0,y:0,width:1000,height:760}})};
 const stored=async()=>{await tab.waitForFunction(()=>document.querySelector('#saveBox').dataset.state!=='saving');return tab.locator('#saveBox').getAttribute('data-state')};
 const visible=async()=>{const out=[];for(const key of ['login','cancel','logout','status'])if(await button(key).isVisible())out.push(key);return out};

 // 開いただけでは、Codexを起動しない。キーボードでも開ける。
 assert.equal(calls('login status'),0);
 put('missing','');
 await tab.click('#tabSettings');await tab.focus('#setLook');await tab.keyboard.press('End');
 await says('見つかりません');assert.deepEqual(await visible(),['status']);
 assert.equal(await panel.locator('a').getAttribute('href'),'https://developers.openai.com/codex/cli');await shot('missing');
 drop('missing');await button('status').click();await auth('未ログイン');
 assert.deepEqual(await panel.locator('dd').allTextContents(),['見つかりました','0.180.0','未ログイン']);assert.deepEqual(await visible(),['login','status']);await shot('logged-out');

 // 未ログインで生成すると、元の内容を変えずに、ここへ案内する。
 await tab.click('#tabPage');await note('表紙を作って');const before=await saved();
 await tab.click('#generate');await notice('「AIの接続」でログインしてから');
 assert.deepEqual(await saved(),before);assert.ok(await whole.isVisible());await auth('未ログイン');await shot('guide');

 // 待っている間に取り消せる。続けて押しても、ログインは1つだけ。
 await button('login').dblclick();await says('ブラウザーで開いた公式の画面');
 assert.deepEqual(await visible(),['cancel']);await began(1);await tab.waitForTimeout(500);assert.equal(calls('login'),1);await shot('waiting');
 // 待っている間も編集でき、自動の確認は入力の邪魔をしない。再読込しても、資料と待っている状態が残る。
 const field=tab.locator('#inspector textarea'),texts=async()=>(await saved()).pages[0].blocks.filter(b=>b.type==='text').map(b=>b.text);
 await tab.locator('#noteLayers').selectOption({index:0});await field.fill('表紙を作って。待つ間');
 await tab.waitForResponse(r=>r.url().endsWith('/connection/status'));
 assert.deepEqual([await field.inputValue(),await field.evaluate(e=>e===document.activeElement)],['表紙を作って。待つ間',true]);
 await tab.reload();await auth('ログインを待っています');assert.deepEqual(await texts(),['表紙を作って。待つ間']);assert.equal(await stored(),'saved');
 await button('cancel').click();await says('取り消しました');await auth('未ログイン');

 // 時間切れ、失敗、再試行、成功。終わると自動で変わる。
 await button('login').click();await says('ブラウザーで開いた');await began(2);put('expire','');await says('時間内に');drop('expire');
 put('plan','deny');await button('login').click();await says('ログインできませんでした');assert.equal(await button('login').textContent(),'もう一度ログイン');await shot('failed');
 drop('plan');await button('login').click();await says('ブラウザーで開いた');put('plan','finish');
 await auth('ChatGPTでログイン中');await says('ログインしました');assert.deepEqual(await visible(),['logout','status']);await shot('logged-in');
 assert.equal(calls('login'),4);
 // ログインの前後と再読込で、資料も自動保存も変わらない。再読込の後も、同じ場所に今の状態が出る。
 assert.deepEqual(await texts(),['表紙を作って。待つ間']);
 await tab.locator('#noteLayers').selectOption({index:0});await field.fill('表紙を作って');await tab.reload();await auth('ChatGPTでログイン中');
 const plain=d=>JSON.parse(JSON.stringify(d,(k,v)=>k==='id'?undefined:v)); // idは開くたびに振り直される
 assert.deepEqual([plain(await saved()),await stored()],[plain(before),'saved']);
 assert.equal(await tab.evaluate(()=>Object.keys(localStorage).filter(k=>k.includes('exit')).length),0);
 // 「ページ」タブで再読込したときは、Codexを起動しない。「設定」に戻ると調べ直す。
 await tab.click('#tabPage');await tab.reload();const checked=calls('login status');await tab.waitForTimeout(700);assert.equal(calls('login status'),checked);
 await tab.click('#tabSettings');await auth('ChatGPTでログイン中');assert.equal(calls('login status'),checked+1);

 // ログインが済めば、そのまま生成できる。生成中は画面を操作できない。
 await tab.click('#generate');await notice('修正案ができました');await tab.click('#discard');
 requests.length=0;await tab.click('#tabPage');await note('遅い処理');await tab.click('#generate');await tab.locator('#busy').waitFor();
 assert.equal(await tab.evaluate(()=>document.querySelector('main').inert),true);
 // 別の画面からも、生成中はログインを変えられない。
 const other=run.waitOnLoad(await tab.context().browser().newPage());await other.goto(tab.url());await other.click('#tabSettings');await other.click('#setAi');
 await other.locator('[data-provider=codex] [role=status]').filter({hasText:'生成中は'}).waitFor();assert.equal(await other.locator('[data-provider=codex] [data-action=logout]').isDisabled(),true);
 const refused=await other.evaluate(()=>fetch('/api/ai/connection/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}).then(r=>r.json()));
 assert.match(refused.error,/生成中/);assert.equal(calls('logout'),0);await other.close();
 await tab.click('#cancelAi');await notice('中止しました');

 // ログアウトは確認を出す。断れば何も起きない。
 await tab.click('#tabSettings');let asked='';
 const answer=ok=>tab.once('dialog',d=>{asked=d.message();return ok?d.accept():d.dismiss()});
 await tab.waitForFunction(()=>!document.querySelector('[data-provider=codex] [data-action=logout]').disabled);
 answer(false);await button('logout').click();assert.match(asked,/このPCのCodex全体/);assert.equal(calls('logout'),0);
 await button('status').click();
 await tab.waitForFunction(()=>!document.querySelector('[data-provider=codex] [data-action=logout]').disabled);
 answer(true);await button('logout').click();await auth('未ログイン');assert.equal(calls('logout'),1);
 put('auth','apikey');await button('status').click();await auth('APIキーでログイン中');

 // 接続の情報は、資料にもURLにも残らない。
 assert.doesNotMatch(JSON.stringify(await tab.evaluate(()=>({...localStorage})))+await tab.content(),/private|sk-|auth\.example/);
}).finally(()=>fs.rmSync(home,{recursive:true,force:true}));
