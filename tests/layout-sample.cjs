// レイアウトの並べ直しを確かめるための見本の資料。今ある紙面のいろいろな形を、架空の文章で作る。
const sample=require('./design-sample.cjs'),photo=sample(undefined).pages[2].blocks.find(b=>b.type==='image').src;
const text=(text,x,y,w,h,more={})=>({type:'text',text,x,y,w,h,colorTone:'text',...more}),image=(x,y,w,h,more={})=>({type:'image',src:photo,x,y,w,h,...more}),shape=(x,y,w,h,more={})=>({type:'shape',shape:'rect',x,y,w,h,fillTone:'accent',...more});
const long='窓口の待ち時間を半分にした取り組みの経緯と、来年度に全部の窓口へ広げるための進め方と役割の分担';
const part=(part,x,y,w,h,data)=>({type:'part',part,x,y,w,h,data}),head=(t,y=59)=>text(t,84,y,888,50,{level:'h1',bold:true}),say='受付の手順を見直し、3つあった窓口を1つにまとめました。来る前に用紙を書けるようにして、窓口での記入も減らしています。';
const cards={columns:3,cards:[{head:'受付を1つに',body:'3つあった窓口をまとめ、迷う人をなくしました。'},{head:'事前の入力',body:'来る前に用紙を書けるようにしました。'},{head:'混雑の表示',body:'空いている時間を、入口で見せました。'}]},steps={form:'boxes',steps:[{head:'調べる',body:'現状を測る'},{head:'試す',body:'1か所で行う'},{head:'広げる',body:'全体に入れる'}]};
const wide={columns:['項目','4月','5月','6月','7月','担当の部署'].map(label=>({label})),rows:[['受付','1,200','1,150','980','900','窓口サービス課'],['電話','850','800','620','590','問い合わせ窓口'],['来店','300','350','410','430','店舗運営課']]};
const chart=(x,y,w,h)=>part('chart',x,y,w,h,{kind:'bar',direction:'vertical',title:'平均の待ち時間（分）',categories:['4月','5月','6月','7月'],series:[{name:'待ち時間',values:[18,15,11,9]}],emphasis:[3]});
// 16:9 の紙で作り、ほかの紙では割合で直す。
const cases={
 // AIが作った紙面に近いもの。題、副題、日付、発表者が別のブロック。
 cover:{type:'structure.cover',blocks:()=>[text('窓口の改善と来年度の進め方',84,180,800,50,{level:'h1',bold:true}),text('待ち時間を半分にした取り組み',84,240,800,36,{level:'h3',colorTone:'muted'}),text('2027年4月',84,420,300,28,{level:'h4',colorTone:'muted'}),text('架空サービス株式会社 業務改善チーム',84,452,500,28,{level:'h4',colorTone:'muted'})]},
 'cover-long':{type:'structure.cover',blocks:()=>[text(long,84,120,860,140,{level:'h1',bold:true}),text('待ち時間を半分にした取り組み',84,300,800,36,{level:'h3'}),text('2027年4月',84,420,300,28,{level:'h4'})]},
 'cover-huge':{type:'structure.cover',blocks:()=>[text(long.repeat(6),40,40,960,500,{level:'h1'})]},
 'cover-photo':{type:'structure.cover',blocks:()=>[image(560,200,420,340),text('窓口の改善と来年度の進め方',84,120,440,50,{level:'h1',bold:true}),text('架空サービス株式会社',84,300,400,28,{level:'h4'})]},
 'cover-photos':{type:'structure.cover',blocks:()=>[image(84,300,360,230),image(560,300,400,240),text('窓口の改善',84,120,440,50,{level:'h1',bold:true})]},
 // 題の上に宛先があり、飾りの図形と小さいロゴがあるもの。
 'cover-decor':{type:'structure.cover',blocks:()=>[shape(0,0,1056,24),text('架空商事 御中',84,90,500,28,{level:'h4'}),text('窓口の改善のご提案',84,150,800,50,{level:'h1',bold:true}),text('待ち時間を半分に',84,215,800,36,{level:'h3'}),image(940,520,80,40)]},
 'cover-full':{type:'structure.cover',blocks:()=>[shape(0,0,1056,594),text('窓口の改善',84,200,800,50,{level:'h1',colorTone:'onAccent'})]},
 // 自分で選んだ色、揃え、影のあるもの。
 'cover-own':{type:'structure.cover',blocks:()=>[text('窓口の改善',84,180,800,50,{level:'h1',color:'#b3261e',own:{color:'text'}}),text('待ち時間を半分に',84,240,800,36,{level:'h3',look:{align:'right',spacing:6}})]},
 'cover-note':{type:'structure.cover',blocks:()=>[text('窓口の改善',84,180,800,50,{level:'h1'}),{type:'text',note:true,text:'題をもっと短く',x:600,y:40,w:300,h:50,font:20,color:'#7a1733',fill:'transparent'}]},
 // 以前の形式。段階も配色の名前もなく、大きさと色を直接持つ。
 'cover-old':{plain:true,blocks:()=>[{type:'text',text:'窓口の改善',x:84,y:180,w:800,h:70,font:44,color:'#12324f',fill:'transparent',bold:true},{type:'text',text:'2027年4月',x:84,y:420,w:300,h:36,font:18,color:'#555555',fill:'transparent'}]},
 section:{type:'structure.section',blocks:()=>[text('第2章',84,200,300,36,{level:'h3',colorTone:'accent',bold:true}),text('来年度の進め方',84,240,800,50,{level:'h1',bold:true}),text('4月から3つの段階に分けて広げます。',84,300,800,36,{level:'h3',colorTone:'muted'})]},
 'section-bare':{type:'structure.section',blocks:()=>[text('来年度の進め方',84,240,800,50,{level:'h1',bold:true})]},
 'section-photo':{type:'structure.section',blocks:()=>[text('12',84,160,200,50,{level:'h1',colorTone:'accent'}),text('来年度の進め方',84,240,420,50,{level:'h1',bold:true}),image(560,100,420,360)]},
 'section-pin':{type:'structure.section',blocks:()=>[text('2',84,160,200,50,{level:'h1'}),text('来年度の進め方',84,240,800,50,{level:'h1'}),text('社外秘',860,40,120,28,{level:'h4',pin:true})]},
 'section-part':{type:'structure.section',blocks:()=>[text('3',84,60,200,50,{level:'h1'}),text('費用',84,120,800,50,{level:'h1'}),{type:'part',part:'table',x:84,y:220,w:860,h:160,data:{columns:[{label:'項目'},{label:'金額'}],rows:[['機器','1,200'],['工事','850']]}}]},
 // ---- 中身 ----
 'body-text':{body:true,blocks:()=>[head('受付の見直し'),text(say,84,140,880,60,{level:'h4'}),text('次の会議で、広げる順番を決めます。',84,215,880,30,{level:'h4'}),text('・朝の混雑がなくなった\n・問い合わせが3割減った',84,260,880,60,{level:'h4'})]},
 // 小見出しと文章が3組。
 'body-heads':{body:true,blocks:()=>[head('3つの取り組み'),...[['受付を1つに',140],['事前の入力',260],['混雑の表示',380]].flatMap(([t,y])=>[text(t,84,y,880,32,{level:'h3',bold:true}),text(say,84,y+34,880,60,{level:'h4'})])]},
 // カード、グラフと文章、注記。
 'body-many':{body:true,blocks:()=>[head('待ち時間は半分になりました'),part('cards',84,130,888,130,cards),chart(84,275,430,210),text('・朝の混雑がなくなった\n・問い合わせが3割減った\n・残業が月8時間減った',540,285,430,90,{level:'h4'}),text('数値はすべて架空です。',84,520,880,24,{level:'h5',colorTone:'muted'})]},
 'body-table':{body:true,blocks:()=>[head('月ごとの実績'),part('table',84,140,888,200,wide),text(say,84,360,888,60,{level:'h4'})]},
 'body-flow':{body:true,blocks:()=>[head('来年度の進め方'),part('flow',84,140,888,150,steps),text('詳しい日程は、次の会議で決めます。',84,310,888,30,{level:'h4'})]},
 // 写真と、すぐ下の説明。その隣に文章。
 'body-photo':{body:true,blocks:()=>[head('新しい窓口'),image(84,140,420,280),text('3階の受付（架空）',84,424,420,24,{level:'h5',colorTone:'muted'}),text(say,540,150,430,90,{level:'h4'}),text('来月から、全部の階に広げます。',540,260,430,40,{level:'h4'})]},
 'body-photos':{body:true,blocks:()=>[head('3つの階のようす'),image(84,140,280,190),image(388,140,280,190),image(692,140,280,190),text(say,84,360,888,60,{level:'h4'})]},
 // 行と列で意味が決まる、見出し付きの2列。
 'body-compare':{body:true,blocks:()=>[head('2つの案'),text('案A',84,140,420,32,{level:'h3',bold:true}),text('案B',540,140,430,32,{level:'h3',bold:true}),text('窓口を1つにまとめる。費用は少ない。',84,190,420,60,{level:'h4'}),text('窓口を増やす。早く始められる。',540,190,430,60,{level:'h4'})]},
 // 手描き、矢印、図形の上の文字。まとまりのまま動く。
 'body-hand':{body:true,blocks:()=>[head('受付の流れ'),text('1つ目の窓口',84,160,160,32,{level:'h4'}),{type:'ink',form:'arrow',points:[[0,.5],[1,.5]],corners:[[0,.5],[1,.5]],x:240,y:166,w:60,h:20,color:'#c05010',stroke:3},text('2つ目の窓口',310,160,160,32,{level:'h4'}),{type:'ink',points:[[0,.2],[.5,.9],[1,.1]],x:120,y:330,w:120,h:60,color:'#c05010',stroke:3},text('ここが変わります。',130,345,200,30,{level:'h4'}),text(say,84,440,888,60,{level:'h4'})]},
 'body-shape':{body:true,blocks:()=>[head('いちばん伝えたいこと'),shape(84,140,420,90),text('待ち時間を半分に',100,165,380,40,{level:'h3',colorTone:'onAccent'}),text(say,84,260,888,60,{level:'h4'}),text('次の会議で決めます。',84,340,888,30,{level:'h4'})]},
 // 手を付けてはいけないもの。固定、傾き、グループ、紙面に置いた指示。
 'body-pin':{body:true,blocks:()=>[head('受付の見直し'),text(say,84,140,600,60,{level:'h4'}),text('社外秘',860,540,120,28,{level:'h4',pin:true}),text('次の会議で決めます。',84,230,600,30,{level:'h4'})]},
 'body-group':{body:true,blocks:()=>[head('受付の見直し'),text('あ',84,150,100,30,{level:'h4',group:'g1'}),text('い',300,150,100,30,{level:'h4',group:'g1'}),text('傾けた文字',500,300,160,30,{level:'h4',angle:8}),text(say,84,400,888,60,{level:'h4'}),{type:'text',note:true,text:'短くする',x:100,y:410,w:160,h:40,font:20,color:'#7a1733',fill:'transparent'}]},
 'body-own':{body:true,blocks:()=>[head('受付の見直し'),text(say,84,140,888,60,{level:'h4'}),text('急ぎます。',84,230,888,40,{level:'h3',color:'#f2c0c0',own:{color:'text'},look:{align:'right'}})]},
 'body-back':{body:true,blocks:()=>[shape(0,0,1056,594,{fillTone:'surface'}),head('受付の見直し'),text(say,84,140,888,60,{level:'h4'}),text('次の会議で決めます。',84,230,888,30,{level:'h4'})]},
 // 以前の形式。段階も配色の名前もない。
 'body-old':{plain:true,body:true,blocks:()=>[{type:'text',text:'受付の見直し',x:84,y:60,w:800,h:50,font:32,color:'#12324f',fill:'transparent',bold:true},{type:'text',text:say,x:84,y:140,w:880,h:70,font:18,color:'#333333',fill:'transparent'},{type:'text',text:'次の会議で決めます。',x:84,y:230,w:880,h:36,font:18,color:'#333333',fill:'transparent'}]},
 'body-full':{body:true,blocks:()=>[head('長い報告'),text(Array(8).fill(say).join('\n'),84,130,888,420,{level:'h4'}),text('終わり。',84,552,888,24,{level:'h4'})]},
 'body-odd':{body:true,blocks:()=>[image(84,20,300,120),head('写真の下の見出し',160),text(say,84,240,888,60,{level:'h4'})]},
 'body-none':{body:true,blocks:()=>[part('table',84,140,888,200,wide)]},
 empty:{type:'structure.cover',blocks:()=>[]},
};
// ---- 図形のあるページ（架空）。AIが表紙などに置きそうな形と、外してはいけない形。want は、drop は外すと並べ直せるレイアウトがあるもの、stay は図形を残すもの、plain は外さなくてよいもの。 ----
const ai=(x,y,w,h,tone='accent',more={})=>shape(x,y,w,h,{fillTone:tone,...more}),title=(x,y,w,tone='text',t='窓口の改善と来年度の進め方')=>text(t,x,y,w,50,{level:'h1',bold:true,colorTone:tone}),sub=(x,y,w,tone='muted')=>text('待ち時間を半分にした取り組み',x,y,w,36,{level:'h3',colorTone:tone}),foot=(x,y,w,tone='muted')=>text('架空サービス株式会社　2027年4月',x,y,w,28,{level:'h4',colorTone:tone}),arrow=(x,y,w)=>({type:'ink',form:'arrow',points:[[0,.5],[1,.5]],corners:[[0,.5],[1,.5]],x,y,w,h:20,color:'#c05010',stroke:3});
const cover=(want,blocks)=>({want,type:'structure.cover',blocks}),chapter=(want,blocks)=>({want,type:'structure.section',blocks}),inner=(want,blocks)=>({want,body:true,blocks});
const shaped={
 'c-band':cover('drop',()=>[ai(0,170,1056,190),title(84,200,880,'onAccent'),sub(84,265,880,'onAccent'),foot(84,470,800)]),
 'c-full':cover('drop',()=>[ai(0,0,1056,594),title(84,200,880,'onAccent'),sub(84,265,880,'onAccent'),foot(84,470,800,'onAccent')]),
 'c-left':cover('drop',()=>[ai(0,0,420,594),title(40,200,350,'onAccent'),foot(480,300,500)]),
 'c-card':cover('drop',()=>[ai(0,0,1056,594,'surface'),ai(150,120,756,340,'bg'),title(190,200,680),sub(190,265,680),foot(190,390,680)]),
 'c-circles':cover('drop',()=>[ai(760,0,296,260,'surface',{shape:'ellipse'}),ai(820,380,180,180,'accent',{shape:'ellipse'}),title(84,200,880),sub(84,265,880),foot(84,470,880)]),
 'c-line':cover('drop',()=>[title(84,180,880),ai(89,245,120,6),sub(84,265,880),foot(84,470,800)]),
 'c-side':cover('drop',()=>[ai(84,180,8,130),title(110,180,850),sub(110,250,850),foot(110,470,800)]),
 'c-bottom':cover('drop',()=>[title(84,180,880),sub(84,250,880),ai(0,444,1056,150),foot(84,500,800,'onAccent')]),
 'c-frame':cover('drop',()=>[ai(40,40,976,514,'surface'),title(84,200,880),sub(84,265,880),foot(84,470,800)]),
 'c-top':cover('plain',()=>[ai(0,0,1056,24),title(84,180,880),sub(84,250,880),foot(84,470,800)]),
 'c-clean':cover('plain',()=>[title(84,180,880),sub(84,250,880),foot(84,470,800)]),
 'c-photo':cover('drop',()=>[image(560,120,420,340),ai(0,170,540,190),title(40,200,480,'onAccent'),foot(40,470,480)]),
 // 利用者のもの、決められないもの。
 'c-own':cover('stay',()=>[ai(0,170,1056,190,'accent',{fill:'#115533',own:{fill:'accent'},fillTone:undefined}),title(84,200,880,'onAccent'),foot(84,470,800)]),
 'c-loose':cover('stay',()=>[ai(0,170,1056,190,'accent',{fill:'#115533',fillTone:undefined}),title(84,200,880,'onAccent'),foot(84,470,800)]),
 'c-moved':cover('stay',()=>[ai(0,170,1056,190,'accent',{drew:{x:0,y:120,w:1056,h:190}}),title(84,200,880,'onAccent'),foot(84,470,800)]),
 'c-white':cover('drop',()=>[ai(0,170,1056,190),{...title(84,200,880),color:'#ffffff',colorTone:undefined,own:{color:'onAccent'}},foot(84,470,800)]),
 'c-label':cover('stay',()=>[ai(0,170,1056,140),title(84,200,880,'onAccent'),ai(84,400,200,60,'surface'),text('社外秘',100,412,160,30,{level:'h4'})]),
 'c-logo':cover('stay',()=>[ai(0,170,1056,190),title(84,200,700,'onAccent'),image(860,210,120,80),foot(84,470,800)]),
 'c-chart':cover('stay',()=>[title(84,60,880),...[120,180,90,150].map((h,i)=>ai(560+i*90,480-h,60,h)),foot(84,300,880)]),
 's-full':chapter('drop',()=>[ai(0,0,1056,594),text('第2章',84,200,300,36,{level:'h3',colorTone:'onAccent'}),title(84,240,880,'onAccent','来年度の進め方')]),
 's-disc':chapter('drop',()=>[ai(84,170,110,110,'accent',{shape:'ellipse'}),text('2',115,200,50,50,{level:'h1',colorTone:'onAccent'}),title(230,200,740,'text','来年度の進め方')]),
 's-half':chapter('drop',()=>[ai(0,0,380,594),text('2',60,240,260,50,{level:'h1',colorTone:'onAccent'}),title(430,240,560,'text','来年度の進め方')]),
 's-clean':chapter('plain',()=>[text('第2章',84,200,300,36,{level:'h3',colorTone:'accent'}),title(84,240,880,'text','来年度の進め方')]),
 'b-head':inner('drop',()=>[ai(84,59,8,50),{...head('受付の見直し'),x:104,w:860},text(say,84,140,888,60,{level:'h4'}),text('次の会議で決めます。',84,230,888,30,{level:'h4'})]),
 'b-dark':inner('drop',()=>[ai(0,0,1056,110),{...head('受付の見直し',30),colorTone:'onAccent'},text(say,84,140,888,60,{level:'h4'}),text('次の会議で決めます。',84,230,888,30,{level:'h4'})]),
 'b-frame':inner('plain',()=>[ai(0,0,1056,594,'accent'),{...head('受付の見直し'),colorTone:'onAccent'},text(say,84,140,888,60,{level:'h4',colorTone:'onAccent'}),text('次の会議で決めます。',84,230,888,30,{level:'h4',colorTone:'onAccent'})]),
 // 図形で作った流れ図。箱と矢印は中身なので、外さない。
 'b-flow':inner('plain',()=>[head('受付の流れ'),...['調べる','試す','広げる'].flatMap((t,i)=>[ai(84+i*310,160,240,80),text(t,110+i*310,185,190,30,{level:'h4',colorTone:'onAccent'}),...(i<2?[arrow(328+i*310,190,58)]:[])]),text(say,84,300,888,60,{level:'h4'})]),
};
module.exports=(names=Object.keys(cases),size='wide',design={})=>{
 const [width,height]=sample.sizes[size],sx=width/1056,sy=height/594;
 return {version:1,width,height,title:'架空の改善報告',design:{template:'business',font:'gothic',line:'normal',...design},pages:names.map(name=>{
  const c=cases[name]??shaped[name];return {title:name,...(c.plain?{background:'#ffffff',...(name.startsWith('cover')?{role:'cover'}:{})}:{tone:'bg'}),...(c.type?{slideType:c.type}:c.body?{slideType:'message.explanation'}:{}),blocks:c.blocks().map(b=>({...b,x:Math.round(b.x*sx),y:Math.round(b.y*sy),w:Math.round(b.w*sx),h:Math.max(b.h,Math.round(b.h*Math.min(1,sy)))}))};
 })};
};
Object.assign(module.exports,{names:Object.keys(cases),shaped:Object.fromEntries(Object.entries(shaped).map(([k,c])=>[k,c.want])),sizes:sample.sizes,photo});
