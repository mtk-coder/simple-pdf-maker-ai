// 手描きペンの線のならし方、保存、AIとの受け渡し。画面には依存しない。
const test=require('node:test'),assert=require('node:assert/strict');
const M=require('../public/model.js'),G=require('../public/generation.js'),S=require('../public/shapes.js');
const strip=v=>JSON.parse(JSON.stringify(v,(k,x)=>k==='id'?undefined:x));
function random(seed){let s=seed;return ()=>{s=(s*1664525+1013904223)%4294967296;return s/4294967296-.5}}
const walk=(p,step=1.2)=>p.slice(1).flatMap((b,i)=>{const a=p[i],n=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/step));return Array.from({length:n},(_,k)=>[a[0]+(b[0]-a[0])*k/n,a[1]+(b[1]-a[1])*k/n])}).concat([p.at(-1)]);
const away=(p,line)=>Math.min(...line.slice(1).map((b,i)=>{const a=line[i],dx=b[0]-a[0],dy=b[1]-a[1],d=dx*dx+dy*dy,t=d?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/d)):0;return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy)}));
// SVG の線を、細かい点に直す。
function follow(d){
  const out=[];let at;
  for(const [,k,rest] of d.matchAll(/([MLC])([^MLC]*)/g)){const v=rest.trim().split(/\s+/).map(Number);assert.ok(v.every(Number.isFinite),d);
    if(k!=='C'){at=v;out.push(v);continue}
    const [a,b,c,e,x,y]=v,[p,q]=at;for(let i=1;i<=10;i++){const t=i/10,u=1-t;out.push([u**3*p+3*u*u*t*a+3*u*t*t*c+t**3*x,u**3*q+3*u*u*t*b+3*u*t*t*e+t**3*y])}at=[x,y];
  }
  return out;
}
const bend=p=>{let n=0;for(let i=1;i<p.length-1;i++){const a=Math.atan2(p[i][1]-p[i-1][1],p[i][0]-p[i-1][0]),b=Math.atan2(p[i+1][1]-p[i][1],p[i+1][0]-p[i][0]);n+=Math.abs(Math.atan2(Math.sin(b-a),Math.cos(b-a)))}return n};
const text=(more={})=>({type:'text',x:64,y:60,w:300,h:60,text:'本文',font:20,color:'#1b2634',fill:'transparent',bold:false,level:'h3',colorTone:'text',...more});
const hand=(strokes,more={})=>({...M.fromHand(strokes,'#1b2634',4),colorTone:'text',...more});
const note=value=>({type:'text',note:true,x:400,y:700,w:200,h:40,text:value,font:20,color:'#7a1733',fill:'transparent'});
const open=(blocks,more={})=>M.normalize({version:1,design:M.fresh().design,pages:[{blocks,...more}]});
const heights=blocks=>new Map(blocks.map(b=>[b.id,b.h]));
const ai=(more={})=>({type:'text',x:64,y:60,w:300,h:60,text:'新しい本文',level:'h3',bold:false,color:'text',fill:'none',shape:'rect',asset:0,replaces:0,...more});
const SIGN=[walk([[450,300],[480,260],[500,320],[530,270]]),[[560,300]],walk([[545,280],[548,310]])];

test('揺れはならすが、形、角、小さい字は変えない。点の数は減る',()=>{
  const shapes={字の角:[[0,0],[0,100],[70,100]],M:[[0,100],[10,0],[50,70],[90,0],[100,100]],小さい字:[[0,0],[5,0],[1,8],[7,8]],波:Array.from({length:60},(_,i)=>[i*5,40*Math.sin(i/4)]),小さい丸:Array.from({length:30},(_,i)=>[5*Math.cos(i/4.7),5*Math.sin(i/4.7)])};
  for(const [name,corners] of Object.entries(shapes))for(let seed=1;seed<9;seed++){
    const r=random(seed*97),raw=walk(corners).map(p=>p.map(v=>v+r())),made=S.steady(raw),seen=follow(S.curve(made));
    assert.ok(seen.every(p=>away(p,raw)<1.3),name+'が膨らんだ');assert.ok(raw.every(p=>away(p,seen)<1.3),name+'が欠けた');
    assert.deepEqual([made[0],made.at(-1)],[raw[0],raw.at(-1)]);assert.ok(made.length<raw.length,name);if(name==='波')assert.ok(bend(seen)<bend(raw)*.4&&made.length<raw.length/3,'揺れが残った');
  }
  // 速く書いて点がまばらな線は、点を通る曲線になる。
  const fast=Array.from({length:12},(_,i)=>[i*25,60*Math.sin(i/1.5)]);assert.deepEqual(S.steady(fast),fast);assert.match(S.curve(fast),/C/);
});
test('点と短い線は消えず、とても長い線でも止まらない',()=>{
  assert.deepEqual(S.steady([[3,4]]),[[3,4]]);assert.equal(S.curve([[3,4]]),'M3 4L3 4');assert.equal(S.steady([[3,4],[3,4],[4,4]]).length,2);assert.deepEqual(S.steady([[1,1],[1,1]]),[[1,1]]);
  const from=Date.now(),long=S.steady(Array.from({length:30000},(_,i)=>[400+300*Math.sin(i/91),500+300*Math.cos(i/57)]));assert.ok(long.length<9000&&Date.now()-from<3000);
});
test('手描きの印、線の区切り、点は保存で変わらず、指示の絵には付かない。枠は太い線も含む',()=>{
  const b=hand(SIGN),d=open([b,hand([[[9,9]]])]);assert.deepEqual(strip(d.pages[0].blocks[0]),strip(b));assert.deepEqual(strip(M.normalize(M.copy(d))),strip(d));
  assert.equal(d.pages[0].blocks[1].points.length,1);for(const more of [{note:true},{hand:'x'}])assert.ok(!('hand' in open([{...b,...more}]).pages[0].blocks[0]));
  const back=M.strokesOf(b);assert.deepEqual(back.map(s=>s.length),SIGN.map(s=>s.length));back.flat().forEach((p,i)=>assert.ok(Math.hypot(p[0]-SIGN.flat()[i][0],p[1]-SIGN.flat()[i][1])<.02));
  const thick=M.fromHand([[[100,100],[200,100]]],'#000000',20);assert.ok(thick.x<=90&&thick.y<=90&&thick.h>=20);
  // 1点は18文字ほど。上限まで書いても、1つのまとまりは60KBに収まる。
  const full=hand([Array.from({length:M.limits.points},(_,i)=>[i*.3,500+300*Math.sin(i/9)])]);assert.ok(JSON.stringify(full).length<60000);assert.equal(open([full]).pages[0].blocks[0].points.length,M.limits.points);
});
test('AIには、手描きの場所、形、重ねて書いたものかを伝える。図形に整えたものは、図形として伝える',()=>{
  const line=hand([walk([[70,112],[200,114]])]),many=hand(Array.from({length:150},(_,i)=>walk([[400+i%15*20,400+Math.floor(i/15)*20],[412+i%15*20,412+Math.floor(i/15)*20]])));
  const sent=(blocks,mode='page',more={})=>G.request(open(blocks,more),0,mode).blocks.filter(b=>b.type==='asset');
  for(const [mode,more] of [['page',{}],['all',{method:'tools'}],['page',{slideType:'message.bullets'}]]){
    const [sign,under]=sent([text(),hand(SIGN),line],mode,more);assert.deepEqual([sign.kind,sign.hand,sign.over,sign.keep,sign.form],['手描き',true,undefined,true,undefined]);assert.equal(sign.strokes.length,3);assert.deepEqual(sign.strokes[1],[[560,300]]);assert.equal(under.over,true);
  }
  const [big]=sent([many]);assert.ok(big.strokes.length<=12&&big.strokes.flat().length<=60);
  assert.equal(sent([text(),hand(SIGN),note('サインを大きくして')])[0].keep,undefined);assert.equal(sent([text(),hand(SIGN),note('本文を短く')])[0].keep,true);
  // 大きさの指示を、もう設定で反映していれば、手描きの大きさは変えさせない。文字にある「大きく」だけでは止めない。
  const both=open([text(),hand(SIGN),note('本文を大きくして、短くまとめて')]),kept=applied=>G.request(both,0,'page',undefined,applied).blocks.find(b=>b.hand).keep;assert.deepEqual([kept(),kept(['資料全体の文字サイズ（本文）：20 → 22']),kept(['資料全体の資料名：「大きさ」'])],[undefined,true,undefined]);
  const tidy=sent([hand([walk([[450,300],[600,300]])],{form:'line'})])[0];assert.deepEqual([tidy.form,tidy.hand,tidy.strokes],['線',undefined,undefined]);
});
test('生成しても、手描きは中身も大きさも変わらず、いちばん前に残る。消えるのは指示したときだけ',()=>{
  const b=hand(SIGN,{look:{clear:40},stroke:12}),run=(blocks,result,mode='page',more={})=>G.propose(result,open(blocks,more),0,mode,heights),inked=r=>r.candidate.blocks.filter(q=>q.type==='ink'),was=strip(open([b]).pages[0].blocks[0]);
  for(const more of [{},{method:'tools'}]){
    // 返答から漏れても、面を後から置かれても、縦横比の違う枠を返されても残る。
    assert.deepEqual(strip(inked(run([text(),b],{blocks:[ai()]},'page',more))),[was]);
    const r=run([text(),b],{blocks:[ai({type:'asset',asset:1,x:500,y:600,w:200,h:200}),ai(),ai({type:'shape',fill:'surface',x:0,y:0,w:794,h:1123})]},'page',more),q=inked(r)[0];
    assert.equal(r.candidate.blocks.at(-1),q);assert.deepEqual(strip({...q,x:0,y:0}),{...was,x:0,y:0});assert.ok(Math.abs(q.x+q.w/2-600)<=1&&Math.abs(q.y+q.h/2-700)<=1);assert.ok(!r.covered);
    const same=inked(run([text(),b],{blocks:[ai(),ai({type:'asset',asset:1,...Object.fromEntries(['x','y','w','h'].map(k=>[k,Math.round(b[k])]))})]},'page',more));assert.deepEqual(strip(same),[was]);
    // 紙面の端からはみ出さない。大きくする指示では、縦横比を保つ。
    const edge=inked(run([text(),b],{blocks:[ai(),ai({type:'asset',asset:1,x:780,y:1110,w:10,h:10})]},'page',more))[0];assert.ok(edge.x+edge.w<=794&&edge.y+edge.h<=1123&&edge.w===b.w);
    const grown=inked(run([text(),b,note('サインを大きくして')],{blocks:[ai(),ai({type:'asset',asset:1,x:100,y:500,w:b.w*2,h:b.h*3})]},'page',more))[0];assert.ok(Math.abs(grown.w-b.w*2)<1&&Math.abs(grown.h-b.h*2)<1);assert.deepEqual(grown.points,was.points);
    const applied=G.propose({blocks:[ai(),ai({type:'asset',asset:1,x:100,y:500,w:b.w*2,h:b.h*3})]},open([text(),b,note('本文を大きく、短く')],more),0,'page',heights,['資料全体の文字サイズ（本文）：20 → 22']);assert.deepEqual([inked(applied)[0].w,inked(applied)[0].h],[b.w,b.h]);
    assert.deepEqual(inked(run([text(),b,note('サインを消して')],{blocks:[ai()],removed:[1]},'page',more)),[]);assert.equal(inked(run([text(),b],{blocks:[ai()],removed:[1]},'page',more)).length,1);
  }
  // 文字の枠が新しく重なったら知らせる。もともと重ねてあった下線は知らせない。
  assert.ok(run([text(),b],{blocks:[ai({x:420,y:260,w:200,h:60})]}).covered);
  const line=hand([walk([[70,112],[200,114]])]),marked=run([text(),line],{blocks:[ai()]});assert.ok(!marked.covered);assert.equal(marked.candidate.blocks.at(-1).type,'ink');
  // 文字の後ろに回した蛍光ペンは、後ろのまま。
  const low=run([line,text()],{blocks:[ai({type:'shape',fill:'surface'}),ai(),ai({type:'asset',asset:1,x:66,y:108,w:138,h:10})]}).candidate.blocks.map(q=>q.type);assert.deepEqual(low,['shape','ink','text']);
  // 範囲指定。対象でも対象外でも残り、重なり順も同じ。
  const loop={...M.fromStrokes([walk([[50,50],[380,50],[380,130],[50,130],[50,52]])],'#ce2545'),note:true},part=run([text(),line,b,loop,note('短く')],{blocks:[ai({text:'短い',replaces:1})]},'range').candidate.blocks;
  assert.deepEqual(part.map(q=>q.type),['text','ink','ink']);assert.deepEqual(strip(part.slice(1)),strip(open([line,b]).pages[0].blocks));
});
