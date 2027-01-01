// 関係図（木、つながり、担当の帯、分岐、ネットワーク、マインドマップ、中心と周り、ピラミッド、ベン図）の位置を計算する。
// 画面にも色にも依存しない。描くのは parts.js の sceneEl にまかせる。線は、箱のない所だけを通す。
(function(root){
  "use strict";
  const PAD=10,ICON=44;
  const sum=a=>a.reduce((x,y)=>x+y,0),clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),range=n=>Array.from({length:n},(_,i)=>i);

  // ---- 層に分ける配置。along は流れの向き、across はそれに直交する向き ----
  // 輪になったつながりは、戻る線を逆向きとみなして層を決め、描くときに元の向きへ戻す。
  function acyclic(n,links){
    const out=range(n).map(()=>[]),state=Array(n).fill(0),back=new Set();links.forEach((l,i)=>out[l.from].push(i));
    const visit=v=>{state[v]=1;for(const i of out[v]){const t=links[i].to;if(state[t]===1)back.add(i);else if(!state[t])visit(t)}state[v]=2};
    const into=Array(n).fill(0);links.forEach(l=>into[l.to]++);
    for(const v of range(n).sort((a,b)=>(into[a]>0)-(into[b]>0)||a-b))if(!state[v])visit(v);
    return links.map((l,i)=>back.has(i)?{...l,index:i,a:l.to,b:l.from,back:true}:{...l,index:i,a:l.from,b:l.to});
  }
  // 層の番号。1つの層（担当の帯があるときは、帯ごと）に cap 個まで置く。
  function layering(n,edges,cap,lane){
    const into=range(n).map(()=>[]),next=range(n).map(()=>[]),layer=Array(n).fill(-1),used=new Map(),key=(l,v)=>l+':'+(lane?lane[v]:0);
    for(const e of edges){into[e.b].push(e.a);next[e.a].push(e.b)}
    const far=Array(n).fill(-1),depth=v=>far[v]>=0?far[v]:(far[v]=0,far[v]=next[v].length?1+Math.max(...next[v].map(depth)):0);range(n).forEach(depth);
    const left=into.map(a=>a.length),ready=range(n).filter(v=>!left[v]);
    while(ready.length){
      ready.sort((a,b)=>far[b]-far[a]||a-b);const v=ready.shift();let l=into[v].length?Math.max(...into[v].map(u=>layer[u]))+1:0;
      while((used.get(key(l,v))??0)>=cap)l++;
      layer[v]=l;used.set(key(l,v),(used.get(key(l,v))??0)+1);for(const t of next[v])if(!--left[t])ready.push(t);
    }
    // 入る線のない箱は、つながる先の近くへ下げる。
    for(const v of range(n).filter(v=>!into[v].length&&next[v].length).sort((a,b)=>layer[b]-layer[a])){
      const last=Math.min(...next[v].map(t=>layer[t]))-1;
      for(let l=last;l>layer[v];l--)if((used.get(key(l,v))??0)<cap){used.set(key(layer[v],v),used.get(key(layer[v],v))-1);layer[v]=l;used.set(key(l,v),(used.get(key(l,v))??0)+1);break}
    }
    const names=[...new Set(layer)].sort((a,b)=>a-b);return layer.map(l=>names.indexOf(l));
  }
  // 並び順を守りながら、望む位置にできるだけ近づける（隣どうしをまとめて平均する方法）。
  function settle(items,want,weight,sep,lo,hi){
    const offset=[0];for(let i=1;i<items.length;i++)offset.push(offset[i-1]+sep(items[i-1],items[i]));
    const groups=[];items.forEach((_,i)=>{let g={v:want[i]-offset[i],w:weight[i],n:1};while(groups.length&&groups.at(-1).v>=g.v){const p=groups.pop();g={v:(p.v*p.w+g.v*g.w)/(p.w+g.w),w:p.w+g.w,n:p.n+g.n}}groups.push(g)});
    const first=lo+items[0].across/2,last=hi-items.at(-1).across/2-offset.at(-1),out=[];for(const g of groups)for(let k=0;k<g.n;k++)out.push(clamp(g.v,first,Math.max(first,last))+offset[out.length]);
    return out;
  }
  // size(i) は箱の大きさ {along,across}、labels[i] は線の名前の大きさ。
  function layered({n,links,size,labelSize,limit,cap,lane,laneCount=1,gap=24,stretch=false,lanePad=12,turned=false}){
    const edges=acyclic(n,links),layer=layering(n,edges,cap,lane),last=Math.max(...layer),labelled=new Set(edges.filter(e=>labelSize[e.index]).map(e=>layer[e.a])),at=[];let count=0;
    for(let l=0;l<=last;l++){at.push(count++);if(labelled.has(l))count++}
    const rows=range(count).map(()=>[]),laneOf=v=>lane?lane[v]:0,items=range(n).map(v=>({node:v,...size(v),lane:laneOf(v),ups:[],downs:[]}));items.forEach((it,v)=>rows[at[layer[v]]].push(it));
    const chains=edges.map(e=>{
      const chain=[items[e.a]],from=at[layer[e.a]],to=at[layer[e.b]],home=laneOf(e.a);
      for(let r=from+1;r<to;r++){const label=r===from+1&&labelSize[e.index],it={edge:e.index,lane:home,ups:[],downs:[],...(label?{label:true,...label}:{across:4,along:0})};rows[r].push(it);chain.push(it)}
      chain.push(items[e.b]);for(let i=1;i<chain.length;i++){chain[i-1].downs.push(chain[i]);chain[i].ups.push(chain[i-1])}
      return chain;
    });
    // 並び順。上下の隣の平均で並べ替えを繰り返し、交わりがいちばん少ないものを使う。
    const index=()=>rows.forEach(r=>r.forEach((it,i)=>{it.i=i}));
    const crossings=()=>{let c=0;rows.forEach(r=>{const p=r.flatMap(it=>it.downs.map(d=>[it.i,d.i]));for(let i=0;i<p.length;i++)for(let j=i+1;j<p.length;j++)if((p[i][0]-p[j][0])*(p[i][1]-p[j][1])<0)c++});return c};
    rows.forEach(r=>r.sort((a,b)=>a.lane-b.lane));index();let best={c:crossings(),order:rows.map(r=>[...r])};
    for(let pass=0;pass<14&&best.c;pass++){
      const down=pass%2===0,order=down?range(count):range(count).reverse();
      for(const r of order){const mean=it=>{const near=down?it.ups:it.downs;return near.length?sum(near.map(x=>x.i))/near.length:it.i},m=new Map(rows[r].map(it=>[it,mean(it)]));rows[r].sort((a,b)=>a.lane-b.lane||m.get(a)-m.get(b)||a.i-b.i);rows[r].forEach((it,i)=>{it.i=i})}
      const c=crossings();if(c<best.c)best={c,order:rows.map(r=>[...r])};
    }
    best.order.forEach((r,i)=>{rows[i]=r});index();
    const sep=(a,b)=>(a.across+b.across)/2+(a.node!==undefined&&b.node!==undefined?gap:12),packed=r=>r.length?sum(r.map(it=>it.across))+sum(r.slice(1).map((it,i)=>sep(r[i],it)-(r[i].across+it.across)/2)):0;
    // 帯の幅。帯がなければ、全体を1つの帯とみなす。
    const lanes=range(laneCount).map(k=>Math.max(40,...rows.map(r=>packed(r.filter(it=>it.lane===k))))+(lane?lanePad*2:0)),laneGap=lane?8:0,wide=sum(lanes)+laneGap*(laneCount-1);
    if(lane){const spare=Math.max(0,(stretch?limit:wide)-wide)/laneCount;lanes.forEach((w,k)=>{lanes[k]=w+spare})}else lanes[0]=Math.max(lanes[0],limit);
    const starts=[];lanes.reduce((x,w)=>(starts.push(x),x+w+laneGap),0);
    const bound=k=>[starts[k]+(lane?lanePad:0),starts[k]+lanes[k]-(lane?lanePad:0)],segments=rows.map(r=>range(laneCount).map(k=>r.filter(it=>it.lane===k)).filter(s=>s.length));
    for(const s of segments.flat()){const [lo,hi]=bound(s[0].lane),want=s.map(()=>(lo+hi)/2);settle(s,want,s.map(()=>1),sep,lo,hi).forEach((x,i)=>{s[i].x=x})}
    for(let pass=0;pass<24;pass++){
      const down=pass%2===0;
      for(const r of down?range(count):range(count).reverse())for(const s of segments[r]){
        const near=it=>pass>=18?[...it.ups,...it.downs]:down?it.ups:it.downs,[lo,hi]=bound(s[0].lane);
        settle(s,s.map(it=>near(it).length?sum(near(it).map(x=>x.x))/near(it).length:it.x),s.map(it=>near(it).length?(it.node===undefined?4:1)*near(it).length:.1),sep,lo,hi).forEach((x,i)=>{s[i].x=x});
      }
    }
    // 線の出入り口。相手の位置の順に箱の辺へ並べ、まっすぐ引ける所ではまっすぐにする。
    const ports=new Map(),key=(it,side,e)=>`${side}:${e}:${it.node}`,inner=it=>[it.x-it.across/2+10,it.x+it.across/2-10];
    const assign=side=>{for(const it of items){
      const list=chains.flatMap((c,e)=>side==='down'&&c[0]===it?[[e,c[1]]]:side==='up'&&c.at(-1)===it?[[e,c.at(-2)]]:[]);if(!list.length)continue;
      const [lo,hi]=inner(it),want=([e,o])=>{
        const x=o.node===undefined?o.x:ports.get(key(o,side==='down'?'up':'down',e))??clamp(it.x,Math.min(...inner(o)),Math.max(...inner(o)));return x>=lo&&x<=hi?x:it.x;
      };
      list.sort((a,b)=>a[1].x-b[1].x||want(a)-want(b)||a[0]-b[0]);const gap=Math.min(14,(hi-lo)/Math.max(1,list.length-1));
      settle(list.map(()=>({across:0})),list.map(want),list.map(([,o])=>o.node===undefined?1:3),()=>gap,lo,hi).forEach((x,i)=>ports.set(key(it,side,list[i][0]),x));
    }};
    assign('down');assign('up');
    // 何段も通り抜ける線は、ほかの箱に当たらない限りまっすぐにそろえ、折れる回数を減らす。できれば口の真下に置く。
    for(const [e,c] of chains.entries()){
      const mid=c.slice(1,-1);if(!mid.length)continue;
      const free=it=>{const r=rows.find(r=>r.includes(it)),i=r.indexOf(it),[lo,hi]=bound(it.lane);return [Math.max(lo+it.across/2,r[i-1]?r[i-1].x+sep(r[i-1],it):-Infinity),Math.min(hi-it.across/2,r[i+1]?r[i+1].x-sep(it,r[i+1]):Infinity)]};
      for(let i=0;i<mid.length;){
        let [lo,hi]=free(mid[i]),j=i+1;if(lo>hi){i++;continue}
        for(;j<mid.length;j++){const [l,h]=free(mid[j]);if(Math.max(lo,l)>Math.min(hi,h))break;lo=Math.max(lo,l);hi=Math.min(hi,h)}
        const now=sum(mid.slice(i,j).map(it=>it.x))/(j-i),near=[...(i===0?[ports.get(key(c[0],'down',e))]:[]),...(j===mid.length?[ports.get(key(c.at(-1),'up',e))]:[])],x=near.find(x=>x>=lo&&x<=hi&&Math.abs(x-now)<=60)??clamp(now,lo,hi);
        for(const it of mid.slice(i,j))it.x=x;i=j;
      }
    }
    assign('down');assign('up');assign('down');
    const portAt=(it,side,e)=>it.node===undefined?it.x:ports.get(key(it,side,e));
    // 層の間の通り道。横に動く線を段に分け、重ならないようにする。
    const channels=range(Math.max(0,count-1)).map(r=>{
      const moves=chains.flatMap((c,e)=>c.slice(1).flatMap((to,i)=>rows[r].includes(c[i])&&rows[r+1].includes(to)?[{e,i,x1:portAt(c[i],'down',e),x2:portAt(to,'up',e)}]:[]));
      // 上の口と下の口が同じ位置にある別の線は、口をずらして、縦の線が重ならないようにする。
      for(let pass=0;pass<12;pass++){let moved=false;for(const a of moves)for(const b of moves)if(a!==b&&Math.abs(a.x1-b.x2)<5&&!(Math.abs(a.x1-a.x2)<.5&&Math.abs(b.x1-b.x2)<.5)){
        const c=chains[b.e][b.i+1],o=chains[a.e][a.i],free=(x,list,me)=>list.every(m=>m===me||Math.abs(m.x1-x)>=5&&Math.abs(m.x2-x)>=5);
        for(const [it,m,k] of [[c,b,'x2'],[o,a,'x1']]){if(it.node===undefined)continue;const x=[6,-6,9,-9,12,-12,15,-15,20,-20,26,-26].map(d=>m[k]+d).find(x=>Math.abs(x-it.x)<=it.across/2-6&&free(x,moves,m));if(x!==undefined){m[k]=x;ports.set(key(it,k==='x2'?'up':'down',m.e),x);moved=true;break}}
      }if(!moved)break}
      const bends=moves.filter(m=>Math.abs(m.x1-m.x2)>=.5),right=bends.filter(m=>m.x2>m.x1).sort((a,b)=>b.x1-a.x1),left2=bends.filter(m=>m.x2<m.x1).sort((a,b)=>a.x1-b.x1),order=[...right,...left2];
      // a の上の口と b の下の口が近いときは、a を上の段にする。
      for(let pass=0;pass<order.length;pass++){let swapped=false;for(let i=0;i<order.length;i++)for(let j=i+1;j<order.length;j++)if(Math.abs(order[j].x1-order[i].x2)<5&&Math.abs(order[i].x1-order[j].x2)>=5){const [m]=order.splice(j,1);order.splice(i,0,m);swapped=true}if(!swapped)break}
      let tracks=0;const placed=[];
      for(const m of order){const a=Math.min(m.x1,m.x2)-6,b=Math.max(m.x1,m.x2)+6,low=Math.max(-1,...placed.filter(p=>p.a<b&&a<p.b).map(p=>p.t));const t=low+1;placed.push({a,b,t});m.t=t;tracks=Math.max(tracks,t+1)}
      const tip=moves.some(m=>{const c=chains[m.e],back=edges[m.e].back;return back?c[m.i].node!==undefined&&m.i===0:c[m.i+1].node!==undefined});return {moves,tracks,tip,size:tip?Math.max(26,tracks*9+20):Math.max(14,tracks*9+8)};
    });
    const thick=rows.map(r=>Math.max(0,...r.map(it=>it.along))),tops=[];let y=0;rows.forEach((_,r)=>{tops.push(y);y+=thick[r]+(channels[r]?.size??0)});
    return {edges,chains,items,rows,channels,thick,tops,lanes,starts,portAt,cross:best.c,along:y,across:lane?sum(lanes)+laneGap*(laneCount-1):Math.max(...rows.map(packed)),layers:last+1};
  }
  // 決まった位置から、線の通る点を作る。spare は、層の間に足す余白。
  function trace(l,spare=0){
    const tops=l.tops.map((y,r)=>y+spare*r),mid=(it,r)=>tops[r]+l.thick[r]/2,rowOf=new Map(l.rows.flatMap((r,i)=>r.map(it=>[it,i])));
    const paths=l.edges.map((e,k)=>{
      const chain=l.chains[k],points=[];
      for(let i=0;i<chain.length-1;i++){
        const a=chain[i],b=chain[i+1],r=rowOf.get(a),ch=l.channels[r],m=ch.moves.find(m=>m.e===k&&m.i===i),y1=a.node===undefined?mid(a,r):mid(a,r)+a.along/2,y2=b.node===undefined?mid(b,r+1):mid(b,r+1)-b.along/2,base=tops[r]+l.thick[r]+(ch.size+9-ch.tracks*9)/2+(ch.tip?ch.moves.some(x=>l.edges[x.e].back&&x.i===0)?2:-3:0)+spare*.5,y=base+m.t*9;
        const x1=m.x1,x2=m.x2;points.push([x1,y1]);if(Math.abs(x1-x2)>=.5)points.push([x1,y],[x2,y]);points.push([x2,y2]);
      }
      const neat=points.filter((p,i)=>!i||Math.hypot(p[0]-points[i-1][0],p[1]-points[i-1][1])>.01).filter((p,i,a)=>!(a[i-1]&&a[i+1]&&(Math.abs(a[i-1][0]-p[0])<.01&&Math.abs(a[i+1][0]-p[0])<.01||Math.abs(a[i-1][1]-p[1])<.01&&Math.abs(a[i+1][1]-p[1])<.01)));
      const tag=chain.find(it=>it.label);return {link:e.index,points:e.back?neat.reverse():neat,label:tag?{x:tag.x,y:mid(tag,rowOf.get(tag))}:null};
    });
    return {paths,boxes:l.items.map(it=>({x:it.x,y:mid(it,rowOf.get(it))})),along:l.along+spare*(l.rows.length-1)};
  }

  const make=({textWidth,lineOf,words,fold,framed})=>{
    // 箱の中身。画像、名前、説明の順に積む。
    function cellOf(node,w,big,small){
      const inner=Math.max(big,w-PAD*2),head=node.head?fold(node.head,big,inner):[],body=node.body?node.body.split('\n').filter(s=>s.trim()).flatMap(s=>fold(s,small,Math.max(small,inner))):[],rows=[];let y=0;
      if(node.image){y+=ICON+6}
      for(const text of head){rows.push({text,size:big,bold:true,y:y+lineOf(big)/2});y+=lineOf(big)}
      if(body.length){if(head.length)y+=2;for(const text of body){rows.push({text,size:small,y:y+lineOf(small)/2});y+=lineOf(small)}}
      return {rows,h:y,image:node.image,inner};
    }
    const heightOf=c=>c.h+PAD*2;
    function put(out,cell,box,i,{tone='surface',kind='box',round=false,align='middle'}={}){
      const on=tone==='mark',y=box.y+(box.h-cell.h)/2;out.shapes.push({kind,tone,round,node:i,...box});
      if(cell.image)out.shapes.push({kind:'image',image:cell.image,node:i,x:box.x+(box.w-ICON*1.5)/2,y,w:ICON*1.5,h:ICON});
      for(const r of cell.rows)out.texts.push({x:align==='middle'?box.x+box.w/2:box.x+PAD,y:y+r.y,text:r.text,size:r.size,bold:r.bold,anchor:align,tone:on?'onMark':undefined,node:i});
    }
    const sizesOf=s=>[[s.h4,s.h5],...(s.h5<s.h4?[[s.h5,s.h5]]:[])];
    const flip=p=>[p[1],p[0]];

    // ---- つながりの図。箱の幅、文字の段階、向きを変えて試し、いちばん収まりのよいものを使う ----
    function graph(data,width,height,sizes){
      const t=words(data),n=data.nodes.length,show=data.showLabels!==false,links=data.links??[],grouped=data.nodes.some(s=>s.group),lanes=grouped?[...new Set(data.nodes.map(s=>s.group??''))].sort((a,b)=>(a==='')-(b==='')):null;
      const joined=new Set(links.flatMap(l=>[l.from,l.to])),alone=grouped?[]:range(n).filter(i=>!joined.has(i)),inside=range(n).filter(i=>grouped||joined.has(i)),number=new Map(inside.map((v,i)=>[v,i]));
      const own=links.map(l=>({from:number.get(l.from),to:number.get(l.to),label:show?l.label??'':''})),names=lanes?inside.map(v=>lanes.indexOf(data.nodes[v].group??'')):null,plans=[];
      const pick=data.direction==='down'?[false]:data.direction==='right'?[true]:[false,true];
      for(const [level,[big,small]] of sizesOf(sizes).entries())for(const turned of pick){
        const widths=[...new Set([220,180,150,125,Math.ceil(big*5+PAD*2)])].filter(w=>w>=big*5+PAD*2&&w<=width);
        for(const w of widths.length?widths:[width]){
          const cells=data.nodes.map(s=>cellOf(s,w,big,small)),tall=Math.max(...inside.map(i=>heightOf(cells[i])),0),head=lanes?.some(Boolean)?turned?Math.min(110,small*7):Math.max(...lanes.map(s=>fold(s,small,Math.max(small*4,width/lanes.length-16)).length))*lineOf(small)+10:0;
          const tags=own.map(l=>{if(!l.label)return null;const lines=fold(l.label,small,turned?small*7:small*9),box={w:Math.max(...lines.map(s=>textWidth(s,small)))+8,h:lines.length*lineOf(small)+2};return {lines,...(turned?{along:box.w,across:box.h}:{across:box.w,along:box.h})}});
          const room=turned?Math.max(height,60)-(alone.length?60:0):width,each=turned?tall+16:w+24,caps=lanes?[1,2]:[...new Set([Math.max(1,Math.floor((room+24)/each)),Math.max(1,Math.floor((room+24)/each)-1),Math.max(1,Math.ceil(Math.sqrt(inside.length)))])];
          if(!inside.length){plans.push({score:level*150-w*.1,alone:true,cells,w,big,small,turned:false});break}
          for(const cap of caps){
            const l=layered({n:inside.length,links:own,size:i=>turned?{along:w,across:heightOf(cells[inside[i]])}:{along:heightOf(cells[inside[i]]),across:w},labelSize:tags,limit:turned?0:width,cap,lane:names,laneCount:lanes?.length??1,gap:turned?16:24,stretch:!turned,turned});
            const edge=lanes?12:0,used=turned?l.along+head+edge:l.across,needed=turned?l.across:l.along+head+edge,over=Math.max(0,used-width);
            plans.push({score:over*1000+(needed>height+1?600:0)+Math.max(0,needed-height)*4+l.cross*30+level*150+(220-w)*.25+needed*.05+(turned&&data.form!=='lanes'?12:0),l,cells,tags,w,big,small,turned,head,over});
          }
        }
      }
      const best=plans.sort((a,b)=>a.score-b.score)[0],{l,cells,tags,w,big,small,turned,head}=best,out={shapes:[],texts:[]};let needed=0;
      if(l){
        const edge=lanes?12:0,flat=turned?l.across:l.along+head+edge,down=!turned,free=Math.max(0,Math.min((down?height-flat:width-l.along-head-edge)/Math.max(1,l.rows.length-1),24)),d=trace(l,free),to=p=>turned?[p[1]+head,p[0]]:[p[0],p[1]+head],ends=down?d.along+head+edge:l.across;
        if(lanes)lanes.forEach((name,k)=>{
          const box=turned?{x:0,y:l.starts[k],w:width,h:l.lanes[k]}:{x:l.starts[k],y:0,w:l.lanes[k],h:ends};if(!name)return;
          out.shapes.push({kind:'region',tone:'surface',lane:k,...box});const lines=fold(name,small,turned?head-14:box.w-16);
          lines.forEach((text,i)=>out.texts.push({x:turned?8:box.x+box.w/2,y:turned?box.y+box.h/2+(i-(lines.length-1)/2)*lineOf(small):5+lineOf(small)*(i+.5),text,size:small,bold:true,anchor:turned?'start':'middle',lane:k}));
        });
        // 帯がなく左右に余るときは、全体を中央に寄せる。
        const xs=turned?null:inside.map((_,i)=>d.boxes[i].x),off=turned||lanes?[0,0]:[clamp(width/2-(Math.min(...xs)+Math.max(...xs))/2,-(Math.min(...xs)-w/2),width-Math.max(...xs)-w/2),0],low=turned&&!lanes?Math.min(...d.boxes.map((b,i)=>b.y===undefined?0:b.x-heightOf(cells[inside[i]])/2),...d.paths.flatMap(p=>p.points.map(q=>q[0])),...d.paths.flatMap(p=>p.label?[p.label.x-lineOf(small)]:[])):0;
        const move=p=>{const [x,y]=to(p);return [x+off[0],y-low]};
        // はみ出した線があれば、寄せるのをやめる。
        const wide=turned||lanes?null:d.paths.flatMap(p=>[...p.points.map(q=>q[0]),...(p.label?[p.label.x-tags[p.link].across/2,p.label.x+tags[p.link].across/2]:[])]);if(wide?.length){off[0]=clamp(off[0],-Math.min(...wide),Math.max(-Math.min(...wide),width-Math.max(...wide)))}
        for(const p of d.paths)out.shapes.push({kind:'line',points:p.points.map(move),arrow:data.arrows!==false,tone:'accent',link:p.link,thin:true});
        inside.forEach((v,i)=>{const [x,y]=move([d.boxes[i].x,d.boxes[i].y]),h=heightOf(cells[v]);put(out,cells[v],{x:x-w/2,y:y-h/2,w,h},v,{tone:lanes&&data.nodes[v].group?'none':'surface',kind:data.nodes[v].ask?'hex':'box',thin:true})});
        for(const p of d.paths)if(p.label){const [x,y]=move([p.label.x,p.label.y]),lines=tags[p.link].lines;lines.forEach((text,k)=>out.texts.push({x,y:y+(k-(lines.length-1)/2)*lineOf(small),text,size:small,anchor:'middle',halo:true,...(lines.length>1?{tall:lineOf(small)+2}:{}),on:out.shapes.some(s=>s.kind==='region'&&x>s.x&&x<s.x+s.w&&y>s.y&&y<s.y+s.h)?undefined:'bg',link:p.link}))}
        const all=[...out.shapes.flatMap(s=>s.points?s.points.map(q=>q[1]):[s.y+s.h]),...out.texts.map(s=>s.y+s.size*.6)];needed=Math.max(...all)+1;
      }
      // つながりのない箱は、下に格子で並べる。
      if(alone.length){
        const gap=16,columns=Math.min(alone.length,Math.max(1,Math.floor((width+gap)/(w+gap)))),x0=(width-(w*columns+gap*(columns-1)))/2;let y=needed?needed+24:0;
        for(let i=0;i<alone.length;i+=columns){const row=alone.slice(i,i+columns),h=Math.max(...row.map(v=>heightOf(cells[v])));row.forEach((v,k)=>put(out,cells[v],{x:x0+k*(w+gap),y,w,h},v));y+=h+gap}
        needed=y-gap;
      }
      return {...out,needed,fits:!(best.over>1)&&w<=width,cross:l?.cross??0,turned,level:big===sizes.h4?0:1};
    }

    // ---- 木 ----
    function forest(nodes){
      const kids=nodes.map(()=>[]),roots=[];nodes.forEach((s,i)=>s.parent===undefined?roots.push(i):kids[s.parent].push(i));
      const depth=i=>1+Math.max(0,...kids[i].map(depth));return {kids,roots,deep:Math.max(0,...roots.map(depth)),depth};
    }
    // 上から下。末端が多いときは、親の下に縦に積む。
    function downTree(nodes,width,height,big,small,w,stacked){
      const {kids,roots}=forest(nodes),cells=nodes.map(s=>cellOf(s,w,big,small)),GAP=14,DROP=30,INDENT=16,h=i=>heightOf(cells[i]),pile=i=>stacked&&kids[i].length>1&&kids[i].every(k=>!kids[k].length);
      const span=i=>pile(i)?w+INDENT:kids[i].length?Math.max(w,sum(kids[i].map(span))+GAP*(kids[i].length-1)):w,levels=[];
      const measure=(i,d)=>{levels[d]=Math.max(levels[d]??0,h(i));if(!pile(i))kids[i].forEach(k=>measure(k,d+1))};roots.forEach(r=>measure(r,0));
      const top=[0];levels.forEach((v,i)=>top.push(top[i]+v+DROP));
      const all=sum(roots.map(span))+GAP*2*(roots.length-1),boxes=[],lines=[];let bottom=0;
      const place=(i,x,d)=>{
        const s=span(i),own=pile(i)?x+w/2:x+s/2,y=top[d];boxes[i]={x:own-w/2,y,w,h:h(i)};bottom=Math.max(bottom,y+h(i));
        if(pile(i)){let cy=y+h(i)+14;for(const k of kids[i]){boxes[k]={x:x+INDENT,y:cy,w,h:h(k)};lines.push({from:i,to:k,points:[[x+6,y+h(i)],[x+6,cy+h(k)/2],[x+INDENT,cy+h(k)/2]]});cy+=h(k)+8}bottom=Math.max(bottom,cy-8);return}
        const inner=sum(kids[i].map(span))+GAP*(kids[i].length-1);let cx=x+(s-inner)/2;const mid=top[d+1]-DROP/2;
        for(const k of kids[i]){place(k,cx,d+1);const to=boxes[k].x+w/2;lines.push({from:i,to:k,points:Math.abs(to-own)<.5?[[own,y+h(i)],[own,top[d+1]]]:[[own,y+h(i)],[own,mid],[to,mid],[to,top[d+1]]]});cx+=span(k)+GAP}
      };
      let x=Math.max(0,(width-all)/2);for(const r of roots){place(r,x,0);x+=span(r)+GAP*2}
      return {boxes,lines,cells,needed:bottom,over:Math.max(0,all-width)};
    }
    // 左から右。side が -1 なら、右から左へ伸ばす。
    function sideTree(nodes,roots,x0,space,big,small,w,step,side=1,top=0){
      const {kids}=forest(nodes),cells=new Map(),boxes=new Map(),lines=[],GAP=10,h=i=>heightOf(cells.get(i));const visit=i=>{cells.set(i,cellOf(nodes[i],w,big,small));kids[i].forEach(visit)};roots.forEach(visit);
      const tall=i=>Math.max(h(i),sum(kids[i].map(tall))+GAP*Math.max(0,kids[i].length-1));let far=0;
      const place=(i,d,y)=>{
        const s=tall(i),x=side>0?x0+d*(w+step):x0-d*(w+step)-w,inner=sum(kids[i].map(tall))+GAP*Math.max(0,kids[i].length-1);far=Math.max(far,d*(w+step)+w);let cy=y+(s-inner)/2;for(const k of kids[i]){place(k,d+1,cy);cy+=tall(k)+GAP}
        const first=kids[i].map(k=>boxes.get(k).y+boxes.get(k).h/2),c=first.length?clamp((first[0]+first.at(-1))/2,y+h(i)/2,y+s-h(i)/2):y+s/2;boxes.set(i,{x,y:c-h(i)/2,w,h:h(i)});
        for(const k of kids[i]){const b=boxes.get(k),to=b.y+b.h/2,a=side>0?x+w:x,e=side>0?b.x:b.x+w,m=(a+e)/2;lines.push({from:i,to:k,points:Math.abs(to-c)<.5?[[a,c],[e,c]]:[[a,c],[m,c],[m,to],[e,to]]})}
      };
      let y=top;for(const r of roots){place(r,0,y);y+=tall(r)+GAP+6}
      return {boxes,lines,cells,needed:roots.length?y-GAP-6-top:0,over:Math.max(0,far-space)};
    }
    function tree(data,width,height,sizes){
      const center=data.center?.trim(),nodes=center?[{head:center},...data.nodes.map(s=>({...s,parent:s.parent===undefined?0:s.parent+1}))]:data.nodes,{roots,deep}=forest(nodes),plans=[],ways=data.direction==='right'?['right','down']:data.direction==='down'?['down','right']:['down','right'];
      for(const [level,[big,small]] of sizesOf(sizes).entries())for(const [late,way] of ways.entries()){
        const least=Math.ceil(big*5+PAD*2);
        for(const w of [...new Set([240,200,170,140,120,least])].filter(w=>w>=least&&w<=Math.max(width,least))){
          if(way==='down')for(const stacked of [false,true]){const l=downTree(nodes,width,height,big,small,w,stacked);plans.push({score:l.over*1000+(l.needed>height+1?600:0)+Math.max(0,l.needed-height)*4+level*150+late*400+(stacked?30:0)+(240-w)*.3+l.needed*.02,...l,w})}
          else{const step=clamp((width-w*deep)/Math.max(1,deep-1),24,56),l=sideTree(nodes,roots,0,width,big,small,w,step);plans.push({score:l.over*1000+(l.needed>height+1?600:0)+Math.max(0,l.needed-height)*4+level*150+late*400+(240-w)*.3+l.needed*.02,boxes:range(nodes.length).map(i=>l.boxes.get(i)),cells:range(nodes.length).map(i=>l.cells.get(i)),lines:l.lines,needed:l.needed,over:l.over,w,right:true})}
        }
      }
      const best=plans.sort((a,b)=>a.score-b.score)[0],out={shapes:[],texts:[]};
      // 横に余るときは、中央に寄せる。
      const edge=Math.max(...best.boxes.map(b=>b.x+b.w)),off=best.right?Math.max(0,(width-edge)/2):0;
      for(const l of best.lines)out.shapes.push({kind:'line',points:l.points.map(([x,y])=>[x+off,y]),tone:'muted',branch:true});
      best.boxes.forEach((b,i)=>put(out,best.cells[i],{...b,x:b.x+off},center?i-1:i,{tone:roots.length===1&&i===roots[0]?'mark':'surface'}));
      return {...out,needed:best.needed,fits:best.over<1,turned:!!best.right};
    }

    // ---- 特性要因図。右端の結果へ向かう背骨に、要因の枝を上下交互に付ける ----
    function fishbone(data,width,height,sizes){
      const center=data.center?.trim(),nodes=data.nodes,{kids,roots}=forest(nodes),big=sizes.h4,small=sizes.h5,line=lineOf(small),cols=Math.ceil(roots.length/2),TAIL=12,SLOPE=22;
      let best=null;
      for(const size of [...new Set([big,small])]){
        const core=Math.min(width*.24,Math.max(size*6,120)),colW=(width-core-TAIL-64)/cols,room=colW-16-SLOPE;if(!center||room<small*6)continue;
        const result=fold(center,size,core-PAD*2),ch=result.length*lineOf(size)+PAD*2.4;
        // 枝につく要因。1つ目の段は横線の上に、その下の段は線の下に「・」で書く。
        const under=(i,d)=>kids[i].flatMap(k=>[...fold('・'+[nodes[k].head,nodes[k].body?.replace(/\n/g,' ')].filter(Boolean).join(data.lang==='en'?': ':'：'),small,room-d*small).map(text=>({text,in:d*small,node:k})),...under(k,d+1)]);
        const bones=roots.map(r=>{
          const headW=Math.min(colW-10,size*9+PAD*2),head=[...fold(nodes[r].head??'',size,headW-PAD*2).filter(Boolean)],about=(nodes[r].body??'').split('\n').filter(s=>s.trim()).flatMap(s=>fold(s,small,headW-PAD*2)),ribs=kids[r].map(k=>{const top=[...fold(nodes[k].head??nodes[k].body,small,room),...(nodes[k].head&&nodes[k].body?nodes[k].body.split('\n').flatMap(s=>fold(s,small,room)):[])].map(text=>({text,in:0,node:k})),low=under(k,0);return {node:k,top,low,h:(top.length+low.length)*line+5}});
          return {node:r,head,about,headW,headH:head.length*lineOf(size)+about.length*line+PAD*1.5,ribs,h:sum(ribs.map(x=>x.h))+8*(ribs.length+1)};
        });
        const sides=[bones.filter((_,i)=>i%2===0),bones.filter((_,i)=>i%2)],heads=sides.map(s=>Math.max(0,...s.map(b=>b.headH))),least=sides.map((s,k)=>Math.max(s.length?56:0,ch/2,...s.map(b=>b.h))),needed=sum(heads)+sum(least),extra=clamp((height-needed)/2,0,70);
        if(!best||needed>height+1&&best.needed>height+1&&needed<best.needed*.9||best.needed>height+1&&needed<=height+1)best={size,core,colW,room,result,ch,sides,heads,least:least.map((v,k)=>sides[k].length?v+extra:v),needed:needed+extra*sides.filter(s=>s.length).length};
      }
      if(!best)return tree({...data,direction:'right'},width,height,sizes);
      const out={shapes:[],texts:[]},{size,core,colW,sides,heads,least}=best,spine=heads[0]+least[0],end=width-core,blocks=sides.flat().flatMap(b=>b.ribs.map(r=>r.h)),slants=least.map(h=>Math.min(56,h*.32,h*SLOPE/Math.max(1,...blocks)));
      out.shapes.push({kind:'line',tone:'accent',arrow:true,spine:true,points:[[0,spine],[end,spine]]});
      sides.forEach((list,k)=>list.forEach((b,i)=>{
        // 枝は、外側の端（要因の箱）から、右下か右上へ向かって背骨に着く。
        const dir=k?-1:1,tall=least[k],slant=slants[k],foot=colW*(i+1)+56,far=spine-dir*tall,xAt=y=>foot-slant*Math.abs(spine-y)/tall;
        out.shapes.push({kind:'line',tone:'accent',thin:true,bone:b.node,points:[[foot-slant,far],[foot,spine]]});
        const box={x:clamp(foot-slant-b.headW/2,0,width-b.headW),y:k?far:far-b.headH,w:b.headW,h:b.headH};out.shapes.push({kind:'box',tone:'surface',node:b.node,...box});
        let y=box.y+PAD*.75;for(const [text,s,bold] of [...b.head.map(t=>[t,size,true]),...b.about.map(t=>[t,small,false])]){out.texts.push({x:box.x+box.w/2,y:y+lineOf(s)/2,text,size:s,bold,anchor:'middle',node:b.node});y+=lineOf(s)}
        const gap=(tall-sum(b.ribs.map(r=>r.h)))/(b.ribs.length+1);let at=(k?spine:far)+gap;
        for(const r of b.ribs){
          const rib=at+r.top.length*line+2,nearest=k?at+r.h:at,x=xAt(nearest)-best.room-6;
          r.top.forEach((t,j)=>out.texts.push({x,y:at+line*(j+.5),text:t.text,size:small,anchor:'start',node:t.node}));
          out.shapes.push({kind:'line',tone:'muted',branch:true,rib:r.node,points:[[x,rib],[xAt(rib),rib]]});
          r.low.forEach((t,j)=>out.texts.push({x:x+t.in,y:rib+3+line*(j+.5),text:t.text,size:small,anchor:'start',node:t.node}));at+=r.h+gap;
        }
      }));
      out.shapes.push({kind:'box',tone:'mark',center:true,x:end,y:spine-best.ch/2,w:core,h:best.ch});best.result.forEach((text,i)=>out.texts.push({x:end+core/2,y:spine+(i-(best.result.length-1)/2)*lineOf(size),text,size,bold:true,anchor:'middle',tone:'onMark'}));
      return {...out,needed:Math.max(best.needed,spine+best.ch/2),fits:true,bones:true};
    }

    // ---- マインドマップ ----
    function mind(data,width,height,sizes){
      const nodes=data.nodes,{kids,roots}=forest(nodes),leaves=i=>kids[i].length?sum(kids[i].map(leaves)):1,deepOf=list=>Math.max(0,...list.map(function d(i){return 1+Math.max(0,...kids[i].map(d))})),total=sum(roots.map(leaves));
      // 枝を、末端の数がそろうように左右へ分ける。右から時計回りに読む。
      const right=[],left=[];let count=0;for(const r of roots){if(!right.length||count+leaves(r)/2<=total/2){right.push(r);count+=leaves(r)}else left.push(r)}
      const plans=[];
      for(const [level,[big,small]] of sizesOf(sizes).entries())for(const w of [180,150,125,Math.ceil(big*5+PAD*2)]){
        const core=Math.min(width*.3,Math.max(big*7,170)),text=fold(data.center??'',sizes.h4,core-PAD*2),ch=Math.max(text.length*lineOf(sizes.h4),lineOf(sizes.h4))+PAD*2.4,space=(width-core)/2,deep=Math.max(deepOf(right),deepOf(left)),step=clamp((space-w*deep)/deep,20,44);
        const a=sideTree(nodes,right,width/2+core/2+step,space-step,big,small,w,step),b=sideTree(nodes,left,width/2-core/2-step,space-step,big,small,w,step,-1),over=Math.max(a.over,b.over),needed=Math.max(a.needed,b.needed,ch);
        plans.push({score:over*1000+(needed>height+1?600:0)+Math.max(0,needed-height)*4+level*150+(180-w)*.3,a,b,core,text,ch,needed,over,step});
      }
      const best=plans.sort((a,b)=>a.score-b.score)[0];
      if(best.over>=1||!data.center?.trim())return tree({...data,direction:'right'},width,height,sizes);
      const out={shapes:[],texts:[]},cy=best.needed/2;
      for(const [l,list,side] of [[best.a,right,1],[best.b,left,-1]]){
        const drop=cy-l.needed/2,from=width/2+side*best.core/2,m=from+side*best.step/2;
        for(const r of list){const b=l.boxes.get(r),y=b.y+b.h/2+drop,x=side>0?b.x:b.x+b.w;out.shapes.push({kind:'line',tone:'muted',branch:true,points:Math.abs(y-cy)<.5?[[from,cy],[x,cy]]:[[from,cy],[m,cy],[m,y],[x,y]]})}
        for(const x of l.lines)out.shapes.push({kind:'line',tone:'muted',branch:true,points:x.points.map(([x,y])=>[x,y+drop])});
        for(const [i,b] of l.boxes)put(out,l.cells.get(i),{...b,y:b.y+drop},i,{tone:list.includes(i)?'surface':'none'});
      }
      out.shapes.push({kind:'box',tone:'mark',round:true,center:true,x:width/2-best.core/2,y:cy-best.ch/2,w:best.core,h:best.ch});
      best.text.forEach((text,i)=>out.texts.push({x:width/2,y:cy+(i-(best.text.length-1)/2)*lineOf(sizes.h4),text,size:sizes.h4,bold:true,anchor:'middle',tone:'onMark'}));
      return {...out,needed:best.needed,fits:true,sides:[right,left]};
    }

    // ---- 中心と周り ----
    function hub(data,width,height,sizes){
      const n=data.nodes.length,[big,small]=[sizes.h4,sizes.h5],at=i=>-Math.PI/2+i*2*Math.PI/n,out={shapes:[],texts:[]};if(n>8||width<sizes.h4*28||!data.center?.trim())return mind(data,width,height,sizes);
      let best=null;const apart=(a,b,g)=>a.x+a.w+g<=b.x||b.x+b.w+g<=a.x||a.y+a.h+g<=b.y||b.y+b.h+g<=a.y;
      for(const w of [200,170,145,120]){
        const cells=data.nodes.map(s=>cellOf(s,w,big,small)),h=cells.map(heightOf),tall=Math.max(...h),cw=Math.min(190,Math.max(120,width*.2)),text=fold(data.center,sizes.h4,cw-34),ch=Math.max(64,text.length*lineOf(sizes.h4)+36),rx=Math.min((width-w)/2,width*.4);
        const boxes=ry=>data.nodes.map((_,i)=>({x:width/2+Math.cos(at(i))*rx-w/2,y:Math.sin(at(i))*ry-h[i]/2,w,h:h[i]})),core={x:width/2-cw/2,y:-ch/2,w:cw,h:ch};
        // 中心から箱への線が、ほかの箱を通らないことも確かめる。
        const blocked=b=>b.some((a,i)=>b.some((o,j)=>i!==j&&range(20).some(k=>{const s=k/20,x=width/2+(a.x+w/2-width/2)*s,y=(a.y+a.h/2)*s;return x>o.x-4&&x<o.x+o.w+4&&y>o.y-4&&y<o.y+o.h+4})));
        const good=ry=>{const b=boxes(ry);return b.every((a,i)=>apart(a,core,18)&&b.slice(i+1).every(o=>apart(a,o,14)))&&!blocked(b)};
        let ry=tall*.5+20;while(ry<2500&&!good(ry))ry+=6;if(ry>=2500)continue;
        const size=r=>{const b=boxes(r);return Math.max(...b.map(x=>x.y+x.h),ch/2)-Math.min(...b.map(x=>x.y),-ch/2)};if(!best||size(ry)<size2(best)-30)best={cells,boxes,ry,cw,ch,text,size,good,w};
      }
      function size2(b){return b.size(b.ry)}
      if(!best)return mind(data,width,height,sizes);
      if(best.size(best.ry)>height){const other=mind(data,width,height,sizes);if(other.fits&&other.needed<best.size(best.ry)*.8)return other}
      let ry=best.ry;while(best.size(ry+6)<Math.min(height,best.size(best.ry)*1.5)&&best.good(ry+6))ry+=6;
      const b=best.boxes(ry),top=-Math.min(...b.map(x=>x.y),-best.ch/2),cy=top;
      b.forEach((a,i)=>{const dx=a.x+a.w/2-width/2,dy=a.y+a.h/2,s=Math.min(1,1/Math.hypot(dx/(best.cw/2),dy/(best.ch/2))),e=Math.min(1/Math.max(Math.abs(dx)/(a.w/2),Math.abs(dy)/(a.h/2),.001),1);out.shapes.push({kind:'line',tone:'muted',branch:true,points:[[width/2+dx*s,cy+dy*s],[width/2+dx*(1-e),cy+dy*(1-e)]]})});
      out.shapes.push({kind:'ellipse',tone:'mark',center:true,x:width/2-best.cw/2,y:cy-best.ch/2,w:best.cw,h:best.ch});best.text.forEach((text,i)=>out.texts.push({x:width/2,y:cy+(i-(best.text.length-1)/2)*lineOf(sizes.h4),text,size:sizes.h4,bold:true,anchor:'middle',tone:'onMark'}));
      b.forEach((a,i)=>put(out,best.cells[i],{...a,y:a.y+cy},i));
      return {...out,needed:best.size(ry),fits:true};
    }

    // ---- ネットワーク。点を輪に並べるので、線がほかの点を通らない ----
    function network(data,width,height,sizes){
      const t=words(data),n=data.nodes.length,links=data.links??[],small=sizes.h5,line=lineOf(small),big=n>16?sizes.h5:sizes.h4,tall=lineOf(big),out={shapes:[],texts:[]};
      // 交わりが減るように、輪の上の順番を入れ替える。
      let order=range(n);const near=range(n).map(()=>[]);links.forEach(l=>{near[l.from].push(l.to);near[l.to].push(l.from)});
      const seen=new Set(),walk=[];for(const s of range(n).sort((a,b)=>near[a].length-near[b].length||a-b)){const stack=[s];while(stack.length){const v=stack.pop();if(seen.has(v))continue;seen.add(v);walk.push(v);stack.push(...near[v].filter(x=>!seen.has(x)).sort((a,b)=>near[b].length-near[a].length))}}
      const count=o=>{const p=[];o.forEach((v,i)=>{p[v]=i});let c=0;const e=links.map(l=>[Math.min(p[l.from],p[l.to]),Math.max(p[l.from],p[l.to])]);for(let i=0;i<e.length;i++)for(let j=i+1;j<e.length;j++){const [a,b]=e[i],[x,y]=e[j];if(a<x&&x<b&&b<y||x<a&&a<y&&y<b)c++}return c};
      if(count(walk)<count(order))order=walk;let least=count(order);
      for(let pass=0;pass<4&&least;pass++){let better=false;for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){const o=[...order];[o[i],o[j]]=[o[j],o[i]];const c=count(o);if(c<least){least=c;order=o;better=true}}if(!better)break}
      const rightN=Math.ceil(n/2),sideW=Math.min(width*.27,big*11),text=data.nodes.map(s=>({head:fold(s.head??'',big,sideW),body:s.body?fold(s.body,small,sideW):[]})),th=text.map(x=>x.head.length*tall+x.body.length*line),rx=width/2-sideW-14;
      const sides=[order.slice(0,rightN),order.slice(rightN).reverse()],pitch=Math.max(...sides.map(s=>Math.max(...s.map(v=>th[v]),0)+10)),ry0=Math.max(...sides.map(s=>s.length))*pitch/2,ry=Math.max(70,ry0,Math.min((height-4)/2,rx*.8,ry0*1.8)),pos=[];
      sides.forEach((s,k)=>s.forEach((v,i)=>{const u=s.length===1?0:((i+.5)/s.length*2-1),y=u*ry,x=Math.sqrt(Math.max(.02,1-(u*.94)**2))*rx;pos[v]=[width/2+(k?-x:x),ry+y,k]}));
      const bends=[],away=(o,p,q)=>{const dx=q[0]-p[0],dy=q[1]-p[1],s=clamp(((o[0]-p[0])*dx+(o[1]-p[1])*dy)/((dx*dx+dy*dy)||1),0,1);return Math.hypot(o[0]-p[0]-dx*s,o[1]-p[1]-dy*s)};
      for(const [k,l] of links.entries()){const [a,b]=[pos[l.from],pos[l.to]],cut=9;
        // 同じ側の点どうしは、間の点に触れないところまで内側へ曲げる。
        const inward=a[2]?1:-1,mid=s=>[(a[0]+b[0])/2+inward*s,(a[1]+b[1])/2],clear=s=>{const m=mid(s);return [[a,m],[m,b]].every(([p,q])=>pos.every((o,v)=>v===l.from||v===l.to||away(o,p,q)>=14))};
        let s=0;if(a[2]===b[2])while(s<rx&&!clear(s))s+=6;const turn=s?mid(s):null,from=turn??b,to=turn??a,near=(p,q)=>{const d=Math.hypot(p[0]-q[0],p[1]-q[1])||1;return [p[0]+(q[0]-p[0])*cut/d,p[1]+(q[1]-p[1])*cut/d]};
        bends[k]=turn;out.shapes.push({kind:'line',tone:'muted',link:k,points:[near(a,from),...(turn?[turn]:[]),near(b,to)]})}
      const taken=pos.map(p=>({x0:p[0]-9,x1:p[0]+9,y0:p[1]-9,y1:p[1]+9})),hit=(a,b)=>!(a.x1<=b.x0||b.x1<=a.x0||a.y1<=b.y0||b.y1<=a.y0);let lost=0;
      pos.forEach(([x,y,k],v)=>{
        out.shapes.push({kind:'dot',tone:'accent',x,y,r:7,node:v});const {head,body}=text[v],list=[...head.map(s=>[s,big,true]),...body.map(s=>[s,small,false])];let from=y-th[v]/2;
        for(const [s,size,bold] of list){const h=lineOf(size),tx=x+(k?-13:13),w=textWidth(s,size);out.texts.push({x:tx,y:from+h/2,text:s,size,bold,anchor:k?'end':'start',node:v});taken.push(k?{x0:tx-w,x1:tx,y0:from,y1:from+h}:{x0:tx,x1:tx+w,y0:from,y1:from+h});from+=h}
      });
      if(data.showLabels!==false)for(const [k,l] of links.entries())if(l.label){
        const a=pos[l.from],b=pos[l.to],w=textWidth(l.label,small)+6,spot=[.5,.42,.58,.34,.66,.26,.74].map(s=>{const m=bends[k],[p,q,u]=!m?[a,b,s]:s<.5?[a,m,s*2]:[m,b,s*2-1];return [p[0]+(q[0]-p[0])*u,p[1]+(q[1]-p[1])*u]}).find(([x,y])=>{const box={x0:x-w/2,x1:x+w/2,y0:y-line/2,y1:y+line/2};return box.x0>=0&&box.x1<=width&&taken.every(o=>!hit(box,o))});
        if(!spot){lost++;continue}taken.push({x0:spot[0]-w/2,x1:spot[0]+w/2,y0:spot[1]-line/2,y1:spot[1]+line/2});out.texts.push({x:spot[0],y:spot[1],text:l.label,size:small,anchor:'middle',halo:true,on:'bg',link:k});
      }
      let needed=ry*2+6;if(lost){for(const s of fold(t.lostLinks(lost),small,width)){out.texts.push({x:0,y:needed+4+line/2,text:s,size:small,tone:'muted',anchor:'start'});needed+=line}needed+=4}
      return {...out,needed,fits:rx>=50,cross:least,lost};
    }

    // ---- ピラミッド。三角の段と、右に並べた説明 ----
    function pyramid(data,width,height,sizes){
      const n=data.nodes.length,w=Math.min(width*.46,420),left=w+26,room=width-left,big=sizes.h4,small=sizes.h5,cells=data.nodes.map(s=>{const head=s.head?fold(s.head,big,room):[],body=s.body?s.body.split('\n').flatMap(x=>fold(x,small,room)):[];return {head,body,h:head.length*lineOf(big)+body.length*lineOf(small)}}),out={shapes:[],texts:[]};
      const each=Math.max(34,...cells.map(c=>c.h+12)),band=Math.max(each,Math.min((height||0)/n,72,w*.9/n)),edge=y=>w/2*(y/(band*n));
      cells.forEach((c,i)=>{
        const y=i*band,a=edge(y),b=edge(y+band-3),mid=w/2;out.shapes.push({kind:'chevron',tone:i?'accent':'mark',node:i,faintly:n>1?1-.62*i/(n-1):1,x:0,y,w,h:band-3,d:`M${mid-a} 0H${mid+a}L${mid+b} ${band-3}H${mid-b}Z`});
        const cy=y+band/2;out.shapes.push({kind:'line',tone:'muted',faint:true,points:[[mid+edge(cy)+4,cy],[left-8,cy]]});let from=cy-c.h/2;
        for(const [s,size,bold] of [...c.head.map(s=>[s,big,true]),...c.body.map(s=>[s,small,false])]){out.texts.push({x:left,y:from+lineOf(size)/2,text:s,size,bold,anchor:'start',node:i});from+=lineOf(size)}
      });
      return {...out,needed:band*n,fits:room>=big*6};
    }

    // ---- ベン図。2〜3個の円。大きさは量を表さない ----
    function venn(data,width,height,sizes){
      const t=words(data),n=data.nodes.length,big=sizes.h4,small=sizes.h5,out={shapes:[],texts:[]},two=n===2;
      const tryIn=(r,inside,shared=true)=>{
        const cx=width/2,d=r*(two?.62:.6),centers=two?[[cx-d,r],[cx+d,r]]:[[cx,r],[cx-d*1.05,r+d*1.75],[cx+d*1.05,r+d*1.75]],wide=two?r*.98:r*.92,spots=two?[[cx-d-r*.3,r],[cx+d+r*.3,r]]:[[cx,r*.62],[cx-d*1.05-r*.28,r+d*1.75+r*.24],[cx+d*1.05+r*.28,r+d*1.75+r*.24]],cores=two?[[r*.66,r,r*1.05]]:[[r*.52,r*1.78,r*.36],[r*.4,r*1.735,r*.48],[r*.62,r*1.83,r*.23]];
        const text=data.nodes.map((s,i)=>{const head=fold(s.head??'',big,wide),body=inside&&s.body?fold(s.body,small,wide):[];return {head,body,h:head.length*lineOf(big)+body.length*lineOf(small)}}),tries=cores.map(([w,y,h])=>({y,h,over:data.overlap&&shared?fold(data.overlap,small,w):[]})),chosen=tries.find(c=>c.over.length*lineOf(small)<=c.h),{over,y:coreY}=chosen??tries[0],core=[cx,coreY];
        const limit=two?r*1.1:r*.72,ok=text.every(x=>x.h<=limit&&x.head.every(s=>textWidth(s,big)<=wide+1))&&Boolean(chosen)&&(two?cx-d-r>=-1:cx-d*1.05-r>=-1);
        return {r,centers,spots,core,text,over,ok,h:two?r*2:r*2+d*1.75};
      };
      const bodies=data.nodes.some(s=>s.body),sizesR=[];for(let r=Math.min(two?width/3.3:width/3.4,210);r>=60;r-=6)sizesR.push(r);
      const fitting=(inside,space)=>sizesR.map(r=>tryIn(r,inside)).filter(l=>l.ok&&l.h<=Math.max(space,0)).at(0),least=inside=>[...sizesR].reverse().map(r=>tryIn(r,inside)).find(l=>l.ok);
      let inside=true,shared=true,l=fitting(true,height);if(!l){inside=false;l=fitting(false,height*.7)}if(!l){const whole=least(true),bare=least(false),list=sum(data.nodes.map(s=>s.body?fold(`${s.head??''}：${s.body}`,small,width).length*lineOf(small)+3:0))+8;inside=Boolean(whole)&&!(bare&&bare.h+list<whole.h);l=inside?whole:bare}if(!l){inside=false;shared=false;l=sizesR.map(r=>tryIn(r,false,false)).filter(l=>l.ok&&l.h<=height*.7).at(0)??tryIn(sizesR[0],false,false)}
      l.centers.forEach(([x,y],i)=>out.shapes.push({kind:'circle',series:i,node:i,x,y,r:l.r}));
      l.text.forEach((x,i)=>{let y=l.spots[i][1]-x.h/2;for(const [s,size,bold] of [...x.head.map(s=>[s,big,true]),...x.body.map(s=>[s,small,false])]){out.texts.push({x:l.spots[i][0],y:y+lineOf(size)/2,text:s,size,bold,anchor:'middle',node:i});y+=lineOf(size)}});
      l.over.forEach((s,i)=>out.texts.push({x:l.core[0],y:l.core[1]+(i-(l.over.length-1)/2)*lineOf(small),text:s,size:small,bold:true,anchor:'middle',overlap:true}));
      let needed=l.h+2;
      // 円に入らない説明は、下に並べる。
      if(!inside&&bodies){needed+=8;data.nodes.forEach((s,i)=>{if(!s.body)return;for(const text of fold(`${s.head??''}${data.lang==='en'?': ':'：'}${s.body}`,small,width)){out.texts.push({x:0,y:needed+lineOf(small)/2,text,size:small,anchor:'start',node:i,below:true});needed+=lineOf(small)}needed+=3})}
      if(!shared&&data.overlap){needed+=5;for(const text of fold(`${data.lang==='en'?'Overlap: ':'重なるところ：'}${data.overlap}`,small,width)){out.texts.push({x:0,y:needed+lineOf(small)/2,text,size:small,bold:true,anchor:'start',below:true});needed+=lineOf(small)}needed+=3}
      return {...out,needed,fits:l.ok,inside};
    }
    const forms={tree,fishbone,graph,lanes:graph,mind,hub,network,pyramid,venn};
    const relation=(data,width,height,sizes)=>framed(data,width,height,sizes,room=>forms[data.form](data,width,room,sizes));
    return {relation,forms:Object.keys(forms)};
  };
  make.layered=layered;make.trace=trace;
  if(typeof module!=="undefined")module.exports=make;else root.PdfRelations=make;
})(globalThis);
