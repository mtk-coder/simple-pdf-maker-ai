// 枠の図（SWOT、3C、4P、5フォース、バリューチェーン、ビジネスモデル図、2×2、ポジショニングマップ）の位置を計算する。
// 画面にも色にも依存しない。描くのは parts.js の sceneEl にまかせる。区画の並びは slide-types.json の frames にあり、Python も同じものを読む。
(function(root){
  "use strict";
  const make=({textWidth,lineOf,words,fold,framed,fitted,spread,frames})=>{
    const PAD=12,GAP=10;
    const sum=a=>a.reduce((x,y)=>x+y,0);
    // 名前。利用者が直していなければ、資料の言葉に合う既定の名前。2×2の「左上」などは、場所を表すだけなので描かない。
    const nameOf=(data,i)=>data.cells[i].head??(data.form==='matrix'?'':data.lang==='en'?frames[data.form].en:frames[data.form].heads)[i];
    // 改行で分けた文は、点を付けて並べる。
    function bullets(text,size,width){
      const parts=(text??'').split('\n').map(s=>s.replace(/^\s*[・\-*•]\s*/,'').trim()).filter(Boolean),many=parts.length>1;
      return parts.flatMap(s=>fold(s,size,Math.max(size,width-(many?size:0))).map((t,i)=>({text:t,x:many?size:0,dot:many&&i===0})));
    }
    // 狭いときは、縦に積む別の並びを使う。
    function planOf(form,width,sizes){
      const f=frames[form],least=p=>Math.min(...p.cells.filter(c=>c[4]!=='row').map(c=>{const gap=p.gap??GAP,each=(width-gap*(p.columns-1))/p.columns;return each*(c[2]??1)+gap*((c[2]??1)-1)}));
      return f.narrow&&least(f)<sizes.h4*7+PAD*2?f.narrow:f;
    }
    function cells(data,width,height,sizes){
      const plan=planOf(data.form,width,sizes),gap=plan.gap??GAP,each=(width-gap*(plan.columns-1))/plan.columns,big=lineOf(sizes.h4),small=lineOf(sizes.h5),rows=Math.max(...plan.cells.map(c=>c[1]+(c[3]??1))),captions=plan.captions??{},t=words(data);
      const all=data.cells.map((cell,i)=>{
        const [c,r,cs=1,rs=1,look]=plan.cells[i],w=each*cs+gap*(cs-1),notch=look==='arrow'?12:0,inner=w-PAD*2-notch,side=look==='row'&&cell.body?Math.min(inner*.3,sizes.h4*9):0;
        const name=nameOf(data,i),head=name?fold(name,sizes.h4,Math.max(sizes.h4,side||inner)):[],body=bullets(cell.body,sizes.h4,side?inner-side-14:inner);
        return {i,c,r,rs,w,look,side,head,body,notch,need:PAD*2+(side?Math.max(head.length,body.length)*big:head.length*big+(body.length?(head.length?4:0)+body.length*big:0))};
      });
      const tall=Array.from({length:rows},(_,r)=>Math.max(big+PAD*2,...all.filter(a=>a.r===r&&a.rs===1).map(a=>a.need)));
      for(const a of all.filter(a=>a.rs>1)){const lack=a.need-sum(tall.slice(a.r,a.r+a.rs))-gap*(a.rs-1);if(lack>0)for(let r=a.r;r<a.r+a.rs;r++)tall[r]+=lack/a.rs}
      const room=Object.keys(captions).length*(small+2),base=sum(tall),grow=Math.max(1,Math.min(1.6,(height-room-gap*(rows-1))/base)),tops=[],out={shapes:[],texts:[]};let y=0;
      tall.forEach((h,r)=>{if(captions[r]){out.texts.push({x:0,y:y+small/2,text:t[captions[r]],size:sizes.h5,bold:true,tone:'muted',anchor:'start'});y+=small+2}tops.push(y);y+=h*grow+(r<rows-1?gap:0)});
      for(const a of all){
        const x=a.c*(each+gap),top=tops[a.r],h=tops[a.r+a.rs-1]+tall[a.r+a.rs-1]*grow-top,on=a.look==='center',left=x+PAD+(a.look==='arrow'&&a.c?a.notch:0);
        const tip=a.w+(a.c<plan.columns-1?6:0);if(a.look==='arrow')out.shapes.push({kind:'chevron',tone:'surface',cell:a.i,x,y:top,w:tip,h,d:`M0 0H${tip-12}L${tip} ${h/2}L${tip-12} ${h}H0${a.c?`L12 ${h/2}`:''}Z`});
        else out.shapes.push({kind:'box',tone:on?'mark':'surface',cell:a.i,x,y:top,w:a.w,h});
        const ink=on?'onMark':undefined,start=a.side?top+(h-a.need)/2+PAD:top+PAD;
        a.head.forEach((text,k)=>out.texts.push({x:left,y:start+big*(k+.5),text,size:sizes.h4,bold:true,tone:ink,anchor:'start',cell:a.i,role:'head'}));
        const bx=a.side?left+a.side+14:left,by=a.side?start:start+a.head.length*big+(a.head.length?4:0);
        a.body.forEach((b,k)=>{if(b.dot)out.texts.push({x:bx,y:by+big*(k+.5),text:'・',size:sizes.h4,tone:ink,anchor:'start',cell:a.i,role:'dot'});out.texts.push({x:bx+b.x,y:by+big*(k+.5),text:b.text,size:sizes.h4,tone:ink,anchor:'start',cell:a.i,role:'body'})});
      }
      // 5フォース。周りの箱から、中央へ矢印を引く。
      if(plan.arrows){
        const box=i=>out.shapes.find(s=>s.cell===i),center=box(0);
        for(const i of [1,2,3,4]){
          const a=box(i),across=a.y<center.y+center.h&&a.y+a.h>center.y,cx=center.x+center.w/2,cy=Math.max(a.y,center.y)+Math.min(a.h,center.h)/2;
          const points=across?(a.x<center.x?[[a.x+a.w+3,cy],[center.x-3,cy]]:[[a.x-3,cy],[center.x+center.w+3,cy]]):(a.y<center.y?[[cx,a.y+a.h+3],[cx,center.y-3]]:[[cx,a.y-3],[cx,center.y+center.h+3]]);
          out.shapes.push({kind:'line',points,arrow:true,tone:'accent'});
        }
      }
      return {...out,needed:y,fits:all.every(a=>a.w-PAD*2-a.notch>=sizes.h4*2),rows};
    }
    // 2本の軸の名前。縦は上に、横は右下に書き、矢印で大きくなる向きを示す。
    function axes(data,width,sizes){
      const t=words(data),line=lineOf(sizes.h5),names=[data.yAxis?`↑ ${data.yAxis}`:'',data.xAxis?`${data.xAxis} →`:''].map(s=>s?fold(s,sizes.h5,width):[]);
      return {top:names[0].length*line+(names[0].length?4:0),foot:names[1].length*line+(names[1].length?4:0),texts:y=>[...names[0].map((text,i)=>({x:0,y:line*(i+.5),text,size:sizes.h5,bold:true,anchor:'start',axis:'y'})),...names[1].map((text,i)=>({x:width,y:y+4+line*(i+.5),text,size:sizes.h5,bold:true,anchor:'end',axis:'x'}))]};
    }
    const down=(l,d)=>({...l,shapes:l.shapes.map(s=>({...s,...(s.y===undefined?{}:{y:s.y+d}),...(s.points?{points:s.points.map(([x,y])=>[x,y+d])}:{})})),texts:l.texts.map(s=>({...s,y:s.y+d}))});
    function matrix(data,width,height,sizes){
      const a=axes(data,width,sizes),l=down(cells(data,width,height-a.top-a.foot,sizes),a.top),bottom=a.top+l.needed;
      return {...l,texts:[...l.texts,...a.texts(bottom)],needed:bottom+a.foot};
    }
    // ポジショニングマップ。数値は目盛りの中の位置に、順序だけのときは等間隔に置く。
    function map(data,width,height,sizes){
      const t=words(data),a=axes(data,width,sizes),line=lineOf(sizes.h5),ordinal=data.ordinal??[],notes=ordinal.length?fold(t.order(ordinal.map(k=>t[k==='x'?'horizontal':'vertical'])),sizes.h5,width):[],ends=line+4;
      const scales=['x','y'].map(k=>{const v=data.points.map(p=>p[k]),min=Math.min(...v),max=Math.max(...v);return ordinal.includes(k)?{min:min-.5,max:max+.5,rank:true}:fitted(v,4)}),[sx,sy]=scales;
      const show=n=>n.toLocaleString('ja-JP',{maximumFractionDigits:12}),left=sy.rank?0:Math.max(textWidth(show(sy.min),sizes.h5),textWidth(show(sy.max),sizes.h5))+8,under=sx.rank?0:ends,foot=under+a.foot+(notes.length?notes.length*line+6:0),w=Math.max(80,width-left),h=Math.max(220,height-a.top-foot),edge=14;
      const at=p=>[left+edge+(p.x-sx.min)/(sx.max-sx.min||1)*(w-edge*2),a.top+edge+(sy.max-p.y)/(sy.max-sy.min||1)*(h-edge*2)];
      const points=data.points.map((p,i)=>{const [x,y]=at(p);return {...p,i,x,y,r:data.own===i?9:6}}),shapes=[{kind:'band',tone:'surface',x:left,y:a.top,w,h}],texts=[];
      const mid=[left+w/2,a.top+h/2];shapes.push({kind:'line',tone:'muted',faint:true,points:[[mid[0],a.top],[mid[0],a.top+h]]},{kind:'line',tone:'muted',faint:true,points:[[left,mid[1]],[left+w,mid[1]]]});
      const order=[...points].sort((p,q)=>(q.i===data.own)-(p.i===data.own)),placed=spread(order.filter(p=>p.head?.trim()).map(p=>({x:p.x,y:p.y,r:p.r,text:p.head,size:sizes.h4,bold:p.i===data.own,category:p.i})),points,[],{x0:left+4,x1:left+w-4,y0:a.top+4,y1:a.top+h-4});
      for(const s of placed.leaders)shapes.push({kind:'line',tone:'muted',points:s.points});
      for(const p of points)shapes.push({kind:'dot',tone:p.i===data.own?'mark':'accent',x:p.x,y:p.y,r:p.r,point:p.i});
      if(!sy.rank)texts.push({x:left-6,y:at({x:0,y:sy.max})[1],text:show(sy.max),size:sizes.h5,tone:'muted',anchor:'end'},{x:left-6,y:at({x:0,y:sy.min})[1],text:show(sy.min),size:sizes.h5,tone:'muted',anchor:'end'});
      const bottom=a.top+h;
      if(!sx.rank)texts.push({x:left,y:bottom+2+line/2,text:show(sx.min),size:sizes.h5,tone:'muted',anchor:'start'},{x:left+w,y:bottom+2+line/2,text:show(sx.max),size:sizes.h5,tone:'muted',anchor:'end'});
      const under2=bottom+under,last=under2+a.foot,lost=placed.lost.length?fold(t.lost(placed.lost.length),sizes.h5,width):[];
      [...notes,...lost].forEach((text,i)=>texts.push({x:0,y:last+6+line*(i+.5),text,size:sizes.h5,tone:'muted',anchor:'start'}));
      return {shapes,texts:[...texts,...placed.texts.map(s=>({...s,point:s.category,halo:true})),...a.texts(under2)],needed:last+(notes.length+lost.length?6+(notes.length+lost.length)*line:0),fits:w>=160,points,lost:placed.lost.length};
    }
    const frame=(data,width,height,sizes)=>framed(data,width,height,sizes,room=>({map,matrix}[data.form]??cells)(data,width,room,sizes));
    return {frame,nameOf,bullets};
  };
  if(typeof module!=="undefined")module.exports=make;else root.PdfFrames=make;
})(globalThis);
