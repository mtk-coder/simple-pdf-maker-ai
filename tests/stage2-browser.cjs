// 残りの文章、表、カード、素材の46種類を、選択画面から生成、採用、PDFまで確かめる。Codexだけを模擬する。
// 46種類は3つの場面に分けて作る。場面の名前か 1/4 などを引数に付けると、分けて走らせられる。
// 環境変数 SHOTS にフォルダーを指定すると、画面の画像とPDFを残す。
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const run=require('./browser-helper.cjs');
const T=require('../public/types.js');
const samples=require('./type-samples.json');
const page=require('./sample-page.cjs');
const shots=process.env.SHOTS;
process.env.FAKE_PLANNER='1'; // 模擬のCodexに、どの種類も tests/planner.py で組み立てさせる

const first=['structure.cover','structure.agenda','structure.section','structure.summary','message.overview','message.explanation','message.conclusion','message.bullets','compare.table','compare.comparison','chart.bar','visual.photo-text'];
const later=/^(relation\..*|proposal\.cause|visual\.diagram|flow\.(swimlane|decision)|structure\.progress|flow\.(flowchart|steps|phases|schedule|gantt|history|roadmap|cycle)|compare\.ranking|chart\..*|company\.(awards|dashboard)|visual\.(map|floor-plan|infographic|icons)|analysis\.(?!persona$).*)$/; // stage3-browser.cjs で確かめる
const kinds=T.available.map(t=>t.id).filter(id=>!first.includes(id)&&!later.test(id));
const design=theme=>({template:'business',font:'gothic',line:'normal',sizes:{h1:28,h2:24,h3:20,h4:16,h5:13},...(theme?{theme}:{})});

const doc=(ids,src,theme)=>({version:1,title:'全種類（架空）',width:1056,height:594,design:design(theme),pages:ids.map(id=>page(id,src))});
const photo=tab=>tab.evaluate(()=>{const c=document.createElement('canvas');c.width=300;c.height=200;const g=c.getContext('2d');g.fillStyle='#7aa0c0';g.fillRect(0,0,300,200);return c.toDataURL('image/png')});
// 計算した金額、印、写真の説明など、その種類の紙面に出る言葉。
const words={'message.big-number':['1,350'],'proposal.benefits':['1,350'],'company.case-study':['1,350'],'proposal.cost':['2,180,000','金額(円・税抜)'],'compare.pricing':['45,000'],'compare.checklist':['☑'],'compare.features':['✓'],'proposal.before-after':['導入後'],'visual.product':['みなと水筒(架空)']};
assert.equal(kinds.length,46);for(const id of [...Object.keys(words),'company.members'])assert.ok(kinds.includes(id),id);

const types=part=>async({tab,temp,requests,saved,notice,openPage,load,pdf})=>{
 const ids=kinds.filter((_,i)=>i%3===part-1),src=await photo(tab);
 await load(doc(ids,src));const before=await saved();
 await tab.click('#generateAll');await notice(`${ids.length}ページの修正案ができました`);
 assert.equal(requests.length,ids.length);
 const proposed=await saved();
 proposed.pages.forEach((p,i)=>{
  for(const key of ['missing','unverified','unused'])assert.ok(!p.candidate[key],`${ids[i]} ${key} ${JSON.stringify(p.candidate[key])}`);
  assert.equal(p.candidate.blocks.filter(b=>b.type==='image').length,samples[ids[i]].images,ids[i]+'の画像');
 });
 await tab.click('#adoptAll');await notice('採用しました');
 // 枠に収まらない表、カード、文字がない。種類と入力は変わらない。
 const after=await saved();after.pages.forEach((p,i)=>assert.deepEqual([p.slideType,p.input],[before.pages[i].slideType,before.pages[i].input]));
 const out=await pdf('all.pdf');assert.equal(out.pages,ids.length);
 assert.doesNotMatch(await tab.locator('#notice').textContent(),/収まらない|重なって/);
 const cut=await tab.evaluate(()=>[...document.querySelectorAll('#printer .part')].filter(e=>e.dataset.fits==='false'||e.offsetHeight>e.parentElement.offsetHeight+2).length);assert.equal(cut,0);
 ids.forEach((id,i)=>{for(const w of words[id]??[])assert.ok(out.sheets[i].includes(w.normalize('NFKC'))||out.sheets[i].includes(w),id+w)});
 if(shots)await fs.copyFile(path.join(temp,'all.pdf'),path.join(shots,`stage2-${part}.pdf`));
 if(!ids.includes('company.members'))return;

 // 画像はカードの中に1回だけ出る。カードを残した作り直しでも、画像は消えない。
 const members=ids.indexOf('company.members')+1;await openPage(members);assert.equal(await tab.locator('#stage img').count(),3);assert.equal(await tab.locator('#stage .card img').count(),3);
 // もう一度生成しても、同じ内容になる。
 await tab.click('#generate');await notice(`${members}ページ目の修正案ができました`);assert.deepEqual(requests.at(-1).input.content.people.map(r=>r.photo),[1,2,3]);
 await tab.click('#adopt');assert.equal(await tab.locator('#stage .card img').count(),3);
 // 固定すると、作り直されない。
 await tab.click('#lock');const kept=(await saved()).pages[members-1].blocks;await tab.click('#generateAll');await notice(`${ids.length-1}ページの修正案`);
 assert.deepEqual((await saved()).pages[members-1].blocks.map(b=>b.data??b.ref??b.text),kept.map(b=>b.data??b.ref??b.text));
};

run.scenes('46 types: chosen, filled in, generated, adopted and printed with cards, computed amounts and photos',{
 'types-1':types(1),'types-2':types(2),'types-3':types(3),
 // 種類の選択画面と、新しい部品にも効くテーマの設定。
 'picker-theme':async({tab,notice,openPage,load})=>{
  // 選択画面に出て、探せる。
  await tab.click('#chooseType');assert.equal(await tab.locator('.picker-groups button').count(),10);await tab.fill('#typePicker input[type=search]','評価');assert.ok((await tab.locator('#typePicker').textContent()).includes('評価表'));await tab.keyboard.press('Escape');if(await tab.locator('#typePicker').isVisible())await tab.keyboard.press('Escape');
  await load(doc(['message.big-number','proposal.cost','structure.next-steps'],await photo(tab),{digits:'comma',era:'japanese',corner:'round',shadow:true,mainColor:'#0b6b5b',rules:'more'}));
  await tab.click('#generateAll');await notice('3ページの修正案ができました');await tab.click('#adoptAll');
  const card=await tab.locator('#stage .card').first().evaluate(e=>{const s=getComputedStyle(e);return [s.borderRadius,s.boxShadow!=='none']});assert.deepEqual(card,['15px',true]);
  await openPage(2);assert.match(await tab.locator('#stage table').textContent(),/2,180,000/);
  await openPage(3);assert.match(await tab.locator('#stage table').textContent(),/令和9年4月9日/);
 },
});
