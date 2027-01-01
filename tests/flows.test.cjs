// 流れ図と時間軸の計算。日付の順、棒の長さ、重なり、線の交わりを、描く前の位置で確かめる。
const test=require('node:test');
const assert=require('node:assert/strict');
const D=require('../public/design.js'),P=require('../public/parts.js'),F=require('../public/flows.js');

const sizes=D.defaultSizes(),near=(a,b,message)=>assert.ok(Math.abs(a-b)<1e-6,`${message??''} ${a} ${b}`);
const normal=(part,data)=>P.normalize({part,data}).data,layout=(part,data,w=920,h=300)=>P.sceneLayout({part,data:normal(part,data)},w,h,sizes);
const textBox=t=>{const w=P.textWidth(t.text,t.size),x=t.anchor==='middle'?t.x-w/2:t.anchor==='end'?t.x-w:t.x;return {x0:x,x1:x+w,y0:t.y-t.size/2,y1:t.y+t.size/2,text:t.text}};
const hit=(a,b,g=.5)=>a.x0<b.x1-g&&b.x0<a.x1-g&&a.y0<b.y1-g&&b.y0<a.y1-g;
const inside=([x,y],b,g=0)=>x>b.x0-g&&x<b.x1+g&&y>b.y0-g&&y<b.y1+g;
const along=points=>points.slice(1).flatMap((b,i)=>Array.from({length:21},(_,k)=>[points[i][0]+(b[0]-points[i][0])*k/20,points[i][1]+(b[1]-points[i][1])*k/20]));
const cross=(a,b)=>{const d=(p,q,r)=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);for(let i=1;i<a.length;i++)for(let j=1;j<b.length;j++){const [p,q,r,s]=[a[i-1],a[i],b[j-1],b[j]];if(d(p,q,r)*d(p,q,s)<-1e-6&&d(r,s,p)*d(r,s,q)<-1e-6)return true}return false};
// 文字は枠からはみ出さず、重ならない。線は、箱にも文字にも、ほかの線にも重ならない。
function clean(l,w,name){
  const texts=l.texts.map(textBox);assert.ok(l.fits,name+' fits');
  for(const t of texts)assert.ok(t.x0>=-1&&t.x1<=w+1&&t.y0>=-1&&t.y1<=l.needed+1,`${name} はみ出し ${t.text} ${JSON.stringify(t)} ${l.needed}`);
  texts.forEach((a,i)=>texts.slice(i+1).forEach(b=>assert.ok(!hit(a,b),`${name} 文字の重なり ${a.text} / ${b.text}`)));
  const boxes=l.shapes.filter(s=>['box','chevron'].includes(s.kind)).map(s=>({x0:s.x,x1:s.x+s.w,y0:s.y,y1:s.y+s.h}));
  if(l.shapes.some(s=>s.kind==='box'))boxes.forEach((a,i)=>boxes.slice(i+1).forEach(b=>assert.ok(!hit(a,b),name+' 箱の重なり')));
  const links=l.shapes.filter(s=>s.kind==='line'&&(s.arrow||s.leader!==undefined));
  for(const s of links)for(const p of along(s.points)){assert.ok(!boxes.some(b=>inside(p,b)),name+' 線と箱');assert.ok(!texts.some(t=>inside(p,t)),`${name} 線と文字`)}
  links.forEach((a,i)=>links.slice(i+1).forEach(b=>assert.ok(!cross(a.points,b.points),name+' 線の交差')));
}
const steps=(n,more)=>Array.from({length:n},(_,i)=>({head:`段の名前${i+1}`,...(more?{body:'ここに、することを短く書きます。'.repeat(1+i%3),owner:i%2?'受付':'ホール係'}:{})}));

test('流れ図は、段の数、向き、幅を変えても、箱、文字、線が重ならない',()=>{
  for(const w of [480,666,920])for(const n of [1,2,3,5,7,12])for(const more of [false,true])for(const direction of ['horizontal','vertical'])for(const shape of ['arrow','chevron'])for(const numbered of [false,true]){
    const data={shape,direction,numbered,steps:steps(n,more),title:'図の題',source:'架空の店',...(shape==='arrow'?{start:'始まり',goal:'終わり'}:{current:n-1})},l=layout('flow',data,w,200),name=[w,n,more,direction,shape,numbered].join();
    clean(l,w,name);if(shape==='arrow')assert.equal(l.shapes.filter(s=>s.arrow).length,n+1,name);
  }
});
test('循環図は、段が輪に並び、最後から最初へ戻る。線は箱と中央の言葉を避ける',()=>{
  for(const w of [480,666,920])for(let n=2;n<=8;n++)for(const more of [false,true])for(const h of [200,500]){
    const l=layout('flow',{shape:'cycle',steps:steps(n,more),center:'毎月の見直し'},w,h);clean(l,w,`循環 ${w} ${n} ${more} ${h}`);assert.equal(l.shapes.filter(s=>s.arrow).length,n);
  }
  assert.throws(()=>normal('flow',{shape:'cycle',steps:steps(9)}),/8個まで/);
});
test('折り返しは、英単語を切らず、句読点を行の頭に置かない',()=>{
  const {fold}=F.make({textWidth:P.textWidth,lineOf:n=>n*1.4,words:()=>({})});
  assert.deepEqual(fold('open the reservation list',10,80),['open the','reservation','list']);
  for(const line of fold('窓を開け、床を掃き、机を拭く。（入口も）'.repeat(3),10,73)){assert.doesNotMatch(line,/^[、。）]/);assert.doesNotMatch(line,/（$/)}
  assert.equal(fold('あいうえお。'.repeat(20),10,50).join(''),'あいうえお。'.repeat(20));
});

const day=s=>Date.parse(s+'T00:00:00Z')/86400000;
test('時間軸は、入力の順によらず日付の順に並べ、点の間隔は日数に比例する',()=>{
  const items=[{date:'2027-07-10',head:'C'},{date:'2027-04-20',head:'A'},{date:'2027-05',head:'B'},{date:'2028',head:'D'}];
  for(const direction of ['horizontal','vertical']){
    const l=layout('timeline',{form:'list',direction,items}),dots=l.shapes.filter(s=>s.kind==='dot');assert.deepEqual(dots.map(d=>items[d.item].head),['A','B','C','D']);clean(l,920,direction);
    const at=direction==='vertical'?dots.map(d=>d.y):dots.map(d=>d.x);assert.deepEqual([...at].sort((a,b)=>a-b),at);
    if(direction==='horizontal'){const unit=(at[3]-at[0])/(day('2028-01-01')-day('2027-04-20'));near(at[1]-at[0],unit*(day('2027-05-01')-day('2027-04-20')));near(at[2]-at[0],unit*(day('2027-07-10')-day('2027-04-20')))}
  }
});
test('点が片寄っても、説明への線は交わらず、文字も重ならない',()=>{
  for(const dates of [['1950','2019','2020','2021','2022'],['2027-04-01','2027-04-01','2027-04-02','2030'],['2001'],['1900','2000','2000','2000','2000','2001','2100']])
    for(const w of [666,920])clean(layout('timeline',{form:'list',items:dates.map((date,i)=>({date,head:`出来事${i+1}`,body:'短い説明を書きます'}))},w,200),w,dates.join());
  assert.equal(layout('timeline',{form:'list',direction:'horizontal',items:Array.from({length:12},(_,i)=>({date:String(2000+i),head:'x'}))}).horizontal,false);
});
test('棒の長さは期間の日数に比例し、年月だけの終わりは月末まで含む',()=>{
  const items=[{date:'2027-05-12',end:'2027-06-20',head:'床',lane:'A'},{date:'2027-04',end:'2027-04',head:'見積もり',lane:'A'},{date:'2027-06-10',head:'1日だけ',lane:'B'},{date:'2027-02',end:'2028',head:'全体',lane:'B'}],days=[40,30,1,day('2029-01-01')-day('2027-02-01')];
  for(const form of ['bars','lanes'])for(const unit of [undefined,'day','week','month','quarter','year']){
    const l=layout('timeline',{form,items,...(unit?{unit}:{}),milestones:[{date:'2027-07-10',head:'再開'}]}),scale=l.plot.w/(l.range.to-l.range.from);
    const bars=l.shapes.filter(s=>s.kind==='bar');assert.equal(bars.length,4);for(const b of bars){near(b.w,days[b.item]*scale,'長さ');near(b.x,l.plot.x+(b.from-l.range.from)*scale,'始まり')}
    const mark=l.shapes.find(s=>s.kind==='diamond');near(mark.x,l.plot.x+(day('2027-07-10')-l.range.from)*scale);
    if(form==='bars')assert.deepEqual(bars.map(b=>b.item),[3,1,0,2]);assert.ok(F.UNITS.indexOf(l.unit)>=F.UNITS.indexOf(unit??'day'));clean(l,920,`${form} ${unit}`);
  }
});
test('同じ分野の重なる期間は段を分け、節目の名前は線にも重ならない',()=>{
  for(const w of [480,666,920])for(const form of ['bars','lanes']){
    const items=Array.from({length:14},(_,i)=>({date:`2027-${String(1+i*5%11).padStart(2,'0')}-${String(1+i*7%27).padStart(2,'0')}`,end:`2027-${String(Math.min(12,2+i*5%11+i%3)).padStart(2,'0')}`,head:`取り組みの名前${i+1}`.repeat(1+i%2),lane:['店内','持ち帰り','事務'][i%3]}));
    const milestones=Array.from({length:6},(_,i)=>({date:`2027-${String(5+i%3).padStart(2,'0')}-${10+i*3}`,head:`節目${i+1}`})),l=layout('timeline',{form,items,milestones},w,300);clean(l,w,`${form} ${w}`);
    const bars=l.shapes.filter(s=>s.kind==='bar').map(s=>({x0:s.x,x1:s.x+s.w,y0:s.y,y1:s.y+s.h}));bars.forEach((a,i)=>bars.slice(i+1).forEach(b=>assert.ok(!hit(a,b),'棒の重なり')));
    for(const t of l.texts.map(textBox))for(const b of bars)assert.ok(!hit(t,b),`棒と文字 ${t.text}`);
    for(const s of l.shapes.filter(s=>s.dash))for(const t of l.texts.filter(t=>t.mark!==undefined).map(textBox))assert.ok(!along(s.points).some(p=>inside(p,t)),'節目の線と名前');
  }
});
test('年のない日付は、年をまたいでも起きる順に並べる',()=>{
  const l=layout('timeline',{form:'list',direction:'vertical',items:['--01','--11-20','--12','--02-03'].map((date,i)=>({date,head:String(i)}))});
  assert.deepEqual(l.items.map(i=>i.head),['1','2','0','3']);assert.ok(l.texts.some(t=>t.text==='11月20日'));assert.ok(!l.texts.some(t=>/年/.test(t.text)));
  const bars=layout('timeline',{form:'bars',items:[{date:'--11',end:'--02',head:'冬'}]});near(bars.items[0].to-bars.items[0].from,day('2001-03-01')-day('2000-11-01'));
});
test('不正な流れ図と時間軸は、場所を付けて断る',()=>{
  const bad=[['flow',{steps:[]},/段がありません/],['flow',{steps:[{}]},/1つもありません/],['flow',{steps:[{head:5}]},/1番目の段の名前/],['flow',{steps:[{head:'a'}],current:1},/current/],['flow',{steps:[{head:'a'}],shape:'x'},/形/],['flow',{steps:[{head:'a'}],direction:'x'},/向き/],
    ['timeline',{form:'x',items:[]},/形/],['timeline',{form:'list',items:[{date:'来月'}]},/1番目の項目の日付/],['timeline',{form:'list',items:[{date:'2027-02-30'}]},/日付/],['timeline',{form:'bars',items:[{date:'2027-05',end:'2027-04'}]},/終了が開始より前/],['timeline',{form:'list',items:[{date:'2027'},{date:'--04'}]},/年なし/],['timeline',{form:'bars',items:[{date:'2027'}],milestones:[{date:'x'}]},/節目の日付/],['timeline',{form:'bars',items:[{date:'2027'}],unit:'hour'},/単位/]];
  for(const [part,data,reason] of bad)assert.throws(()=>normal(part,data),reason,JSON.stringify(data));
  assert.deepEqual(normal('flow',{steps:[{head:'a',evil:1}],evil:2}),{shape:'arrow',title:'',source:'',steps:[{head:'a'}]});
  for(const [text,value] of [['2027年4月1日','2027-04-01'],['2027/4','2027-04'],['4月1日','--04-01'],['--04','--04'],['２０２７','2027'],['2月30日',null],['来月',null],['5','']])assert.equal(F.readDate(text),value||null,text);
});
test('右パネルの欄で、日付と段を直せる。読めない日付は理由を出す',()=>{
  const data=normal('timeline',{form:'bars',items:[{date:'2027-04',end:'2027-05',head:'A'}],milestones:[{date:'2027-06',head:'M'}]}),edit=P.editable({part:'timeline',data}),item=edit.sections[1],[from,to]=item.fields;
  assert.equal(from.get(data),'2027年4月');from.set(data,'2027/3/2');assert.equal(data.items[0].date,'2027-03-02');to.set(data,'');assert.ok(!('end' in data.items[0]));assert.throws(()=>from.set(data,'いつか'),/日付として読めません/);
  assert.match(edit.sections[2].label(data),/節目1 M/);edit.add.run(data);assert.equal(normal('timeline',data).items.length,2);
  const flow=normal('flow',{steps:steps(3),current:2}),panel=P.editable({part:'flow',data:flow});panel.sections[1].remove.run(flow);assert.equal(flow.current,1);panel.sections[2].remove.run(flow);assert.ok(!('current' in flow));
});
