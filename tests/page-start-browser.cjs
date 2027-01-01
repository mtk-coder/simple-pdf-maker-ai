// ページを作るときの種類の選択。初めて開いたとき、「＋ ページ」、「新規」、やめたとき、元に戻すとき、聞かない場面。Codexは模擬する。
// 環境変数 SHOTS にフォルダーを指定すると、画像を残す。
const assert=require('node:assert/strict');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const run=require('./browser-helper.cjs');

// 読み込み直すと、ブロックの番号だけが付け直される。
const same=(a,b)=>assert.deepEqual(...[a,b].map(d=>JSON.parse(JSON.stringify(d,(k,v)=>k==='id'?undefined:v))));

run('choosing a type when a page is made: add, new document, decline, undo, first visit, and the cases that do not ask',async({tab,temp,saved,notice,note,openPage,load,requests})=>{
 const shot=async(t,name)=>{if(process.env.SHOTS)await t.screenshot({path:path.join(process.env.SHOTS,name+'.png')})};
 const picker=tab.locator('#typePicker'),form=tab.locator('#typeForm'),open=l=>l.evaluate(e=>e.open),count=()=>tab.locator('#outline li').count(),kind=()=>tab.textContent('#typeName');
 await tab.setViewportSize({width:1280,height:900});
 // 使ったことのあるブラウザーでは、開いても聞かない。種類は、右側のいちばん上に出る。
 assert.equal(await open(picker),false);assert.equal(await kind(),'AIに任せる');
 // 右側の「AIに頼む」のいちばん上で、内容、指示、生成より先に並ぶ。
 const at=await tab.evaluate(()=>['askHead','typeBox','fillBox','noteBox','generate','blockBox'].map(id=>{const r=document.getElementById(id).getBoundingClientRect();return [r.top,r.bottom,r.left]}));assert.ok(at[1][0]<300&&at.every((r,i)=>r[2]>900&&(!i||r[0]>=at[i-1][1]-1)),JSON.stringify(at));
 await shot(tab,'page-start-bar');
 await note('一枚目');const one=await saved();

 // やめたときは、閉じる、Esc のどちらでも、ページも履歴も増えない。
 await tab.click('#addPage');assert.ok(await open(picker));assert.match(await picker.textContent(),/新しいページの種類を選ぶ.*AIに任せる（種類を選ばない）.*後から変えられます/s);await shot(tab,'page-start-picker');
 await tab.keyboard.press('Escape');await notice('ページは追加しませんでした');assert.equal(await count(),1);assert.equal(await tab.evaluate(()=>document.activeElement.id),'addPage');
 await tab.click('#addPage');await picker.getByRole('button',{name:'やめる'}).click();assert.equal(await count(),1);assert.deepEqual(await saved(),one);
 await tab.click('#undo');assert.equal((await saved()).pages[0].blocks[0].text,'指示を入力');await tab.click('#redo');assert.deepEqual(await saved(),one);

 // AIに任せる。入力の画面は出さず、1回で戻せる。
 await tab.click('#addPage');await tab.click('.picker-auto');assert.equal(await count(),2);assert.equal(await open(form),false);assert.ok(!('slideType' in (await saved()).pages[1]));
 await tab.click('#undo');assert.equal(await count(),1);

 // 種類を選ぶと、そのまま入力へ進む。空のまま閉じてもページは残り、作成と選択は1回で戻る。
 await tab.click('#addPage');await tab.keyboard.type('ぼう');await tab.click('[data-type="chart.bar"]');
 assert.ok(await open(form));assert.match(await form.textContent(),/内容を入力：棒.*空のままでもかまいません.*いつでも変えられます/s);await shot(tab,'page-start-form');
 await form.getByRole('button',{name:'あとで入力する'}).click();assert.equal(await count(),2);assert.equal(await kind(),'グラフ / 棒');await notice('種類を「棒」にしました');
 assert.deepEqual([(await saved()).pages[1].slideType,'input' in (await saved()).pages[1]],['chart.bar',false]);
 await tab.click('#undo');assert.equal(await count(),1);assert.deepEqual(await saved(),one);await tab.click('#redo');assert.equal((await saved()).pages[1].slideType,'chart.bar');
 // 入力を保存した分は、別の1回になる。
 await tab.click('#addPage');await tab.click('[data-type="structure.cover"]');await form.locator('[data-field="common.title"] input,[data-field="common.title"] textarea').fill('架空の店の案内');await tab.click('#typeForm button[type=submit]');await notice('入力を保存しました');
 assert.equal((await saved()).pages[2].input.common.title,'架空の店の案内');await tab.click('#undo');assert.deepEqual([await count(),'input' in (await saved()).pages[2]],[3,false]);await tab.click('#undo');assert.equal(await count(),2);
 // 後から変えるときは、入力の画面を続けて出さない。
 await openPage(1);await tab.click('#chooseType');assert.match(await picker.textContent(),/このページの種類を選ぶ/);await tab.click('.picker-groups button >> nth=2');await tab.locator('.picker-type').first().click();assert.equal(await open(form),false);assert.ok((await saved()).pages[0].slideType);await tab.click('#undo');

 // 入力の途中で再読込しても、作ったページと書きかけが残る。種類の選択は出ない。
 await tab.click('#addPage');await tab.click('[data-type="structure.cover"]');await form.locator('[data-field="common.title"] input,[data-field="common.title"] textarea').fill('書きかけ');await tab.reload();
 await form.waitFor();assert.equal(await form.locator('[data-field="common.title"] input,[data-field="common.title"] textarea').inputValue(),'書きかけ');assert.equal(await open(picker),false);await tab.keyboard.press('Escape');assert.equal(await count(),3);

 // 複製、JSON、PPTX、再読込では聞かない。
 await tab.click('#dupPage');assert.equal(await open(picker),false);assert.equal(await count(),4);
 await load({version:1,pages:[{title:'読み込み',blocks:[]}]});assert.equal(await open(picker),false);
 execFileSync(process.env.PYTHON||(process.platform==='win32'?'python':'python3'),['tests/fixture.py',path.join(temp,'a.pptx')]);await tab.setInputFiles('#pptx',path.join(temp,'a.pptx'));await notice('PPTXを読み込みました');assert.equal(await open(picker),false);
 const kept=await saved();await tab.reload();assert.equal(await open(picker),false);same(await saved(),kept);

 // 新しい資料。確認と種類の選択のどちらでやめても、今の資料が残る。作った後は1回で戻る。
 tab.once('dialog',d=>d.dismiss());await tab.click('#new');assert.equal(await open(picker),false);
 tab.once('dialog',d=>d.accept());await tab.click('#new');await picker.waitFor();await tab.keyboard.press('Escape');await notice('新しい資料は作りませんでした');same(await saved(),kept);
 tab.once('dialog',d=>d.accept());await tab.click('#new');await tab.click('[data-type="structure.cover"]');await tab.keyboard.press('Escape');
 let now=await saved();assert.deepEqual([now.pages.length,now.pages[0].slideType,now.pages[0].blocks.length],[1,'structure.cover',0]);await tab.click('#undo');same(await saved(),kept);

 // 初めて使うブラウザーでは、1回だけ聞く。やめても最初のページは残り、次からは出ない。
 const url=tab.url(),browser=tab.context().browser(),first=async()=>{const context=await browser.newContext({viewport:{width:1280,height:900}}),t=await context.newPage();await t.goto(url);await run.ready(t);return t};
 let t=await first();await t.locator('#typePicker').waitFor();await shot(t,'page-start-first');await t.keyboard.press('Escape');assert.equal(await t.locator('#outline li').count(),1);assert.ok(await t.isDisabled('#undo'));
 await t.reload();await run.ready(t);await t.waitForTimeout(200);assert.equal(await t.locator('#typePicker').isVisible(),false);await t.context().close();
 t=await first();await t.locator('#typePicker').waitFor();await t.click('[data-type="structure.cover"]');await t.locator('#typeForm').waitFor();await t.keyboard.press('Escape');assert.match(await t.textContent('#typeName'),/表紙/);
 await t.click('#undo');assert.equal(await t.textContent('#typeName'),'AIに任せる');await t.context().close();
 assert.equal(requests.length,0);
});
