// デザインの土台の画面操作と出力。選ぶ画面、全ページとこのページだけ、低いウィンドウ、読みやすさ、PDF、PPTX、AIのツール。Codexは模擬する。
// 場面の名前（picker、scope、window、ai、a4-1〜4、a4-wide-1〜4、wide-1〜4、pptx-1〜4、weight-1〜6）か「1/3」を引数に付けると、分けて走らせられる。環境変数 SHOTS にフォルダーを指定すると、画像を残す。
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const run=require('./browser-helper.cjs'),sample=require('./design-sample.cjs');
const {save,check,printed,sameText}=require('./pptx-browser.cjs');
const D=require('../public/design.js'),ids=Object.keys(D.bases);
const shown=(tab,sel='#stage')=>tab.locator(sel+' .ground').count();
const colorsOf=d=>['bgColor','mainColor','accentColor'].map(k=>d.theme?.[k]);

async function picker({tab,load,saved,notice,shot}){
 const cards=()=>tab.locator('[data-place=list] [data-base]').evaluateAll(a=>a.map(e=>e.dataset.base)),filter=k=>tab.click(`[data-filter=${k}]`);
 await tab.setViewportSize({width:1440,height:900});await load(sample('a4-wide',{theme:{purpose:'提案',audience:'経営層'}}));const before=await saved();
 await tab.click('#chooseDesign');await tab.locator('.design-try img').nth(2).waitFor();await shot('picker');
 // おすすめ、分類、用途、検索。全部を見るときは、分類ごとに分ける。見本は、見えている所だけを先に描く。
 assert.equal((await cards()).length,42);assert.deepEqual(await tab.locator('.design-cards h3').evaluateAll(a=>a.map(e=>e.textContent)),['おすすめ目的、読み手、ページの種類から','単色・グラデーション4種','模様11種','素材7種','雰囲気8種','季節・行事6種','業種6種']);assert.equal(await tab.locator('[data-place=advice] [data-base]').count(),3);assert.ok(await tab.locator('[data-place=advice] [data-base=set-biz]').count());
 assert.ok(await tab.locator('[data-place=list] .design-picture img').count()<42);await tab.locator('[data-base=set-it]').scrollIntoViewIfNeeded();await tab.locator('[data-base=set-it] img').waitFor();
 await filter('pattern');assert.deepEqual(await cards(),ids.filter(i=>D.bases[i].cat==='pattern'));await filter('use-tech');assert.deepEqual(await cards(),['set-grid']);await filter('use-tech');await filter('season');assert.deepEqual(await cards(),ids.filter(i=>D.bases[i].cat==='season'));await filter('trade');assert.equal((await cards()).length,6);await filter('all');
 for(const [word,found] of [['セイガイハ',['set-seigaiha']],['こるく',['set-cork']],['和柄',['set-seigaiha','set-asanoha']],['しょうがつ',['set-newyear']],['病院',['set-medical']]]){await tab.fill('#designPicker input[type=search]',word);assert.deepEqual(await cards(),found,word)}
 await tab.fill('#designPicker input[type=search]','看板');assert.deepEqual(await cards(),['set-board']);await tab.fill('#designPicker input[type=search]','ない言葉');assert.match(await tab.textContent('.design-cards'),/見つかりません/);await tab.fill('#designPicker input[type=search]','');
 // お気に入りは、このブラウザーに残る。
 // ☆は名前の行に出る。説明が2行になっても、見本の絵と説明に重ならない
 assert.deepEqual(await tab.evaluate(()=>[...document.querySelectorAll('.design-cell')].filter(c=>{const s=document.createRange();s.selectNodeContents(c.querySelector('.design-star'));const r=s.getBoundingClientRect(),y=r.top+r.height/2,n=c.querySelector('strong').getBoundingClientRect(),t=c.querySelector('small').getBoundingClientRect();return y<n.top||y>n.bottom||y>t.top}).map(c=>c.querySelector('[data-base]').dataset.base)),[]);
 await tab.click('[data-place=list] [data-star=set-sticky]');await filter('liked');assert.deepEqual(await cards(),['set-sticky']);await filter('all');
 // 選んでも、やめれば何も変わらない。
 await tab.click('[data-place=list] [data-base=set-board]');await tab.locator('.design-try h3',{hasText:'黒板'}).waitFor();assert.match(await tab.textContent('.design-notes'),/インク/);
 await tab.click('[data-choice=w-navy]');await tab.locator('.design-notes',{hasText:'黒板は、濃い'}).waitFor();await shot('picker-advice');
 await tab.keyboard.press('Escape');assert.deepEqual(await saved(),before);assert.equal(await tab.evaluate(()=>document.activeElement.id),'chooseDesign');
 await tab.reload();await tab.click('#chooseDesign');assert.equal(await tab.locator('[data-place=list] [data-star=set-sticky]').getAttribute('aria-pressed'),'true');
 // おすすめの色を押すと3色が入り、その後に1色だけ変えられる。土台を変えても、選んだ色は残る。
 await tab.click('[data-place=list] [data-base=set-grid]');await tab.click('[data-choice=d-navy]');assert.equal(await tab.inputValue('[data-choice=main]'),'#e0bd68');await tab.fill('[data-choice=accent]','#ff9900');
 await tab.click('[data-place=list] [data-base=set-pop]');assert.equal(await tab.inputValue('[data-choice=accent]'),'#ff9900');await tab.locator('.design-try h3',{hasText:'ポップ'}).waitFor();await tab.click('#applyDesign');
 let now=await saved();assert.equal(now.design.template,'set-pop');assert.deepEqual(colorsOf(now.design),['#12264a','#e0bd68','#ff9900']);assert.equal(await shown(tab),1);assert.equal(await tab.textContent('#designName'),'ポップ');
 // 1回で元に戻せる。
 await tab.click('#undo');now=await saved();assert.deepEqual(now.design,before.design);assert.equal(await shown(tab),0);await tab.click('#redo');assert.equal((await saved()).design.template,'set-pop');
 // 自分で決めた3色は、次に土台を変えても残る。設定の一覧からも選べる。
 await tab.click('#tabSettings');assert.equal(await tab.inputValue('#designTemplate'),'set-pop');await tab.click('#browseDesigns');await tab.click('[data-place=list] [data-base=set-geo]');assert.equal(await tab.inputValue('[data-choice=accent]'),'#ff9900');await tab.click('#applyDesign');
 await tab.selectOption('#designTemplate','set-mini');now=await saved();assert.deepEqual([now.design.template,...colorsOf(now.design)],['set-mini','#12264a','#e0bd68','#ff9900']);
 await tab.selectOption('#designTemplate','business');assert.equal(await shown(tab),0);
}
async function scope({tab,load,saved,notice,openPage,pdf,shot}){
 await tab.setViewportSize({width:1440,height:900});const d=sample('a4',{theme:{headingStyle:'band',pageNumber:'footerRight'}});delete d.pages[3].tone;d.pages[3].background='#ffffff';await load(d);
 const choose=async(id,page,keep)=>{await tab.click('#chooseDesign');await tab.click(`[data-place=list] [data-base=${id}]`);if(page!==undefined)await tab.click(`[data-choice=scope${!page}]`);if(keep)await tab.locator('.design-choices input[type=checkbox]').check();await tab.click('#applyDesign')};
 await openPage(2);await choose('set-board',true);let now=await saved();
 assert.equal(now.design.template,'business');assert.equal(now.pages[1].ownDesign.template,'set-board');assert.equal(now.design.theme.headingStyle,'band');assert.equal(now.pages[1].ownDesign.theme.headingStyle,null);assert.equal(await shown(tab),1);
 assert.match(await tab.textContent('#ownDesign'),/デザイン/);await openPage(3);assert.equal(await shown(tab),0);
 await openPage(2);await tab.click('#followDesign');assert.equal(await shown(tab),0);assert.ok(!(await saved()).pages[1].ownDesign);
 // 全ページ。背景を個別に決めたページと、固定したページは変わらず、選ぶ画面で知らせる。
 await openPage(3);await tab.click('#lock');await openPage(1);await tab.click('#chooseDesign');await tab.locator('.design-notes',{hasText:'4ページ目は、背景を個別に'}).waitFor();assert.match(await tab.textContent('.design-notes'),/3ページ目は固定/);assert.match(await tab.textContent('.design-choices'),/見出しの飾り/);await tab.keyboard.press('Escape');
 await choose('set-biz',false,true);now=await saved();assert.deepEqual([now.design.template,now.design.theme.headingStyle,now.design.theme.pageNumber],['set-biz','band','footerRight']);
 const grounds=[];for(let i=1;i<=5;i++){await openPage(i);grounds.push(await shown(tab))}assert.deepEqual(grounds,[1,1,0,0,1]);
 // 再読込、複製、PDFでも同じ。
 await tab.reload();await openPage(2);assert.equal(await shown(tab),1);await tab.click('#dupPage');assert.equal(await shown(tab),1);const out=await pdf('scope.pdf');assert.equal(out.pages,6);assert.equal(await shown(tab,'#printer'),4);
}
// 低い画面でも、どちらの指示の欄も、切れずに全部が見えて押せる。
async function window_({tab,load,saved,shot}){
 const d=sample('a4-wide',{template:'set-geo'});d.pages[1].slideType='compare.table';d.pages[1].asks={layout:{text:'短く'},design:{text:'青系に'}};d.pages[1].ownDesign={theme:{mainColor:'#1d4ed8'}};d.pages[1].blocks.push({type:'text',note:true,x:400,y:60,w:300,h:60,text:'ここを目立たせる',font:20,color:'#7a1733',fill:'transparent'});
 await load(d);await tab.locator('#outline li').nth(1).locator('button').first().click();
 const cut=()=>tab.evaluate(()=>{const steps=document.querySelector('.steps').getBoundingClientRect();return [...document.querySelectorAll('.steps :is(button,textarea,input,select)')].filter(e=>e.checkVisibility()).flatMap(e=>{const r=e.getBoundingClientRect();return r.top<steps.top-1||r.bottom>steps.bottom+1||r.right>steps.right+1||!e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))?[e.id||e.textContent]:[]})});
 const box=id=>tab.locator('#'+id).isVisible();
 // 切り替えのボタンと3色の名前は、右端に余りを残して1行に収まる。
 const tight=()=>tab.evaluate(()=>{const right=document.querySelector('.steps').getBoundingClientRect().right;return [...document.querySelectorAll('#askTabs button, #threeColors label')].filter(e=>e.checkVisibility()).flatMap(e=>{const r=document.createRange();r.selectNodeContents(e.firstChild);return r.getClientRects().length!==1||e.scrollWidth>e.clientWidth+1||e.getBoundingClientRect().right>right-8?[e.textContent]:[]})});
 for(const [width,height] of [[1000,700],[820,700],[1101,700],[1280,700],[1280,800],[1440,800]]){
  await tab.setViewportSize({width,height});const at=`${width}x${height}`;
  await tab.click('#seeLayout');assert.deepEqual([await box('askLayout'),await box('askDesign')],[true,false]);assert.deepEqual(await cut(),[],at+' 配置');await shot(`window-${at}-layout`);
  await tab.click('#seeDesign');assert.deepEqual([await box('askLayout'),await box('askDesign')],[false,true]);assert.deepEqual(await cut(),[],at+' デザイン');assert.deepEqual(await tight(),[],at);await shot(`window-${at}-design`);
  assert.equal(await tab.locator('#askTabs .has-words:visible').count(),2);
  // 選ぶ画面も、はみ出さない。
  await tab.click('#chooseDesign');await tab.locator('.design-try img').nth(2).waitFor();assert.deepEqual(await tab.evaluate(()=>['#designPicker','.design-body','.design-filters','.design-cards','.design-scroll'].filter(s=>{const e=document.querySelector(s);return e.scrollWidth>e.clientWidth+1})),[],at);await tab.locator('#applyDesign').click({trial:true});await shot(`picker-${at}`);await tab.keyboard.press('Escape');
 }
 // 高い画面では、2つの欄を並べる。
 await tab.setViewportSize({width:1440,height:900});assert.deepEqual([await box('askTabs'),await box('askLayout'),await box('askDesign')],[false,true,true]);
}
// 印刷用の紙面で、文字のある所の実際の画素と、文字の色を比べる。文字の枠の中で、いちばん読みにくい点を見る。
async function contrast(tab){
 const spots=await tab.evaluate(()=>{
  const out=[];for(const e of document.querySelectorAll('#printer .paper :not(svg *)')){
   const text=[...e.childNodes].filter(n=>n.nodeType===3&&n.data.trim());if(!text.length)continue;const color=getComputedStyle(e).color;
   for(const n of text){const r=document.createRange();r.selectNodeContents(n);for(const q of r.getClientRects())if(q.width>2)out.push({x:q.x+scrollX,y:q.y+scrollY+q.height*.18,w:q.width,h:q.height*.64,color,text:n.data.slice(0,12)})}
  }
  const s=document.createElement('style');s.id='hide-text';s.textContent='#printer .paper *{color:transparent!important}#printer .paper svg text{fill:transparent!important}';document.head.append(s);return out;
 });
 const image=(await tab.screenshot({fullPage:true})).toString('base64');
 const bad=await tab.evaluate(async([image,spots])=>{
  const img=new Image();img.src='data:image/png;base64,'+image;await img.decode();const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(img,0,0);
  const lum=(r,g,b)=>[r,g,b].map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);document.querySelector('#hide-text').remove();
  return spots.map(s=>{const a=lum(...s.color.match(/[\d.]+/g).map(Number)),{data}=g.getImageData(Math.round(s.x),Math.round(s.y),Math.max(1,Math.floor(s.w)),Math.max(1,Math.floor(s.h)));let least=99;
   for(let i=0;i<data.length;i+=4){const b=lum(data[i],data[i+1],data[i+2]);least=Math.min(least,(Math.max(a,b)+.05)/(Math.min(a,b)+.05))}return {...s,least}});
 },[image,spots]);
 return bad;
}
// part は、土台を分けて走らせる番号（4つに分ける）。
const looks=(size,part)=>async({tab,load,pdf,temp})=>{
 const [W,H]=sample.sizes[size],theme={pageNumber:'footerRight',docTitle:'footerLeft',companyText:'架空サービス株式会社',company:'headerRight'};let count=0;
 await tab.evaluate(()=>{window.print=()=>{}});
 for(const [n,id] of ids.entries()){
  if(n%4!==part)continue;
  // おすすめの3組を、土台ごとに順に試す。もう1組は、明るさが反対の色。合わないと知らせる組でも、文字は読める。
  const first=D.recommended[D.bases[id].colors[(n+Object.keys(sample.sizes).indexOf(size))%3]],other=D.recommended[first.tone==='dark'?['w-red','t-sky','t-lemon'][n%3]:['d-navy','d-wine','d-neon'][n%3]];
  for(const c of [first,other]){await load(sample(size,{template:id,font:D.bases[id].font,theme:{...theme,bgColor:c.base,mainColor:c.main,accentColor:c.accent}}));
  assert.doesNotMatch(await tab.textContent('#notice'),/重なって|収まらない/,id);const name=`${size}-${id}${c===first?'':'-other'}`;
  await tab.click('#print');await tab.emulateMedia({media:'print'});await tab.setViewportSize({width:W,height:H});
  const seen=await contrast(tab);count+=seen.length;assert.deepEqual(seen.filter(s=>s.least<4.45).map(s=>[id,c.id,s.text,s.least.toFixed(2)]),[]);
  // 紙面からはみ出すものはなく、文字は飾りと重ならない。
  assert.deepEqual(await tab.evaluate(()=>[...document.querySelectorAll('#printer .paper')].flatMap((p,i)=>{const q=p.getBoundingClientRect();return [...p.querySelectorAll('.block,.frame-item')].filter(e=>{const r=e.getBoundingClientRect();return r.right>q.right+1||r.bottom>q.bottom+1||r.left<q.left-1||r.top<q.top-1}).map(()=>i+1)})),[],id);
  if(process.env.SHOTS)for(const i of [0,1])await tab.locator('#printer .paper').nth(i).screenshot({path:path.join(process.env.SHOTS,`${name}-${i+1}.png`)});
  await tab.emulateMedia({media:null});await tab.setViewportSize({width:1440,height:1000});if(c!==first)continue;
  // PDFの文字は選べて、ページ数が同じ。
  if(n%5===0){const out=await pdf(`${size}-${id}.pdf`);assert.equal(out.pages,5);assert.ok(out.text.includes('待ち時間は半分になりました')&&out.text.includes('2,350'));if(process.env.SHOTS)await fs.copyFile(path.join(temp,`${size}-${id}.pdf`),path.join(process.env.SHOTS,`${size}-${id}.pdf`))}
  }
 }
 assert.ok(count>600,String(count));
};
const pptx=part=>async t=>{
 const {tab,load,notice}=t,theme={pageNumber:'footerRight',docTitle:'footerLeft'};
 for(const [n,id] of ids.entries()){
  if(n%4!==part)continue;const size=Object.keys(sample.sizes)[n%3];await load(sample(size,{template:id,font:D.bases[id].font,theme}));const file=await save(t,'design-'+id),told=await tab.textContent('#notice'),r=await check(tab,file.data,5),papers=await printed(tab);
  r.slides.forEach((s,i)=>sameText(s,papers[i],`${id} ${i+1}ページ`));
  // 文字、カード、表、グラフは、編集できる形のまま。
  assert.equal(r.slides[1].charts.length,1);assert.equal(r.slides[2].tables.length,1);assert.equal(r.slides[1].kinds.pic,0);
  // 背景の絵は、スライドではなく、その後ろのレイアウトに入る。同じ絵は分け合う。
  const layouts=r.raw.filter(([x])=>/slideLayout\d+\.xml$/.test(x)),uses=r.raw.filter(([x])=>/slides\/_rels\/slide\d\.xml\.rels$/.test(x)).map(([,x])=>x.match(/slideLayout(\d+)/)[1]),drawn=await tab.evaluate(()=>[...document.querySelectorAll('#printer .ground')].map(g=>g.children.length));
  assert.deepEqual(uses.map(u=>u!=='1'),drawn.map(k=>k>0),id);assert.ok(layouts.length<=6);for(const [x,body] of layouts)if(!x.endsWith('slideLayout1.xml')){assert.ok(body.includes(`デザイン ${D.bases[id].label}`));assert.ok(body.includes('<a:custGeom>')||body.includes('prstGeom'))}
  const slides=r.raw.filter(([x])=>/slides\/slide\d\.xml$/.test(x)).map(([,x])=>x);assert.ok(slides.every(x=>!x.includes('name="背景"')));
  // 背景の絵に画像は使わない。
  assert.ok(!r.raw.some(([x,body])=>/slideLayouts\//.test(x)&&/<p:pic>|blipFill/.test(body)),id);
  if(id==='set-grad')assert.ok(slides.every(x=>x.includes('<a:lin ang="2700000"')));else assert.ok(slides.every(x=>!x.includes('<p:bg><p:bgPr><a:gradFill')));
  if(!['set-split'].includes(id)&&D.bases[id].heading!=='none')assert.ok(slides[1].includes('見出しの飾り'),id);if(!D.bases[id].frame.match(/plain|line|slash|dash|bar/))assert.deepEqual(r.slides[1].fields,['2']);
  if(drawn.some(k=>k>0))assert.match(told,/開き直すと/);
 }
 if(part)return;
 // 以前のデザインでは、レイアウトは1つのまま。
 await load(sample('wide'));const plain=await save(t,'plain'),r=await check(tab,plain.data,5);assert.equal(r.raw.filter(([x])=>/slideLayout\d+\.xml$/.test(x)).length,1);assert.doesNotMatch(await tab.textContent('#notice'),/開き直すと/);
}
async function ai({tab,load,saved,notice,idle,wish,openPage}){
 const call=args=>`黒板ふうに [[set_design ${JSON.stringify(args)}]]`;
 await load(sample('a4',{theme:{headingStyle:'band'}}));await openPage(2);
 // このページだけの指示では、資料全体を変えられない。
 await wish(call({target:'document',design:'set-board'}),false);await tab.click('#generateDesign');await idle();assert.match(await tab.textContent('#notice'),/ページ目だけ|変えられる設定がありません/);assert.equal((await saved()).design.template,'business');
 await wish(call({target:'p2',design:'set-board'}),false);await tab.click('#generateDesign');await notice('デザインの変更案ができました');await idle();
 assert.match(await tab.textContent('#plan'),/土台・黒板/);assert.equal(await tab.locator('#panes .ground').count(),1);await tab.click('#adopt');let now=await saved();assert.equal(now.pages[1].ownDesign.template,'set-board');assert.equal(now.design.template,'business');
 // 全ページ。元に戻すと、1回で戻る。
 await wish(call({target:'document',design:'set-sticky',colors:'t-mist'}),true);await tab.click('#generateDesign');await notice('デザインの変更案ができました');await idle();await tab.click('#adopt');now=await saved();
 assert.equal(now.design.template,'set-sticky');assert.deepEqual(colorsOf(now.design),Object.values({a:D.recommended['t-mist'].base,b:D.recommended['t-mist'].main,c:D.recommended['t-mist'].accent}));assert.ok(!now.pages[1].ownDesign);assert.ok(!now.design.theme.headingStyle);await tab.click('#undo');assert.equal((await saved()).design.template,'business');await tab.click('#redo');
 // ブロック配置の欄からは、変えられない。
 await tab.fill('#askLayout',call({target:'document',design:'set-pop'}));await tab.press('#askLayout','Tab');await tab.click('#generateLayout');await idle();assert.equal((await saved()).design.template,'set-sticky');
 if(await tab.locator('#adopt').isVisible()){await tab.click('#adopt');assert.equal((await saved()).design.template,'set-sticky');assert.equal(await shown(tab),1)}
}
// PDFの重さと、縮小図の速さ。土台のない資料と比べる。
const weight=part=>async({tab,load,pdf})=>{
 const many=design=>{const d=sample('a4-wide',design);d.pages=Array.from({length:30},(_,i)=>JSON.parse(JSON.stringify(d.pages[i%5])));return d},rows=[];
 for(const [n,id] of ['business',...ids].entries()){
  if(n%6!==part)continue;
  const d=many({template:id,font:'gothic'}),ready=()=>tab.waitForFunction(()=>{const box=document.querySelector('#outline').getBoundingClientRect(),seen=[...document.querySelectorAll('#outline canvas.thumb')].filter(e=>{const r=e.getBoundingClientRect();return r.bottom>box.top&&r.top<box.bottom});return seen.length>3&&seen.every(e=>e.getContext('2d').getImageData(56,30,1,1).data[3]>0)},null,{polling:20});
  // 読み込み直して、見えている縮小図が全部そろうまで。描き始める前の待ち（0.25秒）を含む。
  await load(d);await tab.reload();const from=Date.now();await ready();const opened=Date.now()-from;
  const draw=await tab.evaluate(async()=>{const p=document.querySelector('#stage'),from=performance.now();for(let i=0;i<10;i++)document.querySelectorAll('#outline li')[i].querySelector('button').click();return Math.round((performance.now()-from)/10)});
  const out=await pdf(id+'.pdf');rows.push([id,Math.round(out.raw.length/1024)+'KB',opened+'ms',draw+'ms']);assert.equal(out.pages,30);assert.ok(out.raw.length<1_000_000,`${id} ${out.raw.length}`);
 }
 console.log(rows.map(r=>r.join('  ')).join('\n'));
}
run.scenes('designs',{picker,scope,window:window_,ai,...Object.fromEntries([0,1,2,3].flatMap(k=>[...Object.keys(sample.sizes).map(s=>[`${s}-${k+1}`,looks(s,k)]),[`pptx-${k+1}`,pptx(k)]])),...Object.fromEntries([0,1,2,3,4,5].map(k=>[`weight-${k+1}`,weight(k)]))});
