// 絵の説明と線のまとまり、図形ペンの図形の保存と、AIとの受け渡し。画面には依存しない。
const test=require('node:test'),assert=require('node:assert/strict');
const M=require('../public/model.js'),G=require('../public/generation.js'),D=require('../public/design.js');
const L=require('../public/look.js'),S=require('../public/shapes.js');
const strip=v=>JSON.parse(JSON.stringify(v,(k,x)=>k==='id'?undefined:x));
const text=(more={})=>({id:M.id(),type:'text',x:64,y:60,w:300,h:60,text:'本文',font:20,color:'#1b2634',fill:'transparent',bold:false,level:'h3',colorTone:'text',...more});
const pen=(strokes,more={})=>({...M.fromStrokes(strokes,'#ce2545'),note:true,...more});
const shape=(strokes,more={})=>({...M.fromDrawing(strokes,'#17456e'),colorTone:'accent',...more});
const walk=p=>p.slice(1).flatMap((b,i)=>Array.from({length:10},(_,k)=>[p[i][0]+(b[0]-p[i][0])*k/10,p[i][1]+(b[1]-p[i][1])*k/10])).concat([p.at(-1)]);
const ARROW=[walk([[400,300],[600,300]]),walk([[575,280],[600,300],[575,320]])],LOOP=walk([[50,50],[380,50],[380,130],[50,130],[50,52]]);
const open=(blocks,more={})=>M.normalize({version:1,design:M.fresh().design,pages:[{blocks,...more}]});
const heights=blocks=>new Map(blocks.map(b=>[b.id,b.h]));
const ai=(more={})=>({type:'text',x:64,y:60,w:300,h:60,text:'新しい本文',level:'h3',bold:false,color:'text',fill:'none',shape:'rect',asset:0,replaces:0,...more});

test('説明、線の区切り、図形の形は、保存し直しても同じ。古い資料には何も足さない',()=>{
  const blocks=[text(),pen(ARROW,{description:'ここに\n矢印'}),{id:'s',type:'shape',note:true,x:1,y:2,w:30,h:40,shape:'rect',fill:'#dcecfb',description:'ロゴ'},shape(ARROW),shape([LOOP],{asDrawn:true,own:{color:'accent'},colorTone:undefined}),shape([walk([[0,0],[80,0]])])];
  const d=open(blocks);assert.deepEqual(strip(d.pages[0].blocks),strip(blocks));assert.deepEqual(strip(M.normalize(M.copy(d))),strip(d));
  const old={type:'ink',x:1,y:2,w:30,h:40,points:[[0,0],[1,1]],color:'#ce2545',stroke:4};
  for(const more of [{},{note:true},{note:true,done:true}])assert.deepEqual(strip(open([{...old,...more}]).pages[0].blocks[0]),{...old,...more});
});
test('壊れた区切りと長すぎる説明は場所を付けて断り、知らない形と、指示でないものの説明は取り込まない',()=>{
  const ink=more=>({type:'ink',points:[[0,0],[.5,0],[1,1]],...more}),first=s=>open([s]).pages[0].blocks[0];
  for(const starts of [[0],[3],[2,1],[1.5],'1',[1,1]])assert.throws(()=>first(ink({starts})),/1ページ目の1番目のブロック：手描きの線の区切り/);
  assert.throws(()=>first(ink({note:true,description:'あ'.repeat(M.limits.description+1)})),/説明は1000文字まで/);assert.throws(()=>first(ink({note:true,description:5})),/説明は文字列/);
  for(const more of [{form:'star'},{form:'constructor'},{description:'x'},{note:true,form:'rect',corners:[[0,0],[1,1]]},{note:true,description:'  '},{starts:[]}]){const b=first(ink(more));for(const k of ['form','corners','description','starts'])assert.ok(!(k in b),JSON.stringify(more))}
  for(const corners of [[[0,0]],[[0,0],[1,'x']],'x'])assert.ok(!first(ink({form:'line',corners})).corners);assert.deepEqual(first(ink({form:'line',corners:[[0,0],[9,1]]})).corners,[[0,0],[1,1]]);
});
test('描いた線は、見分けても元のまま残る。正方形に近い四角は正方形にそろえる',()=>{
  const b=shape([walk([[100,100],[200,100],[200,194],[100,194],[100,102]])]);assert.equal(b.form,'rect');assert.equal(b.w,b.h);
  const back=M.strokesOf(b)[0];assert.ok(Math.abs(back[0][0]-100)<.01&&Math.abs(back[0][1]-100)<.01);assert.deepEqual(M.strokesOf(shape(ARROW)).map(s=>s.length),ARROW.map(s=>s.length));
});
test('説明と何本かの線は、どの生成の方法でも、位置と形と一緒にAIへ渡る',()=>{
  const blocks=[text(),pen(ARROW,{description:'右向きの矢印'}),pen([LOOP]),{type:'shape',note:true,x:400,y:500,w:90,h:80,shape:'round',description:'ロゴを置く場所'},pen(ARROW,{description:'済んだ',done:true})];
  for(const [mode,more] of [['page',{}],['all',{}],['range',{}],['page',{method:'tools'}],['all',{slideType:'message.bullets'}]]){
    const {notes}=G.request(open(blocks,more),0,mode),[arrow,loop,frame]=notes;assert.equal(notes.length,3);
    assert.equal(arrow.description,'右向きの矢印');assert.equal(arrow.strokes.length,2);assert.deepEqual([arrow.strokes[0][0],arrow.strokes[0].at(-1),arrow.strokes[1].at(-1)],[[400,300],[600,300],[575,320]]);assert.ok(!arrow.points);
    assert.ok(loop.points&&!loop.strokes&&!('description' in loop));assert.deepEqual(frame,{kind:'shape',x:400,y:500,w:90,h:80,shape:'round',description:'ロゴを置く場所'});
  }
});
test('囲みは、何本かの線の絵でも1本ずつ見る。図形ペンの図形は囲みにならない',()=>{
  const hit=(...b)=>{const d=open([text(),...b]);return G.range(d,d.pages[0])};
  assert.equal(hit(pen([LOOP,...ARROW])).targets.length,1);assert.equal(hit(pen([LOOP,...ARROW])).outlines,1);assert.equal(hit(pen(ARROW)).outlines,0);assert.equal(hit(shape([LOOP])).outlines,0);
});
test('図形ペンの図形は、形と向きを添えた完成物としてAIへ渡る。画像の代わりにはならない',()=>{
  const d=open([text(),shape(ARROW),shape([LOOP],{asDrawn:true})]),assets=G.request(d,0,'page').blocks.filter(b=>b.type==='asset');
  assert.deepEqual(assets.map(b=>[b.asset,b.kind,b.form,b.direction]),[[1,'手描き','矢印','右'],[2,'手描き',undefined,undefined]]);
  const plan=more=>G.shortage(open([more],{slideType:'visual.floor-plan'}).pages[0]);assert.match(plan(shape(ARROW))??'',/画像が必要/);assert.equal(plan(shape(ARROW,{asDrawn:true})),null);
});
test('返答から漏れた図形は元の場所に残り、指示があるときに限って消せる',()=>{
  const arrow=shape(ARROW),note={type:'text',note:true,x:400,y:700,w:200,h:40,text:'矢印を消して',font:20,color:'#7a1733',fill:'transparent'};
  const run=(blocks,result,mode='page')=>{const d=open(blocks);return G.propose(result,d,0,mode,heights)},inked=r=>r.candidate.blocks.filter(b=>b.type==='ink');
  const same=b=>assert.deepEqual(strip(b),strip(open([arrow]).pages[0].blocks[0]));
  for(const removed of [undefined,[],[7],'1'])same(inked(run([text(),arrow,note],{blocks:[ai()],removed}))[0]);
  const gone=run([text(),arrow,note],{blocks:[ai()],removed:[1]});assert.deepEqual(inked(gone),[]);assert.equal(gone.dropped,1);
  same(inked(run([text(),arrow],{blocks:[ai()],removed:[1]}))[0]);assert.equal(run([text(),arrow],{blocks:[ai()]}).dropped,0);
  // 置き直したものは、場所だけが変わる。同じ図形は1つだけ。
  const moved=inked(run([text(),arrow],{blocks:[ai(),ai({type:'asset',asset:1,x:400,y:500,w:208,h:48}),ai({type:'asset',asset:1,x:0,y:0})]}));assert.equal(moved.length,1);assert.deepEqual([moved[0].form,moved[0].points,moved[0].colorTone],['arrow',arrow.points,'accent']);
  // 図形だけが残る返答は、紙面の内容がないので失敗のまま。
  assert.throws(()=>run([text(),arrow],{blocks:[]}),/紙面の内容がありません/);
  // 範囲指定。対象の図形も、範囲の外の図形も残る。重なり順も同じ。
  const loop=pen([LOOP]),inside=shape([walk([[60,125],[300,125]])]),words={...note,text:'短く'};
  const part=run([inside,text(),arrow,loop,words],{blocks:[ai({text:'短い',replaces:2})]},'range').candidate.blocks;assert.deepEqual(part.map(b=>b.form??b.text),['line','短い','arrow']);
  assert.deepEqual(run([inside,text(),arrow,loop,words],{blocks:[ai({text:'短い',replaces:2})],removed:[1,2]},'range').candidate.blocks.map(b=>b.form??b.text),['短い','arrow'],'範囲の外は、消すと返されても残る');
});
test('AIが置いた矢印は、図形ペンの矢印と同じ完成物になり、次の生成でも残る',()=>{
  const d=open([text()]),run=blocks=>G.propose({blocks},d,0,'page',heights).candidate.blocks;
  for(const [name,way] of [['arrow-right','右'],['arrow-left','左'],['arrow-down','下'],['arrow-up','上'],['arrow-right-down','右下'],['arrow-right-up','右上'],['arrow-left-down','左下'],['arrow-left-up','左上']]){
    const b=run([ai(),ai({type:'shape',shape:name,fill:'accent',x:200,y:300,w:150,h:150})])[1];assert.deepEqual([b.type,b.form,b.colorTone,b.color],['ink','arrow','accent',D.templates.business.colors.accent]);
    const next=open([b]);assert.deepEqual(strip(next.pages[0].blocks[0]),strip(b));assert.equal(G.request(next,0,'page').blocks[0].direction,way);
  }
  assert.throws(()=>run([ai({type:'shape',shape:'arrow-right',fill:'accent'})]),/紙面の内容/);
});
test('図形の色は、選ぶまでテーマに従う。取り込んだ線も、テーマの色に合わせられる',()=>{
  const d=open([shape(ARROW)]),b=d.pages[0].blocks[0];d.design.template='pop';D.apply(d);assert.equal(b.color,D.templates.pop.colors.accent);
  D.setColor(b,'color','#008844');d.design.template='natural';D.apply(d);assert.equal(b.color,'#008844');D.resetColors(b,d.design);assert.equal(b.color,D.templates.natural.colors.accent);
  const old=open([{type:'ink',points:[[0,0],[1,1]],color:'#ce2545'}]).pages[0].blocks[0];assert.ok(D.isLoose(old));D.followTheme(old,[]);assert.equal(old.colorTone,'accent');assert.ok(!old.fillTone);
});

test('図形ペンの図形にも、ブロックごとの設定が保存され、意味のない設定は付かない',()=>{
  const look={shadow:35,corner:12,borderStyle:'dashed',clear:20,border:9,align:'center'},more={look,stroke:7,angle:30,flip:'x',pin:true,ratio:true,group:'g-1'};
  const [b,loop]=open([shape(ARROW,more),shape([LOOP],more)]).pages[0].blocks;
  assert.deepEqual(b.look,{shadow:35,borderStyle:'dashed',clear:20});assert.deepEqual(loop.look,{shadow:35,corner:12,borderStyle:'dashed',clear:20});
  for(const q of [b,loop])assert.deepEqual([q.stroke,q.angle,q.flip,q.pin,q.ratio,q.group],[7,30,'x',true,true,'g-1']);
  // 指示の絵には付かない。太さの範囲は、どちらも一覧の値を使う。
  const [drawn]=open([pen(ARROW,{...more,stroke:99})]).pages[0].blocks;assert.ok(['look','angle','flip','pin','group'].every(k=>!(k in drawn)));assert.equal(drawn.stroke,L.fields.stroke.max);
  // 角の丸みは四角の線に出る。0なら角ばる。
  const path=corner=>S.path({...loop,stroke:4,look:{corner}});assert.match(path(12),/a10 10/);assert.doesNotMatch(path(0),/a/);assert.doesNotMatch(S.path({...loop,form:'round',look:{corner:0}}),/a/);
});
test('線の影は、淡い線の重ねで濃さが決まり、反転しても同じ向きにずれる',()=>{
  const b=shape(ARROW,{stroke:12,look:{shadow:50,shadowX:6,shadowY:3,shadowBlur:10}}),list=L.lineShadow(b);
  assert.ok(list.length>2&&list.every((s,i)=>!i||s.width<list[i-1].width));assert.ok(Math.abs(1-list.reduce((n,s)=>n*(1-s.alpha),1)-.5)<.01);assert.deepEqual([list[0].x,list[0].y],[6,3]);
  assert.deepEqual([L.lineShadow({...b,flip:'x'})[0].x,L.lineShadow({...b,flip:'y'})[0].y],[-6,-3]);assert.deepEqual(L.lineShadow(shape(ARROW)),[]);
  assert.equal(L.lineShadow({...b,look:{shadow:50,shadowBlur:0}}).length,1);
});
test('角度と反転は、AIに伝える向きと、線ごとに分けるときの位置に入る',()=>{
  const [b]=open([shape(ARROW)]).pages[0].blocks,way=more=>S.facing({...b,...more});
  assert.deepEqual([way({}),way({flip:'x'}),way({flip:'y'}),way({angle:90}),way({angle:-90}),way({flip:'x',angle:45}),way({angle:180})],['右','左','右','下','上','左上','左']);
  const ends=more=>{const s=M.strokesOf({...b,...more})[0];return [s[0],s.at(-1)].map(p=>p.map(Math.round))},[a,z]=ends({}),cx=b.x+b.w/2,cy=b.y+b.h/2;
  assert.deepEqual(ends({flip:'x'}),[a,z].map(([x,y])=>[Math.round(2*cx-x),y]));assert.deepEqual(ends({angle:90}),[a,z].map(([x,y])=>[Math.round(cx-(y-cy)),Math.round(cy+x-cx)]));
});
test('枠線と線の間で、太さと色を写せる',()=>{
  const b=shape(ARROW,{stroke:7});assert.deepEqual(L.lineOf(b),{width:7,color:'accent'});D.setColor(b,'color','#aa3300');assert.deepEqual(L.lineOf(b),{width:7,color:'#aa3300'});
  assert.deepEqual(L.lineOf({type:'shape',look:{border:3}}),{width:3,color:'accent'});assert.equal(L.lineOf({type:'shape'}),null);
});
test('AIの生成で、図形とその設定が一緒に残り、指示した設定だけが変わる',()=>{
  const made=shape(ARROW,{look:{shadow:35,borderStyle:'dashed'},stroke:7,angle:20,group:'g-1'}),keep=b=>strip({look:b.look,stroke:b.stroke,angle:b.angle,group:b.group,form:b.form,points:b.points});
  for(const method of [{},{method:'tools'}]){
    const d=open([text(),made,pen([LOOP])],method),run=blocks=>G.propose({blocks},d,0,'page',heights).candidate,ink=c=>c.blocks.find(b=>b.type==='ink');
    for(const c of [run([ai()]),run([ai(),ai({type:'asset',asset:1,x:300,y:300,w:200,h:40})])]){assert.deepEqual(keep(ink(c)),keep(made));assert.ok(!c.restyled)}
    const next=ink(run([ai(),ai({type:'asset',asset:1,x:390,y:276,w:214,h:48,style:{stroke:12,borderStyle:'solid',shadow:0,corner:20,align:'center'}})]));
    assert.deepEqual([next.stroke,next.look,next.angle],[12,{borderStyle:'solid',shadow:0},20]);
    assert.equal(ink(run([ai(),ai({type:'asset',asset:1,x:390,y:276,w:214,h:48,style:{border:9}})])).stroke,9);
    // 指示どおりに消した図形は、設定が外れたと知らせない。
    const gone=G.propose({blocks:[ai()],removed:[1]},d,0,'page',heights).candidate;assert.equal(ink(gone),undefined);assert.ok(!gone.restyled);
  }
  // 今の設定もAIに伝わる。範囲指定でも同じ。
  const d=open([text(),made,pen([LOOP]),pen([walk([[380,270],[620,270],[620,340],[380,340],[380,272]])])],{method:'tools'});
  for(const mode of ['page','range']){const sent=G.request(d,0,mode).blocks.find(b=>b.kind==='手描き');assert.deepEqual(sent.style,{shadow:35,borderStyle:'dashed',stroke:7,angle:20},mode);assert.equal(sent.direction,'右')}
  const c=G.propose({blocks:[]},d,0,'range',heights).candidate;assert.deepEqual(keep(c.blocks.find(b=>b.type==='ink')),keep(made));
});
