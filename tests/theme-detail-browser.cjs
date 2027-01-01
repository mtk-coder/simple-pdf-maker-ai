// テーマ設定の余白、見出しの飾り、図形、表とグラフ、表記、言語を、実際の画面とPDFで確かめる。Codexだけを模擬する。
// 環境変数 SHOTS にフォルダーを指定すると、画面の画像とPDFを残す。
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const run=require('./browser-helper.cjs');
const D=require('../public/design.js');

const shots=process.env.SHOTS;
const text=(t,y,extra={})=>({type:'text',x:59,y,w:676,h:60,text:t,level:'h3',colorTone:'text',...extra});
const table={type:'part',part:'table',x:64,y:560,w:666,h:220,data:{title:'売上の表',columns:[{label:'月'},{label:'売上（円）',total:true}],rows:[['2027年4月','1200000'],['2027年5月','980000']]}};
const chart={type:'part',part:'chart',x:64,y:800,w:666,h:260,data:{kind:'bar',title:'店ごとの来客数',unit:'人',categories:['4月','5月'],series:[{name:'本店',values:[12000,15000]},{name:'支店',values:[8000,9500]},{name:'売店',values:[3000,4200]}]}};
const page=(title,extra={})=>({title,tone:'bg',background:'#ffffff',blocks:[text(title,70,{h:50,level:'h1',colorTone:'accent',bold:true}),text('見出しの文章',150,{h:44,level:'h2',bold:true}),
 {type:'shape',shape:'rect',x:64,y:230,w:320,h:140,fillTone:'surface'},{type:'shape',shape:'rect',x:0,y:400,w:794,h:60,fillTone:'accent'},table,chart],...extra});
const doc={version:1,title:'架空の報告',width:794,height:1123,design:{template:'business',font:'gothic',line:'normal',sizes:D.defaultSizes()},pages:[page('表紙',{slideType:'structure.cover'}),page('二章'),page('三章')]};

run('theme details: margins, heading decoration, shapes, tables and charts, notation, language, locked pages, saved values and PDF',async({tab,temp,requests,saved,notice,openPage,load,pdf})=>{
 const shot=async name=>{if(shots)await tab.screenshot({path:path.join(shots,name+'.png')})};
 const pick=(key,value)=>tab.selectOption('#theme-'+key,value),css=(selector,key)=>tab.locator('#stage '+selector).evaluate((e,k)=>getComputedStyle(e)[k],key);
 const go=async n=>{await tab.click('#tabPage');await openPage(n);await tab.click('#tabSettings')};
 const cells=()=>tab.locator('#stage td').allTextContents(),labels=()=>tab.locator('#stage .part svg text').allTextContents();
 const bars=()=>tab.locator('#stage .part svg rect').evaluateAll(all=>all.map(e=>e.getAttribute('fill')));
 await load(doc);await openPage(2);const first=await saved(),plain=await tab.locator('#stage').innerHTML();
 await openPage(3);await tab.click('#lock');const locked=await tab.locator('#stage').innerHTML();await go(2);

 // 見出しの飾り: 高さを変えずに描き、表紙には付けない。
 const tall=()=>tab.locator('#stage .textbody').first().evaluate(e=>e.offsetHeight),height=await tall();
 for(const style of ['underline','left','band']){await pick('headingStyle',style);assert.equal(await tab.locator('#stage .heading-'+style).count(),2);assert.equal(await tall(),height)}
 assert.equal(await css('.heading-band >> nth=0','backgroundColor'),'rgb(23, 69, 110)');assert.equal(await css('.heading-band >> nth=0','color'),'rgb(255, 255, 255)');
 await go(1);assert.equal(await tab.locator('#stage [class*=heading-]').count(),0);await go(2);await pick('headingStyle','left');

 // 図形: 面だけに効き、端まで伸ばした帯は変わらない。
 const more=tab.locator('#panelLook summary');assert.ok(!await tab.isVisible('#theme-corner'));await more.click();
 await pick('corner','round');await tab.check('#theme-shadow');assert.equal(await css('.rect >> nth=0','borderRadius'),'15px');assert.notEqual(await css('.rect >> nth=0','boxShadow'),'none');
 assert.deepEqual([await css('.rect >> nth=1','borderRadius'),await css('.rect >> nth=1','boxShadow')],['0px','none']);

 // 表とグラフ: 罫線、系列の色、桁区切り、年。元の値は変わらない。
 const lines=()=>tab.locator('#stage .part svg line').count(),grid=await lines();
 await pick('rules','less');assert.equal(await css('td >> nth=0','borderBottomWidth'),'0px');assert.equal(await lines(),1);await pick('rules','more');assert.equal(await css('td >> nth=0','borderLeftWidth'),'1px');assert.equal(await lines(),grid);
 assert.ok(await tab.locator('#stage table').evaluate(e=>e.offsetWidth<e.closest('.block').clientWidth),'右端の罫線が切れない');
 await pick('chartColors','cool');assert.deepEqual(await bars(),D.chartSets.cool.light.slice(0,3));await shot('settings-look-detail');
 await tab.click('#setText');await tab.locator('#panelText summary').click();assert.equal(await tab.locator('#theme-language option:checked').textContent(),'AIに任せる');
 await pick('digits','comma');assert.deepEqual(await cells(),['2027年4月','1,200,000','2027年5月','980,000','合計','2,180,000']);
 await pick('digits','none');await pick('era','japanese');assert.deepEqual(await cells(),['令和9年4月','1200000','令和9年5月','980000','合計','2180000']);assert.ok((await labels()).includes('12000')&&!(await labels()).some(t=>t.includes(',')));
 await pick('digits','comma');
 const now=await saved();assert.deepEqual(now.pages.map(p=>p.blocks),first.pages.map(p=>p.blocks),'元の値と配置は変わらない');
 await tab.fill('#theme-useWords','お客さま');await tab.press('#theme-useWords','Tab');await tab.fill('#theme-avoidWords','顧客、ユーザー');await tab.press('#theme-avoidWords','Tab');await pick('language','en');await shot('settings-text-detail');
 await tab.click('#setLook');const before=await tab.locator('#stage').innerHTML();await pick('margin','wide');assert.equal(await tab.locator('#stage').innerHTML(),before,'余白は、次の生成まで紙面を変えない');

 // 固定したページは、全部の設定を変えても同じ。
 await go(3);assert.equal(await tab.locator('#stage').innerHTML(),locked);
 // AIへは構造のまま渡る。フォームには今の値が出る。
 await go(2);await tab.click('#generate');await notice('2ページ目の修正案ができました');const sent=requests.at(-1).design;
 assert.deepEqual(sent.theme,{look:{margin:'広い',headingStyle:'左線',corner:'丸い',shadow:true,rules:'多め',chartColors:'寒色'},writing:{language:'英語'},notation:{era:'和暦',digits:'付ける（1,200）',useWords:'お客さま',avoidWords:'顧客、ユーザー'}});
 assert.deepEqual([sent.margin,sent.headingInset],[95,16]);await tab.click('#discard');
 await tab.click('#tabPage');await tab.click('#chooseType');await tab.fill('#typePicker input','箇条');await tab.keyboard.press('Enter');await tab.click('#fillType');
 assert.match(await tab.textContent('.theme-now'),/AIが書く言語: 英語.*避けたい言葉: 顧客、ユーザー/s);await tab.keyboard.press('Escape');

 const out=await pdf('detail.pdf');assert.equal(out.pages,3);assert.ok(out.text.includes('1,200,000')&&out.text.includes('1200000'),'固定したページは元の書き方のまま');
 if(shots)await fs.copyFile(path.join(temp,'detail.pdf'),path.join(shots,'detail.pdf'));
 // 設定を1つずつ空に戻すと、元の見た目に戻り、保存する内容からも消える。
 await tab.click('#tabSettings');for(const panel of ['#panelLook','#panelText'])await tab.evaluate(p=>{for(const d of document.querySelectorAll(p+' details'))d.open=true},panel);
 await tab.click('#setLook');for(const key of ['margin','headingStyle','corner','rules','chartColors'])await pick(key,'');await tab.uncheck('#theme-shadow');
 await tab.click('#setText');for(const key of ['language','era','digits'])await pick(key,'');for(const key of ['useWords','avoidWords']){await tab.fill('#theme-'+key,'');await tab.press('#theme-'+key,'Tab')}
 assert.equal(await tab.locator('#stage').innerHTML(),plain);assert.ok(!('theme' in (await saved()).design));
});
