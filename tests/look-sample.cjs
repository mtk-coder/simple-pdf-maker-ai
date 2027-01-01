// ブロックごとの設定を全部使った、架空の見本ページ。テストと、画面とPDFの見比べに使う。
const zlib=require('node:zlib');
// 左上が明るく、右下が暗い、横長の絵。向きと切り抜きを見分けるために使う。
function photo(w=240,h=120){
  const crc=b=>{let c=~0;for(const x of b){c^=x;for(let k=0;k<8;k++)c=c&1?c>>>1^0xedb88320:c>>>1}return ~c>>>0};
  const chunk=(name,data)=>{const body=Buffer.concat([Buffer.from(name),data]),size=Buffer.alloc(4),sum=Buffer.alloc(4);size.writeUInt32BE(data.length);sum.writeUInt32BE(crc(body));return Buffer.concat([size,body,sum])};
  const head=Buffer.alloc(13);head.writeUInt32BE(w,0);head.writeUInt32BE(h,4);head[8]=8;head[9]=2;
  const rows=Buffer.alloc(h*(w*3+1));for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*(w*3+1)+1+x*3,sun=Math.hypot(x-50,y-35)<20,hill=y>75+20*Math.sin(x/30);rows.set(sun?[250,200,60]:hill?[60,130-x/4,80]:[150-x/4,200-x/4,235-x/4],i)}
  return 'data:image/png;base64,'+Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',head),chunk('IDAT',zlib.deflateSync(rows)),chunk('IEND',Buffer.alloc(0))]).toString('base64');
}
const PHOTO=photo();
function deck(){
  const t=(x,y,w,h,text,look,more={})=>({type:'text',x,y,w,h,text,font:16,level:'h4',color:'#1b2634',colorTone:'text',fill:'transparent',...(look?{look}:{}),...more});
  const face={fill:'#eaf1f8',fillTone:'surface'},s=(x,y,w,h,look,more={})=>({type:'shape',shape:'rect',x,y,w,h,...face,...(look?{look}:{}),...more}),p=(x,y,w,h,look,more={})=>({type:'image',src:PHOTO,x,y,w,h,...(look?{look}:{}),...more});
  const blocks=[
    t(59,36,676,44,'ブロックごとの設定の見本',{align:'center',shadow:35,shadowX:2,shadowY:3,shadowBlur:5},{level:'h1',bold:true}),
    t(64,96,158,40,'左の文字',{align:'left'},face),t(236,96,158,40,'中央の文字',{align:'center'},face),t(408,96,158,40,'右の文字',{align:'right'},face),
    t(580,96,150,92,'両端にそろえた文章は、行の右端も同じ位置になります。',{align:'justify',line:1.3},face),
    t(64,150,158,70,'上の文字',{valign:'top'},face),t(236,150,158,70,'縦の中央',{valign:'middle',align:'center'},face),t(408,150,158,70,'下の文字',{valign:'bottom'},face),
    t(64,236,158,34,'明朝の書体',{font:'mincho'}),t(236,236,158,34,'斜めの文字',{italic:true}),t(408,236,158,34,'下線の文字',{underline:true}),t(580,236,150,34,'消した文字',{strike:true}),
    t(64,280,200,90,'りんご\nみかん\nぶどう',{list:'dot'}),t(280,280,200,90,'集める\n分ける\n届ける',{list:'number'}),t(500,280,230,34,'字間を広げる',{spacing:30}),t(500,320,230,60,'余白を広げた箱',{pad:16,border:1,borderColor:'muted'}),
    s(64,392,150,80,{corner:0,border:3}),s(236,392,150,80,{corner:24,border:3,borderStyle:'dashed',borderColor:'#b3261e'}),s(408,392,150,80,{corner:40,border:4,borderStyle:'dotted',borderColor:'text'}),s(580,392,150,80,{shadow:55,shadowX:8,shadowY:8,shadowBlur:16,corner:12}),
    s(64,496,150,80,{clear:60},{fill:'#17456e',fillTone:'accent'}),t(64,514,150,40,'透ける面の上',{align:'center'}),s(250,496,120,80,{shadow:35},{angle:20}),t(400,510,170,44,'傾けた言葉',{align:'center',border:2,corner:8,shadow:20},{angle:-12,...face}),s(600,496,120,80,{border:3},{shape:'ellipse'}),
    p(64,612,150,110),p(236,612,150,110,null,{fit:'contain'}),p(408,612,150,110,{corner:55,border:4,borderColor:'accent'},{fit:'cover',cropX:10}),p(580,612,150,110,{shadow:55,shadowY:6,shadowBlur:14},{flip:'x',angle:6}),
    {type:'ink',x:64,y:746,w:150,h:50,points:[[0,.8],[.3,.2],[.6,.8],[1,.1]],color:'#17456e',stroke:5,look:{borderStyle:'dashed'}},{type:'ink',x:236,y:746,w:150,h:50,points:[[0,.8],[.3,.2],[.6,.8],[1,.1]],color:'#17456e',stroke:5,look:{borderStyle:'dotted',clear:40},flip:'y'},
    {type:'part',part:'table',x:64,y:826,w:320,h:150,data:{title:'枠を付けた表',columns:[{label:'品目'},{label:'数',align:'right'}],rows:[['鉛筆','12'],['消しゴム','8']]},look:{border:2,corner:14,pad:12,shadow:35}},
    {type:'part',part:'chart',x:430,y:836,w:290,h:190,angle:-4,data:{title:'傾けたグラフ',kind:'bar',categories:['春','夏','秋'],series:[{name:'個数',values:[3,5,4]}]},look:{clear:20,border:1,borderStyle:'dashed',pad:8}},
  ];
  return {version:1,title:'設定の見本',width:794,height:1123,design:{template:'business',font:'gothic',line:'normal',sizes:{h1:28,h2:24,h3:20,h4:16,h5:13}},pages:[{title:'見本',background:'#ffffff',tone:'bg',blocks}]};
}
module.exports={deck,PHOTO};
if(require.main===module)process.stdout.write(JSON.stringify(deck(),null,1));
