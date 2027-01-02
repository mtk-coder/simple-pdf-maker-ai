// 表紙と章の区切りのレイアウト。並べ直しても中身が失われないこと、変えないページと理由、保存、AIの変更案（docs/13-layouts.md）。
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const K=require('../public/layouts.js'),M=require('../public/model.js'),D=require('../public/design.js'),V=require('../public/settings.js'),G=require('../public/generation.js');
const sample=require('./layout-sample.cjs'),published=require('./published-settings.json');
const load=(...a)=>{const d=M.normalize(sample(...a));return D.apply(d)},one=(name,size,design)=>load([name],size,design),ids=role=>K.ofRole(role).map(l=>l.id);
// 中身。場所、大きさ、レイアウトの印、配色の名前を除いた、失われてはいけないもの。
const content=p=>p.blocks.filter(b=>!['panel','rule'].includes(b.slot)).map(b=>JSON.stringify({id:b.id,type:b.type,text:b.text,src:b.src,data:b.data,bold:b.bold,own:b.own,color:b.own?b.color:undefined,points:b.points,pin:b.pin,note:b.note,group:b.group})).sort();
const put=(d,id,more)=>K.put(d,d.pages[0],id,more),why=(name,id,pattern,more)=>{const d=one(name),before=M.copy(d),r=put(d,id,more);assert.match(r.why??'変わった',pattern,`${name} ${id}`);assert.deepEqual(d,before,'変えないページは、1文字も変わらない');return r};

test('一覧は、役割ごとに5種ずつ。公開した番号は消えず、変わらない',()=>{
 assert.deepEqual([ids('cover').length,ids('section').length,ids('body').length],[5,5,0]);assert.deepEqual(Object.fromEntries(K.list.map(l=>[l.id,[]])),published.layouts,'足したら published-settings.json にも足す');
 for(const l of K.list){assert.ok(l.label&&l.about);assert.ok(!l.needs||K.defs.needs[l.needs])}
});
test('どの資料でも、並べ直して中身が失われず、入らないページは1文字も変わらない',()=>{
 let changed=0,kept=0;
 for(const size of Object.keys(sample.sizes))for(const name of sample.names)for(const template of ['business','set-frame','set-board']){
  for(const l of K.list){
   const d=one(name,size,{template}),p=d.pages[0];if(K.roleOf(d,p)!==l.role)continue;const before=M.copy(d),all=content(p),r=put(d,l.id);
   if(r.why){kept++;assert.deepEqual(d,before,`${name} ${l.id}`);continue}
   changed++;assert.deepEqual(content(p),all,`${size} ${name} ${l.id}`);assert.equal(p.layout,l.id);
   // 紙面の中に収まり、保存しても同じで、もう一度当てても変わらない。
   for(const b of p.blocks.filter(b=>b.placed))assert.ok(b.x>=0&&b.y>=0&&b.x+b.w<=d.width&&b.y+b.h<=d.height+1,`${size} ${name} ${l.id} ${b.slot}`);
   const again=D.apply(M.normalize(M.copy(d))),plain=x=>JSON.parse(JSON.stringify(x,(k,v)=>k==='id'?undefined:v));assert.deepEqual(plain(again),plain(d));assert.deepEqual(K.put(d,p,l.id),{changed:false});
  }
 }
 assert.ok(changed>250&&kept>80,`${changed} ${kept}`);
});
test('AからBに変えてAに戻すと、初めのAと同じになる',()=>{
 const plain=p=>p.blocks.map(({id,...b})=>JSON.parse(JSON.stringify(b)));
 for(const [name,role] of [['cover','cover'],['cover-own','cover'],['section','section']])for(const a of ids(role))for(const b of ids(role)){
  const d=one(name);if(put(d,a).why)continue;const first=plain(d.pages[0]);if(put(d,b).why)continue;assert.deepEqual(put(d,a),{changed:a!==b});assert.deepEqual(plain(d.pages[0]),first,`${a} ${b}`);
 }
});
test('変えられないページは、理由と、次にできることを返す',()=>{
 assert.match(why('cover','cover-photo',/写真がない/).hint,/写真を足す/);assert.match(why('cover-photo','cover-left',/写真か画像が文字と重なる/).hint,/写真を大きく/);why('cover-photos','cover-photo',/重なる/);
 why('cover-huge','cover-left',/入りきらない/);why('cover-full','cover-center',/ページ全体を覆う図形/);why('empty','cover-left',/まだ何も/);why('section-bare','section-number',/番号の文字がない/);why('section-bare','section-panel',/番号の文字がない/);
 why('section-part','section-quiet',/動かせない表と重なる/);why('cover','section-full',/章の区切りと見なしていない/);why('cover','nothing',/ないレイアウト/);why('cover-old','cover-band',/読みにくくなる/);
 for(const [change,pattern] of [[p=>{p.blocks[0].pin=true},/題を、固定/],[p=>{p.blocks[0].angle=10},/題を、固定/],[p=>{p.blocks[0].group=p.blocks[1].group='g'},/グループ/],[p=>{p.candidate={blocks:[]}},/採用していない/]]){
  const d=one('cover');change(d.pages[0]);const before=M.copy(d);assert.match(put(d,'cover-left').why,pattern);assert.deepEqual(d,before)}
 const d=one('cover');D.lock(d,d.pages[0]);assert.match(put(d,'cover-left').why,/固定したページ/);
});
test('自分で選んだ色、見た目、指示、固定したブロックは残る',()=>{
 let d=one('cover-own');assert.ok(put(d,'cover-center').changed);let [title,sub]=d.pages[0].blocks;assert.equal(title.color,'#b3261e');assert.deepEqual([sub.look.align,sub.look.spacing],['center',6]);
 // 帯の上で読めない色なら、変えない。読める色なら、残して載せる。
 assert.match(put(d,'cover-band').why,/色を自分で選んだ/);title.color='#ffffff';assert.ok(put(d,'cover-band').changed);assert.equal(d.pages[0].blocks.find(b=>b.slot==='title').color,'#ffffff');
 d=one('cover-note');const note=M.copy(d.pages[0].blocks[1]);assert.ok(put(d,'cover-band').changed);assert.deepEqual(d.pages[0].blocks.find(b=>b.note),note);
 d=one('section-pin');const pin=M.copy(d.pages[0].blocks[2]);assert.ok(put(d,'section-quiet').changed);assert.deepEqual(d.pages[0].blocks.find(b=>b.pin),pin);
 // 題より上にあった宛先は、題より上のまま。
 d=one('cover-decor');assert.ok(put(d,'cover-left').changed);const at=s=>d.pages[0].blocks.find(b=>b.slot===s).y;assert.ok(at('above')<at('title')&&at('title')<at('subtitle'));
});
test('手で動かしたページは、選んだときだけ並べ直す',()=>{
 const d=one('cover'),p=d.pages[0];put(d,'cover-band');assert.equal(K.moved(p),false);p.blocks.find(b=>b.slot==='title').x+=30;assert.equal(K.moved(p),true);
 const before=M.copy(d);assert.match(put(d,'cover-left').why,/手で動かした/);assert.deepEqual(d,before);assert.ok(put(d,'cover-left',{moved:true}).changed);assert.equal(K.moved(p),false);assert.ok(!p.blocks.some(b=>b.slot==='panel'));
 // 色を変えた帯は利用者のものとして残し、次のレイアウトの色の面に使い回す。使わないレイアウトには変えない。
 put(d,'cover-band');const band=p.blocks.find(b=>b.slot==='panel');D.setColor(band,'fill','#115533');assert.match(put(d,'cover-left').why,/手で直している/);assert.ok(put(d,'cover-band',{moved:true}));assert.equal(p.blocks.find(b=>b.slot==='panel').fill,'#115533');
});
test('役割は、種類か1ページ目で決め、選び直せる',()=>{
 const d=load(['cover','section','section-bare']);d.pages.push(M.normalize({version:1,pages:[{blocks:[]}]}).pages[0]);assert.deepEqual(d.pages.map(p=>K.roleOf(d,p)),['cover','section','section','body']);
 K.setRole(d,d.pages[3],'section');assert.equal(d.pages[3].role,'section');K.setRole(d,d.pages[3],'body');assert.ok(!('role' in d.pages[3]));
 K.setRole(d,d.pages[1],'body');const r=K.run(d,{section:'section-full',cover:'cover-left'});assert.deepEqual([r.done,r.kept,r.same],[[1,3],[],[]]);assert.equal(D.isCover(d,1),false);
 assert.equal(M.normalize(M.copy(d)).pages[1].role,'body');
});
test('題と番号だけは h1 の何倍かで決まり、h1 と一緒に変わる。ブロックは動かない',()=>{
 const d=one('section'),p=d.pages[0],get=s=>p.blocks.find(b=>b.slot===s);put(d,'section-number');assert.ok(get('title').scale>=1&&get('number').scale>2&&!get('title').level);assert.ok(!get('subtitle').scale);
 const boxes=()=>p.blocks.map(b=>[b.x,b.y,b.w,b.h]),was=boxes(),font=get('title').font;d.design.sizes={...d.design.sizes,h1:40};D.apply(d);assert.ok(get('title').font>font);assert.ok(get('number').font<=180);assert.deepEqual(boxes(),was);assert.deepEqual(K.stale(d),[1]);put(d,'section-number');assert.deepEqual(K.stale(d),[]);
 // 土台や色を変えても動かず、枠が変わって合わなくなれば分かる。
 const e=one('cover');put(e,'cover-band');const before=e.pages[0].blocks.map(b=>[b.x,b.y,b.w,b.h]);D.adoptBase(e,{id:'set-frame'});D.apply(e);assert.deepEqual(e.pages[0].blocks.map(b=>[b.x,b.y,b.w,b.h]),before);assert.deepEqual(K.stale(e),[1]);
 // 段階を選び直すと、レイアウトの大きさをやめる。
 const s=V.apply(d,{pages:[1],steps:[{kind:'block',block:`p1b${p.blocks.indexOf(get('title'))+1}`,key:'level',value:'h2',note:'p1n0'}],unable:[],layout:[]}).doc.pages[0].blocks.find(b=>b.slot==='title');assert.deepEqual([s.level,s.scale],['h2',undefined]);
});
test('以前の資料は、読み込んでも何も足さない。壊れた印は、その項目だけを外す',()=>{
 const old=sample(['cover-old','cover']);for(const p of old.pages)delete p.role;const d=M.normalize(old);assert.ok(d.pages.every(p=>!('layout' in p)&&!('role' in p)&&p.blocks.every(b=>!('slot' in b)&&!('placed' in b)&&!('scale' in b))));
 const broken=sample(['cover']);Object.assign(broken.pages[0],{layout:'cover-nothing',role:'king'});Object.assign(broken.pages[0].blocks[0],{slot:'title',placed:{x:1,y:'a',w:3,h:4},scale:99});Object.assign(broken.pages[0].blocks[1],{slot:'panel',scale:2});
 const p=M.normalize(broken).pages[0];assert.deepEqual([p.layout,p.role,p.blocks[0].slot,p.blocks[0].placed,p.blocks[0].scale,p.blocks[1].slot,p.blocks[1].scale],[undefined,undefined,'title',undefined,undefined,undefined,undefined]);
});
test('複製、用紙の変更、固定でも、印が正しく残る',()=>{
 const d=one('cover');put(d,'cover-band');const c=V.copyPage(d.pages[0]);assert.deepEqual([c.layout,K.moved(c)],['cover-band',false]);
 V.resize(d,794,1123);assert.equal(K.moved(d.pages[0]),false);assert.deepEqual(K.stale(d),[1]);
 const [b]=V.duplicate(d.pages[0],[d.pages[0].blocks.find(b=>b.slot==='title')]);assert.ok(!b.slot&&!b.placed&&!b.scale);
 const e=one('cover');put(e,'cover-band');D.lock(e,e.pages[0]);const kept=M.normalize(M.copy(e)).pages[0];assert.ok(kept.locked&&kept.layout==='cover-band'&&kept.blocks.some(b=>b.slot==='panel'&&b.placed));
});
const plan=(...steps)=>({mode:'page',page:0,pages:[1],steps:steps.map(s=>({note:'p1n0',quote:'帯',track:'layout',...s})),unable:[],layout:[],tracks:['layout']});
test('AIの変更案は、ブロック配置の系統だけで当たり、固定と手で動かしたページは変えない',()=>{
 const d=load(['cover','section','section','section-bare']);D.lock(d,d.pages[2]);const source=M.copy(d);let r=V.apply(d,plan({kind:'layout',page:0,value:'section-number'},{kind:'layout',page:1,value:'cover-band'}));
 assert.deepEqual(d,source);assert.deepEqual(r.lines.map(l=>[l.page,l.label,l.from,l.to]),[[2,'レイアウト','指定なし','大きな番号'],[1,'レイアウト','指定なし','帯']]);assert.deepEqual(r.affected,[0,1]);
 assert.deepEqual(r.failed.map(f=>f.what),['3ページ目のレイアウト「大きな番号」','4ページ目のレイアウト「大きな番号」']);assert.match(r.failed[0].reason,/固定したページ/);assert.match(r.failed[1].reason,/番号の文字がない/);
 const m=r.doc;m.pages[0].blocks.find(b=>b.slot==='title').y+=20;r=V.apply(m,plan({kind:'layout',page:1,value:'cover-left'}));assert.deepEqual(r.lines,[]);assert.match(r.failed[0].reason,/手で動かした/);
 // デザインの系統からは変えられない。ない番号、ない役割も断る。
 r=V.apply(d,{...plan({kind:'layout',page:1,value:'cover-band',track:'design'}),tracks:['design']});assert.deepEqual([r.lines,r.failed.length,r.doc.pages[0].layout],[[],1,undefined]);assert.equal(V.allows('design',{kind:'layout'}),false);assert.equal(V.allows('layout',{kind:'layout'}),true);
 assert.equal(V.apply(d,plan({kind:'layout',page:1,value:'cover-x'})).failed.length,1);assert.match(V.apply(one('section'),plan({kind:'layout',page:0,value:'cover-left'})).failed[0].reason,/表紙と見なすページがない/);
 // 役割の変更と一緒に頼める。ブロックを指した場所の指示は、レイアウトより後に当てる。保存しても案が残る。
 const both=plan({kind:'page',page:1,key:'role',value:'section'},{kind:'layout',page:1,value:'section-full'},{kind:'block',block:'p1b3',key:'x',value:300});r=V.apply(d,both);assert.deepEqual([r.failed,r.doc.pages[0].layout,r.doc.pages[0].role,r.doc.pages[0].blocks.find(b=>b.text==='2027年4月').x],[[],'section-full','section',300]);
 assert.equal(M.normalize({...M.copy(d),settingPlan:both}).settingPlan.steps.length,3);
});
const answer=(p,...blocks)=>({blocks:blocks.map(b=>({bold:true,level:'h3',color:'text',x:60,y:60,w:700,h:60,type:'text',source:0,...b})),missing:[]}),measure=blocks=>new Map(blocks.map(b=>[b.id,b.h]));
test('レイアウトを選んだページは、AIが文章を作り直しても、同じレイアウトに並ぶ',()=>{
 const d=one('cover'),p=d.pages[0];put(d,'cover-band');const titleAt=p.blocks.findIndex(b=>b.slot==='title')+1,panelAt=p.blocks.findIndex(b=>b.slot==='panel')+1;
 const sent=G.request(d,0,'page').blocks;assert.equal(sent[titleAt-1].level,'h1');
 const r=G.propose(answer(p,{type:'shape',shape:'rect',fill:'accent',x:0,y:200,w:1056,h:120,source:panelAt},{text:'新しい題',level:'h1',color:'onAccent',source:titleAt},{text:'新しい副題',y:130}),d,0,'page',measure);
 assert.equal(r.candidate.layout,'cover-band');const c=r.candidate.blocks;assert.deepEqual(c.map(b=>b.slot),['panel','title','subtitle']);assert.equal(c[1].scale,1.7);p.candidate=r.candidate;assert.ok(M.normalize(M.copy(d)).pages[0].candidate.layout);
 G.adopt(p);D.apply(d);assert.equal(p.layout,'cover-band');assert.equal(K.moved(p),false);assert.deepEqual(K.put(d,p,'cover-band'),{changed:false});G.revert(p);assert.equal(p.blocks[titleAt-1].text,'窓口の改善と来年度の進め方');
 // 並べられない案は、AIの並べ方のまま見せ、レイアウトの印を外す。
 const other=G.propose(answer(p,{text:'新しい題',level:'h1',source:titleAt},{type:'shape',shape:'ellipse',fill:'surface',x:100,y:150,w:600,h:300}),d,0,'page',measure);assert.ok(!other.candidate.layout&&other.candidate.blocks.every(b=>!b.slot&&!b.placed&&!b.scale));p.candidate=other.candidate;G.adopt(p);assert.ok(!('layout' in p));
});
test('レイアウトの計算に、外の文字や画像は入らない',()=>{
 const code=['layouts.js','layouts.json','layout-picker.js'].map(f=>fs.readFileSync(path.join(__dirname,'../public',f),'utf8')).join('\n');assert.doesNotMatch(code,/https?:|innerHTML|url\(/);
});
