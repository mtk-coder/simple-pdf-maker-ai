// 画面の配置。全部の部品に届くこと、画面の大きさごとの重なりとはみ出し、キーボードだけで最後まで通せることを、実際の画面で確かめる。Codexは模擬する。
// 場面の名前（reach、keys、1000、1280、1440、1920）か「1/2」を引数に付けると、分けて走らせられる。環境変数 SHOTS にフォルダーを指定すると、画像を残す。
const assert=require('node:assert/strict');
const run=require('./browser-helper.cjs'),H=require('../public/theme.js');

const text=(y,value,extra={})=>({type:'text',x:64,y,w:600,h:60,text:value,font:20,color:'#1b2634',fill:'transparent',level:'h3',colorTone:'text',...extra});
const memo=(y,value)=>({type:'text',note:true,x:400,y,w:300,h:60,text:value,font:20,color:'#7a1733',fill:'transparent'});
const table={type:'part',part:'table',x:64,y:200,w:600,h:160,data:{title:'',columns:[{label:'月'},{label:'売上'}],rows:[['4月','1,200'],['5月','1,500']]}};
const page=(n,extra={})=>({title:n===2?'とても長い見出しのページでも、一覧からはみ出さないことを確かめる':`架空のページ${n}`,background:'#ffffff',tone:'bg',blocks:[text(64,'月別の売上',{level:'h1'}),table,text(420,'5月は連休があり、売上が多くなりました。'),{type:'shape',shape:'rect',x:64,y:600,w:200,h:90,fill:'#eaf1f8',fillTone:'surface'},memo(64,'5月を目立たせる'),memo(500,'短くする')],...extra});
const doc=(count=6,extra={})=>({version:1,title:'駅前店の改装のご提案（架空）',width:794,height:1123,design:{template:'business',font:'gothic',line:'normal',sizes:{h1:34,h2:24,h3:19,h4:16,h5:13}},pages:Array.from({length:count},(_,i)=>page(i+1,i?{}:{slideType:'compare.table'})),...extra});
// デザインの変更と、紙面の作り直しの両方を頼む資料。
const order='[[change_settings '+JSON.stringify({targets:['document'],changes:[['mainColor','#1d4ed8'],['accentColor','#b45309'],['pageNumber','footerRight'],['h1',36]].map(([key,value])=>({key,value}))})+']]';
const planned=(count,layout=true)=>{const d=doc(count);d.pages[0].asks={design:{text:'全体を青系に '+order,all:true}};if(!layout)for(const p of d.pages)p.blocks=p.blocks.filter(b=>!b.note);return d};
const choose=(tab,...at)=>tab.locator('#layers').selectOption(at.map(index=>({index})));

// 部品の対応表（docs/10-screen.md）。場面ごとに、どの部品が、何回押せば使えるか。
const always={docTitle:0,saveState:0,eraseSaved:1,new:1,open:1,save:1,pptx:1,savePptx:1,tabSettings:0,print:0,undo:0,redo:0,zoom:0,generateAll:0,allTrack:0};
const pages={addPage:0,pageUp:0,pageDown:0,dupPage:0,delPage:0,pageTitle:1,background:1,size:1};
const PLACES={
 '何も選んでいないとき':{...always,...pages,lock:0,move:0,draw:0,drawHand:0,drawShape:0,image:0,revert:0,chooseType:0,fillType:0,showNotes:0,noteLayers:0,addText:0,addShape:0,generate:0,generateRange:0,layers:0,askLayout:0,chooseLayout:0,generateLayout:0,askDesign:0,designAll:0,chooseDesign:0,generateDesign:0,'look-bgColor':0,'look-mainColor':0,'look-accentColor':0},
 '指示を使い終え、このページだけの色があるとき':{reuseLayout:0,reuseDesign:0,followDesign:0},
 'ブロックを1つ選んだとき':{duplicate:0,delete:0,back:0,front:0,copyStyle:0,pasteStyle:0,alignTo:1,'data-align=left':1,'data-align=center':1,'data-align=right':1,'data-align=top':1,'data-align=middle':1,'data-align=bottom':1,spaceX:1,spaceY:1,backward:1,forward:1,group:1,ungroup:1},
 'ブロックを2つ選んだとき':{duplicate:0,delete:0,alignTo:0,'data-align=left':0,spaceX:0,spaceY:0,backward:0,forward:0,group:0,ungroup:0,copyStyle:0,pasteStyle:0},
 '低い画面':{seeLayout:0,askLayout:0,chooseLayout:0,generateLayout:0,seeDesign:0},'低い画面のデザイン':{askDesign:0,chooseDesign:0,generateDesign:0},
 '指示ペン':{inkColor:0,inkStroke:0},'手描きペン':{handColor:0,handStroke:0},'図形ペン':{shapeColor:0,shapeStroke:0},
 '設定':{...always,tabPage:0,setLook:0,setText:0,setFrame:0,setAi:0,designTemplate:0,browseDesigns:0,designFont:0,designLine:0,resetSizes:0,'size-h1':0,'size-h2':0,'size-h3':0,'size-h4':0,'size-h5':0},
 '案が2ページ分あるとき':{...always,...pages,adopt:0,adoptAll:0,redoAi:0,discard:0},
 '設定と紙面の案があるとき':{docTitle:0,new:1,open:1,save:1,pptx:1,savePptx:1,tabSettings:0,print:0,undo:0,redo:0,zoom:0,adopt:0,adoptAll:0,redoAi:0,discard:0,dropPlan:0},
 '採用した後':{revert:0,revertAll:0},
 '生成中':{cancelAi:0},
};
const selector=id=>id.includes('=')?`[${id}]`:'#'+id;
// 見えるまで、閉じた入れ物を開く。開いた回数を返す。
async function steps(tab,id){
 const at=tab.locator(selector(id));assert.equal(await at.count(),1,id);let n=0;
 for(;n<3;n++){
  const closed=await at.evaluateHandle(el=>{let found=null;for(let e=el.parentElement;e;e=e.parentElement)if(e.tagName==='DETAILS'&&!e.open&&!(e.querySelector('summary').contains(el)))found=e;return found?.querySelector('summary')??null}),summary=closed.asElement();
  if(!summary)break;await summary.click();
 }
 await at.scrollIntoViewIfNeeded();
 // ほかの部品に隠れず、そこを押せば、その部品に当たる。
 const hit=await at.evaluate(el=>{const box=el.type==='file'?el.parentElement:el,r=box.getBoundingClientRect(),top=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return r.width>8&&r.height>8&&Boolean(top)&&(box.contains(top)||top.contains(box)&&top.tagName==='LABEL')});
 assert.ok(hit,`${id} に届かない`);
 const menu=tab.locator('details.menu[open] > summary');if(await menu.count())await menu.first().click();
 return n;
}
async function reach({tab,load,notice,shot}){
 const seen=new Set(),check=async name=>{for(const [id,n] of Object.entries(PLACES[name])){seen.add(id);const got=await steps(tab,id);assert.ok(got<=n,`${name}: ${id} は${n}回で届くはずが、${got}回`)}};
 await tab.setViewportSize({width:1440,height:900});await load(doc(3));
 await check('何も選んでいないとき');
 await tab.setViewportSize({width:1000,height:700});await check('低い画面');await tab.click('#seeDesign');await check('低い画面のデザイン');await tab.click('#seeLayout');await tab.setViewportSize({width:1440,height:900});
 // ページごとの「AI生成」は、どのページにもある。
 assert.equal(await tab.locator('#outline .page-ai:visible').count(),3);
 await choose(tab,0);await check('ブロックを1つ選んだとき');await tab.locator('#arrangeMore summary').click();
 await choose(tab,0,1);await check('ブロックを2つ選んだとき');
 await tab.click('#draw');await check('指示ペン');await tab.click('#drawHand');await check('手描きペン');await tab.click('#drawShape');await check('図形ペン');await tab.click('#move');
 // 設定。テーマの項目は、定義にあるものが全部、分類のタブと「詳しい設定」だけで開く。
 await tab.click('#tabSettings');await check('設定');const shown=new Set();
 for(const id of ['setLook','setText','setFrame']){
  await tab.click('#'+id);for(const more of await tab.locator('#panelSettings details:visible summary').all())await more.click();
  for(const f of H.fields)if(await tab.locator('#theme-'+f.key).isVisible())shown.add(f.key);
 }
 assert.deepEqual(H.fields.map(f=>f.key).filter(k=>!shown.has(k)),[]);
 await tab.click('#setAi');await tab.locator('#panelAi [data-action=status]:visible').first().waitFor();assert.equal(await tab.locator('#panelAi input[type=radio]:visible').count(),2);await tab.click('#tabPage');
 // 2ページ分の案、採用した後、生成中。
 await tab.click('#generateAll');await notice('3ページの修正案ができました');await check('案が2ページ分あるとき');
 // 使えない編集のボタンは並べない。「採用」は、いちばん目立つただ1つのボタン。
 for(const id of ['move','draw','drawShape','image','generate','generateRange','chooseType','fillType','addText','layers','lock'])assert.ok(await tab.locator('#'+id).isHidden(),id);
 assert.deepEqual(await tab.locator('main button.primary:visible').evaluateAll(a=>a.map(b=>b.id)),['adopt']);assert.deepEqual(await tab.locator('#review button:visible:disabled').count(),0);
 assert.deepEqual(await tab.locator('#asked li').allTextContents(),['5月を目立たせる','短くする']);
 await tab.click('#adoptAll');await notice('採用しました');await check('採用した後');
 const used=doc(1);used.pages[0].asks={layout:{text:'短くする',done:true},design:{text:'青系に',done:true}};used.pages[0].ownDesign={theme:{mainColor:'#1d4ed8'}};await load(used);await check('指示を使い終え、このページだけの色があるとき');
 // 設定の変更案。変える設定、影響するページ、見本の切り替えが「案の確認」に並び、使えないページの操作は出ない。
 await load(planned(3));await tab.click('#generateAll');await notice('デザインの変更案ができました');await check('設定と紙面の案があるとき');
 assert.equal(await tab.locator('#review #plan .plan-pages button:visible').count(),3);assert.deepEqual(await tab.locator('#review button:visible:disabled').count(),0);
 for(const id of ['pageTools','allTools','editTools','ask'])assert.ok(await tab.locator('#'+id).isHidden(),id);assert.equal(await tab.locator('#outline .page-ai:visible').count(),0);
 await tab.locator('#plan .plan-pages button').nth(2).click();assert.equal(await tab.evaluate(()=>document.activeElement.textContent),'3');assert.match(await tab.textContent('#compareTitle'),/3ページ目/);
 const slow=doc(1);slow.pages[0].blocks.at(-1).text='遅い処理';await load(slow);await tab.click('#generate');await tab.locator('#busy').waitFor();await check('生成中');await tab.click('#cancelAi');await notice('中止しました');
 // 番号（id）のある部品は、全部が対応表にある。部品を足したら、置き場所もここに書く。
 const all=await tab.evaluate(()=>[...document.querySelectorAll('header,main,#busy')].flatMap(r=>[...r.querySelectorAll('button[id],input[id],select[id],textarea[id],summary[id]')]).map(e=>e.id).filter(id=>!/^(theme-|themeColors$)/.test(id)));
 assert.deepEqual(all.filter(id=>!seen.has(id)),[]);
}

// 画面の中で測る。問題のある所を文字で返す。
const measure=()=>{
 const bad=[],R=e=>e.getBoundingClientRect(),name=e=>(e.id||e.getAttribute('aria-label')||e.textContent.trim()||e.type||e.tagName).slice(0,24);
 const style=e=>getComputedStyle(e),paper=e=>e.closest('#stage,#panes .frame,#printer,canvas');
 const controls=[...document.querySelectorAll('button,select,textarea,input:not([type=file]),summary,a[href]:not(.skip),.btn')].filter(e=>e.checkVisibility()&&!paper(e));
 // 動かして見る入れ物で切り取られた、実際に見える範囲。
 const view=e=>{let {left,top,right,bottom}=R(e);for(let p=e.parentElement;p;p=p.parentElement){if(style(p).overflowY==='visible')continue;const q=R(p);left=Math.max(left,q.left);top=Math.max(top,q.top);right=Math.min(right,q.right);bottom=Math.min(bottom,q.bottom)}return {left,top,right,bottom}};
 for(const e of controls){
  const r=R(e);
  for(let p=e.parentElement;p&&p!==document.documentElement;p=p.parentElement){const s=style(p),q=R(p);
   if(s.overflowX!=='visible'&&(r.left<q.left-1||r.right>q.right+1)){bad.push(`横にはみ出す: ${name(e)}`);break}
   if(s.overflowY==='hidden'&&(r.top<q.top-1||r.bottom>q.bottom+1)&&![...document.querySelectorAll('#outline,#blockBox,.steps,#panelSettings')].some(b=>b.contains(e))){bad.push(`縦にはみ出す: ${name(e)}`);break}
  }
  if(['BUTTON','SUMMARY'].includes(e.tagName)||e.classList.contains('btn')){if(e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+2)bad.push(`文字がはみ出す: ${name(e)}`)}
 }
 const seen=controls.map(e=>[e,view(e)]).filter(([,v])=>v.right-v.left>1&&v.bottom-v.top>1);
 seen.forEach(([a,r],i)=>{for(const [b,q] of seen.slice(i+1))if(!a.contains(b)&&!b.contains(a)&&Math.min(r.right,q.right)-Math.max(r.left,q.left)>1&&Math.min(r.bottom,q.bottom)-Math.max(r.top,q.top)>1)bad.push(`重なる: ${name(a)} と ${name(b)}`)});
 for(const s of ['html','body','main','.left','.right','#outline','#panelSettings','.steps','#blockBox','header','#toolbar'])for(const e of document.querySelectorAll(s))if(e.checkVisibility()&&e.scrollWidth>e.clientWidth+1)bad.push(`横に動く: ${s}`);
 if(document.documentElement.scrollHeight>innerHeight+1)bad.push('画面ごと縦に動く');
 // 文字と地の明るさの比。使えないボタンは除く。
 const lum=c=>{const [r,g,b]=c.match(/[\d.]+/g).map(Number).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4});return .2126*r+.7152*g+.0722*b};
 const back=e=>{for(;e;e=e.parentElement){const c=style(e).backgroundColor;if(!/, 0\)$|transparent/.test(c))return c}return 'rgb(255,255,255)'};
 for(const e of document.querySelectorAll('header *,main *,.notice,.notice *')){
  if(!e.checkVisibility()||paper(e)||e.closest(':disabled,option')||![...e.childNodes].some(n=>n.nodeType===3&&n.data.trim()))continue;
  const a=lum(style(e).color),b=lum(back(e)),k=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);if(k<4.5)bad.push(`読みにくい ${k.toFixed(2)}: ${name(e)}`);
 }
 // 「全体」では、紙面がすべて見える。見比べでは、2枚とも見える。
 const work=R(document.querySelector('#work')),sheets=[...document.querySelectorAll('#panes .frame')].filter(e=>e.checkVisibility());if(!sheets.length)sheets.push(document.querySelector('#stage'));
 for(const e of sheets){const r=R(e);if(r.left<work.left-1||r.right>work.right+1||r.top<work.top-1||r.bottom>work.bottom+1)bad.push('紙面の全体が見えない');if(r.width<120)bad.push('紙面が小さすぎる')}
 const whole=id=>{const e=document.querySelector(id);if(!e.checkVisibility())return true;const r=R(e),v=view(e);return v.bottom-v.top>=r.height-1&&v.bottom<=innerHeight+1&&e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};
 for(const id of ['#generate','#adopt'])if(!whole(id))bad.push(`${id} が見えない`);
 return {bad:[...new Set(bad)],bar:R(document.querySelector('#toolbar')).height,sheets:sheets.map(e=>Math.round(R(e).width)),
  // 選んだものの設定のうち、そのまま見えている欄の数。
  ready:[...document.querySelectorAll('#inspector :is(input,select,textarea,button)')].filter(e=>e.checkVisibility()&&view(e).bottom-view(e).top>=R(e).height-1).length};
};
const sizes=width=>async({tab,load,notice,shot,openPage})=>{
 const problems=[],heights=[700,800,900,1080];let wide=[];
 const look=async(scene,{fields=0}={})=>{for(const height of heights){
  await tab.setViewportSize({width,height});await tab.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const m=await tab.evaluate(measure);problems.push(...m.bad.map(t=>`${width}x${height} ${scene} ${t}`));
  if(width>=1440&&m.bar>50)problems.push(`${width}x${height} ${scene} 道具の列が2段になる`);
  if(m.ready<fields)problems.push(`${width}x${height} ${scene} 設定が見えない（${m.ready}）`);
  if(height===900)wide.push([scene,...m.sheets]);await shot(`${scene}-${width}x${height}`);
 }};
 await tab.setViewportSize({width,height:900});await load(doc());
 await look('何も選ばない');
 const click=async(x,y,shift)=>{const r=await tab.locator('#stage').boundingBox(),k=r.width/794;if(shift)await tab.keyboard.down('Shift');await tab.mouse.click(r.x+x*k,r.y+y*k);if(shift)await tab.keyboard.up('Shift')};
 await click(100,450);await look('ブロックを選択',{fields:1});await click(100,90,true);await look('複数選択',{fields:0});
 await tab.locator('#noteLayers').selectOption({index:0});await look('指示を選択',{fields:1});
 await tab.click('#draw');await look('指示ペン');await tab.click('#drawHand');await look('手描きペン');await tab.click('#drawShape');await look('図形ペン');await tab.click('#move');
 await tab.click('#lock');await look('固定');await tab.click('#lock');
 await tab.click('#tabSettings');for(const id of ['setLook','setText','setFrame','setAi']){await tab.click('#'+id);if(id==='setAi')await tab.locator('#panelAi [data-action=status]:visible').first().waitFor();await look('設定-'+id)}await tab.click('#tabPage');
 await tab.click('#generateAll');await notice('6ページの修正案ができました');await look('見比べ');
 // 見比べの間は、左の一覧を細くして、2枚の紙面に場所を回す。
 const left=await tab.evaluate(()=>document.querySelector('.left').getBoundingClientRect().width);await tab.click('#discard');await openPage(1);assert.ok(left<115,String(left));
 // 設定の変更案。一覧が長くても、紙面の大きさは、ふつうの見比べと同じ。
 const plain=problems.length?0:wide.find(w=>w[0]==='見比べ')[1];
 await load(planned(6,false));await tab.click('#generate');await notice('デザインの変更案ができました');await look('設定の変更案');
 await load(planned(6));await tab.click('#generateAll');await notice('デザインの変更案ができました');await look('設定と紙面の案');
 if(plain)for(const [scene,...sheets] of wide.filter(w=>w[0].startsWith('設定の変更案')||w[0]==='設定と紙面の案'))assert.ok(sheets.every(w=>w>=plain),`${scene}: ${sheets} は ${plain} より小さい`);
 await tab.click('#discard');await tab.click('#discard');
 // 横長の資料でも、全体が見える。
 const flat=doc(2,{width:1123,height:794});await load(flat);await look('横長');await tab.click('#generate');await notice('修正案ができました');await look('横長の見比べ');
 assert.deepEqual([problems.length,problems.slice(0,15)],[0,[]]);
};

// キーボードだけで、種類、内容、指示、生成、採用、PDFまで進む。マウスは使わない。
async function keys({tab,load,saved,notice,requests}){
 await tab.setViewportSize({width:1440,height:900});await load(doc(1,{pages:[{title:'一',background:'#ffffff',tone:'bg',method:'tools',blocks:[]}]}));
 await tab.reload();await tab.evaluate(()=>{window.print=()=>{window.printed=true}});
 const now=()=>tab.evaluate(()=>{const e=document.activeElement;return e.id||e.getAttribute('href')||e.type||e.tagName});
 // 移った先には、いつも焦点の枠が出る。
 const ringed=()=>tab.evaluate(()=>{const e=document.activeElement,on=(x,p)=>{const s=getComputedStyle(x,p);return s.outlineStyle!=='none'&&parseFloat(s.outlineWidth)>=2};return on(e)||on(e,'::after')||Boolean(e.closest('.btn')&&on(e.closest('.btn')))});
 const go=async(key,done,what,limit=40)=>{for(let i=0;i<limit;i++){await tab.keyboard.press(key);assert.ok(await ringed(),`焦点の枠がない: ${await now()}`);if(await tab.evaluate(done))return i+1}assert.fail(what+'に届かない')};
 // 最初のTabで、左側を飛ばして「AIに頼む」へ移れる。
 await tab.keyboard.press('Tab');assert.equal(await now(),'#askHead');await tab.keyboard.press('Enter');assert.equal(await now(),'askHead');
 // 種類。
 await tab.keyboard.press('Tab');assert.equal(await now(),'chooseType');await tab.keyboard.press('Enter');await tab.keyboard.type('ぼう');await tab.keyboard.press('ArrowDown');await tab.keyboard.press('Enter');
 await tab.locator('#typeName',{hasText:'グラフ / 棒'}).waitFor();assert.equal(await now(),'chooseType');
 // 内容。
 await tab.keyboard.press('Tab');assert.equal(await now(),'fillType');await tab.keyboard.press('Enter');
 await go('Tab',()=>Boolean(document.activeElement.closest('[data-field="content.data"] tbody')),'表の欄');
 for(const v of ['4月','1200']){await tab.keyboard.type(v);await tab.keyboard.press('Tab')}await tab.keyboard.press('Tab');for(const v of ['5月','1500']){await tab.keyboard.type(v);await tab.keyboard.press('Tab')}
 await go('Shift+Tab',()=>document.activeElement.type==='submit','入力を保存');await tab.keyboard.press('Enter');await notice('入力を保存しました');assert.equal(await now(),'fillType');
 assert.deepEqual((await saved()).pages[0].input.content['chart.bar'].data.rows.slice(0,2),[['4月','1200'],['5月','1500']]);assert.match(await tab.textContent('#fillState'),/入力済み/);
 // 指示。足すと、そのまま言葉を書ける。
 await go('Tab',()=>document.activeElement.id==='addText','テキストの指示',5);await tab.keyboard.press('Enter');await tab.keyboard.type('5月を目立たせる');
 await go('Shift+Tab',()=>document.activeElement.id==='generate','AIによる生成');assert.equal((await saved()).pages[0].blocks[0].text,'5月を目立たせる');
 // 生成すると、案の確認へ移り、次のTabで「採用」に届く。
 await tab.keyboard.press('Enter');await notice('1ページ目の修正案ができました');assert.equal(requests.length,1);assert.equal(requests[0].notes[0].text,'5月を目立たせる');assert.equal(await now(),'reviewHead');
 await tab.keyboard.press('Tab');assert.equal(await now(),'adopt');await tab.keyboard.press('Enter');await notice('採用しました');assert.ok((await saved()).pages[0].blocks.some(b=>b.type==='part'));
 // PDF。
 assert.equal(await now(),'askHead');await go('Shift+Tab',()=>document.activeElement.id==='print','プレビュー / PDF');await tab.keyboard.press('Enter');
 assert.equal(await tab.evaluate(()=>window.printed),true);assert.match(await tab.locator('#printer').textContent(),/4月.*5月/s);
 // メニューも、開く、選ぶ、閉じるがキーボードでできる。ファイルを選ぶ欄にも移れる。
 await go('Shift+Tab',()=>document.activeElement.matches('#fileMenu summary'),'ファイル',4);await tab.keyboard.press('Enter');const order=[];for(let i=0;i<4;i++){await tab.keyboard.press('Tab');assert.ok(await ringed());order.push(await now())}
 assert.deepEqual(order,['new','open','save','pptx']);await tab.keyboard.press('Escape');assert.equal(await tab.locator('#fileMenu').evaluate(e=>e.open),false);assert.ok(await tab.evaluate(()=>document.activeElement.matches('#fileMenu summary')));
 // ページの一覧も、選んだ後に同じ場所に残る。
 await go('Tab',()=>Boolean(document.activeElement.closest('#outline')),'ページの一覧',8);await tab.keyboard.press('Enter');assert.ok(await tab.evaluate(()=>Boolean(document.activeElement.closest('#outline'))));
}
const scenes={reach,keys,...Object.fromEntries([1000,1280,1440,1920].map(w=>[String(w),sizes(w)]))};
run.scenes('screen',scenes);
