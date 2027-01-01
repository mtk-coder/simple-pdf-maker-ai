// 図形ペンの認識。手の揺れは、決まった種から作る乱数で足し、いつも同じ結果にする。
const test=require('node:test'),assert=require('node:assert/strict');
const S=require('../public/shapes.js');

function random(seed){let s=seed;return ()=>{s=(s*1664525+1013904223)%4294967296;return s/4294967296-.5}}
// 折れ線を、数px ごとの点にする。揺れは、細かいぶれと、ゆるい曲がりを合わせる。
function trace(corners,{shake=0,seed=1,step=4}={}){
  const r=random(seed),out=[],phase=r()*6;let t=0;
  for(let i=1;i<corners.length;i++){
    const [a,b]=[corners[i-1],corners[i]],n=Math.max(2,Math.round(Math.hypot(b[0]-a[0],b[1]-a[1])/step));
    for(let k=i>1?1:0;k<=n;k++,t++)out.push([a[0]+(b[0]-a[0])*k/n+shake*(r()*.8+Math.sin(t/7+phase)*.6),a[1]+(b[1]-a[1])*k/n+shake*(r()*.8+Math.cos(t/9+phase)*.6)]);
  }
  return out;
}
const arc=(cx,cy,rx,ry,from,to,n=40)=>Array.from({length:n+1},(_,i)=>{const t=(from+(to-from)*i/n)*Math.PI/180;return [cx+rx*Math.cos(t),cy+ry*Math.sin(t)]});
const rect=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]];
const rounded=(x,y,w,h,r)=>[...arc(x+w-r,y+r,r,r,270,360,6),...arc(x+w-r,y+h-r,r,r,0,90,6),...arc(x+r,y+h-r,r,r,90,180,6),...arc(x+r,y+r,r,r,180,270,6),[x+w-r,y]];
function arrow(a,z,size=20,open=.5){const t=Math.atan2(z[1]-a[1],z[0]-a[0]),w=d=>[z[0]-size*Math.cos(t+d),z[1]-size*Math.sin(t+d)];return {shaft:[a,z],head:[w(open),z,w(-open)]}}
const form=(...strokes)=>S.recognize(strokes)?.form??null;
const scaled=(points,k)=>points.map(p=>p.map(v=>v*k));
// 何通りかの揺れで、すべて同じ形になること。
const always=(want,corners,shake,name=want)=>{const got=Array.from({length:40},(_,i)=>form(trace(corners,{shake,seed:i*977+5})));assert.ok(got.every(g=>g===want),`${name}: ${got.filter(g=>g!==want).length}/40 が ${[...new Set(got)].join()}`)};

const shapes={
  line:[[100,100],[320,160]],
  rect:rect(100,100,200,120),round:rounded(100,100,200,120,28),ellipse:arc(200,160,100,60,-90,270),
  triangle:[[200,100],[290,240],[110,240],[200,100]],diamond:[[200,100],[290,170],[200,240],[110,170],[200,100]],
};
test('きれいな線を、それぞれの図形として見分ける',()=>{for(const [k,p] of Object.entries(shapes))always(k,p,0)});
test('揺れた線でも見分ける',()=>{for(const [k,p] of Object.entries(shapes))always(k,p,4)});
test('縦横比が違っても、どこから書き始めても、逆回りでも見分ける',()=>{
  always('rect',rect(50,50,400,60),3);always('rect',rect(50,50,60,300),3);always('rect',rect(50,50,120,120),3);
  always('ellipse',arc(200,200,60,60,0,360),3,'円');always('ellipse',arc(200,200,180,40,40,400),3,'細長い楕円');
  always('round',rounded(50,50,120,120,26),2,'正方形に近い角丸');
  for(const k of ['rect','triangle','diamond'])for(let i=1;i<shapes[k].length-1;i++){const open=shapes[k].slice(0,-1),turned=[...open.slice(i),...open.slice(0,i)];always(k,[...turned,turned[0]],3);always(k,[...turned,turned[0]].reverse(),3)}
  always('rect',[[200,100],[300,100],[300,220],[100,220],[100,100],[200,100]],3,'辺のまん中から');
  always('triangle',[[100,100],[100,240],[260,240],[100,100]],3,'直角');always('triangle',[[110,100],[290,100],[200,230],[110,100]],3,'下向き');
});
test('閉じきらない線と、行き過ぎた線でも見分ける',()=>{
  always('rect',[[100,100],[300,100],[300,220],[100,220],[100,145]],3);always('rect',[[100,100],[300,100],[300,220],[100,220],[100,80]],3,'行き過ぎた四角');
  always('ellipse',arc(200,160,100,60,-90,240),3);always('ellipse',arc(200,160,100,60,-90,290),3,'行き過ぎた楕円');
  always('triangle',[[200,100],[290,240],[110,240],[185,123]],3);always('diamond',[[200,100],[290,170],[200,240],[110,170],[180,116]],3);
});
test('小さい図形でも見分け、点や書き損じは図形にしない',()=>{
  for(const [k,p] of Object.entries({line:[[0,0],[24,3]],rect:rect(0,0,26,20),ellipse:arc(14,14,14,12,0,360),triangle:[[14,0],[28,26],[0,26],[14,0]],diamond:[[15,0],[30,15],[15,30],[0,15],[15,0]]}))always(k,trace(p,{step:2}),.8,'小さい'+k);
  assert.equal(form([[10,10]]),null);assert.equal(form(trace([[10,10],[13,12],[11,14]],{step:1})),null);assert.equal(form(trace(rect(0,0,7,7),{step:1})),null);
});
test('矢印は、どの向きでも、一筆でも、2本か3本に分けても見分ける',()=>{
  for(let deg=0;deg<360;deg+=15){
    const t=deg*Math.PI/180,tail=[300,300],tip=[300+170*Math.cos(t),300+170*Math.sin(t)],{shaft,head}=arrow(tail,tip,34);
    for(let seed=1;seed<9;seed++){
      const draw=p=>trace(p,{shake:2.5,seed:seed*31+deg}),name=`${deg}度 ${seed}`;
      const ok=(strokes,why)=>{const r=S.recognize(strokes);assert.equal(r?.form,'arrow',`${name} ${why}`);assert.ok(Math.hypot(r.corners[1][0]-tip[0],r.corners[1][1]-tip[1])<16,`${name} ${why}の先`)};
      ok([draw([...shaft,head[0],tip,head[2]])],'一筆');ok([draw([...shaft,head[0],head[2],tip])],'閉じた矢じり');
      ok([draw(shaft),draw(head)],'2本');ok([draw(head),draw([...shaft].reverse())],'矢じりが先');ok([draw(shaft),draw([tip,head[0]]),draw([head[2],tip])],'3本');
    }
  }
  const small=arrow([0,0],[40,18],12);assert.equal(form(trace([...small.shaft,small.head[0],[40,18],small.head[2]],{shake:.6,step:2})),'arrow');
});
test('2本から4本に分けて書いた四角、三角、ひし形、円も1つの図形になる',()=>{
  for(const k of ['rect','triangle','diamond']){
    const p=shapes[k],each=p.slice(1).map((b,i)=>trace([p[i],b],{shake:2,seed:i+3}));assert.equal(form(...each),k);
    assert.equal(form(trace(p.slice(0,3),{shake:2}),trace([...p.slice(2)].reverse(),{shake:2,seed:8})),k);
  }
  assert.equal(form(arc(200,200,80,80,0,180),arc(200,200,80,80,0,-180)),'ellipse');
});
// 座標は、どれも100×100くらいの枠。
const letters={
  'く':[[[70,0],[20,50],[70,100]]],'し':[[[20,0],[20,70],[35,95],[60,98],[90,75]]],'つ':[[[0,30],[50,15],[90,30],[85,65],[40,85]]],'へ':[[[0,60],[35,25],[100,80]]],'レ':[[[20,0],[20,95],[90,40]]],
  'Z':[[[0,0],[90,0],[0,100],[90,100]]],'S':[[[80,15],[50,0],[15,20],[50,50],[85,75],[50,100],[10,85]]],'W':[[[0,0],[25,100],[50,30],[75,100],[100,0]]],'M':[[[0,100],[10,0],[50,70],[90,0],[100,100]]],'N':[[[0,100],[0,0],[80,100],[80,0]]],
  'C':[arc(50,50,50,50,-50,-310)],'U':[[[0,0],[0,70],[30,100],[60,100],[90,70],[90,0]]],'L':[[[0,0],[0,100],[70,100]]],'V':[[[0,0],[40,100],[80,0]]],'2':[[[10,25],[40,0],[75,25],[10,100],[85,100]]],'3':[[[10,10],[60,5],[70,30],[30,48],[75,65],[60,95],[10,90]]],'7':[[[0,0],[80,0],[30,100]]],
  '6':[[[70,0],[20,50],[15,80],[45,100],[75,80],[60,55],[20,70]]],'8':[[[75,20],[45,0],[20,20],[75,75],[45,100],[15,75],[75,20]]],'9':[[[70,30],[40,50],[10,30],[35,0],[70,20],[70,100]]],'a':[[[75,20],[40,0],[5,40],[30,80],[70,50],[75,10],[75,80],[95,85]]],'&':[[[90,100],[20,25],[45,0],[65,20],[5,75],[35,100],[90,55]]],
  'T':[[[0,0],[80,0]],[[40,0],[40,100]]],'Y':[[[0,0],[40,50]],[[80,0],[40,50],[40,100]]],'X':[[[0,0],[80,100]],[[80,0],[0,100]]],'K':[[[0,0],[0,100]],[[70,0],[0,55],[70,100]]],'A':[[[40,0],[0,100]],[[40,0],[80,100]],[[15,60],[65,60]]],'E':[[[70,0],[0,0],[0,100],[70,100]],[[0,50],[60,50]]],'H':[[[0,0],[0,100]],[[80,0],[80,100]],[[0,50],[80,50]]],'F':[[[70,0],[0,0],[0,100]],[[0,45],[55,45]]],'+':[[[50,0],[50,100]],[[0,50],[100,50]]],
  'イ':[[[80,0],[10,55]],[[50,30],[50,100]]],'ト':[[[20,0],[20,100]],[[20,40],[70,65]]],'人':[[[50,0],[40,50],[0,100]],[[45,35],[100,100]]],'大':[[[0,35],[100,35]],[[50,0],[45,50],[0,100]],[[50,40],[100,100]]],'十':[[[50,0],[50,100]],[[0,40],[100,40]]],'日':[[[10,0],[10,100]],[[10,0],[80,0],[80,100]],[[10,50],[80,50]],[[10,100],[80,100]]],'メ':[[[80,0],[10,100]],[[20,30],[80,80]]],'＝':[[[0,30],[90,30]],[[0,70],[90,70]]],
  '星':[[[50,0],[80,95],[0,35],[100,35],[20,95],[50,0]]],'ハート':[[[50,30],[25,0],[0,30],[50,100],[100,30],[75,0],[50,30]]],'渦':[Array.from({length:90},(_,i)=>{const t=i/8;return [50+t*4*Math.cos(t),50+t*4*Math.sin(t)]})],
  '往復':[[[0,0],[100,10],[0,20],[100,30],[0,40],[100,50],[0,60],[100,70]]],'波':[Array.from({length:60},(_,i)=>[i*5,50+25*Math.sin(i/4)])],'稲妻':[[[40,0],[0,55],[45,50],[10,100]]],'家':[[[0,45],[50,0],[100,45],[100,100],[0,100],[0,45]]],'雲':[Array.from({length:81},(_,i)=>{const t=i/80*Math.PI*2,r=42+9*Math.abs(Math.sin(t*3));return [100+r*1.5*Math.cos(t),60+r*Math.sin(t)]})],
  '半円':[[...arc(50,60,50,50,180,360),[0,60]]],'D':[[[0,0],...arc(10,50,70,50,-90,90),[0,100],[0,0]]],
};
test('字や落書きは、図形にしない',()=>{
  // 小さい雲のでこぼこは、手の揺れと同じ大きさになるので、楕円でよい。
  for(const [name,strokes] of Object.entries(letters))for(const k of name==='雲'?[1,2.2]:[.35,1,2.2])for(let seed=1;seed<16;seed++){
    const got=form(...strokes.map((s,i)=>trace(scaled(s,k),{shake:k*1.5,seed:seed*53+i,step:3})));assert.equal(got,null,`${name} ×${k} が ${got}`);
  }
});
test('傾いた四角のように、整えると大きく変わるものは、描いたままにする',()=>{
  const turn=(p,deg)=>p.map(([x,y])=>{const t=deg*Math.PI/180;return [200+(x-200)*Math.cos(t)-(y-160)*Math.sin(t),200+(x-200)*Math.sin(t)+(y-160)*Math.cos(t)]});
  always(null,turn(rect(100,100,200,120),25),2);always('rect',turn(rect(100,100,200,120),3),2);
});
test('水平と垂直に近い線はまっすぐにし、斜めの線はそのまま。三角の底辺もそろえる',()=>{
  const c=p=>S.recognize([trace(p)]).corners.map(q=>q.map(v=>Math.round(v)+0));
  assert.deepEqual(c([[0,0],[200,10]]),[[0,5],[200,5]]);assert.deepEqual(c([[10,200],[0,0]]),[[5,200],[5,0]]);assert.deepEqual(c([[0,0],[200,60]]),[[0,0],[200,60]]);
  const t=c([[95,0],[200,148],[0,152],[95,0]]).sort((a,b)=>a[1]-b[1]);assert.equal(t[1][1],t[2][1]);assert.ok(Math.abs(t[0][0]-100)<=1);
});
test('整えた形の線は枠の中に収まり、大きさを変えても作れる',()=>{
  for(const form of Object.keys(S.forms))for(const [w,h] of [[200,100],[8,8],[300,8]])for(const stroke of [1,4,22]){
    const d=S.path({form,w,h,stroke,points:[[0,0],[1,1]]});assert.match(d,/^M[-\d.]/);assert.doesNotMatch(d,/NaN|Infinity|undefined/);
  }
  assert.equal(S.facing({w:100,h:8,points:[[0,.5],[1,.5]]}),'右');assert.equal(S.facing({w:100,h:100,points:[[1,1],[0,0]]}),'左上');assert.equal(S.facing({w:8,h:50,points:[[.5,0],[.5,1]]}),'下');
});
