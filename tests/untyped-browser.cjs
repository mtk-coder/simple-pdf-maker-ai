// 種類を選ばないページの生成。新しいページはツール、以前のページは前の方法で作ることを、実際の画面で確かめる。Codexだけを模擬する。
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const run=require('./browser-helper.cjs');

run('untyped pages: new ones use tools, old ones keep their method through add, copy, save, reload, JSON and all-page generation',async({tab,temp,requests,saved,notice,note,openPage,load,pen})=>{
 const methods=async()=>(await saved()).pages.map(p=>p.method??'前'),sent=()=>requests.map(r=>[r.page,r.method??'前']).sort((a,b)=>a[0]-b[0]);
 const text=(value,more={})=>({type:'text',x:64,y:100,w:400,h:60,text:value,font:20,color:'#7a1733',...more});
 const old=(title,value)=>({title,background:'#ffffff',tone:'bg',blocks:[text(value,{note:true})]});

 // 新しい資料の最初のページ。グラフと表は、あとから数値を直せる部品になる。
 await note('来客 4月=1200 5月=1500');assert.deepEqual(await methods(),['tools']);
 await tab.reload();assert.deepEqual(await methods(),['tools']);
 await tab.click('#generate');await notice('1ページ目の修正案ができました');assert.deepEqual(sent(),[[1,'tools']]);
 await tab.click('#adopt');await notice('採用しました');
 const parts=(await saved()).pages[0].blocks.filter(b=>b.type==='part');assert.deepEqual(parts.map(b=>b.part),['chart','table']);assert.deepEqual(parts[0].data.series[0].values,[1200,1500]);

 // 以前の資料。開いただけでは何も足さず、足したページだけが新しい方法になる。複製は元のページに合わせる。
 await load({version:1,title:'以前の資料',width:794,height:1123,design:{template:'business',font:'gothic',line:'normal'},pages:[old('一','前の一枚目'),old('二','前の二枚目')]});
 const opened=await saved();assert.ok(opened.pages.every(p=>!('method' in p)));
 await openPage(1);await tab.click('#dupPage');await openPage(3);await tab.click('#addPage');await tab.click('.picker-auto');await note('新しい四枚目');await tab.click('#dupPage');
 assert.deepEqual(await methods(),['前','前','前','tools','tools']);
 await tab.click('#undo');await tab.click('#redo');assert.deepEqual(await methods(),['前','前','前','tools','tools']);

 // JSONの書き出しと読み込み、再読込。
 const download=tab.waitForEvent('download');await tab.click('#save');const file=path.join(temp,'mixed.json');await (await download).saveAs(file);
 assert.deepEqual(JSON.parse(await fs.readFile(file,'utf8')).pages.map(p=>p.method??'前'),['前','前','前','tools','tools']);
 tab.once('dialog',d=>d.accept());await tab.click('#new');await tab.click('.picker-auto');assert.deepEqual(await methods(),['tools']);
 await tab.setInputFiles('#open',file);await notice('JSONを読み込みました');await tab.reload();assert.deepEqual(await methods(),['前','前','前','tools','tools']);

 // 全ページ生成は、ページごとの方法を使う。採用しても、戻しても、方法は変わらない。
 requests.length=0;await tab.click('#generateAll');await notice('5ページの修正案ができました');
 assert.deepEqual(sent(),[[1,'前'],[2,'前'],[3,'前'],[4,'tools'],[5,'tools']]);assert.ok(requests.every(r=>r.mode==='all'));
 await tab.click('#adoptAll');await notice('採用しました');assert.deepEqual(await methods(),['前','前','前','tools','tools']);
 await tab.click('#revertAll');await notice('全ページを生成前に戻しました');assert.deepEqual(await methods(),['前','前','前','tools','tools']);

 // PCが混んでいる知らせなら、理由と次にすることを出し、残りのページは始めない。同時に進む3ページだけで止まる。
 {const kept=await saved();await tab.route('**/api/ai/page',r=>r.fulfill({status:502,contentType:'application/json',body:JSON.stringify({error:'Codexの応答に時間がかかっています。',code:'busy'})}));
  requests.length=0;await tab.click('#generateAll');await notice('Codexの応答に時間がかかっています');assert.equal(requests.length,3);assert.deepEqual(await saved(),kept);await tab.unroute('**/api/ai/page')}

 // 失敗したら、もう一方の方法で作り直さずに、元のまま知らせる。
 for(const [n,message] of [[2,'AIの返答を読み取れませんでした'],[4,'紙面を完成できませんでした']]){
  await openPage(n);await note('壊れた返答');const kept=await saved();requests.length=0;
  await tab.click('#generate');await notice(message);assert.equal(requests.length,1);assert.deepEqual(await saved(),kept);await tab.click('#undo');await tab.click('#undo');
 }
 // 情報が足りないとき。
 await openPage(4);await note('作れない');await tab.click('#generate');await notice('情報が足りないため作りませんでした');assert.ok(!('candidate' in (await saved()).pages[3]));await tab.click('#undo');await tab.click('#undo');

 // 範囲指定は、新しいページでも今までの方法。
 await load({version:1,design:{template:'business',font:'gothic',line:'normal'},pages:[{title:'範囲',background:'#ffffff',tone:'bg',method:'tools',blocks:[text('直す文章')]}]});
 requests.length=0;await pen([[40,80],[500,80],[500,190],[40,190],[42,82]]);await tab.click('#generateRange');await notice('1ページ目の修正案ができました');
 assert.ok(requests[0].mode==='range'&&!('method' in requests[0]));await tab.click('#discard');

 // 種類を選んで「AIに任せる」に戻しても、方法は残る。
 await tab.click('#chooseType');await tab.click('.picker-groups button:nth-child(3)');await tab.locator('.picker-type').first().click();assert.ok((await saved()).pages[0].slideType);
 await tab.click('#chooseType');await tab.click('.picker-auto');assert.ok(!('slideType' in (await saved()).pages[0]));assert.deepEqual(await methods(),['tools']);

 // PPTXから取り込んだページは、新しく作ったページではないので、前の方法のまま。続けて足したページは新しい方法。
 const pptx=path.join(temp,'a.pptx');execFileSync(process.env.PYTHON||(process.platform==='win32'?'python':'python3'),['-c','import sys;from pathlib import Path;from tests.fixture import make;d=make();Path(sys.argv[1]).write_bytes(d if isinstance(d,bytes) else d.getvalue())',pptx]);
 await tab.setInputFiles('#pptx',pptx);await notice('PPTXを読み込みました');const count=(await methods()).length;assert.ok((await methods()).every(m=>m==='前'));
 await openPage(count);await tab.click('#addPage');await tab.click('.picker-auto');assert.equal((await methods()).at(-1),'tools');
});
