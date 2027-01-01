// 見本の入力から、画面に読み込ませる1ページを作る。画像は番号なので、ページの画像の番号（ref）に直す。
const T=require('../public/types.js');
const samples=require('./type-samples.json');
module.exports=(id,src)=>{
 const s=samples[id],type=T.find(id),fields=T.layers(type)[2].fields,content={};
 for(const f of fields){
  const v=s.content[f.key];if(v===undefined)continue;
  const photos=f.type==='rows'?f.columns.filter(c=>c.type==='image').map(c=>c.key):[];
  content[f.key]=f.type==='image'?'img-'+v:photos.length?v.map(r=>Object.fromEntries(Object.entries(r).map(([k,x])=>[k,photos.includes(k)?'img-'+x:x]))):v;
 }
 return {title:type.label,background:'#ffffff',tone:'bg',slideType:id,blocks:Array.from({length:s.images},(_,i)=>({type:'image',x:80,y:90+i*100,w:150,h:100,src,ref:`img-${i+1}`})),
  input:{common:s.common,...(Object.keys(s.group).length?{group:{[type.group]:s.group}}:{}),content:{[id]:content}}};
};
