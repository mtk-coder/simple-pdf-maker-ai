// AIへ渡す内容の組み立てと、返答を完成物へ変える処理。画面には依存しない。
(function(root){
  "use strict";
  const node=typeof module!=="undefined";
  const D=node?require('./design.js'):root.PdfDesign,M=node?require('./model.js'):root.PdfModel;
  const MAX_BLOCKS=400;
  const finished=p=>p.blocks.filter(b=>!b.note), pending=p=>p.blocks.filter(b=>b.note&&!b.done);
  const assets=p=>p.blocks.filter(b=>!b.note&&['image','ink'].includes(b.type));
  const hasWork=p=>finished(p).length>0||pending(p).length>0;
  const box=b=>({x:Math.round(b.x),y:Math.round(b.y),w:Math.round(b.w),h:Math.round(b.h)});

  function describeDesign(design){
    const t=D.templates[design.template];
    return {template:t.label,guide:t.guide,colors:t.colors,font:D.fonts[design.font].label,lineHeight:D.lineHeight(design),
      fontSizes:Object.fromEntries(Object.keys(D.roles).map(r=>[r,D.fontSize(design,r)]))};
  }
  function describeNote(b){
    if(b.type==='text')return {kind:'text',...box(b),text:b.text};
    if(b.type==='shape')return {kind:'shape',...box(b),shape:b.shape};
    const step=Math.max(1,Math.ceil(b.points.length/40));
    return {kind:'pen',...box(b),points:b.points.filter((_,i)=>i%step===0||i===b.points.length-1).map(([x,y])=>[Math.round(b.x+x*b.w),Math.round(b.y+y*b.h)])};
  }
  function request(doc,index,mode){
    const p=doc.pages[index],kept=assets(p);
    return {mode,documentTitle:doc.title,outline:doc.pages.map(q=>q.title),page:index+1,width:doc.width,height:doc.height,
      design:describeDesign(doc.design),assetCount:kept.length,notes:pending(p).map(describeNote),
      blocks:finished(p).map(b=>{
        if(b.type==='text')return {type:'text',...box(b),text:b.text,bold:b.bold,...(b.role?{role:b.role}:{fontSize:b.font})};
        if(b.type==='shape')return {type:'shape',...box(b),shape:b.shape,fill:b.fillTone??b.fill};
        return {type:'asset',...box(b),asset:kept.indexOf(b)+1,kind:b.type==='image'?'画像':'手描き'};
      })};
  }

  // 文字の下にある面の色を調べ、読めない組み合わせを直す。
  function readable(blocks,text){
    if(text.fillTone)return text.fillTone==='accent';
    const cx=text.x+text.w/2,cy=text.y+text.h/2;
    const under=blocks.slice(0,blocks.indexOf(text)).filter(b=>b.fillTone&&b.x<=cx&&b.x+b.w>=cx&&b.y<=cy&&b.y+b.h>=cy).at(-1);
    return under?.fillTone==='accent';
  }
  function convert(result,doc,index){
    const p=doc.pages[index],kept=assets(p),used=new Set(),blocks=[];
    for(const s of Array.isArray(result?.blocks)?result.blocks:[]){
      if(!s||!['x','y','w','h'].every(k=>Number.isFinite(s[k])))continue;
      const x=M.clamp(Math.round(s.x),0,doc.width-8),y=M.clamp(Math.round(s.y),0,doc.height-8);
      const at={x,y,w:M.clamp(Math.round(s.w),8,doc.width-x),h:M.clamp(Math.round(s.h),8,doc.height-y)};
      const fillTone=['bg','surface','accent'].includes(s.fill)?s.fill:null;
      if(s.type==='asset'){
        const original=kept[s.asset-1];
        if(!original||used.has(original))continue;
        used.add(original);blocks.push({...M.copy(original),...at,id:M.id()});
      }else if(s.type==='shape'&&fillTone){
        blocks.push({id:M.id(),type:'shape',...at,shape:['rect','round','ellipse'].includes(s.shape)?s.shape:'rect',fill:'#ffffff',fillTone});
      }else if(s.type==='text'&&typeof s.text==='string'&&s.text.trim()){
        const b={id:M.id(),type:'text',...at,text:s.text.trim().slice(0,16000),font:24,color:'#1e2230',fill:'transparent',bold:s.bold===true,
          role:Object.hasOwn(D.roles,s.role)?s.role:'body',colorTone:['text','muted','accent','onAccent'].includes(s.color)?s.color:'text'};
        if(fillTone)b.fillTone=fillTone;
        blocks.push(b);
      }
    }
    if(!blocks.some(b=>b.type!=='shape'))throw new Error('AIの返答に紙面の内容がありませんでした。');
    for(const b of blocks)if(b.type==='text'){
      const onAccent=readable(blocks,b);
      if(onAccent)b.colorTone='onAccent';else if(b.colorTone==='onAccent')b.colorTone='text';
    }
    return {blocks,dropped:kept.length-used.size};
  }

  // 枠からあふれる文字の分だけ枠を広げ、下の要素を下げる。ページに収まらなければ元の配置を返す。
  function reflow(blocks,needed,pageHeight){
    const out=blocks.map(b=>({...b}));
    const order=out.filter(b=>b.type==='text').sort((a,b)=>a.y-b.y),done=new Set();
    for(const first of order){
      if(done.has(first))continue;
      const row=order.filter(b=>!done.has(b)&&Math.abs(b.y-first.y)<=4);
      row.forEach(b=>done.add(b));
      const grow=row.map(b=>[b,Math.ceil((needed.get(b.id)??0)-b.h)]).filter(([,d])=>d>0);
      if(!grow.length)continue;
      const d=Math.max(...grow.map(([,v])=>v)),top=Math.min(...grow.map(([b])=>b.y)),bottom=Math.min(...grow.map(([b])=>b.y+b.h));
      const grown=new Map(grow);
      for(const b of out){
        if(grown.has(b))b.h+=grown.get(b);
        else if(b.y>=bottom-1)b.y+=d;
        else if(b.type==='shape'&&b.y<=top&&b.y+b.h>=bottom-1)b.h=b.h>=pageHeight*.9?b.h:b.h+d;
      }
    }
    return out.some(b=>b.y+b.h>pageHeight)?blocks:out;
  }

  // 結果を反映する。生成前の内容を before に残し、使った指示は反映済みにする。
  function commit(p,blocks){
    const notes=p.blocks.filter(b=>b.note);
    p.before={title:p.title,background:p.background,blocks:M.copy(p.blocks),...(p.tone?{tone:p.tone}:{})};
    const room=Math.max(0,MAX_BLOCKS-blocks.length);
    p.blocks=[...blocks,...(room?notes.slice(-room):[]).map(b=>({...b,done:true}))];
    p.tone='bg';
  }
  function revert(p){
    const {background,blocks,tone}=p.before;
    Object.assign(p,{background,blocks});
    if(tone)p.tone=tone;else delete p.tone;
    delete p.before;
  }
  const exports={finished,pending,hasWork,request,convert,reflow,commit,revert};
  if(node)module.exports=exports;else root.PdfGeneration=exports;
})(globalThis);
