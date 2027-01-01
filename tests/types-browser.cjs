// 種類の選択、フォームの入力、生成、比較、採用、PDFまでを実際の画面で確かめる。Codexだけを模擬する。
// 環境変数 SHOTS にフォルダーを指定すると、画面の画像とPDFを残す。
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const run=require('./browser-helper.cjs');

const shots=process.env.SHOTS;
const png='iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAYAAAB/qH1jAAAAEklEQVR42mNk+M9QzwAFjDAGABXmAf/oSYG9AAAAAElFTkSuQmCC';

run('slide types: picker, generated form, paste, undo, unused input, generation, findings, lock, duplicate, all pages, old data and PDF',async({tab,temp,requests,saved,notice,note,openPage,load,pdf,KEY})=>{
 const shot=async name=>{if(shots)await tab.screenshot({path:path.join(shots,name+'.png')})};
 const page=async(n=1)=>((await saved())?.pages??[{blocks:[]}])[n-1],field=id=>tab.locator(`[data-field="${id}"]`);
 const choose=async id=>{await tab.click('#chooseType');await tab.fill('#typePicker input[type=search]','');const group=id.split('.')[0];
  const names={structure:'構成・進行',message:'文章・メッセージ',compare:'一覧・比較',chart:'グラフ',visual:'画像・ビジュアル'};
  await tab.locator('.picker-groups button',{hasText:names[group]}).click();await tab.click(`[data-type="${id}"]`)};
 const paste=(locator,text)=>locator.evaluate((el,t)=>{const data=new DataTransfer();data.setData('text/plain',t);el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}))},text);
 const save=()=>tab.click('#typeForm button[type=submit]'),cells=()=>field('content.data').locator('tbody tr').evaluateAll(rows=>rows.map(r=>[...r.querySelectorAll('input')].map(i=>i.value)));

 // 選択画面。検索、矢印キー、Enter、Esc、フォーカス。まだ作っていない種類は出ない。
 assert.equal(await tab.textContent('#typeName'),'AIに任せる');assert.ok(await tab.isDisabled('#fillType'));
 await tab.click('#chooseType');assert.equal(await tab.locator('.picker-groups button').count(),11);await shot('picker');
 await tab.keyboard.type('くらべる');assert.deepEqual(await tab.locator('.picker-type').evaluateAll(a=>a.map(b=>b.dataset.type)),['proposal.before-after','compare.comparison','compare.two-options','compare.pros-cons','compare.features','compare.ranking','compare.scorecard','analysis.positioning','chart.bar']);
 await tab.keyboard.press('ArrowDown');for(let i=0;i<8;i++)await tab.keyboard.press('ArrowRight');assert.equal(await tab.evaluate(()=>document.activeElement.dataset.type),'chart.bar');
 await tab.keyboard.press('Escape');assert.ok(!('slideType' in await page()));assert.equal(await tab.evaluate(()=>document.activeElement.id),'chooseType');
 await tab.keyboard.press('Enter');await tab.keyboard.type('ぼう');await tab.keyboard.press('ArrowDown');await tab.keyboard.press('Enter');
 await tab.locator('#typeName',{hasText:'グラフ / 棒'}).waitFor();assert.equal(await tab.evaluate(()=>document.activeElement.id),'chooseType');
 assert.equal((await page()).slideType,'chart.bar');assert.deepEqual((await page()).blocks,[]);assert.equal(await tab.textContent('.page-type'),'棒');
 await tab.click('#undo');assert.ok(!('slideType' in await page()));await tab.click('#redo');assert.equal((await page()).slideType,'chart.bar');

 // 数値が1つもなければ、AIを呼ばずに知らせる。
 await note('売上のグラフ');await tab.click('#generate');await notice('数値が必要です');assert.equal(requests.length,0);await tab.click('#undo');await tab.click('#undo');

 // フォーム。貼り付けは、全部が正しいときだけ入る。
 await tab.click('#fillType');assert.match(await tab.textContent('#typeForm'),/行間 標準、h1 28px/);
 const first=()=>field('content.data').locator('tbody input').first(),head=()=>field('content.data').locator('thead input').first();
 await paste(first(),'4月\t多い\n5月\t1500');assert.match(await tab.textContent('#typeForm [role=alert]'),/1行2列目「多い」は数値ではありません/);assert.ok((await cells()).flat().every(v=>v===''));
 await paste(first(),Array(25).fill('a\t1').join('\n'));assert.match(await tab.textContent('#typeForm [role=alert]'),/24行まで/);assert.equal((await cells()).length,3);
 await paste(head(),'分類\t売上\n4月\t1,200\n5月\t1,500\n6月\t900\n7月\t');
 assert.deepEqual(await cells(),[['4月','1,200'],['5月','1,500'],['6月','900'],['7月','']]);assert.equal(await tab.textContent('#typeForm [role=alert]'),'');
 await field('content.emphasis').getByText('5月').click();await field('group.unit').locator('input').fill('万円');await field('group.source').locator('input').fill('架空の店の記録');await field('common.message').locator('textarea').fill('5月がいちばん多い');
 await shot('form');
 // 手で入れた誤りは、保存せずに場所を示す。取り消すと何も変わらない。
 const cell=field('content.data').locator('tbody tr').nth(3).locator('input').nth(1);await cell.fill('不明');await save();assert.match(await tab.textContent('#typeForm [role=alert]'),/4行2列目「不明」/);assert.ok(await cell.evaluate(e=>e===document.activeElement));
 await tab.keyboard.press('Escape');assert.ok(!('input' in await page()));
 await tab.click('#fillType');await paste(head(),'分類\t売上\n4月\t1,200\n5月\t1,500\n6月\t900\n7月\t');await field('content.emphasis').getByText('5月').click();
 await field('group.unit').locator('input').fill('万円');await field('common.message').locator('textarea').fill('5月がいちばん多い');await save();await notice('入力を保存しました');
 const input={common:{message:'5月がいちばん多い'},group:{chart:{unit:'万円'}},content:{'chart.bar':{data:{columns:['分類','売上'],rows:[['4月','1,200'],['5月','1,500'],['6月','900'],['7月','']]},emphasis:['5月']}}};
 assert.deepEqual((await page()).input,input);assert.deepEqual((await page()).blocks,[]);
 await tab.click('#undo');assert.ok(!('input' in await page()));await tab.click('#redo');await tab.reload();assert.deepEqual((await page()).input,input);

 // 種類を変えても前の入力は残り、戻すと使える。使っていない入力は消せる。
 await choose('compare.table');await tab.click('#fillType');assert.match(await tab.textContent('#typeForm'),/使っていない入力.*グラフの設定.*棒/s);assert.equal(await field('common.message').locator('textarea').inputValue(),'5月がいちばん多い');
 await tab.locator('#typeForm .line',{hasText:'グラフの設定'}).getByText('消す').click();await save();assert.ok(!('group' in (await page()).input));await tab.click('#undo');await tab.click('#undo');assert.equal((await page()).slideType,'chart.bar');

 // 生成。フォームだけで作れ、数値はそのまま写る。足りない情報と食い違いを修正案の上に出す。
 await note('食い違い 足りない 未確認');await tab.click('#generate');await notice('1ページ目の修正案ができました');
 const sent=requests.at(-1);assert.equal(sent.slideType,'chart.bar');assert.equal(sent.input.content.data.rows[1][1],'1,500');
 const found=await tab.textContent('#findings');for(const word of ['7月の売上','入力が空のため','食い違いがあります','フォームの1,500を使いました','987'])assert.ok(found.includes(word),word);
 assert.ok(await tab.isDisabled('#chooseType'));assert.ok(await tab.isDisabled('#fillType'));await shot('result');
 await tab.reload();assert.equal(await tab.textContent('#findings'),found);
 await tab.click('#adopt');const done=await page(),part=done.blocks.find(b=>b.type==='part');
 assert.deepEqual([part.data.series[0].values,part.data.unit,part.data.emphasis],[[1200,1500,900,null],'万円',[1]]);assert.deepEqual(done.input,input);
 const out=await pdf('types.pdf');for(const word of ['入力の内容','単位:万円','1,500','7月'])assert.ok(out.text.includes(word),word);assert.ok(!out.text.includes('食い違いがあります'));
 if(shots)await fs.copyFile(path.join(temp,'types.pdf'),path.join(shots,'types.pdf'));

 // 複製、固定、生成前に戻す。
 await tab.click('#dupPage');assert.deepEqual([(await page(2)).slideType,(await page(2)).input],['chart.bar',input]);await tab.click('#undo');
 await tab.click('#lock');assert.ok(!await tab.isDisabled('#chooseType'));assert.ok(await tab.isDisabled('#generate'));await tab.click('#lock');
 await tab.click('#revert');assert.deepEqual((await page()).input,input);assert.ok(!(await page()).blocks.some(b=>b.type==='part'));

 // 足りない情報だけなら、修正案を作らない。
 await tab.click('#addPage');await choose('message.explanation');await note('作れない');await tab.click('#generate');await notice('情報が足りないため作りませんでした');
 assert.match(await tab.textContent('#notice'),/対象の期間/);assert.ok(!('candidate' in await page(2)));

 // 画像はフォームの中でも追加できる。取り消せば増えない。画像の番号は、開き直しても通じる。
 await choose('visual.photo-text');const pick=()=>field('content.image').locator('input[type=file]').setInputFiles({name:'a.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
 await tab.click('#fillType');await pick();await field('content.image').locator('img').waitFor();await tab.keyboard.press('Escape');assert.ok(!(await page(2)).blocks.some(b=>b.type==='image'));
 await tab.click('#fillType');await pick();await field('content.image').locator('img').waitFor();await save();
 let p=await page(2);const image=p.blocks.find(b=>b.type==='image');assert.equal(p.input.content['visual.photo-text'].image,image.ref);
 await openPage(2);await tab.reload();await openPage(2);await tab.click('#layers option:has-text("作れない")').catch(()=>{});
 await tab.evaluate(k=>{const d=JSON.parse(localStorage.getItem(k));d.pages[1].blocks=d.pages[1].blocks.filter(b=>!b.note);localStorage.setItem(k,JSON.stringify(d))},KEY);await tab.reload();await openPage(2);
 await tab.click('#generate');await notice('2ページ目の修正案ができました');assert.equal(requests.at(-1).input.content.image,1);assert.equal(requests.at(-1).blocks[0].ratio,2);
 const placed=(await page(2)).candidate.blocks.find(b=>b.type==='image');assert.ok(Math.abs(placed.w/placed.h-2)<.05);assert.equal(placed.ref,image.ref);await tab.click('#discard');

 // 全ページ修正は、種類を選んだページと選んでいないページを、それぞれの方法で直す。
 await tab.click('#addPage');await note('表紙を作って');const before=requests.length;await tab.click('#generateAll');await notice('3ページの修正案ができました');
 assert.deepEqual(requests.slice(before).sort((a,b)=>a.page-b.page).map(r=>r.slideType),['chart.bar','visual.photo-text',undefined]);
 await tab.click('#adoptAll');assert.deepEqual((await saved()).pages.map(q=>q.slideType),['chart.bar','visual.photo-text',undefined]);

 // 知らない種類の資料も開け、生成の前に選び直しを求める。「AIに任せる」に戻せる。
 await load({version:1,design:{template:'business',font:'gothic',line:'normal'},pages:[{title:'新しい版',slideType:'future.type',input:{content:{'future.type':{a:'x'}}},blocks:[]}]});
 await tab.locator('#typeName',{hasText:'この版では使えない種類'}).waitFor();await tab.click('#generate');await notice('選び直してください');
 await tab.click('#chooseType');await tab.click('.picker-auto');assert.ok(!('slideType' in await page()));assert.equal((await page()).input.content['future.type'].a,'x');
});
