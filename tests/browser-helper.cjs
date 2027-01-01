// 画面のテストで共通に使う準備。サーバーは本物で、Codexだけを模擬する。
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {spawn,execFileSync}=require('node:child_process');

const KEY='simple-pdf-maker-project.v1';
async function run(name,test){
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'pdf-maker-test-'));
 const server=spawn(process.env.PYTHON||(process.platform==='win32'?'python':'python3'),['tests/fake_server.py','--port','0'],{stdio:['ignore','pipe','ignore']});
 let browser;
 try{
  const url=await new Promise((ok,bad)=>{server.stdout.once('data',s=>ok(s.toString().match(/http:\/\/127\.0\.0\.1:\d+/)[0]));server.once('exit',bad);server.once('error',bad)});
  browser=await chromium.launch({executablePath:process.env.CHROMIUM});
  const tab=await browser.newPage({viewport:{width:1440,height:1400}}),errors=[],requests=[];
  tab.setDefaultTimeout(8000);
  tab.on('pageerror',e=>errors.push(e.message));
  tab.on('request',r=>{if(r.url().endsWith('/api/ai/page'))requests.push(r.postDataJSON())});
  const saved=()=>tab.evaluate(k=>JSON.parse(localStorage.getItem(k)),KEY);
  const notice=text=>tab.locator('#notice').filter({hasText:text}).waitFor();
  const note=async value=>{await tab.click('#addText');await tab.fill('#inspector textarea',value);await tab.press('#inspector textarea','Tab')};
  const openPage=n=>tab.locator('#outline li').nth(n-1).locator('button').first().click();
  const setSize=async(level,value)=>{await tab.click('#tabSettings');await tab.fill('#size-'+level,String(value));await tab.press('#size-'+level,'Tab')};
  // 資料の座標で、ペンの線を引く。
  const pen=async points=>{
   await tab.click('#draw');
   const box=await tab.locator('#stage').boundingBox(),scale=box.width/(await saved()).width;
   const at=([x,y])=>[box.x+x*scale,box.y+y*scale];
   await tab.mouse.move(...at(points[0]));await tab.mouse.down();
   for(const p of points.slice(1))await tab.mouse.move(...at(p),{steps:5});
   await tab.mouse.up();await tab.click('#draw');
  };
  const load=async doc=>{
   await tab.setInputFiles('#open',{name:'test.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});
   await notice('JSONを読み込みました');
  };
  const pdf=async file=>{
   const target=path.join(temp,file);
   await tab.evaluate(()=>{window.print=()=>{}});await tab.click('#print');
   await tab.pdf({path:target,preferCSSPageSize:true,printBackground:true});
   const text=execFileSync('pdftotext',['-enc','UTF-8',target,'-'],{encoding:'utf8'});
   return {text:text.normalize('NFKC').replace(/\s/g,''),pages:text.split('\f').length-1,raw:(await fs.readFile(target)).toString('latin1')};
  };
  await tab.goto(url);
  await test({tab,temp,requests,saved,notice,note,openPage,pen,load,pdf,setSize,KEY});
  assert.deepEqual(errors,[]);
  console.log('PASS: '+name);
 }finally{if(browser)await browser.close();server.kill();await fs.rm(temp,{recursive:true,force:true})}
}
module.exports=(name,test)=>run(name,test).catch(e=>{console.error(e);process.exitCode=1});
