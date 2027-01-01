// 設定の開け閉めと分類、h1〜h5 の大きさの設定を、実際の画面で確かめる。Codexだけを模擬する。
const assert=require('node:assert/strict');
const run=require('./browser-helper.cjs');
const D=require('../public/design.js');

const plain=v=>JSON.parse(JSON.stringify(v,(k,x)=>k==='id'?undefined:x));
const text=(y,level,extra={})=>({type:'text',x:64,y,w:600,h:60,text:`${level??'元'}の文字`,font:33,colorTone:'text',...(level?{level}:{}),...extra});
const sizes={h1:40,h2:30,h3:22,h4:18,h5:14};
const page=(n,extra={})=>({title:`章${n}`,background:'#ffffff',tone:'bg',blocks:[...Object.keys(sizes).map((k,i)=>text(60+i*80,k)),text(700)],...extra});
const doc=(...pages)=>({version:1,title:'架空の資料',width:794,height:1123,design:{template:'business',font:'gothic',line:'normal',sizes},pages});

run('settings open, close and switch by keyboard; h1-h5 sizes apply everywhere, validate, reset, persist; generated pages and PDF use only five sizes; legacy and PPTX keep their look',async({tab,requests,saved,notice,note,openPage,load,pdf,setSize,raw,put})=>{
 const shown=root=>tab.evaluate(r=>[...new Set([...document.querySelectorAll(r+' .block:not(.note) > .textbody')].map(e=>parseFloat(getComputedStyle(e).fontSize)))].sort((a,b)=>b-a),root);
 const fonts=p=>p.blocks.filter(b=>b.type==='text'&&!b.note).map(b=>b.font);

 // 「設定」は、ページの一覧と入れ替わって開く。キーボードで開き、分類を切り替え、Escキーか「設定を閉じる」で戻る。
 const state=async()=>[await tab.getAttribute('#tabSettings','aria-expanded'),await tab.locator('#panelPage').isVisible(),await tab.locator('#panelSettings').isVisible()],at=()=>tab.evaluate(()=>document.activeElement.id);
 assert.deepEqual(await state(),['false',true,false]);
 for(const close of [()=>tab.keyboard.press('Escape'),()=>tab.keyboard.press('Enter')]){
  await tab.focus('#tabSettings');await tab.keyboard.press('Enter');assert.deepEqual(await state(),['true',false,true]);assert.equal(await at(),'tabPage');
  await close();assert.deepEqual(await state(),['false',true,false]);assert.equal(await at(),'tabSettings');
 }
 await tab.keyboard.press('Enter');await tab.keyboard.press('Tab');assert.equal(await at(),'setLook');
 for(const [key,id,panel] of [['ArrowRight','setText','panelText'],['End','setAi','panelAi'],['ArrowRight','setLook','panelLook'],['ArrowLeft','setAi','panelAi'],['Home','setLook','panelLook']]){
  await tab.keyboard.press(key);assert.equal(await at(),id);assert.equal(await tab.getAttribute('#'+id,'aria-selected'),'true');
  assert.deepEqual(await tab.locator('#panelSettings > [role=tabpanel]').evaluateAll(a=>a.filter(e=>!e.hidden).map(e=>e.id)),[panel]);
 }
 await tab.keyboard.press('Tab');assert.equal(await at(),'designTemplate');
 assert.ok(await tab.locator('#resetSizes').isDisabled());
 for(const [k,n] of Object.entries(D.defaultSizes()))assert.equal(await tab.inputValue('#size-'+k),String(n));

 // 大きさの変更は全ページと未採用の修正案に効き、固定したページと段階のない文字には効かない。
 await load(doc(page(1),page(2,{candidate:{...page(2),mode:'page'}}),page(3,{locked:true})));
 const before=await saved();
 await setSize('h1',48);await setSize('h5',12);
 let now=await saved();
 for(const p of [now.pages[0],now.pages[1],now.pages[1].candidate])assert.deepEqual(fonts(p),[48,30,22,18,12,33]);
 assert.deepEqual(now.pages[2],before.pages[2]);
 assert.deepEqual(await shown('#stage'),[48,33,30,22,18,12]);

 // 空、範囲外、小数、逆転は受け付けず、元の値に戻す。履歴も増やさない。
 const kept=await saved();
 for(const [level,value,message] of [['h3','','整数'],['h3',7,'整数'],['h1',181,'整数'],['h3','20.5','整数'],['h3',31,'h2（30）より大きくできません'],['h3',17,'h4（18）より小さくできません']]){
  await setSize(level,value);await notice(message);assert.deepEqual(await saved(),kept);
  assert.equal(await tab.inputValue('#size-'+level),String(kept.design.sizes[level]));
 }
 await tab.click('#undo');assert.equal((await saved()).design.sizes.h5,14);await tab.click('#redo');
 await tab.reload();assert.deepEqual((await saved()).design.sizes,now.design.sizes);await tab.click('#tabSettings');assert.equal(await tab.inputValue('#size-h1'),'48');
 // 枠からはみ出す文字は知らせ、枠は動かさない。
 await setSize('h1',150);await notice('枠に収まらない文字があります');assert.equal((await saved()).pages[0].blocks[0].h,60);
 await tab.click('#resetSizes');assert.deepEqual((await saved()).design.sizes,D.defaultSizes());
 assert.ok(await tab.locator('#resetSizes').isDisabled());

 // 手での編集は5段階から選ぶ。指示の文字だけは数値のまま。
 await tab.click('#tabPage');now=await saved();
 await tab.locator('#layers').selectOption(now.pages[0].blocks[5].id);
 const field=tab.locator('#inspector label',{hasText:/^文字サイズ/}).locator('select');
 assert.deepEqual(await field.locator('option').evaluateAll(o=>o.map(x=>x.value)),['','h1','h2','h3','h4','h5']);
 assert.equal(await tab.locator('#inspector label',{hasText:/^文字サイズ/}).locator('input').count(),0,'大きさを数値では変えられない');
 await field.selectOption('h4');now=await saved();
 assert.deepEqual([now.pages[0].blocks[5].level,now.pages[0].blocks[5].font],['h4',D.defaultSizes().h4]);
 assert.equal(await field.locator('option').count(),5);

 // 以前のLL〜SSの自動保存は見た目を保ち、大きさを変えても動かない。修正を採用すると5種類にそろい、戻すと元の大きさになる。
 const legacy={version:1,title:'旧',width:794,height:1123,design:{template:'business',font:'gothic',line:'normal',size:'M'},pages:[1,2].map(n=>({title:`旧${n}`,background:'#ffffff',tone:'bg',
  blocks:['title','heading','body','caption'].map((role,i)=>({type:'text',x:64,y:60+i*90,w:600,h:70,text:`${role}${n}`,role,colorTone:'text',font:[38,27,20,16][i]}))}))};
 const restart=async value=>{await put(JSON.stringify(value));await tab.reload()};
 await restart(legacy);assert.deepEqual(await shown('#stage'),[38,27,20,16]);
 await setSize('h1',60);assert.deepEqual((await saved()).pages.map(fonts),[[38,27,20,16],[38,27,20,16]]);
 await tab.reload();assert.deepEqual(await shown('#stage'),[38,27,20,16]);
 const old=await saved();
 const five=async()=>{
  const d=await saved(),allowed=Object.values(d.design.sizes);
  for(const p of d.pages)for(const b of p.blocks)if(b.type==='text'&&!b.note)assert.ok(d.design.sizes[b.level]===b.font);
  await pdf('five.pdf');const printed=await shown('#printer');assert.ok(printed.length&&printed.every(n=>allowed.includes(n)),String(printed));
 };
 await tab.click('#generateAll');await notice('2ページの修正案ができました');
 assert.ok(requests.at(-1).blocks.every(b=>b.fontSize&&!b.level));assert.equal(requests.at(-1).design.levels.h1.size,60);
 assert.deepEqual(plain((await saved()).pages.map(({candidate,...p})=>p)),plain(old.pages));
 await tab.click('#adoptAll');await five();
 await tab.click('#revertAll');assert.deepEqual(plain((await saved()).pages),plain(old.pages));

 // 取り込んだPPTXは元の大きさのまま。全ページ修正で5種類にそろい、生成前に戻すと元に戻る。
 await tab.setInputFiles('#pptx','examples/editable-deck.pptx');await notice('PPTXを読み込みました');
 const deck=await saved();await setSize('h1',70);
 assert.deepEqual((await saved()).pages,deck.pages);assert.ok(deck.pages.every(p=>p.blocks.every(b=>!b.level)));
 await tab.selectOption('#designTemplate','simple');
 await tab.click('#generateAll');await notice('2ページの修正案ができました');await tab.click('#adoptAll');await five();
 await tab.click('#revertAll');assert.deepEqual(plain((await saved()).pages),plain(deck.pages));
});
