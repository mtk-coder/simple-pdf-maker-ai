// 箱ひげ図、ツリーマップ、サンキー図、特性要因図、絵記号の計算と配置。
const test=require('node:test');
const assert=require('node:assert/strict');
const D=require('../public/design.js'),P=require('../public/parts.js'),C=P.charts,icons=require('../public/icons.js');
const defs=require('../public/slide-types.json'),{partLimits}=defs;

const sizes=D.defaultSizes(),range=n=>Array.from({length:n},(_,i)=>i),near=(a,b,e=1e-6)=>assert.ok(Math.abs(a-b)<=e,`${a} ${b}`);
const normal=(data,part='chart')=>P.normalize({part,data}).data;
const layout=(data,w=888,h=380)=>P.barLayout(normal(data),w,h,sizes);
const box=(names,...values)=>({kind:'box',unit:'分',categories:values[0].map(()=>''),series:values.map((v,i)=>({name:names[i],values:v}))});
const tree=(items,more={})=>({kind:'treemap',unit:'万円',categories:items.map(i=>i[0]),series:[{name:'',values:items.map(i=>i[1])}],...(items.some(i=>i[2])?{groups:items.map(i=>i[2]??'')}:{}),...more});
const flows=(list,more={})=>({kind:'sankey',unit:'件',categories:list.map(f=>f[0]),targets:list.map(f=>f[1]),series:[{name:'',values:list.map(f=>f[2])}],...more});
const bone=(nodes,more={})=>normal({form:'fishbone',center:'待ち時間が長い',nodes,...more},'relation'),draw=(data,w=888,h=380)=>P.sceneLayout({part:'relation',data},w,h,sizes);
const textBox=t=>{const w=P.textWidth(t.text,t.size),x=t.anchor==='middle'?t.x-w/2:t.anchor==='end'?t.x-w:t.x;return {text:t.text,x0:x,x1:x+w,y0:t.y-t.size/2,y1:t.y+t.size/2}};
const meet=(a,b,e=1)=>!(a.x1<=b.x0+e||b.x1<=a.x0+e||a.y1<=b.y0+e||b.y1<=a.y0+e);
function clean(l,w,name){
  const all=l.texts.map(textBox);for(const a of all)assert.ok(a.x0>=-1&&a.x1<=w+1&&a.y0>=-1&&a.y1<=l.needed+1,`${name} はみ出し ${JSON.stringify(a)} ${l.needed}`);
  all.forEach((a,i)=>all.slice(i+1).forEach(b=>assert.ok(!meet(a,b),`${name} 文字の重なり ${a.text} / ${b.text}`)));
}
// 決まった順に出る、でたらめな数。
const dice=seed=>()=>(seed=seed*16807%2147483647)/2147483647,word=(r,n)=>range(n).map(()=>'売上品目店舗東西料理部門企画'[Math.floor(r()*13)]).join('');

test('四分位は、中央値で分けた半分ずつの中央値。ひげは箱の1.5倍まで、その外は点にする',()=>{
  const q=v=>{const {q1,q2,q3,low,high,far}=C.quartiles(v);return [q1,q2,q3,low,high,far]};
  assert.deepEqual(q([7,1,3,5,9,11,13]),[3,7,11,1,13,[]]);assert.deepEqual(q([1,2,3,4]),[1.5,2.5,3.5,1,4,[]]);
  assert.deepEqual(q([10,11,12,13,14,15,40]),[11,13,15,10,15,[40]]);assert.deepEqual(q([-50,1,2,3,4,5]),[1,2.5,4,1,5,[-50]]);assert.deepEqual(q([5]),[5,5,5,5,5,[]]);assert.deepEqual(q([.1,.2]),[.1,.15,.2,.1,.2,[]]);
});
test('箱ひげ図は、同じ目盛りに箱、ひげ、点を描き、件数と読み方を書く',()=>{
  const l=layout(box(['朝','昼','夜'],[1,2,3,4,5,6,30],[10,12,14,16,18,20,22],[5,9,null,null,null,null,null])),s=l.axis,plot=l.ticks.map(t=>t.y1),y=v=>plot[0]+(plot.at(-1)-plot[0])*(v-s.min)/(s.max-s.min);
  const boxes=l.shapes.filter(s=>s.kind==='box'),dots=l.shapes.filter(s=>s.kind==='dot');assert.deepEqual(boxes.map(b=>b.group),[0,1]);near(boxes[1].y,y(20));near(boxes[1].y+boxes[1].h,y(12));
  assert.deepEqual(dots.map(d=>[d.group,d.value]),[[0,30],[2,5],[2,9]]);dots.forEach(d=>near(d.y,y(d.value)));
  const text=l.texts.map(t=>t.text).join();for(const w of ['7件','2件','16','中央値','値が5件より少ないグループは、点だけ'])assert.ok(text.includes(w),w);clean(l,888,'箱');
  assert.equal(layout(box(['a'],[5,5,5,5,5])).shapes.find(s=>s.kind==='box').h,1);assert.match(layout({...box(['a'],[1,2,3,4,5]),lang:'en'}).texts.map(t=>t.text).join(),/n = 5.*Thick line: median/);
});
test('ツリーマップの面積は、分類の名前の行を除いて、値に比例する',()=>{
  const items=[['定食',420,'食事'],['焼き魚',260,'食事'],['丼',310,'食事'],['親子丼',180,'食事'],['コーヒー',150,'飲み物'],['お茶',60,'飲み物'],['プリン',90,'甘いもの'],['ケーキ',130,'甘いもの'],['弁当',240,'持ち帰り'],['休止中',null,'食事'],['試作',0,'食事']];
  for(const grouped of [false,true])for(const [w,h] of [[888,380],[667,300],[360,420]]){
    const l=layout(tree(items.map(i=>grouped?i:i.slice(0,2))),w,h),per=l.cells.map(c=>(c.w+2)*(c.h+2)/c.value);assert.equal(l.cells.length,9);assert.ok(Math.max(...per)/Math.min(...per)<1.03,`${grouped} ${w} ${Math.max(...per)/Math.min(...per)}`);
    l.cells.forEach((a,i)=>{assert.ok(a.x>=0&&a.x+a.w<=w+.5&&a.y+a.h<=l.needed+.5);l.cells.slice(i+1).forEach(b=>assert.ok(!meet({x0:a.x,x1:a.x+a.w,y0:a.y,y1:a.y+a.h},{x0:b.x,x1:b.x+b.w,y0:b.y,y1:b.y+b.h},.1)))});
    clean(l,w,`面積 ${w}`);const text=l.texts.map(t=>t.text).join('');for(const s of ['定食','合計は1,840万円','2件は載せていません'])assert.ok(text.includes(s),s);if(grouped)for(const g of ['食事','飲み物','甘いもの','持ち帰り'])assert.ok(text.includes(g),g);
    for(const c of l.cells)for(const t of l.texts.filter(t=>t.category===c.index)){const b=textBox(t);assert.ok(b.x0>=c.x&&b.x1<=c.x+c.w&&b.y0>=c.y&&b.y1<=c.y+c.h,t.text)}
  }
  // 小さくて書けない名前は、値と一緒に下へ書く。
  const tiny=layout(tree([['大きい',1000],['とても小さい項目',2],['もっと小さい項目',1]]));assert.deepEqual(tiny.lost,['とても小さい項目 2','もっと小さい項目 1']);assert.match(tiny.texts.map(t=>t.text).join(''),/小さくて名前が入らない項目: とても小さい項目 2、もっと小さい項目 1/);
  const marked=layout(tree(items.slice(0,3).map(i=>i.slice(0,2)),{emphasis:[1]}));assert.deepEqual(marked.shapes.filter(s=>s.tone==='rest').map(s=>s.category).sort(),[0,2]);
  const kept=layout(tree(items.slice(0,3),{emphasis:[1]}));assert.ok(!kept.shapes.some(s=>s.tone==='rest'));assert.deepEqual(kept.shapes.filter(s=>s.kind==='mark').map(s=>s.category),[1]);
});
test('サンキー図の帯と要素の太さは量に比例し、段を飛ばす流れは要素の上を通らない',()=>{
  const l=layout(flows([['検索','画面',320],['地図','画面',180],['地図','電話',60],['画面','来店',430],['画面','取り消し',70],['電話','来店',50],['通りがかり','来店',110],['通りがかり','来店',10]]));clean(l,888,'流れ');
  assert.equal(l.links.length,7);assert.equal(l.links.find(k=>l.nodes[k.from].name==='通りがかり').value,120);l.shapes.filter(s=>s.kind==='area').forEach(s=>near(s.tall,l.links[s.link].value*l.unit));
  const bars=l.shapes.filter(s=>s.kind==='bar');bars.forEach(b=>near(b.h,Math.max(1,b.value*l.unit)));assert.deepEqual(l.uneven.map(n=>[n.name,n.into,n.out]),[['電話',60,50]]);assert.match(l.texts.map(t=>t.text).join(''),/入る量と出る量が違います: 電話（入60、出50）/);
  const skip=l.columns[1].find(i=>!i.node);for(const i of l.columns[1].filter(i=>i.node))assert.ok(skip.y+skip.h<=i.y-i.tall+.5||skip.y>=i.y+i.h-.5,'飛ばす流れが要素に重なる');
  assert.ok(!/NaN|undefined/.test(JSON.stringify(l)));const marked=layout(flows([['a','b',1],['a','c',2]],{emphasis:[1]}));assert.deepEqual(marked.shapes.filter(s=>s.kind==='area').map(s=>s.tone),['rest',undefined]);
});
test('でたらめな中身でも、文字が重ならず、枠からはみ出さない',()=>{
  const r=dice(7),int=(a,b)=>a+Math.floor(r()*(b-a+1));
  for(let n=0;n<120;n++){
    const w=int(420,1000),h=int(150,600),groups=range(int(1,7)).map(()=>word(r,int(1,8)));
    clean(layout(tree(range(int(1,24)).map(()=>[word(r,int(1,16)),Math.ceil(10**(r()*3)),groups[int(0,groups.length-1)]])),w,h),w,`面積 ${n}`);
    const layers=range(int(2,4)).map(k=>range(int(1,6)).map(i=>word(r,int(2,12))+k+i)),list=range(int(1,30)).map(()=>{const a=int(0,layers.length-2),b=int(a+1,layers.length-1);return [layers[a][int(0,layers[a].length-1)],layers[b][int(0,layers[b].length-1)],int(1,500)]}),s=layout(flows(list),w,h);if(s.fits)clean(s,w,`流れ ${n}`);
    clean(layout(box(range(6).map(()=>word(r,int(1,12))),...range(int(1,6)).map(()=>range(12).map(()=>int(-20,500)))),w,h),w,`箱 ${n}`);
  }
});
test('特性要因図は、要因の箱、枝、文字が重ならず、入りきらない幅では木にする',()=>{
  const r=dice(11),int=(a,b)=>a+Math.floor(r()*(b-a+1));let bones=0;
  for(let n=0;n<160;n++){
    const nodes=range(int(1,8)).map(()=>({head:word(r,int(1,10)),...(r()<.2?{body:word(r,12)}:{})}));for(let i=int(0,16);i;i--)nodes.push({head:word(r,int(2,18)),parent:int(0,nodes.length-1)});
    const w=int(420,1000),l=draw(bone(nodes),w,int(150,500));for(const s of nodes)assert.ok(l.texts.some(t=>t.node!==undefined));if(!l.bones)continue;bones++;clean(l,w,`骨 ${n}`);
    const boxes=l.shapes.filter(s=>s.kind==='box').map(s=>({s,x0:s.x,x1:s.x+s.w,y0:s.y,y1:s.y+s.h}));boxes.forEach((a,i)=>boxes.slice(i+1).forEach(b=>assert.ok(!meet(a,b),`箱の重なり ${n}`)));
    for(const t of l.texts)for(const b of boxes)if(!(b.s.center?t.tone==='onMark':t.node===b.s.node))assert.ok(!meet(textBox(t),b),`${n} ${t.text} が箱に重なる`);
    const shown=new Set(l.texts.map(t=>t.node));nodes.forEach((_,i)=>assert.ok(shown.has(i),`${i}番目が出ない`));
  }
  assert.ok(bones>80);
  const l=draw(bone([{head:'人'},{head:'設備'},{head:'人数が足りない',parent:0},{head:'急な休み',parent:2},{head:'レジが1台',parent:1}])),line=k=>l.shapes.filter(s=>s[k]!==undefined);assert.equal(line('bone').length,2);assert.equal(line('rib').length,2);assert.ok(l.texts.some(t=>t.text==='・急な休み'));
  // 枝の先は背骨に、横線の先は枝の上にある。
  const spine=line('spine')[0].points[0][1];for(const b of line('bone')){near(b.points[1][1],spine);const [[x0,y0],[x1,y1]]=b.points,kid=line('rib').find(r=>({2:0,4:1})[r.rib]===b.bone),[x,y]=kid.points[1];near(x,x0+(x1-x0)*(y-y0)/(y1-y0))}
  assert.equal(draw(bone(range(8).map(i=>({head:'とても長い要因の名前'+i}))),430).bones,undefined);assert.equal(draw(normal({form:'fishbone',nodes:[{head:'a'}]},'relation')).bones,undefined);
});
test('作れない数値と形は、場所を付けて断る',()=>{
  for(const [data,reason] of [[tree([['a',-1]]),/0以上/],[tree([['a',0]]),/1つは0より大きく/],[{...tree([['a',1]]),groups:['x','y']},/分類（groups）.*1個/],[flows([['a','b',-1]]),/0以上/],[flows([['a','b',1],['b','a',1]]),/元の場所に戻って/],[flows([['a','ａ',1]]),/元の場所に戻って/],[{...flows([['a','b',1]]),targets:undefined},/先（targets）/],[flows([['a',' ',1]]),/1番目の先がありません/],[flows(range(partLimits.flows+1).map(i=>['a','b'+i,1])),/40個まで/],[box(['a'],range(201)),/200個まで/],[{kind:'box',categories:[''],series:range(7).map(()=>({name:'a',values:[1]}))},/6個まで/]])assert.throws(()=>normal(data),reason);
  assert.throws(()=>normal({cards:[{head:'a',icon:'rocket'}]},'cards'),/1枚目のカードの絵記号/);assert.ok(!('groups' in normal(tree([['a',1,' ']]))));
});
test('右パネルで、分類、先、絵記号を直せる。行を足す、消す、移すと、並びも一緒に動く',()=>{
  const at=(data,part,row,key)=>P.editable({part,data}).sections.find(s=>s.key===row).fields.find(f=>f.key===key);
  const d=normal(flows([['a','b',1],['a','c',2],['c','d',2]]));at(d,'chart','r1','beside').set(d,'e');assert.deepEqual(d.targets,['b','e','d']);P.move({part:'chart',data:d},2,0);assert.deepEqual([d.categories,d.targets,d.series[0].values],[['c','a','a'],['d','b','e'],[2,1,2]]);
  const e=P.editable({part:'chart',data:d});e.sections.find(s=>s.key==='r0').remove.run(d);e.add.run(d);assert.equal(d.targets.length,3);normal(d);
  const t=normal(tree([['a',1],['b',2]]));at(t,'chart','r1','beside').set(t,'組');assert.deepEqual(t.groups,['','組']);P.editable({part:'chart',data:t}).add.run(t);assert.equal(normal(t).groups.length,3);
  const c=normal({cards:[{head:'a',icon:'star'},{head:'b'}]},'cards'),f=at(c,'cards','r1','icon');assert.equal(f.options.length,21);f.set(c,'heart');assert.equal(c.cards[1].icon,'heart');f.set(c,'鍵');assert.equal(c.cards[1].icon,'lock');f.set(c,'');assert.ok(!('icon' in c.cards[1]));
  assert.ok(!P.editable({part:'cards',data:normal({cards:[{head:'a'}]},'cards')}).sections[1].fields.some(f=>f.key==='icon'));
});
test('散布図は、名前の入力がない点があることを図の下に書く',()=>{
  const plot=names=>layout({kind:'scatter',categories:names,series:[{name:'x',values:names.map((_,i)=>i*3)},{name:'y',values:names.map((_,i)=>i*i)}]}).texts.map(t=>t.text).join('');
  assert.match(plot(['駅前','','港']),/入力に名前がない点が1個あります。/);for(const names of [['駅前','本町'],['','','']])assert.doesNotMatch(plot(names),/名前がない/);
});
test('絵記号は、フォームで選べる20個と同じで、線だけの図形にする',()=>{
  const ids=defs.types.find(t=>t.id==='visual.icons').fields[0].columns[0].options.map(o=>o.id);assert.deepEqual(Object.keys(icons),ids);assert.equal(ids.length,20);
  for(const [id,d] of Object.entries(icons)){assert.match(d,/^M[MLHVCAZ\d .-]+$/,id);}
});
