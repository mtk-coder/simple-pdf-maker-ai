// 3色（ベース、メイン、アクセント）から導く1組の色（docs/06-theme.md の3章）。
const test=require('node:test'),assert=require('node:assert/strict');
const H=require('../public/theme.js'),D=require('../public/design.js'),M=require('../public/model.js');
const words=['text','muted','accentText','highlightText'],hex=n=>'#'+n.toString(16).padStart(6,'0');
// 毎回同じ並びになる乱数。
const dice=seed=>()=>(seed=(seed*1103515245+12345)%2147483648)/2147483648,draw=r=>hex(Math.floor(r()*16777216));
const base=()=>({template:'business',font:'gothic',line:'normal',sizes:{h1:28,h2:24,h3:20,h4:16,h5:13}});
const doc=(theme,more={})=>M.normalize({version:1,title:'架空',width:794,height:1123,design:{...base(),...(theme?{theme}:{})},pages:[{title:'一',background:'#ffffff',tone:'bg',blocks:[{type:'text',x:64,y:60,w:600,h:60,text:'本文',font:20,level:'h3',colorTone:'text',color:'#15202d',fill:'transparent'}],...more}]});

test('選んだ3色はそのまま使い、文字の側だけを読める色にする',()=>{
 const r=dice(7);for(let n=0;n<3000;n++){
  const [bg,main,accent]=[draw(r),draw(r),draw(r)],c=H.derive(bg,main,accent);assert.deepEqual([c.bg,c.accent,c.highlight],[bg,main,accent]);
  assert.ok(H.worst(c)>=4.5,`${bg} ${main} ${accent}: ${H.worst(c)}`);for(const [a,b] of [[c.onAccent,c.accent],[c.onHighlight,c.highlight]])assert.ok(H.contrast(a,b)>=4.5,`${a} ${b}`);
  assert.deepEqual(H.derive(bg,main,accent),c,'同じ3色からは、いつも同じ色');
 }
});
test('文字が載りうる色をいくつでも渡せ、その全部の上で読める文字にする',()=>{
 const r=dice(11);let solved=0;
 for(let n=0;n<1500;n++){
  const grounds=Array.from({length:n%7},()=>draw(r)),c=H.derive(draw(r),draw(r),draw(r),grounds),on=[c.bg,c.surface,...grounds];
  // どこかの灰色なら全部の上で読めるとき、必ず届く。届かないときは、worst で分かる。
  const possible=Array.from({length:256},(_,i)=>'#'+i.toString(16).padStart(2,'0').repeat(3)).some(g=>on.every(b=>H.contrast(g,b)>=4.5));
  const least=Math.min(...words.flatMap(k=>on.map(b=>H.contrast(c[k],b))));assert.equal(H.worst(c,grounds),least);if(possible){solved++;assert.ok(least>=4.5,JSON.stringify([c,grounds,least]))}
 }
 assert.ok(solved>200);
 const pale=D.colorsOf({...base(),theme:{bgColor:'#ffffff',mainColor:'#1d4ed8',colorSet:1}},['#9fb8ff','#ffe9a8','#d7f5d0']);for(const g of ['#ffffff','#9fb8ff','#ffe9a8','#d7f5d0'])for(const k of words)assert.ok(H.contrast(pale[k],g)>=4.5,k);
});
test('グラフの色は3色から導き、地との差を3以上に保つ。選んだ色の組があれば、そちらを使う',()=>{
 const r=dice(3);for(let n=0;n<150;n++){const c=H.derive(draw(r),draw(r),draw(r)),s=H.series(c);assert.equal(s.length,6);for(const h of s)for(const g of [c.bg,c.surface])assert.ok(H.contrast(h,g)>=3,`${h} ${g}`)}
 const design={...base(),theme:{mainColor:'#1d4ed8',accentColor:'#c2410c',bgColor:'#ffffff',colorSet:1}},s=D.seriesOf(design);assert.deepEqual(s.slice(0,2),['#1d4ed8','#c2410c']);assert.equal(new Set(s).size,6);
 assert.notDeepEqual(D.seriesOf({...design,theme:{...design.theme,chartColors:'warm'}}),s);assert.deepEqual(D.seriesOf({...design,theme:{...design.theme,chartColors:'warm'}}),D.seriesOf({...base(),theme:{chartColors:'warm'}}));
});
test('意味のある色は、3色を変えても変わらない',()=>{
 const signs=t=>D.signsOf({...base(),theme:t});const [a,b]=[{mainColor:'#1d4ed8',colorSet:1},{mainColor:'#15803d',accentColor:'#aa3366',colorSet:1}].map(signs);assert.deepEqual(a.slice(0,2),b.slice(0,2),'増加と減少。3つ目の合計は、補足の文字の色');
});
test('以前の資料は、開いただけでは導いた色を使わない。3色のどれかを変えたときから使う',()=>{
 for(const theme of [undefined,{mainColor:'#0b6b5d'},{mainColor:'#0b6b5d',accentColor:'#d9480f',bgColor:'#fffdf7'}]){
  const d=doc(theme),again=M.normalize(JSON.parse(JSON.stringify(d))),plain=v=>JSON.parse(JSON.stringify(v,(k,x)=>k==='id'?undefined:x));assert.deepEqual(plain(again),plain(d));assert.equal(d.design.theme?.colorSet,undefined);assert.ok(!('line' in D.colorsOf(d.design)));assert.deepEqual(D.seriesOf(d.design),D.series.slice(0,6));
  H.set(again.design,'font','mincho');H.set(again.design,'margin','wide');assert.equal(again.design.theme.colorSet,undefined,'ほかの設定では変わらない');
  H.set(again.design,'accentColor','#aa3366');assert.equal(again.design.theme.colorSet,1);assert.ok('line' in D.colorsOf(again.design));
  const kept=M.normalize(JSON.parse(JSON.stringify(again)));assert.deepEqual(D.colorsOf(kept.design),D.colorsOf(again.design));
 }
});
test('個別に選んだ色は、3色より優先する',()=>{
 const d=doc(),b=d.pages[0].blocks[0],own={...JSON.parse(JSON.stringify(b)),id:'own',y:200};D.setColor(own,'color','#7a1733');d.pages[0].blocks.push(own);
 H.set(d.design,'mainColor','#15803d');H.set(d.design,'bgColor','#101820');D.apply(d);const [auto,kept]=d.pages[0].blocks;assert.equal(kept.color,'#7a1733');assert.equal(auto.color,D.colorsOf(d.design).text);assert.ok(H.contrast(auto.color,'#101820')>=4.5);assert.equal(d.pages[0].background,'#101820');
});
