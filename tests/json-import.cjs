const {chromium}=require('playwright');
const {spawn}=require('node:child_process');
const assert=require('node:assert/strict');
const {fresh}=require('../public/model.js');

(async()=>{
  const server=spawn(process.env.PYTHON || (process.platform==='win32'?'python':'python3'),
    ['editor.py','--port','0'],{stdio:['ignore','pipe','inherit']});
  let browser;
  try{
    const url=await new Promise((resolve,reject)=>{
      server.once('error',reject);
      server.once('exit',()=>reject(new Error('Server exited before startup')));
      server.stdout.once('data',s=>resolve(s.toString().match(/http:\/\/127\.0\.0\.1:\d+/)[0]));
    });
    browser=await chromium.launch({executablePath:process.env.CHROMIUM});
    const page=await browser.newPage();
    page.setDefaultTimeout(5000);
    const key='simple-pdf-maker-project.v1';
    const saved=()=>page.evaluate(k=>localStorage.getItem(k),key);
    const upload=body=>page.setInputFiles('#open',{name:'test.json',mimeType:'application/json',buffer:Buffer.from(body)});
    await page.goto(url);
    await page.click('#addText');
    const before=await saved();
    const bad=JSON.stringify({...fresh(),pages:Array(101).fill({blocks:[]})});
    await upload(bad);
    await page.getByText(/100ページまで/).waitFor();
    assert.equal(await saved(),before);
    assert.equal(await page.locator('#stage .selected').count(),1);
    await page.click('#undo');
    assert.equal(JSON.parse(await saved()).pages[0].blocks.length,0);
    await page.click('#redo');
    assert.equal(await saved(),before);
    await upload('{');
    await page.getByText(/JSONの書式/).waitFor();
    assert.equal(await saved(),before);
    await page.evaluate(([k,v])=>localStorage.setItem(k,v),[key,bad]);
    await page.reload();
    await page.click('#addPage');
    assert.equal(await saved(),bad);
    const download=page.waitForEvent('download');
    await page.getByText('復元できなかった資料を退避').click();
    assert.equal(await require('node:fs/promises').readFile(await (await download).path(),'utf8'),bad);
    const resume=()=>page.getByText('自動保存を再開',{exact:true}).click();
    page.once('dialog',d=>d.dismiss());
    await resume();
    assert.equal(await saved(),bad);
    page.once('dialog',d=>d.accept());
    await resume();
    assert.equal(JSON.parse(await saved()).pages.length,2);
    await upload(before);
    await page.getByText('JSONを読み込みました').waitFor();
    await page.reload();
    assert.equal(await page.locator('#stage .block').count(),1);
    await page.setInputFiles('#pptx','examples/editable-deck.pptx');
    await page.locator('#notice').filter({hasText:'PPTXを読み込みました'}).waitFor();
    const deck=JSON.parse(await saved());
    const index=deck.pages[0].blocks.findIndex(b=>b.type==='text');
    assert.ok(index>=0);
    await page.locator('#layers').selectOption(deck.pages[0].blocks[index].id);
    await page.fill('#inspector textarea','取り込み後の編集');
    await page.press('#inspector textarea','Tab');
    await page.reload();
    await page.getByText('取り込み後の編集',{exact:true}).filter({visible:true}).first().waitFor();
    assert.equal(JSON.parse(await saved()).pages[0].blocks[index].text,'取り込み後の編集');
    console.log('PASS: JSON import, undo/redo, recovery, autosave, PPTX edit and reload');
  }finally{
    server.kill();
    if(browser)await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1});
