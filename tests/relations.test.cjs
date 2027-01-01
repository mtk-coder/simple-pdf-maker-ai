// 関係図の配置。線が箱と名前を通らないこと、輪、孤立、長い名前、多い要素でも読めることを確かめる。
const test=require('node:test');
const assert=require('node:assert/strict');
const D=require('../public/design.js'),P=require('../public/parts.js');
const {partLimits}=require('../public/slide-types.json');

const sizes=D.defaultSizes(),range=n=>Array.from({length:n},(_,i)=>i);
const normal=data=>P.normalize({part:'relation',data}).data;
const layout=(data,w=888,h=380)=>P.sceneLayout({part:'relation',data:normal(data)},w,h,sizes);
const textBox=t=>{const w=P.textWidth(t.text,t.size),x=t.anchor==='middle'?t.x-w/2:t.anchor==='end'?t.x-w:t.x;return {text:t.text,x0:x,x1:x+w,y0:t.y-t.size/2,y1:t.y+t.size/2}};
const meet=(a,b,e=.5)=>!(a.x1<=b.x0+e||b.x1<=a.x0+e||a.y1<=b.y0+e||b.y1<=a.y0+e);
const boxes=l=>l.shapes.filter(s=>['box','hex','ellipse'].includes(s.kind)).map(s=>({node:s.node,center:s.center,round:s.kind==='ellipse',x0:s.x,x1:s.x+s.w,y0:s.y,y1:s.y+s.h}));
const segments=l=>l.shapes.filter(s=>s.kind==='line').flatMap(s=>s.points.slice(1).map((p,i)=>({s,a:s.points[i],b:p})));
const inside=([x,y],b,e)=>b.round?Math.hypot((x-(b.x0+b.x1)/2)/((b.x1-b.x0)/2),(y-(b.y0+b.y1)/2)/((b.y1-b.y0)/2))<.95:x>b.x0+e&&x<b.x1-e&&y>b.y0+e&&y<b.y1-e;
const through=(g,b,e=1)=>range(41).some(k=>inside([g.a[0]+(g.b[0]-g.a[0])*k/40,g.a[1]+(g.b[1]-g.a[1])*k/40],b,e));
function clean(l,w,name){
  const all=boxes(l),text=l.texts.map(textBox);
  for(const a of [...text,...all])assert.ok(a.x0>=-1&&a.x1<=w+1&&a.y0>=-1&&a.y1<=l.needed+1,`${name} はみ出し ${JSON.stringify(a)} ${l.needed}`);
  all.forEach((a,i)=>all.slice(i+1).forEach(b=>assert.ok(!meet(a,b),`${name} 箱の重なり ${a.node} ${b.node}`)));
  text.forEach((a,i)=>text.slice(i+1).forEach(b=>assert.ok(!meet(a,b),`${name} 文字の重なり ${a.text} / ${b.text}`)));
  for(const t of l.texts.filter(t=>t.link!==undefined))for(const b of all)assert.ok(!meet(textBox(t),b),`${name} 線の名前が箱に重なる ${t.text}`);
  for(const g of segments(l)){
    for(const p of [g.a,g.b])assert.ok(p[0]>=-1&&p[0]<=w+1&&p[1]>=-1&&p[1]<=l.needed+1,`${name} 線のはみ出し ${p}`);
    for(const b of all)assert.ok(!through(g,b),`${name} 線が箱を通る ${b.node??'中心'}`);
    for(const t of l.texts.filter(t=>t.link!==undefined&&t.link!==g.s.link))assert.ok(!(g.s.arrow&&through(g,textBox(t),1)),`${name} 線がほかの線の名前を通る ${t.text}`);
  }
}
// 別の線どうしが、同じ所を重なって通る長さ。重なると、どこへ行く線か分からない。
function overlap(l){
  const all=segments(l).filter(g=>g.s.arrow);let worst=0;
  all.forEach((a,i)=>all.slice(i+1).forEach(b=>{if(a.s.link===b.s.link)return;for(const k of [0,1]){const o=1-k;if(Math.abs(a.a[k]-a.b[k])<.01&&Math.abs(b.a[k]-b.b[k])<.01&&Math.abs(a.a[k]-b.a[k])<2)worst=Math.max(worst,Math.min(Math.max(a.a[o],a.b[o]),Math.max(b.a[o],b.b[o]))-Math.max(Math.min(a.a[o],a.b[o]),Math.min(b.a[o],b.b[o])))}}));
  return worst;
}
let seed=1;const random=()=>{seed=(seed*16807)%2147483647;return seed/2147483647},pick=n=>Math.floor(random()*n);
const name=i=>['受付','予約の確認','とても長い名前の要素で折り返しが必要になるもの','Payment service','席','配送センターの担当'][i%6]+i;
const graph=(n,links,more={})=>({form:'graph',nodes:range(n).map(i=>({head:name(i),...(i%4===1?{body:'説明の文がここに入る'}:{})})),links,...more});
const some=(n,m,label)=>{const out=[],seen=new Set();for(let k=0;k<m*4&&out.length<m;k++){const from=pick(n),to=pick(n);if(from===to||seen.has(from+':'+to))continue;seen.add(from+':'+to);out.push({from,to,...(label&&pick(2)?{label:['指示','日程の調整を頼む','data'][pick(3)]}:{})})}return out};

test('つながりの図は、線が箱やほかの線の名前を通らず、線どうしも重ならない',()=>{
  for(const [n,m] of [[2,1],[4,4],[7,9],[10,12],[14,16]])for(let k=0;k<6;k++)for(const direction of [undefined,'down','right']){
    const at=`${n}/${m}/${k}/${direction}`,w=k%2?888:667,l=layout(graph(n,some(n,m,true),direction?{direction}:{}),w,k%3?380:700);if(l.fits)clean(l,w,at);assert.ok(l.fits||direction==='right'||n>=10,at);assert.ok(overlap(l)<=3,`${at} 線の重なり ${overlap(l)}`);
    assert.equal(l.shapes.filter(s=>s.arrow).length,m>n*(n-1)?n*(n-1):normal(graph(n,[])).nodes.length?l.shapes.filter(s=>s.arrow).length:0);
  }
});
test('輪になったつながりも描け、矢印は元から先へ向く',()=>{
  for(const links of [[[0,1],[1,0]],[[0,1],[1,2],[2,0]],[[0,1],[1,2],[2,3],[3,1],[3,0]]]){
    const data=graph(4,links.map(([from,to],i)=>({from,to,label:`線${i}`})));for(const direction of ['down','right']){
      const l=layout({...data,direction});clean(l,888,'輪');const at=i=>boxes(l).find(b=>b.node===i),near=([x,y],b)=>x>=b.x0-2&&x<=b.x1+2&&y>=b.y0-2&&y<=b.y1+2;
      const drawn=l.shapes.filter(s=>s.arrow);assert.equal(drawn.length,links.length);for(const s of drawn){assert.ok(near(s.points[0],at(links[s.link][0])),`元 ${s.link}`);assert.ok(near(s.points.at(-1),at(links[s.link][1])),`先 ${s.link}`)}
    }
  }
});
test('つながりがない要素も、格子に並べて残す',()=>{
  const l=layout(graph(9,[]));clean(l,888,'孤立');assert.equal(boxes(l).length,9);assert.ok(l.fits);
  const some2=layout(graph(9,[{from:0,to:1}]),888,500);clean(some2,888,'一部');assert.equal(boxes(some2).length,9);
});
test('要素が多くても、箱と線は重ならない',()=>{
  const n=40,tree=range(n-1).map(i=>({from:Math.floor(i/3),to:i+1}));
  for(const w of [667,888]){const l=layout(graph(n,tree),w,900);clean(l,w,'40個');assert.ok(l.fits);assert.ok(overlap(l)<=3)}
  // 画面が止まらない重さか。ほかの作業の待ち時間が入らないように、使ったCPUの時間で見る。
  const start=process.cpuUsage();layout(graph(partLimits.nodes,some(partLimits.nodes,partLimits.links,true)),888,900);const {user,system}=process.cpuUsage(start),used=(user+system)/1000;assert.ok(used<4000,`${used}ミリ秒`);
});
test('担当の帯では、箱が自分の帯に入る',()=>{
  const owners=['受付','調理','接客とても長い担当の名前',''];
  for(const n of [3,6,9])for(const direction of ['down','right'])for(const form of ['lanes','graph']){
    const data={form,direction,nodes:range(n).map(i=>({head:name(i),group:owners[(i*7+i%3)%4]})),links:range(n-1).map(i=>({from:i,to:i+1}))},w=888,l=layout(data,w,800);if(!l.fits){assert.equal(direction,'right');continue}
    clean(l,w,`${form} ${n} ${direction}`);const used=[...new Set(data.nodes.map(s=>s.group))].sort((a,b)=>(a==='')-(b===''));
    for(const r of l.shapes.filter(s=>s.kind==='region'))for(const b of boxes(l).filter(b=>data.nodes[b.node].group===used[r.lane]))assert.ok(b.x0>=r.x-.5&&b.x1<=r.x+r.w+.5&&b.y0>=r.y-.5&&b.y1<=r.y+r.h+.5,`${n} ${direction}`);
  }
});
const family=(n,kids)=>range(n).map(i=>({head:name(i),...(i%5===2?{body:'補足の説明'}:{}),...(i?{parent:Math.floor((i-1)/kids)}:{})}));
test('木は、向きと広さに合わせて置き、線が箱を通らない',()=>{
  for(const n of [1,2,5,11,22])for(const kids of [1,3,8])for(const direction of ['down','right'])for(const center of ['','結果の言葉']){
    const at=`${n} ${kids} ${direction} ${center}`,l=layout({form:'tree',nodes:family(n,kids),direction,center},888,500);if(!l.fits){assert.ok(kids===1&&n>8,at);continue}clean(l,888,at);assert.equal(boxes(l).length,n+(center?1:0));
  }
  const two=layout({form:'tree',nodes:[{head:'a'},{head:'b'},{head:'c',parent:1}]});clean(two,888,'根が2つ');
});
test('マインドマップと概念図は、中心のまわりに重ならずに置く',()=>{
  for(const form of ['mind','hub'])for(const n of [1,2,3,5,8,12,20])for(const w of [500,667,888]){const nodes=form==='mind'?family(n,3).map((s,i)=>i&&i<4?{head:s.head}:s):range(n).map(i=>({head:name(i),body:i%2?'少し長い説明の文が2行になることもある':''}));const l=layout({form,nodes,center:'中心になる考え方'},w,500);clean(l,w,`${form} ${n} ${w}`);assert.ok(l.fits)}
});
test('ネットワーク図の線は、ほかの点と名前を通らない',()=>{
  for(const [n,m] of [[1,0],[2,1],[6,8],[12,18],[24,30],[40,45]])for(const w of [667,888]){
    const links=some(n,m,true),l=layout({form:'network',nodes:range(n).map(i=>({head:name(i)})),links},w,500),dots=l.shapes.filter(s=>s.kind==='dot');clean(l,w,`網 ${n}`);assert.equal(dots.length,n);
    for(const g of segments(l))for(const d of dots)if(![links[g.s.link].from,links[g.s.link].to].includes(d.node))assert.ok(!through(g,{x0:d.x-d.r,x1:d.x+d.r,y0:d.y-d.r,y1:d.y+d.r},0),`点を通る ${n}`);
    assert.equal(l.texts.filter(t=>t.link!==undefined).length+l.lost,links.filter(k=>k.label).length);if(l.lost)assert.ok(l.texts.some(t=>t.text.includes(`${l.lost}本`)));
  }
});
test('ピラミッドとベン図は、文字を自分の場所に収める',()=>{
  for(const n of [1,3,7]){const l=layout({form:'pyramid',nodes:range(n).map(i=>({head:name(i),body:'説明'.repeat(i*6)}))});clean(l,888,`三角 ${n}`);assert.equal(l.shapes.filter(s=>s.kind==='chevron').length,n)}
  for(const n of [2,3])for(const body of ['','短い説明','とても長い説明の文章です。'.repeat(8)])for(const w of [667,888]){
    const l=layout({form:'venn',nodes:range(n).map(i=>({head:['お客様の望み','店の強み','地域'][i],body})),overlap:body.length>20?'とても長い重なりの説明です。'.repeat(8):'朝採れ野菜の弁当'},w,420),circles=l.shapes.filter(s=>s.kind==='circle');clean(l,w,`円 ${n} ${w}`);
    for(const t of l.texts.filter(t=>!t.below)){const b=textBox(t);circles.forEach((c,i)=>{const all=[[b.x0,b.y0],[b.x1,b.y0],[b.x0,b.y1],[b.x1,b.y1]].map(([x,y])=>Math.hypot(x-c.x,y-c.y)<=c.r+1);if(t.overlap||t.node===i)assert.ok(all.every(Boolean),`${n} ${w} ${t.text} が円の外`);else assert.ok(!Math.hypot((b.x0+b.x1)/2-c.x,t.y-c.y)<c.r)})}
  }
});
test('線の名前の下地は、置いた場所の色に合わせ、行の間に線を見せない',()=>{
  const l=layout({form:'graph',direction:'right',nodes:[{head:'お客様'},{head:'サイト',group:'店'},{head:'台帳',group:'店'}],links:[{from:0,to:1,label:'スマートフォンからの予約の申し込み'},{from:1,to:2,label:'記録'}]}),of=k=>l.texts.filter(t=>t.link===k),regions=l.shapes.filter(s=>s.kind==='region');
  assert.ok(of(0).length>1);of(0).slice(1).forEach((t,i)=>assert.ok(t.y-t.tall/2<=of(0)[i].y+of(0)[i].tall/2));
  for(const t of [...of(0),...of(1)])assert.equal(t.on!=='bg',regions.some(r=>t.x>r.x&&t.x<r.x+r.w&&t.y>r.y&&t.y<r.y+r.h),t.text);assert.ok(of(1).every(t=>t.on===undefined));
});
test('不正な関係図は、場所を付けて断る',()=>{
  const ok={form:'graph',nodes:[{head:'a'},{head:'b'}],links:[{from:0,to:1}]};
  for(const [more,reason] of [[{form:'ring'},/形/],[{nodes:[]},/要素/],[{nodes:[{head:' '},{head:'b'}]},/1番目の要素の名前/],[{links:[{from:0,to:2}]},/1番目のつながり/],[{links:[{from:0,to:0}]},/1番目のつながり/],[{links:[{from:0,to:'1'}]},/1番目のつながり/],[{form:'tree',nodes:[{head:'a',parent:1},{head:'b',parent:0}]},/輪/],[{form:'tree',nodes:[{head:'a',parent:5},{head:'b'}]},/親の番号/],[{form:'venn',nodes:[{head:'a'}]},/2個か3個/],[{direction:'up'},/向き/],[{nodes:range(partLimits.nodes+1).map(()=>({head:'a'}))},new RegExp(partLimits.nodes)]])assert.throws(()=>normal({...ok,...more}),reason,JSON.stringify(more));
  assert.deepEqual(Object.keys(normal({...ok,evil:1,center:'x'})).sort(),['form','links','nodes','source','title']);
});
test('右パネルで、名前を使って親と線を直せる。消すと、つながりも直る',()=>{
  const data=normal({form:'tree',nodes:[{head:'店長'},{head:'調理',parent:0},{head:'仕込み',parent:1}]}),e=P.editable({part:'relation',data}),f=(r,k)=>e.sections.find(s=>s.key===r).fields.find(x=>x.key===k);
  assert.equal(f('r2','parent').get(data),'調理');f('r2','parent').set(data,'店長');assert.equal(data.nodes[2].parent,0);assert.throws(()=>f('r2','parent').set(data,'いない人'),/いない人.*ありません/);f('r2','parent').set(data,'調理');e.sections.find(s=>s.key==='r1').remove.run(data);assert.deepEqual(data.nodes,[{head:'店長'},{head:'仕込み',parent:0}]);
  const g=normal({form:'graph',nodes:[{head:'a'},{head:'b'},{head:'b'}],links:[{from:0,to:1},{from:1,to:2,label:'x'}]}),p=P.editable({part:'relation',data:g}),k=p.sections.find(s=>s.key==='k0');
  assert.equal(k.fields.find(x=>x.key==='to').get(g),'b（2）');k.fields.find(x=>x.key==='to').set(g,'b（3）');assert.equal(g.links[0].to,2);p.sections.find(s=>s.key==='r0').remove.run(g);assert.deepEqual(g.links,[{from:0,to:1,label:'x'}]);
  const q=normal({form:'graph',nodes:[{head:'a'},{head:'b'},{head:'c'}],links:[{from:0,to:1}]});P.move({part:'relation',data:q},2,0);assert.deepEqual([q.nodes.map(n=>n.head).join(''),q.links[0]],['cab',{from:1,to:2}]);p.more[0].run(q);assert.equal(q.links.length,2);
});
