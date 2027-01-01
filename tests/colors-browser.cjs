// 右パネルの「色」。選ぶ、戻す、透明、読みにくいときの知らせ、テーマの変更、保存、複製、比較、生成、固定、PDF。Codexは模擬する。
// 環境変数 SHOTS にフォルダーを指定すると、画像とPDFを残す。
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const zlib=require('node:zlib');
const run=require('./browser-helper.cjs');

const shots=process.env.SHOTS,png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAYAAAB/qH1jAAAAEklEQVR42mNk+M9QzwAFjDAGABXmAf/oSYG9AAAAAElFTkSuQmCC';
const rgb=h=>`rgb(${[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)).join(', ')})`;
const chart=(series)=>({kind:'bar',direction:'vertical',title:'月別',categories:['4月','5月'],series});
const at=(y,h,more)=>({x:64,y,w:666,h,...more});
const deck={version:1,title:'架空の資料',design:{template:'business',font:'gothic',line:'normal'},pages:[{title:'一',tone:'bg',method:'tools',blocks:[
 at(40,90,{type:'shape',shape:'round',fillTone:'surface'}),at(60,40,{type:'text',text:'架空の見出し',level:'h2',colorTone:'text',bold:true}),
 at(150,120,{type:'part',part:'table',data:{columns:[{label:'項目'},{label:'費用',total:true}],rows:[['内装','1,200']]}}),
 at(290,200,{type:'part',part:'chart',data:chart([{name:'売上',values:[3,5]}])}),at(500,200,{type:'part',part:'chart',data:chart([{name:'甲',values:[3,5]},{name:'乙',values:[2,4]}])}),
 at(710,120,{type:'part',part:'cards',data:{cards:[{head:'一つ目',body:'説明'},{head:'二つ目',body:'説明'}]}}),at(840,110,{type:'part',part:'flow',data:{form:'boxes',steps:[{head:'準備'},{head:'実行'}]}}),
 at(960,60,{type:'image',src:png,w:120}),at(1030,40,{type:'text',text:'取り込んだ文字',font:18,color:'#333333'}),
]},{title:'二',tone:'bg',method:'tools',blocks:[]}]};

run('block colors: fields, theme, reset, transparent, warning, save, duplicate, generation, compare, lock and PDF',async({tab,temp,saved,notice,note,openPage,load,pdf})=>{
 const color=key=>tab.locator(`#inspector [data-color=${key}]`),clear=key=>tab.locator(`#inspector [data-clear=${key}]`),back=tab.locator('#themeColors');
 const blocks=async(n=1)=>(await saved()).pages[n-1].blocks,pickAt=async i=>tab.locator('#layers').selectOption((await blocks())[i].id);
 const fields=()=>tab.locator('#inspector [data-color]').evaluateAll(a=>a.map(e=>e.dataset.color));
 const css=(i,sel,prop,root='#stage')=>tab.evaluate(([i,sel,prop,root])=>{const el=document.querySelectorAll(root+' .block')[i];return getComputedStyle(sel?el.querySelector(sel):el)[prop]},[i,sel,prop,root]);
 const shot=async name=>{if(shots)await tab.screenshot({path:path.join(shots,name+'.png')})};
 await tab.setViewportSize({width:1280,height:900});await load(deck);

 // 意味のある項目だけを出す。系列ごとに色が決まるグラフに「主な色」は出ず、画像には色の欄がない。指示の欄は今までどおり。
 const expected=[['fill'],['color','fill'],['text','fill','surface','accent'],['text','fill','accent'],['text','fill'],['text','fill','surface','accent'],['text','fill','surface','accent'],[],['color','fill']];
 for(const [i,list] of expected.entries()){await pickAt(i);assert.deepEqual(await fields(),list,`ブロック${i}`);assert.ok(await tab.locator('#inspector').evaluate(e=>e.scrollWidth<=e.clientWidth+1),`ブロック${i}の幅`)}
 await pickAt(1);assert.ok(await back.isDisabled());assert.match(await tab.textContent('.colors'),/テーマの色に合わせています/);assert.equal(await tab.locator('#inspector label',{hasText:/^文字色/}).count(),1);await shot('colors-before');

 // 文字と図形。1回で戻せ、テーマを変えても保つ。
 await color('color').fill('#aa0000');assert.equal(await css(1,'.textbody','color'),rgb('#aa0000'));await tab.click('#undo');assert.ok(!('own' in (await blocks())[1]));await tab.click('#redo');
 await pickAt(0);await color('fill').fill('#fff0c0');await pickAt(2);await color('accent').fill('#aa0000');await color('surface').fill('#ffe0e0');await color('fill').fill('#fffaf0');
 assert.equal(await css(2,'th','backgroundColor'),rgb('#ffe0e0'));assert.equal(await css(2,'.total td','borderTopColor'),rgb('#aa0000'));assert.equal(await css(2,null,'backgroundColor'),rgb('#fffaf0'));
 await pickAt(3);await color('accent').fill('#006644');assert.equal(await tab.locator('#stage .block').nth(3).locator('.bar').first().getAttribute('fill'),'#006644');
 const plain=await css(5,'.card','backgroundColor');await tab.click('#tabSettings');await tab.selectOption('#designTemplate','natural');
 assert.notEqual(await css(5,'.card','backgroundColor'),plain,'選んでいないブロックはテーマと一緒に変わる');
 const held=async(root='#stage')=>{assert.equal(await css(0,null,'backgroundColor',root),rgb('#fff0c0'));assert.equal(await css(1,'.textbody','color',root),rgb('#aa0000'));assert.equal(await css(2,'th','backgroundColor',root),rgb('#ffe0e0'));assert.equal(await css(2,null,'backgroundColor',root),rgb('#fffaf0'))};
 await held();await shot('colors-after');

 // 透明と、読みにくいときの知らせ。止めはしない。
 await pickAt(5);await clear('surface').check();assert.equal(await css(5,'.card','backgroundColor'),'rgba(0, 0, 0, 0)');await clear('surface').uncheck();assert.notEqual(await css(5,'.card','backgroundColor'),'rgba(0, 0, 0, 0)');await back.click();assert.ok(!('colors' in (await blocks())[5]));
 await pickAt(1);await color('color').fill('#fff8e0');await notice('読みにくくなっています');assert.equal(await tab.locator('.color-trouble').count(),1);assert.equal((await blocks())[1].color,'#fff8e0');await shot('colors-warning');
 await pickAt(0);assert.match(await tab.textContent('.color-trouble'),/上に載っている文字/);await clear('fill').check();assert.equal((await blocks())[0].fill,'transparent');assert.equal(await css(0,null,'backgroundColor'),'rgba(0, 0, 0, 0)');await tab.click('#undo');
 await pickAt(1);await color('color').fill('#aa0000');assert.equal(await tab.locator('.color-trouble').count(),0);assert.equal(await tab.textContent('#notice'),'');

 // テーマの色に戻す。取り込んだ文字は元の色に戻り、テーマに合わせることもできる。
 await back.click();assert.equal(await css(1,'.textbody','color'),rgb('#2f2c26'));assert.ok(await back.isDisabled());await tab.click('#undo');await held();
 await pickAt(8);assert.match(await tab.textContent('.colors'),/元の資料の色のまま/);await color('color').fill('#004488');assert.equal(await back.textContent(),'元の色に戻す');await back.click();assert.equal((await blocks())[8].color,'#333333');
 await back.click();assert.equal((await blocks())[8].colorTone,'text');await tab.click('#undo');

 // 再読込、複製、JSONの保存と読込、PDF。
 const look=b=>({...b,id:''}),was=(await blocks()).map(look);await tab.reload();await held();assert.deepEqual((await blocks()).map(look),was);
 await tab.click('#tabPage');await tab.click('#dupPage');assert.deepEqual((await blocks(2)).map(look),was);await held();await tab.click('#undo');
 const [file]=await Promise.all([tab.waitForEvent('download'),tab.click('#save')]),json=path.join(temp,'colors.json');await file.saveAs(json);
 await load({version:1,pages:[{title:'別',blocks:[]}]});await load(JSON.parse(await fs.readFile(json,'utf8')));assert.deepEqual((await blocks()).map(look),was);await held();
 const out=await pdf('colors.pdf');await held('#printer');
 // PDFの中の塗りの指定に、選んだ色がある。
 const inks=[...out.raw.matchAll(/stream\r?\n([\s\S]*?)endstream/g)].flatMap(m=>{try{return [...zlib.inflateSync(Buffer.from(m[1],'latin1')).toString('latin1').matchAll(/([\d.]+) ([\d.]+) ([\d.]+) rg/g)]}catch{return []}}).map(m=>m.slice(1).map(v=>Math.round(v*255)));
 for(const c of ['#fff0c0','#aa0000','#ffe0e0','#fffaf0','#006644'])assert.ok(inks.some(k=>`rgb(${k.join(', ')})`===rgb(c)),c);
 if(shots)await fs.copyFile(path.join(temp,'colors.pdf'),path.join(shots,'colors.pdf'));

 // 生成。残した部品は色を保ち、作り直した文字と図形はテーマの色になって、その名前が比較画面に出る。採用しても同じ。
 await note('短くして');await tab.click('#generate');await notice('1ページ目の修正案ができました');const made=(await saved()).pages[0].candidate;
 const table=made.blocks.find(b=>b.part==='table');assert.deepEqual(table.colors,{accent:'#aa0000',surface:'#ffe0e0',fill:'#fffaf0'});assert.match(await tab.textContent('#findings'),/テーマの色に戻ったブロック.*図形、文字「架空の見出し」/s);
 const pane=n=>tab.locator('#panes .paper').nth(n).locator('th').first().evaluate(e=>getComputedStyle(e).backgroundColor);assert.deepEqual([await pane(0),await pane(1)],[rgb('#ffe0e0'),rgb('#ffe0e0')]);await shot('colors-compare');
 await tab.reload();assert.match(await tab.textContent('#findings'),/テーマの色に戻ったブロック/);await tab.click('#adopt');assert.deepEqual((await blocks()).find(b=>b.part==='table').colors,table.colors);await tab.click('#revert');await held();
 // 固定したページは、テーマを変えても、選んだ色も残りの色も変わらない。
 await tab.click('#lock');const fixed=await blocks();await tab.click('#tabSettings');await tab.selectOption('#designTemplate','pop');assert.deepEqual(await blocks(),fixed);await held();
});
