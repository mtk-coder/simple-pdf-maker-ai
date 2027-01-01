const {test}=require('node:test');
const assert=require('node:assert/strict');
const D=require('../public/design.js'),M=require('../public/model.js'),P=require('../public/parts.js'),G=require('../public/generation.js');

const sizes=D.defaultSizes(),near=(a,b,message)=>assert.ok(Math.abs(a-b)<1e-6,`${message??''} ${a} ${b}`);
const chart=(o={})=>({kind:'bar',categories:['4月','5月','6月'],series:[{name:'売上',values:[1200,1500,900]}],...o});
const table=(o={})=>({columns:[{label:'項目'},{label:'金額',total:true}],rows:[['内装','1,200'],['照明','85.5']],...o});
const part=(name,data,o={})=>({type:'part',part:name,x:64,y:200,w:600,h:300,data,...o});
const doc=(...blocks)=>({...M.fresh(),pages:[{title:'1',background:'#ffffff',blocks:[]},{title:'2',background:'#ffffff',blocks}]});
const strip=d=>JSON.parse(JSON.stringify(d,(k,v)=>k==='id'?undefined:v));
const open=d=>M.normalize(JSON.parse(JSON.stringify(d)));

test('部品は元データのまま保存され、開き直しても同じ内容になる',()=>{
  const full=chart({direction:'horizontal',title:'題',unit:'万円',source:'架空の店',showValues:false,emphasis:[1],series:[{name:'売上',values:[1200,null,900]}]}),grid=table({title:'表の題',source:'架空の店',emphasis:[1]}),both=doc(part('chart',full),part('table',grid));
  const once=open(both),[a,b]=once.pages[1].blocks;
  assert.deepEqual(a.data,full);assert.deepEqual(b.data,grid);
  assert.deepEqual(strip(open(once)),strip(once));
  // 修正案と生成前の内容、固定したページでも残る。
  const page=both.pages[1],held=open({...both,pages:[{...page,candidate:{...page,mode:'page'},before:page},{...page,locked:true,design:M.fresh().design}]});
  for(const side of [held.pages[0],held.pages[0].candidate,held.pages[0].before,held.pages[1]])assert.deepEqual(side.blocks.map(x=>x.data),[full,grid]);
});
test('知らない項目は取り込まず、指示にもならない',()=>{
  const [b]=open(doc(part('chart',chart({evil:1}),{note:true,src:'x',level:'h1'}))).pages[1].blocks;
  assert.deepEqual(Object.keys(b).sort(),['data','h','id','part','type','w','x','y']);assert.ok(!('evil' in b.data));
});
test('不正な部品は、場所を付けて断る',()=>{
  const bad=[
    [part('pie',chart()),/未対応の部品/],[part('__proto__',chart()),/未対応の部品/],[part(undefined,chart()),/未対応の部品/],[part('chart',null),/元データ/],[part('table',[]),/元データ/],
    [part('chart',chart({kind:'treemap'})),/グラフの種類/],[part('chart',chart({direction:'up'})),/棒の向き/],[part('chart',chart({categories:[]})),/項目がありません/],
    [part('chart',chart({categories:['4月',' ','6月']})),/2番目の項目名/],[part('chart',chart({series:[]})),/系列がありません/],[part('chart',chart({series:[{name:'a',values:[1]}]})),/項目と同じ3個/],
    ...['900',true,1e13,''].map(v=>[part('chart',chart({series:[{name:'a',values:[1,2,v]}]})),/1番目の系列の3番目の値/]),
    [part('chart',chart({series:[{name:'a',values:[1,2,3]},{values:[1,2,3]}]})),/2番目の系列の名前/],[part('chart',chart({emphasis:[3]})),/強調/],[part('chart',chart({emphasis:[1,1]})),/強調/],[part('chart',chart({title:5})),/題は文字列/],[part('chart',chart({source:5})),/出典は文字列/],[part('chart',chart({showValues:1})),/数値の表示/],[part('chart',chart({series:[{name:'a',values:[null,null,null]}]})),/数値が1つもありません/],[part('table',table({title:5})),/題は文字列/],
    [part('table',table({columns:[]})),/列がありません/],[part('table',table({rows:[['a']]})),/1行目は、列と同じ2個/],[part('table',table({rows:[['a',5]]})),/1行2列目は文字列/],
    [part('table',table({rows:[['a','約100']]})),/1行2列目は、合計する列/],[part('table',table({columns:[{label:'a',align:'x'},{label:'b'}]})),/1列目のそろえ方/],[part('table',table({columns:[null,{label:'b'}]})),/1列目/],
  ];
  for(const [block,reason] of bad)assert.throws(()=>open(doc({type:'shape'},block)),e=>/2ページ目の2番目のブロック/.test(e.message)&&reason.test(e.message),JSON.stringify(block));
  assert.throws(()=>M.normalize({...doc(),pages:[{blocks:[],candidate:{blocks:[part('pie',{})]}}]}),/1ページ目の修正案の1番目/);
});
test('部品の上限のちょうどは開け、1つ超えると断る',()=>{
  const L=P.limits,many=(n,f)=>Array.from({length:n},(_,i)=>f(i));
  const cases=[
    [L.categories,n=>[part('chart',{kind:'bar',categories:many(n,i=>`項目${i}`),series:[{name:'a',values:many(n,i=>i)}]})]],
    [L.series,n=>[part('chart',chart({series:many(n,i=>({name:`系列${i}`,values:[1,2,3]}))}))]],
    [L.columns,n=>[part('table',{columns:many(n,i=>({label:`列${i}`})),rows:[many(n,()=>'x')]})]],
    [L.rows,n=>[part('table',table({rows:many(n,()=>['x','1'])}))]],
    [L.cell,n=>[part('table',table({rows:[['文'.repeat(n),'1']]}))]],[L.label,n=>[part('chart',chart({categories:['a','b','名'.repeat(n)]}))]],
    [L.perPage,n=>many(n,()=>part('chart',chart()))],
  ];
  for(const [max,make] of cases){open(doc(...make(max)));assert.throws(()=>open(doc(...make(max+1))),/2ページ目/)}
});
test('棒の長さは数値に比例し、0の線から始まる',()=>{
  for(const direction of ['vertical','horizontal'])for(const values of [[1200,1500,900],[0,0,0],[5,-3,2],[-4,-8,-2],[.1,.2,.30000000000000004],[1e12,1,0]]){
    const l=P.barLayout(P.normalize(part('chart',chart({direction,series:[{name:'a',values}]}))).data,600,400,sizes),across=direction==='horizontal';
    const size=b=>across?b.w:b.h,span=across?l.plot.w:l.plot.h,unit=span/(l.axis.max-l.axis.min);
    const zero=across?l.plot.x-l.axis.min*unit:l.plot.y+l.axis.max*unit;
    l.bars.forEach((b,i)=>{
      near(size(b),Math.abs(values[i])*unit,'長さ');
      near(across?(b.value<0?b.x+b.w:b.x):(b.value<0?b.y:b.y+b.h),zero,'0の線');
      assert.ok(b.x>=l.plot.x-1e-6&&b.x+b.w<=l.plot.x+l.plot.w+1e-6&&b.y>=l.plot.y-1e-6&&b.y+b.h<=l.plot.y+l.plot.h+1e-6);
    });
    assert.ok(l.axis.ticks.includes(0)&&l.axis.min<=Math.min(...values)&&l.axis.max>=Math.max(...values));
    assert.ok(l.fits);assert.ok(l.needed<=400);
  }
});
test('値のない箇所は0にせず「—」を出し、数値と出典の表示を切り替えられる',()=>{
  const layout=o=>P.barLayout(P.normalize(part('chart',chart(o))).data,600,400,sizes),texts=l=>l.texts.map(t=>t.text);
  const gap=layout({series:[{name:'a',values:[1200,null,0]}]});
  assert.deepEqual(gap.texts.filter(t=>t.value).map(t=>t.text),['1,200','—','0']);assert.equal(gap.bars[1].value,null);
  assert.equal(layout({showValues:false}).texts.filter(t=>t.value).length,0);
  const noted=layout({source:'架空の店の記録'});assert.ok(texts(noted).includes('出典: 架空の店の記録'));assert.equal(noted.needed,400);
});
test('目盛りは、きりのよい値になる',()=>{
  assert.deepEqual(P.scale([1200,1500,900],5).ticks,[0,500,1000,1500]);
  assert.deepEqual(P.scale([.1,.3],5).ticks,[0,.1,.2,.3]);
  assert.deepEqual(P.scale([-3,5],5).ticks,[-4,-2,0,2,4,6]);assert.deepEqual(P.scale([0],5).ticks.slice(0,2),[0,.2]);
});
test('棒どうしと文字どうしが重ならず、置けない数字は全部省く',()=>{
  const names=['とても長い名前の商品をここに書く','B','C','D','E','F'];
  for(const direction of ['vertical','horizontal'])for(const m of [1,3,6]){
    const data=P.normalize(part('chart',{kind:'bar',direction,categories:names,series:Array.from({length:m},(_,i)=>({name:`系列${i}`,values:[1234567,2,-3,4,5,6]}))})).data,l=P.barLayout(data,640,600,sizes),across=direction==='horizontal';
    const sorted=l.bars.map(b=>across?[b.y,b.y+b.h]:[b.x,b.x+b.w]).sort((a,b)=>a[0]-b[0]);
    for(let i=1;i<sorted.length;i++)assert.ok(sorted[i][0]>=sorted[i-1][1]+1.9);
    const boxes=l.texts.map(t=>{const w=P.textWidth(t.text,t.size);return {t,x:t.anchor==='start'?t.x:t.anchor==='end'?t.x-w:t.x-w/2,w,y:t.y-t.size/2,h:t.size}});
    for(const a of boxes){
      assert.ok(a.x>=-1&&a.x+a.w<=641,`${direction}${m} ${a.t.text}`);
      for(const b of boxes)if(a!==b)assert.ok(a.x+a.w<=b.x+1||b.x+b.w<=a.x+1||a.y+a.h<=b.y+1||b.y+b.h<=a.y+1,`${direction}${m} ${a.t.text} / ${b.t.text}`);
    }
    assert.ok([0,l.bars.length].includes(l.texts.filter(t=>t.value).length));
    assert.equal(l.texts.filter(t=>t.category===0).map(t=>t.text).join(''),names[0],'長い名前を省かない');
    assert.equal(l.legend.length,m>1?m:0);
  }
});
test('狭すぎる枠は、収まらないことを伝える',()=>{
  const wide=P.normalize(part('chart',{kind:'bar',categories:Array.from({length:24},(_,i)=>`項目${i}`),series:[{name:'a',values:Array(24).fill(1)}]})).data;
  assert.equal(P.barLayout(wide,200,300,sizes).fits,false);assert.ok(P.barLayout(wide,700,40,sizes).needed>40);
  const d=P.normalize(part('table',{columns:Array.from({length:12},()=>({label:'長い見出し'})),rows:[Array(12).fill('本文')]})).data;
  assert.equal(P.columnWidths(d,300,sizes).fits,false);
  for(const w of [300,700,1400])near(P.columnWidths(d,w,sizes).widths.reduce((a,b)=>a+b),w,'幅の合計');
});
test('合計は、桁区切り、全角、小数、負の値をそのまま足す',()=>{
  const sum=(...cells)=>P.totals({columns:[{label:'a'},{label:'b',total:true}],rows:cells.map(c=>['x',c])});
  assert.deepEqual(sum('1,200','85.5','１０'),[null,'1,295.5']);assert.deepEqual(sum('0.1','0.2'),[null,'0.3']);
  assert.deepEqual(sum('-5','△3','2','—',''),[null,'-6']);assert.deepEqual(sum('-0.25','0.2'),[null,'-0.05']);
  assert.deepEqual(sum('999999999999','999999999999'),[null,'1999999999998']);
  assert.equal(P.totals({columns:[{label:'a'}],rows:[['1']]}),null);
  for(const bad of ['4月','1,20','1.2.3','１２万','1e3','約5'])assert.equal(P.cellNumber(bad),null,bad);
});
test('グラフの色は、全テンプレートの背景と面に対して3以上の差がある',()=>{
  const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)),l=c=>c.map(v=>v/255).map(v=>v<=.03928?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
  const contrast=(a,b)=>{const [x,y]=[l(a),l(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05)};
  assert.equal(D.series.length,P.limits.series);
  for(const {colors:c} of Object.values(D.templates))if(c)for(const back of [c.bg,c.surface]){
    for(const s of D.series)assert.ok(contrast(rgb(s),rgb(back))>=3,`${s} ${back}`);
    if(back===c.bg)assert.ok(contrast(rgb(D.restColor(c)),rgb(back))>=2.5);
  }
  assert.deepEqual(D.colorsOf({template:'original'}),D.templates.business.colors);
});

test('合計の桁区切りは、その列の行の書き方にそろう',()=>{
  const sum=(...cells)=>P.totals({columns:[{label:'a'},{label:'b',total:true}],rows:cells.map(c=>['x',c])})[1];
  assert.equal(sum('1200000','980000'),'2180000');assert.equal(sum('1,200,000','980,000'),'2,180,000');
  assert.equal(sum('1，200','300'),'1,500');
  // 4桁以上の数がなく、書き方が決まらないときは付ける。
  assert.equal(sum('600','700'),'1,300');assert.equal(sum('0.12345','999.5'),'999.62345');
  // 1つの表でも、列ごとに決める。
  assert.deepEqual(P.totals({columns:[{label:'a',total:true},{label:'b',total:true}],rows:[['1000','1,000'],['1000','1,000']]}),['2000','2,000']);
});
test('計算する列は、行ごとの合計と積を誤差なく出し、計算できない行は「—」にする',()=>{
  const make=(type,rows,o={})=>P.withComputed(P.normalize(part('table',{columns:['a','b','c'].map(label=>({label})),rows,computed:{type,columns:[1,2],...o}})).data);
  let d=make('product',[['x','3','1,200'],['y','0.1','0.2'],['z','','500']],{total:true,unit:'円'});
  assert.deepEqual([d.columns[3].label,d.rows.map(r=>r[3]),P.totals(d)[3]],['金額（円）',['3,600','0.02','—'],'3,600.02']);
  d=make('sum',[['x','3','4'],['y','','5'],['z','','']]);assert.deepEqual([d.columns[3].label,d.rows.map(r=>r[3])],['合計',['7','5','—']]);
  assert.throws(()=>make('sum',[['x','多い','4']]),/1行2列目は、計算に使う列/);assert.throws(()=>make('average',[['x','1','2']]),/computed\.type/);
  for(const columns of [[],[9],[1,1]])assert.throws(()=>P.normalize(part('table',table({computed:{type:'sum',columns}}))));
});
const cards=(list,o={})=>({cards:list,...o});
test('カードを検証し、不正な値は場所を付けて断る',()=>{
  const ok=P.normalize(part('cards',cards([{head:'来客数',value:'1,200',unit:'人',body:' '},{head:'入口',image:'photo1'}],{emphasis:[1],columns:2,arrow:true,知らない:1}))).data;
  assert.deepEqual(ok,{title:'',source:'',cards:[{head:'来客数',value:'1,200',unit:'人'},{head:'入口',image:'photo1'}],columns:2,emphasis:[1],arrow:true});
  assert.deepEqual(P.normalize({part:'cards',data:ok}).data,ok);
  for(const [d,why] of [[cards([]),/カードがありません/],[cards([{}]),/中身が1つもありません/],[cards([null]),/1枚目/],[cards([{value:'約100'}]),/1枚目のカードの数値/],[cards([{head:'a',image:'<b>'}]),/image/],[cards([{head:'a'}],{columns:5}),/columns/],
    [cards([{head:'a'}],{emphasis:[1]}),/emphasis/],[cards([{head:'a'}],{photo:'left'}),/photo/],[cards([{head:'a'}],{numbered:'yes'}),/numbered/],[cards(Array(P.limits.cards+1).fill({head:'a'})),/60個まで/],[cards([{head:'あ'.repeat(P.limits.head+1)}]),/見出しは/]])
    assert.throws(()=>P.normalize(part('cards',d),'場所：'),e=>why.test(e.message)&&e.message.startsWith('場所：'));
});
test('カードの列の数は、枚数と幅から決まる',()=>{
  const of=(n,w,o={})=>P.cardLayout({cards:Array(n).fill({head:'a'}),...o},w).columns;
  assert.deepEqual([1,2,3,4,5,6,9].map(n=>of(n,666)),[1,2,3,2,3,3,3]);assert.equal(of(3,300),1);assert.equal(of(3,330),2);assert.equal(of(6,300,{columns:4}),4);assert.equal(of(2,666,{columns:4}),2);
});
test('カードに載せた画像は、単独では描かない',()=>{
  const image={type:'image',ref:'photo1',src:'x'},other={type:'image',ref:'photo2',src:'y'},c=part('cards',cards([{head:'a',image:'photo1'}]));
  assert.deepEqual(P.visible([image,c,other]),[c,other]);assert.deepEqual(P.visible([image,other]),[image,other]);assert.deepEqual(P.imagesOf([image,c]),{photo1:'x'});
});
test('直す欄は、どの部品でも読み書きでき、消しても強調がずれない',()=>{
  for(const b of [part('table',table()),part('chart',chart({emphasis:[2]})),part('cards',cards([{head:'a'},{head:'b'},{head:'c'}],{emphasis:[2]}))]){
    const data=P.normalize(b).data,e=P.editable({...b,data});
    for(const s of e.sections)for(const f of s.fields){const copy=strip(data);f.set(copy,f.get(data));assert.deepEqual(P.normalize({part:b.part,data:copy}).data,data,f.label)}
    const cut=strip(data);e.sections[1].remove.run(cut);e.add.run(cut);if(b.part!=='table')assert.deepEqual(cut.emphasis,[1]);P.normalize({part:b.part,data:cut});
  }
});

// 今のAI生成との関係。中身は変えさせず、位置と大きさだけを変えられる。
const ai=(o={})=>({type:'text',x:64,y:40,w:300,h:40,text:'文',level:'h3',bold:false,color:'text',fill:'none',shape:'rect',asset:0,replaces:0,...o});
const flat=blocks=>new Map(blocks.map(b=>[b.id,0]));
const live=(...blocks)=>{const d=M.normalize({...M.fresh(),pages:[{title:'1',background:'#ffffff',tone:'bg',blocks}]});return d};
test('AIへは番号と種類だけを渡し、返答で部品の中身は変わらない',()=>{
  const d=live(part('chart',chart()),part('table',table())),r=G.request(d,0,'page'),before=strip(d.pages[0].blocks);
  assert.deepEqual([r.assetCount,r.blocks.map(b=>[b.type,b.asset,b.kind])],[2,[['asset',1,'グラフ'],['asset',2,'表']]]);
  const {candidate,dropped}=G.propose({blocks:[ai(),ai({type:'asset',asset:1,x:80,y:100,w:600,h:200,data:{},part:'x'}),ai({type:'part',part:'chart',data:{}})]},d,0,'page',flat);
  const [,moved]=candidate.blocks;
  assert.equal(candidate.blocks.length,2);assert.deepEqual([moved.type,moved.part,strip(moved.data)],['part','chart',before[0].data]);assert.equal(moved.y,100);assert.equal(dropped,1);
  d.pages[0].candidate=candidate;G.adopt(d.pages[0]);assert.deepEqual(strip(open(d)),strip(d));
  G.revert(d.pages[0]);assert.deepEqual(strip(d.pages[0].blocks),before);
});
test('部品も左右の余白にそろい、足りない高さは下の要素を下げて広げる',()=>{
  const d=live(part('table',table())),{candidate}=G.propose({blocks:[ai({type:'asset',asset:1,x:90,y:100,w:600,h:50}),ai({x:90,y:180,w:600})]},d,0,'page',blocks=>new Map(blocks.map(b=>[b.id,b.type==='part'?130:0])));
  const [t,below]=candidate.blocks;
  assert.deepEqual([t.x,t.w,t.h,below.y],[64,666,130,260]);
});
test('範囲指定では、かかった部品だけが対象になり、範囲外の部品は変わらない',()=>{
  const ring={...M.fromStroke([[100,220],[200,220],[200,260],[100,260],[100,221]],'#ce2545'),note:true};
  const d=live(part('chart',chart()),part('table',table(),{y:700}),ring),[a,b]=d.pages[0].blocks;
  assert.deepEqual(G.range(d,d.pages[0]).targets,[a]);
  const {candidate}=G.propose({blocks:[ai({type:'asset',asset:1,x:64,y:210,w:500,h:250,replaces:1}),ai({type:'asset',asset:2,x:0,y:0,w:50,h:50})]},d,0,'range',flat);
  assert.deepEqual(candidate.blocks.map(x=>x.part),['chart','table']);assert.deepEqual(candidate.blocks[0].data,a.data);assert.deepEqual(candidate.blocks[1],b);
});
test('例の資料を開ける',()=>{
  const d=M.normalize(require('../examples/parts.json'));
  assert.deepEqual(d.pages.map(p=>p.blocks.filter(b=>b.type==='part').length),[2,2]);
});
