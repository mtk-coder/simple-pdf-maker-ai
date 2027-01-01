// 表とグラフの部品を、実際の画面とPDFで確かめる。Codexだけを模擬する。
// 環境変数 SHOTS にフォルダーを指定すると、画面の画像とPDFを残す。
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const run=require('./browser-helper.cjs');
const example=require('../examples/parts.json');
const P=require('../public/parts.js');

const plain=v=>JSON.parse(JSON.stringify(v,(k,x)=>k==='id'?undefined:x));
const clone=v=>JSON.parse(JSON.stringify(v));
const shots=process.env.SHOTS;

run('table and chart parts: drawn from data, same in preview, compare and PDF; move, resize, undo, lock, sizes, AI edit, recovery and clipping notice',async({tab,temp,requests,saved,notice,note,openPage,pen,load,pdf,setSize,raw,put})=>{
 const shot=async name=>{if(shots)await tab.screenshot({path:path.join(shots,name+'.png')})};
 const parts=p=>p.blocks.filter(b=>b.type==='part');
 const markup=root=>tab.evaluate(r=>[...document.querySelectorAll(r+' .part')].map(e=>e.innerHTML),root);
 const heights=()=>tab.evaluate(()=>[...document.querySelectorAll('#stage .part svg')].map(s=>[...s.querySelectorAll('.bar')].map(b=>b.getBBox()).map(b=>[b.width,b.height])));

 // 開いた元データのまま保存され、棒の長さが数値に比例する。
 await load(example);
 assert.deepEqual(parts((await saved()).pages[0]).map(b=>b.data.series[0].values),[[1200,1500,900],[3200,2100,1850]]);
 let [v,h]=await heights();
 for(const [i,n] of [1200,1500,900].entries())assert.ok(Math.abs(v[i][1]/v[1][1]-n/1500)<.01);
 assert.ok(Math.abs(h[0][0]/h[5][0]-3200/4300)<.01);
 assert.equal(await tab.locator('#notice[data-error=true]').count(),0);
 await shot('parts-chart');

 // 画面と印刷で同じ中身を描く。PDFから数値、項目名、合計を読み取れる。
 const stage1=await markup('#stage');await openPage(2);const stage2=await markup('#stage');await shot('parts-table');
 const out=await pdf('parts.pdf');
 assert.deepEqual(await markup('#printer'),[...stage1,...stage2]);assert.equal(out.pages,2);
 for(const word of ['月別の売上','単位:万円','1,200','1,500','900','4月','港町ショッピングセンター店','平日','休日','4,300','出典:架空の店の記録','費用(万円)','合計','1,445.5','客席がすべて新しくなる'])assert.ok(out.text.includes(word.normalize('NFKC')),word);
 if(shots)await fs.copyFile(path.join(temp,'parts.pdf'),path.join(shots,'parts.pdf'));
 const sizes=await tab.evaluate(()=>[...new Set([...document.querySelectorAll('#stage th,#stage td,#stage .textbody')].map(e=>parseFloat(getComputedStyle(e).fontSize)))].sort());
 assert.deepEqual(sizes,[13,16,28]);

 // 位置と大きさを変えると描き直す。元データは変わらず、元に戻せる。
 await openPage(1);const first=plain(await saved());
 await tab.click('#stage .block:has(.part)');
 assert.match(await tab.locator('#inspector').textContent(),/グラフは、位置と大きさを変えられます/);
 assert.match(await tab.locator('#layers').textContent(),/グラフ：月別の売上/);
 const grip=await tab.locator('#stage .handle').boundingBox();
 await tab.mouse.move(grip.x+5,grip.y+5);await tab.mouse.down();await tab.mouse.move(grip.x-120,grip.y-60,{steps:6});await tab.mouse.up();
 const small=await saved();assert.ok(small.pages[0].blocks[1].w<600);assert.deepEqual(small.pages[0].blocks[1].data,first.pages[0].blocks[1].data);
 [v]=await heights();assert.ok(Math.abs(v[0][1]/v[1][1]-.8)<.01);
 await tab.click('#undo');assert.deepEqual(plain(await saved()),first);
 await tab.reload();assert.deepEqual(plain(await saved()),first);assert.deepEqual(await markup('#stage'),stage1);

 // ページを複製しても、同じ元データと見た目になる。
 await openPage(1);await tab.click('#dupPage');const twin=await saved();
 assert.deepEqual(parts(plain(twin).pages[1]),parts(first.pages[0]));assert.deepEqual(await markup('#stage'),stage1);await tab.click('#undo');

 // 固定したページの部品は、デザインと文字サイズを変えても同じ見た目のまま。ほかのページは変わる。
 await openPage(1);await tab.click('#lock');await tab.click('#tabSettings');await tab.selectOption('#designTemplate','pop');await setSize('h5',15);
 assert.deepEqual(await markup('#stage'),stage1);
 await tab.click('#tabPage');await openPage(2);assert.notDeepEqual(await markup('#stage'),stage2);assert.match((await markup('#stage')).join(''),/179, 38, 30/);

 // AI生成: 中身は送らず、番号で位置だけを変える。比較でも描かれ、採用と復元で元データが残る。
 await load(example);await note('見出しを直す');await tab.click('#generate');await notice('1ページ目の修正案ができました');
 const sent=requests.at(-1);assert.deepEqual(sent.blocks.filter(b=>b.type==='asset').map(b=>b.kind),['グラフ','グラフ']);assert.doesNotMatch(JSON.stringify(sent.blocks),/1500/);
 assert.ok(sent.snapshot.length>10000);
 assert.equal(await tab.locator('#panes .part').count(),4);await shot('parts-compare');
 const data=p=>parts(p).map(b=>b.data),kept=data(first.pages[0]);
 assert.deepEqual(data((await saved()).pages[0].candidate),kept);
 await tab.click('#adopt');assert.deepEqual(data((await saved()).pages[0]),kept);
 await tab.click('#revert');assert.deepEqual(parts(plain(await saved()).pages[0]),parts(first.pages[0]));
 // 範囲指定: 囲んだ文字だけが変わり、部品はそのまま。
 await load(example);await note('短くする');await pen([[70,70],[300,70],[300,105],[70,105],[70,71]]);
 await tab.click('#generateRange');await notice('1ページ目の修正案ができました');
 assert.deepEqual(parts(plain(await saved()).pages[0].candidate),parts(first.pages[0]));await tab.click('#discard');
 // 全ページ修正でも中身が残る。
 await load(example);await tab.click('#generateAll');await notice('2ページの修正案ができました');
 const all=await saved();all.pages.forEach((p,i)=>assert.deepEqual(data(p.candidate),data(first.pages[i])));await tab.click('#adoptAll');
 assert.deepEqual((await saved()).pages.map(data),first.pages.map(data));

 // 枠に収まらないときは、切れることを知らせる。
 const tight=clone(example);tight.pages[1].blocks[1].h=60;
 await load(tight);await notice('2ページ目に、枠に収まらない表かグラフがあります');
 await tab.click('#print');await notice('2ページ目に、枠に収まらない表かグラフがあります');
 await load(example);await tab.selectOption('#size','1056,594');await notice('枠に収まらない表かグラフがあります');
 const narrow=clone(example);narrow.pages[0].blocks[1].w=60;await load(narrow);await notice('1ページ目に、枠に収まらない表かグラフがあります');

 // 不正な部品は読み込まず、今の資料を変えない。自動保存の復旧でも元のデータを残す。
 const before=await saved(),broken=clone(example);broken.pages[0].blocks[1].data.series[0].values=[1];
 await tab.setInputFiles('#open',{name:'x.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(broken))});
 await notice('1ページ目の2番目のブロック：1番目の系列の値は、項目と同じ3個にしてください');assert.deepEqual(await saved(),before);
 await put(JSON.stringify(broken));await tab.reload();
 await notice('復元に失敗したため自動保存を停止しました');assert.deepEqual(await saved(),broken);
 tab.once('dialog',d=>d.accept());await tab.click('#saveState');await tab.click('#eraseSaved');await notice('保存した内容を消しました');await tab.reload();
 // 文字として入った命令やタグは、そのまま文字で出る。
 const markupText=clone(example);markupText.pages[0].blocks[1].data.categories[0]='<img src=x onerror=alert(1)>';markupText.pages[1].blocks[1].data.rows[0][0]='<b>太字</b>';
 await load(markupText);assert.equal(await tab.locator('#stage img').count(),0);await openPage(2);assert.ok((await tab.locator('#stage table').first().textContent()).includes('<b>太字</b>'));
 // 上限いっぱいの表も描ける。
 const L=P.limits,big=clone(example);big.pages[1].blocks=[{type:'part',part:'table',x:0,y:0,w:794,h:1123,data:{columns:Array.from({length:L.columns},(_,i)=>({label:`列${i+1}`})),rows:Array.from({length:L.rows},()=>Array(L.columns).fill('値'))}}];
 await load(big);await openPage(2);assert.equal(await tab.locator('#stage td').count(),L.columns*L.rows);
});
