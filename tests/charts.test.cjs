// 円、折れ線、面、積み上げ、複合、ランキングの計算と、桁区切りの既定。
const test=require('node:test');
const assert=require('node:assert/strict');
const D=require('../public/design.js'),P=require('../public/parts.js'),T=require('../public/theme.js');

const sizes=D.defaultSizes(),near=(a,b,message)=>assert.ok(Math.abs(a-b)<1e-6,`${message??''} ${a} ${b}`);
const make=(kind,values,more={})=>({kind,categories:values[0].map((_,i)=>`項目${i+1}`),series:values.map((v,i)=>({name:values.length>1?`系列${i+1}`:'',values:v})),...more});
const normal=data=>P.normalize({part:'chart',data}).data;
const layout=(data,w=600,h=360)=>P.barLayout(normal(data),w,h,sizes);
const box=t=>{const w=P.textWidth(t.text,t.size),x=t.anchor==='middle'?t.x-w/2:t.anchor==='end'?t.x-w:t.x;return {x0:x,x1:x+w,y0:t.y-t.size/2,y1:t.y+t.size/2}};
// 文字が枠からはみ出さず、互いに重ならない。
function clean(l,w,name){
  assert.ok(l.fits,name+' fits');const all=l.texts.map(t=>({...box(t),text:t.text}));
  for(const a of all)assert.ok(a.x0>=-1&&a.x1<=w+1&&a.y0>=-1&&a.y1<=l.needed+1,`${name} はみ出し ${a.text} ${JSON.stringify(a)}`);
  all.forEach((a,i)=>all.slice(i+1).forEach(b=>assert.ok(a.x1<=b.x0+.5||b.x1<=a.x0+.5||a.y1<=b.y0+.5||b.y1<=a.y0+.5,`${name} 重なり ${a.text} / ${b.text}`)));
}
const numbers=d=>[...d.matchAll(/-?\d+(?:\.\d+)?/g)].map(Number);

test('円の角度は割合どおりで、合計は360度になる',()=>{
  for(const kind of ['pie','donut'])for(const values of [[210,675,165,300],[1,1,1],[5],[0,3,0],[.1,.2,.3],[1e12,1]]){
    const l=layout(make(kind,[values])),total=values.reduce((a,b)=>a+b,0);
    near(l.total,total,'合計');near(l.slices.at(-1).to,360);
    l.slices.forEach((s,i)=>{near(s.to-s.from,values[i]/total*360,'角度');near(s.from,i?l.slices[i-1].to:0,'続き')});
    // 描いた線の端も、計算した角度にある。
    const [cx,cy]=l.center,drawn=l.shapes.filter(s=>s.to-s.from<359.99);
    for(const s of drawn){const n=numbers(s.d),[x,y]=kind==='pie'?[n[2],n[3]]:[n[0],n[1]],angle=(Math.atan2(x-cx,cy-y)*180/Math.PI+360)%360;assert.ok(Math.abs(angle-s.from)<.1||Math.abs(angle-s.from-360)<.1||Math.abs(angle-s.from+360)<.1,`${angle} ${s.from}`)}
    clean(l,600,kind);
  }
});
test('円は6つまで。多いときは小さい順に「その他」へまとめ、何をまとめたかを書く',()=>{
  const l=layout(make('donut',[[210,60,85,25,30,6,4]],{unit:'万円'}));
  assert.deepEqual(l.slices.map(s=>s.name),['項目1','項目2','項目3','項目4','項目5','その他']);near(l.slices.at(-1).value,10);near(l.total,420);
  const words=l.texts.map(t=>t.text).join(' ');assert.match(words,/その他: 項目6、項目7/);assert.match(words,/420万円/);assert.match(words,/50\.0%/);
  assert.equal(layout(make('pie',[[1,2,3,4,5,6]])).slices.length,6);
  assert.ok(!layout(make('donut',[[1,2]],{center:'none'})).texts.some(t=>t.total));
});
test('円の値がない項目は「—」で残し、割合には入れない。丸めで100%にならないときは書く',()=>{
  const l=layout(make('pie',[[1,null,1,1]]));near(l.slices[0].to,120);assert.ok(l.texts.some(t=>t.text==='—'));
  const words=l.texts.map(t=>t.text).join(' ');assert.match(words,/割合に含めていません/);assert.match(words,/100%にならない/);
  assert.doesNotMatch(layout(make('pie',[[1,1]])).texts.map(t=>t.text).join(' '),/100%にならない/);
});
test('折れ線は、値のない所で切れ、0で埋めない',()=>{
  const l=layout(make('line',[[10,20,null,40,null,60,70]])),lines=l.shapes.filter(s=>s.kind==='line'),dots=l.shapes.filter(s=>s.kind==='dot');
  assert.equal(lines.length,2);assert.deepEqual(dots.map(d=>d.category),[0,1,3,5,6]);assert.ok(l.texts.some(t=>t.text.includes('値がありません')));
  const unit=l.plot.h/(l.axis.max-l.axis.min);dots.forEach(d=>near(l.plot.y+l.axis.max*unit-d.y,[10,20,0,40,0,60,70][d.category]*unit,'高さ'));
  const gap=l.points[0][2];assert.equal(gap,null);
  for(const s of lines)for(let i=0,n=numbers(s.d);i<n.length;i+=2)assert.ok(dots.some(d=>Math.abs(d.x-n[i])<.01&&Math.abs(d.y-n[i+1])<.01));
  assert.ok(!layout(make('line',[[1,2]])).texts.some(t=>t.text.includes('値がありません')));
});
test('折れ線の軸は0から始め、選んだときだけ途中から始めて、そのことを書く',()=>{
  assert.equal(layout(make('line',[[980,1010]])).axis.min,0);
  const l=layout(make('line',[[980,1010]],{fromZero:false}));assert.ok(l.axis.min>0&&l.axis.min<=980&&l.axis.max>=1010);assert.ok(l.texts.some(t=>t.text.includes('0から始まっていません')));
  assert.ok(!layout(make('line',[[-5,10]],{fromZero:false})).texts.some(t=>t.text.includes('0から始まっていません')));
  for(const v of [[5,5],[0,0],[-3,-3]])assert.ok(Number.isFinite(layout(make('line',[v],{fromZero:false})).axis.max));
  assert.ok(!('fromZero' in normal(make('line',[[1,2]],{fromZero:true})))&&!('fromZero' in normal(make('bar',[[1,2]],{fromZero:false}))));
});
test('積み上げは、区切りの長さが数値に比例し、合計に一致する。負の値は下に積む',()=>{
  for(const direction of ['vertical','horizontal']){
    const values=[[1200,-50,0],[800,30,5],[null,20,7]],l=layout(make('bar',values,{stack:'value',direction})),span=(direction==='vertical'?l.plot.h:l.plot.w)/(l.axis.max-l.axis.min);
    assert.deepEqual(l.stacks.map(s=>s.total),[2000,0,12]);assert.deepEqual([l.stacks[1].up,l.stacks[1].down],[50,-50]);
    for(const b of l.shapes){const size=direction==='vertical'?b.h:b.w,full=Math.abs(b.value)*span;assert.ok(size<=full+1e-6&&size>=Math.max(0,full-2-1e-6))}
    assert.match(l.texts.map(t=>t.text).join(' '),/値のない系列を除いて/);clean(l,600,direction);
  }
});
test('割合の棒は、どの分類も合計100%。合計が0の分類は「—」',()=>{
  const l=layout(make('bar',[[1,0,3],[2,0,1]],{stack:'share'}));
  near(l.stacks[0].up,100);near(l.stacks[0].parts[0].value,100/3);near(l.stacks[2].parts[0].value,75);assert.deepEqual(l.stacks[1].parts,[null,null]);assert.ok(l.texts.some(t=>t.text==='—'));
});
test('面は、積み上げると上の線が合計になり、値が欠けた分類で切れる',()=>{
  const l=layout(make('area',[[10,20,30,40],[1,2,null,4]],{stack:'value'}));assert.deepEqual(l.stacks.map(s=>s.total),[11,22,null,44]);assert.equal(l.shapes.filter(s=>s.kind==='area').length,4);
  assert.equal(layout(make('area',[[10,20,30],[1,2,3]])).shapes.filter(s=>s.kind==='area').length,2);
});
test('複合は、左右の目盛りの線がそろい、0の高さが同じで、棒と線がそれぞれの軸に合う',()=>{
  for(const values of [[[1100,1250],[1180,1210]],[[-5,10],[3,900]],[[0,0],[.1,.2]]]){
    const l=layout(make('combo',values,{lineSeries:[1],unit:'人',lineUnit:'円'}));assert.equal(l.axis.ticks.length,l.rightAxis.ticks.length);assert.equal(l.axis.ticks.indexOf(0),l.rightAxis.ticks.indexOf(0));assert.ok(l.axis.ticks.includes(0));
    const right=l.plot.h/(l.rightAxis.max-l.rightAxis.min),left=l.plot.h/(l.axis.max-l.axis.min);
    for(const s of l.shapes){if(s.kind==='dot')near(l.plot.y+(l.rightAxis.max-values[1][s.category])*right,s.y);if(s.kind==='bar')near(s.h,Math.abs(s.value)*left)}
    assert.match(l.texts.map(t=>t.text).join(' '),/左軸: 人.*右軸: 円/);clean(l,600,'combo');
  }
});
test('ランキングは大きい順に並べ、同じ値は同じ順位にし、強調は項目に付いていく',()=>{
  const data=make('bar',[[412,538,365,365,null,178]],{sort:'desc',top:4,direction:'horizontal',emphasis:[1]}),r=P.charts.ranked(normal(data));
  assert.deepEqual(r.categories,['1. 項目2','2. 項目1','3. 項目3','3. 項目4']);assert.deepEqual(r.emphasis,[0]);assert.deepEqual(r.series[0].values,[538,412,365,365]);
  assert.ok(layout(data).texts.some(t=>t.text==='全6件のうち、上位4件'));assert.deepEqual(data.series[0].values[0],412);
  assert.equal(P.charts.ranked(normal({...data,top:undefined})).categories.at(-1),'項目5');
});
test('描けない組み合わせは断る',()=>{
  const bad=[[make('pie',[[1],[2]]),/1つの系列/],[make('pie',[[-1,2]]),/0以上/],[make('donut',[[0,0]]),/0より大きく/],[make('donut',[[1]],{center:'x'}),/中央/],[make('bar',[[1,-2]],{stack:'share'}),/負の値/],[make('area',[[1,-2]],{stack:'value'}),/負の値/],
    [make('bar',[[1]],{stack:'x'}),/積み方/],[make('combo',[[1],[2]]),/複合/],[make('combo',[[1],[2]],{lineSeries:[0,1]}),/複合/],[make('combo',[[1],[null]],{lineSeries:[1]}),/数値が1つも/],[make('bar',[[1]],{sort:'asc'}),/並べ方/],[make('bar',[[1]],{sort:'desc',top:0}),/上位/],[make('line',[[1]],{fromZero:1}),/0から/]];
  for(const [data,reason] of bad)assert.throws(()=>normal(data),reason,JSON.stringify(data));
});
test('項目が多くても長くても、文字は重ならず、はみ出さない',()=>{
  const names=n=>Array.from({length:n},(_,i)=>`${2000+i}年${i%12+1}月`),long=n=>Array.from({length:n},(_,i)=>`とても長い項目の名前その${i+1}`);
  for(const w of [320,600,900])for(const h of [240,400])for(const n of [1,2,12,24])for(const categories of [names(n),long(n)]){
    const v=Array.from({length:n},(_,i)=>1000+i*137%900),u=v.map(x=>x/7),base={categories,emphasis:[n-1],unit:'万円',title:'題の文章'};
    const S=(...a)=>a.map((values,i)=>({name:`系列${i+1}`,values}));
    for(const data of [{kind:'line',series:S(v,v.map(x=>x*.9))},{kind:'area',series:S(v,u),stack:'value'},{kind:'bar',series:S(v,u),stack:'value'},{kind:'bar',series:S(v,u),stack:'share',direction:'horizontal'},{kind:'combo',series:S(v,u),lineSeries:[1]},{kind:'pie',series:S(v)},{kind:'donut',series:S(v)},{kind:'bar',series:S(v),sort:'desc',top:5,direction:'horizontal'}]){
      const l=layout({...base,...data},w,h);if(l.fits)clean(l,w,`${data.kind} ${data.stack??''} ${w} ${h} ${n} ${categories[0]}`);else assert.ok(n>11||w===320,`${data.kind} ${w} ${h} ${n}`);
    }
  }
});

test('桁区切りの既定は、新しい表とカードの数量にだけ付き、番号と年には付かない',()=>{
  const show=(columns,rows,theme={},digits='comma')=>T.tableText({columns:columns.map(label=>({label})),rows},theme,digits).rows;
  assert.deepEqual(show(['項目','金額','年度','電話番号','商品コード'],[['内装','1200000','2027','0312345678','12345']]),[['内装','1,200,000','2027','0312345678','12345']]);
  assert.deepEqual(show(['項目','内容'],[['売上','30000円'],['郵便番号','1500001'],['設立','2015'],['型番','AB-12345'],['説明','2027年に12000人が来店。時給1200円から'],['電話','03-1234-5678'],['来客','15000']]),
    [['売上','30,000円'],['郵便番号','1500001'],['設立','2015'],['型番','AB-12345'],['説明','2027年に12,000人が来店。時給1,200円から'],['電話','03-1234-5678'],['来客','15000']]);
  assert.deepEqual(show(['年','来客数'],[['2026','2027'],['2027','15000']]),[['2026','2,027'],['2027','15,000']]);
  // 以前の表と、「付けない」を選んだ資料は変わらない。
  for(const [theme,digits] of [[{},null],[{digits:'none'},'comma']])assert.deepEqual(show(['金額'],[['30000']],theme,digits),[['30000']]);
  assert.deepEqual(show(['金額'],[['1,500'],['30000円']],{digits:'none'}),T.tableText({columns:[{label:'金額'}],rows:[['1,500'],['30000円']]},{digits:'none'}).rows);
  const card=(value,unit,head='')=>T.cardValue({value,unit,head});
  assert.deepEqual([card('1200000','円'),card('2027','年'),card('2027','','設立'),card('12345','','会員番号'),card('2027','','来客数'),card('15000','人')],['1,200,000','2027','2027','12345','2,027','15,000']);
});
test('桁区切りの目印は、表とカードだけに残り、ほかの値は取り込まない',()=>{
  const table={columns:[{label:'金額'}],rows:[['30000']]},keep=(part,data)=>P.normalize({part,data}).data;
  assert.equal(keep('table',{...table,digits:'comma'}).digits,'comma');assert.ok(!('digits' in keep('table',table))&&!('digits' in keep('table',{...table,digits:'x'})));
  assert.equal(keep('cards',{cards:[{value:'1'}],digits:'comma'}).digits,'comma');assert.ok(!('digits' in keep('chart',make('bar',[[1]],{digits:'comma'}))));
});
