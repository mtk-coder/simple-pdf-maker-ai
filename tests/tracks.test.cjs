// 2つの系統（ブロック配置とスライドのデザイン）、2つの指示欄、このページだけのデザイン（docs/09-ai-settings.md）。
const test=require('node:test'),assert=require('node:assert/strict');
const V=require('../public/settings.js'),M=require('../public/model.js'),D=require('../public/design.js'),G=require('../public/generation.js'),H=require('../public/theme.js');
const {PHOTO}=require('./look-sample.cjs');
const text=(t,y,more={})=>({type:'text',x:64,y,w:600,h:60,text:t,font:20,level:'h3',colorTone:'text',color:'#1b2634',fill:'transparent',...more});
const memo=(t,y,more={})=>text(t,y,{note:true,...more});
const page=(title,more={})=>({title,background:'#ffffff',tone:'bg',method:'tools',blocks:[text(title+'の本文',60)],...more});
const doc=(...pages)=>M.normalize({version:1,title:'架空の資料',width:794,height:1123,design:{template:'business',font:'gothic',line:'normal',sizes:{h1:28,h2:24,h3:20,h4:16,h5:13}},pages:pages.length?pages:[page('一'),page('二'),page('三')]});
const again=d=>M.normalize(JSON.parse(JSON.stringify(d))),plain=v=>JSON.parse(JSON.stringify(v,(k,x)=>k==='id'?undefined:x));
const plan=(steps,more={})=>({mode:'page',page:0,pages:[1],unable:[],layout:[],tracks:['design'],steps:steps.map(s=>({note:'p1d0',quote:'直して',track:'design',...s})),...more});
const look=(p,key,value)=>({kind:'look',page:p,key,value});

test('どの設定も、どちらか1つの系統にだけ属する',()=>{
 for(const [scope,list] of [['document',V.document],['page',V.pages],['block',V.blocks],['blocks',V.blockOps],['pages',V.pageOps]])for(const key of list.keys()){
  const own=['layout','design'].filter(t=>V.allows(t,{kind:scope,key,op:key}));assert.equal(own.length,1,`${scope} ${key}`);
 }
 assert.ok(!V.allows('other',{kind:'block',key:'x'})&&!V.allows('design',{kind:'form'})&&V.allows('layout',{kind:'form'})&&!V.allows('layout',look(1,'bgColor','#eeeeee'))&&!V.allows('design',look(1,'paper','794,1123'))&&!V.allows('__proto__',{kind:'block',key:'x'}));
});
test('系統の範囲の外の変更は、画面の側でも当てない。印のない以前の案は当てる',()=>{
 const d=doc(),was=JSON.stringify(plain(d)),bad=[{kind:'block',block:'p1b1',key:'text',value:'変えた'},{kind:'blocks',page:1,op:'delete',blocks:['p1b1']},{kind:'pages',op:'delete',page:2},{kind:'page',page:1,key:'title',value:'変えた'},{kind:'document',key:'audience',value:'社内'}];
 const r=V.apply(d,plan(bad));assert.equal(r.failed.length,bad.length);assert.equal(r.lines.length,0);assert.equal(JSON.stringify(plain(r.doc)),was);
 const wrong=[{kind:'document',key:'mainColor',value:'#aa3366'},look(1,'font','mincho'),{kind:'page',page:1,key:'background',value:'#eeeeee'}].map(s=>({...s,track:'layout'})),l=V.apply(d,plan(wrong));assert.equal(l.failed.length,3);assert.equal(JSON.stringify(plain(l.doc)),was);
 const old=plan([{kind:'document',key:'mainColor',value:'#aa3366'}]);delete old.tracks;delete old.steps[0].track;assert.equal(V.apply(d,old).doc.design.theme.mainColor,'#aa3366');
});
test('以前の資料の指示は消えず、ブロック配置への指示に引き継がれる。開いて保存しても同じ',()=>{
 const notes=[memo('表を大きく',300),memo('済んだ指示',400,{done:true}),{type:'shape',note:true,shape:'rect',x:60,y:500,w:200,h:80,fill:'#dcecfb',description:'ここに写真'}],d=doc(page('一',{blocks:[text('本文',60),...notes]})),saved=again(d);
 assert.deepEqual(plain(saved),plain(d));assert.deepEqual(saved.pages[0].blocks.filter(b=>b.note).map(b=>[b.text??b.description,b.done===true]),[['表を大きく',false],['済んだ指示',true],['ここに写真',false]]);
 assert.ok(V.asked(saved.pages[0],'layout')&&!V.asked(saved.pages[0],'design'));assert.ok(!saved.pages[0].asks&&!saved.pages[0].ownDesign);
 assert.deepEqual(V.request(saved,[0],'page','layout').pages[0].notes.map(n=>n.text),['表を大きく','ここに写真']);assert.deepEqual(G.request(saved,0,'page').notes.map(n=>n.text??n.description),['表を大きく','ここに写真']);
 // デザインの側には、配置への指示も、紙面の文章も渡らない。
 const design=JSON.stringify(V.request(saved,[0],'page','design'));assert.ok(!design.includes('表を大きく')&&!design.includes('本文'));
});
test('2つの指示は別々に保存し、開いて保存しても失われない。長すぎる文は、場所を付けて知らせる',()=>{
 const asks={layout:{text:'写真を右に'},design:{text:'アクセントをオレンジに',all:true}},d=doc(page('一',{asks}),page('二',{asks:{design:{text:'余白を広く',done:true}}}),page('三',{asks:{layout:{text:'  '},design:3,other:{text:'x'}}}));
 assert.deepEqual(d.pages.map(p=>p.asks),[asks,{design:{text:'余白を広く',done:true}},undefined]);assert.deepEqual(plain(again(d)),plain(d));
 const copy=V.copyPage(d.pages[0]);assert.deepEqual(copy.asks,asks);
 assert.throws(()=>doc(page('一',{asks:{design:{text:'あ'.repeat(4001)}}})),/1ページ目の「デザインへの指示」は4000文字まで/);
 // それぞれの実行には、その系統の指示だけを渡す。デザインは、当てる範囲も渡す。
 assert.deepEqual(V.request(d,[0],'page','layout').pages[0].notes,[{ref:'p1n0',kind:'ask',text:'写真を右に'}]);assert.deepEqual(V.request(d,[0,1],'all','design').pages.map(p=>p.notes),[[{ref:'p1d0',kind:'ask',text:'アクセントをオレンジに',reach:'all'}],undefined,undefined]);
 assert.deepEqual(Object.keys(V.request(d,[0],'page','layout').document).filter(k=>!V.allows('layout',{kind:'document',key:k})),[]);
 assert.deepEqual(G.request(d,0,'page').notes,[{kind:'ask',text:'写真を右に'}]);assert.ok(G.hasWork({blocks:[],asks}));assert.ok(!G.hasWork({blocks:[],asks:{design:asks.design}}));
});
test('このページだけのデザインは、ほかのページを変えない。全項目を変えられ、保存しても残る',()=>{
 const d=doc(),was=JSON.stringify(plain(d)),values={h1:30,h2:25,h3:21,h4:17,h5:14};let n=0;
 for(const f of V.document.values()){
  if(!V.allows('design',look(1,f.key)))continue;
  const value=f.kind==='logo'?{id:'logo-1',ratio:2}:values[f.key]??(f.options?Object.keys(f.options).at(-1):{color:'#aa3366',flag:true,date:'2027-04-01'}[f.kind]??'新しい言葉');
  const r=V.apply(d,{...plan([look(2,f.key,value)]),assets:{'logo-1':PHOTO}});assert.deepEqual(r.failed,[],f.key);assert.deepEqual([r.lines.length,r.lines[0].page,r.affected],[1,2,[1]],f.key);
  const s=again(r.doc);assert.deepEqual(V.ofPage(s,s.pages[1],f),value,f.key);assert.deepEqual(plain(s.pages[0]),plain(d.pages[0]),f.key);assert.deepEqual(s.design,d.design,f.key);assert.equal(JSON.stringify(plain(d)),was);
  const back=V.apply(s,plan([look(2,f.key,'inherit')]));assert.deepEqual(back.failed,[]);assert.ok(!back.doc.pages[1].ownDesign,f.key);assert.deepEqual(plain(back.doc.pages[1]),plain(d.pages[1]),f.key);n++;
 }
 assert.equal(n,29);
 for(const s of [look(1,'mainColor','red'),look(1,'h3',60),look(1,'font','none'),look(1,'template',null),look(9,'font','mincho')]){const r=V.apply(d,plan([s]));assert.equal(r.failed.length,1,JSON.stringify(s));assert.equal(JSON.stringify(plain(r.doc)),was)}
});
test('全ページに適用すると、ページだけの同じ項目も資料全体に合わせる。固定したページは変わらない',()=>{
 let d=V.apply(doc(),plan([look(1,'accentColor','#dd7711'),look(1,'font','mincho'),look(2,'accentColor','#118833')])).doc;D.lock(d,d.pages[1]);const held=JSON.stringify(plain(d.pages[1]));
 const r=V.apply(d,plan([{kind:'document',key:'accentColor',value:'#aa3366'}]));
 assert.deepEqual(r.failed,[]);assert.equal(D.colorsOf(D.of(r.doc,r.doc.pages[0])).highlight,'#aa3366');assert.deepEqual(r.doc.pages[0].ownDesign,{font:'mincho'});assert.equal(JSON.stringify(plain(r.doc.pages[1])),held);assert.equal(D.of(r.doc,r.doc.pages[1]).theme.accentColor,'#118833');
 assert.match(r.lines.find(l=>l.page===1).to,/資料全体に合わせる/);assert.equal(V.apply(d,plan([look(2,'font','ud')])).failed.length,1);
});
test('資料全体で付けた設定を、1ページだけで外せる。固定は、そのページで見えているデザインを残す',()=>{
 const d=doc();H.set(d.design,'pageNumber','footerRight');H.set(d.design,'shadow',true);const r=V.apply(d,plan([look(1,'pageNumber',null),look(1,'shadow',false)])).doc,[a,b]=r.pages;
 assert.ok(!D.frame(r,a)&&D.frame(r,b));assert.ok(!D.of(r,a).theme);assert.deepEqual(again(r).pages[0].ownDesign,{theme:{pageNumber:null,shadow:null}});
 D.lock(r,a);assert.ok(!a.design.theme);r.design.font='mincho';assert.equal(D.of(r,a).font,'gothic');D.unlock(a);assert.equal(D.of(r,a).font,'mincho');assert.ok(!D.frame(r,a));
});
test('ベースの色を1ページだけ変えて戻すと、背景も元に戻る',()=>{
 const own=page('一',{background:'#123456'});delete own.tone;const d=doc(own),r=V.apply(d,plan([look(1,'bgColor','#fff3e0')])).doc;
 assert.deepEqual([r.pages[0].background,r.pages[0].tone],['#fff3e0','bg']);const s=again(r),back=V.apply(s,plan([look(1,'bgColor','inherit')])).doc.pages[0];assert.deepEqual([back.background,back.tone,back.ownDesign],['#123456',undefined,undefined]);
});
test('ブロック配置は、背景とデザインを変えない。採用と取り消しで、使った指示だけが動く',()=>{
 const p=page('一',{background:'#203040',asks:{layout:{text:'短く'},design:{text:'余白を広く'}}});delete p.tone;const d=doc(p),design=JSON.stringify(d.design);
 const made=G.propose({blocks:[{type:'text',x:64,y:60,w:600,h:60,text:'短い本文',level:'h3',color:'text',fill:'none',bold:false}]},d,0,'page',()=>new Map());
 assert.deepEqual([made.candidate.background,made.candidate.tone],['#203040',undefined]);assert.ok(H.contrast(made.candidate.blocks[0].color==='#1e2230'?'#ffffff':D.colorsOf(d.design)[made.candidate.blocks[0].colorTone],'#203040')>=4.5,'地の色の上で読める文字の色になる');
 d.pages[0].candidate=made.candidate;G.adopt(d.pages[0]);assert.equal(JSON.stringify(d.design),design);assert.equal(d.pages[0].background,'#203040');assert.deepEqual(d.pages[0].asks,{layout:{text:'短く',done:true},design:{text:'余白を広く'}});
 G.revert(d.pages[0]);assert.deepEqual(d.pages[0].asks,{layout:{text:'短く'},design:{text:'余白を広く'}});assert.equal(d.pages[0].blocks[0].text,'一の本文');
});
test('実行できた系統の指示だけが反映済みになる',()=>{
 const asks={layout:{text:'種類を変えて'},design:{text:'余白を広く'}},d=doc(page('一',{asks,blocks:[text('本文',60),memo('右に寄せて',300)]})),state=more=>{const p=V.apply(d,plan([look(1,'margin','wide')],more)).doc.pages[0];return [p.asks.layout.done===true,p.asks.design.done===true,p.blocks[1].done===true]};
 assert.deepEqual(state({}),[false,true,false]);assert.deepEqual(state({tracks:['layout']}),[true,false,true]);assert.deepEqual(state({tracks:['layout','design']}),[true,true,true]);
 assert.deepEqual(state({tracks:['layout','design'],layout:['p1n0','p1n2']}),[false,true,false]);assert.deepEqual(state({unable:[{note:'p1d0',what:'',reason:''}]}),[false,false,false]);
});
test('保存した案は、2つの系統とページだけのデザインも検証して残す',()=>{
 const d=doc();d.settingPlan={...plan([look(1,'font','mincho')]),layout:['p1n0','x'],run:'both',tracks:['design','other']};const s=again(d).settingPlan;
 assert.deepEqual([s.steps,s.layout,s.run,s.tracks],[d.settingPlan.steps,['p1n0'],'both',['design']]);
 for(const own of [3,{font:'x'},{theme:{mainColor:'red',unknown:null}},{sizes:{h1:1}},{theme:{logo:{id:'none',ratio:1}}}]){const p=doc(page('一',{ownDesign:own})).pages[0];assert.ok(!p.ownDesign,JSON.stringify(own))}
});
