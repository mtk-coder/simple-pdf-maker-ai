// 土台の見え方を確かめるための見本の資料。表紙、カードと棒グラフ、表と写真、長い文章、流れ図の5ページ。文章も数値も架空。
const zlib=require('node:zlib');
// 単色では分かりにくいので、明るさが変わる小さい画像を作る。
function photo(w=48,h=32){
 const crc=b=>{let c=~0;for(const x of b){c^=x;for(let k=0;k<8;k++)c=c>>>1^(c&1?0xedb88320:0)}return ~c>>>0},chunk=(name,data)=>{const body=Buffer.concat([Buffer.from(name),data]),out=Buffer.alloc(body.length+8);out.writeUInt32BE(data.length,0);body.copy(out,4);out.writeUInt32BE(crc(body),body.length+4);return out};
 const head=Buffer.alloc(13);head.writeUInt32BE(w,0);head.writeUInt32BE(h,4);head.set([8,2,0,0,0],8);
 const rows=Buffer.alloc(h*(1+w*3));for(let y=0;y<h;y++)for(let x=0;x<w;x++){const hill=y>h*.55+6*Math.sin(x/7);rows.set(hill?[70+x,120+y,80]:[150+y*2,190+y,235],y*(1+w*3)+1+x*3)}
 return 'data:image/png;base64,'+Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',head),chunk('IDAT',zlib.deflateSync(rows)),chunk('IEND',Buffer.alloc(0))]).toString('base64');
}
const sizes={'a4':[794,1123],'a4-wide':[1123,794],'wide':[1056,594]};
const long='この文章は、長い本文が背景の上でも読めるかを確かめるための架空の文です。受付の手順を見直し、窓口ごとの待ち時間をそろえました。';
module.exports=(size='a4-wide',design={})=>{
 const [width,height]=sizes[size],x=Math.round(width*.08),w=width-2*x,tall=height>width,low=height<700,y0=low?84:88;
 const head=text=>({type:'text',text,x,y:y0,w,h:54,level:'h1',colorTone:'text',bold:true});
 const body=(text,y,h,more={})=>({type:'text',text,x,y,w,h,level:'h4',colorTone:'text',...more});
 const top=y0+(low?70:84),room=height-top-(low?88:90),half=Math.round((w-24)/2);
 const page=(title,blocks)=>({title,tone:'bg',method:'tools',blocks});
 return {version:1,width,height,title:'架空の改善報告',design:{template:'business',font:'gothic',line:'normal',...design},pages:[
  page('表紙',[{type:'text',text:'窓口の改善と\n来年度の進め方',x,y:Math.round(height*.34),w:Math.round(w*.8),h:96,level:'h1',font:34,colorTone:'text',bold:true},
   {type:'text',text:'架空サービス株式会社 業務改善チーム',x,y:Math.round(height*.34)+116,w:Math.round(w*.8),h:30,level:'h3',colorTone:'muted'}]),
  page('要点',[head('待ち時間は半分になりました'),
   {type:'part',part:'cards',x,y:top,w,h:150,data:{columns:3,cards:[{head:'受付を1つに',body:'3つあった窓口をまとめ、迷う人をなくしました。'},{head:'事前の入力',body:'来る前に用紙を書けるようにしました。'},{head:'混雑の表示',body:'空いている時間を、入口で見せました。'}],emphasis:[2]}},
   {type:'part',part:'chart',x,y:top+(tall?230:180),w:tall?w:half,h:Math.max(170,room-(tall?300:190)),data:{kind:'bar',direction:'vertical',title:'平均の待ち時間（分）',categories:['4月','5月','6月','7月'],series:[{name:'待ち時間',values:[18,15,11,9]}],emphasis:[3]}},
   ...(tall?[]:[body('・朝の混雑がなくなった\n・電話の問い合わせが3割減った\n・職員の残業が月8時間減った',top+200,110,{x:x+half+24,w:half})])]),
  page('費用',[head('費用の内訳'),
   {type:'part',part:'table',x,y:top,w:tall?w:half+80,h:200,data:{columns:[{label:'項目'},{label:'今年度',total:true},{label:'来年度',total:true}],rows:[['機器','1,200','400'],['工事','850','0'],['研修','300','350']]}},
   {type:'image',src:photo(),x:tall?x:x+half+104,y:tall?top+240:top,w:tall?w:half-80,h:tall?360:220},
   body('単位は千円です。数値はすべて架空です。',height-(low?118:130),28,{level:'h5',colorTone:'muted'})]),
  page('経緯',[head('これまでの経緯'),body(Array.from({length:tall?9:low?4:6},()=>long).join('\n'),top,room)]),
  page('進め方',[head('来年度の進め方'),
   {type:'part',part:'flow',x,y:top,w,h:150,data:{form:'boxes',steps:[{head:'調べる',body:'現状を測る'},{head:'試す',body:'1か所で行う'},{head:'広げる',body:'全体に入れる'}]}},
   body('詳しい日程は、次の会議で決めます。',top+190,30)]),
 ]};
};
module.exports.sizes=sizes;
