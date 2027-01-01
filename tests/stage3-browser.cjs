// 流れ図、時間軸、基本のグラフの種類を、生成、採用、手直し、PDFまで確かめる。Codexだけを模擬する。
// 場面の名前か 1/3 などを引数に付けると、分けて走らせられる。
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

// どの場面でも使う操作。
const tools=({tab,notice})=>({
 photo:()=>tab.evaluate(()=>{const c=document.createElement('canvas');c.width=300;c.height=200;c.getContext('2d').fillRect(0,0,300,200);return c.toDataURL('image/png')}),
 generate:async n=>{await tab.click('#generateAll');await notice(n>1?`${n}ページの修正案ができました`:'修正案ができました')},
 cut:()=>tab.evaluate(()=>[...document.querySelectorAll('#printer .part')].filter(e=>e.dataset.fits==='false'||e.offsetHeight>e.parentElement.offsetHeight+2).length),
 field:async(row,name)=>{const r=tab.locator('#inspector details.part-row').nth(row);if(!await r.evaluate(e=>e.open))await r.locator('summary').click();return r.locator(`[data-field$=".${name}"]`)},
 put:async(f,value)=>{await f.fill(value);await f.press('Tab')},
});
const design=theme=>({template:'business',font:'gothic',line:'normal',sizes:{h1:28,h2:24,h3:20,h4:16,h5:13},...(theme?{theme}:{})});
const doc=(pages,theme,size=[1056,594])=>({version:1,title:'段階3（架空）',width:size[0],height:size[1],design:design(theme),pages});
const all=size=>async t=>{
 const {tab,temp,saved,notice,load,pdf}=t,{photo,generate,cut}=tools(t),src=await photo();
 await load(doc(kinds.map(id=>page(id,src)),null,size));await generate(kinds.length);
 (await saved()).pages.forEach((p,i)=>{for(const key of ['missing','unverified','unused','conflicts'])assert.ok(!p.candidate[key],`${kinds[i]} ${key} ${JSON.stringify(p.candidate[key])}`)});
 await tab.click('#adoptAll');await notice('採用しました');
 const out=await pdf('all.pdf');assert.equal(out.pages,kinds.length);assert.equal(await cut(),0);assert.doesNotMatch(await tab.locator('#notice').textContent(),/収まらない|重なって/);
 for(const w of ['420万円','その他:清掃、保険','1.焼き魚定食','全6件のうち、上位5件','途切れた所は、値がありません','客単価(右軸)','2,740','お客様が連絡','担当:受付','2027年4月20日','2027年5月12日〜6月20日','業者の決定','10〜12月','毎月の見直し','地域の味コンテスト'])assert.ok(out.text.includes(w.normalize('NFKC')),w);
 if(shots)await fs.copyFile(path.join(temp,'all.pdf'),path.join(shots,`stage3-${size[0]}.pdf`));
};

run.scenes('stage 3: charts, flows and timelines are generated, adopted, edited by hand and printed',{
 wide:all([1056,594]),
 tall:all([794,1123]),
 edit:async t=>{
  const {tab,saved,notice,openPage,load}=t,{photo,generate,field,put}=tools(t),src=await photo(),ids=['chart.donut','flow.gantt','flow.flowchart'];
  await load(doc(ids.map(id=>page(id,src))));await generate(ids.length);await tab.click('#adoptAll');await notice('採用しました');

  // 右パネルで直すと、角度と合計をすぐ計算し直す。描けない値は元に戻す。
  await openPage(ids.indexOf('chart.donut')+1);await tab.click('#stage .block:has(.part)');
  const slices=()=>tab.locator('#stage path.slice').evaluateAll(a=>a.map(e=>e.getAttribute('d')));const before=await slices();
  await put(await field(1,'v0'),'1,210');assert.match(await tab.locator('#stage .part').textContent(),/1,420万円/);assert.notDeepEqual(await slices(),before);
  await put(await field(1,'v0'),'-5');await notice('元の値に戻しました');assert.match(await tab.locator('#stage .part').textContent(),/1,420万円/);

  // 流れ図と時間軸。読めない日付は元に戻し、直すと棒の長さと並びが変わる。
  await openPage(ids.indexOf('flow.gantt')+1);await tab.click('#stage .block:has(.part)');
  const spans=()=>tab.locator('#stage rect.span').evaluateAll(a=>a.map(e=>Number(e.getAttribute('width'))));const long=await spans();
  await put(await field(1,'end'),'いつか');await notice('日付として読めません');assert.deepEqual(await spans(),long);
  await put(await field(1,'end'),'2027年6月30日');const longer=await spans();assert.ok(longer[1]>long[1]);assert.equal((await saved()).pages[ids.indexOf('flow.gantt')].blocks.find(b=>b.part==='timeline').data.items[0].end,'2027-06-30');
  await openPage(ids.indexOf('flow.flowchart')+1);await tab.click('#stage .block:has(.part)');await tab.locator('#inspector button',{hasText:'段を追加'}).click();assert.match(await tab.locator('#stage .part').textContent(),/段5/);assert.equal(await tab.locator('#stage path.arrow').count(),6);
 },
 range:async t=>{
  const {tab,saved,notice,load,pdf}=t,{photo,cut}=tools(t),src=await photo();
  // 範囲指定で、表の中身を直す。指示のない所は変えず、フォームとの食い違いは比較画面に出す。
  const round=(x,y,w,h,note)=>[{type:'ink',note:true,x,y,w,h,color:'#ce2545',width:3,points:[[0,0],[1,0],[1,1],[0,1],[0,0]]},{type:'text',note:true,x:20,y:20,w:400,h:40,text:note,font:20,color:'#ce2545'}];
  const form=page('proposal.cost',src),grid=(y,title)=>({type:'part',part:'table',x:64,y,w:700,h:180,data:{title,columns:[{label:'項目'},{label:'金額',total:true}],rows:[['内装','30,000'],['照明','8,000']]}});
  const first=Object.values(form.input.content['proposal.cost']).find(Array.isArray)[0],named=Object.values(first).find(v=>typeof v==='string'&&/[ぁ-ん一-龠]/.test(v));
  const top=grid(60,'直す表');top.data.rows[0][0]=named;
  await load(doc([{...form,blocks:[top,grid(330,'そのまま'),...round(60,56,710,190,'r0.c0=別の名前 r0.c1=32000 +r1 new1.c0=塗装 new1.c1=5000 折れ線に')]}]));
  const held=(await saved()).pages[0].blocks.filter(b=>!b.note);
  await tab.click('#generateRange');await notice('修正案ができました');
  const edited=(await saved()).pages[0].candidate,told=await tab.locator('#findings').innerText();
  const tables=edited.blocks.filter(b=>b.part);assert.deepEqual(tables[0].data.rows,[['別の名前','32,000'],['照明','8,000'],['塗装','5,000']]);assert.deepEqual(tables[1],held[1]);
  for(const w of ['図や表の変わった中身','「30,000」→「32,000」','行を追加','食い違いがあります',named,'折れ線に変える'])assert.ok(told.includes(w),w+told);
  assert.match(await tab.locator('#panes').innerText(),/30,000[\s\S]*32,?000/);
  if(shots)await tab.screenshot({path:path.join(shots,'range-compare.png')});
  await tab.click('#adopt');await notice('採用しました');const changed=await pdf('range.pdf');assert.match(changed.text,/45,?000/);assert.match(changed.text,/38,?000/);assert.equal(await cut(),0);
  await tab.click('#revert');assert.match(await tab.locator('#stage .part').first().textContent(),/30,000/);
 },
 digits:async t=>{
  const {tab,load}=t,{photo,generate}=tools(t),src=await photo();
  // テーマの「付けない」が、桁区切りの既定より優先される。以前の表は変わらない。
  const cost={...page('proposal.cost',src)},old={title:'以前',background:'#ffffff',blocks:[{type:'part',part:'table',x:64,y:64,w:600,h:200,data:{columns:[{label:'項目'},{label:'金額'}],rows:[['内装','30000']]}}]};
  for(const [theme,shown] of [[null,'1,200,000'],[{digits:'none'},'1200000']]){
   await load(doc([cost],theme));await generate(1);await tab.click('#adopt');const text=await tab.locator('#stage table').textContent();assert.ok(text.includes(shown),text);
  }
  await load(doc([old]));assert.match(await tab.locator('#stage table').textContent(),/30000/);
 },
});
