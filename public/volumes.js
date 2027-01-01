// 箱ひげ図、ツリーマップ、サンキー図の計算と配置。画面にも色にも依存しない。計算の道具（kit）は charts.js から受け取る。
(function(root){
  "use strict";
  const make=({wrap,textWidth,scale,lineOf,words,formatNumber,head,fitted})=>{
    const sum=a=>a.reduce((x,y)=>x+y,0),range=n=>Array.from({length:n},(_,i)=>i),z=v=>Math.round(v*100)/100,clean=v=>Number(v.toPrecision(12))+0,known=v=>v!==null;
    const plainHead=(data,width,sizes,more)=>head({...data,series:[{}]},width,sizes,more);

    // ---- 箱ひげ図 ----
    // 四分位は、中央値で2つに分けた半分ずつの中央値（件数が奇数なら、中央の値はどちらにも入れない）。
    // ひげは、箱の長さの1.5倍までにある、いちばん端の値。その外の値は点にする。
    function quartiles(list){
      const v=[...list].sort((a,b)=>a-b),mid=a=>a.length%2?a[(a.length-1)/2]:clean((a[a.length/2-1]+a[a.length/2])/2),half=Math.floor(v.length/2),q2=mid(v),q1=v.length>1?mid(v.slice(0,half)):q2,q3=v.length>1?mid(v.slice(-half)):q2,reach=(q3-q1)*1.5,near=v.filter(x=>x>=q1-reach-1e-9&&x<=q3+reach+1e-9);
      return {count:v.length,min:v[0],q1,q2,q3,max:v.at(-1),low:near[0],high:near.at(-1),far:v.filter(x=>x<near[0]||x>near.at(-1)),values:v};
    }
    const FEW=5;
    function box(data,width,height,sizes,digits){
      const t=words(data),f=n=>formatNumber(n,digits),small=sizes.h5,line=lineOf(small),h=plainHead(data,width,sizes),groups=data.series.map((s,index)=>({name:s.name,index,...quartiles(s.values.filter(known))})).filter(g=>g.count),all=groups.flatMap(g=>g.values),low=Math.min(...all),high=Math.max(...all);
      const s=low>=0&&low<=high*.35||high<=0&&high>=low*.35?scale(all,5):fitted(all,5),x=Math.max(...s.ticks.map(v=>textWidth(f(v),small)))+8,w=Math.max(60,width-x),slot=w/groups.length,names=groups.map(g=>[...wrap(g.name,small,Math.max(small*3,slot-8)).filter(Boolean),t.items(f(g.count))]),foot=Math.max(...names.map(n=>n.length))*line+6,top=h.top+line*.7,ph=Math.max(130,height-top-foot),at=v=>top+(s.max-v)/(s.max-s.min)*ph,texts=[...h.texts],shapes=[],thick=Math.min(72,slot*.5);
      const ticks=s.ticks.map((v,i)=>({value:v,base:i===0,x1:x,x2:x+w,y1:at(v),y2:at(v)}));s.ticks.forEach(v=>texts.push({x:x-6,y:at(v),text:f(v),size:small,tone:'muted',anchor:'end'}));
      let hidden=false;
      groups.forEach((g,i)=>{
        const c=x+slot*(i+.5),a=c-thick/2,b=c+thick/2,cap=thick*.25;
        if(g.count>=FEW){
          shapes.push({kind:'leader',d:`M${z(c)} ${z(at(g.high))}V${z(at(g.q3))}M${z(c)} ${z(at(g.q1))}V${z(at(g.low))}M${z(c-cap)} ${z(at(g.high))}H${z(c+cap)}M${z(c-cap)} ${z(at(g.low))}H${z(c+cap)}`});
          shapes.push({kind:'box',group:g.index,x:a,w:thick,y:at(g.q3),h:Math.max(1,at(g.q1)-at(g.q3))});
        }
        for(const v of g.count>=FEW?g.far:g.values)shapes.push({kind:'dot',series:0,x:c,y:at(v),r:4,group:g.index,value:v});
        shapes.push({kind:'mark',d:`M${z(a)} ${z(at(g.q2))}H${z(b)}`,group:g.index});
        if(data.showValues){const text=f(g.q2);if(textWidth(text,small)+6<=(slot-thick)/2)texts.push({x:b+5,y:at(g.q2),text,size:small,bold:true,anchor:'start',value:true,group:g.index});else hidden=true}
        names[i].forEach((text,k)=>texts.push({x:c,y:top+ph+6+line*(k+.5),text,size:small,anchor:'middle',bold:k<names[i].length-1,tone:k<names[i].length-1?undefined:'muted',group:g.index}));
      });
      const notes=[...(groups.some(g=>g.count>=FEW)?[t.boxes]:[]),...(groups.some(g=>g.count<FEW)?[t.fewBoxes(FEW)]:[]),...(hidden?[t.omitted]:[])];
      return {...h,ticks,shapes,texts,groups,axis:s,notes,needed:Math.ceil(top+ph+foot),fits:h.fits&&slot>=small*3};
    }

    // ---- ツリーマップ ----
    // 面積を値に比例させ、できるだけ正方形に近づけて敷き詰める。
    // plan には、列の分け方を記録する。again なら、記録した分け方と順番のまま、大きさだけを変える。
    function squarify(items,x,y,w,h,plan=[],again=false){
      const out=[],total=sum(items.map(i=>i.value));let step=0,left=again?[...items]:[...items].sort((a,b)=>b.value-a.value||a.index-b.index),k=total?w*h/total:0;
      while(left.length){
        const tall=again?plan[step].tall:w>=h,side=tall?h:w,worst=row=>{const s=sum(row.map(i=>i.value))*k,thick=s/side;return Math.max(...row.map(i=>{const long=i.value*k/thick;return Math.max(long/thick,thick/long)}))};
        let n=1;if(again)n=plan[step].n;else{while(n<left.length&&worst(left.slice(0,n+1))<=worst(left.slice(0,n)))n++;plan.push({n,tall})}step++;
        const row=left.slice(0,n),thick=sum(row.map(i=>i.value))*k/side;let at=0;
        for(const i of row){const long=i.value*k/thick;out.push(tall?{...i,x,y:y+at,w:thick,h:long}:{...i,x:x+at,y,w:long,h:thick});at+=long}
        if(tall){x+=thick;w-=thick}else{y+=thick;h-=thick}
        left=left.slice(n);
      }
      return out;
    }
    function treemap(data,width,height,sizes,digits){
      const t=words(data),f=n=>formatNumber(n,digits),size=sizes.h4,small=sizes.h5,big=lineOf(size),line=lineOf(small),h=plainHead(data,width,sizes),values=data.series[0].values,total=sum(values.filter(known)),items=data.categories.map((name,index)=>({name,index,value:values[index],group:(data.groups?.[index]??'').trim()})).filter(i=>i.value>0),grouped=items.some(i=>i.group);
      const names=grouped?[...new Set(items.map(i=>i.group))].sort((a,b)=>(a==='')-(b==='')):[''],top=h.top,ph=Math.max(180,height-top),shapes=[],texts=[...h.texts],cells=[],lost=[],unnamed=[],percent=v=>`${(Math.round(v/total*1000)/10).toFixed(1)}%`;
      // 分類の名前の行を引いた残りの面積が、値に比例するように、並べ方を変えずに分類の広さを決め直す。決まらないときは、名前の行をなくす。
      const groups=names.map((name,index)=>({name:name||t.other,index,amount:sum(items.filter(i=>i.group===name).map(i=>i.value)),group:name})),title=a=>a.h>line+14&&textWidth(a.name,small)<=a.w-8?line+2:0,uneven=list=>{const k=list.map(a=>a.w*(a.h-a.room)/a.amount);return Math.max(...k)/Math.min(...k)};
      let areas=[{group:'',index:0,x:0,y:top,w:width,h:ph,room:0}];
      if(grouped){
        const plan=[],first=squarify(groups.map(g=>({...g,value:g.amount})),0,top,width,ph,plan).map(a=>({...a,room:title(a)}));let list=first;
        for(let pass=0;pass<40&&uneven(list)>1.002;pass++){const k=(width*ph-sum(list.map(a=>a.room*a.w)))/total;list=squarify(list.map(a=>({...a,value:a.amount*k+a.room*a.w})),0,top,width,ph,plan,true).map((a,i)=>({...a,room:first[i].room}))}
        areas=uneven(list)<=1.03&&list.every(a=>!a.room||title(a))?list:first.map(a=>({...a,room:0}));
      }
      for(const a of areas){
        const room=a.room,series=grouped?a.index<6?a.index:-1:0;
        if(room)texts.push({x:a.x+4,y:a.y+line/2,text:a.name,size:small,bold:true,anchor:'start',group:a.index});else if(grouped)unnamed.push(a);
        for(const c of squarify(items.filter(i=>i.group===a.group),a.x,a.y+room,a.w,a.h-room)){
          const cell={...c,series,x:c.x+1,y:c.y+1,w:Math.max(.5,c.w-2),h:Math.max(.5,c.h-2)},inner=cell.w-12;cells.push(cell);
          const marked=data.emphasis.includes(c.index),rest=!grouped&&data.emphasis.length>0&&!marked,on=rest?-1:series;
          shapes.push({kind:'bar',series,category:c.index,value:c.value,flat:true,x:cell.x,y:cell.y,w:cell.w,h:cell.h,...(rest?{tone:'rest'}:{})});
          // 分類の色があるときは、色を消さずに太い枠で強調する。
          if(grouped&&marked)shapes.push({kind:'mark',category:c.index,d:`M${z(cell.x+1.5)} ${z(cell.y+1.5)}H${z(cell.x+cell.w-1.5)}V${z(cell.y+cell.h-1.5)}H${z(cell.x+1.5)}Z`});
          const figures=data.showValues?[`${f(c.value)}（${percent(c.value)}）`,f(c.value)].map(s=>data.lang==='en'?s.replace('（',' (').replace('）',')'):s):[],shown=figures.find(s=>textWidth(s,small)<=inner);let fit=null;
          for(const [s,tall] of [[size,big],[small,line]]){const rows=wrap(c.name,s,Math.max(s,inner));if(s===size&&rows.length>wrap(c.name,small,Math.max(small,inner)).length)continue;const need=rows.length*tall+(shown?line:0)+8;if(rows.every(r=>textWidth(r,s)<=inner)&&rows.length<=3&&need<=cell.h&&(shown||!data.showValues)){fit={rows,s,tall};break}}
          if(!fit){lost.push(`${c.name} ${f(c.value)}`);continue}
          fit.rows.forEach((text,k)=>texts.push({x:cell.x+6,y:cell.y+5+fit.tall*(k+.5),text,size:fit.s,bold:true,anchor:'start',on,category:c.index}));
          if(shown)texts.push({x:cell.x+6,y:cell.y+5+fit.tall*fit.rows.length+line/2,text:shown,size:small,anchor:'start',on,category:c.index,value:true});
        }
      }
      const gone=values.filter(v=>v===null||v===0).length,notes=[t.areas(`${f(clean(total))}${data.unit??''}`),...unnamed.map(a=>t.inGroup(a.name,items.filter(i=>i.group===a.group).map(i=>i.name))),...(lost.length?[t.smallAreas(lost)]:[]),...(gone?[t.noAmount(gone)]:[])];
      return {...h,ticks:[],legend:[],shapes,texts,cells,areas,total,lost,colored:grouped,notes,needed:Math.ceil(top+ph),fits:h.fits&&width>=160};
    }

    // ---- サンキー図 ----
    // 元と先の名前から、要素と流れを作る。同じ元と先は足し合わせる。
    function flowsOf(data){
      const names=[],same=new Map(),id=s=>{const k=s.normalize('NFKC').replace(/\s/g,'');if(!same.has(k)){same.set(k,names.length);names.push(s.trim())}return same.get(k)},links=[];
      data.categories.forEach((c,index)=>{const value=data.series[0].values[index];if(!value)return;const from=id(c),to=id(data.targets[index]),old=links.find(l=>l.from===from&&l.to===to);if(old){old.value=clean(old.value+value);old.rows.push(index)}else links.push({from,to,value,rows:[index]})});
      const layer=names.map(()=>0);let loop=links.some(l=>l.from===l.to);
      for(let pass=0;pass<=names.length&&!loop;pass++){let moved=false;for(const l of links)if(layer[l.to]<=layer[l.from]){layer[l.to]=layer[l.from]+1;moved=true}if(!moved)break;if(pass===names.length)loop=true}
      const nodes=names.map((name,i)=>{const into=clean(sum(links.filter(l=>l.to===i).map(l=>l.value))),out=clean(sum(links.filter(l=>l.from===i).map(l=>l.value)));return {name,index:i,layer:layer[i],into,out,value:Math.max(into,out)}});
      return {nodes,links,loop,layers:Math.max(...layer)+1};
    }
    function sankey(data,width,height,sizes,digits){
      const t=words(data),f=n=>formatNumber(n,digits),small=sizes.h5,line=lineOf(small),h=plainHead(data,width,sizes),{nodes,links,layers}=flowsOf(data),THICK=14,texts=[...h.texts],shapes=[];
      const label=(n,w)=>[...wrap(n.name,small,Math.max(small*3,w)),...(data.showValues?[f(n.value)]:[])],side=Math.min(width*.24,small*11),last=layers-1,written=nodes.map(n=>label(n,n.layer===0||n.layer===last?side:Math.max(small*4,(width-side*2)/last-THICK-12))),wide=k=>Math.max(0,...nodes.filter(n=>n.layer===k).map(n=>Math.max(...written[n.index].map(s=>textWidth(s,small))))),left=wide(0)+8,right=wide(last)+8,step=(width-left-right-THICK)/last,x=k=>left+step*k;
      // 段を飛ばす流れには、通り道を1つ置く。ほかの要素の上を通らないようにするため。
      const columns=range(layers).map(k=>nodes.filter(n=>n.layer===k).map(n=>({node:n,value:n.value,tall:written[n.index].length*line,links:[]}))),itemOf=new Map(columns.flat().map(i=>[i.node.index,i]));
      const routes=links.map(l=>{const a=nodes[l.from].layer,b=nodes[l.to].layer,mid=range(b-a-1).map(i=>{const item={value:l.value,tall:0};columns[a+1+i].push(item);return item});return [itemOf.get(l.from),...mid,itemOf.get(l.to)]});
      const order=()=>columns.forEach(c=>c.forEach((i,k)=>{i.k=k})),near=(item,down)=>routes.flatMap((r,i)=>{const k=r.indexOf(item),o=k<0?null:r[k+(down?-1:1)];return o?[[o.k,links[i].value]]:[]});order();
      const crossing=()=>{let c=0;for(let k=0;k<last;k++){const e=routes.flatMap(r=>{const i=r.findIndex(n=>columns[k].includes(n));return i>=0&&r[i+1]?[[r[i].k,r[i+1].k]]:[]});for(let i=0;i<e.length;i++)for(let j=i+1;j<e.length;j++)if((e[i][0]-e[j][0])*(e[i][1]-e[j][1])<0)c++}return c};
      let best=columns.map(c=>[...c]),least=crossing();
      for(let pass=0;pass<12&&least;pass++){const down=pass%2===0;for(const k of down?range(layers).slice(1):range(last).reverse()){const mean=new Map(columns[k].map(i=>{const n=near(i,down),w=sum(n.map(a=>a[1]));return [i,w?sum(n.map(a=>a[0]*a[1]))/w:i.k]}));columns[k].sort((a,b)=>mean.get(a)-mean.get(b));columns[k].forEach((i,j)=>{i.k=j})}const c=crossing();if(c<least){least=c;best=columns.map(c=>[...c])}}
      best.forEach((c,k)=>{columns[k]=c});order();
      // 端の段の名前は横に、途中の段の名前は上に書く。
      const GAP=10,end=k=>k===0||k===last,slot=(i,k,scale)=>i.node?end(k)?Math.max(i.value*scale,i.tall):i.value*scale+i.tall:i.value*scale,column=(k,scale)=>sum(columns[k].map(i=>slot(i,k,scale)))+GAP*(columns[k].length-1),base=Math.max(...range(layers).map(k=>column(k,0))),ph=Math.max(150,base+80,height-h.top);
      let lo=0,hi=ph/Math.max(...range(layers).map(k=>sum(columns[k].map(i=>i.value))));for(let i=0;i<50;i++){const m=(lo+hi)/2;if(range(layers).every(k=>column(k,m)<=ph))lo=m;else hi=m}
      const unit=lo;columns.forEach((c,k)=>{const spare=ph-column(k,unit),gap=c.length>1?GAP+Math.min(spare/(c.length-1),28):0;let y=h.top+(spare-(gap-GAP)*(c.length-1))/2;for(const i of c){const s=slot(i,k,unit),tall=i.value*unit;i.x=x(k);i.y=i.node&&!end(k)?y+i.tall:y+(s-tall)/2;i.h=tall;y+=s+(c.length>1?gap:0)}});
      // 帯。元の側も先の側も、相手の上下の順に並べる。
      const placed=routes.map(r=>r.map(i=>i.y)),from=new Map(),to=new Map();
      for(const item of columns.flat()){if(!item.node)continue;let a=item.y,b=item.y;const out=routes.map((r,i)=>[r,i]).filter(([r])=>r[0]===item).sort((p,q)=>p[0][1].y-q[0][1].y),into=routes.map((r,i)=>[r,i]).filter(([r])=>r.at(-1)===item).sort((p,q)=>p[0].at(-2).y-q[0].at(-2).y);for(const [,i] of out){from.set(i,a);a+=links[i].value*unit}for(const [,i] of into){to.set(i,b);b+=links[i].value*unit}}
      const marked=data.emphasis.length>0;
      routes.forEach((r,i)=>{
        const ys=placed[i],end=r.length-1,tall=links[i].value*unit,bend=(k,y,z1)=>{const a=r[k].x+THICK,b=r[k+1].x,m=z((a+b)/2);return z1?`C${m} ${z(ys[k+1]+y)} ${m} ${z(ys[k]+y)} ${z(a)} ${z(ys[k]+y)}`:`C${m} ${z(ys[k])} ${m} ${z(ys[k+1])} ${z(b)} ${z(ys[k+1])}`};ys[0]=from.get(i);ys[end]=to.get(i);
        let d=`M${z(r[0].x+THICK)} ${z(ys[0])}`;for(let k=0;k<end;k++)d+=(k?`H${z(r[k].x+THICK)}`:'')+bend(k);
        d+=`V${z(ys[end]+tall)}`;for(let k=end-1;k>=0;k--)d+=bend(k,tall,true)+(k?`H${z(r[k].x)}`:'');d+='Z';
        const strong=links[i].rows.some(n=>data.emphasis.includes(n));shapes.push({kind:'area',series:0,opacity:marked&&strong?.65:.3,d,link:i,tall,...(marked&&!strong?{tone:'rest'}:{})});
      });
      for(const [k,c] of columns.entries())for(const i of c)if(i.node){
        shapes.push({kind:'bar',series:0,flat:true,value:i.value,node:i.node.index,x:i.x,y:i.y,w:THICK,h:Math.max(1,i.h)});
        const rows=written[i.node.index];rows.forEach((text,j)=>texts.push({x:k===0?i.x-8:k===last?i.x+THICK+8:i.x,y:end(k)?i.y+i.h/2+(j-(rows.length-1)/2)*line:i.y-i.tall+line*(j+.5),text,size:small,bold:j<rows.length-1||!data.showValues,anchor:k===0?'end':'start',node:i.node.index}));
      }
      const uneven=nodes.filter(n=>n.into&&n.out&&Math.abs(n.into-n.out)>1e-9*n.value),gone=data.series[0].values.filter(v=>!v).length,notes=[...(uneven.length?[t.uneven(uneven.map(n=>t.inOut(n.name,f(n.into),f(n.out))))]:[]),...(gone?[t.noAmount(gone)]:[])];
      return {...h,ticks:[],legend:[],shapes,texts,nodes,links,columns,unit,cross:least,uneven,notes,needed:Math.ceil(h.top+ph),fits:h.fits&&step>=THICK+small*4+6};
    }
    return {layouts:{box,treemap,sankey},quartiles,squarify,flowsOf};
  };
  if(typeof module!=="undefined")module.exports=make;else root.PdfVolumes=make;
})(globalThis);
