// 115種類すべてを、選択画面で選び、フォームを開いて保存し、生成、採用、PDFまで通す。Codexだけを模擬する。
// 2つに分けて走らせるときは、引数に 1/2 か 2/2 を付ける。
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const run=require('./browser-helper.cjs');
const page=require('./sample-page.cjs');
const T=require('../public/types.js');
process.env.FAKE_PLANNER='1';

const [part,parts]=(process.argv[2]??'1/1').split('/').map(Number),kinds=T.available.map(t=>t.id).filter((_,i)=>i%parts===part-1);

run(`all types ${part}/${parts}: picked, filled in, generated, adopted and printed`,async({tab,temp,saved,notice,openPage,load,pdf})=>{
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
 await tab.click('#generateAll');await tab.locator('#notice').filter({hasText:`${kinds.length}ページの修正案ができました`}).waitFor({timeout:60000});
 (await saved()).pages.forEach((p,i)=>{for(const key of ['missing','unverified','conflicts'])assert.ok(!p.candidate[key],`${kinds[i]} ${key} ${JSON.stringify(p.candidate[key])}`)});
 await tab.click('#adoptAll');await notice('採用しました');
 (await saved()).pages.forEach((p,i)=>{assert.ok(p.blocks.length,kinds[i]);assert.deepEqual([p.slideType,p.input],[kinds[i],filled.pages[i].input])});
 const out=await pdf('all.pdf');assert.equal(out.pages,kinds.length);for(const p of pages)if(p.input.common.title)assert.ok(out.text.includes(p.input.common.title.normalize('NFKC').replace(/\s/g,'')),p.input.common.title);
 if(process.env.SHOTS)await fs.copyFile(path.join(temp,'all.pdf'),path.join(process.env.SHOTS,`all-types-${part}.pdf`));
});
