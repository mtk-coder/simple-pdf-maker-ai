const {test}=require('node:test');
const assert=require('node:assert/strict');
const D=require('../public/design.js'),M=require('../public/model.js'),G=require('../public/generation.js');

const PNG='data:image/png;base64,iVBORw0KGgo=';
const text=(o={})=>({id:M.id(),type:'text',x:40,y:40,w:300,h:40,text:'本文',font:24,color:'#1e2230',fill:'transparent',bold:false,...o});
const ai=(o={})=>({type:'text',x:40,y:40,w:300,h:40,text:'文',role:'body',bold:false,color:'text',fill:'none',shape:'rect',asset:0,...o});
const withBlocks=(...blocks)=>{const d=M.fresh();d.pages[0].blocks=blocks;return d};
const strip=d=>JSON.parse(JSON.stringify(d,(k,v)=>k==='id'?undefined:v));

function contrast(a,b){
  const l=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(c=>c<=.03928?c/12.92:((c+.055)/1.055)**2.4).reduce((s,c,i)=>s+c*[.2126,.7152,.0722][i],0);
  const [x,y]=[l(a),l(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05);
}
test('全テンプレートの文字と背景のコントラスト比が4.5以上',()=>{
  for(const [name,{colors:c}] of Object.entries(D.templates)){
    if(!c)continue;
    for(const [f,b] of [['text','bg'],['text','surface'],['muted','bg'],['muted','surface'],['accent','bg'],['accent','surface'],['onAccent','accent']])
      assert.ok(contrast(c[f],c[b])>=4.5,`${name}: ${f}/${b}`);
  }
});
test('文字サイズはLLからSSへ小さくなり、役割の大小を保つ',()=>{
  const size=(s,r)=>D.fontSize({size:s},r),steps=['LL','L','M','S','SS'];
  assert.deepEqual(Object.keys(D.sizes),steps);
  for(const r of Object.keys(D.roles))for(let i=1;i<5;i++)assert.ok(size(steps[i-1],r)>size(steps[i],r));
  for(const s of steps)assert.ok(size(s,'title')>size(s,'heading')&&size(s,'heading')>size(s,'body')&&size(s,'body')>size(s,'caption'));
});
test('設定のない以前の資料は見た目の値が変わらない',()=>{
  const old={version:1,title:'旧',width:794,height:1123,pages:[{title:'1',background:'#abcdef',blocks:[text({font:33,color:'#123456'})]}]};
  const d=D.apply(M.normalize(old));
  assert.deepEqual([d.design.template,d.design.font,d.design.line],['original','original','original']);
  assert.equal(D.lineHeight(d.design),1.18);
  assert.deepEqual([d.pages[0].background,d.pages[0].blocks[0].font,d.pages[0].blocks[0].color],['#abcdef',33,'#123456']);
});
test('デザインの変更は全ページの生成結果に効き、指示と個別設定には効かない',()=>{
  const d=withBlocks(text({role:'title',colorTone:'accent'}),text({font:31}),text({note:true,font:20}));
  d.pages.push({...M.freshPage(2),blocks:[text({role:'title',colorTone:'accent'})]});
  Object.assign(d.design,{template:'pop',size:'LL'});D.apply(d);
  for(const p of d.pages){
    assert.equal(p.background,D.templates.pop.colors.bg);
    assert.deepEqual([p.blocks[0].color,p.blocks[0].font],[D.templates.pop.colors.accent,D.fontSize(d.design,'title')]);
  }
  assert.deepEqual(d.pages[0].blocks.slice(1).map(b=>b.font),[31,20]);
});
test('設定、指示、役割、生成前の内容が保存と読込で残る',()=>{
  const d=withBlocks(text({note:true}),text({note:true,done:true}));
  d.design={template:'natural',font:'mincho',line:'wide',size:'S'};
  G.commit(d.pages[0],G.convert({blocks:[ai({role:'heading',fill:'surface'})]},d,0).blocks);D.apply(d);
  assert.deepEqual(strip(M.normalize(JSON.parse(JSON.stringify(d)))),strip(d));
});
test('不正な設定と項目は取り込まない',()=>{
  const d=M.normalize({version:1,design:{template:'__proto__',font:'constructor',line:3,size:'XL'},pages:[{tone:'x',before:{blocks:3},blocks:[text({role:'toString',colorTone:'red'}),{type:'image',src:PNG,note:true}]}]});
  assert.deepEqual(d.design,{template:'original',font:'original',line:'original',size:'M'});
  const [p]=d.pages;
  assert.ok(!('tone' in p)&&!('before' in p));
  assert.ok(!('role' in p.blocks[0])&&!('colorTone' in p.blocks[0])&&!('note' in p.blocks[1]));
});
test('AIへ渡すのは完成物と未反映の指示で、画像データは含めない',()=>{
  const ink={...M.fromStroke(Array.from({length:500},(_,i)=>[i,i]),'#ce2545'),note:true};
  const d=withBlocks(text({text:'完成'}),{id:'i',type:'image',src:PNG,x:0,y:0,w:10,h:10},text({note:true,text:'未反映'}),text({note:true,done:true,text:'使用済み'}),ink);
  const r=G.request(d,0,'page'),s=JSON.stringify(r);
  assert.match(s,/完成/);assert.match(s,/未反映/);assert.doesNotMatch(s,/使用済み|base64/);
  assert.deepEqual([r.assetCount,r.blocks[1].asset],[1,1]);
  assert.ok(r.notes[1].points.length<=41);assert.deepEqual(r.notes[1].points.at(-1),[499,499]);
  assert.equal(r.design.fontSizes.body,20);assert.equal(r.design.lineHeight,1.5);
});
test('AIの返答にある不正な値で資料が壊れない',()=>{
  const image={id:'i',type:'image',src:PNG,x:0,y:0,w:10,h:10},d=withBlocks(image);
  const {blocks,dropped}=G.convert({blocks:[null,ai({x:NaN}),ai({text:' '}),ai({x:-50,y:5000,w:9999,color:'red',role:'huge',fill:'url(x)'}),
    ai({type:'asset',asset:9}),ai({type:'asset',asset:1,w:200,h:100}),ai({type:'asset',asset:1})]},d,0);
  assert.equal(blocks.length,2);assert.equal(dropped,0);
  const [t,i]=blocks;
  assert.ok(t.x>=0&&t.x+t.w<=794&&t.y+t.h<=1123);
  assert.deepEqual([t.role,t.colorTone,t.fillTone],['body','text',undefined]);
  assert.deepEqual([i.src,i.w],[PNG,200]);
  for(const bad of [null,{},{blocks:[]},{blocks:[ai({type:'shape',fill:'accent'})]}])assert.throws(()=>G.convert(bad,d,0));
  assert.equal(G.convert({blocks:[ai()]},d,0).dropped,1);
});
test('面の色に合わせて読める文字色にする',()=>{
  const d=M.fresh(),{blocks}=G.convert({blocks:[ai({type:'shape',fill:'accent',w:700,h:100}),ai({color:'text'}),ai({y:400,color:'onAccent'}),ai({y:500,fill:'accent'})]},d,0);
  assert.deepEqual(blocks.slice(1).map(b=>b.colorTone),['onAccent','text','onAccent']);
});
test('あふれる文字の分だけ下の要素を下げ、収まらなければ元のまま',()=>{
  const card={id:'s',type:'shape',x:20,y:20,w:400,h:80},a=text({id:'a'}),b=text({id:'b',y:120});
  const need=new Map([['a',70],['b',40]]),original=[card,a,b],out=G.reflow(original,need,1123);
  assert.deepEqual(out.map(o=>[o.y,o.h]),[[20,110],[40,70],[150,40]]);
  assert.equal(a.h,40,'入力を書き換えない');
  assert.equal(G.reflow(original,need,170),original);
});
test('反映すると指示は反映済みになり、生成前に戻せる',()=>{
  const d=withBlocks(text(),text({note:true})),before=strip(d.pages[0]);
  G.commit(d.pages[0],[text({text:'新'})]);
  assert.equal(G.pending(d.pages[0]).length,0);assert.equal(G.finished(d.pages[0])[0].text,'新');
  G.revert(d.pages[0]);assert.deepEqual(strip(d.pages[0]),before);
});
