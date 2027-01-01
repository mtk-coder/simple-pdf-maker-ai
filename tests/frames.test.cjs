// 枠の図（SWOTなど）とポジショニングマップの配置、検証、手直し。
const test=require('node:test');
const assert=require('node:assert/strict');
const D=require('../public/design.js'),P=require('../public/parts.js'),T=require('../public/types.js');
const {frames,partLimits}=require('../public/slide-types.json');

const sizes=D.defaultSizes(),forms=Object.keys(frames);
const normal=data=>P.normalize({part:'frame',data}).data;
const layout=(data,w=888,h=300)=>P.sceneLayout({part:'frame',data:normal(data)},w,h,sizes);
const box=t=>{const w=P.textWidth(t.text,t.size),x=t.anchor==='middle'?t.x-w/2:t.anchor==='end'?t.x-w:t.x;return {text:t.text,x0:x,x1:x+w,y0:t.y-t.size/2,y1:t.y+t.size/2}};
const meet=(a,b)=>!(a.x1<=b.x0+.5||b.x1<=a.x0+.5||a.y1<=b.y0+.5||b.y1<=a.y0+.5),rect=s=>({x0:s.x,x1:s.x+s.w,y0:s.y,y1:s.y+s.h});
const full=(form,text)=>({form,title:'題',source:'出典',cells:frames[form].cells.map((_,i)=>({body:text(i)})),...(form==='matrix'?{xAxis:'手間',yAxis:'効果'}:{})});
function clean(l,w,name){
  const all=l.texts.map(box);for(const a of all)assert.ok(a.x0>=-1&&a.x1<=w+1&&a.y0>=-1&&a.y1<=l.needed+1,`${name} はみ出し ${JSON.stringify(a)}`);
  all.forEach((a,i)=>all.slice(i+1).forEach(b=>assert.ok(!meet(a,b),`${name} 重なり ${a.text} / ${b.text}`)));
}

test('区画の数と名前は、フォームの選択肢と同じ',()=>{
  for(const type of T.defs.types.filter(t=>t.tools?.put_frame&&t.tools.put_frame.form!=='map')){
    const f=frames[type.tools.put_frame.form],options=T.layers(type)[2].fields.find(x=>x.type==='rows').columns.find(c=>c.type==='choice').options;
    assert.deepEqual(f.heads,options.map(o=>o.label),type.id);assert.equal(f.en.length,f.heads.length);for(const p of [f,f.narrow].filter(Boolean))assert.equal(p.cells.length,f.heads.length);
  }
});
test('どの幅と文の長さでも、文字は自分の区画に入り、区画は重ならない',()=>{
  for(const form of forms)for(const w of [320,667,888])for(const [name,text] of [['短い',()=>'短い'],['箇条書き',i=>'・1つ目の項目\n'+'少し長い2つ目の項目です'.repeat(i%4+1)+'\n\n- three items'],['空き',i=>i%3?'':'中身'.repeat(40)]]){
    const l=layout(full(form,text),w),at=`${form} ${w} ${name}`,boxes=l.shapes.filter(s=>s.cell!==undefined);assert.ok(l.fits,at);clean(l,w,at);assert.equal(boxes.length,frames[form].cells.length);
    boxes.forEach((a,i)=>boxes.slice(i+1).forEach(b=>assert.ok(a.kind==='chevron'&&b.kind==='chevron'||!meet(rect(a),rect(b)),at)));
    for(const t of l.texts.filter(t=>t.cell!==undefined)){const b=box(t),r=rect(boxes.find(s=>s.cell===t.cell));assert.ok(b.x0>=r.x0&&b.x1<=r.x1&&b.y0>=r.y0&&b.y1<=r.y1,`${at} ${t.text}`)}
    for(const s of l.shapes.filter(s=>s.arrow))for(const b of boxes){const xs=s.points.map(p=>p[0]),ys=s.points.map(p=>p[1]);assert.ok(!meet({x0:Math.min(...xs)-1,x1:Math.max(...xs)+1,y0:Math.min(...ys)-1,y1:Math.max(...ys)+1},rect(b)),at)}
  }
});
test('英語の資料では、区画の名前も英語になる',()=>{
  const l=layout({...full('swot',()=>'text'),lang:'en'});for(const w of frames.swot.en)assert.ok(l.texts.some(t=>t.text===w));assert.ok(!l.texts.some(t=>t.text==='強み'));
});
const map=(points,more={})=>({form:'map',points:points.map(([head,x,y])=>({head,x,y})),xAxis:'価格',yAxis:'広さ',...more});
test('ポジショニングマップの位置は、数値か順番だけで決まる',()=>{
  const [a,b,c]=layout(map([['a',100,1],['b',200,2],['c',400,3]])).points;assert.ok(Math.abs((c.x-a.x)/(b.x-a.x)-3)<1e-6);assert.ok(Math.abs((a.y-b.y)-(b.y-c.y))<1e-6);
  const l=layout(map([['a',1,1],['b',2,3],['c',3,2]],{ordinal:['x','y'],own:1}));assert.ok(Math.abs(l.points[1].x-l.points[0].x-(l.points[2].x-l.points[1].x))<1e-6);assert.ok(l.texts.some(t=>t.text.includes('入力にある順番')));assert.ok(!layout(map([['a',1,1]])).texts.some(t=>t.text.includes('入力にある順番')));
  assert.equal(l.shapes.filter(s=>s.tone==='mark').length,1);
});
test('点が多くても名前は重ならず、省いた数を示す',()=>{
  const l=layout(map(Array.from({length:partLimits.points},(_,i)=>[`長い名前の店${i}`,50+Math.sin(i*7)*(i%3?5:40),50+Math.cos(i*5)*(i%4?5:40)])),667,360);clean(l,667,'多い');assert.ok(l.lost>0);assert.ok(l.texts.some(t=>t.text.includes(`${l.lost}個`)));
});
test('不正な図は、場所を付けて断る',()=>{
  const ok=full('swot',()=>'a');
  for(const [data,reason] of [[{...ok,form:'pest'},/枠の形/],[{...ok,form:'__proto__'},/枠の形/],[{...ok,cells:ok.cells.slice(1)},/4個/],[{...ok,cells:[null,{},{},{}]},/1番目の区画/],[{...ok,cells:[{},{},{},{}]},/中身/],[{...ok,cells:[{body:5},{},{},{}]},/文字列/],
    [map([['a','1',2]]),/横の値/],[map([['a',1,Infinity]]),/縦の値/],[map([]),/点/],[map([['a',1,1]],{own:3}),/自社/],[map([['a',1,1]],{ordinal:['z']}),/順番だけ/]])assert.throws(()=>normal(data),reason);
  assert.deepEqual(Object.keys(normal({...ok,evil:1,xAxis:'x'})).sort(),['cells','form','source','title']);
});
test('右パネルで、区画の名前と内容、点の位置を直せる',()=>{
  const data=normal(full('swot',()=>'a')),e=P.editable({part:'frame',data}),row=e.sections.find(s=>s.key==='r0'),f=k=>row.fields.find(x=>x.key===k);
  assert.equal(e.add,null);assert.equal(f('name').get(data),'強み');f('name').set(data,'得意');f('body').set(data,'新しい');assert.deepEqual(data.cells[0],{head:'得意',body:'新しい'});f('name').set(data,'強み');assert.ok(!('head' in data.cells[0]));
  const m=normal(map([['a',1,1],['b',2,2]],{own:1})),p=P.editable({part:'frame',data:m});p.sections.find(s=>s.key==='r0').remove.run(m);assert.equal(m.own,0);assert.throws(()=>p.sections.find(s=>s.key==='r0').fields.find(x=>x.key==='x').set(m,'右の方'),/数値ではありません/);
});
