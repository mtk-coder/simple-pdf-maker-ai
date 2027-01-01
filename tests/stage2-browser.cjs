// 残りの文章、表、カード、素材の46種類を、選択画面から生成、採用、PDFまで確かめる。Codexだけを模擬する。
// 環境変数 SHOTS にフォルダーを指定すると、画面の画像とPDFを残す。
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const run=require('./browser-helper.cjs');
const T=require('../public/types.js');
const samples=require('./type-samples.json');
const shots=process.env.SHOTS;
process.env.FAKE_PLANNER='1'; // 模擬のCodexに、どの種類も tests/planner.py で組み立てさせる

const first=['structure.cover','structure.agenda','structure.section','structure.summary','message.overview','message.explanation','message.conclusion','message.bullets','compare.table','compare.comparison','chart.bar','visual.photo-text'];
const later=/^(relation\..*|proposal\.cause|visual\.diagram|flow\.(swimlane|decision)|structure\.progress|flow\.(flowchart|steps|phases|schedule|gantt|history|roadmap|cycle)|compare\.ranking|chart\..*|company\.(awards|dashboard)|analysis\.(?!persona$).*)$/; // stage3-browser.cjs で確かめる
const kinds=T.available.map(t=>t.id).filter(id=>!first.includes(id)&&!later.test(id));
// 見本の入力の画像は番号なので、ページの画像の番号（ref）に直す。
function page(id,src){
 const s=samples[id],type=T.find(id),fields=T.layers(type)[2].fields,content={};
 for(const f of fields){
  const v=s.content[f.key];if(v===undefined)continue;
  const photos=f.type==='rows'?f.columns.filter(c=>c.type==='image').map(c=>c.key):[];
  content[f.key]=f.type==='image'?'img-'+v:photos.length?v.map(r=>Object.fromEntries(Object.entries(r).map(([k,x])=>[k,photos.includes(k)?'img-'+x:x]))):v;
 }
 return {title:type.label,background:'#ffffff',tone:'bg',slideType:id,blocks:Array.from({length:s.images},(_,i)=>({type:'image',x:80,y:90+i*100,w:150,h:100,src,ref:`img-${i+1}`})),
  input:{common:s.common,...(Object.keys(s.group).length?{group:{[type.group]:s.group}}:{}),content:{[id]:content}}};
}
const design=theme=>({template:'business',font:'gothic',line:'normal',sizes:{h1:28,h2:24,h3:20,h4:16,h5:13},...(theme?{theme}:{})});

run('46 types: chosen, filled in, generated, adopted and printed with cards, computed amounts and photos',async({tab,temp,requests,saved,notice,openPage,load,pdf})=>{
 assert.equal(kinds.length,46);
 const src=await tab.evaluate(()=>{const c=document.createElement('canvas');c.width=300;c.height=200;const g=c.getContext('2d');g.fillStyle='#7aa0c0';g.fillRect(0,0,300,200);return c.toDataURL('image/png')});
 const doc=(ids,theme)=>({version:1,title:'全種類（架空）',width:1056,height:594,design:design(theme),pages:ids.map(id=>page(id,src))});
 // 選択画面に出て、探せる。
 await tab.click('#chooseType');assert.equal(await tab.locator('.picker-groups button').count(),11);await tab.fill('#typePicker input[type=search]','評価');assert.ok((await tab.locator('#typePicker').textContent()).includes('評価表'));await tab.keyboard.press('Escape');if(await tab.locator('#typePicker').isVisible())await tab.keyboard.press('Escape');

 await load(doc(kinds));const before=await saved();
 await tab.click('#generateAll');await tab.locator('#notice').filter({hasText:'46ページの修正案ができました'}).waitFor({timeout:60000});
 assert.equal(requests.length,46);
 const proposed=await saved();
 proposed.pages.forEach((p,i)=>{
  for(const key of ['missing','unverified','unused'])assert.ok(!p.candidate[key],`${kinds[i]} ${key} ${JSON.stringify(p.candidate[key])}`);
  assert.equal(p.candidate.blocks.filter(b=>b.type==='image').length,samples[kinds[i]].images,kinds[i]+'の画像');
 });
 await tab.click('#adoptAll');await notice('採用しました');
 // 枠に収まらない表、カード、文字がない。種類と入力は変わらない。
 const after=await saved();after.pages.forEach((p,i)=>assert.deepEqual([p.slideType,p.input],[before.pages[i].slideType,before.pages[i].input]));
 const out=await pdf('all.pdf');assert.equal(out.pages,46);
 assert.doesNotMatch(await tab.locator('#notice').textContent(),/収まらない|重なって/);
 const cut=await tab.evaluate(()=>[...document.querySelectorAll('#printer .part')].filter(e=>e.dataset.fits==='false'||e.offsetHeight>e.parentElement.offsetHeight+2).length);assert.equal(cut,0);
 for(const w of ['1,350','2,180,000','金額(円・税抜)','45,000','☑','✓','導入後','みなと水筒(架空)'])assert.ok(out.text.includes(w.normalize('NFKC'))||out.text.includes(w),w);
 if(shots)await fs.copyFile(path.join(temp,'all.pdf'),path.join(shots,'stage2.pdf'));

 // 画像はカードの中に1回だけ出る。カードを残した作り直しでも、画像は消えない。
 const members=kinds.indexOf('company.members')+1;await openPage(members);assert.equal(await tab.locator('#stage img').count(),3);assert.equal(await tab.locator('#stage .card img').count(),3);
 // もう一度生成しても、同じ内容になる。
 await tab.click('#generate');await notice(`${members}ページ目の修正案ができました`);assert.deepEqual(requests.at(-1).input.content.people.map(r=>r.photo),[1,2,3]);
 await tab.click('#adopt');assert.equal(await tab.locator('#stage .card img').count(),3);
 // 固定すると、作り直されない。
 await tab.click('#lock');const kept=(await saved()).pages[members-1].blocks;await tab.click('#generateAll');await tab.locator('#notice').filter({hasText:'45ページの修正案'}).waitFor({timeout:60000});
 assert.deepEqual((await saved()).pages[members-1].blocks.map(b=>b.data??b.ref??b.text),kept.map(b=>b.data??b.ref??b.text));

 // テーマの設定が、新しい部品にも効く。
 await load(doc(['message.big-number','proposal.cost','structure.next-steps'],{digits:'comma',era:'japanese',corner:'round',shadow:true,mainColor:'#0b6b5b',rules:'more'}));
 await tab.click('#generateAll');await notice('3ページの修正案ができました');await tab.click('#adoptAll');
 const card=await tab.locator('#stage .card').first().evaluate(e=>{const s=getComputedStyle(e);return [s.borderRadius,s.boxShadow!=='none']});assert.deepEqual(card,['15px',true]);
 await openPage(2);assert.match(await tab.locator('#stage table').textContent(),/2,180,000/);
 await openPage(3);assert.match(await tab.locator('#stage table').textContent(),/令和9年4月9日/);
});
