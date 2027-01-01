// 折れ線、面、積み上げ棒、複合、円、ドーナツの配置を計算する。画面にも色にも依存しない。
// 計算の道具（kit）は parts.js から受け取り、描くのも parts.js の chartEl にまかせる。
(function(root){
  "use strict";
  const analytics=typeof module!=="undefined"?require('./analytics.js'):root.PdfAnalytics,volumes=typeof module!=="undefined"?require('./volumes.js'):root.PdfVolumes;
  const make=({wrap,textWidth,scale,lineOf,words,formatNumber,head})=>{
    const sum=a=>a.reduce((x,y)=>x+y,0),round1=v=>Math.round(v*10)/10;
    const overlaps=(a,b)=>a.x0<b.x1&&b.x0<a.x1&&a.y0<b.y1&&b.y0<a.y1;
    const boxOf=t=>{const w=textWidth(t.text,t.size),x=t.anchor==='middle'?t.x-w/2:t.anchor==='end'?t.x-w:t.x;return {x0:x,x1:x+w,y0:t.y-t.size*.55,y1:t.y+t.size*.55}};

    // ---- 値の計算 ----
    // 積み上げ。分類ごとに、正の値は0から上、負の値は0から下へ積む。share は、ある値の合計に対する割合（%）。
    function stacks({series,categories},share){
      return categories.map((_,j)=>{
        const values=series.map(s=>s.values[j]),known=values.filter(v=>v!==null),total=sum(known);let up=0,down=0;
        const parts=values.map(v=>{
          if(v===null||(share&&!total))return null;
          const n=share?v/total*100:v,from=n<0?down:up,to=from+n;if(n<0)down=to;else up=to;
          return {value:n,from,to};
        });
        return {parts,total:known.length?total:null,up,down,partial:known.length>0&&known.length<values.length};
      });
    }
    // 円の区切り。角度は12時の位置から時計回り。6つを超えたら、大きい5つを残し、ほかを「その他」にまとめる。
    function slices(data){
      const all=data.categories.map((name,i)=>({name,value:data.series[0].values[i],index:i,color:i})),known=all.filter(s=>s.value!==null),empty=all.filter(s=>s.value===null),total=sum(known.map(s=>s.value));
      let shown=known,folded=[];
      if(known.length>6){
        const keep=new Set([...known].sort((a,b)=>b.value-a.value||a.index-b.index).slice(0,5));
        folded=known.filter(s=>!keep.has(s));shown=[...known.filter(s=>keep.has(s)),{name:words(data).other,value:sum(folded.map(s=>s.value)),index:-1,color:-1}];
      }
      shown.forEach((s,i)=>{if(s.index>=0)s.color=i});
      let at=0;const out=shown.map(s=>{const angle=s.value/total*360,slice={...s,from:at,to:at+angle,percent:round1(s.value/total*100)};at+=angle;return slice});
      return {total,slices:out,folded,empty};
    }
    // 横棒の順位。大きい順に並べ、同じ値は同じ順位にする。値のない項目は最後に置く。
    function ranked(data){
      const first=data.series[0].values,order=first.map((v,i)=>i).sort((a,b)=>(first[a]===null)-(first[b]===null)||first[b]-first[a]||a-b),known=first.filter(v=>v!==null).length;
      const shown=order.slice(0,data.top??order.length),rank=i=>first[i]===null?'':`${1+first.filter(v=>v!==null&&v>first[i]).length}. `;
      return {...data,categories:shown.map(i=>rank(i)+data.categories[i]),series:data.series.map(s=>({...s,values:shown.map(i=>s.values[i])})),emphasis:data.emphasis.map(i=>shown.indexOf(i)).filter(i=>i>=0),
        notes:shown.length<order.length?[words(data).top(shown.length,order.length)]:[],known};
    }
    // 0を含めない、きりのよい目盛り。
    function fitted(values,count){
      const min=Math.min(...values),max=Math.max(...values);if(min===max)return scale(values,count);
      const raw=(max-min)/count,power=10**Math.floor(Math.log10(raw)),step=[1,2,2.5,5,10].map(m=>m*power).find(s=>s>=raw*(1-1e-9));
      let from=Math.floor(min/step+1e-9),to=Math.ceil(max/step-1e-9);if(from*step===min&&min!==0)from--;
      const clean=v=>Number(v.toPrecision(12))+0;
      return {min:clean(from*step),max:clean(to*step),ticks:Array.from({length:to-from+1},(_,i)=>clean((from+i)*step))};
    }
    // 左右の軸の目盛りの線がそろうように、0の上下の段数を同じにする。
    function paired(a,b){
      const step=s=>s.ticks[1]-s.ticks[0],below=s=>Math.round(-s.min/step(s)),above=s=>Math.round(s.max/step(s)),down=Math.max(below(a),below(b)),up=Math.max(above(a),above(b)),clean=v=>Number(v.toPrecision(12))+0;
      return [a,b].map(s=>({min:clean(-down*step(s)),max:clean(up*step(s)),ticks:Array.from({length:down+up+1},(_,i)=>clean((i-down)*step(s)))}));
    }

    // ---- 縦向きのグラフの枠 ----
    function frame(data,width,height,sizes,top,left,right,thin){
      const small=sizes.h5,line=lineOf(small),widest=a=>Math.max(...a.scale.ticks.map(t=>textWidth(a.format(t),small))),x=widest(left)+8,end=right?widest(right)+8:0,n=data.categories.length;
      const w=Math.max(40,width-x-end),slot=w/n,longest=Math.max(...data.categories.map(c=>textWidth(c,small)));
      // 時期の順に並ぶグラフでは、名前が入りきらなければ等間隔に間引く。
      const every=thin&&longest>slot-4?Math.min(Math.max(1,Math.ceil(n/4)),Math.ceil((longest+6)/slot)):1;
      const names=data.categories.map((c,j)=>j%every&&!data.emphasis.includes(j)?[]:wrap(c,small,Math.max(small,slot*(every>1&&!data.emphasis.some(e=>e%every)?every:1)-4))),nameHeight=Math.max(...names.map(t=>t.length))*line+6;
      const y=top+line,below=left.scale.min<0?line:0,h=Math.max(80,height-y-below-nameHeight),texts=[],ticks=[];
      const at=s=>v=>y+(s.max-v)/(s.max-s.min)*h,atLeft=at(left.scale);
      left.scale.ticks.forEach((t,i)=>{
        ticks.push({value:t,base:t===0||i===0&&left.scale.min>0,x1:x,y1:atLeft(t),x2:x+w,y2:atLeft(t)});texts.push({x:x-6,y:atLeft(t),text:left.format(t),size:small,tone:'muted',anchor:'end'});
        if(right)texts.push({x:x+w+6,y:atLeft(t),text:right.format(right.scale.ticks[i]),size:small,tone:'muted',anchor:'start'});
      });
      names.forEach((t,j)=>t.forEach((text,k)=>texts.push({x:x+slot*(j+.5),y:y+h+below+4+line*(k+.5),text,size:small,anchor:'middle',bold:data.emphasis.includes(j),category:j})));
      return {plot:{x,y,w,h},slot,texts,ticks,atLeft,atRight:right&&at(right.scale),center:j=>x+slot*(j+.5),needed:Math.ceil(y+h+below+nameHeight-1e-6),fits:width-x-end>=40&&slot>=(thin?6:small+2)};
    }
    // 値のない所で切れる線。1点だけ離れた値は、丸だけになる。
    function runs(points){const out=[];let now=null;for(const p of points){if(!p){now=null;continue}if(!now)out.push(now=[]);now.push(p)}return out}
    const n2=v=>Math.round(v*100)/100,trace=points=>points.map(([x,y],i)=>`${i?'L':'M'}${n2(x)} ${n2(y)}`).join('');
    function drawLine(points,series,emphasis){
      return [...runs(points).filter(r=>r.length>1).map(r=>({kind:'line',series,d:trace(r)})),
        ...points.flatMap((p,category)=>p?[{kind:'dot',series,category,x:p[0],y:p[1],r:emphasis.includes(category)?6:4}]:[])];
    }
    // 点の上の数字。ほかの文字や点と重なるなら下に置く。1つでも置けないときは、強調した所だけを残す。
    function pointLabels(labels,emphasis,width,texts,shapes){
      const dots=shapes.filter(s=>s.kind==='dot').map(s=>({x0:s.x-s.r,x1:s.x+s.r,y0:s.y-s.r,y1:s.y+s.r}));
      const place=list=>{
        const taken=[...texts.map(boxOf),...dots],out=[];
        for(const l of list){
          const w=textWidth(l.text,l.size)/2,x=Math.max(w,Math.min(width-w,l.x));
          const at=[l.y,...(l.below?[l.below]:[])].map(y=>({...l,x,y,halo:true})).find(o=>{const box=boxOf(o);return taken.every(b=>!overlaps(box,b))});
          if(at){out.push(at);taken.push(boxOf(at))}
        }
        return out;
      };
      const all=place(labels);return all.length===labels.length?all:place(labels.filter(l=>emphasis.includes(l.category)));
    }

    // ---- 種類ごとの配置 ----
    function lines(data,width,height,sizes,digits){
      const t=words(data),f=n=>formatNumber(n,digits),small=sizes.h5,values=data.series.flatMap(s=>s.values).filter(v=>v!==null),free=data.kind==='line'&&data.fromZero===false;
      const h=head(data,width,sizes),s=free?fitted(values,5):scale(values,5),v=frame(data,width,height,sizes,h.top,{scale:s,format:f},null,true),shapes=[],points=data.series.map(s=>s.values.map((n,j)=>n===null?null:[v.center(j),v.atLeft(n)]));
      if(data.kind==='area')points.forEach((p,series)=>runs(p).filter(r=>r.length>1).forEach(r=>shapes.push({kind:'area',series,opacity:.25,d:`${trace(r)}L${n2(r.at(-1)[0])} ${n2(v.atLeft(0))}L${n2(r[0][0])} ${n2(v.atLeft(0))}Z`})));
      points.forEach((p,i)=>shapes.push(...drawLine(p,i,data.emphasis)));
      const labels=!data.showValues?[]:data.series.flatMap((s,i)=>s.values.flatMap((n,j)=>n===null?[]:[{x:v.center(j),y:points[i][j][1]-small*.6-6,below:points[i][j][1]+small*.6+6,text:f(n),size:small,anchor:'middle',bold:data.emphasis.includes(j),category:j,series:i,value:true}]));
      const notes=[...(values.length<data.series.length*data.categories.length?[t.gap]:[]),...(free&&s.min>0||free&&s.max<0?[t.offZero]:[])];
      return {...v,...h,needed:v.needed,fits:v.fits&&h.fits,axis:s,texts:[...h.texts,...v.texts,...pointLabels(labels,data.emphasis,width,v.texts,shapes)],shapes,points,notes};
    }
    function stackedArea(data,width,height,sizes,digits){
      const t=words(data),f=n=>formatNumber(n,digits),small=sizes.h5,all=stacks(data,false).map(c=>c.partial?{...c,parts:c.parts.map(()=>null),total:null}:c);
      const h=head(data,width,sizes),s=scale(all.map(c=>c.up),5),v=frame(data,width,height,sizes,h.top,{scale:s,format:f},null,true),shapes=[];
      data.series.forEach((_,series)=>runs(all.map((c,j)=>c.parts[series]&&{j,...c.parts[series]})).forEach(r=>{
        const top=r.map(p=>[v.center(p.j),v.atLeft(p.to)]),base=r.map(p=>[v.center(p.j),v.atLeft(p.from)]).reverse();
        if(r.length>1)shapes.push({kind:'area',series,opacity:.9,gap:true,d:trace([...top,...base])+'Z'});
        else shapes.push({kind:'area',series,opacity:.9,d:`M${n2(top[0][0]-3)} ${n2(top[0][1])}h6V${n2(base[0][1])}h-6Z`});
      }));
      const labels=!data.showValues?[]:all.flatMap((c,j)=>c.total===null?[]:[{x:v.center(j),y:v.atLeft(c.up)-small*.6-4,text:f(c.total),size:small,anchor:'middle',bold:data.emphasis.includes(j),category:j,value:true}]);
      return {...v,...h,needed:v.needed,fits:v.fits&&h.fits,axis:s,texts:[...h.texts,...v.texts,...pointLabels(labels,data.emphasis,width,v.texts,shapes)],shapes,stacks:all,notes:all.some(c=>c.total===null)?[t.gap]:[]};
    }
    function stackedBars(source,width,height,sizes,digits){
      const t=words(source),share=source.stack==='share',f=share?n=>round1(n)+'%':n=>formatNumber(n,digits),small=sizes.h5,line=lineOf(small),all=stacks(source,share),partial=all.some(c=>c.partial);
      const data={...source,...(share?{unit:''}:{}),categories:source.categories.map((c,j)=>all[j].partial?c+' *':c)},h=head(data,width,sizes),ends=share?[0,100]:all.flatMap(c=>[c.up,c.down]),horizontal=data.direction==='horizontal';
      const shapes=[],texts=[];let base,thick,at,hidden=false;
      const totalText=c=>c.total===null||share&&!c.total?'—':share?'':f(c.total);
      const segment=(j,i,p,cross)=>{
        // 隣との境に2の隙間を空ける。
        const a=Math.min(at(p.from),at(p.to)),size=Math.max(0,Math.abs(at(p.to)-at(p.from))-(p.from===0?0:2)),skip=p.from===0?0:horizontal===(p.value>=0)?2:0;
        const r=horizontal?{x:a+skip,y:cross,w:size,h:thick}:{x:cross,y:a+(p.from!==0&&p.value<0?2:0),w:thick,h:size};
        shapes.push({kind:'bar',series:i,category:j,value:p.value,...r});
        if(!data.showValues||!p.value)return;
        const text=f(p.value);
        if(r.w>=textWidth(text,small)+4&&r.h>=small*1.2)texts.push({x:r.x+r.w/2,y:r.y+r.h/2,text,size:small,anchor:'middle',on:i,category:j,series:i,value:true});else hidden=true;
      };
      if(horizontal){
        const names=data.categories.map(c=>wrap(c,small,width*.34)),x=Math.max(...names.flat().map(s=>textWidth(s,small)))+8,tail=Math.max(textWidth(f(scale(ends,5).max),small)/2+2,...all.map(c=>textWidth(totalText(c),small)+8)),negative=!share&&all.some(c=>c.down<0),w=Math.max(40,width-x-tail);
        let s;for(let count=5;count>=1;count--){s=scale(ends,count);if(Math.max(...s.ticks.map(v=>textWidth(f(v),small)))+10<=w/(s.ticks.length-1))break}
        const need=Math.max(...names.map(n=>n.length))*line+8,ph=Math.max(height-h.top-line-4,need*names.length),slot=ph/names.length;thick=Math.min(48,slot*.72);at=v=>x+(v-s.min)/(s.max-s.min)*w;
        all.forEach((c,j)=>{const y=h.top+slot*(j+.5)-thick/2;c.parts.forEach((p,i)=>p&&segment(j,i,p,y));
          if(data.showValues&&totalText(c))texts.push({x:at(c.up)+5,y:h.top+slot*(j+.5),text:totalText(c),size:small,bold:true,anchor:'start',category:j,total:true});
          names[j].forEach((text,k)=>texts.push({x:x-8,y:h.top+slot*(j+.5)+(k-(names[j].length-1)/2)*line,text,size:small,anchor:'end',bold:data.emphasis.includes(j),category:j}))});
        base={axis:s,plot:{x,y:h.top,w,h:ph},ticks:s.ticks.map(v=>({value:v,x1:at(v),x2:at(v),y1:h.top,y2:h.top+ph})),needed:Math.ceil(h.top+ph+4+line),fits:width-x-tail>=40&&!(negative&&x>width*.5)};
        for(const v of s.ticks)texts.push({x:at(v),y:h.top+ph+4+line/2,text:f(v),size:small,tone:'muted',anchor:'middle'});
      }else{
        const s=scale(ends,5),v=frame(data,width,height,sizes,h.top,{scale:s,format:f},null,false);at=v.atLeft;thick=Math.min(64,v.slot*.62);
        all.forEach((c,j)=>{c.parts.forEach((p,i)=>p&&segment(j,i,p,v.center(j)-thick/2));
          if(data.showValues&&totalText(c)&&textWidth(totalText(c),small)<=v.slot-2)texts.push({x:v.center(j),y:at(c.up)-line/2,text:totalText(c),size:small,bold:true,anchor:'middle',category:j,total:true})});
        texts.push(...v.texts);base={axis:s,plot:v.plot,ticks:v.ticks,needed:v.needed,fits:v.fits};
      }
      return {...base,...h,needed:base.needed,fits:base.fits&&h.fits,texts:[...h.texts,...texts],shapes,stacks:all,notes:[...(partial?[t.partial]:[]),...(hidden?[t.thin]:[])]};
    }
    // 棒は左の軸、線は右の軸。目盛りの線は左右でそろえ、どちらも0を含む。
    // 線の数値が棒に重なるときは、左の軸に余裕を持たせて棒を低くする。share はパレート図で、右の軸を0から100%にする。
    function combo(data,width,height,sizes,digits,{share=false,mark}={}){
      const room=data.showValues?[1,1.3,1.7,2.3]:[1];let best=null;
      for(const extra of room){const l=comboAt(data,width,height,sizes,digits,{share,mark,extra});if(!best||l.lost<best.lost)best=l;if(!l.lost)break}
      return best;
    }
    function comboAt(data,width,height,sizes,digits,{share,mark,extra}){
      const t=words(data),f=n=>formatNumber(n,digits),rate=n=>f(round1(n))+(share?'%':''),small=sizes.h5,isLine=data.series.map((_,i)=>data.lineSeries.includes(i)),of=on=>data.series.flatMap((s,i)=>isLine[i]===on?s.values:[]).filter(v=>v!==null);
      const unit=[[t.left,data.unit],[t.right,data.lineUnit]].map(([side,u])=>side+(u?': '+u:'')).join('　');
      const h=head({...data,unit:'',series:data.series.map((s,i)=>({...s,name:s.name+(data.lang==='en'?` (${isLine[i]?t.right:t.left})`:`（${isLine[i]?t.right:t.left}）`)}))},width,sizes,{lines:isLine,caption:unit});
      const high=of(false).map(v=>v*extra),[a,b]=share?evenly(high):paired(scale(high,4),scale(of(true),4)),v=frame(data,width,height,sizes,h.top,{scale:a,format:f},{scale:b,format:share?rate:f},false),bars=data.series.map((_,i)=>i).filter(i=>!isLine[i]),thick=Math.min(48,(v.slot*.66-2*(bars.length-1))/bars.length),group=thick*bars.length+2*(bars.length-1),shapes=[],labels=[],texts=[...h.texts,...v.texts],zero=v.atLeft(0);
      let dropped=0;
      bars.forEach((i,k)=>data.series[i].values.forEach((n,j)=>{
        if(n===null)return;const x=v.center(j)-group/2+k*(thick+2),bar={kind:'bar',series:i,category:j,value:n,x,w:Math.max(1,thick),y:Math.min(zero,v.atLeft(n)),h:Math.abs(v.atLeft(n)-zero)};shapes.push(bar);
      }));
      const lines=data.lineSeries.map(i=>({i,points:data.series[i].values.map((n,j)=>n===null?null:[v.center(j),v.atRight(n)])}));
      const segments=lines.flatMap(l=>l.points.slice(1).flatMap((p,k)=>p&&l.points[k]?[[l.points[k],p]]:[])),boxes=shapes.map(s=>({x0:s.x,x1:s.x+s.w,y0:s.y,y1:s.y+s.h}));
      for(const l of lines)shapes.push(...drawLine(l.points,l.i,data.emphasis));
      if(mark!==undefined){const y=v.atRight(mark);shapes.push({kind:'rule',d:`M${n2(v.plot.x)} ${n2(y)}H${n2(v.plot.x+v.plot.w)}`,value:mark})}
      if(data.showValues){
        // 棒の数値は、棒の根元の中に置く。入らないものは、線の数値を置いてから決める。
        const dots=shapes.filter(s=>s.kind==='dot').map(s=>({x0:s.x-s.r,x1:s.x+s.r,y0:s.y-s.r,y1:s.y+s.r})),inside=[],outside=[];
        for(const s of shapes.filter(s=>s.kind==='bar')){
          const text=f(s.value),l={x:s.x+s.w/2,y:s.value<0?zero+small*.9:zero-small*.9,text,size:small,anchor:'middle',on:s.series,category:s.category,series:s.series,value:true,bar:true},box=boxOf(l);
          if(textWidth(text,small)<=s.w-2&&s.h>=small*1.7&&!dots.some(d=>overlaps(box,d))&&!segments.some(g=>crosses(box,g)))inside.push(l);else outside.push({...l,on:undefined,y:s.value<0?s.y+s.h+small*.8:s.y-small*.8});
        }
        // 線の数値は、点の上か下の、棒にも線にも重ならない所に置く。
        const taken=[...v.texts.map(boxOf),...inside.map(boxOf),...dots,...boxes];let missed=0;
        for(const l of lines)l.points.forEach((p,j)=>{
          if(!p)return;const text=rate(data.series[l.i].values[j]),w=textWidth(text,small)/2,x=Math.max(w,Math.min(width-w,p[0]));
          const at=[small*-1.2,small*1.2,small*-1.9,small*1.9].map(d=>({x,y:p[1]+d,text,size:small,anchor:'middle',bold:true,category:j,series:l.i,value:true,halo:true})).find(o=>{const box=boxOf(o);return box.y0>=h.top-2&&taken.every(b=>!overlaps(box,b))&&!segments.some(g=>crosses(box,g))});
          if(at){labels.push(at);taken.push(boxOf(at))}else missed++;
        });
        // 棒の中に入らない数値は、空いていれば棒の先に置く。
        for(const l of outside){const box=boxOf(l);if(box.y0>=h.top-2&&box.x0>=v.plot.x&&taken.every(b=>!overlaps(box,b))&&!segments.some(g=>crosses(box,g))){labels.push(l);taken.push(box)}else dropped++}
        texts.push(...inside,...labels);
        const notes=[dropped?t.noBars(dropped===of(false).length):'',missed?t.noLine(missed===of(true).length):''].filter(Boolean);
        return finish(missed,notes);
      }
      return finish(0,[]);
      function finish(lost,notes){return {...v,...h,needed:v.needed,fits:v.fits&&h.fits&&thick>=3,axis:a,rightAxis:b,texts,shapes,lost,notes:[...(data.series.some(s=>s.values.includes(null))?[t.gap]:[]),...notes]}}
    }
    // パレート図の目盛り。右は0から100%、左は同じ5段に分ける。
    function evenly(values){
      const max=Math.max(0,...values)/5||1,power=10**Math.floor(Math.log10(max)),step=[1,2,2.5,5,10].map(m=>Number((m*power).toPrecision(12))).find(s=>s>=max*(1-1e-9)),row=s=>({min:0,max:Number((s*5).toPrecision(12)),ticks:Array.from({length:6},(_,i)=>Number((s*i).toPrecision(12)))});
      return [row(step),row(20)];
    }
    // 線分が、文字の箱を通るか。
    function crosses(box,[[x1,y1],[x2,y2]]){
      let a=0,b=1;for(const [p,d,lo,hi] of [[x1,x2-x1,box.x0,box.x1],[y1,y2-y1,box.y0,box.y1]]){if(!d){if(p<lo||p>hi)return false;continue}const u=(lo-p)/d,v=(hi-p)/d;a=Math.max(a,Math.min(u,v));b=Math.min(b,Math.max(u,v))}
      return a<b;
    }
    function pie(data,width,height,sizes,digits){
      const t=words(data),f=n=>formatNumber(n,digits),small=sizes.h5,line=lineOf(sizes.h4),h=head({...data,series:data.series.slice(0,1)},width,sizes),{total,slices:parts,folded,empty}=slices(data),donut=data.kind==='donut';
      const side=width>=420,rows=[...parts,...empty.map(s=>({...s,empty:true}))],percents=parts.map(s=>s.percent),whole=percents.every(Number.isInteger),rate=n=>(whole?n:n.toFixed(1))+'%',unit=data.unit&&data.unit.length<=4&&!/[（(]/.test(data.unit)?data.unit:'';
      // 右か下に、色、名前、数値、割合を並べる。線で引き出さないので、小さい区切りが並んでも重ならない。
      const number=rows.map(s=>s.empty?'—':f(s.value)+unit),percent=rows.map(s=>s.empty?'':rate(s.percent)),numberWidth=data.showValues?Math.max(...number.map(s=>textWidth(s,sizes.h4))):0,percentWidth=Math.max(...percent.map(s=>textWidth(s,sizes.h4)));
      const tail=(numberWidth?numberWidth+14:0)+percentWidth+14,natural=Math.max(...rows.map(s=>textWidth(s.name,sizes.h4)))+22+tail,listWidth=side?Math.max(Math.min(width*.58,natural+4),180):width,nameWidth=Math.max(sizes.h4*3,listWidth-22-tail),names=rows.map(s=>wrap(s.name,sizes.h4,nameWidth)),rowHeight=names.map(n=>n.length*line+8),listHeight=sum(rowHeight);
      const space=side?width-listWidth-24:width,room=Math.max(side?Math.max(140,listHeight):140,height-h.top-(side?0:listHeight+16)),size=Math.max(100,Math.min(space,room,420)),r=size/2-7,hole=donut?r*.6:0;
      // 円と一覧を1つのまとまりとして、左右の中央に置く。
      const indent=side?Math.max(0,(width-size-24-listWidth)/2):0,cx=side?indent+size/2:width/2,blockHeight=side?Math.max(size,listHeight):size,cy=h.top+(side?Math.max(blockHeight,Math.min(room,blockHeight))/2:size/2),texts=[...h.texts],shapes=[];
      const spot=(angle,d)=>[cx+Math.sin(angle*Math.PI/180)*d,cy-Math.cos(angle*Math.PI/180)*d];
      parts.forEach(s=>{
        const angle=s.to-s.from,marked=data.emphasis.includes(s.index);if(angle<=0)return;
        const mid=(s.from+s.to)/2,push=marked&&parts.length>1?6:0,[dx,dy]=push?[Math.sin(mid*Math.PI/180)*push,-Math.cos(mid*Math.PI/180)*push]:[0,0],p=(a,d)=>{const [x,y]=spot(a,d);return `${n2(x+dx)} ${n2(y+dy)}`},big=angle>180?1:0;
        const ring=(d,sweep)=>`M${p(0,d)}A${n2(d)} ${n2(d)} 0 1 ${sweep} ${p(180,d)}A${n2(d)} ${n2(d)} 0 1 ${sweep} ${p(360,d)}Z`;
        const d=angle>=359.999?ring(r,1)+(donut?ring(hole,0):''):donut?`M${p(s.from,r)}A${n2(r)} ${n2(r)} 0 ${big} 1 ${p(s.to,r)}L${p(s.to,hole)}A${n2(hole)} ${n2(hole)} 0 ${big} 0 ${p(s.from,hole)}Z`:`M${p(s.from,0)}L${p(s.from,r)}A${n2(r)} ${n2(r)} 0 ${big} 1 ${p(s.to,r)}Z`;
        shapes.push({kind:'slice',series:s.color,category:s.index,from:s.from,to:s.to,d,gap:parts.length>1});
        const label=rate(s.percent),middle=donut?(r+hole)/2:r*.64,arc=middle*angle*Math.PI/180;
        if(Math.min(arc,donut?r-hole:r)>=textWidth(label,small)+4&&angle>=18){const [x,y]=spot(mid,middle);texts.push({x:x+dx,y:y+dy,text:label,size:small,anchor:'middle',bold:true,on:s.color,category:s.index,slice:true})}
      });
      if(donut&&data.center!=='none'){
        // 中央に入りきらない大きさなら、1段小さくし、それでも入らなければ一覧の下に書く。
        const text=f(total)+unit,level=[sizes.h1,sizes.h3,sizes.h4].find(s=>textWidth(text,s)<=hole*1.75);
        if(level)texts.push({x:cx,y:cy-level*.45,text:t.total,size:small,tone:'muted',anchor:'middle'},{x:cx,y:cy+level*.45,text,size:level,bold:true,anchor:'middle',total:true});
      }
      const x0=side?indent+size+24:0,legend=[];let y=side?cy-listHeight/2:h.top+size+16;
      rows.forEach((s,i)=>{
        const bold=data.emphasis.includes(s.index);if(!s.empty)legend.push({x:x0,y:y+4+line/2-6,series:s.color});
        names[i].forEach((text,k)=>texts.push({x:x0+20,y:y+4+line*(k+.5),text,size:sizes.h4,anchor:'start',bold,category:s.index}));
        if(data.showValues)texts.push({x:x0+listWidth-percentWidth-14,y:y+4+line/2,text:number[i],size:sizes.h4,anchor:'end',bold,category:s.index,value:true});
        texts.push({x:x0+listWidth,y:y+4+line/2,text:percent[i],size:sizes.h4,anchor:'end',bold,category:s.index});y+=rowHeight[i];
      });
      const notes=[...(folded.length?[t.folded(folded.map(s=>s.name))]:[]),...(empty.length?[t.noValue]:[]),...(Math.abs(sum(percents)-100)>.05?[t.rounded]:[])];
      return {...h,needed:Math.ceil(side?h.top+blockHeight:h.top+size+16+listHeight),fits:h.fits&&space>=100&&names.every(n=>n.every(s=>textWidth(s,sizes.h4)<=nameWidth+1)),texts,shapes,legend,ticks:[],slices:parts,total,notes,center:[cx,cy]};
    }
    const more=analytics({wrap,textWidth,scale,lineOf,words,formatNumber,head,fitted,frame,combo,overlaps,boxOf,trace}),large=volumes({wrap,textWidth,scale,lineOf,words,formatNumber,head,fitted});
    const layout=(data,...size)=>{
      const own=more.layouts[data.kind]??large.layouts[data.kind];if(own)return own(data,...size);
      if(['pie','donut'].includes(data.kind))return pie(data,...size);
      if(data.kind==='combo')return combo(data,...size);
      if(data.kind==='area'&&data.stack)return stackedArea(data,...size);
      if(['line','area'].includes(data.kind))return lines(data,...size);
      return stackedBars(data,...size);
    };
    return {spread:more.spread,layout,ranked,stacks,slices,fitted,paired,bins:more.bins,steps:more.steps,pareto:more.pareto,stages:more.stages,quartiles:large.quartiles,flowsOf:large.flowsOf};
  };
  if(typeof module!=="undefined")module.exports=make;else root.PdfCharts=make;
})(globalThis);
