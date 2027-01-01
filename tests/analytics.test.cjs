// 散布図、バブル、レーダー、ヒストグラム、ウォーターフォール、パレート図、ヒートマップ、ゲージ、ファネルの計算と配置。
const test=require('node:test');
const assert=require('node:assert/strict');
const D=require('../public/design.js'),P=require('../public/parts.js'),C=P.charts;
const {partLimits}=require('../public/slide-types.json');

const sizes=D.defaultSizes(),near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} ${b}`);
const make=(kind,values,more={})=>({kind,categories:values[0].map((_,i)=>`項目${i+1}`),series:values.map((v,i)=>({name:`系列${i+1}`,values:v})),...more});
const normal=data=>P.normalize({part:'chart',data}).data;
const layout=(data,w=600,h=360)=>P.barLayout(normal(data),w,h,sizes);
const box=t=>{const w=P.textWidth(t.text,t.size),x=t.anchor==='middle'?t.x-w/2:t.anchor==='end'?t.x-w:t.x;return {text:t.text,x0:x,x1:x+w,y0:t.y-t.size/2,y1:t.y+t.size/2}};
const meet=(a,b)=>!(a.x1<=b.x0+.5||b.x1<=a.x0+.5||a.y1<=b.y0+.5||b.y1<=a.y0+.5);
function clean(l,w,name){
  assert.ok(l.fits,name);const all=l.texts.map(box);
  for(const a of all)assert.ok(a.x0>=-1&&a.x1<=w+1&&a.y0>=-1&&a.y1<=l.needed+1,`${name} はみ出し ${JSON.stringify(a)}`);
  all.forEach((a,i)=>all.slice(i+1).forEach(b=>assert.ok(!meet(a,b),`${name} 重なり ${a.text} / ${b.text}`)));
}
const bars=l=>l.shapes.filter(s=>s.kind==='bar'),dots=l=>l.shapes.filter(s=>s.kind==='dot');

test('散布図は、値の大きさどおりの位置に点を置く',()=>{
  const l=layout(make('scatter',[[10,20,40],[5,15,10]])),[a,b,c]=dots(l);
  near((c.x-a.x)/(b.x-a.x),3);near((a.y-b.y)/(a.y-c.y),2);clean(l,600,'scatter');
  // 値の欠けた点は描かず、数を示す。
  const gap=layout(make('scatter',[[1,2,3],[1,null,3]]));assert.equal(dots(gap).length,2);assert.match(gap.notes.join(),/1/);
});
test('点が密でも名前は重ならず、置けない名前の数を示す',()=>{
  const n=partLimits.points,at=i=>[50+Math.sin(i*7)*(i%3?4:30),50+Math.cos(i*5)*(i%4?4:30)];
  for(const [w,h] of [[800,420],[420,300]]){
    const l=layout(make('scatter',[Array.from({length:n},(_,i)=>at(i)[0]),Array.from({length:n},(_,i)=>at(i)[1])]),w,h);clean(l,w,'dense');
    const shown=l.texts.filter(t=>t.name).length;assert.ok(shown<n);assert.ok(l.notes.some(x=>x.includes(String(n-shown))),l.notes.join());
    for(const t of l.texts.filter(t=>t.name))for(const d of dots(l))assert.ok(!meet(box(t),{x0:d.x-d.r,x1:d.x+d.r,y0:d.y-d.r,y1:d.y+d.r}));
  }
});
test('バブルの面積は、量に比例する',()=>{
  const l=layout(make('bubble',[[1,2,3],[1,2,3],[100,25,0]])),r=dots(l).map(d=>d.r).sort((a,b)=>b-a);near(r[0]/r[1],2);near(r[2],0);clean(l,600,'bubble');
  assert.throws(()=>normal(make('bubble',[[1],[1],[-1]])));
});
test('レーダーは3〜8項目で、中心からの距離が値に比例する',()=>{
  const l=layout(make('radar',[[5,2.5,1,4]],{maxValue:5})),far=dots(l).map(d=>Math.hypot(d.x-l.center[0],d.y-l.center[1]));
  near(far[0],l.radius);near(far[0]/far[1],2);near(far[0]/far[2],5);clean(l,600,'radar');
  for(const values of [[1,2],Array(9).fill(1),[1,-2,3]])assert.throws(()=>normal(make('radar',[values])),JSON.stringify(values));
  assert.throws(()=>normal(make('radar',[[1,2,6]],{maxValue:5})),/最大/);
});
test('ヒストグラムは、左の値以上、右の値未満で数える',()=>{
  const {bins,step}=C.bins([0,4.9,5,9,10,20],5);assert.equal(step,5);assert.deepEqual(bins.map(b=>[b.from,b.to,b.count]),[[0,5,2],[5,10,2],[10,15,1],[15,20,0],[20,25,1]]);
  assert.deepEqual(C.bins([.1,.2,.3],.1).bins.map(b=>b.count),[1,1,1]);assert.deepEqual(C.bins([-3,-1,2],2).bins.map(b=>[b.from,b.count]),[[-4,1],[-2,1],[0,0],[2,1]]);
  for(const values of [[7],[7,7,7],[1,1000],Array.from({length:200},(_,i)=>i*i),[.001,.002]]){const r=C.bins(values);assert.equal(r.bins.reduce((n,b)=>n+b.count,0),values.length);assert.ok(r.bins.length<=20,JSON.stringify(values));clean(layout(make('histogram',[values])),600,'histogram')}
});
test('ウォーターフォールは、増減を足して合計を出す',()=>{
  const rows=(values,totals)=>C.steps(normal(make('waterfall',[values],totals?{totals}:{}))).map(s=>[s.from,s.to,s.value,!!s.total]);
  assert.deepEqual(rows([100,30,-50,999],[0,3]),[[0,100,100,true],[100,130,30,false],[130,80,-50,false],[0,80,80,true]]);
  assert.deepEqual(rows([.1,.2]),[[0,.1,.1,false],[.1,.3,.2,false],[0,.3,.3,true]]);assert.deepEqual(rows([5,null])[1],[5,5,null,false]);
  const l=layout(make('waterfall',[[10,-30,5]]));clean(l,600,'waterfall');assert.ok(l.axis.min<=-20);assert.deepEqual(l.texts.filter(t=>t.value).map(t=>t.text),['+10','-30','+5','-15']);
});
test('パレート図は大きい順で、その他を最後に置き、累積は100%で終わる',()=>{
  const data=normal(make('pareto',[[10,40,30,20]],{categories:['a','b','その他','c'],threshold:80})),{order,share,total}=C.pareto(data);
  assert.deepEqual(order,[1,3,0,2]);assert.equal(total,100);assert.deepEqual(share,[40,60,70,100]);const l=layout(data);clean(l,600,'pareto');assert.ok(l.shapes.some(s=>s.kind==='rule'));
  assert.throws(()=>normal(make('pareto',[[1,-1]])));assert.throws(()=>normal(make('pareto',[[1]],{threshold:120})));
});
test('ヒートマップの濃さは値の順で、負の値があるときは0から両側へ分ける',()=>{
  const cells=l=>l.shapes.filter(s=>s.kind==='cell'&&!s.key),l=layout(make('heatmap',[[1,2],[3,null]]));
  assert.deepEqual(cells(l).map(c=>c.heat?.t??null),[0,.5,1,null]);clean(l,600,'heatmap');
  assert.deepEqual(cells(layout(make('heatmap',[[-4,2]]))).map(c=>[c.heat.t,c.heat.down]),[[1,true],[.5,false]]);
  clean(layout(make('heatmap',Array.from({length:6},(_,i)=>Array.from({length:24},(_,j)=>i*j)))),600,'big');
});
test('ゲージは範囲の中の割合で、範囲の外の値は端で止めて知らせる',()=>{
  const g=(v,more)=>layout(make('gauge',[[v]],{max:200,...more}));near(g(50).share,.25);near(g(50,{min:-100}).share,.5);clean(g(150,{target:180,unit:'万円'}),600,'gauge');
  assert.equal(g(300).share,1);assert.equal(g(300).notes.length,1);assert.equal(g(50).notes.length,0);
  for(const more of [{max:undefined},{max:0},{min:200},{target:'x'}])assert.throws(()=>normal(make('gauge',[[50]],{max:200,...more})),JSON.stringify(more));
  assert.equal(P.editable({part:'chart',data:normal(make('gauge',[[5]],{max:9}))}).add,null);
});
test('ファネルの幅は数に比例し、率は前の段と最初の段に対して出す',()=>{
  const data=normal(make('funnel',[[200,50,0,10]])),l=layout(data),s=C.stages(data);near(bars(l)[0].w/bars(l)[1].w,4);
  assert.deepEqual(s.map(x=>x.rate),[null,.25,0,null]);assert.equal(s[3].whole,.05);clean(l,600,'funnel');assert.ok(!layout({...data,rate:false}).texts.some(t=>t.rate));
});
test('複合グラフの線の数値は棒に重ならず、省いた棒の数値は知らせる',()=>{
  for(const [name,a,b] of [['近い',[1100,1250,1350],[1180,1210,1260]],['下がる',[9,8,2,1],[1,5,8,9]],['同じ',[5,5,5,5],[5,5,5,5]],['多い',Array.from({length:12},(_,i)=>i*90+40),Array.from({length:12},(_,i)=>1200-i*80)],['負',[-5,4,3],[1,2,-3]]])for(const w of [320,600,888]){
    const l=layout(make('combo',[a,b],{lineSeries:[1]}),w,300),line=l.texts.filter(t=>t.value&&t.bold),shown=l.texts.filter(t=>t.value&&!t.bold);clean(l,w,name);
    for(const t of line)for(const s of bars(l))assert.ok(!meet(box(t),{x0:s.x,x1:s.x+s.w,y0:s.y,y1:s.y+s.h}),`${name} ${w} ${t.text}`);
    assert.equal(shown.length<a.length,/棒の/.test(l.notes.join()),`${name} ${w}: ${shown.length} ${l.notes}`);assert.equal(line.length<b.length,/線の/.test(l.notes.join()),`${name} ${w}`);
  }
  assert.ok(!layout(make('combo',[[1,2],[3,4]],{lineSeries:[1],showValues:false})).notes.length);
});
test('カードは、目標と前回に比べた率をアプリが計算する',()=>{
  const say=(card,lang)=>P.comparisons(card,{lang}).map(a=>a.join(' '));
  assert.deepEqual(say({value:'1,350',unit:'人',target:'1,200',previous:'1,250'}),['目標 1,200 （目標の112.5%）','前回 1,250 （+8%）']);
  assert.deepEqual(say({value:'42',unit:'%',previous:'38.5'}),['前回 38.5% （+3.5ポイント）']);assert.deepEqual(say({value:'5',previous:'0'}),['前回 0 （+5）']);
  assert.deepEqual(say({value:'約5',target:'4'}),['目標 4 ']);assert.deepEqual(say({value:'5'}),[]);assert.match(say({value:'3',target:'4'},'en')[0],/75% of target/);
  assert.throws(()=>P.normalize({part:'cards',data:{cards:[{head:'a',value:'1',target:'多め'}]}}),/目標は、数値だけ/);
});
test('1文字だけの行を作らない',()=>{
  const last=(text,size,w)=>P.wrap(text,size,w).at(-1);
  assert.ok(last('予約確定を連絡する',16,16*8.2).length>1);assert.equal(P.wrap('予約確定を連絡する',16,16*8.2).join(''),'予約確定を連絡する');assert.equal(P.wrap('予約確定を連絡する',16,16*8.2).length,2);
  assert.equal(last('あいう',16,20).length,1); // 1文字しか入らない幅では、そのまま
});
