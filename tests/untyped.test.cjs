// 種類を選ばないページの生成の方法（method）。新しく作るページだけに付き、印のない以前のページには付かない。
const {test}=require('node:test');
const assert=require('node:assert/strict');
const M=require('../public/model.js');
const G=require('../public/generation.js');
const D=require('../public/design.js');

const trip=d=>M.normalize(JSON.parse(JSON.stringify(d)));
const note=text=>({type:'text',text,note:true});
const table={type:'part',part:'table',x:64,y:64,w:400,h:100,data:{columns:[{label:'A'}],rows:[['1']]}};
const old=(...blocks)=>({title:'以前',background:'#ffffff',tone:'bg',blocks});
const mixed=()=>{const d=M.fresh();d.pages=[old(note('a'),table),{...M.freshPage(2),blocks:[note('b'),table]}];return trip(d)};

test('新しい資料の最初のページと、追加したページに印が付く',()=>{
  assert.equal(M.fresh().pages[0].method,'tools');assert.equal(M.freshPage(2).method,'tools');
});
test('印は保存と読込で保ち、ないページには足さない。知らない値は印とみなさない',()=>{
  const d=mixed();assert.deepEqual(d.pages.map(p=>p.method),[undefined,'tools']);assert.ok(!('method' in d.pages[0]));
  assert.deepEqual(trip(trip(d)).pages.map(p=>p.method),[undefined,'tools']);
  for(const method of ['other',1,null,true])assert.ok(!('method' in trip({...d,pages:[{...old(),method}]}).pages[0]));
});
test('依頼は、ページごとの方法で作る。以前のページと範囲指定の依頼には印も元データも入れない',()=>{
  const d=mixed(),[before,after]=[0,1].map(i=>G.request(d,i,'all'));
  assert.ok(!('method' in before)&&!('data' in before.blocks[0]));
  assert.equal(after.method,'tools');assert.ok(!('slideType' in after)&&!('input' in after));assert.deepEqual(after.blocks[0].data.rows,[['1']]);
  const range=G.request(d,1,'range');assert.ok(!('method' in range)&&!('data' in range.blocks[0]));
});
test('種類を選ぶと種類の方法になり、「AIに任せる」に戻すと元の方法に戻る',()=>{
  const d=mixed();for(const p of d.pages)p.slideType='compare.table';
  for(const i of [0,1]){const r=G.request(d,i,'page');assert.equal(r.slideType,'compare.table');assert.ok(!('method' in r))}
  for(const p of d.pages)delete p.slideType;
  assert.deepEqual([0,1].map(i=>G.request(d,i,'page').method),[undefined,'tools']);
});
test('採用、生成前に戻す、固定、複製のどれでも、印は変わらない',()=>{
  for(const [i,method] of [[0,undefined],[1,'tools']]){
    const d=mixed(),p=d.pages[i],result={blocks:[{type:'text',x:64,y:64,w:600,h:60,text:'本文',level:'h3',color:'text',fill:'none'}],...(method?{missing:[]}:{})};
    p.candidate=G.propose(result,d,i,'page',()=>new Map()).candidate;assert.equal(trip(d).pages[i].method,method);
    G.adopt(p);assert.equal(p.method,method);G.revert(p);assert.equal(p.method,method);
    D.lock(d,p);assert.equal(trip(d).pages[i].method,method);D.unlock(p);assert.equal(p.method,method);assert.equal(M.copy(p).method,method);
  }
});
