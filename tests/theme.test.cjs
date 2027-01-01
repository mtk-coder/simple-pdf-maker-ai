const {test}=require('node:test');
const assert=require('node:assert/strict');
const T=require('../public/theme.js'),D=require('../public/design.js'),M=require('../public/model.js'),G=require('../public/generation.js');

const PNG='data:image/png;base64,iVBORw0KGgo=';
const doc=(theme,pages=[{}],more={})=>M.normalize({version:1,title:'架空の資料',width:794,height:1123,...more,design:{template:'business',font:'gothic',line:'normal',sizes:D.defaultSizes(),...(theme?{theme}:{})},pages:pages.map(p=>({tone:'bg',blocks:[],...p}))});
const ai=o=>({type:'text',x:64,y:200,w:600,h:60,text:'文',level:'h3',bold:false,color:'text',fill:'none',shape:'rect',asset:0,replaces:0,...o});
const words=f=>f.items.map(i=>i.text??i.kind);

test('設定のない資料には何も足さず、AIへ渡す内容も変わらない',()=>{
  const d=doc();assert.ok(!('theme' in d.design)&&!('assets' in d));assert.ok(!('theme' in M.fresh().design));
  assert.deepEqual(Object.keys(G.request(d,0,'page').design),['template','guide','colors','font','lineHeight','margin','levels']);
  assert.deepEqual(G.request(d,0,'page').design.colors,D.templates.business.colors);assert.equal(D.colorsOf(d.design),D.templates.business.colors);
  assert.equal(D.frame(d,d.pages[0]),null);D.lock(d,d.pages[0]);assert.ok(!('frame' in d.pages[0]));
});
test('正しい値だけを残し、空にすると設定ごと消える',()=>{
  const good={mainColor:'#123456',logoPages:'cover',dateText:'2027-04',frameOnCover:true,audience:'社内',tone:'plain'};
  assert.deepEqual(doc({...good,bgColor:'red',tone:'plain',amount:'huge',audience:'社内',purpose:'あ'.repeat(61),labelText:3,unknown:1,logoPosition:'__proto__'}).design.theme,good);
  assert.ok(!('theme' in doc({dateText:'2027-02-30',formality:null,frameOnCover:false}).design));
  const design=D.fresh();T.set(design,'tone','short');assert.deepEqual(design.theme,{tone:'short'});T.set(design,'tone');assert.ok(!('theme' in design));
});
test('どんな色を選んでも、文字と面の組み合わせは読める',()=>{
  const samples=['#ffffff','#000000','#808080','#ffe600','#17456e','#ff0000','#00ffcc','#1e1e2e','#7a7a00','#c0c0ff'];
  for(const {colors:base} of Object.values(D.templates))if(base)for(const mainColor of [undefined,...samples])for(const bgColor of [undefined,...samples])for(const accentColor of [undefined,'#ffd400','#3355ff']){
    const c=T.colors(base,{mainColor,bgColor,accentColor});if(c===base)continue;
    for(const [f,b] of [['text','bg'],['text','surface'],['muted','bg'],['muted','surface'],['accentText','bg'],['accentText','surface'],['highlightText','bg'],['onAccent','accent'],['onHighlight','highlight']])
      assert.ok(T.contrast(c[f],c[b])>=4.5,`${f}/${b} ${JSON.stringify({mainColor,bgColor,accentColor,c})}`);
  }
  assert.deepEqual(T.colorWarnings(T.colors(D.templates.business.colors,{mainColor:'#ffe600'})),['メイン']);
  assert.deepEqual(T.colorWarnings(T.colors(D.templates.business.colors,{mainColor:'#17456e'})),[]);
});
test('色は全ページと修正案にすぐ効き、固定したページと個別の色には効かない',()=>{
  const blocks=[{type:'text',text:'a',level:'h1',colorTone:'accent'},{type:'shape',fillTone:'accent'},{type:'text',text:'b',color:'#123123'}];
  const d=doc(null,[{blocks},{blocks,candidate:{blocks,tone:'bg',mode:'page'}},{blocks},{blocks,tone:undefined,background:'#abcdef'}]);D.apply(d);D.lock(d,d.pages[2]);const locked=M.copy(d.pages[2]);
  T.set(d.design,'mainColor','#ffe600');T.set(d.design,'bgColor','#fffff0');D.apply(d);const c=D.colorsOf(d.design);
  for(const side of [d.pages[0],d.pages[1],d.pages[1].candidate]){assert.deepEqual(side.blocks.map(b=>b.color??b.fill),[c.accentText,'#ffe600','#123123']);assert.equal(side.background,'#fffff0')}
  assert.deepEqual(d.pages[2],locked);assert.equal(d.pages[3].background,'#abcdef');
  delete d.design.theme;D.apply(d);assert.equal(d.pages[0].blocks[0].color,D.templates.business.colors.accent);
});
test('アクセントの色は、選んだ資料だけでAIが使える',()=>{
  const reply={blocks:[ai({type:'shape',fill:'highlight',h:100}),ai({y:210,color:'text'}),ai({y:400,color:'highlight'})]};
  const look=d=>G.propose(reply,d,0,'page',b=>new Map(b.map(x=>[x.id,0]))).candidate.blocks.map(b=>b.fillTone??b.colorTone);
  assert.deepEqual(look(doc({accentColor:'#ffd400'})),['highlight','onHighlight','highlight']);assert.deepEqual(look(doc()),['text','text']);
  const colors=G.request(doc({accentColor:'#ffd400'}),0,'page').design.colors;assert.deepEqual([colors.highlight,colors.onHighlight],['#ffd400','#1b2634']);assert.ok(!('accentText' in colors));
  assert.ok(!('highlight' in G.request(doc({mainColor:'#ffd400'}),0,'page').design.colors));
  // 色の設定を消しても、使っていた要素はメインの色で残る。
  const d=doc(null,[{blocks:[{type:'text',text:'a',colorTone:'highlight'},{type:'shape',fillTone:'highlight'}]}]);D.apply(d);assert.deepEqual(d.pages[0].blocks.map(b=>b.color??b.fill),['#17456e','#17456e']);
});
test('ヘッダーとフッターは、位置、表紙、番号、資料名に従う',()=>{
  const theme={pageNumber:'footerRight',docTitle:'headerLeft',companyText:'架空商店',dateText:'2027-04-01',labelText:'社外秘',label:'footerRight'};
  const d=doc(theme,[{},{},{}]),[cover,two]=[D.frame(d,d.pages[0]),D.frame(d,d.pages[1])];
  assert.equal(cover,null);assert.deepEqual(words(two),['架空の資料','2027年4月1日','架空商店','社外秘　2']);assert.ok(two.fits&&two.top>30&&two.bottom>30);
  for(const i of two.items)assert.ok(i.x>=64&&i.x+i.w<=730&&i.y>=0&&i.y+i.h<=1123);
  d.design.theme.frameOnCover=true;assert.equal(D.frame(d,d.pages[0]).items.at(-1).text,'社外秘　1');delete d.design.theme.frameOnCover;
  // 種類が表紙のページがあれば、そこだけが表紙になる。
  d.pages[1].slideType='structure.cover';assert.deepEqual(d.pages.map((p,i)=>D.isCover(d,i)),[false,true,false]);
  const single=doc({pageNumber:'footerLeft'},[{slideType:'chart.bar'}]);assert.deepEqual(words(D.frame(single,single.pages[0])),['1']);
  const long=doc({companyText:'とても長い会社の名前'.repeat(5),company:'headerCenter',docTitle:'headerLeft'},[{},{}],{title:'長い資料の名前'.repeat(8)});assert.equal(D.frame(long,long.pages[1]).fits,false);
});
test('固定したページは、資料名と表紙の扱いを保ち、ページ番号だけが変わる',()=>{
  const d=doc({pageNumber:'footerRight',docTitle:'headerLeft'},[{slideType:'structure.cover'},{},{}]),p=d.pages[1];D.lock(d,p);
  d.title='新しい名前';d.design.theme.docTitle='headerRight';d.pages.splice(1,0,M.copy(d.pages[2]));
  const again=M.normalize(M.copy(d));assert.deepEqual(words(D.frame(again,again.pages[2])),['架空の資料','3']);assert.equal(D.frame(again,again.pages[2]).items[0].align,'left');
  D.unlock(again.pages[2]);assert.deepEqual(words(D.frame(again,again.pages[2])),['新しい名前','3']);
  const first=doc({pageNumber:'footerRight'},[{},{}]);D.lock(first,first.pages[0]);first.pages.reverse();assert.equal(D.frame(first,first.pages[1]),null);
});
test('ロゴは資料に1つだけ置き、縦横比を保ち、固定したページとも分け合う',()=>{
  const theme={logo:{id:'logo-a',ratio:2},logoPages:'cover'},d=doc(theme,[{},{}],{assets:{'logo-a':PNG,'logo-old':PNG}});
  assert.deepEqual(Object.keys(d.assets),['logo-a']);const {items:[logo]}=D.frame(d,d.pages[0]);assert.deepEqual([logo.w,logo.h,logo.x+logo.w],[72,36,730]);assert.equal(D.frame(d,d.pages[1]),null);
  D.lock(d,d.pages[0]);T.set(d.design,'logo');assert.deepEqual(Object.keys(M.withAssets(d,d.assets).assets),['logo-a']);assert.ok(!JSON.stringify(d.pages).includes('base64'));
  D.unlock(d.pages[0]);assert.ok(!('assets' in M.withAssets(d,d.assets)));
  assert.ok(!('theme' in doc({logo:{id:'logo-a',ratio:2}}).design));
  assert.throws(()=>doc({logo:{id:'logo-a',ratio:2}},[{}],{assets:{'logo-a':'https://example.com/a.png'}}),/ロゴの画像/);
});
test('重なりは文字、画像、部分的な面だけを数え、AIには使える範囲を渡す',()=>{
  const d=doc({pageNumber:'footerRight',docTitle:'headerLeft'},[{},{blocks:[{type:'shape',x:0,y:0,w:794,h:200,fillTone:'accent'},{type:'text',text:'重なる',x:64,y:20,w:300,h:60},{type:'text',text:'離れる',x:64,y:300,w:300,h:60},{type:'shape',x:60,y:35,w:30,h:30}]}]);
  assert.deepEqual(D.frameHits(d,d.pages[1]).map(b=>b.text??b.type),['重なる','shape']);
  const r=G.request(d,1,'page').design;assert.deepEqual(r.theme,{drawnByApp:['架空の資料','2']});assert.ok(r.contentArea.top>=50&&r.contentArea.bottom<=1073);
  // 広げた文章が、フッターまで伸びない。
  const tall=G.propose({blocks:[ai({y:900,h:100}),ai({y:1010,h:50})]},d,1,'page',b=>new Map(b.map((x,i)=>[x.id,i?0:150]))).candidate.blocks;assert.deepEqual(tall.map(b=>b.y),[900,1010]);
});
test('文章の設定は、名前の付いた構造でAIへ渡す',()=>{
  const r=G.request(doc({audience:'初心者',purpose:'説明',tone:'short',amount:'less',formality:'formal'}),0,'all').design;
  assert.deepEqual(r.theme,{writing:{audience:'初心者',purpose:'説明',tone:'体言止め',amount:'少なめ（発表用）',formality:'かたい'}});assert.ok(!('contentArea' in r));
});
test('公開した設定のキーと選択肢は、消えたり変わったりしない',()=>{
  const published=require('./published-theme.json');
  for(const [key,ids] of Object.entries(published)){const f=T.field(key);assert.ok(f,key);for(const id of ids)assert.ok(f.options.some(o=>o.id===id),`${key}.${id}`)}
  assert.deepEqual(T.fields.map(f=>f.key).filter(k=>!(k in published)),[],'足した項目は published-theme.json にも足す');
});
