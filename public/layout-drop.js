// 「飾りの図形を外して並べ直す」ために、外してよい飾りと、残す図形を見分ける（docs/13-layouts.md の11章）。
// layouts.js から使う。画面には依存しない。決められない図形は、飾りとは見なさない。
(function(root){
  "use strict";
  const node=typeof module!=="undefined";
  const D=node?require('./design.js'):root.PdfDesign,T=node?require('./theme.js'):root.PdfTheme,A=node?require('./arrange.js'):root.PdfArrange,P=node?require('./parts.js'):root.PdfParts;
  // NEAR は、描いた線や矢印が、図形につながっていると見なす近さ。EDGE は、紙面の端に付いていると見なす近さ。SLACK は、文字が図形の中に収まっていると見なす余裕。
  const NEAR=24,EDGE=4,SLACK=6,FULL=.9,THIN=12,MANY=3,BOX=['x','y','w','h'];
  const boxOf=b=>Object.fromEntries(BOX.map(k=>[k,b[k]]));
  // drew は、AIが図形を置いた場所。false なら、AIが置いたものではない。今の場所と違えば、利用者が直したもの。以前の資料にはない。
  const handled=b=>b.drew===false||Boolean(b.drew)&&BOX.some(k=>Math.abs(b[k]-b.drew[k])>.5);
  const draw=(b,mine=false)=>{b.drew=mine?false:boxOf(b);return b};
  // 色、見た目、固定、角度、グループを決めてあるものと、配色の名前のないもの（取り込んだ図形）も、利用者のものとして残す。
  const owned=b=>handled(b)||Boolean(b.own||b.look||b.pin||b.angle||b.group||!b.fillTone);

  // 文字の字がある所。高さは、行の数から見積もる。
  const ink=b=>{const q=D.inkBox(b);if(b.type!=='text'||b.angle)return q;const lines=b.text.split('\n').reduce((n,l)=>n+Math.max(1,Math.ceil(T.textWidth(l,b.font)/Math.max(b.font,b.w-10-b.font*.6))),0);return {...q,h:Math.min(b.h,lines*b.font*1.7+14)}};
  const meets=(a,b,near=-2)=>a.x<b.x+b.w+near&&b.x<a.x+a.w+near&&a.y<b.y+b.h+near&&b.y<a.y+a.h+near;
  const inside=(a,b,slack=SLACK)=>a.x>=b.x-slack&&a.y>=b.y-slack&&a.x+a.w<=b.x+b.w+slack&&a.y+a.h<=b.y+b.h+slack;

  // 図形を4つに分ける。返すのは [{b, kind, why}]。kind は drop（外してよい飾り）、own（利用者のもの）、keep（中身の一部）、unsure（決められない）。
  // role は役割、heads は題と章の番号のブロック、mine はアプリが足した帯や面か（ここでは扱わない）。
  function sort(doc,p,{role,heads,mine}){
    const {width:W,height:H}=doc,all=P.visible(p.blocks.filter(b=>!b.note)),shapes=all.filter(b=>b.type==='shape'&&!mine(b)),others=all.filter(b=>b.type!=='shape'&&!mine(b)&&(b.type!=='text'||b.text.trim())),area=new Map(all.map(b=>[b,ink(b)])),at=b=>all.indexOf(b),open=role!=='body';
    const full=s=>s.w>=W*FULL&&s.h>=H*FULL,line=s=>Math.min(s.w,s.h)<=THIN&&Math.max(s.w,s.h)>=Math.min(s.w,s.h)*6,edge=s=>s.x<=EDGE||s.y<=EDGE||s.x+s.w>=W-EDGE||s.y+s.h>=H-EDGE,span=s=>s.w>=W*FULL||s.h>=H*FULL;
    const held=s=>others.filter(b=>b.type!=='ink'&&at(b)>at(s)&&inside(area.get(b),s)),near=(a,b)=>Math.abs(a-b)<=4;
    // 何も載っておらず、端にも付いていない図形が、同じ幅か高さで3つ以上並んでいれば、図形で描いたグラフ、表、時間の軸かもしれない。
    const bare=shapes.filter(s=>!full(s)&&!edge(s)&&!held(s).length),row=s=>['w','h'].some(k=>bare.filter(o=>near(o[k],s[k])).length>=MANY);
    const judge=s=>{
      if(owned(s))return ['own','自分で置いたか、手で直した図形'];
      if(!full(s)&&others.some(b=>b.type==='ink'&&meets(area.get(b),s,NEAR)))return ['keep','線や矢印とつながっている図形'];
      const on=held(s),covers=others.some(b=>b.type!=='ink'&&b.type!=='image'&&at(b)<at(s)&&meets(area.get(b),s));
      // 透けるかもしれない画像（白いロゴなど）は、下の色がないと見えなくなることがある。
      if(on.some(b=>b.type==='image'&&!b.src.startsWith('data:image/jpeg')))return ['unsure','画像の下に敷いた図形'];
      if(covers)return ['unsure','文字や図の上に重ねた図形'];
      if(full(s))return ['drop'];
      if(on.some(b=>b.type!=='text'))return ['unsure','画像、表、図の下に敷いた図形'];
      // 題か章の番号の下の面と、紙面の端から端までの帯は飾り。中身のページでは、見出しだけが載った、端から端までの帯だけを飾りと見なす。
      if(on.length)return (open?on.some(b=>heads.includes(b))||span(s)&&edge(s):on.every(b=>heads.includes(b))&&span(s)&&edge(s))?['drop']:['keep','文字の入った図形'];
      if(bare.includes(s)&&row(s))return ['unsure','同じ幅か高さで並んだ図形'];
      return open||line(s)||edge(s)?['drop']:['unsure','文字の入っていない図形'];
    };
    const list=shapes.map(b=>{const [kind,why='']=judge(b);return {b,kind,why,texts:held(b).filter(t=>t.type==='text')}});
    // 残す図形の中にある線などは、その図形の一部。
    for(const s of list)if(s.kind==='drop'){const home=list.find(o=>o.kind!=='drop'&&!full(o.b)&&inside(s.b,o.b,0));if(home){s.kind=home.kind;s.why=home.why}}
    return list;
  }

  // 外す前に、その図形の上にあったもの。中心ではなく、少しでも重なっていれば数える。
  const above=(blocks,b,gone)=>gone.filter(s=>blocks.indexOf(s)<blocks.indexOf(b)&&meets(ink(b),s));
  // 図形を外して並べた後の文字が読めるか。読めない文字は、配色の中の濃い方か薄い方に変える。自分で選んだ色は変えず、理由を返す。
  function legible(doc,p,before,gone,tone){
    const shown=P.visible(p.blocks.filter(b=>!b.note)),hard=b=>D.hardToRead(doc,p,shown,b);
    for(const b of shown){
      const was=before.find(o=>o.id===b.id);if(!was)continue;const lay=above(before,was,gone);
      if(b.type==='text'&&hard(b)&&b.colorTone&&!b.own?.color){b.colorTone=tone;D.apply({...doc,pages:[...doc.pages]})}
      if(['text','part'].includes(b.type)&&(lay.length||was.color!==b.color)&&hard(b))return {b,why:'color'};
      if(!lay.length)continue;const under=D.under(shown,b);
      if(b.type==='text'&&under?.type==='image')return {b,why:'photo'};
      if(b.type==='ink'){const on=under?D.faceOf(under):p.background,old=D.faceOf(lay.at(-1));if(on&&old&&T.contrast(b.color,on)<3&&T.contrast(b.color,old)>=T.contrast(b.color,on))return {b,why:'color'}}
    }
    return null;
  }
  const exports={sort,legible,draw,owned,handled,ink,meets};
  if(node)module.exports=exports;else root.PdfLayoutDrop=exports;
})(globalThis);
