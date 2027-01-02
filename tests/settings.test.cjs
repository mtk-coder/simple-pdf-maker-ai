// 設定の一覧と、AIの変更案を資料に当てる計算（docs/09-ai-settings.md）。
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const S=require('../public/settings.js'),M=require('../public/model.js'),D=require('../public/design.js'),H=require('../public/theme.js'),L=require('../public/look.js'),T=require('../public/types.js');
const own=require('../public/block-settings.json'),{PHOTO}=require('./look-sample.cjs');
const text=(t,y,more={})=>({type:'text',x:60,y,w:300,h:60,text:t,font:20,level:'h3',bold:false,color:'#1b2634',fill:'transparent',...more});
const samples=()=>[text('見出し',60,{level:'h2'}),{type:'shape',shape:'rect',x:60,y:200,w:120,h:80,fill:'#eaf1f8'},{type:'image',src:PHOTO,x:60,y:320,w:200,h:120},{type:'ink',x:60,y:500,w:200,h:60,points:[[0,0],[1,0],[1,1],[0,1]],starts:[2],form:'rect',color:'#ce2545',stroke:4},
 {type:'part',part:'table',x:60,y:600,w:400,h:140,data:{title:'',columns:[{label:'項目'},{label:'値'}],rows:[['甲','2']]}},text('全体を青系に',800,{note:true}),text('見やすくして',880,{note:true})];
// 手描きペンで書いた、折れ線と点のまとまり。
const hand=(y,lines=[[[500,y],[520,y+30],[540,y]],[[560,y]]])=>({...M.fromHand(lines,'#1b2634',4),colorTone:'text'}),signed=(...more)=>doc({title:'一',background:'#ffffff',tone:'bg',blocks:[text('本文',60),hand(300),hand(360),...more]});
const doc=(...pages)=>M.normalize({version:1,title:'架空の資料',width:794,height:1123,design:{template:'business',font:'gothic',line:'normal',sizes:{h1:28,h2:24,h3:20,h4:16,h5:13}},pages:pages.length?pages:[{title:'一',background:'#ffffff',tone:'bg',blocks:samples()},{title:'二',background:'#ffffff',tone:'bg',blocks:samples()},{title:'三',background:'#ffffff',tone:'bg',blocks:[text('三つ目',60)]}]});
const plan=(steps,more={})=>({mode:'page',page:0,pages:[1],unable:[],layout:[],steps:steps.map(s=>({note:'p1n6',quote:'全体を青系に',...s})),...more});
const run=(d,...steps)=>S.apply(d,plan(steps));
const strip=d=>JSON.parse(JSON.stringify(d,(k,v)=>['id','done'].includes(k)?undefined:v));
const wanted=f=>f.kind==='choice'?Object.keys(f.options).at(-1):f.kind==='font'?'mincho':f.kind==='color'?'#aa3366':f.kind==='flag'?true:f.kind==='date'?'2027-04-01':f.kind==='angle'?15:f.kind==='number'?(f.min<=30&&f.max>=30?30:f.max):'新しい言葉';

test('資料全体の全項目を、案から変えられる。元の資料は変わらない',()=>{
 const d=doc(),before=JSON.stringify(d);let n=0;
 for(const f of S.document.values()){
  const value=f.kind==='logo'?{id:'logo-1',ratio:2}:f.at==='sizes'?d.design.sizes[f.key]+1:wanted(f);
  const r=S.apply(d,{...plan([{kind:'document',key:f.key,value}]),assets:{'logo-1':PHOTO}});
  assert.deepEqual(r.failed,[],f.key);assert.equal(r.lines.length,1,f.key);assert.equal(r.lines[0].page,0);assert.deepEqual(r.affected,[0,1,2]);
  const saved=M.normalize(JSON.parse(JSON.stringify(r.doc))),got=f.key==='title'?saved.title:f.key==='paper'?`${saved.width},${saved.height}`:f.at==='sizes'?saved.design.sizes[f.key]:f.at==='design'?saved.design[f.key]:saved.design.theme[f.key];
  assert.deepEqual(got,value,f.key);assert.equal(JSON.stringify(d),before,f.key);n++;
 }
 assert.equal(n,S.defs.document.length);
});
test('資料全体の項目は、指定なしに戻せる。戻せない項目と使えない値は、理由を出して変えない',()=>{
 const d=doc();for(const f of S.document.values())if(f.at==='theme'&&f.kind!=='logo'){
  const on=run(d,{kind:'document',key:f.key,value:wanted(f)}).doc,off=run(on,{kind:'document',key:f.key,value:null});assert.equal(off.doc.design.theme?.[f.key],undefined,f.key);
 }
 for(const [key,value] of [['template',null],['paper','1,1'],['h5',60],['mainColor','blue'],['tone','rough'],['dateText','2027-13-40']]){const r=run(d,{kind:'document',key,value});assert.equal(r.failed.length,1,key);assert.deepEqual(strip(r.doc),strip(d),key)}
});
test('ブロックの全項目を、使える種類のすべてで変えられる。使えない種類では変えない',()=>{
 const d=doc(),types=['text','shape','image','ink','part'];
 for(const f of S.blocks.values())types.forEach((type,i)=>{
  const shown={border:['borderColor','borderStyle'],shadow:['shadowX','shadowY','shadowBlur'],fit:['cropX','cropY']},base=Object.entries(shown).flatMap(([k,v])=>v.includes(f.key)&&S.blocks.get(k).types.includes(type)?[{kind:'block',block:`p1b${i+1}`,key:k,value:k==='fit'?'cover':2}]:[]);
  const r=run(d,...base,{kind:'block',block:`p1b${i+1}`,key:f.key,value:wanted(f)}),b=r.doc.pages[0].blocks[i];
  const part=type==='part'&&f.kind==='color'&&f.key!=='borderColor',ok=f.types.includes(type)&&(!part||D.colorFields(d.pages[0].blocks[i]).some(c=>c.key===(f.part??f.key)));
  if(!ok){assert.equal(r.failed.length,1,`${type} ${f.key}`);return}
  assert.deepEqual(r.failed,[],`${type} ${f.key}`);assert.equal(r.lines.at(-1).page,1);assert.ok(r.lines.at(-1).label.includes(f.label));
  const got=own.settings.some(s=>s.key===f.key)?L.get(b,f.key):part?b.colors[f.part??f.key]:b[f.key];assert.deepEqual(got,wanted(f),`${type} ${f.key}`);
  assert.deepEqual(r.affected,[0]);assert.deepEqual(strip(r.doc.pages[1]),strip(d.pages[1]));
 });
});
test('ブロックの並べ方と操作を、すべて当てられる',()=>{
 const d=doc({title:'一',background:'#ffffff',tone:'bg',blocks:[...samples(),hand(300),hand(360)]}),more={copyStyle:{from:'p1b1'},scale:{value:150}},now=(r,i)=>r.doc.pages[0].blocks[i];
 const first=run(d,{kind:'block',block:'p1b2',key:'corner',value:20},{kind:'block',block:'p1b2',key:'fill',value:'#aa3366'}).doc;
 for(const o of S.blockOps.values()){const from=o.op.startsWith('reset')?first:d,r=run(from,{kind:'blocks',page:1,op:o.op,blocks:o.op==='join'?['p1b8','p1b9']:['p1b2','p1b3','p1b4'],to:o.to?'page':undefined,...more[o.op]});assert.deepEqual(r.failed,[],o.op);assert.equal(r.lines.at(-1).label,o.label)}
 const one=(op,...b)=>run(d,{kind:'blocks',page:1,op,blocks:b,to:'page',value:150,from:'p1b1'});
 assert.equal(now(one('center','p1b3'),2).x,297);assert.equal(now(one('left','p1b3'),2).x,0);assert.equal(now(one('bottom','p1b3'),2).y,1003);assert.equal(now(one('scale','p1b3'),2).w,300);
 assert.equal(one('delete','p1b3').doc.pages[0].blocks.length,d.pages[0].blocks.length-1);assert.equal(one('duplicate','p1b3').doc.pages[0].blocks.length,d.pages[0].blocks.length+1);
 assert.equal(one('group','p1b1','p1b2').doc.pages[0].blocks.filter(b=>b.group).length,2);assert.equal(now(one('back','p1b3'),0).type,'image');assert.ok(!now(run(first,{kind:'blocks',page:1,op:'resetLook',blocks:['p1b2']}),1).look);
 assert.equal(one('spaceX','p1b1','p1b2').failed.length,1);
});
test('手描きペンの線も、ペン線の全項目を変えられ、線そのものは変わらない',()=>{
 const d=signed(),ink=r=>r.doc.pages[0].blocks.filter(b=>b.type==='ink'),was=d.pages[0].blocks[1];
 for(const f of S.blocks.values())if(f.types.includes('ink')&&!['corner','asDrawn'].includes(f.key)){
  const base=f.needs==='shadow'?[{kind:'block',block:'p1b2',key:'shadow',value:20}]:[],r=run(d,...base,{kind:'block',block:'p1b2',key:f.key,value:wanted(f)}),b=ink(r)[0];assert.deepEqual(r.failed,[],f.key);assert.match(r.lines.at(-1).block,/^(手描き（2本）|図形)/);
  assert.deepEqual(own.settings.some(s=>s.key===f.key)?L.get(b,f.key):b[f.key],wanted(f),f.key);assert.deepEqual([b.points,b.starts,b.hand],[was.points,was.starts,true],f.key);assert.deepEqual(strip(ink(r)[1]),strip(d.pages[0].blocks[2]));
  assert.ok(M.normalize(JSON.parse(JSON.stringify(r.doc))).pages[0].blocks[1].hand);
 }
});
test('手描きを、分ける、まとめる、整える、消す。位置と点は変わらない',()=>{
 const d=signed(text('別の文字',600)),all=r=>r.doc.pages[0].blocks.filter(b=>b.type==='ink'),places=list=>list.flatMap(b=>M.strokesOf(b)).flat(),near=(a,b)=>{assert.equal(a.length,b.length);a.forEach((p,i)=>assert.ok(Math.hypot(p[0]-b[i][0],p[1]-b[i][1])<.05))},before=places(d.pages[0].blocks.filter(b=>b.type==='ink'));
 const split=run(d,{kind:'blocks',page:1,op:'split',blocks:['p1b2']});assert.deepEqual(split.failed,[]);assert.equal(all(split).length,3);assert.ok(all(split).every(b=>b.hand&&!b.form&&b.colorTone==='text'));near(places(all(split)),before);
 const join=run(d,{kind:'blocks',page:1,op:'join',blocks:['p1b2','p1b3']});assert.deepEqual(join.failed,[]);assert.equal(all(join).length,1);assert.equal(all(join)[0].starts.length,3);assert.equal(all(join)[0].id,d.pages[0].blocks[1].id);near(places(all(join)),before);
 for(const blocks of [['p1b2'],['p1b1','p1b2']]){const r=run(d,{kind:'blocks',page:1,op:'join',blocks});assert.equal(r.failed.length,1);assert.deepEqual(strip(r.doc.pages[0].blocks),strip(d.pages[0].blocks))}
 const box=[[[450,420],[600,421],[601,500],[450,500],[450,423]]],e=signed(hand(0,box));e.pages[0].blocks.splice(1,2);const tidy=run(e,{kind:'block',block:'p1b2',key:'asDrawn',value:false});
 assert.deepEqual(tidy.failed,[]);assert.deepEqual([tidy.lines[0].from,tidy.lines[0].to],['オン','オフ']);assert.equal(all(tidy)[0].form,'rect');assert.deepEqual(all(tidy)[0].points,e.pages[0].blocks[1].points);
 const same=run(e,{kind:'block',block:'p1b2',key:'asDrawn',value:true});assert.deepEqual([same.lines,same.failed],[[],[]]);assert.equal(run(d,{kind:'block',block:'p1b2',key:'asDrawn',value:false}).failed.length,1);
 assert.equal(all(run(d,{kind:'blocks',page:1,op:'delete',blocks:['p1b2']})).length,1);assert.deepEqual(S.request(d,[0],'page','layout').pages[0].blocks.map(b=>b.hand),[undefined,true,true,undefined]);
});
test('消すブロックや並べ替えがあっても、番号は元の並びのものを指す',()=>{
 const r=run(doc(),{kind:'blocks',page:1,op:'delete',blocks:['p1b1']},{kind:'block',block:'p1b3',key:'x',value:111},{kind:'blocks',page:1,op:'front',blocks:['p1b2']});
 const page=r.doc.pages[0].blocks;assert.ok(!page.some(b=>b.text==='見出し'));assert.equal(page.find(b=>b.type==='image').x,111);assert.equal(page.at(-1).type,'shape');
});
test('ページの設定と操作',()=>{
 const d=doc();let r=run(d,{kind:'page',page:2,key:'background',value:'#eeeeee'},{kind:'page',page:2,key:'title',value:'新しい見出し'},{kind:'page',page:2,key:'slideType',value:'structure.cover'});
 assert.deepEqual(r.failed,[]);assert.deepEqual([r.doc.pages[1].background,r.doc.pages[1].title,r.doc.pages[1].slideType],['#eeeeee','新しい見出し','structure.cover']);assert.deepEqual(r.affected,[1]);
 r=run(d,{kind:'pages',op:'delete',page:3},{kind:'pages',op:'add',page:2,title:'まとめ'},{kind:'pages',op:'duplicate',page:1},{kind:'pages',op:'move',page:2,to:1});
 assert.deepEqual(r.doc.pages.map(p=>p.title),['二','一','一（複製）','まとめ']);assert.deepEqual(r.origins,[1,0,null,null]);assert.deepEqual(r.removed,[2]);assert.deepEqual(S.dangers(r),['・3ページ目: 「三」を消す']);
 r=run(d,{kind:'pages',op:'move',page:3,to:2},{kind:'pages',op:'add',page:3,title:'甲'},{kind:'pages',op:'add',page:3,title:'乙'},{kind:'pages',op:'add',page:1,title:'丙'},{kind:'pages',op:'add',page:1,title:'丁'});
 assert.deepEqual(r.doc.pages.map(p=>p.title),['一','丙','丁','三','二','甲','乙']);
 const only=doc({title:'一',background:'#ffffff',blocks:samples()});assert.equal(run(only,{kind:'pages',op:'delete',page:1}).failed.length,1);
});
test('フォームの全種類の入力を、案から入れられる',()=>{
 let n=0;for(const type of T.defs.types.filter(t=>t.ready))for(const layer of T.layers(type))for(const f of layer.fields){
  if(f.type==='image')continue;
  const rows=f.type==='rows',cell=c=>c.type==='choice'?c.options[0].id:c.type==='date'?'2027-04':c.type==='number'?'12':c.type==='boolean'?true:'言葉';
  const value=rows?[Object.fromEntries(f.columns.filter(c=>c.type!=='image').map(c=>[c.key,cell(c)]))]:['table','numberTable'].includes(f.type)?{columns:['項目','値'],rows:[['甲','12']]}:f.type==='boolean'?true:f.type==='multi'?['甲']:cell(f);
  const d=doc({title:'一',background:'#ffffff',slideType:type.id,blocks:samples()}),r=run(d,{kind:'form',page:1,field:`${layer.layer}.${f.key}`,value});
  assert.deepEqual(r.failed,[],`${type.id} ${f.key}`);assert.equal(r.lines.length,1);assert.ok(r.lines[0].later);assert.ok(r.doc.pages[0].input,f.key);
  assert.equal(run(r.doc,{kind:'form',page:1,field:`${layer.layer}.${f.key}`,value:null}).doc.pages[0].input,undefined);n++;
 }
 assert.ok(n>100);
});
test('固定したページは変わらず、固定を外す指示があれば変わる',()=>{
 const d=doc();D.lock(d,d.pages[1]);const was=JSON.stringify(d.pages[1]),all={kind:'document',key:'mainColor',value:'#1d4ed8'};
 let r=run(d,all,{kind:'page',page:2,key:'background',value:'#eeeeee'},{kind:'block',block:'p2b1',key:'align',value:'center'},{kind:'pages',op:'delete',page:2});
 assert.equal(r.failed.length,3);assert.equal(JSON.stringify(r.doc.pages[1]),was);assert.deepEqual(r.affected,[0,2]);
 r=run(d,{kind:'page',page:2,key:'background',value:'#eeeeee'},{kind:'page',page:2,key:'locked',value:false});assert.deepEqual(r.failed,[]);assert.equal(r.doc.pages[1].background,'#eeeeee');assert.deepEqual(S.dangers(r),['・2ページ目: 固定を外す']);
 // 固定は、同じ案のほかの変更を当てた後に付ける。
 r=run(doc(),all,{kind:'page',page:1,key:'locked',value:true});assert.equal(D.colorsOf(r.doc.pages[0].design).accent,'#1d4ed8');
});
test('設定で済んだ指示だけに反映済みの印を付け、紙面を作る指示とできなかった指示は残す',()=>{
 const d=doc(),step={kind:'document',key:'mainColor',value:'#1d4ed8'},done=r=>r.doc.pages[0].blocks.filter(b=>b.note).map(b=>b.done===true);
 assert.deepEqual(done(S.apply(d,plan([step],{layout:['p1n7']}))),[true,false]);assert.deepEqual(done(S.apply(d,plan([step],{unable:[{note:'p1n7',what:'',reason:''}]}))),[true,false]);assert.deepEqual(done(S.apply(d,plan([step]))),[true,true]);
});
test('保存したデータの案は検証し、壊れた案は捨てる。資料はそのまま開く',()=>{
 const d=doc();d.settingPlan=plan([{kind:'document',key:'mainColor',value:'#1d4ed8'}]);const again=M.normalize(JSON.parse(JSON.stringify(d)));assert.deepEqual(again.settingPlan.steps,d.settingPlan.steps);
 for(const bad of [1,[],{},{...plan([]),steps:[{kind:'eval'}]},{...plan([]),pages:'x'}])assert.ok(!M.normalize({...JSON.parse(JSON.stringify(d)),settingPlan:bad}).settingPlan?.steps?.length,JSON.stringify(bad));
});
test('AIへ渡す一覧は、対象のページの指示とブロックだけを含み、画像の中身を含まない',()=>{
 const d=doc(),q=S.request(d,[0],'page','layout');assert.equal(q.pages.length,3);assert.ok(!q.pages[1].blocks&&!q.pages[1].notes);assert.deepEqual(q.pages[0].notes.map(n=>n.ref),['p1n6','p1n7']);assert.deepEqual(q.pages[0].blocks.map(b=>b.ref),['p1b1','p1b2','p1b3','p1b4','p1b5']);assert.ok(!JSON.stringify(q).includes('data:image'));
});
test('docs の表が、設定の一覧と同じ',()=>{
 const md=fs.readFileSync(path.join(__dirname,'../docs/09-ai-settings.md'),'utf8');assert.ok(md.replaceAll('\r\n','\n').includes(require('./settings-table.cjs')),'node tests/settings-table.cjs の出力を docs/09-ai-settings.md に貼る');
});
test('公開した設定の名前と選択肢は、消えず、変わらない',()=>{
 const published=require('./published-settings.json'),now=require('./settings-table.cjs').keys();
 for(const [scope,fields] of Object.entries(published))for(const [key,options] of Object.entries(fields)){assert.ok(now[scope][key],`${scope}.${key}`);for(const o of options)assert.ok(now[scope][key].includes(o),`${scope}.${key}.${o}`)}
 assert.deepEqual(now,published,'増やしたときは node tests/settings-table.cjs keys の出力を published-settings.json に足す');
});
