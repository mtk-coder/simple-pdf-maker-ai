// 表紙、中身、章の区切りのレイアウト。並べ直しても中身が失われないこと、変えないページと理由、保存、AIの変更案（docs/13-layouts.md）。
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const K=require('../public/layouts.js'),M=require('../public/model.js'),D=require('../public/design.js'),V=require('../public/settings.js'),G=require('../public/generation.js');
const T=require('../public/types.js'),sample=require('./layout-sample.cjs'),published=require('./published-settings.json');
const load=(...a)=>{const d=M.normalize(sample(...a));return D.apply(d)},one=(name,size,design)=>load([name],size,design),ids=role=>K.ofRole(role).map(l=>l.id);
// 中身。場所、大きさ、レイアウトの印、配色の名前を除いた、失われてはいけないもの。
const content=p=>p.blocks.filter(b=>!['panel','rule'].includes(b.slot)).map(b=>JSON.stringify({id:b.id,type:b.type,text:b.text,src:b.src,data:b.data,bold:b.bold,own:b.own,color:b.own?b.color:undefined,points:b.points,pin:b.pin,note:b.note,group:b.group})).sort();
const put=(d,id,more)=>K.put(d,d.pages[0],id,more),why=(name,id,pattern,more)=>{const d=one(name),before=M.copy(d),r=put(d,id,more);assert.match(r.why??'変わった',pattern,`${name} ${id}`);assert.deepEqual(d,before,'変えないページは、1文字も変わらない');return r};

test('一覧は、役割ごとに5種ずつ。公開した番号は消えず、変わらない',()=>{
 assert.deepEqual([ids('cover').length,ids('section').length,ids('body').length],[5,5,5]);assert.deepEqual(Object.fromEntries(K.list.map(l=>[l.id,[]])),published.layouts,'足したら published-settings.json にも足す');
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
 for(const [name,role] of [['cover','cover'],['cover-own','cover'],['section','section'],...sample.names.filter(n=>n.startsWith('body')).map(n=>[n,'body'])])for(const a of ids(role))for(const b of ids(role)){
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
const slots=d=>d.pages[0].blocks,named=(d,s)=>slots(d).find(b=>b.text?.startsWith(s)),partOf=(d,part)=>slots(d).find(b=>b.part===part);
test('中身は、順番と横並びを保って、段と脇に分かれる',()=>{
 // 2段。カードの後に、グラフと文章。狭い段では、図と文章を縦に積む。注記は下に幅いっぱいで置く。
 let d=one('body-many');assert.ok(put(d,'body-two').changed);const [cards,chart,list,foot]=[partOf(d,'cards'),partOf(d,'chart'),named(d,'・朝'),named(d,'数値は')];
 assert.ok(cards.x+cards.w<chart.x&&chart.x===list.x&&chart.y+chart.h<=list.y);assert.ok(foot.w>800&&foot.y>list.y);
 // 本文と脇。最後の文章だけが、淡い面に載る。
 assert.ok(put(d,'body-aside').changed);const panel=slots(d).find(b=>b.slot==='panel'),on=named(d,'・朝');assert.equal(panel.fillTone,'surface');assert.ok(on.x>panel.x&&on.x+on.w<panel.x+panel.w&&slots(d).indexOf(panel)<slots(d).indexOf(on));assert.ok(partOf(d,'chart').x<panel.x);
 // 面は、次のレイアウトで外れる。見出しと小見出しの大きさは変わらない。
 assert.ok(put(d,'body-side-head').changed);assert.ok(!slots(d).some(b=>b.slot==='panel'));const title=slots(d).find(b=>b.slot==='title');assert.deepEqual([title.level,title.scale],['h1',undefined]);assert.ok(title.x+title.w<cards.x||title.x+title.w<partOf(d,'cards').x);
 // 小見出しは、次の文章から離れない。
 d=one('body-heads');put(d,'body-two');const heads=slots(d).filter(b=>b.level==='h3');for(const h of heads){const next=slots(d)[slots(d).indexOf(h)+1];assert.ok(next.x===h.x&&next.y>h.y&&next.y-h.y-h.h<12)}
 // 写真の説明は、写真のすぐ下のまま。2つの案の比較は、列と行がそろったまま。
 d=one('body-photo');put(d,'body-side-head');const photo=slots(d).find(b=>b.type==='image'),about=named(d,'3階');assert.equal(about.x,photo.x);assert.ok(about.y-photo.y-photo.h<12&&Math.abs(photo.w/photo.h-1.5)<.02);
 for(const id of ['body-top','body-side-head','body-two','body-airy']){d=one('body-compare');put(d,id);const [a,b,x,y]=['案A','案B','窓口を1つ','窓口を増'].map(s=>named(d,s));assert.ok(a.y===b.y&&x.y===y.y&&a.x===x.x&&b.x===y.x&&a.x+a.w<=b.x,id)}
});
test('中身の、まとまり、固定、指示は、形と位置の関係が変わらない',()=>{
 let d=one('body-hand');const gap=d=>{const a=slots(d).find(b=>b.form==='arrow'),b=named(d,'2つ目');return [b.x-a.x,b.y-a.y,a.w,a.h]},was=gap(d);for(const id of ids('body')){put(d,id);assert.deepEqual(gap(d),was,id)}
 d=one('body-pin');const pin=M.copy(named(d,'社外秘'));put(d,'body-side-head');assert.deepEqual(named(d,'社外秘'),pin);
 // 紙面に置いた指示は、指している文章と一緒に動く。
 d=one('body-group');const near=d=>{const n=slots(d).find(b=>b.note),t=named(d,'受付の手順');return [n.x-t.x,n.y-t.y]},first=near(d);put(d,'body-side-head');assert.deepEqual(near(d),first);assert.equal(named(d,'傾けた').angle,8);
});
test('中身の変えられないページは、理由を返す',()=>{
 why('body-none','body-top',/見出しになる文字がない/);why('body-odd','body-top',/見出しより上に、画像/);why('body-compare','body-aside',/脇に分けて置く文章がない/);why('body-own','body-aside',/脇の面の上で読みにくく/);why('body-full','body-two',/入りきらない/);
 for(const [data,pattern] of [[{columns:Array.from({length:10},(_,i)=>({label:'項目'+i})),rows:[Array(10).fill('長い言葉の入る欄')]},/表が、段の幅に入らない/]]){const d=one('body-table');partOf(d,'table').data=data;const before=M.copy(d);assert.match(put(d,'body-two').why,pattern);assert.deepEqual(d,before)}
 // 形の決まっている種類は、変えない。種類の名前は、slide-types.json の arranged だけで決まる。
 const fixed=T.defs.types.filter(t=>t.arranged).map(t=>t.id);assert.equal(fixed.length,8);for(const id of fixed){const d=one('body-text');d.pages[0].slideType=id;assert.match(put(d,'body-top').why,/形の決まっている種類/)}
});
test('中身の順番の記録は、保存しても残り、壊れた記録は外れる',()=>{
 const d=one('body-many');put(d,'body-two');const again=M.normalize(M.copy(d));assert.deepEqual(again.pages[0].blocks.map(b=>b.flow),slots(d).map(b=>b.flow));assert.equal(partOf(d,'cards').flow.at,'v0');
 for(const flow of ['v0',{at:'x1',w:1,h:1,of:1},{at:'v0',w:'a',h:1,of:1},{at:'v0/'.repeat(200),w:9,h:9,of:9}]){const c=M.copy(d);partOf(c,'cards').flow=flow;const n=M.normalize(c);assert.ok(!('flow' in partOf(n,'cards')));D.apply(n);assert.ok(!put(n,'body-top').why)}
 // 後から足した文章は、置いた場所の順に入る。
 slots(d).push({...M.copy(named(d,'・朝')),id:'new',text:'足した文章',slot:undefined,placed:undefined,flow:undefined,y:470,x:542,h:36});D.apply(d);assert.ok(put(d,'body-top').changed);assert.ok(named(d,'足した').slot==='flow');
});
test('中身でも、用紙を変えた後の当て直しと、AIが作り直した紙面の並べ直しができる',()=>{
 const d=one('body-many');put(d,'body-two');V.resize(d,794,1123);D.apply(d);assert.ok(!K.moved(d.pages[0]));const all=content(d.pages[0]);assert.ok(put(d,'body-two').changed);assert.deepEqual(content(d.pages[0]),all);assert.ok(partOf(d,'cards').x<partOf(d,'chart').x);
 const e=one('body-text'),p=e.pages[0];put(e,'body-two');const r=G.propose(answer(p,{text:'新しい見出し',level:'h1',y:59,source:p.blocks.findIndex(b=>b.slot==='title')+1},{text:'1つ目の文章です。',y:150},{text:'2つ目の文章です。',y:260}),e,0,'page',measure);
 assert.equal(r.candidate.layout,'body-two');const [t,a,b]=r.candidate.blocks;assert.equal(t.slot,'title');assert.ok(a.y===b.y&&a.x+a.w<b.x);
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
// ---- 飾りの図形を外して並べ直す ----
const shapes=p=>p.blocks.filter(b=>b.type==='shape'&&b.slot!=='panel').map(b=>b.id),rest=p=>content({blocks:p.blocks.filter(b=>b.type!=='shape')});
test('飾りの図形は、選んだときだけ、並べられないページからだけ外れる。中身と、残す図形は変わらない',()=>{
 const seen={};let dropped=0;
 for(const size of Object.keys(sample.sizes))for(const [name,want] of Object.entries(sample.shaped)){let any=false;for(const l of K.ofRole(name[0]==='c'?'cover':name[0]==='s'?'section':'body')){
  const tell=`${size} ${name} ${l.id}`,a=one(name,size),before=M.copy(a),plain=put(a,l.id),d=M.copy(before),r=put(d,l.id,{drop:true});
  // 選ばないときは、図形を1つも外さない。外さなくても並ぶページは、選んでも同じ結果になる。
  assert.deepEqual(shapes(a.pages[0]),shapes(before.pages[0]),tell);assert.ok(!plain.gone);
  if(!plain.why){assert.ok(!r.gone,tell);const same=x=>JSON.parse(JSON.stringify(x,(k,v)=>k==='id'?undefined:v));assert.deepEqual(same(d),same(a),tell);continue}
  if(r.why){assert.deepEqual(d,before,tell);continue}
  any=true;dropped++;assert.ok(r.gone.length,tell);const gone=r.gone.map(b=>b.id);assert.deepEqual(shapes(d.pages[0]),shapes(before.pages[0]).filter(id=>!gone.includes(id)),tell);assert.deepEqual(rest(d.pages[0]),rest(before.pages[0]),tell);
  assert.ok(r.gone.every(b=>b.type==='shape'&&b.fillTone&&!b.own&&!b.look&&!b.pin),tell);
  // 残った文字は、どれも読める。図形の上で白かった文字が、白い紙に残らない。
  const p=d.pages[0];for(const b of p.blocks)assert.ok(!D.hardToRead(d,p,p.blocks,b),`${tell} ${b.text}`);assert.deepEqual(r.colors.map(c=>c.to),r.colors.map(c=>p.blocks.find(b=>b.id===c.id).color));
  assert.deepEqual(M.normalize(M.copy(d)).pages[0].blocks.map(b=>b.type+b.x+b.color),p.blocks.map(b=>b.type+b.x+b.color));assert.deepEqual(K.put(d,p,l.id,{drop:true}),{changed:false},tell);
 }seen[name]=(seen[name]??false)||any;if(size==='wide'||want==='stay')assert.equal(any,want==='drop',`${size} ${name}`)}
 assert.ok(dropped>120,String(dropped));
});
const refuse=(name,id,pattern,change=()=>{})=>{const d=one(name);change(d.pages[0],d);const before=M.copy(d),r=put(d,id,{drop:true});assert.match(r.why??'変わった',pattern,`${name} ${id}`);assert.deepEqual(d,before);return r};
test('決められない図形、中身の図形、利用者の図形のあるページは、変えずに理由を返す',()=>{
 refuse('c-logo','cover-left',/決められない図形（画像の下/);refuse('c-chart','cover-center',/決められない図形（同じ幅か高さ/);refuse('c-label','cover-left',/外せない図形（文字の入った図形/);refuse('c-white','cover-left',/自分で選んだ文字.*読みにくく/);
 for(const name of ['c-own','c-loose','c-moved'])refuse(name,'cover-left',/動かせない図形と重なる/);
 const shape=p=>p.blocks.find(b=>b.type==='shape');
 for(const change of [b=>{b.pin=true},b=>{b.look={shadow:true}},b=>{b.angle=3},b=>{b.drew=false}])refuse('c-band','cover-left',/図形/,p=>change(shape(p)));
 // 線でつながった図形、写真の説明のための幕。
 refuse('c-band','cover-left',/外せない図形|重なる/,p=>p.blocks.push({...M.normalize({version:1,pages:[{blocks:[{type:'ink',form:'arrow',points:[[0,.5],[1,.5]],corners:[[0,.5],[1,.5]],x:500,y:365,w:80,h:20}]}]}).pages[0].blocks[0]}));
 // 図形のせいでないときは、もとの理由を返す。
 refuse('c-band','cover-photo',/写真がない/);refuse('c-band','cover-left',/入りきらない/,(p,d)=>{p.blocks.find(b=>b.level==='h1').text='長い題'.repeat(400)});refuse('c-band','cover-left',/固定したページ/,(p,d)=>D.lock(d,p));
 // 手で動かしたページは、「手で動かしたページも」を選ぶまで変えない。
 const d=one('c-band'),p=d.pages[0];put(d,'cover-left',{drop:true});p.blocks.find(b=>b.slot==='title').y+=40;assert.match(put(d,'cover-center',{drop:true}).why,/手で動かした/);
});
test('指示の描き込み、流れ図の箱と矢印、アプリの帯は、飾りとして外さない',()=>{
 const d=one('c-band'),p=d.pages[0];p.blocks.push({...M.copy(p.blocks[0]),id:'note',note:true,x:300,y:200,w:200,h:80});const note=M.copy(p.blocks.at(-1)),r=put(d,'cover-left',{drop:true});assert.equal(r.gone.length,1);assert.deepEqual(p.blocks.find(b=>b.id==='note'),note);
 for(const id of ids('body')){const f=one('b-flow'),n=shapes(f.pages[0]).length;put(f,id,{drop:true});assert.equal(shapes(f.pages[0]).length,n,id)}
 // 帯のレイアウトの後に別のレイアウトへ変えても、外した数には入らない。
 put(d,'cover-band',{drop:true});assert.ok(!put(d,'cover-left',{drop:true}).gone);
});
test('AIが置いた図形の場所を覚え、動かす、複製する、色を合わせると、利用者の図形になる',()=>{
 const O=require('../public/layout-drop.js'),d=one('cover'),p=d.pages[0],shape=(source=0)=>({type:'shape',shape:'rect',fill:'accent',x:0,y:160,w:1056,h:200,source}),make=()=>{p.candidate=G.propose(answer(p,shape(),{text:'新しい題',level:'h1',color:'onAccent',y:200}),d,0,'page',measure).candidate;G.adopt(p);D.apply(d);return p.blocks.find(b=>b.type==='shape')};
 let b=make();assert.deepEqual(b.drew,{x:b.x,y:b.y,w:b.w,h:b.h});assert.equal(O.owned(b),false);assert.deepEqual(M.normalize(M.copy(d)).pages[0].blocks.find(b=>b.type==='shape').drew,b.drew);
 const [c]=V.duplicate(p,[b]);assert.equal(O.owned(c),true);p.blocks=p.blocks.filter(x=>x!==c);
 V.resize(d,794,1123);assert.equal(O.owned(b),false);b.x+=20;assert.equal(O.owned(b),true);
 // 利用者が直した図形は、AIが返し直しても、利用者のもの。
 p.blocks=[b,...p.blocks.filter(x=>x!==b)];const n=G.request(d,0,'page').blocks.findIndex(x=>x.type==='shape')+1,again=G.propose(answer(p,shape(n),{text:'別の題',level:'h1',y:200}),d,0,'page',measure).candidate.blocks.find(x=>x.type==='shape');assert.equal(again.drew,false);
 const loose={type:'shape',fill:'#112233',shape:'rect'};D.followTheme(loose,[loose]);assert.equal(loose.drew,false);
 // 中身のレイアウトで一緒に動いた図形は、手で動かしたことにならない。
 const e=one('b-head'),s=e.pages[0].blocks[0];O.draw(s);put(e,'body-airy');put(e,'body-top');if(e.pages[0].layout)assert.equal(O.owned(s),false);
 assert.ok(!('drew' in M.normalize(sample(['c-band'])).pages[0].blocks[0]),'以前の資料には足さない');
});
test('レイアウトの計算に、外の文字や画像は入らない',()=>{
 const code=['layouts.js','layout-drop.js','layouts.json','layout-picker.js'].map(f=>fs.readFileSync(path.join(__dirname,'../public',f),'utf8')).join('\n');assert.doesNotMatch(code,/https?:|innerHTML|url\(/);
});
