// 画面に描いたグラフの配置から、PowerPointの本物のグラフの設定を作る。対応のないグラフは null を返し、図形のまま書き出す。
// 軸、棒、線、数値、凡例は本物のグラフに任せる。題、単位、注記、合計のように、対応するものがない文字は keep に入れて返す。
(function(root){
  "use strict";
  const P=root.PdfParts;
  const names={bar:'棒グラフ',line:'折れ線グラフ',area:'面グラフ',combo:'棒と折れ線のグラフ',pie:'円グラフ',donut:'ドーナツグラフ',scatter:'散布図',bubble:'バブルチャート',radar:'レーダーチャート',histogram:'ヒストグラム',pareto:'パレート図'};
  const clean=v=>Number(v.toPrecision(12)),decimals=v=>{const s=String(clean(v));return s.includes('e')?0:(s.split('.')[1]??'').length};
  // 数値の書式。画面と同じ桁と桁区切りにする。
  const formatOf=(v,digits,tail='')=>(digits==='none'||Math.abs(v)<1000?'0':'#,##0')+(decimals(v)?'.'+'0'.repeat(decimals(v)):'')+tail;
  const axisFormat=(ticks,digits,tail='')=>{const most=ticks.reduce((a,b)=>decimals(b)>decimals(a)?b:a),big=ticks.some(t=>Math.abs(t)>=1000)&&digits!=='none';return big?`#,##0${decimals(most)?'.'+'#'.repeat(decimals(most)):''}${tail}`:tail?`0${decimals(most)?'.'+'0'.repeat(decimals(most)):''}${tail}`:'General'};
  function make({data,layout:l,nodes,sizes,digits,colors,width},{font,alpha,box}){
    const {paint}=root.PdfPptxPage,src=l.source??data,kind=src.kind,height=box.h,small=sizes.h5;if(!names[kind])return null;
    const styleOf=n=>getComputedStyle(n),fillOf=n=>{const s=styleOf(n);return paint(s.fill,parseFloat(s.fillOpacity)*alpha)},strokeOf=n=>{const s=styleOf(n),c=paint(s.stroke,parseFloat(s.strokeOpacity)*alpha);return c&&{...c,width:parseFloat(s.strokeWidth),round:s.strokeLinejoin==='round'}},solid=c=>({color:c,alpha});
    const shapes=(l.shapes??[]),of=k=>shapes.filter(s=>s.kind===k),muted=solid(colors.muted),grid={...muted,alpha:.25*alpha,width:1},zero={...muted,width:1},values=l.texts.filter(t=>t.value||t.slice),keep=new Set(),keepText=t=>keep.add(nodes.get(t));
    for(const t of l.texts)if(['title','unit','note'].includes(t.role)||t.total)keepText(t);
    const spec={width,height,font,size:small,ink:solid(colors.text),axes:[],plot:l.plot};
    const label=(t,at,more={})=>({size:t.size,bold:Boolean(t.bold),color:fillOf(nodes.get(t)),...(t.halo?{back:{color:colors.bg,alpha:.85*alpha}}:{}),...(at?{at}:{}),...more});
    const find=(j,i)=>values.find(t=>(t.category??t.item)===j&&(t.series??i)===i),skip=()=>{const at=new Set(l.texts.filter(t=>!t.value&&!t.role&&!t.total&&t.category!==undefined).map(t=>t.category)),n=src.categories.length;for(let k=1;k<n;k++)if(at.has(k))return k;return n>1&&at.size===1?n:1};
    const sheet=(cats,list)=>[['',...list.map(s=>s.name)],...cats.map((c,j)=>[c,...list.map(s=>s.values[j])])];
    // 凡例。画面と同じ場所に置く。入りきらないときは、画面の凡例をそのまま図形で残す。
    function legend(drop=[]){
      const text=l.texts.filter(t=>t.role==='legend');if(!text.length)return;
      // 線の見本は、四角の見本より長い。幅が足りないと、後ろの系列の名前が消える。
      const key=['line','combo','pareto','radar'].includes(kind)||kind==='area'&&!src.stack?60:34,each=Math.max(...text.map(t=>P.textWidth(t.text,t.size)))+key,per=Math.max(1,Math.floor(width/each)),rows=Math.ceil(text.length/per),line=small*1.4,had=new Set(text.map(t=>t.y)).size;
      if(rows>had){for(const t of text)keepText(t);keepLegend();return}
      spec.legend={x:0,y:Math.max(0,text[0].y-line/2-2),w:Math.min(width,each*Math.min(per,text.length)),h:line*had+4,drop};
    }
    const keepLegend=()=>{for(const k of l.legend)keep.add(nodes.get(k))};
    const catAxis=(id,cross,more={})=>({kind:'cat',id,cross,at:'b',line:zero,low:true,color:spec.ink,...more}),valAxis=(id,cross,s,more={})=>({kind:'val',id,cross,at:'l',min:s.min,max:s.max,unit:s.ticks.length>1?clean(s.ticks[1]-s.ticks[0]):undefined,format:axisFormat(s.ticks,digits),grid,color:muted,...more});
    const dotOf=n=>{const r=parseFloat(n.getAttribute('r'));return {size:r*2,fill:fillOf(n),line:{...strokeOf(n),width:1}}};
    // 棒の系列。同じ色でない棒だけ、点ごとの色を持たせる。
    function barSeries(marks,i,col,labels){
      const own=marks.filter(m=>m.series===i),style=m=>{const n=nodes.get(m);return n?{fill:fillOf(n),line:strokeOf(n)}:null},all=own.map(m=>[m.category,style(m)]).filter(([,s])=>s),count=new Map();for(const [,s] of all){const k=JSON.stringify(s);count.set(k,(count.get(k)??0)+1)}
      const main=JSON.parse([...count].sort((a,b)=>b[1]-a[1])[0]?.[0]??'{"fill":null,"line":null}');
      return {col,...main,labels,points:all.filter(([,s])=>JSON.stringify(s)!==JSON.stringify(main)).map(([i,s])=>({i,...s}))};
    }
    function lineSeries(i,col,labels){
      const line=of('line').find(s=>s.series===i),dots=of('dot').filter(s=>s.series===i),node=line&&nodes.get(line),first=dots[0]&&dotOf(nodes.get(dots[0])),regular=dots.find(d=>d.r===4),marker=regular?dotOf(nodes.get(regular)):first;
      return {col,line:node?strokeOf(node):{...(first?.fill??spec.ink),width:2.5,round:true},marker,labels,points:dots.filter(d=>marker&&d.r*2!==marker.size).map(d=>({i:d.category,marker:dotOf(nodes.get(d))}))};
    }
    const numbered=(s,i,at,tail)=>s.values.map((v,j)=>{const t=v===null?null:find(j,i);return t?label(t,at(t,j),{format:formatOf(v,digits,tail)}):null});

    if(kind==='bar'&&!src.stack){
      const marks=l.bars,horizontal=src.direction==='horizontal',m=src.series.length,thick=horizontal?marks[0].h:marks[0].w,slot=(horizontal?l.plot.h:l.plot.w)/src.categories.length;
      for(const t of values)if(t.text==='—')keepText(t);
      spec.sheet=sheet(src.categories,src.series);
      spec.plots=[{type:'bar',horizontal,gap:(slot-thick*m-2*(m-1))/thick*100,overlap:m>1?-200/thick:0,axes:[1,2],series:src.series.map((s,i)=>barSeries(marks,i,i+1,numbered(s,i,()=>'outEnd')))}];
      bars(horizontal);legend();
    }else if(kind==='bar'){
      const marks=of('bar'),horizontal=src.direction==='horizontal',share=src.stack==='share',thick=marks.length?horizontal?marks[0].h:marks[0].w:20,slot=(horizontal?l.plot.h:l.plot.w)/src.categories.length;
      spec.sheet=sheet(src.categories.map((c,j)=>l.stacks[j].partial?c+' *':c),src.series);
      // 割合の積み上げは、元の数値をグラフに持たせ、割合は文字で添える。
      const labels=(s,i)=>share?s.values.map((v,j)=>{const t=v===null?null:find(j,i);return t?label(t,'ctr',{text:t.text}):null}):numbered(s,i,()=>'ctr');
      spec.plots=[{type:'bar',horizontal,grouping:share?'percentStacked':'stacked',gap:(slot-thick)/thick*100,overlap:100,axes:[1,2],series:src.series.map((s,i)=>({...barSeries(marks,i,i+1,labels(s,i)),line:{color:colors.bg,alpha,width:1.5}}))}];
      bars(horizontal,share?{min:0,max:1,ticks:[0,.2,.4,.6,.8,1],tail:true}:null);legend();
    }else if(kind==='line'||kind==='area'&&!src.stack){
      if(kind==='area'&&src.series.some(s=>s.values.includes(null)))return null; // 面は、値のない所を0として描くため
      const series=src.series.map((s,i)=>lineSeries(i,i+1,numbered(s,i,(t,j)=>{const d=of('dot').find(d=>d.series===i&&d.category===j);return d&&t.y>d.y?'b':'t'}))),lines={type:'line',axes:[1,2],series};
      spec.sheet=sheet(src.categories,src.series);
      // 面と線は、同じ表の同じ列を読むので、数値を直すと両方が動く。
      spec.plots=kind==='area'?[{type:'area',axes:[1,2],series:src.series.map((s,i)=>({col:i+1,fill:fillOf(nodes.get(of('area').find(a=>a.series===i))??nodes.get(of('dot')[0]))}))},lines]:[lines];
      spec.axes=[catAxis(1,2,{skip:skip()}),valAxis(2,1,l.axis)];legend(kind==='area'?src.series.map((_,i)=>i):[]);
    }else if(kind==='area'){
      if(src.series.some(s=>s.values.includes(null))||src.categories.length<2)return null;
      for(const t of values)keepText(t);for(const t of values)if(t.halo)halo(t);
      spec.sheet=sheet(src.categories,src.series);spec.plots=[{type:'area',grouping:'stacked',axes:[1,2],series:src.series.map((s,i)=>{const n=nodes.get(of('area').find(a=>a.series===i));return {col:i+1,fill:fillOf(n),line:strokeOf(n)}})}];
      spec.axes=[catAxis(1,2,{skip:skip()}),valAxis(2,1,l.axis)];legend();
    }else if(kind==='combo'||kind==='pareto'){
      const pareto=kind==='pareto',cats=pareto?l.order.map(i=>src.categories[i]):src.categories,t=l.texts.filter(x=>x.role==='legend').map(x=>x.text),series=pareto?[{name:t[0]??(src.series[0].name||'値'),values:l.order.map(i=>src.series[0].values[i])},{name:t[1]??P.words(src).cumulative,values:l.share.map(v=>v/100)}]:src.series.map((s,i)=>({...s,name:t[i]??s.name})),lineAt=pareto?[1]:src.lineSeries,isLine=i=>lineAt.includes(i),marks=of('bar');if(!marks.length)return null;
      const count=series.length-lineAt.length,thick=marks[0].w,slot=l.plot.w/cats.length,right=pareto?{min:0,max:1,ticks:[0,.2,.4,.6,.8,1]}:l.rightAxis;
      const make=(s,i)=>s.values.map((v,j)=>{const t=v===null?null:find(j,i);if(!t)return null;if(isLine(i)){const d=of('dot').find(d=>d.series===i&&d.category===j);return label(t,d&&t.y>d.y?'b':'t',{format:pareto?(t.text.includes('.')?'0.0%':'0%'):formatOf(Number(v.toFixed(1)),digits)})}return label(t,t.on===undefined?'outEnd':'inBase',{format:formatOf(v,digits)})});
      spec.sheet=sheet(cats,series);
      spec.plots=[{type:'bar',gap:(slot-thick*count-2*(count-1))/thick*100,overlap:count>1?-200/thick:0,axes:[1,2],series:series.flatMap((s,i)=>isLine(i)?[]:[barSeries(marks,i,i+1,make(s,i))])},{type:'line',axes:[3,4],series:lineAt.map(i=>lineSeries(i,i+1,make(series[i],i)))}];
      spec.axes=[catAxis(1,2),valAxis(2,1,l.axis),catAxis(3,4,{hidden:true}),valAxis(4,3,right,{at:'r',grid:null,crosses:'max',...(pareto?{format:'0%',unit:.2}:{})})];for(const s of of('rule'))keep.add(nodes.get(s));legend();
    }else if(kind==='histogram'){
      const marks=of('bar');if(!marks.length)return null;const thick=marks[0].w,f=n=>P.formatNumber(n,digits),s={name:P.words(src).count,values:l.bins.map(b=>b.count)};
      for(const t of l.texts)if(t.edge)keepText(t);
      spec.sheet=sheet(l.bins.map(b=>`${f(b.from)}〜${f(b.to)}`),[s]);const labels=l.bins.map((b,i)=>{const m=marks.find(m=>m.category===i),t=m&&values.find(t=>Math.abs(t.x-m.x-m.w/2)<1.5);return t?label(t,'outEnd',{format:formatOf(b.count,digits)}):null});
      const tick=l.ticks[0],low=Math.max(...l.ticks.map(t=>t.y1)),top=Math.min(...l.ticks.map(t=>t.y1));spec.plot={x:tick.x1,y:top,w:tick.x2-tick.x1,h:low-top};
      spec.plots=[{type:'bar',gap:2/thick*100,axes:[1,2],series:[barSeries(marks,0,1,labels)]}];spec.axes=[catAxis(1,2,{labels:false}),valAxis(2,1,l.axis)];
    }else if(kind==='pie'||kind==='donut'){
      const parts=l.slices.map(s=>({...s,mark:of('slice').find(m=>m.category===s.index&&m.from===s.from)})).filter(s=>s.mark),donut=kind==='donut',[cx,cy]=l.center;if(!parts.length)return null;
      for(const t of l.texts)if(!t.slice)keepText(t);keepLegend();
      const emphasis=parts.map(s=>src.emphasis.includes(s.index)&&parts.length>1),path=nodes.get(parts[0].mark).getAttribute('d'),r=Number(/A([\d.]+)/.exec(path)[1]),out=emphasis.some(Boolean)?6:0;
      spec.plot={x:cx-r-out,y:cy-r-out,w:(r+out)*2,h:(r+out)*2};spec.sheet=sheet(parts.map(s=>s.name),[{name:src.series[0].name||src.title||'値',values:parts.map(s=>s.value)}]);
      spec.plots=[{type:kind,hole:60,series:[{col:1,show:'percent',points:parts.map((s,i)=>{const n=nodes.get(s.mark);return {i,fill:fillOf(n),line:strokeOf(n),explosion:emphasis[i]?6/r*100:0}}),
        labels:parts.map(s=>{const t=l.texts.find(t=>t.slice&&t.category===s.index&&(s.index>=0||t.on===s.color));return t?label(t,donut?undefined:'ctr',{format:t.text.includes('.')?'0.0%':'0%'}):null})}]}];
    }else if(kind==='scatter'||kind==='bubble'){
      const bubble=kind==='bubble',points=l.points,[sx,sy]=l.axes,dots=new Map(of('dot').map(d=>[d.category,d])),ax=l.ticks.filter(t=>t.x1===t.x2).map(t=>t.x1),ay=l.ticks.filter(t=>t.y1===t.y2).map(t=>t.y1);if(!points.length)return null;
      const plot=spec.plot={x:Math.min(...ax),y:Math.min(...ay),w:Math.max(...ax)-Math.min(...ax),h:Math.max(...ay)-Math.min(...ay)},first=dotOf(nodes.get(dots.get(points[0].index))),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
      for(const t of l.texts)if(!t.role&&t.bold&&t.category===undefined)keepText(t);for(const s of of('leader'))keep.add(nodes.get(s));
      // 点の名前は、点のすぐ上下左右にあるものだけを、点に付いた名前にする。離して置いたものは、その場所に残す。
      const labels=points.map(p=>{const t=l.texts.find(t=>t.name&&t.category===p.index);if(!t)return null;const half=P.textWidth(t.text,t.size)/2,dx=t.x-p.x,dy=t.y-p.y,at=Math.abs(dy)<1&&Math.abs(Math.abs(dx)-half-p.r-5)<1?dx>0?'r':'l':Math.abs(dx)<1&&Math.abs(Math.abs(dy)-t.size*.6-p.r-5)<1?dy>0?'b':'t':null;if(!at){keepText(t);return null}return label(t,at,{text:t.text})});
      spec.sheet=[['',...src.series.map(s=>s.name)],...points.map(p=>[p.name,p.vx,p.vy,...(bubble?[p.size]:[])])];
      const marks=points.map((p,i)=>{const m=dotOf(nodes.get(dots.get(p.index)));return {i,marker:m,fill:m.fill,line:m.line}}),s={col:2,x:1,amount:3,labels,marker:first,fill:first.fill,line:first.line,points:marks.filter(m=>bubble?!same(m.fill,first.fill):!same(m.marker,first))};
      spec.plots=[{type:kind,axes:[1,2],scale:bubble?Math.max(...points.map(p=>p.r))*2/(.25*Math.min(plot.w,plot.h))*100:0,series:[s]}];
      const axis=(id,cross,s,more)=>valAxis(id,cross,s,{between:'midCat',line:zero,low:true,...more});spec.axes=[axis(1,2,sx,{at:'b'}),axis(2,1,sy,{})];
    }else if(kind==='radar'){
      const [cx,cy]=l.center,r=l.radius,single=src.series.length===1,ticks=l.axis.ticks;
      spec.plot={x:cx-r,y:cy-r,w:r*2,h:r*2};spec.sheet=sheet(src.categories,src.series);
      spec.plots=[{type:'radar',axes:[1,2],series:src.series.map((s,i)=>({...lineSeries(i,i+1,single&&src.showValues?s.values.map(v=>v===null?null:{size:small,bold:true,color:spec.ink,format:formatOf(v,digits)}):[])}))}];
      spec.axes=[catAxis(1,2,{low:false,grid:{...muted,alpha:.3*alpha,width:1},line:null}),valAxis(2,1,{min:0,max:l.axis.max,ticks},{grid:{...muted,alpha:.3*alpha,width:1},low:false})];legend();
    }else return null;

    function bars(horizontal,share){
      const s=share??l.axis,format=share?{format:'0%'}:{};
      // 横向きは、上から順に並べ、目盛りを下に置く。
      spec.axes=horizontal?[catAxis(1,2,{at:'l',reverse:true}),valAxis(2,1,s,{at:'b',crosses:'max',...format})]:[catAxis(1,2),valAxis(2,1,s,format)];
    }
    function halo(t){const n=[...nodes.get(t).parentNode.querySelectorAll('.halo')].find(h=>Math.abs(parseFloat(h.getAttribute('y'))+parseFloat(h.getAttribute('height'))/2-t.y)<1&&Math.abs(parseFloat(h.getAttribute('x'))+parseFloat(h.getAttribute('width'))/2-t.x)<1);if(n)keep.add(n)}
    const f=n=>n===null||n===undefined?'—':P.formatNumber(n,digits),rows=spec.sheet.slice(1).map(r=>`${r[0]} ${r.slice(1).map(f).join('、')}`);
    return {spec,keep,descr:`${src.title?src.title+'。':''}${names[kind]}。${src.unit?`単位は${src.unit}。`:''}${src.series.some(s=>s.name)?`系列は${src.series.map(s=>s.name).filter(Boolean).join('、')}。`:''}${rows.join('。')}`};
  }
  root.PdfPptxGraph={make,names,formatOf,axisFormat};
})(globalThis);
