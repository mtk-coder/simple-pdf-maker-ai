// 生成に使うAIにClaudeを選ぶ画面。Claude Codeは模擬で、ログインの状態は一時フォルダーのファイルで決める。料金はかからない。
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'fake-claude-')),place=path.join(home,'claude');
process.env.SIMPLE_PDF_MAKER_HOME=home;
const run=require('./browser-helper.cjs');
fs.mkdirSync(place);
const put=(name,text)=>fs.writeFileSync(path.join(place,name),text),read=name=>{try{return fs.readFileSync(path.join(place,name),'utf8')}catch{return ''}};
const count=name=>read('calls').split(/\r?\n/).filter(l=>l===name).length;

run('Claude: choice, consent, console login, subscription refused, generation, cost, range, all pages, failures, cancel, other tab, kept choice',async({tab,saved,notice,note,pen,requests})=>{
 const panel=tab.locator('[data-provider=claude]'),button=key=>panel.locator(`[data-action=${key}]`),pick=id=>tab.locator(`input[name=aiProvider][value=${id}]`);
 const auth=text=>panel.locator('dd').nth(2).filter({hasText:text}).waitFor(),says=text=>panel.locator('[role=status]').filter({hasText:text}).waitFor();
 const shot=async name=>{if(process.env.SHOTS)await tab.screenshot({path:path.join(process.env.SHOTS,`claude-${name}.png`),clip:{x:0,y:0,width:1100,height:1250}})};
 let asked='';const answer=ok=>tab.once('dialog',d=>{asked=d.message();return ok?d.accept():d.dismiss()});
 const settings=async()=>{await tab.click('#tabSettings');await tab.click('#setAi');await panel.waitFor()};
 const headers=[];tab.on('request',r=>{if(/\/api\/ai\/(page|settings)$/.test(r.url()))headers.push(r.headers()['x-ai-provider'])});

 // 開いただけでは起動しない。初期値はCodexで、依頼に印も付かない。
 assert.equal(read('calls'),'');
 await note('表紙を作って');await tab.click('#generate');await notice('修正案ができました');assert.deepEqual(headers,[undefined,undefined]);
 assert.doesNotMatch(await tab.locator('#notice').textContent(),/費用/);await tab.click('#discard');assert.equal(read('calls'),'');
 const before=await saved();

 // 未導入、契約のログイン、未ログイン。
 fs.writeFileSync(path.join(home,'missing'),'');await settings();await says('見つかりません');fs.rmSync(path.join(home,'missing'));
 assert.ok(await pick('codex').isChecked());
 put('login','subscription');await button('status').click();await auth('契約でログイン中');await says('生成には使いません');await shot('subscription');
 answer(true);await button('logout').click();await auth('未ログイン');assert.match(asked,/普段お使いのClaude Codeのログインは変わりません/);await shot('logged-out');

 // 選ぶときは料金の確認が出る。断れば変わらない。
 answer(false);await pick('claude').click();assert.match(asked,/使った分の料金/);assert.match(asked,/0\.50ドル/);
 assert.ok(await pick('codex').isChecked());assert.ok(!fs.existsSync(path.join(home,'settings.json')));
 answer(true);await pick('claude').click();await tab.locator('.choices [role=status]').filter({hasText:'Claudeを使います'}).waitFor();
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(home,'settings.json'),'utf8')),{provider:'claude'});
 assert.match(await tab.locator('#sentTo').textContent(),/Anthropic.*料金/);

 // 未ログインなら生成せず、ここへ案内する。Codexには切り替わらない。
 await tab.click('#tabPage');await tab.click('#generate');await notice('Consoleにログインしていません');
 assert.equal(read('args'),'');assert.deepEqual(await saved(),before);assert.equal(headers.at(-1),'claude');
 await button('login').click();await says('ブラウザーで開いた');await shot('waiting');put('plan','finish');await auth('Consoleでログイン中');await says('ログインしました');await shot('ready');

 // 生成、費用、範囲、採用。選んだAIは資料に入らない。
 await tab.click('#tabPage');await tab.click('#generate');await notice('約0.12ドル');await shot('result');await tab.click('#adopt');
 assert.doesNotMatch(JSON.stringify(await saved()),/claude|provider|cost/i);
 await pen([[30,160],[760,160],[760,300],[30,300],[30,165]]);
 await tab.click('#generateRange');await notice('約0.05ドル');assert.equal(requests.at(-1).mode,'range');await tab.click('#discard');

 // 全ページは、ページ数と上限を示して確認する。
 await tab.click('#addPage');await tab.click('.picker-auto');await note('2ページ目');
 const sent=requests.length;answer(false);await tab.click('#generateAll');await notice('生成しませんでした');assert.match(asked,/2ページ/);assert.match(asked,/1\.00ドル/);assert.equal(requests.length,sent);
 answer(true);await tab.click('#generateAll');await notice('2ページの修正案');await notice('ドル');await tab.click('#adoptAll');

 // 全ページの途中で残高が尽きたら、できた案は残し、尽きたページの元の内容と、そこまでの費用を示す。
 const show=n=>tab.locator('#outline li').nth(n-1).locator('button').first().click();
 await show(2);await note('途中で尽きる');const last=(await saved()).pages[1].blocks;answer(true);await tab.click('#generateAll');await notice('2ページ目は修正できませんでした');await notice('残高が足りません');await notice('約0.16ドル');
 const halfway=await saved();assert.ok(halfway.pages[0].candidate&&!halfway.pages[1].candidate);assert.deepEqual(halfway.pages[1].blocks,last);await shot('credit-halfway');await show(1);await tab.click('#discard');await show(2);
 // 残高不足と金額の上限は、理由と費用を示して元の内容を残す。
 await tab.locator('#noteLayers').selectOption({index:0});await tab.fill('#inspector textarea','残高不足');await tab.press('#inspector textarea','Tab');let kept=await saved();await tab.click('#generate');await notice('残高が足りません');assert.deepEqual(await saved(),kept);await shot('credit');
 await tab.locator('#noteLayers').selectOption({index:0});await tab.fill('#inspector textarea','高額');await tab.press('#inspector textarea','Tab');
 await tab.click('#generate');await notice('金額の上限');await notice('約0.52ドル');
 await tab.fill('#inspector textarea','遅い処理');await tab.press('#inspector textarea','Tab');kept=await saved();
 await tab.click('#generate');await tab.locator('#busy').waitFor();await tab.waitForTimeout(600);await tab.click('#cancelAi');await notice('料金は、かかることがあります');assert.deepEqual(await saved(),kept);

 // 再読込しても選択が残る。別の画面で変わっていたら、生成せずに知らせる。
 await tab.reload();await tab.locator('#sentTo').filter({hasText:'Anthropic'}).waitFor();
 const other=run.waitOnLoad(await tab.context().browser().newPage());await other.goto(tab.url());await other.click('#tabSettings');await other.click('#setAi');
 await other.locator('input[value=codex]').click();await other.locator('.choices [role=status]').filter({hasText:'Codexを使います'}).waitFor();await other.close();
 const runs=count('-p');await tab.click('#generate');await notice('別の画面でCodexに変わっていました');assert.equal(count('-p'),runs);
 await tab.locator('#sentTo').filter({hasText:'OpenAI'}).waitFor();assert.ok(await pick('codex').isChecked());
 assert.doesNotMatch(await tab.content(),/private|sk-ant/);
}).finally(()=>fs.rmSync(home,{recursive:true,force:true}));
