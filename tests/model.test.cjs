const {test}=require('node:test');
const assert=require('node:assert/strict');
const {fresh,freshPage,normalize}=require('../public/model.js');

function withBlock(block){
  const doc=fresh();
  doc.pages.push(freshPage(2));
  doc.pages[1].blocks.push({type:'shape'},block);
  return doc;
}

for(const [name,max,make,count,reason] of [
  ['ページ',100,n=>({...fresh(),pages:Array.from({length:n},()=>freshPage(1))}),m=>m.pages.length,/100ページ/],
  ['ブロック',400,n=>({...fresh(),pages:[{blocks:Array(n).fill({type:'shape'})}]}),m=>m.pages[0].blocks.length,/1ページ目.*400/],
  ['本文',16000,n=>withBlock({type:'text',text:'文'.repeat(n)}),m=>m.pages[1].blocks[1].text.length,/2ページ目の2番目.*16000/],
  ['手描き',2500,n=>withBlock({type:'ink',points:Array(n).fill([0,1])}),m=>m.pages[1].blocks[1].points.length,/2ページ目の2番目.*2500/],
  ['資料名',140,n=>({...fresh(),title:'題'.repeat(n)}),m=>m.title.length,/資料名.*140/],
  ['見出し',140,n=>({...fresh(),pages:[{title:'題'.repeat(n),blocks:[]}]}),m=>m.pages[0].title.length,/1ページ目.*140/],
]){
  test(name+'の上限前後',()=>{
    for(const n of [max-1,max])assert.equal(count(normalize(make(n))),n);
    assert.throws(()=>normalize(make(max+1)),reason);
  });
}

test('不正な要素を読み飛ばさず、位置を返す',()=>{
  for(const block of [null,{type:'video'},{type:'text',text:42},
    {type:'image',src:'https://example.com/image.png'},
    {type:'ink',points:[]},{type:'ink',points:[[0,0],['a',1]]}]){
    assert.throws(()=>normalize(withBlock(block)),/2ページ目の2番目/);
  }
});
