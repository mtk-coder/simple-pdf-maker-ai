// 「PPTXで保存」を実際の画面で確かめる。書き出したファイルを読み直し、構造、文字、数値、付属情報を、紙面のデータと比べる。Codexだけを模擬する。
// 115種類すべての書き出しは、all-types-browser.cjs で確かめる。環境変数 SHOTS にフォルダーを指定すると、書き出したPPTXを残す。
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const run=require('./browser-helper.cjs');
const {check,printed,sameText,plain}=require('./pptx-check.cjs');
const {deck:lookDeck,PHOTO}=require('./look-sample.cjs');
const defs=require('../public/document-settings.json').document;
process.env.FAKE_PLANNER='1';

const sizes={h1:28,h2:24,h3:20,h4:16,h5:13};
const deck=(pages,more={})=>({version:1,title:'架空の資料',width:1056,height:594,design:{template:'business',font:'gothic',line:'normal',sizes},...more,pages:pages.map((blocks,i)=>Array.isArray(blocks)?{title:`ページ${i+1}`,background:'#ffffff',tone:'bg',blocks}:{background:'#ffffff',tone:'bg',...blocks})});
const text=(x,y,w,h,t,more={})=>({type:'text',x,y,w,h,text:t,font:16,level:'h4',color:'#1b2634',colorTone:'text',fill:'transparent',...more});
const part=(name,x,y,w,h,data,more={})=>({type:'part',part:name,x,y,w,h,data,...more});
const chart=(data,more={})=>part('chart',60,90,900,420,{title:'',unit:'人',source:'架空の店の記録',categories:['1月','2月','3月'],...data},more);
const heading=t=>text(60,30,900,44,t,{level:'h2',font:24,bold:true});
// 保存ボタンを押し、できたファイルを返す。Chromiumは、1秒未満の間隔で保存が11回続くと、その回を捨てる。続けて保存する場面では、8回ごとに間を空ける。
let saves=0;
async function save({tab},name='deck'){
 if(++saves%8===0)await new Promise(ok=>setTimeout(ok,1200));
 const wait=tab.waitForEvent('download');wait.catch(()=>{});await tab.evaluate(()=>{document.querySelector('#notice').textContent='';document.querySelector('#savePptx').click()});
 await tab.waitForFunction(()=>/PPTXを保存/.test(document.querySelector('#notice').textContent));const told=await tab.textContent('#notice');assert.match(told,/PPTXを保存しました/,name);const file=await wait,data=await fs.readFile(await file.path());
 if(process.env.SHOTS)await fs.writeFile(path.join(process.env.SHOTS,name+'.pptx'),data);return {data,name:file.suggestedFilename()};
}
async function exported(t,doc,name){await t.load(doc);if(process.env.SHOTS)await fs.writeFile(path.join(process.env.SHOTS,name+'.json'),JSON.stringify(doc));const file=await save(t,name),r=await check(t.tab,file.data,doc.pages.length),papers=await printed(t.tab);r.slides.forEach((s,i)=>sameText(s,papers[i],`${name} ${i+1}ページ`));return {...r,...file,papers}}
const numbers=a=>a.map(v=>v===null?null:Number(v));

module.exports={save,check,printed,sameText};
// 共通デザインの設定を1つずつ変えて書き出す。時間がかかるので、デザインの土台（based）を別の場面に分ける。
async function designs(t,onlyBased){
  const pages=[[heading('来客が増えました'),text(60,90,420,60,'2027年4月の売上は1,250万円でした。'),{type:'shape',shape:'rect',x:60,y:170,w:200,h:80,fill:'#eaf1f8',fillTone:'surface'},
    part('cards',500,90,480,200,{title:'まとめ',cards:[{head:'来客数',body:'1日に1350人'},{head:'客単価',body:'1,260円'}]}),
    part('table',60,290,420,200,{title:'売上の表',columns:[{label:'月'},{label:'売上',align:'right',unit:'円'}],rows:[['2027年4月','12500'],['2027年5月','13500']]}),
    part('chart',500,300,480,220,{title:'月ごとの来客',unit:'人',kind:'bar',categories:['4月','5月'],series:[{name:'昼',values:[1100,1250]},{name:'夜',values:[900,1000]}]})],
   {title:'流れ',blocks:[heading('申し込みの手順'),text(60,420,300,30,'はみ出す見出し',{level:'h2',font:24}),text(60,320,300,60,'飾りの付く見出し',{level:'h1',font:28,bold:true,look:{align:'center'}}),part('flow',60,90,900,200,{title:'申し込みの流れ',shape:'arrow',steps:[{head:'申し込む',body:'画面から'},{head:'確かめる'},{head:'届ける',body:'毎日'}]})]}];
  const values={text:f=>f.key==='title'?null:'架空の言葉',words:()=>'言葉',date:()=>'2027-04-01',color:()=>'#aa3366',flag:()=>true,number:f=>sizes[f.key]+3,logo:()=>({id:'logo-1',ratio:2})};let n=0;
  // デザインの土台の飾り。1つの見出しに付く図形の数は、飾りによって違う。帯の上の見出しと、箱からはみ出す下線には付かない。
  const based={'set-muji':3,'set-split':2,'set-vstripe':4,'set-dstripe':3,'set-grid':6,'set-geo':6,'set-board':4,'set-sticky':3,'set-biz':3,'set-mini':2,'set-pop':3,'set-frame':2,'set-hstripe':2,'set-dots':3,'set-check':2,'set-seigaiha':6,'set-asanoha':11,'set-confetti':3,'set-white':4,'set-note':3,'set-kraft':3,'set-aqua':3,'set-hand':2,'set-retro':9,'set-lux':4,'set-cyber':3,'set-mag':2,'set-sakura':3,'set-beach':6,'set-momiji':5,'set-snow':3,'set-xmas':6,'set-newyear':7,'set-medical':3,'set-blueprint':10,'set-school':10,'set-menu':6,'set-estate':6,'set-it':9};
  for(const size of [[1056,594],[794,1123],[1123,794]])for(const f of defs){
   for(const value of f.kind==='choice'||f.kind==='font'?Object.keys(f.options??{}):[values[f.kind](f)]){
    if(onlyBased!==String(value).startsWith('set-')||value===null||f.key==='paper'||(size[0]!==1056&&!['template','pageNumber','headingStyle'].includes(f.key)))continue;
    const design={template:'business',font:'gothic',line:'normal',sizes:{...sizes},theme:{companyText:'架空商店',dateText:'2027-04-01',labelText:'社外秘',pageNumber:'footerRight',docTitle:'footerCenter'}};if(f.at==='sizes')design.sizes[f.key]=value;else if(f.at==='theme')design.theme[f.key]=value;else design[f.key]=value;
    if(f.key.startsWith('logo'))design.theme.logo={id:'logo-1',ratio:2};
    const r=await exported(t,deck(pages,{design,width:size[0],height:size[1],...(design.theme.logo?{assets:{'logo-1':PHOTO}}:{})}),`design-${f.key}-${value}`.replace(/[^\w-]/g,''));n++;
    assert.deepEqual(r.slides.map(s=>s.fields),[design.theme.frameOnCover?['1']:[],['2']],f.key);assert.deepEqual(r.slides.map(s=>s.title),['来客が増えました','飾りの付く見出し']);
    // 見出しの飾りは、表紙のほかの h1 と h2 に付く。箱からはみ出した下線は、画面と同じように出さない。
    const deco=r.raw.filter(([x])=>/slides\/slide\d\.xml$/.test(x)).map(([,x])=>x.split('見出しの飾り').length-1),style=design.theme.headingStyle;assert.deepEqual(deco,[0,{band:3,left:3,underline:2}[style]??based[design.template]??0],`${f.key} ${value}`);assert.deepEqual(r.slides[0].charts[0].series.map(s=>numbers(s.values)),[[1100,1250],[900,1000]]);
    if(design.theme.logo)assert.deepEqual(r.slides.map(s=>s.pics.length),[1,design.theme.logoPages==='cover'?0:1],`${f.key} ${value}`);
   }
  }
  assert.ok(n>(onlyBased?80:50),String(n));
 }
if(require.main===module)run.scenes('pptx',{
 // ブロックごとの設定をすべて使った見本。
 look:async t=>{
  const d=lookDeck(),{slides:[s],raw}=await exported(t,d,'look'),xml=raw.find(([n])=>n==='ppt/slides/slide1.xml')[1],has=(...list)=>{for(const x of list)assert.ok(xml.includes(x),x)};
  assert.equal(s.title,'ブロックごとの設定の見本');
  has('algn="ctr"','algn="r"','algn="just"','anchor="b"','anchor="ctr"','i="1"','u="sng"','strike="sngStrike"','<a:buChar char="・"/>','<a:buAutoNum type="arabicPeriod"/>','spc="','prst="roundRect"','prst="ellipse"','<a:outerShdw','<a:alpha val="40000"/>','rot="1200000"','rot="20880000"','<a:custDash>','<a:prstDash val="sysDot"/>','<a:srcRect ','flipH="1"');
  assert.equal(s.kinds.pic,4);assert.equal(s.kinds.table,1);assert.deepEqual(s.tables[0],{cols:2,rows:[['品目','数'],['鉛筆','12'],['消しゴム','8']]});
  assert.equal(s.kinds.chart,0,'傾けたグラフは、図形で書き出す');assert.ok(s.kinds.group>=1);
 },
 // すべてのテーマ設定を、選べる値ごとに試す。
 designs:t=>designs(t,false),'design-bases':t=>designs(t,true),
 // 本物のグラフ。画面の数値、並び、合計が、グラフの表と同じ。
 charts:async t=>{
  const two=[{name:'昼',values:[1200,1450.5,null]},{name:'夜',values:[800,820,790]}],full=[{name:'昼',values:[1200,1450,1600]},{name:'夜',values:[800,820,790]}],one=[{name:'来客',values:[1100,1250,1350]}];
  const cases=[
   ['barChart',{kind:'bar',series:one,emphasis:[1]}],['barChart',{kind:'bar',series:two}],['barChart',{kind:'bar',series:two,direction:'horizontal'}],['barChart',{kind:'bar',series:[{name:'増減',values:[120,-80,45]}]}],['barChart',{kind:'bar',series:[{name:'増減',values:[120,-80,45]}],direction:'horizontal'}],
   ['barChart',{kind:'bar',series:one,showValues:false}],['barChart',{kind:'bar',series:full,stack:'value'}],['barChart',{kind:'bar',series:full,stack:'value',direction:'horizontal'}],['barChart',{kind:'bar',series:full,stack:'share'}],['barChart',{kind:'bar',series:two,stack:'value'}],
   ['lineChart',{kind:'line',series:two}],['lineChart',{kind:'line',series:one,emphasis:[2]}],['areaChart',{kind:'area',series:one}],['areaChart',{kind:'area',series:full,stack:'value'}],
   ['barChart',{kind:'combo',series:[...full,{name:'客単価',values:[1180,1210.5,1260]}],lineSeries:[2],lineUnit:'円'}],
   ['pieChart',{kind:'pie',series:one,emphasis:[2]}],['doughnutChart',{kind:'donut',series:one,center:'total'}],['radarChart',{kind:'radar',series:full,maxValue:2000}],['radarChart',{kind:'radar',series:one}],
   ['scatterChart',{kind:'scatter',unit:'',series:[{name:'距離',values:[2,4.5,9]},{name:'来店',values:[48,41,20]}]}],['bubbleChart',{kind:'bubble',unit:'',series:[{name:'利益',values:[32,41,18]},{name:'数',values:[460,300,240]},{name:'売上',values:[620,380,410]}]}],
   ['barChart',{kind:'pareto',series:[{name:'件数',values:[12,84,31]}],threshold:80}],['barChart',{kind:'histogram',categories:['1','2','3','4','5','6'],series:[{name:'分',values:[3,5,6,7,12,18]}]}],
   [null,{kind:'area',series:two}],[null,{kind:'bar',series:one},{angle:10}],
  ];
  const d=deck(cases.map(([,data,more])=>[heading('来客の記録'),chart(data,more)])),r=await exported(t,d,'charts');
  cases.forEach(([kind,data],i)=>{
   const s=r.slides[i],where=`${i+1} ${data.kind}`;if(!kind){assert.equal(s.charts.length,0,where);assert.ok(s.kinds.shape>3,where);return}
   assert.equal(s.charts.length,1,where);const c=s.charts[0];assert.ok(c.kinds.includes(kind),`${where} ${c.kinds}`);assert.equal(s.pics.length,0);
   const got=c.series.map(x=>numbers(x.values)),own=data.series.map(x=>x.values);
   if(data.kind==='scatter'||data.kind==='bubble'){assert.deepEqual([numbers(c.series[0].x),got[0],...(c.series[0].size?[numbers(c.series[0].size)]:[])],own,where);return}
   if(data.kind==='pareto'){assert.deepEqual(got[0],[84,31,12]);assert.ok(Math.abs(got[1][0]-84/127)<1e-9&&got[1][2]===1,where);assert.deepEqual(c.series[0].cats,['2月','3月','1月']);return}
   if(data.kind==='histogram'){assert.equal(got[0].reduce((a,b)=>a+b),6);return}
   assert.deepEqual(got.slice(0,own.length),own,where);assert.deepEqual(c.series[0].cats.map(x=>x.replace(' *','')),data.categories??['1月','2月','3月'],where);
   if(data.kind!=='pie'&&data.kind!=='donut')c.series.slice(0,own.length).forEach((x,k)=>assert.ok(x.name.startsWith(data.series[k].name),where));
  });
 },
 // LibreOfficeで描いて見つけた崩れが、戻らないこと（docs/11-pptx.md の7）。
 rendered:async t=>{
  const two=[{name:'昼',values:[1200,1450,1600]},{name:'夜',values:[800,820,790]}],flow=(y,more)=>part('flow',60,y,600,100,{title:'',shape:'chevron',steps:[{head:'計画'},{head:'開店'}]},more);
  const kinds=[{kind:'line',series:two},{kind:'radar',series:two},{kind:'combo',series:two,lineSeries:[1],lineUnit:'円'},{kind:'bar',series:two,stack:'share'},{kind:'area',series:two,stack:'value'}];
  const d=deck([...kinds.map(k=>[heading('来客の記録'),chart(k)]),[heading('番号とペン'),part('cards',60,90,600,120,{title:'',numbered:true,cards:[{head:'品名',body:'押す'},{head:'数',body:'増やす'}]}),
    {type:'ink',x:60,y:260,w:200,h:60,points:[[0,0],[1,1]],color:'#17456e',stroke:4,look:{borderStyle:'dashed'}},flow(340,{look:{clear:40}}),{type:'shape',shape:'rect',x:60,y:460,w:600,h:100,fill:'#aa3366'},flow(460,{look:{clear:40}})]]);
  const {slides,raw}=await exported(t,d,'rendered');
  // 凡例は、グラフの外に出ず、すべての系列の名前が入る幅を持つ。線の見本は、四角の見本より長い。
  raw.filter(([n])=>/charts\/chart\d+\.xml$/.test(n)).forEach(([n,x])=>{const l=/<c:legend>.*?<\/c:legend>/s.exec(x)[0],at=k=>Number(new RegExp(`<c:${k} val="([^"]+)"`).exec(l)[1]),line=/<c:(line|radar)Chart>/.test(x);assert.ok(at('x')>=0&&at('y')>=0,`${n} ${l}`);assert.ok(at('w')*900>=2*((line?60:34)+13)-1,`${n} ${at('w')}`)});
  assert.ok(slides.slice(0,5).every(s=>s.charts.length===1));
  const xml=raw.find(([n])=>n==='ppt/slides/slide6.xml')[1],shapes=xml.split('<p:sp>'),of=word=>shapes.filter(x=>x.includes(`<a:t>${word}</a:t>`));
  // 番号は、丸の中央に置く。行間の余りを、上か下に寄せるアプリがある。
  for(const word of ['1','2']){const [x]=of(word);assert.ok(x.includes('prst="roundRect"')&&x.includes('anchor="ctr"'),x);assert.ok(Number(/<a:spcPts val="(\d+)"/.exec(x)[1])<=Number(/ sz="(\d+)"/.exec(x)[1])*1.4+1,x)}
  // 端の丸い破線。画面の 12px の線と 10px の間は、丸みを含めて 16px と 6px。
  assert.ok(xml.includes('<a:ds d="400000" sp="150000"/>'),/<a:ds [^>]*>/.exec(xml)?.[0]);
  // 半透明の図の文字は、紙の上では画面と同じ色になる。下に別のブロックがあるときは、透けたままにする。
  const ink=of('計画').map(x=>/<a:rPr.*?<a:solidFill>(.*?)<\/a:solidFill>/.exec(x)[1]);assert.deepEqual(ink,['<a:srgbClr val="FFFFFF"/>','<a:srgbClr val="FFFFFF"><a:alpha val="60000"/></a:srgbClr>']);
 },
 // 英語の資料と、長い言葉、記号、絵文字、XMLで特別な文字。
 english:async t=>{
  const design={template:'simple',font:'gothic',line:'normal',sizes,theme:{language:'en',dateText:'2027-04-01',pageNumber:'footerRight',companyText:'Example & Sons <Ltd>'}};
  const d=deck([[heading('Sales & "profit" rose <10%> in April'),text(60,90,430,160,'We served 1,350 guests.\n\n\'Quoted\' ]]> 😀 𠮷野 e\u0301\tTab'),chart({kind:'pareto',unit:'cases',source:'Fictional shop',categories:['Booking & changes','Opening hours','<Other>'],series:[{name:'Cases',values:[84,52,14]}]}),],
   {title:'Steps',blocks:[part('timeline',60,90,900,360,{form:'bars',title:'Schedule',unit:'month',items:[{head:'Plan',date:'2027-04',end:'2027-05'},{head:'Build',date:'2027-05',end:'2027-07'}]})]}],{title:'Shop: "2027" / A&B',design});
  const r=await exported(t,d,'english');assert.equal(r.name,'Shop_ _2027_ _ A&B.pptx');assert.equal(r.slides[0].title,'Sales & "profit" rose <10%> in April');assert.ok(r.slides[0].texts.some(x=>x.text.includes("'Quoted' ]]> 😀 𠮷野")));
  assert.ok(r.files.get('docProps/core.xml').toString().includes('<dc:title>Shop: &quot;2027&quot; / A&amp;B</dc:title>'));
 },
 // 画像。切り抜き、向き、形式、付属情報。
 images:async t=>{
  const made=await t.tab.evaluate(async()=>{
   const c=document.createElement('canvas');c.width=1600;c.height=1000;const g=c.getContext('2d');for(let i=0;i<400;i++){g.fillStyle=`hsl(${i*7} 60% 55%)`;g.fillRect(i%20*80,Math.floor(i/20)*50,80,50)}
   return {jpeg:c.toDataURL('image/jpeg',.9),webp:c.toDataURL('image/webp',.9)}});
  // 撮影場所のある写真に見せかけた付属情報を入れる。向きの指定（6）は、正しく回すかを見る。
  const jpeg=Buffer.from(made.jpeg.split(',')[1],'base64'),segment=(kind,body)=>Buffer.concat([Buffer.from([0xff,kind,body.length+2>>8,body.length+2&255]),body]),exif=turn=>segment(0xe1,Buffer.concat([Buffer.from('Exif\0\0MM\0*\0\0\0\b','latin1'),Buffer.from([0,1,1,0x12,0,3,0,0,0,1,0,turn,0,0,0,0,0,0]),Buffer.from('SecretPlace 35.68N')])),
   photo=(...extra)=>'data:image/jpeg;base64,'+Buffer.concat([jpeg.subarray(0,2),...extra,jpeg.subarray(2)]).toString('base64'),png=Buffer.from(PHOTO.split(',')[1],'base64'),note=Buffer.from('tEXtAuthor\0SecretName'),size=Buffer.alloc(4);size.writeUInt32BE(note.length-4);const tail=Buffer.alloc(4);tail.writeUInt32BE(require('../public/pptx.js').crc(note));
  const withText='data:image/png;base64,'+Buffer.concat([png.subarray(0,33),size,note,tail,png.subarray(33)]).toString('base64'),gif='data:image/gif;base64,R0lGODlhAQABAIAAAP8AAP///yH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==';
  const pic=(src,x,y,w,h,more={})=>({type:'image',src,x,y,w,h,...more}),plainOne=photo(exif(1),segment(0xfe,Buffer.from('SecretComment'))),turned=photo(exif(6));
  const many=Array.from({length:12},(_,i)=>[heading(`写真 ${i+1}`),...Array.from({length:6},(_,k)=>pic(k%2?made.webp:plainOne,60+k%3*310,90+Math.floor(k/3)*230,290,210,{fit:k%3?'cover':'contain'}))]);
  const r=await exported(t,deck([[heading('画像'),pic(plainOne,60,90,300,100,{fit:'cover',cropX:0,cropY:100}),pic(withText,400,90,200,200,{fit:'contain'}),pic(made.webp,640,90,200,150,{flip:'x',angle:15}),pic(gif,60,320,80,80),pic(turned,400,320,100,160)],...many]),'images');
  const files=[...r.files].filter(([n])=>n.startsWith('ppt/media/'));assert.equal(files.length,5,'同じ画像は1つだけ入れる');
  for(const [n,b] of files){assert.ok(!/Secret/.test(b.toString('latin1')),n);assert.ok(n.endsWith('.png')?b[0]===0x89:n.endsWith('.jpeg')&&b[0]===0xff,n)}
  // 向きの指定がある写真は、回した後の絵になる。
  const shape=await t.tab.evaluate(async list=>Promise.all(list.map(async([n,b64])=>{const i=new Image();i.src=`data:image/${n.split('.').pop()};base64,`+b64;await i.decode();return [i.naturalWidth,i.naturalHeight]})),files.map(([n,b])=>[n,b.toString('base64')]));assert.ok(shape.some(([w,h])=>w===1000&&h===1600),JSON.stringify(shape));
  const xml=r.raw.find(([n])=>n==='ppt/slides/slide1.xml')[1];assert.ok(/<a:srcRect t="46667"\/>/.test(xml),xml.match(/<a:srcRect[^>]*>/g)?.join());assert.ok(/rot="900000" flipH="1"/.test(xml));
 },
 // 図形ペン。四角や丸は編集できる図形、線は線、そのほかは自由な形になる。
 ink:async t=>{
  const form=(f,i,more={})=>{const box={rect:[[0,0],[1,0],[1,1],[0,1]],round:[[0,0],[1,0],[1,1],[0,1]],ellipse:[[0,0],[1,0],[1,1],[0,1]],diamond:[[.5,0],[1,.5],[.5,1],[0,.5]],line:[[0,0],[1,1]],arrow:[[0,0],[1,1]],triangle:[[.5,0],[1,1],[0,1]]}[f];return {type:'ink',x:60+i%5*190,y:90+Math.floor(i/5)*150,w:150,h:100,points:box,form:f,color:'#ce2545',stroke:4,...more}};
  const forms=['rect','round','ellipse','diamond','line','arrow','triangle'],d=deck([[heading('図形ペン'),...forms.map((f,i)=>form(f,i)),form('arrow',7,{flip:'x'}),form('line',8,{flip:'y',angle:20}),{type:'ink',x:620,y:390,w:200,h:90,points:[[0,.5],[.2,.1],[.5,.9],[.8,.2],[1,.6]],color:'#17456e',stroke:3},
    {type:'ink',hand:true,x:60,y:420,w:240,h:90,points:[[0,.5],[.1,.2],[.2,.6],[.3,.9],[.45,.1],[.6,.2],[.6,.8],[.8,.5],[1,.5]],starts:[5],color:'#1b2634',stroke:3},{type:'ink',hand:true,x:340,y:420,w:200,h:90,points:[[0,.5],[.2,.1],[.45,0],[.7,.2],[.85,.6],[1,1]],color:'#1b2634',stroke:6,look:{borderStyle:'dashed',clear:40},angle:15,flip:'x'}]]);
  const {slides:[s],raw}=await exported(t,d,'ink'),xml=raw.find(([n])=>n==='ppt/slides/slide1.xml')[1];assert.equal(s.kinds.pic,0);
  for(const p of ['rect','roundRect','ellipse','diamond','line'])assert.ok(xml.includes(`prst="${p}"`),p);assert.ok(xml.includes('<a:custGeom>'));assert.ok(s.kinds.line>=2);
  // 手描きペンの線は、なめらかな曲線のまま、線だけの自由な形になる。
  const hand=xml.split('<p:sp>').filter(x=>x.includes('name="手描きの線'));assert.equal(hand.length,2);for(const x of hand)assert.ok(x.includes('<a:cubicBezTo>')&&x.includes('fill="none"')&&x.includes('cap="rnd"'),x.slice(0,3000));assert.ok(hand[1].includes('flipH="1"')&&hand[1].includes('rot="900000"'));
 },
 // 書き出さないもの（AIへの指示、採用していない案）と、空のページ、グループ、題名のないページ。
 notes:async t=>{
  const d=deck([[heading('売上の報告'),text(60,90,300,40,'まとめの言葉'),text(60,300,300,40,'AIへの秘密の指示',{note:true}),{type:'ink',x:500,y:300,w:200,h:90,points:[[0,0],[1,1]],color:'#ff0000',stroke:4,note:true}],{title:'空のページ',blocks:[]},
   {title:'題名のないページ',blocks:[{type:'shape',shape:'rect',x:60,y:90,w:200,h:80,fill:'#eaf1f8',group:'g1'},{type:'shape',shape:'ellipse',x:80,y:190,w:200,h:80,fill:'#eaf1f8',group:'g1'},{type:'shape',shape:'rect',x:400,y:90,w:200,h:80,fill:'#eaf1f8'}]}]);
  const r=await exported(t,d,'notes');assert.ok(!r.raw.some(([,s])=>s.includes('秘密の指示')||s.includes('FF0000')));assert.equal(r.slides[1].title,'空のページ');assert.equal(r.slides[2].title,'題名のないページ');assert.equal(r.slides[2].kinds.group,1);
  assert.match(await t.tab.textContent('#notice'),/PPTXを保存しました（3ページ）/);
  // 採用していない案は、元の内容で書き出し、知らせる。
  await t.load(d);await t.tab.click('#generate');await t.notice('1ページ目の修正案ができました');const before=await t.raw(),{data}=await save(t);await t.notice('まだ採用していない修正案があります');
  const s=(await check(t.tab,data,3)).slides[0];assert.ok(s.texts.some(x=>x.text==='まとめの言葉'));assert.equal(await t.raw(),before,'書き出しで資料は変わらない');
 },
 // 100ページ。進み具合を出し、終わるまで2回目は始まらない。
 many:async t=>{
  const pages=Array.from({length:100},(_,i)=>[heading(`${i+1}番目の報告`),text(60,90,400,60,`来客は${1000+i}人でした。`),{...chart({kind:['bar','line','pie','area'][i%4],series:[{name:'来客',values:[1000+i,1100+i,1200+i]}]}),x:500,y:90,w:480,h:400},part('table',60,170,400,200,{title:'',columns:[{label:'月'},{label:'数',align:'right'}],rows:[['4月',String(1000+i)],['5月',String(1100+i)]]})]);
  const d=deck(pages);await t.load(d);await t.tab.evaluate(()=>{window.seen=new Set();new MutationObserver(()=>{window.seen.add(document.querySelector('#notice').textContent+document.querySelector('#savePptx').disabled)}).observe(document.querySelector('#notice'),{childList:true,characterData:true,subtree:true})});
  const at=Date.now(),{data}=await save(t,'many');const took=Date.now()-at,r=await check(t.tab,data,100),seen=await t.tab.evaluate(()=>[...window.seen]),papers=await printed(t.tab);
  assert.ok(seen.some(s=>s.includes('（50 / 100ページ）')&&s.endsWith('true')),seen.slice(0,3).join());assert.ok(!await t.tab.isDisabled('#savePptx'));
  r.slides.forEach((s,i)=>{sameText(s,papers[i],`${i+1}ページ`);assert.equal(s.title,`${i+1}番目の報告`);assert.deepEqual(numbers(s.charts[0].series[0].values),[1000+i,1100+i,1200+i])});console.log(`100ページ ${took}ms ${Math.round(data.length/1024)}KB`);
 },
 // 失敗したときは、知らせて、資料を変えず、もう一度押せる。
 failure:async t=>{
  await t.load(deck([[heading('失敗の確認')]]));const before=await t.raw();await t.tab.evaluate(()=>{window.original=PdfPptx.write;PdfPptx.write=()=>{throw new Error('試しの失敗')}});
  await t.tab.evaluate(()=>document.querySelector('#savePptx').click());await t.notice('PPTXを保存できませんでした');assert.match(await t.tab.textContent('#notice'),/試しの失敗/);assert.equal(await t.tab.locator('#pptxStage').count(),0);assert.ok(!await t.tab.isDisabled('#savePptx'));assert.equal(await t.raw(),before);
  await t.tab.evaluate(()=>{PdfPptx.write=window.original});const {data}=await save(t);await check(t.tab,data,1);
  // 上の「ファイル」から押す。押すとメニューは閉じる。
  await t.tab.click('#fileMenu summary');const wait=t.tab.waitForEvent('download');await t.tab.getByRole('button',{name:'PPTXで保存'}).click();assert.equal((await wait).suggestedFilename(),'架空の資料.pptx');assert.equal(await t.tab.locator('#fileMenu[open]').count(),0);if(process.env.SHOTS){await t.tab.click('#fileMenu summary');await t.shot('pptx-menu')}
 },
 // 書き出したファイルを「PPTXを開く」で読み直す。
 reopen:async t=>{
  const d=deck([...lookDeck().pages,...[[heading('流れ'),part('flow',60,90,900,200,{title:'',shape:'arrow',steps:[{head:'申し込む'},{head:'届ける'}]})],[heading('数'),chart({kind:'bar',series:[{name:'来客',values:[1,2,3]}]})]]].map((p,i)=>Array.isArray(p)?p:p.blocks),{width:794,height:1123});
  await t.load(d);const {data}=await save(t,'reopen');await t.tab.setInputFiles('#pptx',{name:'開き直し.pptx',mimeType:'application/vnd.openxmlformats-officedocument.presentationml.presentation',buffer:data});
  await t.tab.waitForFunction(()=>document.querySelector('#notice').textContent.includes('PPTXを読み込みました'));const back=await t.saved(),all=plain(JSON.stringify(back));console.log(await t.tab.textContent('#notice'));
  assert.equal(back.title,'開き直し');assert.equal(back.pages.length,3);assert.ok(Math.abs(back.width/back.height-794/1123)<.001);
  // 図と表の中身は、まとめてあるので、読み込みでは省かれる（読み込みの決まりは変えない）。
  for(const word of ['ブロックごとの設定の見本','明朝の書体','傾けた言葉','流れ'])assert.ok(all.includes(plain(word)),word);assert.ok(back.pages[0].blocks.filter(b=>b.type==='image').length>=4);
  const again=await save(t,'again');await check(t.tab,again.data,3);
 },
});
