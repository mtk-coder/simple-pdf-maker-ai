// デザインの土台。定義のそろい、どんな3色でも読めること、資料への当て方、以前の資料が変わらないこと。
const {test}=require('node:test');
const assert=require('node:assert/strict');
const D=require('../public/design.js'),T=require('../public/theme.js'),N=require('../public/grounds.js'),M=require('../public/model.js'),G=require('../public/generation.js'),V=require('../public/settings.js'),P=require('../public/parts.js');
const sample=require('./design-sample.cjs'),{patterns}=D,ids=Object.keys(D.bases);
const open=(size,design)=>M.normalize(sample(size,design)),three=c=>({bgColor:c.base,mainColor:c.main,accentColor:c.accent});

test('42種の定義が、選択肢、背景の描き方、おすすめの色とそろっている',()=>{
  assert.deepEqual(patterns.bases.map(b=>b.label),['無地','グラデーション','2色分割','額縁','縦ストライプ','横ストライプ','斜めストライプ','ドット','方眼','チェック','波','幾何学','青海波','麻の葉','紙吹雪','黒板','ホワイトボード','ノート','クラフト紙','コルクボード','付箋','水彩','ビジネス','ミニマル','ポップ','手書き','レトロ','高級','サイバー','雑誌','桜','夏の海','紅葉','雪','クリスマス','正月','医療','建築の図面','学校','飲食店のメニュー','不動産','IT']);
  assert.equal(patterns.colors.length,24);assert.equal(new Set(patterns.colors.map(c=>[c.base,c.main,c.accent].join())).size,24);
  const options=V.document.get('template').options;
  for(const b of patterns.bases){
    assert.match(b.id,/^set-[a-z]+$/);assert.equal(options[b.id],'土台・'+b.label);assert.ok(N.ids.includes(b.ground),b.ground);assert.ok(patterns.categories[b.cat]);
    for(const u of b.uses)assert.ok(patterns.uses[u],u);assert.equal(b.colors.length,3);for(const c of b.colors)assert.ok(D.recommended[c],c);
    assert.ok(D.fonts[b.font],b.font);for(const k of ['label','about','guide'])assert.ok(b[k]);assert.ok(b.words.length);
  }
  assert.deepEqual(Object.keys(options).filter(k=>k.startsWith('set-')),ids);for(const c of patterns.colors)assert.ok(patterns.tones[c.tone]);
});

// 文字が載りうる色のうち、いちばん読みにくい差。
function worst(design){
  const c=D.colorsOf(design),under=D.groundsOf(design),base=D.baseOf(design),look=D.cardLook(design,c),all=[];
  for(const on of [c.bg,c.surface,...under,...[0,1,2].map(look.face).filter(T.isHex)])for(const k of ['text','muted','accentText'])all.push(T.contrast(c[k],on));
  if(D.tintOf(design))all.push(T.contrast(c.text,D.tintOf(design)));
  return Math.min(...all,T.contrast(c.onAccent,c.accent),T.contrast(c.onHighlight,c.highlight));
}
test('おすすめの24組と、自由に選んだ3色で、どの土台でも文字が読める',()=>{
  let seed=7;const r=()=>(seed=seed*16807%2147483647)/2147483647,hex=()=>'#'+Array.from({length:3},()=>Math.floor(r()*256).toString(16).padStart(2,'0')).join('');
  const hard=[['#808080','#808080','#808080'],['#000000','#000000','#000000'],['#ffffff','#ffffff','#ffffff'],['#ff0000','#00ff00','#0000ff'],['#7a7a00','#ffe600','#888888']].map(([base,main,accent])=>({base,main,accent}));
  const free=Array.from({length:150},()=>({base:hex(),main:hex(),accent:hex()}));
  for(const id of ids)for(const c of [...patterns.colors,...hard,...free]){const w=worst(D.normalize({template:id,theme:three(c)}));assert.ok(w>=4.5,`${id} ${JSON.stringify(c)} ${w}`)}
});
test('大きく塗った面の上では、文字の色を面に合わせる。自分で選んだ色は変えない',()=>{
  for(const c of patterns.colors){
    const d=open('a4-wide',{template:'set-split',theme:three(c)}),p=d.pages[1],g=D.ground(d,p,p.blocks),b=p.blocks[0],face=D.onFace(g.faces,b);
    assert.ok(face,'見出しは帯の上にある');assert.ok(T.contrast(D.inkOn(d.design,face,b),face.color)>=4.5,c.id);assert.equal(D.headingOf(d,p,b,g.faces),null);
    const own=M.copy(b);own.own={color:'text'};assert.equal(D.inkOn(d.design,face,own),null);
  }
});
test('中身のない所だけに飾りを置き、どの用紙でも紙面からはみ出さない数で描く',()=>{
  for(const size of Object.keys(sample.sizes))for(const id of ids){
    const d=open(size,{template:id});
    for(const p of d.pages){const g=D.ground(d,p,p.blocks);assert.ok(g,id);assert.ok(g.paths.length<=60,`${id} ${g.paths.length}`);assert.ok(!/NaN|undefined|Infinity/.test(JSON.stringify(g)),id);assert.ok(g.paths.reduce((n,q)=>n+q.d.length,0)<64*1024,`${id} 絵が重い`);for(const q of g.paths)assert.match(q.d,/^M[MLHVCQAZmlhvcqaz0-9 .,-]*$/,`${id} PPTXで読める線だけを使う`);assert.deepEqual(JSON.stringify(D.ground(d,p,p.blocks)),JSON.stringify(g),'同じ資料では同じ絵');assert.deepEqual(D.groundHits(d,p),[],`${id} ${size}`)}
  }
  // 中身を枠に重ねると、知らせる。
  const d=open('wide',{template:'set-board'});d.pages[1].blocks[0].y=0;assert.equal(D.groundHits(d,d.pages[1]).length,1);
});
test('土台は、背景をデザインに合わせたページだけに付く。取り込んだページは変わらない',()=>{
  const d=open('a4',{template:'set-board'});delete d.pages[1].tone;d.pages[1].background='#ffeecc';D.apply(d);
  assert.equal(D.ground(d,d.pages[1],[]),null);assert.equal(d.pages[1].background,'#ffeecc');assert.ok(D.ground(d,d.pages[2],[]));assert.equal(d.pages[2].background,D.colorsOf(d.design).bg);
  // 以前のデザインには、背景も、土台の飾りも付かない。
  const old=open('a4',{});assert.equal(D.ground(old,old.pages[1],old.pages[1].blocks),null);assert.equal(D.cardLook(old.design,D.colorsOf(old.design)),null);assert.equal(D.headingStyle(old.design),undefined);assert.deepEqual(D.groundsOf(old.design),[]);assert.equal(D.derives(old.design),false);assert.equal(D.frame(old,old.pages[1]),null);
});
test('資料全体に当てると、飾りと3色がそろい、サイズ、余白、ヘッダーなどは残る。固定したページは変わらない',()=>{
  const d=open('a4',{theme:{headingStyle:'band',corner:'round',shadow:true,chartColors:'warm',margin:'wide',pageNumber:'footerRight',mainColor:'#aa0000'}});d.design.sizes={...d.design.sizes,h1:40};D.lock(d,d.pages[3]);D.setOwn(d,d.pages[2],'template','simple');D.apply(d);
  const locked=M.copy(d.pages[3]),blocks=JSON.stringify(d.pages.map(p=>p.blocks.map(({x,y,w,h,text})=>[x,y,w,h,text])));
  assert.deepEqual(D.madeChanges(d.design),['headingStyle','corner','shadow','chartColors']);
  const c=D.recommended['d-navy'];assert.ok(D.adoptBase(d,{id:'set-grid',colors:c}));D.apply(d);
  assert.deepEqual(d.design.theme,{...three(c),margin:'wide',pageNumber:'footerRight',colorSet:1});assert.deepEqual([d.design.template,d.design.font,d.design.sizes.h1],['set-grid','gothic',40]);
  assert.ok(!d.pages[2].ownDesign);assert.deepEqual(d.pages[3],locked);assert.equal(JSON.stringify(d.pages.map(p=>p.blocks.map(({x,y,w,h,text})=>[x,y,w,h,text]))),blocks);
  // 残すと選べば、変えてあった項目も残る。
  const kept=open('a4',{font:'mincho',theme:{headingStyle:'band',corner:'round'}});D.adoptBase(kept,{id:'set-pop',colors:null,keep:true});assert.deepEqual([kept.design.font,kept.design.theme.headingStyle,kept.design.theme.corner],['mincho','band','round']);
  assert.equal(D.adoptBase(kept,{id:'pop'}),false);
});
test('1ページだけに当てられ、やめると、選ぶ前の背景に戻る',()=>{
  const d=open('a4',{theme:{corner:'round'}});delete d.pages[1].tone;d.pages[1].background='#ffeecc';D.apply(d);const was=M.copy(d);
  assert.ok(D.adoptBase(d,{id:'set-sticky',colors:D.recommended['t-mist'],page:d.pages[1]}));D.apply(d);
  assert.deepEqual(d.design,was.design);assert.deepEqual(d.pages[2],was.pages[2]);assert.equal(D.of(d,d.pages[1]).template,'set-sticky');assert.equal(d.pages[1].background,D.recommended['t-mist'].base);assert.equal(D.cornerOf(D.of(d,d.pages[1])),0);
  const again=M.normalize(JSON.parse(JSON.stringify(d)));assert.deepEqual(again.pages[1].ownDesign,d.pages[1].ownDesign);assert.ok(D.ground(again,again.pages[1],again.pages[1].blocks));
  D.followDocument(d,d.pages[1]);D.apply(d);assert.ok(!d.pages[1].ownDesign);assert.equal(d.pages[1].background,'#ffeecc');assert.ok(!d.pages[1].tone);
});
test('AIの変更案で当てても、画面で選んだときと同じ結果になる',()=>{
  const base=D.bases['set-board'],c=D.recommended[base.colors[0]],values={template:base.id,font:base.font,...three(c)},theme={headingStyle:'band',corner:'round'};
  for(const page of [null,2]){
    const d=open('a4',{theme}),steps=[...Object.entries(values),['headingStyle',null],['corner',null]].map(([key,value])=>({kind:page?'look':'document',...(page?{page}:{}),key,value,track:'design',note:'p1d1',quote:'黒板'}));
    const r=V.apply(d,{steps,tracks:['design'],pages:[1],unable:[],layout:[]});assert.deepEqual(r.failed,[]);
    const mine=M.copy(d);D.adoptBase(mine,{id:base.id,colors:c,page:page&&mine.pages[1]});D.apply(mine);
    assert.deepEqual(D.of(r.doc,r.doc.pages[1]),D.of(mine,mine.pages[1]));assert.deepEqual(r.doc.design,mine.design);assert.ok(r.lines.some(l=>l.to==='土台・黒板'));
    // ブロック配置の系統からは、変えられない。
    const no=V.apply(d,{steps:steps.map(s=>({...s,track:'layout'})),tracks:['layout'],pages:[1],unable:[],layout:[]});assert.equal(no.lines.length,0);assert.equal(no.doc.design.template,'business');
  }
});
test('AIには、土台の説明、使える幅と、飾りをアプリが描くことを渡す',()=>{
  const d=open('a4',{template:'set-geo'}),{design}=G.request(d,1,'page');
  assert.equal(design.base,true);assert.equal(design.template,'幾何学');assert.equal(design.headingInset,D.headingInset.square);assert.ok(design.contentArea.top>0&&design.contentArea.bottom<1123);assert.ok(design.colors.highlight);
  assert.ok(!('base' in G.request(open('a4',{}),1,'page').design));
});
test('合わない明るさのベースでは知らせるが、止めない',()=>{
  const at=(id,c)=>D.baseAdvice(D.normalize({template:id,theme:three(D.recommended[c])}));
  assert.match(at('set-board','w-navy'),/黒板/);assert.equal(at('set-board','d-navy'),'');assert.match(at('set-sticky','d-navy'),/付箋/);assert.equal(at('set-sticky','t-mist'),'');assert.equal(at('set-pop','d-navy'),'');
  // 先頭のおすすめの色では、どの土台でも知らせない。
  for(const b of patterns.bases)for(const c of b.colors)assert.equal(at(b.id,c),'',`${b.id} ${c}`);
});
test('おすすめは3つで、分類が重ならず、目的と読み手で変わる',()=>{
  const of=theme=>{const d=open('a4',{theme});d.title='';return D.recommend(d,d.pages[0])};
  const report=of({purpose:'提案',audience:'経営層'}),class_=of({purpose:'教育',audience:'初心者'});
  for(const r of [report,class_])assert.equal(new Set(r.map(i=>D.bases[i].cat)).size,3);
  assert.ok(report.includes('set-biz'));assert.ok(class_.includes('set-board'));
});
test('季節・行事と業種は、絵、見出し、カードのどれもが、ほかの土台と違う',()=>{
  const added=patterns.bases.filter(b=>['season','trade'].includes(b.cat));assert.deepEqual([added.filter(b=>b.cat==='season').length,added.length],[6,12]);
  for(const k of ['ground','heading','card'])for(const b of added)assert.equal(patterns.bases.filter(x=>x[k]===b[k]).length,1,`${b.id} ${k}`);
});
test('季節、行事、業種の言葉から、合う土台をおすすめする',()=>{
  const first=purpose=>{const d=open('a4',{theme:{purpose}});d.title='';return D.recommend(d,d.pages[0])[0]};
  for(const [words,id] of [['お正月の案内','newyear'],['病院の説明資料','medical'],['入学と花見の案内','sakura'],['夏休みの旅行','beach'],['紅葉の行楽','momiji'],['冬のスキー','snow'],['クリスマスのケーキ','xmas'],['間取りと工事の図面','blueprint'],['学校の保護者会','school'],['レストランのメニュー','menu'],['賃貸マンションの物件','estate'],['クラウドのシステム','it']])assert.equal(first(words),'set-'+id,words);
});
test('カードの見せ方は、選んだ色を優先する',()=>{
  const design=D.normalize({template:'set-sticky'}),c=D.colorsOf(design),look=D.cardLook(design,c),own=D.cardLook(design,{...c,surface:'#abcdef'},{surface:'#abcdef'});
  assert.equal(new Set([0,1,2].map(look.face)).size,3);assert.deepEqual([0,1,2].map(own.face),['#abcdef','#abcdef','#abcdef']);assert.ok(P.labels.cards);
});
