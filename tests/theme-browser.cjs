// テーマ設定の3つの分類、すぐに反映する項目、固定、重なりの知らせ、AIへの受け渡し、PDFを実際の画面で確かめる。Codexだけを模擬する。
// 環境変数 SHOTS にフォルダーを指定すると、画面の画像とPDFを残す。
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const run=require('./browser-helper.cjs');
const D=require('../public/design.js');

const shots=process.env.SHOTS;
const png='iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAYAAAB/qH1jAAAAEklEQVR42mNk+M9QzwAFjDAGABXmAf/oSYG9AAAAAElFTkSuQmCC';
const text=(t,y,extra={})=>({type:'text',x:59,y,w:676,h:60,text:t,level:'h3',colorTone:'text',...extra});
const page=(title,extra={})=>({title,tone:'bg',background:'#ffffff',blocks:[{type:'shape',x:0,y:0,w:794,h:130,fillTone:'accent'},text(title,140,{level:'h1',colorTone:'accent'}),text('架空の本文です。',240)],...extra});
const doc={version:1,title:'架空の報告',width:794,height:1123,design:{template:'business',font:'gothic',line:'normal',sizes:D.defaultSizes()},pages:[page('表紙',{slideType:'structure.cover'}),page('二章'),page('三章')]};

run('theme settings: three groups, colours, logo, header and footer, locked pages, clash notice, writing settings for typed and untyped pages, undo, reload and PDF',async({tab,temp,requests,saved,notice,note,openPage,load,pdf})=>{
 const shot=async name=>{if(shots)await tab.screenshot({path:path.join(shots,name+'.png')})};
 const theme=async()=>(await saved()).design.theme,items=()=>tab.locator('#stage .frame-item').allTextContents();
 const fill=async(key,value)=>{await tab.fill('#theme-'+key,value);await tab.press('#theme-'+key,'Tab')},pick=(key,value)=>tab.selectOption('#theme-'+key,value);
 const color=(key,value)=>tab.locator('#theme-'+key).evaluate((e,v)=>{e.value=v;e.dispatchEvent(new Event('change'))},value);
 await load(doc);await openPage(2);const first=await saved();assert.ok(!('theme' in first.design));assert.equal((await items()).length,0);

 // 分類はマウスとキーボードで切り替わる。初期値はデザインの色と「AIに任せる」。
 await tab.click('#tabSettings');assert.equal(await tab.inputValue('#theme-mainColor'),'#17456e');
 await tab.focus('#setLook');await tab.keyboard.press('ArrowRight');assert.ok(await tab.isVisible('#theme-audience'));assert.ok(!await tab.isVisible('#designTemplate'));
 assert.equal(await tab.locator('#theme-tone option:checked').textContent(),'AIに任せる');assert.ok(!await tab.isVisible('#theme-formality'));
 assert.match(await tab.locator('#panelText .when').first().textContent(),/次のAI生成/);await tab.click('#setLook');

 // 色: すぐに全ページへ反映し、読みにくい色は知らせて直す。
 await color('mainColor','#ffe600');await notice('メインの色は、背景の上では文字が読みにくい');
 let d=await saved();assert.equal(d.pages[0].blocks[0].fill,'#ffe600');assert.notEqual(d.pages[2].blocks[1].color,'#ffe600');
 await tab.click('#undo');assert.deepEqual(await saved(),first);await color('mainColor','#0b6b5d');await color('accentColor','#d9480f');await color('bgColor','#fffdf7');
 await tab.reload();assert.ok(await tab.locator('#panelSettings').isVisible());await tab.click('#tabPage');await openPage(2);await tab.click('#tabSettings');assert.equal(await tab.inputValue('#theme-accentColor'),'#d9480f');assert.equal((await saved()).pages[1].background,'#fffdf7');await shot('settings-look');
 await tab.click('[aria-label="ベースをデザインの色に戻す"]');assert.ok(!('bgColor' in await theme()));await color('bgColor','#fffdf7');

 // ロゴ、ヘッダー、フッター。表紙には出さず、選べば出る。
 await tab.click('#setFrame');await tab.setInputFiles('#theme-logo',{name:'a.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
 await tab.locator('#stage .frame-item img').waitFor();d=await saved();assert.equal(d.design.theme.logo.ratio,2);assert.match(d.assets[d.design.theme.logo.id],/^data:image\/png/);
 await fill('companyText','架空商店');await fill('dateText','2027/4/1');await fill('labelText','社外秘');await pick('pageNumber','footerRight');await pick('docTitle','footerCenter');
 assert.deepEqual(await items(),['','社外秘','2027年4月1日','架空商店','架空の報告','2']);
 const inked=await tab.locator('#stage .frame-item',{hasText:'社外秘'}).evaluate(e=>getComputedStyle(e).color);assert.equal(inked,'rgb(255, 255, 255)','濃い帯の上では白い文字');
 await shot('settings-frame');
 await fill('dateText','来月');await notice('日付は');assert.equal(await tab.inputValue('#theme-dateText'),'2027年4月1日');
 await openPageFrom(1);assert.deepEqual(await items(),['']);await tab.click('#tabSettings');await tab.check('#theme-frameOnCover');assert.equal((await items()).length,6);await tab.uncheck('#theme-frameOnCover');await pick('logoPages','cover');
 await openPageFrom(2);assert.equal((await items()).length,5);
 async function openPageFrom(n){await tab.click('#tabPage');await openPage(n)}

 // 固定したページは見た目を保ち、ページの増減で番号だけが変わる。
 await tab.click('#lock');const before=await tab.locator('#stage').innerHTML();await tab.click('#tabSettings');await fill('companyText','別の会社');await tab.click('#setLook');await color('mainColor','#7a1f5c');
 assert.equal(await tab.locator('#stage').innerHTML(),before);
 await openPageFrom(1);await tab.click('#addPage');await tab.click('.picker-auto');await openPage(3);assert.deepEqual(await items(),['社外秘','2027年4月1日','架空商店','架空の報告','3']);
 await openPage(4);assert.ok((await items()).includes('別の会社'));

 // 本文と重なれば知らせる。
 await tab.locator('#layers').selectOption((await saved()).pages[3].blocks[2].id);await tab.locator('#place summary').click();await tab.locator('#inspector .geom input').nth(1).fill('20');await tab.press('#inspector .geom input >> nth=1','Tab');
 await tab.click('#tabSettings');await tab.click('#setFrame');await pick('date','headerCenter');await notice('4ページ目で、ロゴやヘッダー、フッターが本文と重なっています');await openPageFrom(4);await tab.click('#undo');await tab.click('#undo');

 // 文章の設定は、選んでいないページにも、種類を選んだページにも渡る。ページの設定があれば優先する。
 await tab.click('#tabSettings');await tab.click('#setText');const blocks=JSON.stringify((await saved()).pages);
 await fill('audience','初心者');await fill('purpose','説明');await pick('tone','polite');await pick('amount','less');await tab.locator('#panelText summary').click();await pick('formality','soft');
 assert.equal(JSON.stringify((await saved()).pages),blocks,'文章の設定では紙面を変えない');await shot('settings-text');
 await openPageFrom(4);await tab.click('#generate');await notice('4ページ目の修正案ができました');
 const sent=requests.at(-1).design;assert.deepEqual(sent.theme.writing,{audience:'初心者',purpose:'説明',tone:'です・ます',amount:'少なめ（発表用）',formality:'やわらかい'});assert.deepEqual(sent.theme.drawnByApp,['社外秘','2027年4月1日','別の会社','架空の報告','4']);assert.ok(sent.contentArea.top>0);
 assert.equal(await tab.locator('#panes .frame-item').count(),10);await tab.click('#adopt');
 await tab.click('#chooseType');await tab.fill('#typePicker input','箇条');await tab.keyboard.press('Enter');await tab.click('#fillType');
 assert.match(await tab.textContent('.theme-now'),/読み手: 初心者.*文体: です・ます/s);assert.equal(await tab.locator('[data-field="group.tone"] option:checked').textContent(),'テーマに合わせる（です・ます）');
 await shot('form-theme');await tab.selectOption('[data-field="group.tone"] select','plain');await tab.click('#typeForm button[type=submit]');
 await tab.click('#generate');await notice('4ページ目の修正案ができました');assert.equal(requests.at(-1).input.group.tone,'plain');await tab.click('#discard');

 const out=await pdf('theme.pdf');assert.equal(out.pages,4);for(const word of ['社外秘','2027年4月1日','架空商店','別の会社','架空の報告'])assert.ok(out.text.includes(word),word);
 if(shots)await fs.copyFile(path.join(temp,'theme.pdf'),path.join(shots,'theme.pdf'));
});
