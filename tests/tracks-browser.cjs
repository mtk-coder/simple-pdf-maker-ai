// ブロック配置とスライドのデザインの2系統、2つの指示欄、3色（docs/09-ai-settings.md、docs/06-theme.md）。AIは模擬で、料金はかからない。
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'fake-claude-'));process.env.SIMPLE_PDF_MAKER_HOME=home;
fs.mkdirSync(path.join(home,'claude'));const ledger=()=>{try{return fs.readFileSync(path.join(home,'claude','calls'),'utf8').split(/\r?\n/)}catch{return []}};
const run=require('./browser-helper.cjs'),H=require('../public/theme.js'),D=require('../public/design.js');
const text=(y,t,more={})=>({type:'text',x:64,y,w:660,h:60,text:t,font:20,level:'h3',bold:false,color:'#1b2634',colorTone:'text',fill:'transparent',...more});
const sheet=(title,...blocks)=>({title,background:'#ffffff',tone:'bg',method:'tools',blocks});
const doc=(...pages)=>({version:1,title:'架空の製品の案内',width:794,height:1123,design:{template:'business',font:'gothic',line:'normal',sizes:{h1:28,h2:24,h3:20,h4:16,h5:13}},pages});
const three=()=>doc(...['表紙','特長','価格'].map(t=>sheet(t,text(80,t+'の見出し',{level:'h1',color:'#175f86',colorTone:'accent'}),text(300,t+'の文章'))));
const change=(target,changes)=>`[[change_settings ${JSON.stringify({targets:[target],changes:Object.entries(changes).map(([key,value])=>({key,value}))})}]]`;
// 欄に書き、ほかへ移って確定する。
const writer=tab=>async(track,words)=>{const id=track==='layout'?'#askLayout':'#askDesign';await tab.fill(id,words);await tab.press(id,'Tab')};
const plain=v=>JSON.parse(JSON.stringify(v,(k,x)=>k==='id'?undefined:x)),seen=d=>plain(d.pages.map(({asks,before,...p})=>p));
// サーバーへ送った、読み分けの依頼。
const watch=tab=>{const sent=[];tab.on('request',r=>{if(r.url().endsWith('/api/ai/settings'))sent.push({...r.postDataJSON(),provider:r.headers()['x-ai-provider']??'codex'})});return sent};
const scenes={
 // 2つの欄は別々に残る。両方の実行は、配置、デザインの順。1回の採用と1回の「元に戻す」で動く。
 async both({tab,saved,load,notice,requests,shot,idle}){
  const write=writer(tab),sent=watch(tab);await load(three());await write('layout','文章を短くして');await write('design','アクセントをオレンジに '+change('p1',{accentColor:'#c2410c',margin:'wide'}));
  let now=await saved();assert.deepEqual([now.pages[0].asks.layout.text,/オレンジ/.test(now.pages[0].asks.design.text),now.pages[1].asks],['文章を短くして',true,undefined]);
  await tab.reload();assert.equal(await tab.inputValue('#askLayout'),'文章を短くして');assert.match(await tab.inputValue('#askDesign'),/オレンジ/);await shot('tracks-edit');
  const before=await saved(),order=[];tab.on('request',r=>{if(/\/api\/ai\/(page|settings)$/.test(r.url()))order.push(r.url().endsWith('page')?'page':r.postDataJSON().track)});
  await tab.click('#generate');await notice('紙面の修正案と一緒に採用します');await idle();assert.deepEqual(order,['layout','page','design']);
  assert.ok(!JSON.stringify(sent[0].pages).includes('オレンジ')&&!JSON.stringify(sent[1].pages).includes('短く')&&!JSON.stringify(sent[1]).includes('表紙の文章'));assert.ok(!JSON.stringify(requests[0].notes).includes('オレンジ'));
  now=await saved();assert.deepEqual([now.settingPlan.tracks,now.settingPlan.run,now.settingPlan.steps.map(s=>s.track)],[['design'],'both',['design','design']]);assert.deepEqual(seen({pages:now.pages.map(({candidate,...p})=>p)}),seen(before));
  await shot('tracks-review');await tab.click('#adopt');now=await saved();
  assert.deepEqual(now.pages[0].ownDesign,{theme:{accentColor:'#c2410c',margin:'wide'}});assert.deepEqual(now.design,before.design);assert.deepEqual(seen({pages:now.pages.slice(1)}),seen({pages:before.pages.slice(1)}));
  assert.deepEqual(Object.values(now.pages[0].asks).map(a=>a.done),[true,true]);assert.match(now.pages[0].blocks.map(b=>b.text).join(),/生成した表題/);assert.ok(await tab.locator('#layoutDone').isVisible()&&await tab.locator('#designDone').isVisible());
  await tab.click('#reuseDesign');assert.ok(!(await saved()).pages[0].asks.design.done);await tab.click('#undo');
  await tab.click('#undo');await tab.click('#discard');assert.deepEqual(plain((await saved()).pages),plain(before.pages));
 },
 // それぞれの実行は、相手の系統に触れない。サーバーは、相手の系統の変更を断る。
 async apart({tab,saved,load,notice,requests}){
  const write=writer(tab),sent=watch(tab);await load(three());await write('layout','短くして 紙面も '+change('document',{mainColor:'#1d4ed8'}));await write('design','題名を変えて '+change('p1',{title:'変えた題名'}));const before=await saved();
  await tab.click('#generateDesign');await notice('変えられる設定がありませんでした');assert.match(await tab.textContent('#notice'),/ブロック配置への指示/);assert.equal(requests.length,0);assert.deepEqual(await saved(),before);assert.deepEqual(sent.map(s=>s.track),['design']);
  await tab.click('#generateLayout');await notice('修正案ができました');assert.match((await saved()).pages[0].candidate?'案':'',/案/);assert.deepEqual(sent.map(s=>s.track),['design','layout']);
  await tab.click('#adopt');const now=await saved();assert.deepEqual(now.design,before.design);assert.deepEqual([now.pages[0].background,now.pages[0].tone,now.pages[0].ownDesign,now.pages[0].title],['#ffffff','bg',undefined,'表紙']);assert.deepEqual([now.pages[0].asks.layout.done,now.pages[0].asks.design.done],[true,undefined]);
  // サーバーへ直接送っても、系統のない依頼や、紙面を作る依頼へのデザインの指定は断る。
  const post=(name,body)=>tab.evaluate(async([name,body])=>{const r=await fetch('/api/ai/'+name,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return [r.status,(await r.json()).error??'']},[name,body]);
  const {provider,...good}=sent[0];for(const track of [undefined,'other','both'])assert.equal((await post('settings',{...good,track}))[0],400,String(track));
  assert.equal((await post('page',{...requests[0],track:'design'}))[0],400);
 },
 // 片方だけの失敗。成功した方の案は残り、どちらが失敗したかが出る。やり直しでは、失敗した方の前の案が残る。
 async failure({tab,saved,load,notice,shot,idle}){
  const write=writer(tab),good=change('p1',{accentColor:'#c2410c'}),says=async(...list)=>{const t=await tab.textContent('#notice');for(const r of list)assert.match(t,r)};
  await load(three());await write('layout','失敗');await write('design','アクセントをオレンジに '+good);const before=await saved();
  await tab.click('#generate');await notice('デザインの変更案ができました');await idle();await says(/「ブロック配置」は、1ページ目で失敗しました。できた案は残しています/);await shot('tracks-layout-failed');
  let now=await saved();assert.deepEqual([now.settingPlan.tracks,Boolean(now.pages[0].candidate)],[['design'],false]);await tab.click('#adopt');now=await saved();assert.equal(now.pages[0].ownDesign.theme.accentColor,'#c2410c');assert.deepEqual([now.pages[0].asks.layout.done,now.pages[0].asks.design.done],[undefined,true]);assert.deepEqual(plain(now.pages[0].blocks.map(b=>b.text)),plain(before.pages[0].blocks.map(b=>b.text)));
  await load(three());await write('layout','読み分けで失敗');await write('design','アクセントをオレンジに '+good);await tab.click('#generate');await notice('デザインの変更案ができました');await idle();await says(/「ブロック配置」は、1ページ目で失敗しました/);await tab.click('#discard');
  await load(three());await write('layout','短くして');await write('design','読み分けで失敗');await tab.click('#generate');await notice('1ページ目の修正案ができました');await idle();await says(/「スライドのデザイン」は失敗しました。できた案は残しています/);await shot('tracks-design-failed');
  now=await saved();assert.ok(now.pages[0].candidate&&!now.settingPlan);await tab.click('#adopt');now=await saved();assert.deepEqual([now.pages[0].asks.layout.done,now.pages[0].asks.design.done],[true,undefined]);
  // 両方の失敗では、何も変わらない。
  await load(three());await write('layout','失敗');await write('design','読み分けで失敗');const was=await saved();await tab.click('#generate');await notice('「スライドのデザイン」は失敗しました');await idle();await says(/「ブロック配置」は、1ページ目で失敗しました。元の内容は変わっていません/);assert.deepEqual(await saved(),was);
 },
 // やり直しで片方が失敗しても、前の案を失わない。
 async redo({tab,saved,load,notice,idle}){
  const write=writer(tab);await load(three());await write('layout','短くして');await write('design','アクセントをオレンジに '+change('p1',{accentColor:'#c2410c'}));await tab.click('#generate');await notice('紙面の修正案と一緒に');await idle();const was=await saved();
  const refuse=track=>tab.route('**/api/ai/settings',r=>r.request().postDataJSON().track===track?r.fulfill({status:502,contentType:'application/json',body:JSON.stringify({error:'模擬の失敗です。'})}):r.continue());
  await refuse('design');await tab.click('#redoAi');await notice('「スライドのデザイン」は失敗しました');await idle();let now=await saved();assert.deepEqual(now.settingPlan.steps,was.settingPlan.steps);assert.ok(now.pages[0].candidate);await tab.unroute('**/api/ai/settings');
  await refuse('layout');await tab.click('#redoAi');await notice('「ブロック配置」は');await idle();now=await saved();assert.deepEqual(now.settingPlan.steps,was.settingPlan.steps);assert.deepEqual(plain(now.pages[0].candidate),plain(was.pages[0].candidate));await tab.unroute('**/api/ai/settings');
  await tab.click('#adopt');now=await saved();assert.equal(now.pages[0].ownDesign.theme.accentColor,'#c2410c');assert.match(now.pages[0].blocks.map(b=>b.text).join(),/生成した表題/);
 },
 // 適用範囲。標準はこのページだけ。「全ページに適用」を選ぶと全ページ。固定したページは変わらない。
 async scope({tab,saved,load,notice,openPage,requests}){
  const write=writer(tab);await load(three());await write('design','青系に '+change('document',{mainColor:'#1d4ed8'}));const before=await saved();
  await tab.click('#generateDesign');await notice('変えられる設定がありませんでした');assert.deepEqual(await saved(),before);
  await openPage(3);await tab.click('#lock');const held=(await saved()).pages[2];await openPage(2);await tab.click('#designAll');await write('design','青系に '+change('document',{mainColor:'#1d4ed8'}));
  await tab.click('#generateDesign');await notice('デザインの変更案ができました');assert.match(await tab.textContent('#plan'),/影響するページ：1、2/);await tab.click('#adopt');let now=await saved();
  assert.deepEqual([now.design.theme.mainColor,now.design.theme.colorSet],['#1d4ed8',1]);assert.deepEqual(now.pages[2],held);assert.ok(!now.pages.some(p=>p.ownDesign));assert.deepEqual(now.pages.map(p=>p.asks?.design?.done===true),[false,true,false]);assert.equal(requests.length,0);
  // 固定したページでは、どの実行もできない。
  await openPage(3);for(const id of ['generate','generateLayout','generateDesign','generateRange','look-mainColor'])assert.ok(await tab.locator('#'+id).isDisabled(),id);
 },
 // 全ページのAI修正も、どちらの系統を変えるか選べる。固定したページと、指示のないページのデザインは変わらない。
 async all({tab,saved,load,notice,openPage,requests,idle}){
  const write=writer(tab),sent=watch(tab),run=async track=>{await tab.selectOption('#allTrack',track);await tab.click('#generateAll')};await load(three());
  for(const n of [1,2,3]){await openPage(n);await write('layout','短くして');await write('design','アクセントを変えて '+change('p'+n,{accentColor:['#c2410c','#15803d','#7e22ce'][n-1]}))}
  await tab.click('#lock');const before=await saved(),held=before.pages[2];
  await run('design');await notice('デザインの変更案ができました');await idle();assert.equal(requests.length,0);assert.deepEqual(sent.map(s=>s.track),['design']);await tab.click('#adopt');let now=await saved();
  assert.deepEqual(now.pages.map(p=>p.ownDesign?.theme.accentColor),['#c2410c','#15803d',undefined]);assert.deepEqual(now.pages[2],held);assert.deepEqual(now.pages.map(p=>p.blocks.map(b=>b.text)),before.pages.map(p=>p.blocks.map(b=>b.text)));
  await run('layout');await notice('2ページの修正案ができました');await idle();assert.equal(requests.length,2);assert.deepEqual(sent.map(s=>s.track),['design','layout']);await tab.click('#adoptAll');now=await saved();
  assert.deepEqual(now.pages.map(p=>p.ownDesign?.theme.accentColor),['#c2410c','#15803d',undefined]);assert.deepEqual(now.pages[2],held);assert.match(now.pages[1].blocks.map(b=>b.text).join(),/生成した表題/);
  // 両方。片方のページが失敗しても、ほかの案は残る。
  await load(three());await write('layout','失敗');await write('design','変えて '+change('p1',{font:'mincho'}));await openPage(2);await write('layout','短くして');await run('both');await notice('デザインの変更案ができました');await idle();
  assert.match(await tab.textContent('#notice'),/「ブロック配置」は、1ページ目で失敗/);now=await saved();assert.deepEqual([Boolean(now.pages[0].candidate),Boolean(now.pages[1].candidate),now.settingPlan.tracks.includes('design')],[false,true,true]);await tab.click('#adoptAll');assert.equal((await saved()).pages[0].ownDesign.font,'mincho');
 },
 // 3色を右側で選ぶ。このページだけと全ページ。画面、PDF、種類の見本図に同じ色が出る。読めない文字だけが自動で直る。
 async colours({tab,saved,load,notice,openPage,pdf,shot}){
  const choose=(key,value)=>tab.locator('#look-'+key).evaluate((e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))},value),css=h=>`rgb(${[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)).join(', ')})`;
  await load(three());const before=await saved(),look=()=>tab.evaluate(()=>{const s=document.querySelector('#stage .sheet, #stage')||document.querySelector('#stage');const t=[...document.querySelectorAll('#stage *')].filter(e=>e.children.length===0&&/見出し|文章/.test(e.textContent));return {text:t.map(e=>getComputedStyle(e).color),ground:getComputedStyle(s).backgroundColor}});
  await choose('bgColor','#fff3e0');await choose('mainColor','#ffd54f');await choose('accentColor','#c2410c');let now=await saved();
  assert.deepEqual(now.pages[0].ownDesign.theme,{bgColor:'#fff3e0',mainColor:'#ffd54f',accentColor:'#c2410c'},'選んだ3色は変えない');assert.deepEqual(now.design,before.design);assert.deepEqual(plain(now.pages.slice(1)),plain(before.pages.slice(1)));
  const c=D.colorsOf(D.of(now,now.pages[0]));for(const k of ['text','muted','accentText','highlightText'])for(const g of [c.bg,c.surface])assert.ok(H.contrast(c[k],g)>=4.5,k);assert.notEqual(c.accentText,c.accent);
  const drawn=await look();assert.equal(drawn.ground,css('#fff3e0'));assert.ok(drawn.text.includes(css(c.accentText))&&drawn.text.includes(css(c.text)),JSON.stringify(drawn));
  await tab.click('#chooseType');const sample=await tab.locator('#typePicker .type-sketch').first().evaluate(e=>[getComputedStyle(e).backgroundColor,getComputedStyle(e.querySelector('.tone1,.stroke1')??e).fill]);assert.equal(sample[0],css('#fff3e0'));await shot('tracks-picker');await tab.keyboard.press('Escape');
  await shot('tracks-colours');assert.equal((await pdf('colours.pdf')).pages,3);
  // PPTXにも、そのページだけに同じ色が出る。
  const [deck]=await Promise.all([tab.waitForEvent('download'),tab.click('#savePptx')]),slide=n=>require('node:child_process').execFileSync(process.env.PYTHON||(process.platform==='win32'?'python':'python3'),['-c','import sys,zipfile;sys.stdout.write(zipfile.ZipFile(sys.argv[1]).read(f"ppt/slides/slide{sys.argv[2]}.xml").decode().upper().encode("ascii","replace").decode())',file,String(n)],{encoding:'utf8'}),file=await deck.path();
  for(const h of ['#fff3e0',c.accentText,c.text]){assert.ok(slide(1).includes(h.slice(1).toUpperCase()),h);assert.ok(!slide(2).includes(h.slice(1).toUpperCase()),h)}
  // 1系列のグラフはメインで描き、アクセントは強調した棒だけに使う。
  const chart=emphasis=>{const d=three();d.design.theme={mainColor:'#1d4ed8',accentColor:'#c2410c',colorSet:1};d.pages[0].blocks.push({type:'part',part:'chart',x:64,y:400,w:660,h:300,data:{kind:'bar',title:'',categories:['甲','乙'],series:[{name:'',values:[1,2]}],emphasis}});return d},bars=()=>tab.locator('#stage .bar').evaluateAll(a=>a.map(e=>e.getAttribute('fill')));
  await load(chart([]));assert.deepEqual(await bars(),['#1d4ed8','#1d4ed8']);await load(chart([1]));const [dim,strong]=await bars();assert.equal(strong,'#c2410c');assert.ok(!['#1d4ed8','#c2410c'].includes(dim));
  await load(three());await choose('mainColor','#ffd54f');
  // ページだけの設定をやめると、元の見た目に戻る。
  await tab.click('#followDesign');now=await saved();assert.deepEqual(seen(now),seen(before));
  await tab.click('#designAll');await choose('mainColor','#15803d');now=await saved();assert.deepEqual(now.design.theme,{colorSet:1,mainColor:'#15803d'});await openPage(3);assert.equal(await tab.inputValue('#look-mainColor'),'#15803d');
  await tab.click('#tabSettings');assert.equal(await tab.inputValue('#theme-mainColor'),'#15803d','設定の「色」と同じもの');
 },
 // 以前の資料の指示は、ブロック配置への指示に残る。デザインの願いは、ボタン1つで移せる。
 async carry({tab,saved,load,notice}){
  const old=three();old.pages[0].blocks.push(text(500,'全体を青系に',{note:true}),{type:'shape',note:true,shape:'rect',x:60,y:600,w:200,h:80,fill:'#dcecfb',description:'ここに写真'});await load(old);const before=await saved();
  assert.match(await tab.textContent('#noteBox'),/ブロック配置への指示/);assert.equal(await tab.locator('#noteLayers option').count(),2);
  await tab.reload();const again=await saved();assert.deepEqual(again.pages,before.pages);
  const [file]=await Promise.all([tab.waitForEvent('download'),tab.click('#save')]),kept=JSON.parse(fs.readFileSync(await file.path(),'utf8'));assert.deepEqual(kept.pages.map(p=>p.blocks.map(b=>b.text??b.description)),before.pages.map(p=>p.blocks.map(b=>b.text??b.description)));
  await tab.locator('#noteLayers').selectOption({index:1});await tab.getByRole('button',{name:'「デザインへの指示」に移す'}).click();let now=await saved();assert.equal(now.pages[0].asks.design.text,'全体を青系に');assert.equal(now.pages[0].blocks.filter(b=>b.note).length,1);
  await tab.click('#undo');now=await saved();assert.ok(!now.pages[0].asks&&now.pages[0].blocks.filter(b=>b.note).length===2);
 },
 // Claudeでも同じ。両方の実行が、同じ道具の分け方と順で動く。料金は、ほかの実行と合わせて1ページの上限の中に収める。
 async claude({tab,saved,load,notice,idle}){
  fs.writeFileSync(path.join(home,'claude','login'),'console');fs.writeFileSync(path.join(home,'settings.json'),JSON.stringify({provider:'claude'}));await tab.reload();
  const write=writer(tab),sent=watch(tab),pages=[];tab.on('request',r=>{if(r.url().endsWith('/api/ai/page'))pages.push(r.postDataJSON())});await tab.locator('#sentTo').filter({hasText:'Claude'}).waitFor();
  await load(three());await write('layout','短くして');await write('design','アクセントをオレンジに '+change('p1',{accentColor:'#c2410c'}));await tab.click('#generate');await notice('紙面の修正案と一緒に');await idle();
  assert.deepEqual(sent.map(s=>[s.track,s.provider]),[['layout','claude'],['design','claude']]);assert.ok(pages[0].spent>=.1,String(pages[0].spent));assert.match(await tab.textContent('#notice'),/費用の目安/);
  await tab.click('#adopt');let now=await saved();assert.equal(now.pages[0].ownDesign.theme.accentColor,'#c2410c');assert.match(now.pages[0].blocks.map(b=>b.text).join(),/生成した表題/);
  await load(three());await write('layout','短くして');await write('design','読み分けで失敗');await tab.click('#generate');await notice('「スライドのデザイン」は失敗しました');await idle();now=await saved();assert.ok(now.pages[0].candidate&&!now.settingPlan);assert.ok(ledger().length>0);
 },
};
run.scenes('tracks',scenes).finally(()=>fs.rmSync(home,{recursive:true,force:true}));
