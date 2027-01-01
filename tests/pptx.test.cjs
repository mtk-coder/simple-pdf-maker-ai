// PPTXの組み立て（画面に依存しない部分）。画面を通した確認は pptx-browser.cjs にある。
const test=require('node:test'),assert=require('node:assert/strict');
const W=require('../public/pptx.js'),C=require('../public/pptx-charts.js'),{unzip}=require('./pptx-check.cjs');
const color={color:'#1b2634',alpha:1},run=(text,more={})=>({text,size:16,color,font:'Yu Gothic UI',...more}),colors={text:'#111111',bg:'#ffffff',accent:'#17456e',surface:'#eaf1f8',muted:'#555555'};
const title={kind:'shape',prst:'rect',x:0,y:0,w:100,h:40,fill:null,line:null,title:true,text:{ins:[0,0,0,0],paras:[{align:'left',runs:[run('題名')]}]}};
const write=(items,more={})=>W.write({title:'架空',width:1056,height:594,font:'Yu Gothic UI',colors,series:Array(8).fill('#225588'),media:{},slides:[{background:'#ffffff',items:[title,...items]}],...more}).then(b=>unzip(Buffer.from(b)));
const slide=f=>f.get('ppt/slides/slide1.xml').toString('utf8');

test('zipは、中身、長さ、検査の値が正しく、日時を持たない',async()=>{
 const list=[['日本語/ファイル.xml','<a/>'.repeat(500)],['空.txt',''],['bin.png',new Uint8Array([0,255,1,254])]],b=Buffer.from(await W.zip(list)),out=unzip(b);
 assert.deepEqual([...out.keys()],list.map(x=>x[0]));assert.equal(out.get('日本語/ファイル.xml').toString(),list[0][1]);assert.ok(b.length<1000,'文字は縮める');assert.deepEqual([...out.get('bin.png')],[0,255,1,254]);
});
test('特別な文字と、XMLに書けない文字があっても、壊れない',async()=>{
 const s=slide(await write([{...title,title:false,text:{...title.text,paras:[{align:'left',runs:[run('A&B <c> "d" \'e\' \u0000\u0008\u000b\ufffe\ud800 終 😀')]}]}}]));
 assert.ok(s.includes('A&amp;B &lt;c&gt;'));assert.ok(s.includes('😀'));assert.ok(!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/.test(s));assert.ok(s.includes('終'));assert.ok(!/[\ud800-\udbff](?![\udc00-\udfff])/.test(s));
});
test('長さと角度は、PowerPointの単位の整数にする',async()=>{
 const s=slide(await write([{kind:'shape',prst:'roundRect',radius:10,x:10.004,y:-5,w:100,h:50,rot:-30,flipH:true,fill:{color:'#aa3366',alpha:.4},line:{...color,width:2,dash:[4,2]},shadow:{x:3,y:4,blur:6,alpha:.35}}]));
 for(const x of ['rot="19800000" flipH="1"','<a:off x="95288" y="-47625"/>','<a:ext cx="952500" cy="476250"/>','fmla="val 20000"','<a:alpha val="40000"/>','w="19050"','dist="47625"','blurRad="57150"'])assert.ok(s.includes(x),x);assert.ok(!/="-?\d+\.\d/.test(s.slice(s.indexOf('<p:sld'))));
});
test('同じ画像は1つだけ入れ、ないときは分かる言葉で止まる',async()=>{
 const pic={kind:'pic',src:'data:a',alpha:1,x:0,y:0,w:10,h:10,descr:'絵'},f=await write([pic,{...pic,x:50}],{media:{'data:a':{bytes:new Uint8Array([1]),ext:'png'}}});
 assert.equal([...f.keys()].filter(n=>n.includes('/media/')).length,1);assert.equal(slide(f).match(/r:embed="rId2"/g).length,2);await assert.rejects(write([pic]),/画像がありません/);
});
test('グループの外枠は、回した中身も含む',()=>{
 assert.deepEqual(W.boundsOf([{x:0,y:0,w:10,h:10},{kind:'group',items:[{x:20,y:5,w:10,h:30}]}]),{x:0,y:0,w:30,h:35});
 const b=W.boundsOf([{x:0,y:0,w:100,h:20,rot:90}]);for(const [k,v] of Object.entries({x:40,y:-40,w:20,h:100}))assert.ok(Math.abs(b[k]-v)<1e-6,k);
});
test('表の列の名前は、26列を超えても正しい',()=>assert.deepEqual([0,25,26,27,701,702].map(C.column),['A','Z','AA','AB','ZZ','AAA']));
