// ブロックごとの色の決まり。保存、テーマとの関係、AIの返答の後。
const test=require('node:test');
const assert=require('node:assert/strict');
const M=require('../public/model.js'),D=require('../public/design.js'),G=require('../public/generation.js'),H=require('../public/theme.js');
const table={columns:[{label:'項目'},{label:'費用'}],rows:[['内装','1200']]};
const text=(extra={})=>({type:'text',x:64,y:100,w:400,h:40,text:'売上の見通し',level:'h3',colorTone:'text',...extra});
const shape=(extra={})=>({type:'shape',shape:'rect',x:64,y:80,w:400,h:90,fillTone:'surface',...extra});
const part=(extra={})=>({type:'part',part:'table',x:64,y:300,w:600,h:120,data:table,...extra});
const open=(blocks,more={})=>D.apply(M.normalize({version:1,design:D.fresh(),pages:[{title:'一',tone:'bg',method:'tools',blocks,...more}]}));
const again=doc=>D.apply(M.normalize(JSON.parse(JSON.stringify(doc)))),bare=b=>({...b,id:''});
const note=value=>({type:'text',note:true,x:10,y:10,w:100,h:30,text:value});
const reply=blocks=>({blocks,missing:[],conflicts:[],unverified:[],unused:[]});
const propose=(doc,blocks,mode='page')=>G.propose(reply(blocks),doc,0,mode,()=>new Map());

test('選んだ色はテーマを変えても保ち、戻すとまたテーマに従う',()=>{
  const doc=open([shape(),text(),text({text:'従う'})]),[box,own,plain]=doc.pages[0].blocks;
  D.setColor(box,'fill','#102030');D.setColor(own,'color','#ffeeaa');D.setColor(own,'fill','#224466');D.setColor(own,'color','#ffeebb');
  assert.deepEqual([box.own,own.own],[{fill:'surface'},{color:'text',fill:'transparent'}]);
  H.set(doc.design,'mainColor','#8a1c5a');doc.design.template='natural';D.apply(doc);
  assert.deepEqual([box.fill,own.color,own.fill],['#102030','#ffeebb','#224466']);assert.equal(plain.color,D.colorsOf(doc.design).text);
  D.resetColors(box,doc.design);D.resetColors(own,doc.design);D.apply(doc);const c=D.colorsOf(doc.design);
  assert.deepEqual([box.fill,box.fillTone,own.color,own.colorTone,own.fill,'own' in own],[c.surface,'surface',c.text,'text','transparent',false]);
});
test('選んだ色は、保存と読込、生成前の控え、修正案で保つ。正しくない値は読まない',()=>{
  const doc=open([shape(),text(),part()]),[box,own,kit]=doc.pages[0].blocks;
  D.setColor(box,'fill','transparent');D.setColor(own,'color','#aa0000');D.setColor(kit,'accent','#aa0000');D.setColor(kit,'surface','transparent');D.setColor(kit,'fill','#fff8e0');
  doc.pages[0].before={title:'一',background:'#ffffff',blocks:M.copy(doc.pages[0].blocks)};doc.pages[0].candidate={title:'一',background:'#ffffff',blocks:M.copy(doc.pages[0].blocks),mode:'page',recolored:['図形']};
  const next=again(doc);for(const side of [next.pages[0],next.pages[0].before,next.pages[0].candidate])assert.deepEqual(side.blocks.map(bare),doc.pages[0].blocks.map(bare));assert.deepEqual(next.pages[0].candidate.recolored,['図形']);
  const bad=open([text({own:{color:'red',fill:5}}),part({colors:{text:'red',fill:'transparent',accent:'#12',other:'#ffffff'}}),part({part:'chart',data:{kind:'bar',categories:['a'],series:[{name:'x',values:[1]}]},colors:{surface:'#ffffff'}}),text({own:null}),part({colors:'x'})]).pages[0].blocks;
  for(const b of bad)assert.ok(!('own' in b)&&!('colors' in b),JSON.stringify(b));
});
test('色を選んでいない資料と以前の資料は、中身も見た目の色も変わらない',()=>{
  const old=M.normalize({version:1,pages:[{blocks:[{type:'shape',x:0,y:0,w:50,h:50,fill:'transparent'},{type:'text',x:0,y:0,w:50,h:50,text:'a',color:'#123456',fill:'#eeeeee'},part()]}]});
  assert.equal(old.pages[0].blocks[0].fill,'#dcecfb','印のない透明は、以前と同じ色で開く');
  const before=JSON.stringify(old);D.apply(old);assert.equal(JSON.stringify(old),before);
  for(const key of Object.keys(D.templates)){const design={...D.fresh(),template:key};assert.equal(D.colorsFor(design,part()),D.colorsOf(design))}
  // 取り込んだ色は「元の色」に戻る。テーマに合わせることもできる。
  const b=old.pages[0].blocks[1];assert.ok(D.isLoose(b));D.setColor(b,'color','#ff0000');assert.ok(!D.isLoose(b));D.resetColors(b,old.design);assert.deepEqual([b.color,'own' in b],['#123456',false]);
  D.followTheme(b,old.pages[0].blocks);assert.deepEqual([b.colorTone,b.fillTone],['text','surface']);
});
test('部品の色は、上に載る文字を読める色にする',()=>{
  const base=D.colorsOf(D.fresh());
  for(const accent of ['#ffe000','#101010','#7a7a7a','#ffffff']){const c=D.colorsFor(D.fresh(),part({colors:{accent}}));assert.equal(c.accent,accent);assert.ok(H.contrast(c.onAccent,accent)>=4.5);assert.ok(H.contrast(c.accentText,base.surface)>=4.5)}
  const dark=D.colorsFor(D.fresh(),part({colors:{text:'#ffffff',fill:'#102030'}}));assert.ok(H.contrast(dark.muted,'#102030')>=4.5);assert.equal(dark.accent,base.accent);
});
test('読みにくい色を知らせる。画像の上と、読める色では知らせない',()=>{
  const doc=open([shape(),text()]),p=doc.pages[0],[box,own]=p.blocks,say=b=>D.colorTrouble(doc,p,p.blocks,b);
  assert.deepEqual([say(box),say(own)],['','']);D.setColor(own,'color','#dddddd');assert.match(say(own),/読みにくく/);assert.match(say(box),/上に載っている文字/);
  D.setColor(box,'fill','#102030');assert.deepEqual([say(box),say(own)],['','']);D.setColor(own,'fill','#ffffff');assert.match(say(own),/読みにくく/);assert.equal(say(box),'');
  const kit=open([part({colors:{text:'#eeeeee'}})]);assert.match(D.colorTrouble(kit,kit.pages[0],kit.pages[0].blocks,kit.pages[0].blocks[0]),/読みにくく/);
  const src='data:image/png;base64,iVBORw0KGgo=',photo=open([{type:'image',x:0,y:0,w:700,h:400,src},text()]);D.setColor(photo.pages[0].blocks[1],'color','#eeeeee');assert.equal(D.colorTrouble(photo,photo.pages[0],photo.pages[0].blocks,photo.pages[0].blocks[1]),'');
});
test('AIの生成の後、中身が同じブロックは色を保ち、作り直したものはテーマの色にして知らせる',()=>{
  const doc=open([shape(),text(),text({y:200,text:'書き換える文'}),part(),note('短くして')]),[box,keep,change,kit]=doc.pages[0].blocks;
  D.setColor(box,'fill','#102030');D.setColor(keep,'color','#ffeeaa');D.setColor(change,'color','#aa0000');D.setColor(kit,'accent','#aa0000');
  const answer=[{type:'shape',shape:'rect',x:66,y:82,w:400,h:90,fill:'surface'},{type:'text',x:64,y:100,w:400,h:40,text:'売上の見通し',level:'h3',color:'text'},{type:'text',x:64,y:125,w:200,h:30,text:'足した文',level:'h4',color:'text'},{type:'text',x:64,y:200,w:400,h:40,text:'短い文',level:'h3',color:'text'},{type:'asset',asset:1,x:64,y:300,w:600,h:120}];
  const made=propose(doc,answer).candidate,find=value=>made.blocks.find(b=>b.text===value);
  assert.equal(made.blocks[0].fill,'#102030');assert.deepEqual(made.blocks[0].own,{fill:'surface'});assert.equal(find('売上の見通し').color,'#ffeeaa');assert.deepEqual(made.blocks.at(-1).colors,{accent:'#aa0000'});
  assert.equal(find('短い文').color,D.colorsOf(doc.design).text);assert.deepEqual(made.recolored,['文字「書き換える文」']);
  assert.ok(H.contrast(find('足した文').color,'#102030')>=4.5,'利用者が選んだ濃い面の上では、読める色にする');
  // 色の指示があれば、文字と図形はAIの色に従う。部品の色はAIが変えられないので残す。
  doc.pages[0].blocks.at(-1).text='見出しを赤くして';const red=propose(doc,answer).candidate;
  assert.equal(red.blocks[0].fill,D.colorsOf(doc.design).surface);assert.equal(red.recolored.length,3);assert.deepEqual(red.blocks.at(-1).colors,{accent:'#aa0000'});
  // 中身の同じ部品を作り直したときは保ち、中身が違えば知らせる。
  doc.pages[0].blocks.at(-1).text='短くして';const fresh=rows=>propose(doc,[{type:'part',part:'table',x:64,y:300,w:600,h:120,data:{...table,rows}}]).candidate;
  assert.deepEqual(fresh(table.rows).blocks[0].colors,{accent:'#aa0000'});const other=fresh([['内装','1300']]);assert.ok(!('colors' in other.blocks[0]));assert.ok(other.recolored.includes('表'));
});
test('範囲指定では、範囲外の色は同じで、対象は中身が同じなら色を保つ。固定したページは生成しない',()=>{
  const circle=(x,y,w,h)=>({type:'shape',note:true,shape:'rect',x,y,w,h}),doc=open([text(),text({y:600,text:'範囲の外'}),circle(40,80,500,90)]),[own,far]=doc.pages[0].blocks;
  D.setColor(own,'color','#aa0000');D.setColor(far,'color','#00aa00');
  const made=propose(doc,[{type:'text',replaces:1,x:64,y:110,w:400,h:40,text:'売上の見通し',level:'h3',color:'text'}],'range').candidate;
  assert.deepEqual(made.blocks.map(b=>b.color),['#aa0000','#00aa00']);assert.ok(!('recolored' in made));
  const locked=open([text()]);D.setColor(locked.pages[0].blocks[0],'color','#aa0000');D.lock(locked,locked.pages[0]);const held=JSON.stringify(locked.pages[0].blocks);locked.design.template='pop';D.apply(locked);assert.equal(JSON.stringify(locked.pages[0].blocks),held);
});
test('色の項目のキーは、公開後に変えない',()=>{
  assert.deepEqual(Object.fromEntries(Object.entries(D.blockColors).map(([k,v])=>[k,v.map(f=>f.key)])),{text:['color','fill'],shape:['fill'],ink:['color']});assert.deepEqual(D.partColors.map(f=>f.key),['text','fill','surface','accent']);
});
