// 特性要因図、箱ひげ図、ツリーマップ、サンキー図、地図、間取り、インフォグラフィック、アイコンを、生成、採用、手直し、PDFまで確かめる。Codexだけを模擬する。
// 場面の名前か 1/3 などを引数に付けると、分けて走らせられる。
const assert=require('node:assert/strict');
const run=require('./browser-helper.cjs');
const page=require('./sample-page.cjs');
process.env.FAKE_PLANNER='1';

const kinds=['analysis.fishbone','chart.box-plot','chart.treemap','chart.sankey','visual.map','visual.floor-plan','visual.infographic','visual.icons'];

const make=async({tab,notice,load},ids,width,height,theme)=>{
 const src=await tab.evaluate(()=>{const c=document.createElement('canvas');c.width=300;c.height=200;const g=c.getContext('2d');g.fillStyle='#7aa0c0';g.fillRect(0,0,300,200);return c.toDataURL('image/png')});
 await load({version:1,title:'段階5（架空）',width,height,design:{template:'business',font:'gothic',line:'normal',sizes:{h1:28,h2:24,h3:20,h4:16,h5:13},...(theme?{theme}:{})},pages:ids.map(id=>page(id,src))});
 await tab.click('#generateAll');await notice(`${ids.length}ページの修正案ができました`);
};
const all=(width,height,theme)=>async t=>{
 const {tab,saved,notice,pdf}=t;await make(t,kinds,width,height,theme);
 (await saved()).pages.forEach((p,i)=>{for(const key of ['missing','unverified','unused','conflicts'])assert.ok(!p.candidate[key],`${kinds[i]} ${key} ${JSON.stringify(p.candidate[key])}`)});
 await tab.click('#adoptAll');await notice('採用しました');
 const out=await pdf('all.pdf');assert.equal(out.pages,8);assert.doesNotMatch(await tab.locator('#notice').textContent(),/収まらない|重なって/);
 assert.equal(await tab.evaluate(()=>[...document.querySelectorAll('#printer .part')].filter(e=>e.dataset.fits==='false'||e.offsetHeight>e.parentElement.offsetHeight+2).length),0);
 for(const w of ['厨房で順番が分からない','中央値','420(22.8%)','飲み物',theme?'合計は1840万円':'合計は1,840万円','予約の画面','680','見本市中央','発表の部屋','残った分は堆肥に','記録は鍵付きで保管'])assert.ok(out.text.includes(w),w);
 // 地図と図面には、何も重ならない。
 for(const id of ['visual.map','visual.floor-plan']){const {blocks}=(await saved()).pages[kinds.indexOf(id)],image=blocks.find(b=>b.type==='image');for(const b of blocks.filter(b=>b!==image&&b.type!=='shape'))assert.ok(b.x>=image.x+image.w-4||b.x+b.w<=image.x+4||b.y>=image.y+image.h-4||b.y+b.h<=image.y+4,id)}
};

run.scenes('stage 5: the last eight types are generated, adopted, edited by hand and printed',{
 wide:all(1056,594,null),
 tall:all(794,1123,{digits:'none',corner:'round'}),
 edit:async t=>{
  const {tab,saved,notice,openPage}=t,ids=['chart.treemap','chart.sankey','analysis.fishbone','chart.box-plot','visual.icons'];
  await make(t,ids,794,1123,{digits:'none',corner:'round'});await tab.click('#adoptAll');await notice('採用しました');
  const part=()=>tab.locator('#stage .part').first(),open=async id=>{await openPage(ids.indexOf(id)+1);await tab.click('#stage .block:has(.part)')},data=async id=>(await saved()).pages[ids.indexOf(id)].blocks.find(b=>b.part).data;
  const field=async(row,name)=>{const r=tab.locator('#inspector details.part-row').nth(row);if(!await r.evaluate(e=>e.open))await r.locator('summary').click();return r.locator(`[data-field$=".${name}"]`)},put=async(f,value)=>{await f.fill(value);await f.press('Tab')};
  // 右パネルで、分類、流れの先、絵記号を直せる。戻る流れは、元の値に戻す。
  await open('chart.treemap');await put(await field(1,'beside'),'飲み物');assert.equal((await data('chart.treemap')).groups[0],'飲み物');
  await open('chart.sankey');const before=(await data('chart.sankey')).targets;await put(await field(1,'beside'),'検索');await notice('元の場所に戻って');assert.deepEqual((await data('chart.sankey')).targets,before);
  await put(await field(1,'beside'),'来店');assert.equal((await data('chart.sankey')).targets[0],'来店');await tab.locator('#inspector button',{hasText:'項目を追加'}).click();assert.equal((await data('chart.sankey')).targets.length,10);await tab.click('#undo');
  await open('analysis.fishbone');await put(await field(0,'center'),'昼に席が空かない');assert.match(await part().textContent(),/昼に席が空かない/);
  await open('chart.box-plot');await put(await field(1,'v0'),'200');assert.match(await part().textContent(),/200/);
  await open('visual.icons');const shape=()=>tab.locator('#stage .card svg.icon path').first().getAttribute('d'),was=await shape();await (await field(1,'icon')).selectOption('gear');assert.notEqual(await shape(),was);assert.equal((await data('visual.icons')).cards[0].icon,'gear');
  await (await field(1,'icon')).selectOption('');assert.equal(await tab.locator('#stage .card svg.icon').count(),4);await tab.click('#undo');assert.equal(await tab.locator('#stage .card svg.icon').count(),5);
 },
});
