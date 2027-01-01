const test=require('node:test');
const assert=require('node:assert/strict');
const T=require('../public/types.js');
const M=require('../public/model.js');
const G=require('../public/generation.js');
const D=require('../public/design.js');

const table={columns:['分類','売上'],rows:[['4月','1,200'],['5月','１５００'],['7月','']]};
const png='data:image/png;base64,AAAA';
const doc=(page={})=>{const d=M.fresh();Object.assign(d.pages[0],page);return M.normalize(M.copy(d))};
const chart=(more={})=>({slideType:'chart.bar',input:{group:{chart:{unit:'万円'}},content:{'chart.bar':{data:table}}},...more});

test('種類も入力もない資料は、項目を足さずに開く',()=>{
  const p=doc().pages[0];assert.ok(!('slideType' in p)&&!('input' in p));
  assert.ok(!('input' in doc({input:{}}).pages[0]));
});
test('種類と入力が残り、知らない種類と項目も消えない',()=>{
  const input={common:{title:'表題'},group:{chart:{unit:'万円',futureField:['x']},future:{a:1}},content:{'chart.bar':{data:table,later:{deep:true}},'future.type':{any:['x',null,2]}},layerOfNewVersion:{a:'b'}};
  const p=doc({slideType:'future.type',input}).pages[0];
  assert.equal(p.slideType,'future.type');assert.deepEqual(p.input,input);
  assert.equal(T.label(p.slideType),'この版では使えない種類');assert.match(G.shortage(p),/使えない種類/);
});
test('不正な種類と入力は、場所を付けて断る',()=>{
  for(const [page,pattern] of [
    [{slideType:3},/1ページ目の種類/],[{slideType:'Chart Bar'},/種類/],[{input:[]},/1ページ目のフォームの入力.*形式/],[{input:{content:{'chart.bar':'x'}}},/形式/],
    [{input:{content:{'chart.bar':{data:{columns:['a','b'],rows:[['x']]}}}}},/1行目は、列と同じ2個/],[{input:{content:{'chart.bar':{data:{columns:['a','b'],rows:[['x','多い']]}}}}},/1行2列目「多い」は数値ではありません/],
    [{input:{content:{'structure.cover':{date:'来月'}}}},/日付/],[{input:{common:{title:'あ'.repeat(301)}}},/300文字まで/],
    [{input:{content:{'future.type':{a:'あ'.repeat(200001)}}}},/20万文字まで/],[JSON.parse('{"input":{"common":{"__proto__":"x"}}}'),/形式/]])
    assert.throws(()=>M.normalize({version:1,pages:[{blocks:[],...page}]}),pattern);
});
test('115種類すべての項目を読み取れ、すべて選べる',()=>{
  assert.equal(T.defs.types.length,115);assert.equal(T.available.length,115);
  for(const t of T.defs.types)for(const l of T.layers(t))for(const f of l.fields){assert.ok(f.key&&f.label&&f.type);if(f.type==='rows')for(const c of f.columns)assert.ok(c.type!=='choice'||c.options.length)}
});
test('公開したID、項目のキー、選択肢は、消えたり変わったりしない',()=>{
  // 保存データに残るため。足したものは published-keys.json にも足し、消さない。
  const published=require('./published-keys.json');
  const check=(fields,keys,where)=>{for(const [key,parts] of Object.entries(keys)){
    const f=fields.find(f=>f.key===key);assert.ok(f,`${where}.${key}`);
    const now=f.type==='rows'?f.columns.map(c=>c.key):(f.options??[]).map(o=>o.id);for(const part of parts)assert.ok(now.includes(part),`${where}.${key}.${part}`);
  }};
  check(T.defs.common,published.common,'common');
  for(const [id,keys] of Object.entries(published.groups))check(T.group(id).fields,keys,id);
  for(const [id,keys] of Object.entries(published.types))check(T.layers(T.find(id))[2].fields,keys,id);
});
test('名前、読み、別名で探せる',()=>{
  assert.equal(T.search('ボウ')[0].id,'chart.bar');
  for(const [word,id] of [['比べる','compare.comparison'],['くらべる','compare.comparison'],['もくじ','structure.agenda'],['写真','visual.photo-text'],['箇条','message.bullets']])assert.ok(T.search(word).some(t=>t.id===id),word);
  assert.equal(T.search('').length,115);assert.deepEqual(T.search('存在しない言葉'),[]);assert.ok(T.search('円グラフ').some(t=>t.id==='chart.pie'));assert.ok(T.search('サンキー').some(t=>t.id==='chart.sankey'));
});
test('日付と貼り付けの読み取り',()=>{
  for(const [text,value] of [['2027','2027'],['2027年4月','2027-04'],['２０２７/4/1','2027-04-01'],['2027-04-31',null],['2027年13月',null],['来月',null]])assert.equal(T.parseDate(text),value);
  assert.equal(T.showDate('2027-04-01'),'2027年4月1日');
  assert.deepEqual(T.parseCells('a\t"改\n行 ""x"""\r\n1\t2\r\n'),[['a','改\n行 "x"'],['1','2']]);
});
test('保存では空欄を省き、グループの設定とほかの種類の入力を残す',()=>{
  const before={common:{title:'旧'},group:{compare:{unit:'円'}},content:{'chart.bar':{data:table,later:1},'compare.table':{emphasisColumns:['A']}}};
  const type=T.find('chart.bar'),values={common:{title:' ',message:'新'},group:{unit:'万円',showValues:false},content:{data:table,emphasis:[],direction:undefined}};
  assert.deepEqual(T.merge(before,type,values),{common:{message:'新'},group:{compare:{unit:'円'},chart:{unit:'万円',showValues:false}},content:{'chart.bar':{data:table,later:1},'compare.table':{emphasisColumns:['A']}}});
  assert.deepEqual(T.merge({content:{'compare.table':{a:'x'}}},type,{common:{},group:{},content:{}},[{layer:'content',id:'compare.table'}]),undefined);
  const p={slideType:'compare.table',input:before};
  assert.deepEqual(T.unused(p).map(u=>u.label),['棒']);assert.deepEqual(T.current(p).group,{unit:'円'});
});
test('依頼には、今の種類の入力、画像の番号、部品の元データを入れる',()=>{
  const d=doc({slideType:'visual.photo-text',input:{content:{'visual.photo-text':{image:'img-b'},'chart.bar':{data:table}}},blocks:[{type:'image',src:png,w:300,h:100,ref:'img-a'},{type:'image',src:png,w:300,h:100,ref:'img-b'},
    {type:'part',part:'table',data:{columns:[{label:'A'}],rows:[['1']]}}]});
  const r=G.request(d,0,'page',()=>2);
  assert.deepEqual([r.slideType,r.input.content.image,r.blocks[1].ratio],['visual.photo-text',2,2]);assert.deepEqual(r.blocks[2].data.rows,[['1']]);assert.ok(!JSON.stringify(r).includes('1,200'));
  const range=G.request(d,0,'range');assert.ok(!('slideType' in range)&&!('data' in range.blocks[2]));
  delete d.pages[0].slideType;delete d.pages[0].method;assert.ok(!('data' in G.request(d,0,'page').blocks[2]));
  d.pages[0].slideType='visual.photo-text';d.pages[0].input.content['visual.photo-text'].image='gone';assert.equal(G.request(d,0,'page').input.content.image,0);
});
test('利用枠を使う前に、明らかな不足を見つける',()=>{
  const text=t=>({type:'text',text:t,note:true});
  assert.match(G.shortage(doc({slideType:'chart.bar',blocks:[text('売上をグラフに')]}).pages[0]),/数値が必要/);
  for(const blocks of [[text('4月は千二百')],[{type:'text',text:'売上12'}]])assert.equal(G.shortage(doc({slideType:'chart.bar',blocks}).pages[0]),null);
  assert.equal(G.shortage(doc(chart()).pages[0]),null);
  assert.match(G.shortage(doc({slideType:'analysis.positioning',blocks:[text('当店とA店を比べる')]}).pages[0]),/数値か順番/);assert.equal(G.shortage(doc({slideType:'analysis.positioning',blocks:[text('安い順に当店、A店')]}).pages[0]),null);
  assert.match(G.shortage(doc({slideType:'visual.photo-text',blocks:[text('写真')]}).pages[0]),/画像が必要/);
  assert.ok(G.hasWork(doc(chart()).pages[0]));assert.ok(!G.hasWork(doc({slideType:'chart.bar'}).pages[0]));assert.ok(G.hasWork(doc({slideType:'structure.agenda'}).pages[0]));
});
test('返った部品と知らせを修正案に入れ、採用と取り消しで種類と入力は変わらない',()=>{
  const d=doc(chart({blocks:[{type:'part',part:'chart',data:{kind:'bar',categories:['旧'],series:[{name:'',values:[1]}]}}]})),p=d.pages[0],before=M.copy(p);
  const result={blocks:[{type:'part',part:'chart',x:64,y:64,w:600,h:300,data:{kind:'bar',categories:['4月'],series:[{name:'売上',values:[1200]}]}}],missing:[{what:'7月',reason:'空',handling:''}],conflicts:[{field:'売上',detail:'違い'}],unverified:['987'],unused:['出典']};
  const {candidate,dropped}=G.propose(result,d,0,'page',()=>new Map());
  assert.equal(dropped,0);assert.deepEqual(candidate.conflicts,result.conflicts);p.candidate=candidate;
  const again=M.normalize(M.copy(d)).pages[0].candidate;for(const k of ['missing','conflicts','unverified','unused'])assert.deepEqual(again[k],result[k]);
  G.adopt(p);assert.equal(p.blocks[0].data.categories[0],'4月');assert.ok(!('missing' in p));assert.deepEqual([p.slideType,p.input],[before.slideType,before.input]);
  G.revert(p);assert.equal(p.blocks[0].data.categories[0],'旧');assert.deepEqual(p.input,before.input);
  assert.deepEqual(G.propose({blocks:[],missing:result.missing},d,0,'page',()=>new Map()),{candidate:null,dropped:0,missing:result.missing});
  assert.throws(()=>G.propose({...result,blocks:[{...result.blocks[0],data:{kind:'bar'}}]},d,0,'page',()=>new Map()),/グラフの項目/);
});
test('画像の番号と切り抜きは保存され、固定の写しは元の設定と切り離される',()=>{
  const d=doc({blocks:[{type:'image',src:png,ref:'img-a',fit:'cover'},{type:'image',src:png,ref:'<bad>',fit:'x'}]});
  assert.deepEqual(d.pages[0].blocks.map(b=>[b.ref,b.fit]),[['img-a','cover'],[undefined,undefined]]);
  d.design.future={color:'#000000'};D.lock(d,d.pages[0]);d.design.future.color='#ffffff';assert.equal(d.pages[0].design.future.color,'#000000');
});

test('sketches use only colours that the picker defines',()=>{
  const css=require('node:fs').readFileSync(require('node:path').join(__dirname,'..','public/style.css'),'utf8');
  for(const t of T.defs.types)for(const s of t.sketch){
    const name=typeof s[0]==='string'?(s[2]?'tone':'stroke')+s[1]:'tone'+s[4];
    assert.ok(css.includes('.'+name+' ')||css.includes('.'+name+','),`${t.id}: ${name}`);
  }
});
