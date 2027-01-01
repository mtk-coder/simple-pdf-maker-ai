// 範囲指定のAI修正、前後比較、ページ固定を、実際の画面で確かめる。
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const run=require('./browser-helper.cjs');

const text=(y,value,extra={})=>({type:'text',x:64,y,w:500,h:44,text:value,font:20,color:'#1b2634',level:'h3',colorTone:'text',...extra});
const page=n=>({title:`章${n}`,background:'#ffffff',tone:'bg',blocks:[text(80,`見出し${n}`,{level:'h1',h:70}),text(300,`本文${n}の一つ目`),text(500,`本文${n}の二つ目`)]});
const doc=count=>({version:1,title:'架空の資料',width:794,height:1123,design:{template:'business',font:'gothic',line:'normal',sizes:{h1:38,h2:27,h3:20,h4:16,h5:13}},pages:Array.from({length:count},(_,i)=>page(i+1))});
const plain=v=>JSON.parse(JSON.stringify(v,(k,x)=>k==='id'?undefined:x));
const finished=p=>p.blocks.filter(b=>!b.note);

run('range edit keeps everything else; compare, adopt, redo, discard; 12-page revision; page lock',async({tab,temp,requests,saved,notice,note,openPage,pen,load,pdf,setSize,raw,put})=>{
 const looks=()=>tab.evaluate(()=>{
  const el=[...document.querySelectorAll('#stage .textbody')][0],s=getComputedStyle(el);
  return [s.fontFamily,s.fontSize,s.lineHeight,s.color,getComputedStyle(document.querySelector('#stage')).backgroundColor];
 });
 // 範囲指定: 囲みがない、囲みの中に何もないときはAIを呼ばない。
 await load(doc(2));
 await note('短くして');await tab.click('#generateRange');await notice('囲んでください');
 await pen([[100,800],[300,800],[300,900],[100,900],[100,800]]);
 await tab.click('#generateRange');await notice('直せる要素がありません');assert.equal(requests.length,0);
 await tab.click('#undo');
 // 端が少しかかるだけの要素も対象になり、画面で示す。
 await pen([[300,520],[520,520],[520,620],[300,620],[300,522]]);
 assert.equal(await tab.locator('#stage .in-range').count(),1);
 const before=await saved();
 await tab.click('#generateRange');await notice('修正案ができました');
 assert.deepEqual(requests[0].blocks.map(b=>b.target),[false,false,true]);
 let now=await saved();
 const {candidate,...rest}=now.pages[0];
 assert.deepEqual(rest,before.pages[0],'採用するまで元の内容は変わらない');
 assert.deepEqual(plain(candidate.blocks.slice(0,2)),plain(finished(before.pages[0]).slice(0,2)),'範囲外は完全に同じ');
 const [shape,edited]=candidate.blocks.slice(2);
 assert.match(edited.text,/直した文章/);assert.ok(shape.type==='shape'&&shape.y>=500&&shape.w<794,'範囲外へ広げた面は範囲に収まる');
 assert.equal(candidate.blocks.length,4);

 // 前後比較: 両方が見え、PDFと保存するJSONは元のまま。再読込しても残る。
 const panes=()=>tab.locator('#panes figure').allInnerTexts();
 assert.match((await panes())[0],/修正前[\s\S]*本文1の二つ目/);assert.match((await panes())[1],/修正後[\s\S]*直した文章/);
 const draft=await pdf('draft.pdf');
 assert.match(draft.text,/本文1の二つ目/);assert.doesNotMatch(draft.text,/直した文章|短くして/);await notice('採用していない修正案');
 const download=tab.waitForEvent('download');await tab.click('#save');const file=path.join(temp,'s.json');await (await download).saveAs(file);
 assert.ok(!('candidate' in JSON.parse(await fs.readFile(file,'utf8')).pages[0]));
 await tab.reload();assert.equal((await panes()).length,2);
 assert.ok(await tab.locator('#addText').isDisabled()&&await tab.locator('#generate').isDisabled()&&await tab.locator('#lock').isDisabled());

 // やり直しは元の内容から作り直す。元のままにすると修正案だけが消える。
 await tab.click('#redoAi');await notice('修正案ができました');
 assert.deepEqual(requests[1].blocks,requests[0].blocks);assert.equal(requests[1].mode,'range');
 await tab.click('#discard');await notice('元のままにしました');
 assert.deepEqual(plain((await saved()).pages[0]),plain(before.pages[0]));
 await tab.click('#undo');await tab.click('#adopt');await notice('採用しました');
 now=await saved();
 assert.deepEqual(plain(finished(now.pages[0])),plain(candidate.blocks));assert.ok(now.pages[0].blocks.filter(b=>b.note).every(b=>b.done));
 assert.deepEqual(plain(now.pages[1]),plain(before.pages[1]));
 assert.match((await pdf('adopted.pdf')).text,/直した文章/);
 await tab.click('#revert');assert.deepEqual(plain((await saved()).pages[0]),plain(before.pages[0]));

 // 12ページの全ページ修正: 固定したページは送らず、ページごとの採用とすべて採用ができる。
 await load(doc(12));requests.length=0;
 await openPage(5);await tab.click('#lock');await notice('固定しました');
 const source=await saved(),look=await looks();
 assert.ok(await tab.locator('#generate').isDisabled()&&await tab.locator('#generateRange').isDisabled());
 assert.ok(await tab.locator('#outline li').nth(4).locator('.page-ai').isDisabled());
 await tab.click('#generateAll');await notice('11ページの修正案ができました');
 assert.deepEqual(requests.map(r=>r.page).sort((a,b)=>a-b),[1,2,3,4,6,7,8,9,10,11,12]);
 now=await saved();
 assert.deepEqual(now.pages.map(({candidate,...p})=>p),source.pages);
 await openPage(3);await tab.click('#adopt');await notice('3ページ目の修正案を採用しました');
 now=await saved();
 assert.deepEqual(now.pages.map((p,i)=>p.candidate||i===4?null:i+1).filter(Boolean),[3]);
 assert.match(JSON.stringify(now.pages[2].blocks),/生成した表題3/);assert.deepEqual(finished(now.pages[3]),finished(source.pages[3]));
 await openPage(7);await tab.click('#discard');
 await openPage(1);await tab.click('#adoptAll');await notice('9ページの修正案を採用しました');
 now=await saved();
 assert.ok(now.pages.every(p=>!p.candidate));
 assert.deepEqual(now.pages[4],source.pages[4]);assert.deepEqual(finished(now.pages[6]),finished(source.pages[6]));
 const out=await pdf('all.pdf');assert.equal(out.pages,12);
 for(const n of [1,2,3,4,6,8,9,10,11,12])assert.ok(out.text.includes(`生成した表題${n}`));
 assert.ok(out.text.includes('見出し5')&&out.text.includes('見出し7'));
 // 生成した全ページで、内容の左右の端が共通の余白にそろう。
 const edges=now.pages.filter((_,i)=>![4,6].includes(i)).map(p=>{
  const body=finished(p).filter(b=>b.type==='text');return [Math.min(...body.map(b=>b.x+5)),Math.max(...body.map(b=>b.x+b.w-5))].join();
 });
 assert.deepEqual([...new Set(edges)],['64,730']);

 // 固定: 共通デザインを変えても見た目とデータが変わらない。再読込・JSON読込後も残る。
 await tab.click('#tabSettings');await tab.selectOption('#designTemplate','pop');await tab.selectOption('#designFont','mincho');await tab.selectOption('#designLine','xwide');await setSize('h1',53);await tab.click('#tabPage');
 await openPage(5);assert.deepEqual(await looks(),look);
 assert.deepEqual((await saved()).pages[4],source.pages[4]);
 await tab.click('#print');
 const fonts=await tab.evaluate(()=>[...document.querySelectorAll('#printer .paper')].map(p=>p.style.fontFamily.includes('Mincho')));
 assert.deepEqual(fonts.map((f,i)=>f?null:i+1).filter(Boolean),[5]);
 const again=tab.waitForEvent('download');await tab.click('#save');await (await again).saveAs(file);
 await load(JSON.parse(await fs.readFile(file,'utf8')));await tab.reload();
 await openPage(5);assert.deepEqual(await looks(),look);
 assert.match(await tab.locator('#outline li').nth(4).innerText(),/固定/);
 await tab.click('#lock');await notice('固定を外しました');assert.notDeepEqual(await looks(),look);
 assert.ok(await tab.locator('#generate').isEnabled());

 // 全ページを固定しているときは、AIを呼ばずに知らせる。
 await load(doc(1));requests.length=0;await tab.click('#lock');await tab.click('#generateAll');await notice('固定されています');assert.equal(requests.length,0);

 // やり直しの失敗や中止では、前の修正案も元の内容も残る。
 await load(doc(1));await tab.click('#generate');await notice('修正案ができました');
 const kept=await saved();await tab.route('**/api/ai/page',r=>r.fulfill({status:502,contentType:'application/json',body:'{"error":"通信に失敗しました。","code":"failed"}'}));
 await tab.click('#redoAi');await notice('通信に失敗しました');assert.deepEqual(await saved(),kept);
});
