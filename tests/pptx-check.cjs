// 書き出したPPTXの検査。zip、部品のつながり、XML、文字、グラフの数値、付属情報を、標準の機能だけで確かめる。
// XMLの読み取りは、テストで開いているブラウザーの DOMParser に任せる。
const assert=require('node:assert/strict');
const zlib=require('node:zlib');
const {crc}=require('../public/pptx.js');
function unzip(b){
 const end=b.lastIndexOf(Buffer.from([0x50,0x4b,5,6])),n=b.readUInt16LE(end+10),out=new Map();let at=b.readUInt32LE(end+16);
 for(let i=0;i<n;i++){
  assert.equal(b.readUInt32LE(at),0x02014b50);const method=b.readUInt16LE(at+10),sum=b.readUInt32LE(at+16),size=b.readUInt32LE(at+20),full=b.readUInt32LE(at+24),len=b.readUInt16LE(at+28),from=b.readUInt32LE(at+42),name=b.toString('utf8',at+46,at+46+len);
  const start=from+30+b.readUInt16LE(from+26)+b.readUInt16LE(from+28),body=b.subarray(start,start+size),data=method?zlib.inflateRawSync(body):body;
  assert.ok(!out.has(name),name);assert.equal(data.length,full,name);assert.equal(crc(data),sum,name);assert.equal(b.readUInt32LE(at+12),33<<16,`${name} 日時`);out.set(name,Buffer.from(data));at+=46+len+b.readUInt16LE(at+30)+b.readUInt16LE(at+32);
 }
 return out;
}
const plain=s=>s.normalize('NFKC').replace(/\s/g,''),letters=s=>[...plain(s)].sort().join('');
// ブラウザーの中で、XMLを読んで必要なところだけを返す。
const readAll=files=>{
 const doc=s=>{const d=new DOMParser().parseFromString(s,'application/xml'),bad=d.querySelector('parsererror');if(bad)throw Error(bad.textContent);return d},all=(n,tag)=>[...n.getElementsByTagName(tag)],out={rels:{},slides:{},charts:{},books:{},ids:{},types:null},words={};
 const where=s=>s.split('/').pop();
 for(const [name,s] of files){
  let d;try{d=doc(s)}catch(e){throw Error(name+': '+e.message)}
  if(/NaN|undefined|Infinity|\[object/.test(s.replace(/<a:t>[^<]*<\/a:t>|<c:v>[^<]*<\/c:v>/g,'')))throw Error(name+' に使えない値がある');
  if(name.endsWith('.rels'))out.rels[name]=all(d,'Relationship').map(r=>[r.getAttribute('Id'),r.getAttribute('Target'),r.getAttribute('TargetMode')]);
  else out.ids[name]=[...new Set([...s.matchAll(/ r:(?:id|embed)="([^"]+)"/g)].map(m=>m[1]))];
  if(name==='[Content_Types].xml')out.types={ext:all(d,'Default').map(n=>n.getAttribute('Extension')),part:all(d,'Override').map(n=>n.getAttribute('PartName'))};
  if(/^ppt\/slides\/slide\d+\.xml$/.test(name)){
   const nv=all(d,'p:cNvPr'),line=p=>[...p.childNodes].map(r=>r.nodeName==='a:br'?'\n':r.nodeName==='a:r'||r.nodeName==='a:fld'?r.getElementsByTagName('a:t')[0].textContent:'').join('');
   out.slides[where(name)]={ids:nv.map(n=>n.getAttribute('id')),titles:all(d,'p:ph').filter(n=>n.getAttribute('type')==='title').length,
    texts:all(d,'a:p').filter(p=>!all(d,'p:cNvPr').some(n=>n.getAttribute('hidden')==='1'&&n.closest('sp,p\\:sp')?.contains(p))).map(p=>({text:line(p),mark:p.getElementsByTagName('a:buChar')[0]?.getAttribute('char')??(p.getElementsByTagName('a:buAutoNum')[0]?'#'+(p.getElementsByTagName('a:buAutoNum')[0].getAttribute('startAt')??1):'')})).filter(p=>p.text),
    title:(()=>{const h=all(d,'p:ph').find(n=>n.getAttribute('type')==='title')?.parentNode.parentNode.parentNode;return h?all(h,'a:p').map(line).join('\n'):''})(),
    fields:all(d,'a:fld').map(n=>n.getElementsByTagName('a:t')[0].textContent),
    pics:all(d,'p:pic').map(n=>({alt:all(n,'p:cNvPr')[0].getAttribute('descr'),name:all(n,'p:cNvPr')[0].getAttribute('name')})),
    kinds:{shape:all(d,'p:sp').length,line:all(d,'p:cxnSp').length,pic:all(d,'p:pic').length,table:all(d,'a:tbl').length,chart:all(d,'c:chart').length,group:all(d,'p:grpSp').length},
    alts:all(d,'p:graphicFrame').map(n=>all(n,'p:cNvPr')[0].getAttribute('descr')),
    tables:all(d,'a:tbl').map(t=>({cols:all(t,'a:gridCol').length,rows:all(t,'a:tr').map(r=>all(r,'a:tc').map(c=>all(c,'a:p').map(line).join('\n')))})),
    boxes:all(d,'a:ext').filter(n=>n.hasAttribute('cx')).every(n=>Number(n.getAttribute('cx'))>=0&&Number(n.getAttribute('cy'))>=0)};
  }
  if(/^ppt\/charts\/chart\d+\.xml$/.test(name)){
   const cache=n=>{const p=n?all(n,'c:pt'):[],size=Number(n?.getElementsByTagName('c:ptCount')[0]?.getAttribute('val')??0),v=Array(size).fill(null);for(const x of p)v[Number(x.getAttribute('idx'))]=x.getElementsByTagName('c:v')[0].textContent;return v};
   const refs=all(d,'c:f').map(f=>({f:f.textContent,values:cache(f.parentNode)}));
   out.charts[where(name)]={refs,kinds:[...d.getElementsByTagName('c:plotArea')[0].children].map(n=>n.localName).filter(n=>n.endsWith('Chart')),axes:[all(d,'c:axId').filter(n=>!/Ax$/.test(n.parentNode.localName)).map(n=>n.getAttribute('val')),all(d,'c:axId').filter(n=>/Ax$/.test(n.parentNode.localName)).map(n=>n.getAttribute('val'))],
    series:all(d,'c:ser').map(s=>{const val=s.getElementsByTagName('c:val')[0]??s.getElementsByTagName('c:yVal')[0],x=s.getElementsByTagName('c:xVal')[0],size=s.getElementsByTagName('c:bubbleSize')[0];return {name:cache(s.getElementsByTagName('c:tx')[0])[0],values:cache(val),cats:cache(s.getElementsByTagName('c:cat')[0]),...(x?{x:cache(x)}:{}),...(size?{size:cache(size)}:{})}}),
    texts:all(d,'a:t').map(n=>n.textContent)};
  }
  if(name.endsWith('#xl/sharedStrings.xml'))words[name.split('#')[0]]=all(d,'si').map(n=>n.textContent);
  if(name.includes('#xl/worksheets/')){const cells={};for(const c of all(d,'c'))cells[c.getAttribute('r')]=[c.getAttribute('t')==='s',c.getElementsByTagName('v')[0]?.textContent];out.books[name.split('#')[0].split('/').pop()]=cells}
 }
 for(const [n,cells] of Object.entries(out.books)){const own=words['ppt/embeddings/'+n];for(const k in cells)cells[k]=cells[k][0]?own[Number(cells[k][1])]:cells[k][1]}
 return out;
};
// data は PPTX の中身、pages はページ数。返すのは、スライドごとの文字とグラフ。
async function check(tab,data,pages){
 const files=unzip(data),texts=[];
 for(const [name,b] of files){if(/\.(xml|rels)$/.test(name))texts.push([name,b.toString('utf8')]);if(name.endsWith('.xlsx'))for(const [n,x] of unzip(b))texts.push([`${name}#${n}`,x.toString('utf8')])}
 const r=await tab.evaluate(readAll,texts),names=new Set(files.keys());
 // 部品のつながり。指す先があり、どこからも使われない部品がなく、種類が決まっている。
 const parts=[['',names,n=>n]];for(const n of names)if(n.endsWith('.xlsx'))parts.push([n+'#',new Set(unzip(files.get(n)).keys())]);
 for(const [root,own] of parts){
  const seen=new Set(['[Content_Types].xml']);
  for(const n of own)if(n.endsWith('.rels')){
   seen.add(n);const home=n.replace(/_rels\/[^/]*$/,''),from=home+n.split('/').pop().replace(/\.rels$/,''),list=r.rels[root+n],ids=list.map(x=>x[0]);assert.equal(new Set(ids).size,ids.length,n);if(from)assert.ok(own.has(from)||n==='_rels/.rels',from);
   for(const [,target,mode] of list){assert.equal(mode,null,`外部への参照 ${target}`);const at=new URL(target,'http://x/'+home).pathname.slice(1);assert.ok(own.has(decodeURIComponent(at)),`${n} → ${at}`);seen.add(at)}
   if(from&&r.ids[root+from])for(const id of r.ids[root+from])assert.ok(ids.includes(id),`${from} ${id}`);
  }
  for(const n of own)assert.ok(seen.has(n),`使われない部品 ${root}${n}`);
 }
 for(const n of names)if(n!=='[Content_Types].xml')assert.ok(r.types.part.includes('/'+n)||r.types.ext.includes(n.split('.').pop())&&!/^(ppt|docProps)\/.*\.xml$/.test(n),`種類がない ${n}`);
 for(const p of r.types.part)assert.ok(names.has(p.slice(1)),p);
 // グラフの表示用の数値と、埋め込んだ表が同じ。
 for(const [n,c] of Object.entries(r.charts)){
  const sheet=r.books[`Microsoft_Excel_Sheet${n.match(/\d+/)[0]}.xlsx`];assert.ok(sheet,n);assert.deepEqual([...new Set(c.axes[0])].sort(),[...new Set(c.axes[1])].sort(),`${n} 軸`);
  for(const {f,values} of c.refs){const m=f.match(/^Sheet1!\$([A-Z]+)\$(\d+)(?::\$([A-Z]+)\$(\d+))?$/);assert.ok(m,f);const from=Number(m[2]),to=Number(m[4]??m[2]);assert.equal(values.length,to-from+1,`${n} ${f}`);values.forEach((v,i)=>{const cell=sheet[m[1]+(from+i)]??null;assert.equal(v,cell===''?v:cell,`${n} ${f} ${i}`)})}
 }
 const slides=Array.from({length:pages},(_,i)=>{
  const s=r.slides[`slide${i+1}.xml`];assert.ok(s,`スライド ${i+1}`);assert.equal(new Set(s.ids).size,s.ids.length,`${i+1} 番号の重なり`);assert.equal(s.titles,1,`${i+1} 題名`);assert.ok(s.title.trim(),`${i+1} 題名が空`);assert.ok(s.boxes);for(const p of s.pics)assert.ok(p.alt,`${i+1} 画像の説明`);for(const a of s.alts)assert.ok(a,`${i+1} 表とグラフの説明`);
  const charts=r.rels[`ppt/slides/_rels/slide${i+1}.xml.rels`].filter(x=>x[1].includes('/charts/')).map(x=>r.charts[x[1].split('/').pop()]);
  return {...s,charts};
 });
 assert.equal(Object.keys(r.slides).length,pages);
 // 付属情報。このPCの利用者名やフォルダー名が入っていない。
 const core=files.get('docProps/core.xml').toString('utf8');assert.ok(core.includes('<dc:creator>Simple PDF Maker AI</dc:creator>'));assert.ok(!/dcterms:created|dcterms:modified/.test(core));
 const user=require('node:os').userInfo().username;for(const [n,s] of texts){assert.ok(!/[A-Z]:\\|\/Users\/|\/home\//.test(s),n);if(user.length>3)assert.ok(!s.toLowerCase().includes(user.toLowerCase()),n)}
 return {files,slides,raw:texts};
}
// 印刷用に作った紙面の文字を、ページごと、部品ごとに読む。グラフとして書き出したものは、別に返す。
const printed=tab=>tab.evaluate(()=>{window.print=()=>{};document.querySelector('#print').click();return [...document.querySelectorAll('#printer .paper')].map(p=>({all:p.textContent,photos:p.querySelectorAll('img,image').length,pieces:[...p.querySelectorAll('svg text')].map(t=>t.textContent)}))});
// 紙面の文字が、1つも足りず、余りもしないこと。グラフの目盛りと数値は、グラフ側が描くので、数値だけの文字は除いて比べる。
function sameText(slide,paper,where){
 let n=0;const own=slide.texts.map(t=>{n=t.mark.startsWith('#')?Math.max(n+1,Number(t.mark.slice(1))):0;return (n?n+'.':t.mark)+t.text}).join('');
 if(!slide.charts.length){assert.equal(letters(own),letters(paper.all),where);return}
 const known=new Set([...slide.charts.flatMap(c=>[...c.texts,...c.series.flatMap(s=>[s.name??'',...s.cats.map(x=>x??''),...(s.x??[])])])].map(plain)),text=plain(own);
 for(const t of paper.pieces){const s=plain(t);if(!s||text.includes(s)||known.has(s)||/^[−+-]?[\d,.]+%?$/.test(s)||[...known].some(k=>k.startsWith(s.replace(/…$/,''))&&s.endsWith('…')))continue;assert.fail(`${where} 「${t}」がない`)}
}
module.exports={unzip,check,printed,sameText,plain,letters};
