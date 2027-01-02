// レイアウトの並べ直しを確かめるための見本の資料。今ある紙面のいろいろな形を、架空の文章で作る。
const sample=require('./design-sample.cjs'),photo=sample(undefined).pages[2].blocks.find(b=>b.type==='image').src;
const text=(text,x,y,w,h,more={})=>({type:'text',text,x,y,w,h,colorTone:'text',...more}),image=(x,y,w,h,more={})=>({type:'image',src:photo,x,y,w,h,...more}),shape=(x,y,w,h,more={})=>({type:'shape',shape:'rect',x,y,w,h,fillTone:'accent',...more});
const long='窓口の待ち時間を半分にした取り組みの経緯と、来年度に全部の窓口へ広げるための進め方と役割の分担';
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
 empty:{type:'structure.cover',blocks:()=>[]},
};
module.exports=(names=Object.keys(cases),size='wide',design={})=>{
 const [width,height]=sample.sizes[size],sx=width/1056,sy=height/594;
 return {version:1,width,height,title:'架空の改善報告',design:{template:'business',font:'gothic',line:'normal',...design},pages:names.map(name=>{
  const c=cases[name];return {title:name,...(c.plain?{background:'#ffffff',...(name.startsWith('cover')?{role:'cover'}:{})}:{tone:'bg'}),...(c.type?{slideType:c.type}:{}),blocks:c.blocks().map(b=>({...b,x:Math.round(b.x*sx),y:Math.round(b.y*sy),w:Math.round(b.w*sx),h:Math.max(b.h,Math.round(b.h*Math.min(1,sy)))}))};
 })};
};
Object.assign(module.exports,{names:Object.keys(cases),sizes:sample.sizes,photo});
