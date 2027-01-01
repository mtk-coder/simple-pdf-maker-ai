// 分析用のグラフ、ダッシュボード、枠の図、関係図を、生成、採用、手直し、比較、固定、PDFまで確かめる。Codexだけを模擬する。
// 場面の名前（一部でもよい）か 1/4 などを引数に付けると、分けて走らせられる。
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

const relations=T.available.filter(t=>t.tools?.put_relation&&t.id!=='analysis.fishbone').map(t=>t.id);

assert.equal(kinds.length,10);assert.equal(relations.length,14);
const design=theme=>({template:'business',font:'gothic',line:'normal',sizes:{h1:28,h2:24,h3:20,h4:16,h5:13},...(theme?{theme}:{})});
const doc=(ids,theme,size=[1056,594])=>({version:1,title:'段階4（架空）',width:size[0],height:size[1],design:design(theme),pages:ids.map(page)});
// どの場面でも使う操作。part は、開いたページの図や表。
const tools=({tab,saved,notice,openPage,load})=>({
 generate:async n=>{await tab.click('#generateAll');await notice(`${n}ページの修正案ができました`)},
 cut:()=>tab.evaluate(()=>[...document.querySelectorAll('#printer .part')].filter(e=>e.dataset.fits==='false'||e.offsetHeight>e.parentElement.offsetHeight+2).length),
 field:async(row,name)=>{const r=tab.locator('#inspector details.part-row').nth(row);if(!await r.evaluate(e=>e.open))await r.locator('summary').click();return r.locator(`[data-field$=".${name}"]`)},
 put:async(f,value)=>{await f.fill(value);await f.press('Tab')},
 part:()=>tab.locator('#stage .part').first(),
 // 手で直す種類だけを作って採用し、番号ではなく種類の名前で開けるようにする。
 async start(source){
  const ids=source.pages.map(p=>p.slideType);await load(source);await this.generate(ids.length);await tab.click('#adoptAll');await notice('採用しました');
  return {open:async id=>{await openPage(ids.indexOf(id)+1);await tab.click('#stage .block:has(.part)')},data:async id=>(await saved()).pages[ids.indexOf(id)].blocks.find(b=>b.part).data};
 },
});
const charts=(size,theme)=>async t=>{
 const {tab,temp,saved,notice,load,pdf}=t,{generate,cut}=tools(t);
 await load(doc(kinds,theme,size));await generate(kinds.length);
 (await saved()).pages.forEach((p,i)=>{for(const key of ['missing','unverified','unused','conflicts'])assert.ok(!p.candidate[key],`${kinds[i]} ${key} ${JSON.stringify(p.candidate[key])}`)});
 await tab.click('#adoptAll');await notice('採用しました');
 const out=await pdf('all.pdf');assert.equal(out.pages,kinds.length);assert.equal(await cut(),0);assert.doesNotMatch(await tab.locator('#notice').textContent(),/収まらない|重なって/);
 for(const w of ['駅前店','円の面積は、売上(千円)を表します','店内の清潔さ','各区間は、左の値以上、右の値未満です','360','累積の割合','土曜','目標900万円','目標の112.5%','+3.5ポイント',theme?'12000':'12,000'])assert.ok(out.text.includes(w),w);
 if(shots)await fs.copyFile(path.join(temp,'all.pdf'),path.join(shots,`stage4-charts-${size[0]}.pdf`));
};
const framed=(size,theme)=>async t=>{
 const {tab,temp,saved,notice,load,pdf}=t,{generate,cut}=tools(t);
 await load(doc(frames,theme,size));await generate(frames.length);
 (await saved()).pages.forEach((p,i)=>{for(const key of ['missing','unverified','unused','conflicts'])assert.ok(!p.candidate[key],`${frames[i]} ${key} ${JSON.stringify(p.candidate[key])}`)});
 await tab.click('#adoptAll');await notice('採用しました');const out=await pdf('frames.pdf');assert.equal(out.pages,frames.length);assert.equal(await cut(),0);
 for(const w of ['↑効果','手間→','強み','自家焙煎の豆','業界内の競争','支援活動','購買物流','価値の提案','ホテルの喫茶'])assert.ok(out.text.includes(w.normalize('NFKC')),w);
 if(shots)await fs.copyFile(path.join(temp,'frames.pdf'),path.join(shots,`stage4-frames-${size[0]}.pdf`));
};
// 関係図の資料。チーム紹介には、写真を入れる。
const related=async(tab,ids,theme,size)=>{
 const source=doc(ids,theme,size),photo=await tab.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=40;c.getContext('2d').fillRect(0,0,40,40);return c.toDataURL('image/png')});
 const team=source.pages[ids.indexOf('relation.team')];team.blocks=[{type:'image',x:80,y:90,w:100,h:100,src:photo,ref:'img-1'}];const own=team.input.content;own['relation.team']={...own['relation.team'],people:own['relation.team'].people.map(r=>r.photo?{...r,photo:'img-'+r.photo}:r)};
 return source;
};
const linked=(size,theme)=>async t=>{
 const {tab,temp,saved,notice,load,pdf}=t,{generate,cut}=tools(t);
 await load(await related(tab,relations,theme,size));await generate(relations.length);
 (await saved()).pages.forEach((p,i)=>{for(const key of ['missing','unverified','unused','conflicts'])assert.ok(!p.candidate[key],`${relations[i]} ${key} ${JSON.stringify(p.candidate[key])}`)});
 await tab.click('#adoptAll');await notice('採用しました');const out=await pdf('relations.pdf');assert.equal(out.pages,relations.length);assert.equal(await cut(),0);assert.doesNotMatch(await tab.locator('#notice').textContent(),/収まらない|重なって/);
 for(const w of ['店長','日程の調整','理念','1日2便','いいえ','会計の分散','焼き菓子'])assert.ok(out.text.includes(w.normalize('NFKC')),w);
 if(shots)await fs.copyFile(path.join(temp,'relations.pdf'),path.join(shots,`stage4-relations-${size[0]}.pdf`));
};

run.scenes('stage 4: analysis charts, dashboards, frames and relations are generated, adopted, edited by hand, locked and printed',{
 'charts-tall':charts([794,1123],{digits:'none'}),
 'charts-wide':charts([1056,594],null),
 'charts-edit':async t=>{
  const {tab,saved,notice}=t,use=tools(t),{field,put,part}=use,{open,data}=await use.start(doc(['chart.waterfall','chart.radar','chart.scatter','chart.gauge','company.dashboard'],null));
  // 右パネルで直すと、合計、割合、目盛りをすぐ計算し直す。描けない値は元に戻す。
  await open('chart.waterfall');await put(await field(2,'v0'),'180');assert.match(await part().textContent(),/460/);
  await open('chart.radar');const shape=()=>tab.locator('#stage .part path').evaluateAll(a=>a.map(e=>e.getAttribute('d')).join());const before=await shape();
  await put(await field(1,'v0'),'9');await notice('元の値に戻しました');assert.equal(await shape(),before);await put(await field(1,'v0'),'1');assert.notEqual(await shape(),before);
  await open('chart.scatter');assert.equal(await tab.locator('#inspector button',{hasText:'を追加'}).count(),1);await tab.locator('#inspector button',{hasText:'を追加'}).click();assert.equal((await data('chart.scatter')).categories.length,10);
  await open('chart.gauge');assert.equal(await tab.locator('#inspector button',{hasText:'を追加'}).count(),0);await put(await field(1,'v0'),'950');assert.match(await part().textContent(),/950万円/);
  await open('company.dashboard');await put(await field(1,'target'),'1,500');assert.match(await part().textContent(),/目標の90%/);await put(await field(1,'target'),'多め');await notice('数値だけにしてください');
  await tab.click('#undo');assert.match(await part().textContent(),/目標の112.5%/);
 },
 'frames-tall':framed([794,1123],null),
 'frames-wide':framed([1056,594],{corner:'round'}),
 'frames-edit':async t=>{
  const {tab,notice}=t,use=tools(t),{field,put,part}=use,{open}=await use.start(doc(['analysis.swot','analysis.positioning'],{corner:'round'}));
  // 枠の図。区画の中身と名前、点の位置を直せる。範囲指定でも同じ欄を直せる。
  await open('analysis.swot');assert.equal(await tab.locator('#inspector button',{hasText:'を追加'}).count(),0);await put(await field(1,'body'),'新しい強み\n2つ目');await put(await field(1,'name'),'得意なこと');assert.match(await part().textContent(),/得意なこと・新しい強み・2つ目/);
  await open('analysis.positioning');const dots=()=>tab.locator('#stage circle.dot').evaluateAll(a=>a.map(e=>e.getAttribute('cx')));const were=await dots();await put(await field(1,'x'),'右の方');await notice('数値ではありません');assert.deepEqual(await dots(),were);await put(await field(1,'x'),'2000');assert.notDeepEqual(await dots(),were);
 },
 'relations-tall':linked([794,1123],{corner:'round'}),
 'relations-wide':linked([1056,594],null),
 'relations-edit':async t=>{
  const {tab,notice}=t,use=tools(t),{field,put,part}=use,{open,data}=await use.start(await related(t.tab,['relation.org-chart','relation.correlation','relation.team'],null));
  // 関係図。写真、つながり、親を直せる。名前を直しても線は離れない。
  await open('relation.org-chart');const org=await data('relation.org-chart'),names=org.nodes.map(n=>n.head);await put(await field(1,'name'),'新しい店長');assert.match(await part().textContent(),/新しい店長/);
  await put(await field(2,'parent'),'いない人');await notice('元の値に戻しました');assert.deepEqual((await data('relation.org-chart')).nodes[1],org.nodes[1]);
  await put(await field(3,'parent'),names[1]);assert.equal((await data('relation.org-chart')).nodes[2].parent,1);
  await put(await field(2,'parent'),names[2]);await notice('輪');assert.deepEqual((await data('relation.org-chart')).nodes[1],org.nodes[1]);
  await open('relation.correlation');const links=(await data('relation.correlation')).links.length;
  await tab.locator('#inspector button',{hasText:'線を追加'}).click();assert.equal((await data('relation.correlation')).links.length,links+1);await tab.click('#undo');assert.equal((await data('relation.correlation')).links.length,links);
  {const d=await data('relation.team');assert.ok(d.nodes.some(n=>n.image||n.src),JSON.stringify(d).slice(0,600))}
 },
 lock:async t=>{
  const {tab,requests,saved,notice,load}=t,use=tools(t);await use.start(doc(['chart.waterfall','chart.pareto']));
  // 固定したページは、もう一度作っても変わらない。
  const again=doc(['chart.pareto','chart.heatmap']);again.pages[0].locked=true;again.pages[0].blocks=[(await saved()).pages[1].blocks.find(b=>b.part)];
  await load(again);const held=JSON.stringify((await saved()).pages[0]),n=requests.length;await tab.click('#generateAll');await notice('修正案');assert.equal(requests.length,n+1);assert.equal(JSON.stringify((await saved()).pages[0]),held);
 },
});
