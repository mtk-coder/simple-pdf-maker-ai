// 分析用のグラフ（散布図、バブル、レーダー、ヒストグラム、ウォーターフォール、パレート図、ヒートマップ、ゲージ、ファネル）の計算と配置。
// 画面にも色にも依存しない。計算の道具（kit）は charts.js から受け取り、描くのは parts.js の chartEl にまかせる。
(function(root){
  "use strict";
  const make=({wrap,textWidth,scale,lineOf,words,formatNumber,head,fitted,frame,combo,overlaps,boxOf,trace})=>{
    const sum=a=>a.reduce((x,y)=>x+y,0),n2=v=>Math.round(v*100)/100,clean=v=>Number(v.toPrecision(12))+0,known=v=>v!==null;
    const plainHead=(data,width,sizes,more)=>head({...data,series:[{}]},width,sizes,more);
    const percent=v=>`${(Math.round(v*1000)/10).toFixed(1)}%`;

    // ---- 値の計算 ----
    // ヒストグラムの区間。左の値以上、右の値未満。幅の指定がなければ、件数から決める（スタージェスの公式）。
    function bins(values,width){
      const min=Math.min(...values),max=Math.max(...values),whole=values.every(Number.isInteger);let step=width;
      if(!step){
        const raw=(max-min)/Math.ceil(Math.log2(values.length)+1)||Math.abs(min)*.1||1,power=10**Math.floor(Math.log10(raw));
        step=[1,2,2.5,5,10].map(m=>clean(m*power)).find(s=>s>=raw*(1-1e-9)&&(!whole||Number.isInteger(s)))??1;
      }
      const at=v=>Math.floor(v/step+1e-9),first=at(min),count=at(max)-first+1;
      return {step,bins:count>1000?null:Array.from({length:count},(_,i)=>({from:clean((first+i)*step),to:clean((first+i+1)*step),count:values.filter(v=>at(v)===first+i).length})),count};
    }
    // 増減の積み重ね。合計の項目は、そこまでの計算結果。先頭の合計だけは、入力の値を始まりの値にする。
    function steps(data){
      const t=words(data),values=data.series[0].values,totals=data.totals??[];let now=0;
      const out=data.categories.map((name,index)=>{
        const v=values[index];
        if(totals.includes(index)){if(index===0&&v!==null)now=v;return {name,index,total:true,from:0,to:now,value:now,given:index?v:null}}
        if(v===null)return {name,index,from:now,to:now,value:null};
        const from=now;now=clean(now+v);return {name,index,from,to:now,value:v};
      });
      if(!totals.length)out.push({name:t.total,index:-1,total:true,from:0,to:now,value:now,given:null});
      return out;
    }
    // 大きい順と、累積の割合。「その他」は、大きくても最後に置く。
    function pareto(data){
      const values=data.series[0].values,rest=i=>/^(その他|他|other|others)$/i.test(data.categories[i].trim()),order=values.map((_,i)=>i).filter(i=>values[i]!==null).sort((a,b)=>rest(a)-rest(b)||values[b]-values[a]||a-b),total=sum(order.map(i=>values[i]));let run=0;
      return {order,total,share:order.map(i=>{run+=values[i];return total?run/total*100:0})};
    }
    // 段ごとの数。rate は前の段に対する割合、whole は最初の段に対する割合。
    function stages(data){
      const v=data.series[0].values,ratio=(a,b)=>a===null||b===null||!b?null:a/b;
      return v.map((value,i)=>({name:data.categories[i],index:i,value,rate:i?ratio(value,v[i-1]):null,whole:ratio(value,v[0])}));
    }

    // ---- 名前の置き場所 ----
    // 点のまわりに、ほかの文字と点を避けて名前を置く。近くに空きがなければ、離して線で結ぶ。置けないものは lost に返す。
    function spread(labels,points,taken,bounds){
      const out=[],leaders=[],lost=[],busy=[...taken,...points.map(p=>({x0:p.x-p.r,x1:p.x+p.r,y0:p.y-p.r,y1:p.y+p.r}))];
      for(const l of labels){
        const w=textWidth(l.text,l.size),half=w/2,tall=l.size*.6;let found=null;
        for(const gap of [5,18,34,52]){
          const d=l.r+gap,near=gap===5,spots=[[d+half,0],[-d-half,0],[0,-d-tall],[0,d+tall],[d*.8+half,-d*.8-tall],[d*.8+half,d*.8+tall],[-d*.8-half,-d*.8-tall],[-d*.8-half,d*.8+tall]];
          for(const [dx,dy] of spots){
            const box={x0:l.x+dx-half,x1:l.x+dx+half,y0:l.y+dy-tall,y1:l.y+dy+tall};
            if(box.x0<bounds.x0||box.x1>bounds.x1||box.y0<bounds.y0||box.y1>bounds.y1||busy.some(b=>overlaps(box,b)))continue;
            found={box,far:!near,dx,dy};break;
          }
          if(found)break;
        }
        if(!found){lost.push(l);continue}
        busy.push(found.box);out.push({x:(found.box.x0+found.box.x1)/2,y:l.y+found.dy,text:l.text,size:l.size,bold:l.bold,anchor:'middle',category:l.category,name:true});
        if(found.far){
          // 線は、点の縁から、名前の箱の近い所まで。
          const x=Math.max(found.box.x0,Math.min(found.box.x1,l.x)),y=Math.max(found.box.y0,Math.min(found.box.y1,l.y)),far=Math.hypot(x-l.x,y-l.y)||1;
          leaders.push({kind:'leader',points:[[n2(l.x+(x-l.x)/far*l.r),n2(l.y+(y-l.y)/far*l.r)],[n2(x),n2(y)]],d:`M${n2(l.x+(x-l.x)/far*l.r)} ${n2(l.y+(y-l.y)/far*l.r)}L${n2(x)} ${n2(y)}`});
        }
      }
      return {texts:out,leaders,lost};
    }

    // ---- 散布図とバブル ----
    function scatter(data,width,height,sizes,digits){
      const t=words(data),f=n=>formatNumber(n,digits),small=sizes.h5,line=lineOf(small),bubble=data.kind==='bubble',[xs,ys,zs]=data.series.map(s=>s.values);
      const all=data.categories.map((name,index)=>({name,index,vx:xs[index],vy:ys[index],size:bubble?zs[index]:1})),good=all.filter(p=>[p.vx,p.vy,p.size].every(known)),h=plainHead(data,width,sizes);
      const near=(values,count)=>{const min=Math.min(...values),max=Math.max(...values);return min>=0&&min<=max*.35||max<=0&&max>=min*.35?scale(values,count):fitted(values,count)};
      const sy=near(good.map(p=>p.vy),5),tick=s=>Math.max(...s.ticks.map(v=>textWidth(f(v),small)));let sx;
      const yName=data.series[1].name?wrap(data.series[1].name,small,width):[],xName=data.series[0].name?wrap(data.series[0].name,small,width*.9):[],top=h.top+yName.length*line+6,x=tick(sy)+10,w=Math.max(60,width-x-12),foot=line*(1+xName.length)+8,ph=Math.max(140,height-top-foot);
      for(let count=6;count>=1;count--){sx=near(good.map(p=>p.vx),count);if(tick(sx)+10<=w/(sx.ticks.length-1))break}
      const big=bubble?Math.max(10,Math.min(42,Math.min(w,ph)*.13)):5,most=Math.max(...good.map(p=>p.size),0),edge=bubble?big+3:7;
      const ax=v=>x+edge+(v-sx.min)/(sx.max-sx.min)*(w-edge*2),ay=v=>top+edge+(sy.max-v)/(sy.max-sy.min)*(ph-edge*2);
      // 面積が量に比例するよう、半径は平方根で決める。
      const points=good.map(p=>({...p,x:ax(p.vx),y:ay(p.vy),r:bubble?Math.sqrt(most?p.size/most:0)*big:5})),texts=[...h.texts],ticks=[];
      yName.forEach((text,i)=>texts.push({x:0,y:h.top+line*(i+.5),text,size:small,bold:true,anchor:'start'}));
      xName.forEach((text,i)=>texts.push({x:x+w,y:top+ph+4+line*(i+1.5),text,size:small,bold:true,anchor:'end'}));
      for(const v of sy.ticks){ticks.push({value:v,base:v===sy.min,x1:x,x2:x+w,y1:ay(v),y2:ay(v)});texts.push({x:x-6,y:ay(v),text:f(v),size:small,tone:'muted',anchor:'end'})}
      for(const v of sx.ticks){ticks.push({value:v,base:v===sx.min,x1:ax(v),x2:ax(v),y1:top,y2:top+ph});texts.push({x:ax(v),y:top+ph+4+line/2,text:f(v),size:small,tone:'muted',anchor:'middle'})}
      const order=[...points].sort((a,b)=>data.emphasis.includes(b.index)-data.emphasis.includes(a.index)||b.r-a.r),labels=order.filter(p=>p.name.trim()).map(p=>({x:p.x,y:p.y,r:p.r,text:p.name+(bubble&&data.showValues?` ${f(p.size)}`:''),size:small,bold:data.emphasis.includes(p.index),category:p.index}));
      const placed=spread(labels,points,[],{x0:x+2,x1:width,y0:top,y1:top+ph}),notes=[];
      if(bubble)notes.push(t.bubble(data.series[2].name));if(placed.lost.length)notes.push(t.lost(placed.lost.length));const bare=good.filter(p=>!p.name.trim()).length;if(bare&&bare<good.length)notes.push(t.unnamed(bare));if(good.length<all.length)notes.push(t.noPoint(all.length-good.length));
      const marked=data.emphasis.length>0;
      return {...h,ticks,texts:[...texts,...placed.texts],shapes:[...placed.leaders,...[...points].sort((a,b)=>b.r-a.r).map(p=>({kind:'dot',series:0,category:p.index,x:p.x,y:p.y,r:p.r,opacity:bubble?.7:1,...(marked&&!data.emphasis.includes(p.index)?{tone:'rest'}:{})}))],points,plot:{x,y:top,w,h:ph},axes:[sx,sy],lost:placed.lost.length,notes,needed:Math.ceil(top+ph+foot),fits:h.fits&&w>=120};
    }

    // ---- レーダー ----
    function radar(data,width,height,sizes,digits){
      const t=words(data),f=n=>formatNumber(n,digits),small=sizes.h5,line=lineOf(small),h=head(data,width,sizes),n=data.categories.length,values=data.series.flatMap(s=>s.values).filter(known),auto=scale(values,4);
      const s=data.maxValue?{min:0,max:data.maxValue,ticks:[...scale([data.maxValue],4).ticks.filter(v=>v<data.maxValue*.96),data.maxValue]}:auto,angle=i=>i*2*Math.PI/n,single=data.series.length===1;
      const names=data.categories.map((c,i)=>{const list=wrap(c,small,Math.max(small*4,width*.24));const v=data.series[0].values[i];return single&&data.showValues?[...list,v===null?'—':f(v)]:list}),wide=Math.max(...names.flat().map(text=>textWidth(text,small))),tall=Math.max(...names.map(a=>a.length))*line;
      const r=Math.max(50,Math.min((width-wide*2-20)/2,(Math.max(height,0)-h.top-tall*2-16)/2,190)),cx=width/2,cy=h.top+tall+6+r,spot=(i,v)=>{const d=r*v/s.max;return [cx+Math.sin(angle(i))*d,cy-Math.cos(angle(i))*d]},shapes=[],texts=[...h.texts];
      for(const v of s.ticks.filter(v=>v>0))shapes.push({kind:'grid',d:trace(names.map((_,i)=>spot(i,v)))+'Z',strong:v===s.max});
      names.forEach((_,i)=>shapes.push({kind:'grid',d:trace([[cx,cy],spot(i,s.max)])}));
      data.series.forEach((one,series)=>{
        const p=one.values.map((v,i)=>v===null?null:spot(i,v)),whole=p.every(Boolean);
        if(whole){shapes.push({kind:'area',series,opacity:.14,d:trace(p)+'Z'},{kind:'line',series,d:trace(p)+'Z'})}
        else p.forEach((a,i)=>{const b=p[(i+1)%n];if(a&&b)shapes.push({kind:'line',series,d:trace([a,b])})});
        p.forEach((a,i)=>a&&shapes.push({kind:'dot',series,category:i,x:a[0],y:a[1],r:data.emphasis.includes(i)?6:4}));
      });
      for(const v of s.ticks)if(v>0){const d=r*v/s.max*Math.cos(Math.PI/n);texts.push({x:cx-Math.sin(Math.PI/n)*d,y:cy-Math.cos(Math.PI/n)*d,text:f(v),size:small,tone:'muted',anchor:'middle',tick:true,halo:true})};
      names.forEach((list,i)=>{
        const [x,y]=[cx+Math.sin(angle(i))*(r+9),cy-Math.cos(angle(i))*(r+9)],side=Math.abs(Math.sin(angle(i)))<.15?0:Math.sign(Math.sin(angle(i))),up=-Math.cos(angle(i)),from=side===0?(up<0?y-list.length*line:y):y-list.length*line/2+up*list.length*line*.3;
        list.forEach((text,k)=>texts.push({x,y:from+line*(k+.5),text,size:small,bold:data.emphasis.includes(i)||single&&data.showValues&&k===list.length-1,anchor:side===0?'middle':side>0?'start':'end',category:i}));
      });
      return {...h,ticks:[],shapes,texts,axis:s,center:[cx,cy],radius:r,needed:Math.ceil(cy+r+tall+8),fits:h.fits&&width-wide*2-20>=100,notes:values.length<data.series.length*n?[t.gap]:[]};
    }

    // ---- ヒストグラム ----
    function histogram(data,width,height,sizes,digits){
      const t=words(data),f=n=>formatNumber(n,digits),small=sizes.h5,line=lineOf(small),values=data.series[0].values.filter(known),{bins:list,step}=bins(values,data.binWidth),h=plainHead({...data,unit:''},width,sizes,{caption:`${t.vertical}: ${t.count}${data.unit?`　${t.horizontal}: ${data.unit}`:''}`});
      const counts=scale(list.map(b=>b.count),Math.min(5,Math.max(...list.map(b=>b.count)))),edges=[...list.map(b=>b.from),list.at(-1).to],widest=Math.max(...edges.map(v=>textWidth(f(v),small))),x=Math.max(Math.max(...counts.ticks.map(v=>textWidth(f(v),small)))+8,textWidth(f(edges[0]),small)/2),w=Math.max(60,width-x-widest/2),slot=w/list.length,every=Math.max(1,Math.ceil((widest+8)/slot)),y=h.top+line,ph=Math.max(90,height-y-line-6),at=v=>y+(counts.max-v)/counts.max*ph,texts=[...h.texts],shapes=[];
      const ticks=counts.ticks.map(v=>({value:v,x1:x,x2:x+w,y1:at(v),y2:at(v)}));counts.ticks.forEach(v=>texts.push({x:x-6,y:at(v),text:f(v),size:small,tone:'muted',anchor:'end'}));
      const show=data.showValues&&slot>=Math.max(...list.map(b=>textWidth(f(b.count),small)))+2;
      list.forEach((b,i)=>{if(b.count){shapes.push({kind:'bar',series:0,category:i,value:b.count,x:x+slot*i+1,w:Math.max(1,slot-2),y:at(b.count),h:at(0)-at(b.count)});if(show)texts.push({x:x+slot*(i+.5),y:at(b.count)-line/2,text:f(b.count),size:small,anchor:'middle',value:true})}});
      edges.forEach((v,i)=>{if(i%every===0)texts.push({x:x+slot*i,y:y+ph+4+line/2,text:f(v),size:small,anchor:'middle',edge:true})});
      return {...h,ticks,shapes,texts,bins:list,step,axis:counts,notes:[t.bins(f(values.length))],needed:Math.ceil(y+ph+line+6),fits:h.fits&&slot>=3};
    }

    // ---- ウォーターフォール ----
    function waterfall(data,width,height,sizes,digits){
      const t=words(data),f=n=>formatNumber(n,digits),small=sizes.h5,line=lineOf(small),all=steps(data),kinds=[all.some(s=>!s.total&&s.value>0),all.some(s=>!s.total&&s.value<0),true],h=head({...data,series:[{name:t.up},{name:t.down},{name:t.total}]},width,sizes);
      h.legend.forEach(k=>{if(k.series===2)k.series=-1});
      const s=scale(all.flatMap(a=>[a.from,a.to]),5),v=frame({...data,categories:all.map(a=>a.name),emphasis:data.emphasis},width,height,sizes,h.top,{scale:s,format:f},null,false),thick=Math.min(64,v.slot*.66),shapes=[],texts=[...h.texts,...v.texts];
      all.forEach((a,j)=>{
        const x=v.center(j)-thick/2,top=v.atLeft(Math.max(a.from,a.to)),tall=Math.abs(v.atLeft(a.to)-v.atLeft(a.from));
        if(j<all.length-1)shapes.push({kind:'leader',d:`M${n2(v.center(j)+thick/2)} ${n2(v.atLeft(a.to))}H${n2(v.center(j+1)-thick/2)}`});
        if(a.value!==null)shapes.push({kind:'bar',series:a.total?-1:a.value<0?1:0,category:a.index,value:a.value,flat:!a.total,x,w:thick,y:top,h:Math.max(1,tall),from:a.from,to:a.to});
        if(!data.showValues)return;
        const text=a.value===null?'—':a.total?f(a.value):(a.value>0?'+':'')+f(a.value);
        if(textWidth(text,small)<=v.slot-2)texts.push({x:v.center(j),y:top-line/2,text,size:small,bold:a.total,anchor:'middle',category:a.index,value:true});
      });
      const hidden=data.showValues&&texts.filter(x=>x.value).length<all.length;
      return {...v,...h,colored:true,needed:v.needed,fits:v.fits&&h.fits&&thick>=6,axis:s,steps:all,shapes,texts,kinds,notes:hidden?[t.omitted]:[]};
    }

    // ---- パレート図 ----
    function paretoChart(data,width,height,sizes,digits){
      const t=words(data),{order,total,share}=pareto(data),sorted={...data,kind:'combo',categories:order.map(i=>data.categories[i]),emphasis:data.emphasis.map(i=>order.indexOf(i)).filter(i=>i>=0),series:[{name:data.series[0].name||t.amount2,values:order.map(i=>data.series[0].values[i])},{name:t.cumulative,values:share}],lineSeries:[1],lineUnit:'%'};
      const l=combo(sorted,width,height,sizes,digits,{share:true,mark:data.threshold});
      return {...l,colored:true,order,total,share,notes:[...l.notes,...(order.length<data.categories.length?[t.noPoint(data.categories.length-order.length)]:[])]};
    }

    // ---- ヒートマップ ----
    function heatmap(data,width,height,sizes,digits){
      const t=words(data),f=n=>formatNumber(n,digits),small=sizes.h5,line=lineOf(small),h=plainHead(data,width,sizes),rows=data.categories,columns=data.series.map(s=>s.name),values=data.series.flatMap(s=>s.values).filter(known),min=Math.min(...values),max=Math.max(...values),split=min<0&&max>0;
      const names=rows.map(c=>wrap(c,small,width*.28)),x=Math.max(...names.flat().map(s=>textWidth(s,small)))+10,w=Math.max(60,width-x),cell=w/columns.length,heads=columns.map(c=>wrap(c,small,Math.max(small,cell-6))),top=h.top+Math.max(...heads.map(a=>a.length))*line+4;
      const least=Math.max(Math.max(...names.map(a=>a.length))*line+6,line+8),foot=line+16,row=Math.max(least,Math.min(56,(height-top-foot)/rows.length)),texts=[...h.texts],shapes=[];
      // 濃さは、いちばん小さい値からいちばん大きい値まで。負の値があるときは、0からの離れ方。
      const heat=v=>split?{t:Math.abs(v)/Math.max(max,-min),down:v<0}:{t:max===min?.5:(v-min)/(max-min)};
      heads.forEach((a,i)=>a.forEach((text,k)=>texts.push({x:x+cell*(i+.5),y:top-4-line*(a.length-k-.5),text,size:small,anchor:'middle',bold:true})));
      names.forEach((a,j)=>a.forEach((text,k)=>texts.push({x:x-10,y:top+row*(j+.5)+(k-(a.length-1)/2)*line,text,size:small,anchor:'end',bold:data.emphasis.includes(j),category:j})));
      let hidden=false;
      data.series.forEach((s,i)=>s.values.forEach((v,j)=>{
        const look=v===null?null:heat(v),text=v===null?'—':f(v);shapes.push({kind:'cell',x:x+cell*i+1,y:top+row*j+1,w:cell-2,h:row-2,heat:look,category:j,column:i});
        if(!data.showValues&&v!==null)return;if(textWidth(text,small)<=cell-6)texts.push({x:x+cell*(i+.5),y:top+row*(j+.5),text,size:small,anchor:'middle',heat:look,value:true,category:j,column:i});else hidden=true;
      }));
      const y=top+row*rows.length+10,ends=split?[min,0,max]:[min,max],size=14,count=split?7:5,left=textWidth(f(ends[0]),small)+6;
      for(let i=0;i<count;i++){const v=split?(i-3)/3*Math.max(max,-min):min+(max-min)*i/(count-1);shapes.push({kind:'cell',x:x+left+size*i,y:y+(line-size)/2,w:size,h:size,heat:heat(v),key:true})}
      if(split){const m=Math.max(max,-min);ends[0]=-m;ends[2]=m}
      const wide=textWidth(f(ends[0]),small)+6,shift=wide-left;if(shift)shapes.filter(s=>s.key).forEach(s=>{s.x+=shift});
      texts.push({x:x+wide-6,y:y+line/2,text:f(ends[0]),size:small,tone:'muted',anchor:'end'},{x:x+wide+size*count+6,y:y+line/2,text:f(ends.at(-1)),size:small,tone:'muted',anchor:'start'});
      return {...h,ticks:[],legend:[],shapes,texts,cell:[cell,row],notes:hidden?[t.omitted]:[],needed:Math.ceil(y+line),fits:h.fits&&cell>=18};
    }

    // ---- ゲージ ----
    function gauge(data,width,height,sizes,digits){
      const t=words(data),f=n=>formatNumber(n,digits),small=sizes.h5,line=lineOf(small),h=plainHead({...data,unit:''},width,sizes),value=data.series[0].values[0],min=data.min??0,max=data.max,unit=data.unit??'',share=v=>Math.max(0,Math.min(1,(v-min)/(max-min)));
      const target=data.target!==undefined,r=Math.max(70,Math.min((width-20)/2,height-h.top-line*2-(target?line+6:6)-10,190)),cx=width/2,cy=h.top+(target?line+6:6)+r,thick=r*.24,spot=(s,d)=>[cx-Math.cos(s*Math.PI)*d,cy-Math.sin(s*Math.PI)*d],p=(s,d)=>spot(s,d).map(n2).join(' '),arc=(a,b)=>`M${p(a,r)}A${n2(r)} ${n2(r)} 0 0 1 ${p(b,r)}L${p(b,r-thick)}A${n2(r-thick)} ${n2(r-thick)} 0 0 0 ${p(a,r-thick)}Z`;
      const shapes=[{kind:'arc',tone:'rail',d:arc(0,1)},...(share(value)>0?[{kind:'arc',series:0,d:arc(0,share(value)),share:share(value)}]:[])],texts=[...h.texts],level=[sizes.h1,sizes.h2,sizes.h3].find(s=>textWidth(f(value)+unit,s)<=(r-thick)*1.75)??sizes.h4;
      texts.push({x:cx,y:cy-level*.55,text:f(value)+unit,size:level,bold:true,anchor:'middle',value:true});
      if(data.categories[0].trim())texts.push({x:cx,y:cy-level*1.2-line*.5,text:data.categories[0],size:small,tone:'muted',anchor:'middle'});
      for(const [v,s] of [[min,0],[max,1]])texts.push({x:spot(s,r-thick/2)[0],y:cy+line/2+3,text:f(v)+unit,size:small,tone:'muted',anchor:'middle'});
      if(target){
        const s=share(data.target),[x,y]=spot(s,r+10);shapes.push({kind:'mark',d:`M${p(s,r-thick-3)}L${p(s,r+5)}`});
        const text=`${t.target} ${f(data.target)}${unit}`,half=textWidth(text,small)/2,side=s<.4?'end':s>.6?'start':'middle';
        // 左右では弧の外側、上では弧の上に置く。はみ出すときは内側へ寄せる。
        const edge=side==='end'?Math.max(half*2,x):side==='start'?Math.min(width-half*2,x):x;texts.push({x:edge,y:Math.max(h.top+line/2,y-(side==='middle'?line*.35:0)),text,size:small,bold:true,anchor:side,target:true});
      }
      const notes=[...(value>max?[t.over]:value<min?[t.under]:[])];
      return {...h,ticks:[],shapes,texts,share:share(value),needed:Math.ceil(cy+line+8),fits:h.fits&&width>=160,notes};
    }

    // ---- ファネル ----
    function funnel(data,width,height,sizes,digits){
      const t=words(data),f=n=>formatNumber(n,digits),size=sizes.h4,small=sizes.h5,big=lineOf(size),line=lineOf(small),h=plainHead(data,width,sizes),all=stages(data),rated=data.rate!==false&&all.length>1,names=all.map(a=>wrap(a.name,size,width*.28)),left=Math.max(...names.flat().map(s=>textWidth(s,size)))+14;
      const numbers=all.map(a=>a.value===null?'—':f(a.value)),rates=all.map((a,i)=>!rated||!i?'':a.rate===null?'—':percent(a.rate)),column=list=>Math.max(...list.map(s=>textWidth(s,size))),caption=rated?wrap(t.stage,small,Math.max(column(rates),small*5)):[],rateWidth=rated?Math.max(column(rates),...caption.map(s=>textWidth(s,small)))+14:0,numberWidth=data.showValues?column(numbers)+14:0;
      const top=h.top+caption.length*line,least=Math.max(Math.max(...names.map(n=>n.length))*big+10,30),row=Math.max(least,Math.min(64,(height-top)/all.length)),w=Math.max(40,width-left-numberWidth-rateWidth),most=Math.max(...all.map(a=>a.value??0)),texts=[...h.texts],shapes=[];
      caption.forEach((text,i)=>texts.push({x:width,y:h.top+line*(i+.5),text,size:small,tone:'muted',anchor:'end'}));
      all.forEach((a,i)=>{
        const y=top+row*i,long=most?(a.value??0)/most*w:0,bold=data.emphasis.includes(i);
        if(long>0)shapes.push({kind:'bar',series:0,category:i,value:a.value,flat:true,x:left+(w-long)/2,w:long,y:y+3,h:row-6,...(data.emphasis.length&&!bold?{tone:'rest'}:{})});
        names[i].forEach((text,k)=>texts.push({x:0,y:y+row/2+(k-(names[i].length-1)/2)*big,text,size,bold,anchor:'start',category:i}));
        if(data.showValues)texts.push({x:left+w+numberWidth,y:y+row/2,text:numbers[i],size,bold:true,anchor:'end',category:i,value:true});
        if(rates[i])texts.push({x:width,y:y+row/2,text:rates[i],size,anchor:'end',tone:'muted',category:i,rate:true});
      });
      const last=all.at(-1),notes=rated&&all.length>2&&last.whole!==null?[t.overall(all[0].name,last.name,percent(last.whole))]:[];
      return {...h,ticks:[],shapes,texts,stages:all,notes,needed:Math.ceil(top+row*all.length),fits:h.fits&&width-left-numberWidth-rateWidth>=60};
    }
    const layouts={scatter,bubble:scatter,radar,histogram,waterfall,pareto:paretoChart,heatmap,gauge,funnel};
    return {layouts,bins,steps,pareto,stages,spread};
  };
  if(typeof module!=="undefined")module.exports=make;else root.PdfAnalytics=make;
})(globalThis);
