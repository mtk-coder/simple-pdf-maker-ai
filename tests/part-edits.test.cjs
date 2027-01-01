// 範囲指定で、部品の中身を直す。範囲外は変えず、フォームとの食い違いを知らせる。
const {test}=require('node:test');
const assert=require('node:assert/strict');
const M=require('../public/model.js'),P=require('../public/parts.js'),G=require('../public/generation.js');

const ring=(y=200,h=300)=>({...M.fromStroke([[60,y],[660,y],[660,y+h],[60,y+h],[60,y+1]],'#ce2545'),note:true});
const part=(name,data,o={})=>({type:'part',part:name,x:64,y:210,w:600,h:280,data,...o});
const table=()=>({columns:[{label:'項目'},{label:'数量'},{label:'金額（円）',total:true}],rows:[['内装','1','30,000'],['照明','2','8,000'],['看板','3','5,000']],emphasis:[2]});
const live=(block,more={},...rest)=>M.normalize({...M.fresh(),pages:[{title:'1',background:'#ffffff',tone:'bg',blocks:[block,...rest,ring()],...more}]});
const edit=(key,value='',op='set',target=1)=>({target,op,key,value});
const flat=blocks=>new Map(blocks.map(b=>[b.id,0]));
const propose=(d,edits,more={})=>G.propose({blocks:[],edits,...more},d,0,'range',flat).candidate;
const data=c=>c.blocks.find(b=>b.type==='part').data;

test('範囲の中の部品だけに、直せる欄の一覧が付く',()=>{
  const d=live(part('table',table()),{},part('table',table(),{y:700,h:100})),[a,b]=G.request(d,0,'range').blocks;
  assert.deepEqual(a.fields.find(f=>f.key==='r0.c1'),{key:'r0.c1',label:'1行目 内装 / 数量',value:'1'});assert.ok(!('fields' in b));
  assert.ok(G.request(d,0,'page').blocks.every(b=>!('fields' in b)),'ページ全体の生成では渡さない');
});
test('指定した欄だけが変わり、範囲外と、ほかの値、位置はそのまま残る',()=>{
  const other=part('table',table(),{y:700,h:100}),d=live(part('table',table()),{},other),before=M.copy(d.pages[0].blocks);
  const c=propose(d,[edit('r0.c1','4'),edit('r0.c0','範囲外','set',2),edit('r0.c0','なし','set',99)]);
  const want=M.copy(before[0].data);want.rows[0][1]='4';assert.deepEqual(data(c),want);
  assert.deepEqual(c.blocks[1],before[1]);assert.deepEqual(d.pages[0].blocks,before,'採用するまで元は変わらない');
  const {x,y,w,h}=c.blocks[0];assert.deepEqual([x,y,w,h],[64,210,600,280]);
  assert.deepEqual(c.changed,['表 1行目 内装 / 数量: 「1」→「4」']);assert.ok(!c.conflicts&&!c.missing);
  // 保存して開き直しても、知らせは残る。採用すると消える。
  d.pages[0].candidate=c;const again=M.normalize(JSON.parse(JSON.stringify(d)));assert.deepEqual(again.pages[0].candidate.changed,c.changed);
  G.adopt(d.pages[0]);assert.deepEqual(d.pages[0].blocks[0].data,want);assert.ok(!('changed' in d.pages[0]));
});
test('行の追加と削除では、番号を元のまま数え、強調も一緒に動く',()=>{
  const c=propose(live(part('table',table())),[edit('r0','','add'),edit('new1.c0','塗装'),edit('new1.c2','12,000'),edit('r2.c1','5'),edit('r1','','remove')]);
  assert.deepEqual(data(c).rows,[['内装','1','30,000'],['塗装','','12,000'],['看板','5','5,000']]);
  assert.ok(c.changed.some(t=>t.includes('照明: 削除')),c.changed.join());
  const head=propose(live(part('chart',{kind:'bar',categories:['a','b'],series:[{name:'s',values:[1,2]}],emphasis:[1]})),[edit('head','','add'),edit('new1.name','z'),edit('new1.v0','3')]);
  assert.deepEqual([data(head).categories,data(head).series[0].values,data(head).emphasis],[['z','a','b'],[3,1,2],[2]]);
});
test('中身が決まらない行は足さず、使えない変更は理由を知らせて元のままにする',()=>{
  const line=()=>({form:'bars',items:[{date:'2027-04-01',end:'2027-04-10',head:'設計'},{date:'2027-04-11',end:'2027-04-20',head:'施工'}]});
  const c=propose(live(part('timeline',line())),[edit('','','add'),edit('new1.head','検査'),edit('r0.date','いつか'),edit('r9.head','x'),edit('r1','','remove')]);
  assert.deepEqual(data(c).items,[line().items[0]]);assert.equal(c.missing.length,3);assert.ok(c.changed.every(t=>!t.includes('検査')&&!t.includes('行を追加')));
  assert.ok(c.missing.some(m=>m.reason.includes('開始、終了')),JSON.stringify(c.missing));
  // 担当や分野の指定がない行に、前の行の値を写さない。
  const owned=line();owned.items.forEach(s=>s.lane='店長');
  const more=propose(live(part('timeline',owned)),[edit('','','add'),edit('new1.head','検査'),edit('new1.date','2027-04-21'),edit('new1.end','2027-04-21')]);
  assert.deepEqual(data(more).items[2],{date:'2027-04-21',end:'2027-04-21',head:'検査'});assert.ok(!more.missing);
  assert.deepEqual(more.changed.slice(0,2),['時間軸: 行を追加','時間軸 足した行 / 名前: 「検査」']);assert.ok(!more.changed.join().includes('→'),'仮の値は見せない');
  // 開始を今の終了より後にしても、終了も一緒に直っていれば当てる。
  const both=propose(live(part('timeline',line())),[edit('r0.date','2027-05-01'),edit('r0.end','2027-05-09')]);
  assert.deepEqual([data(both).items[0].date,data(both).items[0].end,both.missing],['2027-05-01','2027-05-09',undefined]);
  const last=propose(live(part('flow',{shape:'arrow',steps:[{head:'受付'}]})),[edit('r0','','remove')]);assert.equal(data(last).steps.length,1);assert.equal(last.missing.length,1);
});
test('カードと流れ図も直せ、仮の見出しを残さない',()=>{
  const cards=propose(live(part('cards',{cards:[{head:'A',body:'一'},{head:'B',body:'二'}]})),[edit('','','add'),edit('new1.body','三'),edit('r0.body','壱')]);
  assert.deepEqual(data(cards).cards,[{head:'A',body:'壱'},{head:'B',body:'二'},{body:'三'}]);
  const flow=propose(live(part('flow',{shape:'arrow',steps:[{head:'受付'},{head:'会計'}],current:1})),[edit('r0','','add'),edit('new1.head','診察')]);
  assert.deepEqual([data(flow).steps.map(s=>s.head),data(flow).current],[['受付','診察','会計'],2]);
});
test('アプリが断った変更と、直せない指示も比較画面に出す',()=>{
  const d=live(part('table',table())),c=propose(d,[],{blocks:[{type:'asset',asset:1,x:64,y:210,w:600,h:280,replaces:1,text:'',fill:'none'}],rejected:[{what:'数量',reason:'指示にない',handling:'元のまま'}],unable:['グラフに変える']});
  assert.deepEqual(data(c),d.pages[0].blocks[0].data);assert.deepEqual(c.missing.map(m=>m.what),['数量','グラフに変える']);assert.ok(!c.changed);
});
test('フォームの値と違う結果、行の増減を、食い違いとして知らせる',()=>{
  const samples=require('./type-samples.json'),T=require('../public/types.js'),id='flow.gantt',s=samples[id],type=T.find(id);
  const input={common:s.common,group:{[type.group]:s.group},content:{[id]:s.content}},items=[{date:'2027-04-01',end:'2027-04-10',head:'設計'},{date:'2027-04-11',end:'2027-04-20',head:'施工'}];
  const d=live(part('timeline',{form:'bars',items}),{slideType:id,input}),rows=G.finished(d.pages[0])[0].data.items;
  const first=Object.values(s.content).find(Array.isArray)[0],texts=Object.values(first).filter(v=>typeof v==='string'&&v.trim());
  const name=texts.find(v=>P.readDate(v)===null||P.readDate(v)===undefined);rows[0].head=name;
  const c=propose(d,[edit('r0.head','別の名前')]);assert.equal(c.conflicts.length,1,JSON.stringify(c.conflicts));assert.ok(c.conflicts[0].detail.includes(name)&&c.conflicts[0].detail.includes('別の名前'));
  assert.ok(!propose(d,[edit('r1.head','フォームにない所')]).conflicts);
  assert.equal(propose(d,[edit('','','add'),edit('new1.date','2027-05-01'),edit('new1.end','2027-05-02'),edit('new1.head','追加')]).conflicts[0].field,'行の数');
  assert.ok(propose(d,[edit('r0','','remove')]).conflicts[0].detail.includes('消しました'));
});
test('段階4の部品も、範囲指定で中身を直せる。線を足す指示は、直せないと知らせる',()=>{
  const edits=(name,value,list)=>{const c=propose(live(part(name,value)),list);return [data(c),c.missing??[]]};
  const tree={form:'tree',title:'',source:'',nodes:[{head:'店長'},{head:'調理',parent:0},{head:'接客',parent:0}],direction:'down'};
  // 足した要素の親は、名前で書く。まとめて足しても、番号はずれない。
  let [d,lost]=edits('relation',tree,[edit('r0','','add'),edit('new1.parent','接客'),edit('new1.name','案内'),edit('r1.name','厨房')]);
  assert.deepEqual(d.nodes,[{head:'店長'},{head:'案内',parent:3},{head:'厨房',parent:0},{head:'接客',parent:0}]);assert.equal(lost.length,0);
  [d,lost]=edits('relation',tree,[edit('r1.parent','接客'),edit('r2.parent','調理')]);assert.deepEqual([d.nodes[1].parent,d.nodes[2].parent,lost.length],[2,0,1]);
  [d]=edits('relation',tree,[edit('r0','','remove')]);assert.deepEqual(d.nodes,[{head:'調理'},{head:'接客'}]);
  const graph={form:'graph',title:'',source:'',nodes:[{head:'店'},{head:'農家'},{head:'客'}],links:[{from:0,to:1,label:'注文'},{from:1,to:0},{from:0,to:2}]};
  [d,lost]=edits('relation',graph,[edit('k0.label','電話で注文'),edit('k2.to','農家'),edit('k1','','remove'),edit('k9.label','x')]);assert.deepEqual(d.links,[{from:0,to:1,label:'電話で注文'},{from:0,to:1}]);assert.equal(lost.length,1);
  [d,lost]=edits('frame',{form:'swot',title:'',source:'',cells:[{body:'駅に近い'},{},{},{}]},[edit('r0.body','駅に近い\n常連が多い'),edit('r1.body','席が少ない'),edit('r0','','add')]);assert.deepEqual(d.cells.slice(0,2),[{body:'駅に近い\n常連が多い'},{body:'席が少ない'}]);assert.equal(lost.length,1);
  [d,lost]=edits('frame',{form:'map',title:'',source:'',xAxis:'価格',yAxis:'席',points:[{head:'当店',x:900,y:40},{head:'A店',x:700,y:20}]},[edit('r0.x','950'),edit('','','add'),edit('new1.name','B店')]);assert.deepEqual([d.points.length,d.points[0].x,lost.length],[2,950,1]);
  [d]=edits('chart',{kind:'scatter',title:'',unit:'',source:'',categories:['あ','い'],series:[{name:'横',values:[1,2]},{name:'縦',values:[3,4]}]},[edit('r1.v1','6')]);assert.deepEqual(d.series[1].values,[3,6]);
});
