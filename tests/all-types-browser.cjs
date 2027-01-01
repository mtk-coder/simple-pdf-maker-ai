// 115種類すべてを、選択画面で選び、フォームを開いて保存し、生成、採用、PDF、PPTXまで通す。Codexだけを模擬する。
// 分けて走らせるときは、引数に 1/4 から 4/4 のように付ける。いくつにでも分けられる。
// 引数がなければ、全部を2つの資料に分けて続けて確かめる。1つの資料は100ページまで。
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const run=require('./browser-helper.cjs');
const page=require('./sample-page.cjs');
const T=require('../public/types.js');
const pptx=require('./pptx-browser.cjs');
process.env.FAKE_PLANNER='1';

const check=part=>{const kinds=run.pick(T.available.map(t=>t.id),part);return run(`all types ${part}: picked, filled in, generated, adopted, printed and saved as PPTX`,async({tab,temp,saved,notice,openPage,load,pdf})=>{
 assert.equal(T.available.length,115);
 const src=await tab.evaluate(()=>{const c=document.createElement('canvas');c.width=300;c.height=200;const g=c.getContext('2d');g.fillStyle='#7aa0c0';g.fillRect(0,0,300,200);return c.toDataURL('image/png')});
 const pages=kinds.map(id=>page(id,src));
 // 種類を選ぶ前の状態。入力は、フォームに出るようにページへ入れておく。
 await load({version:1,title:'全種類（架空）',width:1056,height:594,design:{template:'business',font:'gothic',line:'normal',sizes:{h1:28,h2:24,h3:20,h4:16,h5:13}},pages:pages.map(({slideType,...p})=>p)});
 for(const [i,id] of kinds.entries()){
  const type=T.find(id),form=tab.locator('#typeForm');await openPage(i+1);
  await tab.click('#chooseType');await tab.fill('#typePicker input[type=search]',type.label);await tab.click(`[data-type="${id}"]`);assert.ok((await tab.textContent('#typeName')).endsWith(type.label),id);
  await tab.click('#fillType');for(const layer of T.layers(type))for(const f of layer.fields)assert.equal(await form.locator(`[data-field="${layer.layer}.${f.key}"]`).count(),1,`${id} ${f.key}`);
  await form.locator('[data-field="common.message"] textarea').fill('見本の資料です');await form.locator('button[type=submit]').click();await form.waitFor({state:'hidden'});
 }
 const filled=await saved();filled.pages.forEach((p,i)=>{assert.equal(p.slideType,kinds[i]);assert.deepEqual(p.input,{...pages[i].input,common:{...pages[i].input.common,message:'見本の資料です'}},kinds[i])});
 await tab.click('#generateAll');await notice(`${kinds.length}ページの修正案ができました`);
 (await saved()).pages.forEach((p,i)=>{for(const key of ['missing','unverified','conflicts'])assert.ok(!p.candidate[key],`${kinds[i]} ${key} ${JSON.stringify(p.candidate[key])}`)});
 await tab.click('#adoptAll');await notice('採用しました');
 (await saved()).pages.forEach((p,i)=>{assert.ok(p.blocks.length,kinds[i]);assert.deepEqual([p.slideType,p.input],[kinds[i],filled.pages[i].input])});
 const out=await pdf('all.pdf');assert.equal(out.pages,kinds.length);for(const p of pages)if(p.input.common.title)assert.ok(out.text.includes(p.input.common.title.normalize('NFKC').replace(/\s/g,'')),p.input.common.title);
 // 編集できるPPTX。横長のまま保存し、次に、同じ部品を縦長の紙面に置いて保存する。文字、数値、つながりを紙面と比べる。
 const wide=await saved();for(const [name,w,h] of [['wide',1056,594],['tall',794,1123]]){
  const d=JSON.parse(JSON.stringify(wide));for(const p of d.pages){delete p.before;for(const b of p.blocks)Object.assign(b,{x:b.x*w/1056,w:b.w*w/1056,y:b.y*h/594,h:b.h*h/594})}Object.assign(d,{width:w,height:h});await load(d);
  const file=await pptx.save({tab},`all-${part.replace('/','-')}-${name}`),r=await pptx.check(tab,file.data,kinds.length),papers=await pptx.printed(tab);r.slides.forEach((s,i)=>{pptx.sameText(s,papers[i],`${kinds[i]} ${name}`);
   const charts=d.pages[i].blocks.filter(b=>b.part==='chart'),native=charts.filter(b=>['bar','line','area','pie','donut','scatter','bubble','radar','combo','pareto','histogram'].includes(b.data.kind));assert.equal(s.charts.length,native.length,`${kinds[i]} ${name} 本物のグラフ`);
   assert.equal(s.tables.length,d.pages[i].blocks.filter(b=>b.part==='table').length,`${kinds[i]} 表`);assert.equal(s.pics.length-papers[i].photos,0,`${kinds[i]} 画像にしたもの`)});
 }
 if(process.env.SHOTS)await fs.copyFile(path.join(temp,'all.pdf'),path.join(process.env.SHOTS,`all-types-${part.replace('/','-')}.pdf`));
})};
(async()=>{for(const part of process.argv[2]?[process.argv[2]]:['1/2','2/2'])await check(part)})();
