// 表紙、中身、章の区切りのレイアウトの画面操作と出力。選ぶ画面、いろいろな資料の並べ直し、土台を変えた後、低いウィンドウ、AIのツール、PDF、PPTX、全部の土台との組。Codexは模擬する。
// 場面の名前（picker、cases、body-a4、body-a4-wide、body-wide、types-a4、types-a4-wide、types-wide、hundred、drop、rate-a4、rate-a4-wide、rate-wide、later、faint、window、ai、output-a4、output-wide、a4-1〜3、a4-wide-1〜3、wide-1〜3）か「1/3」を引数に付けると、分けて走らせられる。環境変数 SHOTS にフォルダーを指定すると、画像を残す。
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const run=require('./browser-helper.cjs'),sample=require('./layout-sample.cjs'),pages=require('./design-sample.cjs');
const {save,check,printed,sameText}=require('./pptx-browser.cjs');
const D=require('../public/design.js'),K=require('../public/layouts.js'),bases=Object.keys(D.bases);
const layoutsOf=d=>d.pages.map(p=>p.layout??null),boxes=p=>p.blocks.map(b=>[b.slot,b.x,b.y,b.w,b.h]);
const content=d=>d.pages.map(p=>p.blocks.filter(b=>!['panel','rule'].includes(b.slot)).map(b=>JSON.stringify([b.type,b.text,b.src,b.data,b.bold,b.own,b.pin,b.note,b.points])).sort());
// 枠からあふれる文字、紙面からのはみ出し、文字どうしや写真との重なり。
const wrong=tab=>tab.evaluate(()=>[...document.querySelectorAll('#printer .paper')].map((p,n)=>{
 const q=p.getBoundingClientRect(),box=e=>{const r=e.getBoundingClientRect();return {x:r.x-q.x,y:r.y-q.y,w:r.width,h:r.height}},out=[],solid=[],words=(f,q)=>{const r=document.createRange();r.selectNodeContents(f);const a=[...r.getClientRects()].filter(r=>r.width>1);if(!a.length)return null;const x=Math.min(...a.map(r=>r.left))-q.x,y=Math.min(...a.map(r=>r.top))-q.y;return {x,y,w:Math.max(...a.map(r=>r.right))-q.x-x,h:Math.max(...a.map(r=>r.bottom))-q.y-y}};
 for(const e of p.querySelectorAll(':scope>.block,:scope>.frame-item')){const b=box(e),f=e.firstElementChild,frame=e.matches('.frame-item');if(b.x<-1||b.y<-1||b.x+b.w>q.width+1||b.y+b.h>q.height+1)out.push('紙面の外');if(!f&&!frame)continue;if(f&&f.tagName!=='IMG'&&f.tagName!=='svg'&&f.offsetHeight>b.h+2)out.push(`枠より高い: ${f.textContent.slice(0,8)}`);if(f?.tagName!=='svg')solid.push({...(frame||f.tagName==='IMG'?b:words(f,q)??b),frame,k:frame?'ヘッダーかフッター':f.tagName==='IMG'?'写真':f.textContent.slice(0,8)})}
 for(const [i,a] of solid.entries())for(const b of solid.slice(i+1))if(!(a.frame&&b.frame)&&a.x<b.x+b.w-1&&b.x<a.x+a.w-1&&a.y<b.y+b.h-1&&b.y<a.y+a.h-1)out.push(`${a.k}と${b.k}`);
 return out.map(t=>`${n+1}ページ目 ${t}`);
}).flat());

async function picker({tab,load,saved,notice,openPage,shot}){
 await tab.setViewportSize({width:1440,height:900});const d=sample(['cover','section','section-photo'],'wide',{template:'set-geo'});d.pages.splice(1,0,pages('wide').pages[1]);d.pages[0].title='表紙';d.pages[2].title='進め方';d.pages[3].title='写真のある区切り';await load(d);const before=await saved();
 const pressed=()=>tab.locator('#layoutPicker .design-card[aria-pressed=true]').evaluateAll(a=>a.map(e=>e.dataset.layout)),state=id=>tab.textContent(`[data-layout=${id}] .layout-state`),images=()=>tab.locator('.layout-pair img').count(),role=n=>tab.inputValue(`.layout-roles [data-page="${n-1}"]`);
 assert.equal(await tab.textContent('#layoutName'),'指定なし');await tab.click('#chooseLayout');await tab.locator('.layout-cards .design-picture img').nth(14).waitFor();
 // 役割ごとに5種。このページの役割の段だけを選べる。写真のないページで写真のレイアウトを選んでも、何も変わらず、理由が出る。
 assert.equal(await tab.locator('#layoutPicker [data-layout]').count(),15);assert.equal(await tab.locator('#layoutPicker [data-layout]:disabled').count(),10);assert.match(await state('cover-photo'),/写真がない/);assert.ok(await tab.isDisabled('#applyLayout'));
 await tab.click('[data-layout=cover-photo]');await tab.locator('.design-notes',{hasText:'写真を足すと使えます'}).waitFor();assert.ok(await tab.isDisabled('#applyLayout'));assert.equal(await images(),0);
 await tab.click('[data-layout=cover-band]');await tab.locator('.layout-pair img').nth(1).waitFor();assert.match(await tab.textContent('#applyLayout'),/1ページ/);
 // 全ページ。どのページをどの役割と見なしているかが見え、変えられる。
 await tab.click('[data-choice=scopetrue]');assert.deepEqual([await role(1),await role(2),await role(3),await role(4)],['cover','body','section','section']);assert.deepEqual(await pressed(),['cover-band']);
 await tab.click('[data-layout=section-panel]');await tab.locator('.design-notes',{hasText:'4ページ目は、写真か画像が文字と重なる'}).waitFor();await tab.locator('.layout-pair img').nth(3).waitFor();assert.match(await tab.textContent('#applyLayout'),/2ページ/);assert.match(await tab.textContent('.design-notes'),/1、3ページ目は、今の並びが手で直したものか/);await shot('layout-picker');
 // やめれば、何も変わらない。
 await tab.keyboard.press('Escape');assert.deepEqual(await saved(),before);assert.equal(await tab.evaluate(()=>document.activeElement.id),'chooseLayout');
 await tab.click('#chooseLayout');await tab.click('[data-choice=scopetrue]');await tab.click('[data-layout=cover-band]');await tab.click('[data-layout=section-panel]');await tab.click('#applyLayout');await notice('1、3ページ目を並べ直しました');assert.match(await tab.textContent('#notice'),/4ページ目は、写真か画像が文字と重なるため変えていません/);
 let now=await saved();assert.deepEqual(layoutsOf(now),['cover-band',null,'section-panel',null]);assert.deepEqual(content(now),content(before));assert.deepEqual(now.pages[3],before.pages[3]);assert.equal(await tab.textContent('#layoutName'),'帯');await shot('layout-applied');
 // 1回の「元に戻す」で、全部のページが1文字も違わずに戻る。
 await tab.click('#undo');assert.deepEqual(await saved(),before);await tab.click('#redo');assert.deepEqual(await saved(),now);await tab.reload();assert.deepEqual(await saved(),now);
 // 今のレイアウトが選ばれた状態で開く。手で動かしたページは、選んだときだけ並べ直す。
 await tab.click('#stage .block:has-text("2027年4月")');await tab.keyboard.press('ArrowDown');await tab.keyboard.press('ArrowDown');const nudged=await saved();
 await tab.click('#chooseLayout');assert.deepEqual(await pressed(),['cover-band']);assert.match(await state('cover-left'),/手で動かした/);await tab.click('[data-layout=cover-left]');await tab.locator('.design-notes',{hasText:'手で動かしたブロックがある'}).waitFor();assert.ok(await tab.isDisabled('#applyLayout'));
 await tab.check('.layout-moved input');await tab.locator('.layout-pair img').nth(1).waitFor();await tab.click('#applyLayout');await notice('1ページ目を並べ直しました');now=await saved();assert.ok(!now.pages[0].blocks.some(b=>b.slot==='panel'));await tab.click('#undo');assert.deepEqual(await saved(),nudged);
 // 役割だけを変えることも、変えてすぐ並べることもできる。種類は変わらない。
 await openPage(2);await tab.click('#chooseLayout');assert.equal(await tab.getAttribute('[data-choice=scopefalse]','aria-pressed'),'true');await tab.click('[data-choice=scopetrue]');await tab.selectOption('.layout-roles [data-page="3"]','body');assert.match(await tab.textContent('#applyLayout'),/役割だけ/);await tab.click('#applyLayout');now=await saved();assert.equal(now.pages[3].role,'body');assert.equal(now.pages[3].slideType,'structure.section');
 await openPage(4);await tab.click('#chooseLayout');await tab.click('[data-choice=scopefalse]');await tab.locator('.design-notes',{hasText:'このページは「中身」です'}).waitFor();await tab.selectOption('.layout-roles [data-page="3"]','section');await tab.click('[data-layout=section-photo]');await tab.click('#applyLayout');now=await saved();assert.ok(!('role' in now.pages[3]));assert.equal(now.pages[3].layout,'section-photo');
 // 固定したページと、採用していない案のあるページ。
 await openPage(3);await tab.click('#lock');await tab.click('#chooseLayout');await tab.click('[data-layout=section-full]');await tab.locator('.design-notes',{hasText:'固定したページ'}).waitFor();assert.ok(await tab.isDisabled('.layout-roles select'));await tab.keyboard.press('Escape');
 // 「デザインを選ぶ」からも開ける。デザインは変わらない。
 const kept=await saved();await openPage(1);await tab.click('#chooseDesign');await tab.click('.to-layouts');await tab.locator('#layoutPicker [data-layout=cover-left]').waitFor();await tab.keyboard.press('Escape');assert.deepEqual(await saved(),kept);assert.equal(await tab.evaluate(()=>document.activeElement.id),'chooseDesign');
}
// いろいろな資料を、画面の実物の高さで並べ直す。中身は失われず、変えたページはあふれも重なりもなく、変えないページは1文字も変わらない。1回で元に戻る。
async function cases({tab,load,saved}){
 let changed=0;
 for(const size of Object.keys(sample.sizes))for(const pair of [['cover-left','section-number'],['cover-center','section-full'],['cover-photo','section-photo'],['cover-band','section-panel'],['cover-apart','section-quiet']]){
  await load(sample(sample.names,size,{template:size==='a4'?'set-note':size==='wide'?'business':'set-frame',font:size==='a4'?'kyokasho':'gothic'}));const before=await saved();
  await tab.click('#chooseLayout');await tab.click('[data-choice=scopetrue]');for(const id of pair)await tab.click(`[data-layout=${id}]`);await tab.locator('.layout-pair').first().waitFor();await tab.click('#applyLayout');const now=await saved(),on=now.pages.flatMap((p,i)=>p.layout?[i+1]:[]);changed+=on.length;
  assert.deepEqual(content(now),content(before),`${size} ${pair}`);now.pages.forEach((p,i)=>{if(!p.layout)assert.deepEqual(p,before.pages[i],`${size} ${pair} ${p.title}`)});
  await tab.evaluate(()=>{window.print=()=>{}});await tab.click('#print');await tab.emulateMedia({media:'print'});const bad=await wrong(tab);await tab.emulateMedia({media:null});assert.deepEqual(bad.filter(t=>on.includes(parseInt(t))),[],`${size} ${pair}`);
  await tab.click('#undo');assert.deepEqual(await saved(),before);
 }
 assert.ok(changed>90,String(changed));
}
// 中身のいろいろなページ。読む順番、文字の大きさ、横並びが変わらず、あふれも重なりもない。1回で元に戻る。
const fonts=tab=>tab.evaluate(()=>[...document.querySelectorAll('#printer .paper')].map(p=>[...p.querySelectorAll('.block')].filter(e=>e.textContent.trim()).map(e=>[e.textContent.replace(/\s/g,'').slice(0,12),Math.min(...[...e.querySelectorAll('text,td,th,div')].filter(t=>t.tagName!=='DIV'||!t.children.length&&t.textContent).map(t=>parseFloat(getComputedStyle(t).fontSize)))])));
const onPaper=async(tab,f)=>{await tab.evaluate(()=>{window.print=()=>{}});await tab.click('#print');await tab.emulateMedia({media:'print'});const r=await f();await tab.emulateMedia({media:null});return r};
// 文章、表、グラフのうち、段や脇で隣どうしになったものを除き、前にあったものは、左か上にある。
const inOrder=(was,now)=>{const at=b=>now.blocks.find(q=>q.id===b.id),list=require('../public/parts.js').visible(was.blocks).filter(b=>!b.note&&!b.pin&&!b.angle&&['text','part','image'].includes(b.type));return list.every((a,i)=>list.slice(i+1).every(b=>{if(a.y+a.h>b.y+6)return true;const p=at(a),q=at(b);return p.y+p.h<=q.y+6||p.x+p.w<=q.x+6}))};
async function fits({tab,load,saved},d,names,id,told){
 await load(d);const before=await saved(),was=await onPaper(tab,()=>fonts(tab)),start=new Set(await onPaper(tab,()=>wrong(tab)));
 await tab.click('#chooseLayout');await tab.click('[data-choice=scopetrue]');await tab.click(`[data-layout=${id}]`);if(await tab.isDisabled('#applyLayout'))throw new Error(`${told} ${id} 変わるページがない`);await tab.click('#applyLayout');const now=await saved(),on=now.pages.flatMap((p,i)=>p.layout===id?[i+1]:[]);
 const plain=d=>d.pages.map(p=>p.blocks.filter(b=>b.slot!=='panel').map(b=>JSON.stringify([b.id,b.type,b.text,b.src,b.data,b.bold,b.font,b.color,b.own,b.pin,b.points,b.look,b.group])).sort());assert.deepEqual(plain(now),plain(before),`${told} ${id}`);
 now.pages.forEach((p,i)=>{if(!p.layout)assert.deepEqual(p,before.pages[i],`${told} ${id} ${names[i]}`);else assert.ok(inOrder(before.pages[i],p),`${told} ${id} ${names[i]} 順番`)});
 const [bad,seen]=await onPaper(tab,async()=>[await wrong(tab),await fonts(tab)]);assert.deepEqual(bad.filter(t=>on.includes(parseInt(t))&&!start.has(t)).map(t=>names[parseInt(t)-1]+t),[],`${told} ${id}`);
 for(const n of on)for(const [text,size] of was[n-1]){const mine=seen[n-1].filter(s=>s[0]===text).map(s=>s[1]);if(mine.length)assert.ok(Math.max(...mine)>=size-.1,`${told} ${id} ${names[n-1]} 文字が小さくなった ${text}`)}
 const why=await tab.textContent('#notice');await tab.click('#undo');assert.deepEqual(await saved(),before,`${told} ${id} 元に戻す`);return {on,why,total:now.pages.filter((p,i)=>!p.layout).length};
}
const body=size=>async t=>{
 const names=sample.names.filter(n=>n.startsWith('body')),expect={'body-top':15,'body-side-head':14,'body-two':12,'body-aside':9,'body-airy':14};
 for(const id of Object.keys(expect)){const r=await fits(t,sample(names,size,{template:size==='a4'?'set-note':size==='wide'?'set-muji':'set-frame',font:size==='a4'?'kyokasho':'gothic'}),names,id,size);if(process.env.ALL)console.log(size,id,r.on.length,names.filter((n,i)=>!r.on.includes(i+1)).join(' '));assert.ok(r.on.length>=expect[id],`${size} ${id} ${r.on.length}`)}
};
// 115種類のページを作り、全部に当てる。1つの資料は100ページまでなので、2つに分ける。
const typed=size=>async t=>{
 const {tab,load,notice,saved}=t,T=require('../public/types.js'),page=require('./sample-page.cjs'),[width,height]=sample.sizes[size],total={};
 for(const part of ['1/2','2/2']){
  const kinds=run.pick(T.available.map(t=>t.id),part);await load({version:1,width,height,title:'全種類（架空）',design:{template:'set-biz',font:'gothic',line:'normal'},pages:kinds.map(id=>page(id,sample.photo))});
  await tab.click('#generateAll');await notice('ページの修正案ができました');await tab.click('#adoptAll');await notice('採用しました');const d=await saved();for(const p of d.pages){delete p.before;if(!['structure.cover','structure.section'].includes(p.slideType))p.role='body'}
  for(const l of K.ofRole('body')){const r=await fits(t,d,kinds,l.id,size),s=total[l.label]??={done:0,why:{}};s.done+=r.on.length;for(const line of r.why.split('\n').slice(1)){const m=/ページ目は、(.+?ため)変えて/.exec(line);if(m)s.why[m[1]]=(s.why[m[1]]??0)+1}}
 }
 if(process.env.ALL)console.log(size,JSON.stringify(total,null,1));assert.ok(total['見出し上'].done>=100,JSON.stringify(total));
};
// 100ページの資料でも、選ぶ、当てる、戻すが、どれも待たされない。1つの操作の上限は、混んだPCでも通る3秒。
async function hundred({tab,load,saved}){
 const names=sample.names.filter(n=>n.startsWith('body')),d=sample(Array.from({length:100},(_,i)=>names[i%names.length]),'wide',{template:'set-frame'});d.pages.forEach((p,i)=>{for(const b of p.blocks)if(b.type==='text')b.text+=' '+(i+1)});await load(d);const before=await saved(),took={};
 const time=async(name,f)=>{const t=Date.now();await f();took[name]=Date.now()-t},ready=()=>tab.waitForFunction(()=>/この並べ方/.test(document.querySelector('#applyLayout').textContent));
 await time('開く',()=>tab.click('#chooseLayout').then(()=>tab.locator('.layout-cards .design-picture img').first().waitFor()));await tab.click('[data-choice=scopetrue]');
 for(const l of K.ofRole('body'))await time(l.label,()=>tab.click(`[data-layout=${l.id}]`).then(ready));await tab.click('[data-layout=body-top]');await ready();
 await time('当てる',()=>tab.click('#applyLayout').then(()=>tab.locator('#notice',{hasText:'並べ直しました'}).waitFor()));assert.ok((await saved()).pages.filter(p=>p.layout).length>70);await time('戻す',()=>tab.click('#undo').then(()=>tab.evaluate(()=>1)));assert.deepEqual(await saved(),before);
 // 図形のある表紙が100ページあり、飾りを外すとき。
 const c=Object.keys(sample.shaped).filter(n=>n[0]==='c');await load(sample(Array.from({length:100},(_,i)=>c[i%c.length]),'wide',{template:'set-frame'}));const first=await saved();await tab.click('#chooseLayout');await tab.click('[data-choice=scopetrue]');await tab.click('[data-layout=cover-left]');await ready();await time('図形を外す',()=>tab.click('#dropShapes').then(()=>tab.waitForFunction(()=>document.querySelector('.layout-marked'))));
 await time('残りを見る',()=>tab.click('.layout-more').then(()=>tab.waitForFunction(()=>document.querySelectorAll('.layout-pair').length>40)));await time('外して当てる',()=>tab.click('#applyLayout').then(()=>tab.locator('#notice',{hasText:'外した飾りの図形'}).waitFor()));await tab.click('#undo');assert.deepEqual(await saved(),first);
 console.log('100ページ（ミリ秒）',JSON.stringify(took));assert.ok(Math.max(...Object.values(took))<3000,JSON.stringify(took));
}
// 飾りの図形を外して並べ直す。最初はオフ。外れる図形と文字の色を、当てる前に見せる。やめれば変わらず、1回で元に戻る。
async function drop({tab,load,saved,notice,openPage,shot,pdf},t={tab,load,saved,pdf}){
 const names=['c-band','c-clean','c-card','c-label','s-disc','b-dark','c-band','c-full'],d=sample(names,'wide',{template:'set-biz'});d.pages.forEach((p,i)=>p.title=`架空のページ ${i+1}`);await load(d);await openPage(7);await tab.click('#lock');await openPage(1);const before=await saved(),shapes=d=>d.pages.map(p=>p.blocks.filter(b=>b.type==='shape'&&b.slot!=='panel').length);
 const choose=async()=>{await tab.click('#chooseLayout');await tab.click('[data-choice=scopetrue]');for(const id of ['cover-left','section-number','body-top'])await tab.click(`[data-layout=${id}]`)},applied=n=>tab.waitForFunction(n=>document.querySelector('#applyLayout').textContent.includes(`（${n}ページ）`)&&document.querySelectorAll('.layout-pair').length===n,n);
 await tab.setViewportSize({width:1440,height:900});await choose();assert.equal(await tab.isChecked('#dropShapes'),false);await applied(1);assert.equal(await tab.locator('.layout-marked').count(),0);assert.match(await tab.textContent('.design-notes'),/動かせない図形と重なる/);
 // 選ぶと、どのページで何個外れるか、どれが外れるか、文字の色がどう変わるかが出る。まだ変わっていない。
 await tab.check('#dropShapes');await applied(6);assert.match(await tab.textContent('.design-notes'),/飾りの図形が外れるページ：1ページ目 1個、3ページ目 2個、5ページ目 1個、6ページ目 1個、8ページ目 1個/);assert.match(await tab.textContent('.design-notes'),/4ページ目は、外せない図形（文字の入った図形）があるため、変わりません/);assert.match(await tab.textContent('.design-notes'),/7ページ目は、固定したページ/);assert.match(await tab.textContent('.design-notes'),/1、3、5、6、8ページ目の外れる図形は、.*分かりません/);
 assert.deepEqual(await tab.locator('.layout-marked').evaluateAll(a=>a.map(e=>e.querySelectorAll('i').length)),[1,2,1,1,1]);const first=tab.locator('.layout-pair').first();assert.match(await first.textContent(),/外れる図形 1個：1 長方形（「窓口の改善と来年度の進め方」の下）/);assert.match(await first.textContent(),/文字の色も変わります/);assert.equal(await first.locator('.color-chip').count(),4);
 // 枠は、図形のある所に付く。
 const at=await first.evaluate(e=>{const a=e.querySelector('.layout-marked').getBoundingClientRect(),b=e.querySelector('i').getBoundingClientRect();return [(b.y-a.y)/a.height,b.height/a.height]});assert.ok(Math.abs(at[0]-170/594)<.01&&Math.abs(at[1]-190/594)<.02,String(at));
 for(const [w,h] of [[1000,700],[1440,900]]){
  await tab.setViewportSize({width:w,height:h});await tab.locator('#dropShapes').scrollIntoViewIfNeeded();await tab.locator('#dropShapes').click({trial:true});await shot(`layout-drop-picker-${w}x${h}`);await first.scrollIntoViewIfNeeded();await tab.evaluate(()=>{const s=document.querySelector('#layoutPicker .design-scroll');s.scrollTop+=document.querySelector('.layout-try').getBoundingClientRect().top-s.getBoundingClientRect().top});await shot(`layout-drop-compare-${w}x${h}`);
  assert.deepEqual(await tab.evaluate(()=>['#layoutPicker','.layout-body','#layoutPicker .design-scroll','.layout-gone'].filter(s=>{const e=document.querySelector(s);return e.scrollWidth>e.clientWidth+1})),[],String(w));assert.ok(await tab.evaluate(()=>{const r=document.querySelector('#applyLayout').getBoundingClientRect();return r.bottom<=innerHeight&&r.right<=innerWidth}),String(w));
 }
 // やめれば変わらず、次に開くとオフに戻っている。
 await tab.keyboard.press('Escape');assert.deepEqual(await saved(),before);await choose();assert.equal(await tab.isChecked('#dropShapes'),false);
 await tab.focus('#dropShapes');await tab.keyboard.press('Space');await applied(6);await tab.click('#applyLayout');await notice('外した飾りの図形：1ページ目 1個、3ページ目 2個');const now=await saved();assert.deepEqual(shapes(now),[0,0,0,2,0,0,1,0]);assert.deepEqual(now.pages[3],before.pages[3]);assert.deepEqual(now.pages[6],before.pages[6]);
 const words=d=>d.pages.map(p=>p.blocks.filter(b=>b.type==='text').map(b=>b.text).sort());assert.deepEqual(words(now),words(before));await shot('layout-drop-applied');
 await tab.click('#undo');assert.deepEqual(await saved(),before);await tab.click('#redo');assert.deepEqual(await saved(),now);await tab.reload();assert.deepEqual(await saved(),now);
 // 外した後の結果が、JSON、PDF、PPTXでも保たれる。
 await load(JSON.parse(JSON.stringify(now)));const again=await saved();assert.deepEqual(again.pages.map(boxes),now.pages.map(boxes));assert.deepEqual(again.pages.map(p=>p.blocks.map(b=>b.color)),now.pages.map(p=>p.blocks.map(b=>b.color)));
 await tab.evaluate(()=>{window.print=()=>{}});const out=await t.pdf('drop.pdf'),plain=s=>s.normalize('NFKC').replace(/\s/g,'');assert.equal(out.pages,8);now.pages.forEach((p,i)=>{for(const b of p.blocks.filter(b=>b.type==='text'))assert.ok(out.sheets[i].includes(plain(b.text)),b.text)});
 const file=await save(t,'drop'),r=await check(tab,file.data,8),papers=await printed(tab);r.slides.forEach((s,i)=>sameText(s,papers[i],names[i]));
}
// 図形のあるページの見本で、選ぶ前と選んだ後に、変えられるページの割合を測る。図形を外したページは、あふれも重なりもなく、文字が読め、1回で元に戻る。
const rate=size=>async({tab,load,saved})=>{
 const names=Object.keys(sample.shaped),[width,height]=sample.sizes[size],by={cover:'c',section:'s',body:'b'},total={};
 for(const [n,role] of Object.keys(by).entries())for(const l of K.ofRole(role).filter(l=>!l.needs||l.needs==='number')){
  const mine=names.filter(n=>n[0]===by[role]);await load(sample(mine,size,{template:['business','set-frame','set-biz'][n]}));const before=await saved(),count=[];
  for(const on of [false,true]){
   await tab.click('#chooseLayout');await tab.click('[data-choice=scopetrue]');await tab.click(`[data-layout=${l.id}]`);if(on)await tab.check('#dropShapes');await tab.waitForFunction(()=>/この並べ方/.test(document.querySelector('#applyLayout').textContent));await tab.click('#applyLayout');const now=await saved(),done=now.pages.flatMap((p,i)=>p.layout?[i+1]:[]);count.push(done.length);
   now.pages.forEach((p,i)=>{if(!p.layout)assert.deepEqual(p,before.pages[i],`${size} ${l.id} ${mine[i]}`)});
   if(on){
    const many=p=>p.blocks.filter(b=>b.type==='shape'&&b.slot!=='panel').length,gone=done.filter(n=>many(now.pages[n-1])<many(before.pages[n-1]));
    await tab.evaluate(()=>{window.print=()=>{}});await tab.click('#print');await tab.emulateMedia({media:'print'});await tab.setViewportSize({width,height});const bad=(await wrong(tab)).filter(t=>gone.includes(parseInt(t))),poor=(await contrast(tab,width,height)).filter(s=>gone.includes(s.page+1)&&s.least<(s.size>=24?3:4.45)).map(s=>[mine[s.page],s.text,s.least]);await tab.emulateMedia({media:null});await tab.setViewportSize({width:1440,height:1000});assert.deepEqual([bad,poor],[[],[]],`${size} ${l.id}`);
   }
   await tab.click('#undo');assert.deepEqual(await saved(),before);
  }
  assert.ok(count[1]>=count[0]);const s=total[role]??=[0,0,0];s[0]+=count[0];s[1]+=count[1];s[2]+=mine.length;
 }
 console.log(size,'変えられるページ（選ぶ前、選んだ後、全部）',JSON.stringify(total));assert.ok(total.cover[1]>total.cover[0]*1.4,JSON.stringify(total));
};
// レイアウトを選んだ後に、土台、文字サイズ、用紙を変える。ブロックは動かず、当て直せるページを知らせる。以前の資料は、開いただけでは変わらない。
async function later({tab,load,saved,notice,setSize,openPage}){
 const choose=async id=>{await tab.click('#chooseDesign');await tab.click(`[data-place=list] [data-base=${id}]`);await tab.click('#applyDesign')};
 await load(sample(['cover','section'],'wide',{template:'set-muji'}));await tab.click('#chooseLayout');await tab.click('[data-choice=scopetrue]');await tab.click('[data-layout=cover-band]');await tab.click('[data-layout=section-full]');await tab.click('#applyLayout');const first=await saved();
 await tab.setChecked('#designAll',true);await choose('set-frame');await notice('1、2ページ目は、レイアウトを当て直すと');let now=await saved();assert.deepEqual(now.pages.map(boxes),first.pages.map(boxes));assert.notEqual(now.pages[0].blocks.find(b=>b.slot==='panel').fill,first.pages[0].blocks.find(b=>b.slot==='panel').fill);
 // 同じレイアウトのまま当て直すと、額の内側に収まり、知らせが消える。
 await tab.click('#chooseLayout');await tab.click('[data-choice=scopetrue]');assert.equal(await tab.locator('#layoutPicker .design-card[aria-pressed=true]').count(),2);await tab.click('#applyLayout');now=await saved();const panel=now.pages[1].blocks.find(b=>b.slot==='panel');assert.ok(panel.x>0&&panel.x+panel.w<1056);assert.doesNotMatch(await tab.textContent('#notice'),/重なって/);
 await setSize('h1',40);await notice('当て直すと');now=await saved();assert.equal(now.pages[0].blocks.find(b=>b.slot==='title').font,68);await tab.click('#undo');
 await tab.click('#tabPage');await tab.selectOption('#size','794,1123');await notice('当て直すと');
 // 以前の形式の資料。
 const old=sample(['cover-old','cover','section']);for(const p of old.pages)delete p.role;await load(old);const before=await saved();assert.ok(!/"(slot|placed|scale|layout|role)"/.test(JSON.stringify(before)));await tab.reload();await openPage(2);await tab.click('#chooseLayout');await tab.keyboard.press('Escape');assert.deepEqual(await saved(),before);
}
// 土台の背景の絵がほとんど隠れる組は、見本と、選んだ後の知らせで分かる。
async function faint({tab,load}){
 for(const [template,id,told] of [['set-wave','cover-photo',true],['set-wave','section-full',true],['set-geo','cover-left',false],['set-muji','section-quiet',false]]){
  await load(sample([id==='cover-photo'?'cover-photo':id.startsWith('cover')?'cover':'section'],'wide',{template}));await tab.click('#chooseLayout');await tab.locator(`[data-layout=${id}] img`).waitFor();await tab.click(`[data-layout=${id}]`);await tab.locator('.layout-pair img').first().waitFor();
  assert.equal(/ほとんど隠れます/.test(await tab.textContent(`[data-layout=${id}]`)),told,template+id);assert.equal(/背景の絵がほとんど隠れます/.test(await tab.textContent('.design-notes')),told,template+id);await tab.keyboard.press('Escape');
 }
}
async function window_({tab,load,shot}){
 const d=sample(['cover','section','section-photo','body-many','body-heads','body-table'],'wide',{template:'set-geo'});d.pages.forEach((p,i)=>p.title=`架空の長い見出しのページ ${i+1}`);await load(d);
 for(const size of [[1000,700],[1280,800],[1440,900]]){
  await tab.setViewportSize({width:size[0],height:size[1]});const at=size.join('x');
  // 右パネルの「レイアウトを選ぶ」が、切れずに押せる。
  await tab.locator('#chooseLayout').click({trial:true});await shot(`layout-window-${at}`);await tab.click('#chooseLayout');await tab.click('[data-choice=scopetrue]');await tab.click('[data-layout=cover-left]');await tab.click('[data-layout=body-two]');await tab.locator('.layout-pair img').nth(3).waitFor();assert.match(await tab.textContent('.layout-pair:nth-of-type(2)'),/4ページ目/);await shot(`layout-body-picker-${at}`);
  assert.deepEqual(await tab.evaluate(()=>['#layoutPicker','.layout-body','.layout-groups','#layoutPicker .design-scroll','.layout-roles'].filter(s=>{const e=document.querySelector(s);return e.scrollWidth>e.clientWidth+1})),[],at);
  const inside=await tab.evaluate(()=>{const r=document.querySelector('#applyLayout').getBoundingClientRect();return r.bottom<=innerHeight&&r.right<=innerWidth});assert.ok(inside,at);await tab.locator('#applyLayout').click({trial:true});await tab.locator('[data-layout=section-quiet]').scrollIntoViewIfNeeded();await shot(`layout-picker-${at}`);
  // キーボードだけで選べる。
  await tab.focus('[data-layout=cover-center]');await tab.keyboard.press('Enter');assert.equal(await tab.getAttribute('[data-layout=cover-center]','aria-pressed'),'true');await tab.keyboard.press('Escape');
 }
}
async function ai({tab,load,saved,notice,idle,wish,openPage,requests,shot}){
 const call=(target,layout,words='帯に')=>`${words} [[set_layout ${JSON.stringify({target,layout})}]]`,ask=async text=>{await tab.fill('#askLayout',text);await tab.press('#askLayout','Tab')};
 await load(sample(['cover','section','section-pin','section-bare']));await openPage(3);await tab.click('#lock');await openPage(1);const before=await saved();
 // 指示から選ぶ。レイアウトだけの指示では、紙面を作るAIを呼ばない。採用するまで変わらない。
 await ask(call('document','section-number','章の区切りは大きな番号で')+' '+call('p1','cover-band'));await tab.click('#generateLayout');await idle();assert.equal(requests.length,0);const plan=await tab.textContent('#plan');assert.match(plan,/レイアウト：指定なし → 帯/);assert.match(plan,/3ページ目のレイアウト「大きな番号」 — 固定したページのため/);assert.match(plan,/4ページ目のレイアウト「大きな番号」 — 章の番号の文字がないため/);assert.match(await tab.textContent('#notice'),/文章と画像は変えていません/);await shot('layout-ai');
 assert.deepEqual(layoutsOf(await saved()),[null,null,null,null]);await tab.click('#adopt');let now=await saved();assert.deepEqual(layoutsOf(now),['cover-band','section-number',null,null]);assert.deepEqual(content(now),content(before));
 const back=async()=>{await tab.click('#undo');await tab.click('#undo')};await tab.click('#undo');assert.ok((await saved()).settingPlan);await tab.click('#discard');assert.deepEqual(layoutsOf(await saved()),[null,null,null,null]);
 // 手で動かしたページは、AIに頼んでも変わらない。
 await ask('');await tab.click('#chooseLayout');await tab.click('[data-layout=cover-left]');await tab.click('#applyLayout');await tab.click('#stage .block:has-text("2027年4月")');await tab.keyboard.press('ArrowDown');const moved=await saved();await tab.keyboard.press('Escape');await ask(call('p1','cover-band'));await tab.click('#generateLayout');await idle();assert.match(await tab.textContent('#notice'),/手で動かした/);now=await saved();assert.deepEqual(now.pages[0].blocks,moved.pages[0].blocks);assert.ok(!now.settingPlan);
 // 中身も、AIに頼める。並べるのはアプリで、入らないページは理由が出る。
 const held=await saved();await load(sample(['cover','body-many','body-none']));const plainBody=await saved();await ask(call('document','body-two','中身は2段に'));await tab.click('#generateLayout');await idle();assert.equal(requests.length,0);assert.match(await tab.textContent('#plan'),/レイアウト：指定なし → 2段/);assert.match(await tab.textContent('#plan'),/3ページ目のレイアウト「2段」 — 見出しになる文字がないため/);await tab.click('#adopt');now=await saved();assert.deepEqual(layoutsOf(now),[null,'body-two',null]);assert.deepEqual(content(now),content(plainBody));await load(held);await openPage(1);
 // デザインの欄からは変えられない。
 await ask('');await wish(call('p1','cover-band'),false);await tab.click('#generateDesign');await idle();assert.ok(!(await saved()).settingPlan);assert.equal((await saved()).pages[0].layout,'cover-left');
}
const output=size=>async t=>{
 const {tab,load,saved,pdf,shot}=t,names=['cover','cover-photo','section','section-photo'],all=K.list.map(l=>[l.role==='body'?l.id==='body-two'?'body-heads':'body-many':l.role==='cover'?l.needs?'cover-photo':'cover':l.needs==='photo'?'section-photo':'section',l.id]),d=sample(all.map(a=>a[0]),size,{template:'set-biz',theme:{pageNumber:'footerRight',docTitle:'footerLeft'}});
 await load(d);await tab.evaluate(()=>{window.print=()=>{}});for(const [i,[,id]] of all.entries()){await tab.locator('#outline li').nth(i).locator('button').first().click();await tab.click('#chooseLayout');await tab.click(`[data-layout=${id}]`);await tab.click('#applyLayout')}
 const now=await saved();assert.deepEqual(layoutsOf(now),K.list.map(l=>l.id));await tab.reload();assert.deepEqual(await saved(),now);
 const out=await pdf('layouts.pdf'),plain=s=>s.normalize('NFKC').replace(/\s/g,'');assert.equal(out.pages,15);now.pages.forEach((p,i)=>{for(const b of p.blocks.filter(b=>b.type==='text'))for(const line of b.text.split('\n'))assert.ok(out.sheets[i].includes(plain(line)),`${p.layout} ${b.text}`)});
 // PPTXでも、文字は文字、帯と面は図形、写真は写真のまま。
 const file=await save(t,'layouts'),r=await check(tab,file.data,15),papers=await printed(tab);r.slides.forEach((s,i)=>sameText(s,papers[i],K.list[i].id));assert.deepEqual(r.slides.map(s=>s.kinds.pic),K.list.map(l=>l.needs==='photo'||l.id==='cover-photo'?1:0));
 // JSONを保存して開き直しても、選んだレイアウトと印が残る。
 await load(JSON.parse(JSON.stringify(now)));const again=await saved();assert.deepEqual(layoutsOf(again),layoutsOf(now));assert.deepEqual(again.pages.map(boxes),now.pages.map(boxes));
};
// 全部の土台との組。実物の高さで並べ、あふれ、重なり、文字の下の画素との明るさの比、背景の絵の残りを見る。
// ふだんは、土台ごとにおすすめの3色を1組。環境変数 ALL=1 で、3色の全部、明るさが反対の色、短い文章と長い文章も調べる。
const words={normal:{},short:{title:'進め方',subtitle:'',meta:[]},long:{title:'全部の窓口へ広げるための、来年度の進め方と役割の分担について'}},story='受付の手順を見直し、3つあった窓口を1つにまとめました。来る前に用紙を書けるようにして、窓口での記入も減らしています。';
// 中身は、文章とグラフと箇条書き。長い方は、文章が3倍。入りきらない組は、失敗ではなく、数を出す。
words.body={normal:{},short:{chart:false},long:{title:'受付の手順を見直した結果、待ち時間は半分になりました',text:story.repeat(3),points:'・朝の混雑がなくなり、開店の前の列もなくなった\n・電話の問い合わせが3割減った\n・職員の残業が月8時間減った\n・用紙の書き直しが半分になった\n・案内の係を1人減らせた'}};
const combos=(size,part)=>async({tab,load})=>{
 const [width,height]=sample.sizes[size],theme={pageNumber:'footerRight',docTitle:'footerLeft',companyText:'架空サービス株式会社',company:'headerRight'},jobs=[];
 for(const [n,base] of bases.entries()){
  if(n%3!==part)continue;const b=D.bases[base],mine=b.colors,first=mine[(n+Object.keys(sample.sizes).indexOf(size))%mine.length],far=(D.recommended[first].tone==='dark'?['w-red','t-sky','t-lemon']:['d-navy','d-wine','d-neon'])[n%3];
  for(const l of K.list.filter(l=>!process.env.ROLE||l.role===process.env.ROLE)){for(const color of process.env.ALL?[...mine,far]:[first])for(const cover of process.env.ALL?[false,true]:[true])jobs.push({base,id:l.id,color,cover,amount:'normal'});if(process.env.ALL)for(const amount of ['short','long'])jobs.push({base,id:l.id,color:first,cover:true,amount})}
 }
 const poor=[],bad=[],faint=new Map(),none=[];let spots=0;
 await tab.evaluate(()=>{window.print=()=>{}});
 for(let i=0;i<jobs.length;i+=70){
  const list=jobs.slice(i,i+70),made=await tab.evaluate(([list,width,height,theme,photo,words])=>list.map(j=>{
   const D=PdfDesign,c=D.recommended[j.color],own={template:j.base,font:D.bases[j.base].font,theme:{bgColor:c.base,mainColor:c.main,accentColor:c.accent,...(j.cover?{frameOnCover:true}:{})}},design=D.normalize({...own,line:'normal',theme:{...theme,...own.theme}}),r=PdfLayouts.sample({width,height,design},j.id,photo,j.id.startsWith('body-')?words.body[j.amount]:words[j.amount]);
   if(r.why)return {why:r.why};
   return {page:{...r.doc.pages[0],ownDesign:own},left:PdfLayoutPicker.visible(r.doc)??9};
  }),[list,width,height,theme,sample.photo,words]);
  const good=list.map((j,k)=>({...j,...made[k]})).filter(j=>{if(j.why)none.push([j.base,j.id,j.amount,j.why]);return !j.why});if(!good.length)continue;
  for(const j of good)if(!j.cover||!process.env.ALL){const key=j.base+' '+j.id;faint.set(key,Math.min(faint.get(key)??9,j.left))}
  await load({version:1,width,height,title:'架空の改善報告',design:{template:'business',font:'gothic',line:'normal',theme},pages:good.map(j=>j.page)});await tab.click('#print');await tab.emulateMedia({media:'print'});await tab.setViewportSize({width,height});
  for(const t of await wrong(tab)){const j=good[parseInt(t)-1];bad.push([j.base,j.id,j.amount,j.color,t])}
  const seen=await contrast(tab,width,height);spots+=seen.length;for(const s of seen)if(s.least<(s.size>=24?3:4.45)){const j=good[s.page];poor.push([j.base,j.id,j.color,s.text,+s.least.toFixed(2)])}
  await tab.emulateMedia({media:null});await tab.setViewportSize({width:1440,height:1000});
 }
 const hides=[...faint].filter(([,v])=>v<.25).map(([k])=>k).sort();
 if(process.env.REPORT)await fs.writeFile(path.join(process.env.REPORT,`combos-${size}-${part+1}.json`),JSON.stringify({jobs:jobs.length,spots,bad,poor,none,faint:[...faint]}));
 if(process.env.ALL){console.log(size,part+1,JSON.stringify({jobs:jobs.length,spots,bad:bad.length,poor:poor.length,none:none.length,nones:Object.entries(none.reduce((o,n)=>{const k=n[1]+' '+n[2];o[k]=new Set([...(o[k]??[]),n[0]]);return o},{})).map(([k,v])=>`${k} ${v.size}`),hides:hides.length}));return}
 assert.deepEqual({bad,poor,none:none.filter(n=>!n[1].startsWith('body-'))},{bad:[],poor:[],none:[]});assert.ok(spots>jobs.length*2);
};
// 印刷用の紙面で、文字のある所の実際の画素と、文字の色を比べる。文字の枠の中で、いちばん読みにくい点を見る。紙面を6枚ずつ写す。
async function contrast(tab,width,height){
 const spots=await tab.evaluate(()=>{
  const out=[];document.querySelectorAll('#printer .paper').forEach((p,page)=>{const top=p.getBoundingClientRect();for(const e of p.querySelectorAll(':not(svg *)')){
   const texts=[...e.childNodes].filter(n=>n.nodeType===3&&n.data.trim());if(!texts.length)continue;const s=getComputedStyle(e);
   for(const n of texts){const r=document.createRange();r.selectNodeContents(n);for(const q of r.getClientRects())if(q.width>2)out.push({page,x:q.x-top.x,y:q.y-top.y+q.height*.18,w:q.width,h:q.height*.64,color:s.color,size:parseFloat(s.fontSize),text:n.data.slice(0,12)})}
  }});
  const s=document.createElement('style');s.id='hide-text';s.textContent='#printer .paper *{color:transparent!important}';document.head.append(s);return out;
 });
 const count=await tab.locator('#printer .paper').count(),out=[];
 for(let from=0;from<count;from+=6){
  const to=Math.min(from+6,count);await tab.setViewportSize({width,height:height*(to-from)});await tab.evaluate(([from,to])=>{document.querySelectorAll('#printer .paper').forEach((p,i)=>p.style.display=i>=from&&i<to?'':'none');scrollTo(0,0)},[from,to]);
  const tops=await tab.evaluate(()=>[...document.querySelectorAll('#printer .paper')].map(p=>p.style.display==='none'?null:p.getBoundingClientRect().y)),image=(await tab.screenshot()).toString('base64');
  out.push(...await tab.evaluate(async([image,spots])=>{
   const img=new Image();img.src='data:image/png;base64,'+image;await img.decode();const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(img,0,0);
   const lum=(r,g,b)=>[r,g,b].map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
   return spots.map(s=>{const a=lum(...s.color.match(/[\d.]+/g).map(Number)),{data}=g.getImageData(Math.max(0,Math.round(s.x)),Math.max(0,Math.round(s.y)),Math.max(1,Math.floor(s.w)),Math.max(1,Math.floor(s.h)));const px=new Set(new Uint32Array(data.buffer));let least=99;for(const v of px){const b=lum(v&255,v>>8&255,v>>16&255);least=Math.min(least,(Math.max(a,b)+.05)/(Math.min(a,b)+.05))}return {...s,least}});
  },[image,spots.filter(s=>s.page>=from&&s.page<to).map(s=>({...s,y:s.y+tops[s.page]}))]));
 }
 await tab.evaluate(()=>{document.querySelector('#hide-text').remove();document.querySelectorAll('#printer .paper').forEach(p=>p.style.display='')});return out;
}
run.scenes('ページのレイアウト',{picker,cases,...Object.fromEntries(Object.keys(sample.sizes).flatMap(s=>[['body-'+s,body(s)],['types-'+s,typed(s)]])),hundred,drop,...Object.fromEntries(Object.keys(sample.sizes).map(s=>['rate-'+s,rate(s)])),later,faint,window:window_,ai,'output-a4':output('a4'),'output-wide':output('wide'),...Object.fromEntries(Object.keys(sample.sizes).flatMap(size=>[0,1,2].map(n=>[`${size}-${n+1}`,combos(size,n)])))});
