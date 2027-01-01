// 実際の画面とサーバーを使い、Codexだけを模擬して、指示から生成、PDF出力までを確かめる。
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {spawn,execFileSync}=require('node:child_process');

const KEY='simple-pdf-maker-project.v1';
const PIXEL=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64');
(async()=>{
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'pdf-maker-ai-test-'));
 const server=spawn(process.env.PYTHON||(process.platform==='win32'?'python':'python3'),['tests/fake_server.py','--port','0'],{stdio:['ignore','pipe','inherit']});
 let browser;
 try{
  const url=await new Promise((ok,bad)=>{server.stdout.once('data',s=>ok(s.toString().match(/http:\/\/127\.0\.0\.1:\d+/)[0]));server.once('exit',bad);server.once('error',bad)});
  browser=await chromium.launch({executablePath:process.env.CHROMIUM});
  const tab=await browser.newPage({viewport:{width:1440,height:990}}),errors=[],requests=[];
  tab.setDefaultTimeout(8000);
  tab.on('pageerror',e=>errors.push(e.message));
  tab.on('request',r=>{if(r.url().endsWith('/api/ai/page'))requests.push(r.postDataJSON())});
  const saved=()=>tab.evaluate(k=>JSON.parse(localStorage.getItem(k)),KEY);
  const notice=text=>tab.locator('#notice').filter({hasText:text}).waitFor();
  const note=async value=>{await tab.click('#addText');await tab.fill('#inspector textarea',value);await tab.press('#inspector textarea','Tab')};
  const openPage=n=>tab.locator('#outline li').nth(n-1).locator('button').first().click();
  const pdf=async name=>{
   const file=path.join(temp,name);
   await tab.evaluate(()=>{window.print=()=>{}});await tab.click('#print');
   await tab.pdf({path:file,preferCSSPageSize:true,printBackground:true});
   const text=execFileSync('pdftotext',['-enc','UTF-8',file,'-'],{encoding:'utf8'});
   return {text:text.normalize('NFKC').replace(/\s/g,''),pages:text.split('\f').length-1,raw:(await fs.readFile(file)).toString('latin1')};
  };
  await tab.goto(url);

  // 何も書いていないページは、AIを呼ばずに案内する。
  await tab.click('#generate');await notice('指示を書いてください');assert.equal(requests.length,0);

  // テキスト・図形・ペンは指示になり、生成前のPDFに出ない。
  await note('秘密の指示です');await tab.click('#addShape');
  await tab.click('#draw');const stage=await tab.locator('#stage').boundingBox();
  await tab.mouse.move(stage.x+120,stage.y+300);await tab.mouse.down();await tab.mouse.move(stage.x+260,stage.y+360,{steps:6});await tab.mouse.up();
  await tab.click('#draw');
  await tab.setInputFiles('#image',{name:'pixel.png',mimeType:'image/png',buffer:PIXEL});
  await tab.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).pages[0].blocks.length===4,KEY);
  assert.deepEqual((await saved()).pages[0].blocks.map(b=>[b.type,b.note===true]),[['text',true],['shape',true],['ink',true],['image',false]]);
  assert.doesNotMatch((await pdf('notes.pdf')).text,/秘密/);
  assert.deepEqual([await tab.locator('#printer .block').count(),await tab.locator('#printer img').count()],[1,1]);

  // ページ単位の生成は、そのページだけを変える。
  await tab.click('#addPage');await note('二枚目の指示');
  const before=await saved();
  await openPage(1);await tab.click('#generate');await notice('1ページ目を生成しました');
  let now=await saved();
  assert.deepEqual(now.pages[1],before.pages[1]);
  assert.match(requests[0].snapshot,/^data:image\/png;base64,/);
  assert.deepEqual(requests[0].notes.map(n=>n.kind),['text','shape','pen']);
  assert.equal(requests[0].design.template,'ビジネス');
  const first=now.pages[0].blocks;
  assert.ok(first.filter(b=>b.note).every(b=>b.done));
  assert.equal(await tab.locator('#stage .note').count(),0,'反映済みの指示は紙面に重ねない');
  assert.equal(first.find(b=>b.type==='image').src,before.pages[0].blocks[3].src);
  const body=first.find(b=>b.role==='body'),heading=first.find(b=>b.role==='heading');
  assert.ok(body.h>40&&heading.y>=body.y+body.h-1,'あふれた本文の分だけ見出しが下がる');
  assert.equal(first.find(b=>b.role==='title').color,'#ffffff');

  // 再読込の後でも生成前に戻せる。戻した操作も元に戻せる。
  await tab.reload();await tab.click('#revert');await notice('生成前に戻しました');
  assert.deepEqual((await saved()).pages[0].blocks.map(b=>[b.type,b.text,b.done]),before.pages[0].blocks.map(b=>[b.type,b.text,b.done]));
  await tab.click('#undo');assert.equal((await saved()).pages[0].blocks.length,first.length);

  // 失敗、返答の破損、中止のどれでも内容が変わらない。
  await openPage(2);
  for(const [value,message] of [['失敗させる','AIの処理に失敗しました'],['壊れた返答','読み取れませんでした'],['未ログイン','ログインしていません']]){
   await note(value);const kept=await saved();
   await tab.click('#generate');await notice(message);assert.deepEqual(await saved(),kept);
   await tab.click('#delete');
   await tab.locator('#layers').selectOption({index:0});
  }
  await note('遅い処理');const kept=await saved();
  await tab.click('#generate');await tab.locator('#busy').waitFor();
  assert.match(await tab.textContent('#busyText'),/2ページ目を生成中/);
  assert.equal(await tab.evaluate(()=>document.querySelector('main').inert),true);
  await tab.click('#cancelAi');await notice('中止しました');
  assert.deepEqual(await saved(),kept);assert.equal(await tab.locator('#busy').isVisible(),false);
  await tab.click('#undo');await tab.click('#undo');

  // 全ページ修正: 空のページは飛ばし、失敗したページだけ元のまま残す。1回で元に戻せる。
  await tab.click('#addPage');await tab.click('#addPage');await note('失敗させる');
  const many=await saved();requests.length=0;
  await tab.click('#generateAll');await notice('2ページをAIで修正しました');await notice('4ページ目は修正できませんでした');
  now=await saved();
  assert.deepEqual(requests.map(r=>r.page).sort(),[1,2,4]);assert.ok(requests.every(r=>r.mode==='all'));
  assert.deepEqual(now.pages.slice(2),many.pages.slice(2));
  assert.match(JSON.stringify(now.pages[1].blocks),/生成した表題2/);
  await tab.click('#undo');assert.deepEqual(await saved(),many);await tab.click('#redo');
  await openPage(4);await tab.click('#delPage');await openPage(3);await tab.click('#delPage');

  // 共通デザインは全ページに効き、保存・読込・再読込で残る。全フォントで日本語がPDFに出る。
  await tab.selectOption('#designTemplate','natural');await tab.selectOption('#designLine','wide');await tab.selectOption('#designSize','L');
  for(const font of ['meiryo','mincho','ud','gothic']){
   await tab.selectOption('#designFont',font);
   const out=await pdf(font+'.pdf');
   assert.equal(out.pages,2);
   for(const word of ['生成した表題1','生成した表題2','漢字、ひらがな、カタカナ','次の見出し'])assert.ok(out.text.includes(word),`${font}: ${word}`);
   assert.doesNotMatch(out.text,/指示/);
   assert.match(out.raw,/\/MediaBox\s*\[\s*0 0 59[56][.\d]* 84[12]/);
   const same=await tab.evaluate(()=>{
    const pick=root=>{const t=[...document.querySelectorAll(root+' .textbody')].find(e=>e.textContent.includes('漢字')),s=getComputedStyle(t);return [s.fontFamily,s.fontSize,s.lineHeight,s.color]};
    return [pick('#stage'),pick('#printer')];
   });
   assert.deepEqual(same[0],same[1],'プレビューと印刷の文字設定が一致する');
  }
  now=await saved();
  assert.deepEqual(now.design,{template:'natural',font:'gothic',line:'wide',size:'L'});
  assert.equal(new Set(now.pages.map(p=>p.background)).size,1);
  assert.equal(new Set(now.pages.flatMap(p=>p.blocks.filter(b=>b.role==='body').map(b=>b.font))).size,1);
  const download=tab.waitForEvent('download');await tab.click('#save');const file=path.join(temp,'saved.json');await (await download).saveAs(file);
  const json=JSON.parse(await fs.readFile(file,'utf8'));assert.ok(json.pages.every(p=>!('before' in p)));
  tab.once('dialog',d=>d.accept());await tab.click('#new');
  await tab.setInputFiles('#open',file);await notice('JSONを読み込みました');await tab.reload();
  assert.deepEqual((await saved()).design,now.design);assert.equal(await tab.inputValue('#designSize'),'L');

  // 取り込んだ資料は元の見た目を保ち、デザインを選ぶまでAIに送らない。
  requests.length=0;
  await tab.setInputFiles('#open','examples/overview.json');await tab.waitForFunction(()=>document.querySelector('#docTitle').value==='社内AIの導入案');
  assert.equal((await saved()).design.template,'original');
  await tab.click('#generate');await notice('デザインを選んでください');assert.equal(requests.length,0);
  assert.deepEqual(errors,[]);
  console.log('PASS: notes stay out of the PDF; page and all-page generation, failure, cancel, revert; shared design persists; Japanese PDF text in every font.');
 }finally{if(browser)await browser.close();server.kill();await fs.rm(temp,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
