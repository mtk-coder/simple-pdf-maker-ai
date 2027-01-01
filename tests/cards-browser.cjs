// カードの部品、計算する列、右パネルで中身を直す欄を、実際の画面とPDFで確かめる。Codexだけを模擬する。
// 環境変数 SHOTS にフォルダーを指定すると、画面の画像とPDFを残す。
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const run=require('./browser-helper.cjs');
const example=require('../examples/cards.json');
const charts=require('../examples/parts.json');

const clone=v=>JSON.parse(JSON.stringify(v));
const plain=v=>JSON.parse(JSON.stringify(v,(k,x)=>k==='id'?undefined:x));
const shots=process.env.SHOTS;

run('cards, computed columns and the right-panel editor: same in preview, compare and PDF; photos stay with their cards',async({tab,temp,requests,saved,notice,note,openPage,pen,load,pdf,setSize,raw,put})=>{
 const shot=async name=>{if(shots)await tab.screenshot({path:path.join(shots,name+'.png')})};
 const parts=p=>p.blocks.filter(b=>b.type==='part'),images=p=>p.blocks.filter(b=>b.type==='image');
 const markup=root=>tab.evaluate(r=>[...document.querySelectorAll(r+' .part')].map(e=>e.innerHTML),root);
 const pick=async n=>{await tab.locator('#stage .block:has(.part)').nth(n).click({position:{x:4,y:4}})};
 const row=name=>tab.locator('#inspector .part-row').filter({has:tab.locator('summary',{hasText:name})});
 const field=(name,label)=>row(name).getByLabel(label,{exact:true});
 const type=async(name,label,value)=>{await field(name,label).fill(value);await field(name,label).press('Tab')};

 await load(example);await shot('cards');
 // 画像はカードの中だけに出る。元の画像のブロックは保存データに残る。
 assert.equal(await tab.locator('#stage img').count(),2);assert.equal(await tab.locator('#stage .card img').count(),2);
 assert.equal(images((await saved()).pages[0]).length,2);
 const photos=await tab.evaluate(()=>[...document.querySelectorAll('#stage .card img')].map(e=>e.offsetHeight));assert.equal(photos[0],photos[1]);assert.ok(photos[0]>200);
 const stage1=await markup('#stage');await openPage(2);const stage2=await markup('#stage');
 assert.match(await tab.locator('#stage').textContent(),/金額（円・税抜）/);
 // 表記を指定していない表は、行と合計の桁区切りがそろう。
 assert.deepEqual(await tab.locator('#stage table').first().locator('tr td:last-child').allTextContents(),['1200000','700000','280000','2180000']);
 assert.deepEqual(await tab.locator('#stage table').nth(1).locator('tr td:last-child').allTextContents(),['9','13']);
 const out=await pdf('cards.pdf');assert.deepEqual(await markup('#printer'),[...stage1,...stage2]);assert.equal(out.pages,2);
 for(const w of ['来客数','1200','人/日','相談','段差をなくす','2180000','出典:架空の店の記録'])assert.ok(out.text.includes(w),w);
 if(shots)await fs.copyFile(path.join(temp,'cards.pdf'),path.join(shots,'cards.pdf'));

 // 表のセルを直すと、金額と合計を計算し直す。Tabで次の欄へ進める。
 await pick(0);await row('1行目').locator('summary').click();
 await field('1行目','数量').fill('2');await field('1行目','数量').press('Tab');
 assert.equal(await tab.evaluate(()=>document.activeElement.dataset.field),'r0.c2');
 assert.equal(await tab.locator('#stage tr.total td').last().textContent(),'3380000');
 assert.equal(parts((await saved()).pages[1])[0].data.rows[0][1],'2');await shot('edit-table');
 // 計算に使う列へ数値でない文字を入れると、理由を出して元の値に戻す。
 const before=await saved();await type('1行目','数量','多数');await notice('計算に使う列なので数値だけにしてください。元の値に戻しました');
 assert.equal(await field('1行目','数量').inputValue(),'2');assert.deepEqual(await saved(),before);
 await tab.click('#undo');assert.equal(parts((await saved()).pages[1])[0].data.rows[0][1],'1');
 await tab.click('#redo');assert.equal(parts((await saved()).pages[1])[0].data.rows[0][1],'2');await tab.click('#undo');
 // 行を足して消す。最後の1行は消せない。
 await pick(1);await tab.getByRole('button',{name:'行を追加'}).click();await type('3行目','案','建て替え');
 assert.deepEqual(parts((await saved()).pages[1])[1].data.rows[2],['建て替え','','','']);
 assert.equal(await tab.locator('#stage table').nth(1).locator('tr').last().locator('td').last().textContent(),'—');
 for(let i=0;i<2;i++){await row('1行目').locator('summary').click();await row('1行目').getByRole('button').click()}
 await row('1行目').locator('summary').click();await row('1行目').getByRole('button').click();await notice('表の行がありません。元の値に戻しました');
 assert.equal(parts((await saved()).pages[1])[1].data.rows.length,1);

 // カードの数値、本文、追加、削除。強調は同じカードに付いたまま。
 await load(example);await pick(0);await row('1枚目').locator('summary').click();await type('1枚目','数値','1350');
 assert.match(await tab.locator('#stage .card').first().textContent(),/1350/);await type('1枚目','数値','約千');await notice('数値だけにしてください');
 await type('1枚目','本文','<b>増える</b>');assert.ok((await tab.locator('#stage .card').first().textContent()).includes('<b>増える</b>'));
 await row('2枚目').locator('summary').click();await row('2枚目').getByRole('button').click();
 let data=parts((await saved()).pages[0])[0].data;assert.deepEqual([data.cards.map(c=>c.head),data.emphasis],[['来客数','待ち時間'],[0]]);
 await tab.getByRole('button',{name:'カードを追加'}).click();assert.equal(parts((await saved()).pages[0])[0].data.cards.length,3);

 // グラフの数値。棒の長さが変わる。空にすると「—」、数値でなければ戻す。
 await load(charts);await pick(0);await row('1 4月').locator('summary').click();await type('1 4月','売上','3,000');
 const bars=await tab.evaluate(()=>[...document.querySelector('#stage .part svg').querySelectorAll('.bar')].map(b=>b.getBBox().height));assert.ok(Math.abs(bars[1]/bars[0]-.5)<.01);
 await type('1 4月','売上','たくさん');await notice('「たくさん」は数値ではありません。元の値に戻しました');
 await type('1 4月','売上','');assert.equal(parts((await saved()).pages[0])[0].data.series[0].values[0],null);await shot('edit-chart');
 await row('1 4月').getByRole('button').click();data=parts((await saved()).pages[0])[0].data;assert.deepEqual([data.categories,data.emphasis],[['5月','6月'],[0]]);

 // 通常の生成: カードに載せた画像は送らず、カードと一緒に残る。
 await load(example);const first=(await saved()).pages[0],kept=parts(plain(first)).map(b=>b.data);
 await note('見出しを直す');await tab.click('#generate');await notice('1ページ目の修正案ができました');
 assert.deepEqual(requests.at(-1).blocks.filter(b=>b.type==='asset').map(b=>b.kind),['カード','カード','カード']);
 assert.equal(await tab.locator('#panes .card img').count(),4);await tab.click('#adopt');
 let now=plain((await saved()).pages[0]);assert.deepEqual(parts(now).map(b=>b.data),kept);assert.deepEqual(images(now).map(b=>b.ref),['photo1','photo2']);
 assert.equal(await tab.locator('#stage img').count(),2);
 // 範囲指定と全ページ修正でも残る。
 await load(example);await note('短くする');await pen([[70,70],[300,70],[300,105],[70,105],[70,71]]);await tab.click('#generateRange');await notice('1ページ目の修正案ができました');
 assert.deepEqual(plain((await saved()).pages[0].candidate).blocks.filter(b=>['part','image'].includes(b.type)),plain(first).blocks.filter(b=>['part','image'].includes(b.type)));await tab.click('#discard');
 await load(example);await tab.click('#generateAll');await notice('2ページの修正案ができました');await tab.click('#adoptAll');
 assert.equal(images((await saved()).pages[0]).length,2);assert.equal(await tab.locator('#stage .card img').count(),2);
 // 複製、固定、再読み込み。
 await load(example);await tab.click('#dupPage');assert.deepEqual(await markup('#stage'),stage1);await tab.click('#undo');
 await openPage(1);await tab.click('#lock');await tab.click('#tabSettings');await tab.selectOption('#designTemplate','pop');assert.deepEqual(await markup('#stage'),stage1);await tab.click('#tabPage');
 await tab.reload();assert.deepEqual(await markup('#stage'),stage1);
 // 枠に収まらないカードを知らせる。
 const tight=clone(example);tight.pages[0].blocks[1].h=60;await load(tight);await notice('1ページ目に、枠に収まらないカードがあります');
});
