const {test}=require('node:test');
const assert=require('node:assert/strict');
const L=require('../public/look.js'),A=require('../public/arrange.js'),D=require('../public/design.js'),M=require('../public/model.js'),G=require('../public/generation.js');
const published=require('./published-look.json'),{settings}=require('../public/block-settings.json');
const PNG='data:image/png;base64,iVBORw0KGgo=';
const box=(type,o={})=>({type,x:100,y:200,w:200,h:100,...({text:{text:'本文',font:20,color:'#1e2230',fill:'transparent',bold:false},shape:{shape:'rect',fill:'#dcecfb'},image:{src:PNG},ink:{points:[[0,0],[1,1]],color:'#ce2545',stroke:4,form:'rect'},part:{part:'table',data:{title:'',columns:[{label:'項目'},{label:'値'}],rows:[['甲','2']]}}})[type],...o});
const open=(...blocks)=>M.normalize({version:1,design:D.fresh(),pages:[{title:'一',background:'#ffffff',blocks}]});
const one=b=>open(b).pages[0].blocks[0],near=(a,b)=>a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<1e-6,`${a} / ${b}`));
// どの種類の項目にも使える値と、使えない値。
const good={choice:f=>Object.keys(f.options).at(-1),flag:()=>true,font:()=>'mincho',color:()=>'#123456',number:f=>f.max,angle:()=>-12.5};
const TYPES=['text','shape','image','ink','part'],put=(f,v)=>({...(f.at==='look'?{look:{[f.key]:v}}:{[f.key]:v}),...(f.key.startsWith('crop')?{fit:'cover'}:{})});

test('公開した項目と選択肢が残っている',()=>{
  for(const [key,options] of Object.entries(published)){const f=L.fields[key];assert.ok(f,key);for(const o of options)assert.ok(Object.hasOwn(f.options,o),key+'.'+o)}
  for(const f of settings){assert.ok(Object.hasOwn(published,f.key),f.key+' を published-look.json に足す');assert.deepEqual(Object.keys(f.options??{}).filter(o=>!published[f.key].includes(o)),[])}
});
test('どの項目も、使えるブロックだけで保存と読込を往復し、外すと元のデータに戻る',()=>{
  for(const f of settings)for(const type of TYPES){
    const v=good[f.kind](f),plain=one({...box(type),...(f.key.startsWith('crop')?{fit:'cover'}:{})}),b=one({...box(type),...put(f,v)});
    assert.equal(L.get(b,f.key),f.types.includes(type)?v:undefined,`${f.key}/${type}`); // 線の太さだけは、外すと既定の太さになる
    assert.deepEqual({...one(JSON.parse(JSON.stringify(b))),id:''},{...b,id:''});
    L.set(b,f.key,undefined,D.fonts);assert.deepEqual({...b,id:''},{...plain,id:''},`${f.key}/${type}`);
    L.set(b,f.key,v,D.fonts);assert.equal(L.get(b,f.key),f.types.includes(type)?v:undefined);
  }
});
test('壊れた値はその項目だけを外し、範囲外の数値は端に寄せる',()=>{
  for(const f of settings.filter(f=>f.key!=='stroke'))for(const bad of [null,{},[],'zz','<b>',NaN,Infinity,'5']){
    const b=one({...box(f.types[0]),...put(f,bad)});assert.equal(L.get(b,f.key),undefined,`${f.key} ${JSON.stringify(bad)}`);
    if(['number','angle'].includes(f.kind))continue;assert.equal(L.get(one({...box(f.types[0]),...put(f,7)}),f.key),undefined);
  }
  for(const f of settings.filter(f=>f.kind==='number')){const at=v=>L.get(one({...box(f.types[0]),...put(f,v)}),f.key);assert.equal(at(1e9),f.max);assert.equal(at(-1e9),f.min===0&&['border','clear'].includes(f.key)?undefined:f.min)}
  for(const look of [null,'x',[],7])assert.equal(one({...box('text'),look}).look,undefined);
  assert.deepEqual(one({...box('text'),look:{align:'center',corner:'大',unknown:1}}).look,{align:'center'});
  for(const [v,n] of [[0,undefined],[360,undefined],[190,-170],[-180,180],[540,180],[45.04,45]])assert.equal(one({...box('shape'),angle:v}).angle,n);
  assert.equal(one({...box('shape'),group:'a b'}).group,undefined);assert.equal(one({...box('shape'),group:'g-1'}).group,'g-1');
});
test('設定のない資料は、データも見た目も変わらず、指示には付かない',()=>{
  for(const type of TYPES){const b=one(box(type));for(const k of ['look','angle','flip','ratio','pin','group'])assert.ok(!(k in b));assert.deepEqual(L.css(b,D.colorsOf(D.fresh()),()=>''),{box:{},text:{},inner:{}})}
  const note=one({...box('text'),note:true,angle:30,pin:true,group:'g',look:{align:'center'}});for(const k of ['look','angle','pin','group'])assert.ok(!(k in note));
});
test('設定はテーマに重なり、外すとテーマに戻る',()=>{
  const d=open(box('shape',{fillTone:'surface'}));d.design.theme={corner:'round',shadow:true};const p=d.pages[0],b=p.blocks[0],theme=D.look(d,p,b).box;
  assert.ok(theme.borderRadius&&theme.boxShadow);
  L.set(b,'corner',0,D.fonts);L.set(b,'shadow',0,D.fonts);assert.deepEqual(D.look(d,p,b).box,{borderRadius:'0px',boxShadow:'none'});
  L.set(b,'corner',undefined,D.fonts);L.set(b,'shadow',undefined,D.fonts);assert.equal(b.look,undefined);assert.deepEqual(D.look(d,p,b).box,theme);
  // 枠線の色は配色の名前で持てるので、デザインを変えると付いてくる。
  L.set(b,'borderColor','accent',D.fonts);assert.equal(b.look.border,2);const before=D.look(d,p,b).box.border;d.design.template='natural';assert.notEqual(D.look(d,p,b).box.border,before);
  L.set(b,'border',undefined,D.fonts);assert.equal(b.look,undefined);
});
test('文章の影は、面があれば箱に、なければ文字に付ける',()=>{
  const css=o=>L.css(one({...box('text',o),look:{shadow:35}}),D.colorsOf(D.fresh()),()=>'');
  assert.ok(css({}).text.textShadow&&!css({}).box.boxShadow);assert.ok(css({fill:'#ffffff'}).box.boxShadow&&!css({fill:'#ffffff'}).text.textShadow);
});
test('箇条書きは元の文章を変えず、書いてある印を二重にしない',()=>{
  assert.deepEqual(L.lines('・一つ目\n\n二つ目','dot').map(l=>l.mark+l.text),['・一つ目','','・二つ目']);
  assert.deepEqual(L.lines('1. 甲\n\n乙\n3.5倍になる\n-5度','number').map(l=>l.mark+l.text),['1.甲','','2.乙','3.3.5倍になる','4.-5度']);
  assert.deepEqual(L.lines('-5度','dot'),[{mark:'・',text:'-5度'}]);
});

test('回転した四隅、外側の枠、左上を動かさない大きさの変更',()=>{
  const b={x:100,y:100,w:200,h:100,angle:90},r=A.bounds(b);near([r.x,r.y,r.w,r.h],[150,50,100,200]);
  for(const angle of [undefined,30,-75,180]){
    const a={...b,angle},c=A.resize(a,37,21);near(A.corners({...a,...c})[0],A.corners(a)[0]);
    // 回転した向きへ引いた分だけ大きくなる。
    const t=(angle??0)*Math.PI/180,d=A.resize(a,Math.cos(t)*50,Math.sin(t)*50);near([d.w,d.h],[250,100]);
    const k=A.resize(a,37,21,true);near([k.w/k.h],[2]);
  }
  assert.equal(A.rotate(b,[400,151]),90);assert.equal(A.rotate(b,[200,0]),0);assert.equal(A.rotate(b,[300,40],15),45);
  assert.ok(A.outside({x:0,y:0,w:400,h:100,angle:45},800,600));assert.ok(!A.outside({x:0,y:0,w:800,h:600},800,600));
});
test('そろえる、等間隔、拡大縮小。グループは1つとして動き、固定したものは動かない',()=>{
  const make=()=>[{id:'a',x:10,y:10,w:50,h:20},{id:'b',x:100,y:40,w:30,h:30,group:'g'},{id:'c',x:140,y:80,w:40,h:10,group:'g'},{id:'d',x:400,y:200,w:100,h:50}];
  let l=make();A.align(l,'left');assert.deepEqual(l.map(b=>b.x),[10,10,50,10]);
  l=make();A.align(l,'right',{x:0,y:0,w:794,h:1123});assert.deepEqual(l.map(b=>b.x),[744,714,754,694]);
  l=make();l[0].pin=true;A.align(l,'bottom');assert.deepEqual(l.map(b=>b.y),[10,200,240,200]);
  l=make();A.distribute(l,'x');assert.deepEqual(l.map(b=>b.x),[10,190,230,400]);
  const turned=[{id:'a',x:100,y:100,w:200,h:100,angle:90}];A.align(turned,'left',{x:0,y:0,w:794,h:1123});assert.ok(Math.abs(A.bounds(turned[0]).x)<1);
  l=make().slice(1,3);A.scale(l,2);assert.deepEqual(l.map(b=>[b.x,b.y,b.w,b.h]),[[60,15,60,60],[140,95,80,20]]);
});
test('重なり順。1つずつと端まで。指示は数えず、選んだものどうしの順は保つ',()=>{
  const [a,n,b,c]=['a','n','b','c'].map(id=>({id,...(id==='n'?{note:true}:{})})),go=(picked,to)=>A.order([a,n,b,c],picked,to).map(x=>x.id).join('');
  assert.deepEqual([go([a],'forward'),go([c],'backward'),go([a],'front'),go([c],'back'),go([a,b],'forward'),go([b,c],'forward')],['nbac','ancb','nbca','canb','ncab','anbc']);
});
test('目安線は、近いときだけ端と中央に吸い付く',()=>{
  const s=A.snap({x:103,y:50,w:50,h:20},[{x:100,y:300,w:80,h:20}],{x:[0,400],y:[0]},5);assert.deepEqual([s.dx,s.dy,s.guides],[-3,0,[{axis:'x',at:100}]]);
});

test('範囲指定、はみ出し、ロゴとの重なりは、回転した見た目で判定する',()=>{
  const ring=(x,y,w,h)=>({type:'shape',note:true,shape:'rect',fill:'#dcecfb',x,y,w,h}),d=open(box('text',{x:300,y:500,w:300,h:40,angle:90}),box('text',{x:60,y:900,w:100,h:40}),ring(430,390,40,30));
  const r=G.range(d,d.pages[0]);assert.deepEqual(r.targets.map(b=>b.angle),[90]);assert.ok(r.area.y<=390&&r.area.y+r.area.h>=670&&r.area.x<=430);
  // 元の枠の左端は、回転した後には何もない。
  Object.assign(d.pages[0].blocks[2],{x:305,y:505,w:40,h:30});assert.equal(G.range(d,d.pages[0]).targets.length,0);
  const t=open(box('text',{x:197,y:60,w:400,h:40,angle:90}));t.design.theme={company:'headerCenter',companyText:'架空の会社',frameOnCover:true};const items=D.frame(t,t.pages[0])?.items;assert.ok(items?.length);assert.equal(D.frameHits(t,t.pages[0]).length,1);delete t.pages[0].blocks[0].angle;assert.equal(D.frameHits(t,t.pages[0]).length,0);
});
test('AIの結果を整えるとき、傾けたものと固定したものの位置を変えない',()=>{
  const blocks=[box('text',{id:'a',x:30,y:100,w:700}),box('text',{id:'b',x:40,y:150,angle:10}),box('shape',{id:'c',x:50,y:400,pin:true})],d=D.fresh(),out=G.align(blocks,794,d);
  assert.deepEqual(out.slice(1),blocks.slice(1));assert.notDeepEqual(out[0],blocks[0]);
  const flow=G.reflow(blocks,new Map([['a',200],['b',130]]),1123);assert.equal(flow[0].h,200);assert.equal(flow[1].h,130);assert.deepEqual(flow[2],blocks[2]);
});
test('設定は、ページの複製、固定、採用、生成前に戻すで残る',()=>{
  const d=open(box('text',{look:{align:'center',shadow:20},angle:5,group:'g'})),p=d.pages[0],keep=b=>[b.look,b.angle,b.group],was=keep(p.blocks[0]);
  p.candidate={title:'一',background:'#ffffff',mode:'page',blocks:M.copy(p.blocks)};const again=M.normalize(JSON.parse(JSON.stringify(d))).pages[0];assert.deepEqual(keep(again.candidate.blocks[0]),was);
  G.adopt(again);assert.deepEqual(keep(again.blocks[0]),was);assert.deepEqual(keep(again.before.blocks[0]),was);G.revert(again);assert.deepEqual(keep(again.blocks[0]),was);
});

// ---- AIとの関係 ----
const flat=blocks=>new Map(blocks.map(b=>[b.id,0])),reply=(o={})=>({type:'text',x:100,y:200,w:200,h:100,text:'本文',level:'h3',bold:false,color:'text',fill:'none',shape:'rect',asset:0,replaces:0,...o});
const LOOK={look:{align:'center',shadow:20},angle:5};
test('今の設定は、ツールと範囲指定の依頼だけに入り、設定がなければ依頼は変わらない',()=>{
  const d=open(box('text',{...LOOK,pin:true}),box('shape')),p=d.pages[0],ring={type:'shape',note:true,shape:'rect',x:90,y:190,w:300,h:200,id:'n'};
  const old=G.request(d,0,'page');assert.ok(old.blocks.every(b=>!('style' in b)));p.blocks.push(ring);
  p.method='tools';for(const mode of ['page','range']){const r=G.request(d,0,mode);assert.deepEqual(r.blocks[0].style,{align:'center',shadow:20,angle:5,pin:true},mode);assert.ok(!('style' in r.blocks[1]))}
});
test('範囲指定。置き換えた要素は設定を引き継ぎ、指示された項目だけが変わる',()=>{
  const d=open(box('text',{...LOOK,group:'g'}),box('image',{x:100,y:320,look:{corner:8},fit:'cover',cropX:20}),box('text',{x:60,y:900}));d.pages[0].blocks.push({type:'shape',note:true,shape:'rect',x:80,y:180,w:300,h:300,id:'n'});
  const {candidate}=G.propose({blocks:[reply({text:'直した',replaces:1,style:{align:'right',italic:true}}),reply({type:'asset',asset:1,y:320,replaces:2,style:{corner:30,shadow:35}}),reply({y:430,h:40,text:'新しい',style:{list:'dot',corner:-5}})]},d,0,'range',flat),[a,b,c]=candidate.blocks;
  assert.deepEqual([a.text,a.look,a.angle,a.group],['直した',{align:'right',shadow:20,italic:true},5,'g']);
  const image=candidate.blocks.find(b=>b.type==='image');assert.deepEqual([image.look,image.fit,image.cropX],[{corner:30,shadow:35},'cover',20]);
  assert.deepEqual(candidate.blocks.find(b=>b.text==='新しい').look,{list:'dot',corner:0});assert.equal(candidate.restyled,undefined);
  assert.deepEqual(candidate.blocks.at(-1),d.pages[0].blocks[2]);
  const off=G.propose({blocks:[reply({replaces:1,style:{align:'left',shadow:0,angle:0}})]},d,0,'range',flat).candidate.blocks[0];assert.deepEqual([off.look,off.angle],[{align:'left',shadow:0},undefined]);
});
test('傾けたブロックの枠を、範囲に合わせてつぶさない。位置を固定したものは動かさない',()=>{
  const ring={type:'shape',note:true,shape:'rect',x:440,y:390,w:20,h:20,id:'n'},d=open(box('text',{x:300,y:500,w:300,h:40,angle:90}));d.pages[0].blocks.push(ring);
  const at=(o,doc=d)=>{const b=G.propose({blocks:[reply({replaces:1,...o})]},doc,0,'range',flat).candidate.blocks[0];return [b.x,b.y,b.w,b.h]};
  assert.deepEqual(at({x:300,y:500,w:300,h:40}),[300,500,300,40]);assert.deepEqual(at({x:0,y:0,w:700,h:40}),[300,500,300,40]);
  const held=open(box('text',{pin:true}));held.pages[0].blocks.push({...ring,x:110,y:210});assert.deepEqual(at({x:120,y:230,w:100,h:50},held),[100,200,200,100]);
  // 新しく傾けて紙面から出るものは、内側へ寄せる。
  const wide=open(box('text',{x:0,y:0,w:600,h:40}));wide.pages[0].blocks.push({...ring,x:10,y:5});const b=G.propose({blocks:[reply({x:0,y:0,w:600,h:40,replaces:1,style:{angle:-10}})]},wide,0,'range',flat).candidate.blocks[0];assert.ok(!A.outside(b,794,1123));
});
test('作り直し。元を示したものと、中身が同じものは設定を保ち、行き先のない設定は名前を知らせる',()=>{
  const make=()=>{const d=open(box('text',{text:'残す',...LOOK}),box('text',{text:'言い換える',y:400,look:{align:'right'}}),box('text',{text:'消える',y:600,look:{italic:true}}),box('shape',{y:700}));d.pages[0].method='tools';return d},tool=blocks=>({blocks,missing:[],conflicts:[],unverified:[],unused:[]});
  const d=make(),{candidate}=G.propose(tool([reply({text:'残す'}),reply({y:400,text:'別の言葉',source:2}),reply({y:800,text:'新しい'})]),d,0,'page',flat);
  assert.deepEqual(candidate.blocks.map(b=>[b.look,b.angle]),[[LOOK.look,5],[{align:'right'},undefined],[undefined,undefined]]);
  assert.deepEqual(candidate.restyled,['文字「消える」の斜体']);
  assert.deepEqual(M.normalize(JSON.parse(JSON.stringify({...d,pages:[{...d.pages[0],candidate}]}))).pages[0].candidate.restyled,candidate.restyled);
  // 以前の作り方では、中身が同じものだけに残す。
  const old=make();delete old.pages[0].method;const r=G.propose({blocks:[reply({text:'残す',source:3}),reply({y:400,text:'別の言葉',replaces:2})]},old,0,'page',flat).candidate;
  assert.deepEqual(r.blocks.map(b=>b.look),[LOOK.look,undefined]);assert.equal(r.restyled.length,2);
  // 設定のない資料では、何も知らせず、何も足さない。
  const plain=open(box('text'));assert.deepEqual(Object.keys(G.propose({blocks:[reply()]},plain,0,'page',flat).candidate.blocks[0]).sort(),['color','colorTone','fill','font','h','id','level','text','type','w','x','y','bold'].sort());
});
test('AIが返した壊れた設定は使わない',()=>{
  const d=open(box('text'));d.pages[0].method='tools';
  for(const style of ['x',[],null,{align:'斜め',corner:'大',angle:null,color:'#ff0000',font:'mincho',pin:true}]){const b=G.propose({blocks:[reply({style})],missing:[]},d,0,'page',flat).candidate.blocks[0];assert.ok(!b.look&&!b.angle&&!b.pin)}
});
