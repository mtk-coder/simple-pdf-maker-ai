// 分析用のグラフ、ダッシュボード、枠の図を、生成、採用、手直し、比較、固定、PDFまで確かめる。Codexだけを模擬する。
// 環境変数 SHOTS にフォルダーを指定すると、PDFを残す。
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const run=require('./browser-helper.cjs');
const T=require('../public/types.js');
const samples=require('./type-samples.json');
const shots=process.env.SHOTS;
process.env.FAKE_PLANNER='1';

const kinds=T.available.map(t=>t.id).filter(id=>/^(chart\.(scatter|bubble|radar|histogram|waterfall|pareto|heatmap|gauge)|analysis\.funnel|company\.dashboard)$/.test(id));
const frames=T.available.filter(t=>t.tools?.put_frame).map(t=>t.id);
const page=id=>{
 const s=samples[id],type=T.find(id);
 return {title:type.label,background:'#ffffff',tone:'bg',slideType:id,blocks:[],input:{common:s.common,...(Object.keys(s.group).length?{group:{[type.group]:s.group}}:{}),content:{[id]:s.content}}};
};

run('stage 4: analysis charts, dashboards and frames are generated, adopted, edited by hand, locked and printed',async({tab,temp,requests,saved,notice,openPage,load,pdf})=>{
 assert.equal(kinds.length,10);
 const design=theme=>({template:'business',font:'gothic',line:'normal',sizes:{h1:28,h2:24,h3:20,h4:16,h5:13},...(theme?{theme}:{})});
 const doc=(ids,theme,size=[1056,594])=>({version:1,title:'段階4（架空）',width:size[0],height:size[1],design:design(theme),pages:ids.map(page)});
 const generate=async n=>{await tab.click('#generateAll');await tab.locator('#notice').filter({hasText:`${n}ページの修正案ができました`}).waitFor({timeout:20000})};
 const cut=()=>tab.evaluate(()=>[...document.querySelectorAll('#printer .part')].filter(e=>e.dataset.fits==='false'||e.offsetHeight>e.parentElement.offsetHeight+2).length);
 const field=async(row,name)=>{const r=tab.locator('#inspector details.part-row').nth(row);if(!await r.evaluate(e=>e.open))await r.locator('summary').click();return r.locator(`[data-field$=".${name}"]`)};
 const put=async(f,value)=>{await f.fill(value);await f.press('Tab')},part=()=>tab.locator('#stage .part').first(),open=async id=>{await openPage(kinds.indexOf(id)+1);await tab.click('#stage .block:has(.part)')};

 for(const [size,theme] of [[[794,1123],{digits:'none'}],[[1056,594],null]]){
  await load(doc(kinds,theme,size));await generate(kinds.length);
  (await saved()).pages.forEach((p,i)=>{for(const key of ['missing','unverified','unused','conflicts'])assert.ok(!p.candidate[key],`${kinds[i]} ${key} ${JSON.stringify(p.candidate[key])}`)});
  await tab.click('#adoptAll');await notice('採用しました');
  const out=await pdf('all.pdf');assert.equal(out.pages,kinds.length);assert.equal(await cut(),0);assert.doesNotMatch(await tab.locator('#notice').textContent(),/収まらない|重なって/);
  for(const w of ['駅前店','円の面積は、売上(千円)を表します','店内の清潔さ','各区間は、左の値以上、右の値未満です','360','累積の割合','土曜','目標900万円','目標の112.5%','+3.5ポイント',theme?'12000':'12,000'])assert.ok(out.text.includes(w),w);
  if(shots)await fs.copyFile(path.join(temp,'all.pdf'),path.join(shots,`stage4-charts-${size[0]}.pdf`));
 }

 // 右パネルで直すと、合計、割合、目盛りをすぐ計算し直す。描けない値は元に戻す。
 await open('chart.waterfall');await put(await field(2,'v0'),'180');assert.match(await part().textContent(),/460/);
 await open('chart.radar');const shape=()=>tab.locator('#stage .part path').evaluateAll(a=>a.map(e=>e.getAttribute('d')).join());const before=await shape();
 await put(await field(1,'v0'),'9');await notice('元の値に戻しました');assert.equal(await shape(),before);await put(await field(1,'v0'),'1');assert.notEqual(await shape(),before);
 await open('chart.scatter');assert.equal(await tab.locator('#inspector button',{hasText:'を追加'}).count(),1);await tab.locator('#inspector button',{hasText:'を追加'}).click();assert.equal((await saved()).pages[kinds.indexOf('chart.scatter')].blocks.find(b=>b.part).data.categories.length,10);
 await open('chart.gauge');assert.equal(await tab.locator('#inspector button',{hasText:'を追加'}).count(),0);await put(await field(1,'v0'),'950');assert.match(await part().textContent(),/950万円/);
 await open('company.dashboard');await put(await field(1,'target'),'1,500');assert.match(await part().textContent(),/目標の90%/);await put(await field(1,'target'),'多め');await notice('数値だけにしてください');
 await tab.click('#undo');assert.match(await part().textContent(),/目標の112.5%/);

 // 枠の図。区画の中身と名前、点の位置を直せる。範囲指定でも同じ欄を直せる。
 for(const [size,theme] of [[[794,1123],null],[[1056,594],{corner:'round'}]]){
  await load(doc(frames,theme,size));await generate(frames.length);
  (await saved()).pages.forEach((p,i)=>{for(const key of ['missing','unverified','unused','conflicts'])assert.ok(!p.candidate[key],`${frames[i]} ${key} ${JSON.stringify(p.candidate[key])}`)});
  await tab.click('#adoptAll');await notice('採用しました');const out=await pdf('frames.pdf');assert.equal(out.pages,frames.length);assert.equal(await cut(),0);
  for(const w of ['↑効果','手間→','強み','自家焙煎の豆','業界内の競争','支援活動','購買物流','価値の提案','ホテルの喫茶'])assert.ok(out.text.includes(w.normalize('NFKC')),w);
  if(shots)await fs.copyFile(path.join(temp,'frames.pdf'),path.join(shots,`stage4-frames-${size[0]}.pdf`));
 }
 const show=async id=>{await openPage(frames.indexOf(id)+1);await tab.click('#stage .block:has(.part)')};
 await show('analysis.swot');assert.equal(await tab.locator('#inspector button',{hasText:'を追加'}).count(),0);await put(await field(1,'body'),'新しい強み\n2つ目');await put(await field(1,'name'),'得意なこと');assert.match(await part().textContent(),/得意なこと・新しい強み・2つ目/);
 await show('analysis.positioning');const dots=()=>tab.locator('#stage circle.dot').evaluateAll(a=>a.map(e=>e.getAttribute('cx')));const were=await dots();await put(await field(1,'x'),'右の方');await notice('数値ではありません');assert.deepEqual(await dots(),were);await put(await field(1,'x'),'2000');assert.notDeepEqual(await dots(),were);

 // 固定したページは、もう一度作っても変わらない。
 const data=doc(['chart.pareto','chart.heatmap']);data.pages[0].locked=true;data.pages[0].blocks=[(await saved()).pages[kinds.indexOf('chart.pareto')].blocks.find(b=>b.part)];
 await load(data);const held=JSON.stringify((await saved()).pages[0]),n=requests.length;await tab.click('#generateAll');await notice('修正案');assert.equal(requests.length,n+1);assert.equal(JSON.stringify((await saved()).pages[0]),held);
});
