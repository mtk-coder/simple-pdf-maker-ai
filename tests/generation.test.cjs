const {test}=require('node:test');
const assert=require('node:assert/strict');
const D=require('../public/design.js'),M=require('../public/model.js'),G=require('../public/generation.js');

const PNG='data:image/png;base64,iVBORw0KGgo=';
const text=(o={})=>({id:M.id(),type:'text',x:40,y:40,w:300,h:40,text:'本文',font:24,color:'#1e2230',fill:'transparent',bold:false,...o});
const ai=(o={})=>({type:'text',x:40,y:40,w:300,h:40,text:'文',level:'h3',bold:false,color:'text',fill:'none',shape:'rect',asset:0,replaces:0,...o});
const withBlocks=(...blocks)=>{const d=M.fresh();d.pages[0].blocks=blocks;return d};
const flat=blocks=>new Map(blocks.map(b=>[b.id,0]));
const adopt=(d,result,mode='page')=>{d.pages[0].candidate=G.propose(result,d,0,mode,flat).candidate;G.adopt(d.pages[0])};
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
test('文字サイズはh1からh5の5段階で、既定は大きい順に並ぶ',()=>{
  const sizes=D.defaultSizes(),values=Object.values(sizes);
  assert.deepEqual(Object.keys(sizes),['h1','h2','h3','h4','h5']);
  for(let i=1;i<5;i++)assert.ok(values[i-1]>values[i]);
  for(const k of Object.keys(sizes))assert.equal(D.sizeError(sizes,k,sizes[k]),'');
});
test('大きさの入力は、空、範囲外、小数、大小の逆転を断る',()=>{
  const sizes={h1:40,h2:30,h3:20,h4:16,h5:12},{min,max}=D.sizeRange;
  for(const bad of ['',' ','x','20.5',min-1,max+1])assert.match(D.sizeError(sizes,'h3',bad),/整数/);
  assert.match(D.sizeError(sizes,'h3','31'),/h2（30）より大きくできません/);assert.match(D.sizeError(sizes,'h3','15'),/h4（16）より小さくできません/);
  for(const good of ['30','16','25'])assert.equal(D.sizeError(sizes,'h3',good),'');
  assert.equal(D.sizeError(sizes,'h1',max),'');assert.equal(D.sizeError(sizes,'h5',min),'');
  // 保存データの不正な値は、5つとも既定に戻す。
  assert.deepEqual(D.normalize({sizes}).sizes,sizes);
  for(const bad of [{...sizes,h3:31},{...sizes,h1:999},{...sizes,h5:'12'},{h1:40},{...sizes,h2:null}])assert.deepEqual(D.normalize({sizes:bad}).sizes,D.defaultSizes());
});
test('以前のLL〜SSの資料は、保存時の大きさのまま開き、設定を変えても保存し直しても変わらない',()=>{
  const was={LL:[53,38,28,22],L:[46,32,24,19],M:[38,27,20,16],S:[30,22,16,13],SS:[25,18,13,10]};
  for(const [size,expected] of Object.entries(was)){
    const blocks=['title','heading','body','caption'].map(role=>text({role,font:99}));
    const old={version:1,design:{template:'simple',font:'gothic',line:'normal',size},pages:[{blocks,before:{blocks}},{blocks,locked:true,design:{template:'pop',size:'LL'}}]};
    const d=D.apply(M.normalize(old)),fonts=bs=>bs.map(b=>b.font);
    assert.deepEqual(fonts(d.pages[0].blocks),expected);assert.deepEqual(fonts(d.pages[0].before.blocks),expected);assert.deepEqual(fonts(d.pages[1].blocks),was.LL);
    assert.ok(d.pages[0].blocks.every(b=>!b.level&&!b.role));
    d.design.sizes={h1:90,h2:80,h3:70,h4:60,h5:50};D.apply(d);
    const again=D.apply(M.normalize(JSON.parse(JSON.stringify(d))));
    assert.deepEqual(fonts(again.pages[0].blocks),expected);
    adopt(d,{blocks:[ai(),ai({level:'h1'})]});assert.deepEqual(fonts(d.pages[0].blocks),[70,90]);
    G.revert(d.pages[0]);D.apply(d);assert.deepEqual(fonts(d.pages[0].blocks),expected);
  }
});
test('以前の形式の修正案は段階に直し、範囲外の元の文字は変えない',()=>{
  const a=text({role:'body',text:'範囲外'}),b=text({role:'title',y:200}),fixed=text({role:'title',y:200,text:'直した'});
  const open=mode=>M.normalize({version:1,design:{size:'M'},pages:[{blocks:[a,b],candidate:{mode,blocks:[a,fixed]}}]}).pages[0];
  const range=open('range'),{h1,h3}=D.defaultSizes();
  assert.deepEqual(range.candidate.blocks.map(x=>[x.level,x.font]),[[undefined,20],['h1',h1]]);
  assert.deepEqual(strip(range.candidate.blocks[0]),strip(range.blocks[0]));
  assert.deepEqual(open('all').candidate.blocks.map(x=>[x.level,x.font]),[['h3',h3],['h1',h1]]);
});
test('段階の大きさは全ページと修正案に効き、固定したページと段階のない文字には効かない',()=>{
  const levels=()=>Object.keys(D.levels).map(level=>text({level})),d=withBlocks(...levels(),text({font:31}));
  for(const n of [2,3])d.pages.push({...M.freshPage(n),blocks:levels()});
  d.pages[1].candidate={title:'2',background:'#ffffff',mode:'page',blocks:levels()};
  D.apply(d);D.lock(d,d.pages[2]);const locked=strip(d.pages[2]);
  d.design.sizes={h1:60,h2:50,h3:40,h4:30,h5:20};D.apply(d);
  for(const blocks of [d.pages[0].blocks.slice(0,5),d.pages[1].blocks,d.pages[1].candidate.blocks])assert.deepEqual(blocks.map(b=>b.font),[60,50,40,30,20]);
  assert.equal(d.pages[0].blocks[5].font,31);assert.deepEqual(strip(d.pages[2]),locked);
});
test('AIがどの段階や大きさを返しても、5種類に収まる',()=>{
  const d=withBlocks(text({font:33})),bad=[undefined,null,7,'H1','title','__proto__','h6'].map(level=>ai({level,fontSize:55,font:55}));
  for(const mode of ['page','all']){
    const {candidate}=G.propose({blocks:[...bad,ai({level:'h5'})]},d,0,mode,flat),sizes=Object.values(d.design.sizes);
    assert.ok(candidate.blocks.every(b=>b.level in D.levels&&sizes.includes(b.font)));assert.equal(candidate.blocks.at(-1).level,'h5');
  }
  // 範囲指定で段階が不正なときは、置き換える文字の段階を引き継ぐ。
  const p=withBlocks(text({level:'h4'}),pen([[40,40],[340,40],[340,80],[40,80],[40,41]]));
  assert.equal(G.propose({blocks:[ai({level:'x',replaces:1})]},p,0,'range',flat).candidate.blocks[0].level,'h4');
});
test('設定のない以前の資料は見た目の値が変わらない',()=>{
  const old={version:1,title:'旧',width:794,height:1123,pages:[{title:'1',background:'#abcdef',blocks:[text({font:33,color:'#123456'})]}]};
  const d=D.apply(M.normalize(old));
  assert.deepEqual([d.design.template,d.design.font,d.design.line],['original','original','original']);
  assert.equal(D.lineHeight(d.design),1.18);
  assert.deepEqual([d.pages[0].background,d.pages[0].blocks[0].font,d.pages[0].blocks[0].color],['#abcdef',33,'#123456']);
});
test('デザインの変更は全ページの生成結果に効き、指示と個別設定には効かない',()=>{
  const d=withBlocks(text({level:'h1',colorTone:'accent'}),text({font:31}),text({note:true,font:20}));
  d.pages.push({...M.freshPage(2),blocks:[text({level:'h1',colorTone:'accent'})]});
  Object.assign(d.design,{template:'pop',sizes:{...d.design.sizes,h1:77}});D.apply(d);
  for(const p of d.pages){
    assert.equal(p.background,D.templates.pop.colors.bg);
    assert.deepEqual([p.blocks[0].color,p.blocks[0].font],[D.templates.pop.colors.accent,77]);
  }
  assert.deepEqual(d.pages[0].blocks.slice(1).map(b=>b.font),[31,20]);
});
test('設定、指示、段階、生成前の内容が保存と読込で残る',()=>{
  const d=withBlocks(text({note:true}),text({note:true,done:true}));
  d.design={template:'natural',font:'mincho',line:'wide',sizes:{h1:40,h2:30,h3:20,h4:16,h5:12}};
  adopt(d,{blocks:[ai({level:'h2',fill:'surface'})]});
  d.pages[0].candidate=G.propose({blocks:[ai()]},d,0,'all',flat).candidate;
  d.pages.push(M.freshPage(2));D.lock(d,d.pages[1]);d.design.sizes={...d.design.sizes,h1:50};D.apply(d);
  assert.deepEqual(strip(M.normalize(JSON.parse(JSON.stringify(d)))),strip(d));
});
test('不正な設定と項目は取り込まない',()=>{
  const d=M.normalize({version:1,design:{template:'__proto__',font:'constructor',line:3,size:'XL',sizes:{h1:1}},pages:[{tone:'x',before:{blocks:3},blocks:[text({level:'toString',role:'toString',colorTone:'red'}),{type:'image',src:PNG,note:true}]}]});
  assert.deepEqual(d.design,{template:'original',font:'original',line:'original',sizes:D.defaultSizes()});
  const [p]=d.pages;
  assert.ok(!('tone' in p)&&!('before' in p));
  assert.ok(!('role' in p.blocks[0])&&!('level' in p.blocks[0])&&!('colorTone' in p.blocks[0])&&!('note' in p.blocks[1]));
});
test('AIへ渡すのは完成物と未反映の指示で、画像データは含めない',()=>{
  const ink={...M.fromStroke(Array.from({length:500},(_,i)=>[i,i]),'#ce2545'),note:true};
  const d=withBlocks(text({text:'完成'}),{id:'i',type:'image',src:PNG,x:0,y:0,w:10,h:10},text({note:true,text:'未反映'}),text({note:true,done:true,text:'使用済み'}),ink);
  const r=G.request(d,0,'page'),s=JSON.stringify(r);
  assert.match(s,/完成/);assert.match(s,/未反映/);assert.doesNotMatch(s,/使用済み|base64/);
  assert.deepEqual([r.assetCount,r.blocks[1].asset],[1,1]);
  assert.ok(r.notes[1].points.length<=41);assert.deepEqual(r.notes[1].points.at(-1),[499,499]);
  assert.equal(r.design.levels.h3.size,d.design.sizes.h3);assert.equal(r.design.lineHeight,1.5);
});
test('AIの返答にある不正な値で資料が壊れない',()=>{
  const image={id:'i',type:'image',src:PNG,x:0,y:0,w:10,h:10},d=withBlocks(image);
  const {blocks,dropped}=G.convert({blocks:[null,ai({x:NaN}),ai({text:' '}),ai({x:-50,y:5000,w:9999,color:'red',level:'huge',fill:'url(x)'}),
    ai({type:'asset',asset:9}),ai({type:'asset',asset:1,w:200,h:100}),ai({type:'asset',asset:1})]},d,0);
  assert.equal(blocks.length,2);assert.equal(dropped,0);
  const [t,i]=blocks;
  assert.ok(t.x>=0&&t.x+t.w<=794&&t.y+t.h<=1123);
  assert.deepEqual([t.level,t.colorTone,t.fillTone],['h3','text',undefined]);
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
  adopt(d,{blocks:[ai({text:'新'})]});
  assert.equal(G.pending(d.pages[0]).length,0);assert.equal(G.finished(d.pages[0])[0].text,'新');
  G.revert(d.pages[0]);assert.deepEqual(strip(d.pages[0]),before);
});

const pen=(points,o={})=>({...M.fromStroke(points,'#ce2545'),note:true,...o});
test('囲みに少しでもかかる要素だけを対象にし、開いた線は囲みにしない',()=>{
  const a=text({id:'a',y:100}),b=text({id:'b',y:300}),c=text({id:'c',x:400,y:300});
  const hit=(...notes)=>G.range(withBlocks(a,b,c,...notes),{blocks:[a,b,c,...notes]}).targets.map(t=>t.id);
  assert.deepEqual(hit(pen([[330,330],[380,330],[380,500],[330,500],[330,332]])),['b']);
  assert.deepEqual(hit(pen([[10,110],[600,110],[600,120],[10,120],[10,111]])),['a'],'要素を横切る囲み');
  assert.deepEqual(hit(pen([[60,310],[90,310],[90,320],[60,320],[60,311]])),['b'],'要素の内側の囲み');
  assert.deepEqual(hit(pen([[0,0],[700,0],[700,900],[0,900],[0,5]])),['a','b','c'],'要素を含む囲み');
  assert.deepEqual(hit(pen([[50,110],[500,900]])),[],'矢印などの開いた線');
  assert.deepEqual(hit(pen([[50,110],[200,110],[200,130],[50,130],[50,111]],{done:true})),[],'反映済みの囲み');
  // 斜めの囲みの外接四角形に入っていても、囲みにかからなければ対象にしない。
  assert.deepEqual(hit(pen([[700,360],[720,380],[420,700],[400,680],[698,360]])),[]);
  assert.deepEqual(hit({...text({x:500,y:320,w:80,h:80}),type:'shape',shape:'ellipse',note:true}),['c']);
});
test('範囲指定では、AIが何を返しても対象外の要素と重なり順が変わらない',()=>{
  const back={id:'back',type:'shape',x:0,y:0,w:794,h:200,shape:'rect',fill:'#ff0000'},outside=text({id:'o',y:600,text:'範囲外'}),top=text({id:'top',y:50,x:500,w:200,text:'上'});
  const target=text({id:'t',y:300}),d=withBlocks(back,target,outside,top,pen([[50,310],[200,310],[200,330],[50,330],[50,311]]));
  d.pages[0].background='#abcdef';delete d.pages[0].tone;
  for(const blocks of [[],[ai({replaces:99,x:0,y:600,w:794}),ai({replaces:1,text:'新'}),ai({type:'shape',fill:'accent',w:900,h:900})],[ai({type:'asset',asset:1})]]){
    const {candidate}=G.propose({blocks},d,0,'range',flat),keep=candidate.blocks.filter(b=>['back','o','top'].includes(b.id));
    assert.deepEqual(keep,[back,outside,top]);assert.equal(candidate.background,'#abcdef');
    const {area}=G.range(d,d.pages[0]);
    for(const b of candidate.blocks)if(!keep.includes(b))assert.ok(b.x>=area.x&&b.y>=area.y&&b.x+b.w<=area.x+area.w&&b.y+b.h<=area.y+area.h);
    assert.ok(!candidate.blocks.some(b=>b.id==='t'));
    assert.deepEqual(candidate.blocks.filter(b=>keep.includes(b)||b.id==='back').map(b=>b.id)[0],'back');
  }
});
test('内容の左右の端を共通の余白にそろえ、帯と片側に寄せた配置は動かさない',()=>{
  const shape=(x,w,o={})=>({id:M.id(),type:'shape',x,y:200,w,h:88,shape:'rect',fill:'#ffffff',fillTone:'surface',...o}),t=(x,w)=>text({x,w});
  const ends=bs=>{const b=bs.filter(x=>x.w<794).map(x=>x.type==='text'?[x.x+5,x.x+x.w-5]:[x.x,x.x+x.w]);return [Math.min(...b.map(e=>e[0])),Math.max(...b.map(e=>e[1]))]};
  for(const page of [[shape(0,794),t(80,634)],[t(95,604),shape(100,594),shape(116,88)],[t(60,674),shape(60,674),t(88,618)]])
    assert.deepEqual(ends(G.align(page,794)),[64,730]);
  const band=shape(0,794);assert.equal(G.align([band,t(80,634)],794)[0],band);
  const badge=G.align([shape(100,594),shape(116,88)],794)[1];assert.equal(badge.w,88);
  const half=[t(420,305)];assert.equal(G.align(half,794)[0].x,420);
  assert.equal(D.margin(794),64);
});
test('固定したページは共通デザインを変えても同じで、固定を外すと反映する',()=>{
  const d=withBlocks(text({level:'h3',colorTone:'accent'}));D.apply(d);D.lock(d,d.pages[0]);
  const before=strip(d.pages[0]);Object.assign(d.design,{template:'pop',font:'mincho',line:'wide',sizes:{...d.design.sizes,h1:60,h2:50,h3:44}});D.apply(d);
  assert.deepEqual(strip(d.pages[0]),before);assert.equal(D.of(d,d.pages[0]).font,'gothic');
  assert.deepEqual(strip(M.normalize(JSON.parse(JSON.stringify(d))).pages[0]),before);
  D.unlock(d.pages[0]);D.apply(d);assert.equal(d.pages[0].blocks[0].font,44);
});
