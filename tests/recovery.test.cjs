const {test}=require('node:test');
const assert=require('node:assert/strict');
const D=require('../public/design.js'),M=require('../public/model.js');

const SIZES={h1:40,h2:30,h3:24,h4:18,h5:14};
const text=(o={})=>({type:'text',text:'本文',...o});
const page=(blocks,o={})=>({title:'章',background:'#ffffff',blocks,...o});
const doc=(...pages)=>({version:1,title:'資料',design:{template:'natural',font:'mincho',line:'wide',sizes:SIZES},pages});

test('検証を通った資料で、共通デザイン・指示・修正案・固定が残る',()=>{
  const locked={template:'pop',font:'ud',line:'narrow',sizes:{h1:20,h2:18,h3:16,h4:14,h5:12}};
  const d=M.normalize(doc(
    page([text({note:true}),{type:'ink',points:[[0,0],[1,1]],note:true,done:true}]),
    page([text()],{candidate:page([text({text:'案',level:'h1',colorTone:'accent'})],{tone:'bg',mode:'range'})}),
    page([text()],{locked:true,design:locked})));
  assert.deepEqual(d.design,{template:'natural',font:'mincho',line:'wide',sizes:SIZES});
  assert.deepEqual(d.pages[0].blocks.map(b=>[b.note,b.done]),[[true,undefined],[true,true]]);
  const c=d.pages[1].candidate;
  assert.deepEqual([c.mode,c.tone,c.blocks[0].text,c.blocks[0].level,c.blocks[0].colorTone],['range','bg','案','h1','accent']);
  assert.deepEqual([d.pages[2].locked,d.pages[2].design],[true,locked]);
});
test('壊れた修正案は黙って捨てず、場所を知らせる',()=>{
  const open=candidate=>()=>M.normalize(doc(page([text()]),page([text()],{candidate})));
  assert.throws(open(page([text(),{type:'video'}])),/^Error: 2ページ目の修正案の2番目のブロック/);
  assert.throws(open({}),/2ページ目の修正案の blocks/);
  assert.throws(open(page(Array(M.limits.blocks+1).fill({type:'shape'}))),/2ページ目の修正案.*400/);
});
test('生成前の内容だけが壊れていても、資料本体と修正案は開ける',()=>{
  const d=M.normalize(doc(page([text()],{before:page([{type:'video'}]),candidate:page([text({text:'案'})])})));
  assert.ok(!('before' in d.pages[0]));assert.equal(d.pages[0].candidate.blocks[0].text,'案');
});
test('指示と固定を含むページでも、壊れた要素の場所を知らせる',()=>{
  assert.throws(()=>M.normalize(doc(page([text({note:true}),text({note:true,text:42})],{locked:true}))),/1ページ目の2番目のブロック：本文/);
});
test('新しい項目のない以前の資料は、そのまま開ける',()=>{
  const d=D.apply(M.normalize({version:1,pages:[{blocks:[text({font:33,color:'#123456'})]}]}));
  assert.equal(d.design.template,'original');
  assert.deepEqual(Object.keys(d.pages[0]).sort(),['background','blocks','title']);
  assert.deepEqual([d.pages[0].title,d.pages[0].blocks[0].font,d.pages[0].blocks[0].color],['ページ 1',33,'#123456']);
});
