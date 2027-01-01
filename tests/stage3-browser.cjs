// 流れ図、時間軸、基本のグラフの種類を、生成、採用、手直し、PDFまで確かめる。Codexだけを模擬する。
// 環境変数 SHOTS にフォルダーを指定すると、PDFを残す。
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const run=require('./browser-helper.cjs');
const T=require('../public/types.js');
const samples=require('./type-samples.json');
const shots=process.env.SHOTS;
process.env.FAKE_PLANNER='1';

const stage=/^(structure\.progress|flow\.(flowchart|steps|phases|schedule|gantt|history|roadmap|cycle)|compare\.ranking|chart\.(stacked-bar|line|pie|donut|area|combo)|company\.awards)$/;
const kinds=T.available.map(t=>t.id).filter(id=>stage.test(id));
const page=(id,src,more={})=>{
 const s=samples[id],type=T.find(id),images=T.layers(type)[2].fields.filter(f=>f.type==='image').map(f=>f.key);
 const content={...Object.fromEntries(Object.entries(s.content).map(([k,v])=>[k,images.includes(k)?'img-'+v:v])),...more};
 return {title:type.label,background:'#ffffff',tone:'bg',slideType:id,blocks:Array.from({length:s.images},(_,i)=>({type:'image',x:80,y:90,w:150,h:100,src,ref:`img-${i+1}`})),
  input:{common:s.common,...(Object.keys(s.group).length?{group:{[type.group]:s.group}}:{}),content:{[id]:content}}};
};

run('stage 3: charts, flows and timelines are generated, adopted, edited by hand and printed',async({tab,temp,requests,saved,notice,openPage,load,pdf})=>{
 const src=await tab.evaluate(()=>{const c=document.createElement('canvas');c.width=300;c.height=200;c.getContext('2d').fillRect(0,0,300,200);return c.toDataURL('image/png')});
 const design=theme=>({template:'business',font:'gothic',line:'normal',sizes:{h1:28,h2:24,h3:20,h4:16,h5:13},...(theme?{theme}:{})});
 const doc=(pages,theme,size=[1056,594])=>({version:1,title:'段階3（架空）',width:size[0],height:size[1],design:design(theme),pages});
 const generate=async n=>{await tab.click('#generateAll');await tab.locator('#notice').filter({hasText:n>1?`${n}ページの修正案ができました`:'修正案ができました'}).waitFor({timeout:20000})};
 const cut=()=>tab.evaluate(()=>[...document.querySelectorAll('#printer .part')].filter(e=>e.dataset.fits==='false'||e.offsetHeight>e.parentElement.offsetHeight+2).length);
 const field=async(row,name)=>{const r=tab.locator('#inspector details.part-row').nth(row);if(!await r.evaluate(e=>e.open))await r.locator('summary').click();return r.locator(`[data-field$=".${name}"]`)};
 const put=async(f,value)=>{await f.fill(value);await f.press('Tab')};

 for(const size of [[1056,594],[794,1123]]){
  await load(doc(kinds.map(id=>page(id,src)),null,size));await generate(kinds.length);
  (await saved()).pages.forEach((p,i)=>{for(const key of ['missing','unverified','unused','conflicts'])assert.ok(!p.candidate[key],`${kinds[i]} ${key} ${JSON.stringify(p.candidate[key])}`)});
  await tab.click('#adoptAll');await notice('採用しました');
  const out=await pdf('all.pdf');assert.equal(out.pages,kinds.length);assert.equal(await cut(),0);assert.doesNotMatch(await tab.locator('#notice').textContent(),/収まらない|重なって/);
  for(const w of ['420万円','その他:清掃、保険','1.焼き魚定食','全6件のうち、上位5件','途切れた所は、値がありません','客単価(右軸)','2,740','お客様が連絡','担当:受付','2027年4月20日','2027年5月12日〜6月20日','業者の決定','10〜12月','毎月の見直し','地域の味コンテスト'])assert.ok(out.text.includes(w.normalize('NFKC')),w);
  if(shots)await fs.copyFile(path.join(temp,'all.pdf'),path.join(shots,`stage3-${size[0]}.pdf`));
 }

 // 右パネルで直すと、角度と合計をすぐ計算し直す。描けない値は元に戻す。
 await openPage(kinds.indexOf('chart.donut')+1);await tab.click('#stage .block:has(.part)');
 const slices=()=>tab.locator('#stage path.slice').evaluateAll(a=>a.map(e=>e.getAttribute('d')));const before=await slices();
 await put(await field(1,'v0'),'1,210');assert.match(await tab.locator('#stage .part').textContent(),/1,420万円/);assert.notDeepEqual(await slices(),before);
 await put(await field(1,'v0'),'-5');await notice('元の値に戻しました');assert.match(await tab.locator('#stage .part').textContent(),/1,420万円/);

 // 流れ図と時間軸。読めない日付は元に戻し、直すと棒の長さと並びが変わる。
 await openPage(kinds.indexOf('flow.gantt')+1);await tab.click('#stage .block:has(.part)');
 const spans=()=>tab.locator('#stage rect.span').evaluateAll(a=>a.map(e=>Number(e.getAttribute('width'))));const long=await spans();
 await put(await field(1,'end'),'いつか');await notice('日付として読めません');assert.deepEqual(await spans(),long);
 await put(await field(1,'end'),'2027年6月30日');const longer=await spans();assert.ok(longer[1]>long[1]);assert.equal((await saved()).pages[kinds.indexOf('flow.gantt')].blocks.find(b=>b.part==='timeline').data.items[0].end,'2027-06-30');
 await openPage(kinds.indexOf('flow.flowchart')+1);await tab.click('#stage .block:has(.part)');await tab.locator('#inspector button',{hasText:'段を追加'}).click();assert.match(await tab.locator('#stage .part').textContent(),/段5/);assert.equal(await tab.locator('#stage path.arrow').count(),6);

 // テーマの「付けない」が、桁区切りの既定より優先される。以前の表は変わらない。
 const cost={...page('proposal.cost',src)},old={title:'以前',background:'#ffffff',blocks:[{type:'part',part:'table',x:64,y:64,w:600,h:200,data:{columns:[{label:'項目'},{label:'金額'}],rows:[['内装','30000']]}}]};
 for(const [theme,shown] of [[null,'1,200,000'],[{digits:'none'},'1200000']]){
  await load(doc([cost],theme));await generate(1);await tab.click('#adopt');const text=await tab.locator('#stage table').textContent();assert.ok(text.includes(shown),text);
 }
 await load(doc([old]));assert.match(await tab.locator('#stage table').textContent(),/30000/);
});
