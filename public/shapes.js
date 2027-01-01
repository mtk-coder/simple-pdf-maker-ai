// 図形ペンの線を、整った図形として見分ける計算と、その形の線。画面にも色にも依存しない。
(function(root){
  "use strict";
  // 保存データに残る識別子なので、公開後にキーを変えたり消したりしない。
  // 名前は、ほかの設定と同じ一覧（block-settings.json）に書く。
  const {basic}=typeof module!=='undefined'?require('./block-settings.json'):root.BlockSettings;
  const forms=Object.freeze({...basic.find(f=>f.key==='form').options});
  const has=form=>typeof form==='string'&&Object.hasOwn(forms,form);
  // これより小さい線は、点や書き損じとみなして図形にしない。
  const SMALL=14;
  const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]),sum=a=>a.reduce((x,y)=>x+y,0);
  const lengthOf=p=>sum(p.slice(1).map((q,i)=>dist(p[i],q)));
  function boundsOf(points){
    const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),x=Math.min(...xs),y=Math.min(...ys);
    return {x,y,w:Math.max(...xs)-x,h:Math.max(...ys)-y};
  }
  // 速さで変わる点の混み具合をなくすため、同じ間隔に並べ直す。
  function resample(points,count=96){
    const total=lengthOf(points);if(!total)return [points[0]];
    const step=total/(count-1),out=[points[0]];let want=step,gone=0;
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],d=dist(a,b);
      while(d&&want<=gone+d+1e-9&&out.length<count){const t=(want-gone)/d;out.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]);want+=step}
      gone+=d;
    }
    while(out.length<count)out.push(points.at(-1));
    return out;
  }
  const areaOf=p=>Math.abs(sum(p.map((a,i)=>{const b=p[(i+1)%p.length];return a[0]*b[1]-b[0]*a[1]})))/2;
  const cross=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);
  function hullOf(points){
    const p=[...points].sort((a,b)=>a[0]-b[0]||a[1]-b[1]),half=list=>{const out=[];for(const q of list){while(out.length>1&&cross(out.at(-2),out.at(-1),q)<=0)out.pop();out.push(q)}out.pop();return out};
    return [...half(p),...half(p.reverse())];
  }
  function toSegment(p,a,b){
    const dx=b[0]-a[0],dy=b[1]-a[1],d=dx*dx+dy*dy,t=d?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/d)):0;
    return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy);
  }
  // 端から端まで、ほぼまっすぐか。小さい線は、手の揺れの割合が大きいので少し緩める。
  function straight(points){
    const a=points[0],b=points.at(-1),chord=dist(a,b);
    return chord>=SMALL&&lengthOf(points)<=chord*1.25&&Math.max(...points.map(p=>toSegment(p,a,b)))<=Math.max(2.5,chord*.07);
  }

  // 矢じり。軸の先 tip の近くから、軸の両側へ、後ろ向きに同じくらいの長さの羽が出ている。
  function headed(tail,tip,strokes){
    const shaft=dist(tail,tip),u=[(tip[0]-tail[0])/shaft,(tip[1]-tail[1])/shaft],near=Math.max(6,shaft*.14);
    const wings={};
    for(const p of strokes.flat()){
      const back=(tip[0]-p[0])*u[0]+(tip[1]-p[1])*u[1],side=(p[0]-tip[0])*u[1]-(p[1]-tip[1])*u[0],far=Math.hypot(back,side);
      if(back<-near)return false; // 先より前に出ている
      if(far<=near)continue;
      if(far>Math.max(24,shaft*.65))return false;
      const k=side<0?'left':'right';if(!wings[k]||far>wings[k].far)wings[k]={far,angle:Math.atan2(Math.abs(side),back)*180/Math.PI,p};
    }
    const {left,right}=wings;
    if(!left||!right||[left,right].some(w=>w.angle<12||w.angle>72)||Math.min(left.far,right.far)<Math.max(left.far,right.far)*.4)return false;
    // 羽のほかに、余計な線がないか。羽を往復するか、羽の先どうしをつないで閉じる長さまで。
    if(sum(strokes.map(lengthOf))>(left.far+right.far)*2.3+near)return false;
    return strokes.every(s=>s.every(p=>Math.min(toSegment(p,tip,left.p),toSegment(p,tip,right.p),toSegment(p,left.p,right.p))<=Math.max(4,near*.7)));
  }
  function arrowOf(strokes){
    if(strokes.length===1){
      // 一筆。書き始めから最も遠い点が先で、その後が矢じり。
      const points=strokes[0],far=points.map(p=>dist(points[0],p)),top=Math.max(...far);
      let at=far.findIndex(d=>d>=top*.94);for(let i=at;i<far.length&&i<=at+3;i++)if(far[i]>far[at])at=i;
      const tip=points[at],rest=points.slice(at);
      return top>=SMALL&&rest.length>2&&straight(points.slice(0,at+1))&&headed(points[0],tip,[rest])?[points[0],tip]:null;
    }
    const shaft=[...strokes].sort((a,b)=>lengthOf(b)-lengthOf(a))[0],head=strokes.filter(s=>s!==shaft);
    if(head.length>2||!straight(shaft))return null;
    const ends=[shaft[0],shaft.at(-1)],gap=e=>Math.min(...head.flat().map(p=>dist(e,p)));
    if(gap(ends[0])<gap(ends[1]))ends.reverse();
    const reach=Math.max(8,dist(...ends)*.15);
    return gap(ends[1])<=reach&&head.every(s=>Math.min(...s.map(p=>dist(ends[1],p)))<=reach)&&headed(ends[0],ends[1],head)?ends:null;
  }

  // 何本かの線を、端どうしの近さでつないで1本にする。つながらなければ null。
  function chain(strokes){
    const reach=Math.max(10,Math.max(...strokes.map(lengthOf))*.15),left=strokes.slice(1);let path=[...strokes[0]];
    while(left.length){
      const a=path[0],z=path.at(-1);
      const options=left.flatMap((s,i)=>[[dist(z,s[0]),i,()=>path.push(...s)],[dist(z,s.at(-1)),i,()=>path.push(...[...s].reverse())],[dist(a,s.at(-1)),i,()=>{path=[...s,...path]}],[dist(a,s[0]),i,()=>{path=[...[...s].reverse(),...path]}]]);
      const [d,i,join]=options.sort((p,q)=>p[0]-q[0])[0];if(d>reach)return null;
      join();left.splice(i,1);
    }
    return path;
  }
  // 書き始めと書き終わりを合わせる。行き過ぎた分は切り、離れすぎていれば null。
  function close(points){
    const total=lengthOf(points),n=points.length,part=Math.max(2,Math.round(n*.14));
    let best=[Infinity,0,n-1];
    for(let i=0;i<part;i++)for(let j=n-part+i;j<n;j++){const d=dist(points[i],points[j]);if(d+(i+n-1-j)*total/n*.15<best[0])best=[d+(i+n-1-j)*total/n*.15,i,j]}
    const [,i,j]=best;
    return dist(points[i],points[j])<=Math.max(5,total*.13)?points.slice(i,j+1):null;
  }
  // 閉じた輪郭に、いちばん大きく入る三角。
  function widest(hull){
    let best=[0,null];const p=hull.length>40?hull.filter((_,i)=>i%Math.ceil(hull.length/40)===0):hull;
    for(let a=0;a<p.length;a++)for(let b=a+1;b<p.length;b++)for(let c=b+1;c<p.length;c++){const s=Math.abs(cross(p[a],p[b],p[c]))/2;if(s>best[0])best=[s,[p[a],p[b],p[c]]]}
    return best;
  }
  function outlineOf(form,{x,y,w,h},r=0){
    if(form==='diamond')return [[x+w/2,y],[x+w,y+h/2],[x+w/2,y+h],[x,y+h/2]];
    const arc=(cx,cy,rx,ry,from,to,n)=>Array.from({length:n+1},(_,i)=>{const t=(from+(to-from)*i/n)*Math.PI/180;return [cx+rx*Math.cos(t),cy+ry*Math.sin(t)]});
    if(form==='ellipse')return arc(x+w/2,y+h/2,w/2,h/2,0,360,48).slice(1);
    if(!r)return [[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
    return [...arc(x+r,y+r,r,r,180,270,6),...arc(x+w-r,y+r,r,r,270,360,6),...arc(x+w-r,y+h-r,r,r,0,90,6),...arc(x+r,y+h-r,r,r,90,180,6)];
  }
  // 輪郭からの離れ方。平均と、いちばん離れた点。
  function offset(points,outline){const far=points.map(p=>Math.min(...outline.map((a,i)=>toSegment(p,a,outline[(i+1)%outline.length]))));return [sum(far)/far.length,Math.max(...far)]}
  // 手の揺れで外に出た点に引かれないよう、各辺の位置を、その辺のまん中あたりの点の中央値から決める。
  function sides(points,box){
    const median=list=>{const s=[...list].sort((a,b)=>a-b);return s[s.length>>1]},mid=(v,from,size)=>v>from+size*.3&&v<from+size*.7;
    const edge=(k,other,at,size,from,across)=>{const near=points.filter(p=>Math.abs(p[k]-at)<=size*.2&&mid(p[other],from,across)).map(p=>p[k]);return near.length>1?median(near):at};
    const l=edge(0,1,box.x,box.w,box.y,box.h),r=edge(0,1,box.x+box.w,box.w,box.y,box.h),t=edge(1,0,box.y,box.h,box.x,box.w),b=edge(1,0,box.y+box.h,box.h,box.x,box.w);
    return {x:l,y:t,w:r-l,h:b-t};
  }
  function closedOf(path){
    const points=close(path);if(!points||points.length<8)return null;
    const box=boundsOf(points),least=Math.min(box.w,box.h),hull=hullOf(points),area=areaOf(hull);
    if(Math.max(box.w,box.h)<SMALL||least<8||!area)return null;
    // 見分ける図形は、どれもへこみがなく、1周だけで書ける。字、渦、落書きはここで外れる。
    const round=lengthOf([...points,points[0]]),around=lengthOf([...hull,hull[0]]);
    if(round>around*1.2+4||round<around*.9||areaOf(points)<area*.86)return null;
    const cx=sum(points.map(p=>p[0]))/points.length,cy=sum(points.map(p=>p[1]))/points.length,angles=points.map(p=>Math.atan2(p[1]-cy,p[0]-cx));
    const turned=Math.abs(sum(angles.slice(1).map((a,i)=>{const d=a-angles[i];return d>Math.PI?d-2*Math.PI:d<-Math.PI?d+2*Math.PI:d})));
    if(turned<5||turned>6.75)return null;
    const [inner,corners]=widest(hull);
    if(inner>=area*.78)return {form:'triangle',corners};
    const frame=sides(points,box),small=Math.min(frame.w,frame.h);
    const found=[['rect',outlineOf('rect',frame)],['round',outlineOf('round',frame,small*.2)],['round',outlineOf('round',frame,small*.32)],['ellipse',outlineOf('ellipse',box)],['diamond',outlineOf('diamond',box)]]
      .map(([form,outline])=>[...offset(points,outline),form]).sort((a,b)=>a[0]-b[0])[0];
    if(found[0]>Math.max(1.6,least*.05)||found[1]>Math.max(3.5,least*.17))return null;
    // 四角の角は、4つとも同じくらいの形のはず。Dや家のように、一部だけ欠けたものを外す。
    if(['rect','round'].includes(found[2])){
      const cuts=outlineOf('rect',frame).map(c=>Math.min(...points.map(p=>dist(c,p)))),most=Math.max(...cuts);
      if(found[2]==='rect'?most>Math.max(3.5,small*.2):most-Math.min(...cuts)>Math.max(3.5,small*.17))return null;
    }
    // 雲のように、何度もへこむ線は、楕円にしない。つなぎ目のずれだけなら1か所で済む。
    if(found[2]==='ellipse'){
      const sunk=points.map(p=>Math.min(...hull.map((a,i)=>toSegment(p,a,hull[(i+1)%hull.length])))>Math.max(3,least*.04));
      if(sunk.filter((deep,i)=>deep&&!sunk.at(i-1)).length>2)return null;
    }
    return {form:found[2]};
  }

  // 線の並びから形を決める。strokes は、1本ずつの点の並び（ページの座標）。見分けられなければ null。
  // corners は、線の両端（矢印は元から先）か、三角の3つの角。
  function recognize(strokes){
    const lines=strokes.filter(s=>s.length>1&&lengthOf(s)>2).map(s=>resample(s));
    if(!lines.length||lines.length!==strokes.length||lines.length>4)return null;
    const box=boundsOf(lines.flat());if(Math.hypot(box.w,box.h)<SMALL)return null;
    if(lines.length===1&&straight(lines[0]))return {form:'line',corners:level([lines[0][0],lines[0].at(-1)])};
    const arrow=arrowOf(lines);if(arrow)return {form:'arrow',corners:level(arrow)};
    const path=chain(lines),found=path&&closedOf(resample(path));
    return found?.form==='triangle'?{form:'triangle',corners:even(found.corners)}:found;
  }
  // 水平か垂直に近い線は、まっすぐにする。
  function level([a,b]){
    const turn=Math.abs(Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI),mx=(a[0]+b[0])/2,my=(a[1]+b[1])/2;
    if(turn<=6||turn>=174)return [[a[0],my],[b[0],my]];
    return Math.abs(turn-90)<=6?[[mx,a[1]],[mx,b[1]]]:[a,b];
  }
  // 三角の、水平か垂直に近い辺をそろえ、まん中に近い頂点をまん中に置く。
  function even(corners){
    const out=corners.map(p=>[...p]),box=boundsOf(out);
    for(const k of [1,0])for(let i=0;i<3;i++){
      const a=out[i],b=out[(i+1)%3],c=out[(i+2)%3],o=1-k,width=Math.abs(a[o]-b[o]);
      if(Math.abs(a[k]-b[k])>width*.14||Math.abs(c[k]-a[k])<[box.w,box.h][k]*.5)continue;
      a[k]=b[k]=(a[k]+b[k])/2;const mid=(a[o]+b[o])/2;if(Math.abs(c[o]-mid)<=width*.12)c[o]=mid;return out;
    }
    return out;
  }

  // 整えた形の線。b は枠の大きさ、形、太さ、corners（枠の中の0〜1の位置）を持つ。返すのは SVG の path の d。
  function path(b){
    const s=b.stroke/2,w=Math.max(1,b.w-b.stroke),h=Math.max(1,b.h-b.stroke),at=([x,y])=>[x*b.w,y*b.h],n=v=>Math.round(v*100)/100;
    const poly=(list,end='')=>list.map((p,i)=>(i?'L':'M')+p.map(n).join(' ')).join('')+end;
    if(b.form==='line')return poly(ends(b).map(at));
    if(b.form==='arrow'){
      const [a,z]=ends(b).map(at),d=dist(a,z),size=Math.min(Math.max(12,b.stroke*3.5),Math.max(4,d*.5)),t=Math.atan2(z[1]-a[1],z[0]-a[0]);
      const wing=turn=>[z[0]-size*Math.cos(t+turn),z[1]-size*Math.sin(t+turn)];
      return poly([a,z])+poly([wing(.5),z,wing(-.5)]);
    }
    if(b.form==='triangle')return poly((b.corners?.length===3?b.corners.map(at):[[s+w/2,s],[s+w,s+h],[s,s+h]]),'Z');
    if(b.form==='ellipse')return `M${n(s)} ${n(s+h/2)}a${n(w/2)} ${n(h/2)} 0 1 1 ${n(w)} 0a${n(w/2)} ${n(h/2)} 0 1 1 ${n(-w)} 0Z`;
    const corner=b.look?.corner; // 角の丸みの設定。線の外側で測るので、太さの半分を引く
    if(['rect','round'].includes(b.form)&&(corner??(b.form==='round'?15:0))>0){const r=corner===undefined?Math.min(15,w/3,h/3):Math.min(Math.max(0,corner-s),w/2,h/2);return `M${n(s+r)} ${n(s)}h${n(w-2*r)}a${n(r)} ${n(r)} 0 0 1 ${n(r)} ${n(r)}v${n(h-2*r)}a${n(r)} ${n(r)} 0 0 1 ${n(-r)} ${n(r)}h${n(2*r-w)}a${n(r)} ${n(r)} 0 0 1 ${n(-r)} ${n(-r)}v${n(2*r-h)}a${n(r)} ${n(r)} 0 0 1 ${n(r)} ${n(-r)}Z`}
    return poly(outlineOf(b.form==='round'?'rect':b.form,{x:s,y:s,w,h}),'Z');
  }
  // 線と矢印の両端。手で形を選んだときは、書き始めと、そこから最も遠い点にする。
  function ends(b){
    if(b.corners?.length===2)return b.corners;
    const a=b.points[0],far=p=>Math.hypot((p[0]-a[0])*b.w,(p[1]-a[1])*b.h);
    return [a,b.points.reduce((z,p)=>far(p)>far(z)?p:z,a)];
  }
  // AIが置ける矢印の向き。名前は ai.py と slide_tools.py の指定と同じ。値は、枠の中の元と先。
  const arrows=Object.freeze({'arrow-right':[[0,.5],[1,.5]],'arrow-left':[[1,.5],[0,.5]],'arrow-down':[[.5,0],[.5,1]],'arrow-up':[[.5,1],[.5,0]],'arrow-right-down':[[0,0],[1,1]],'arrow-right-up':[[0,1],[1,0]],'arrow-left-down':[[1,0],[0,1]],'arrow-left-up':[[1,1],[0,0]]});
  // AIに伝える、見えている向き。反転と角度も数える。
  function facing(b){
    const [a,z]=ends(b),side=axis=>b.flip?.includes(axis)?-1:1,t=Math.atan2((z[1]-a[1])*b.h*side('y'),(z[0]-a[0])*b.w*side('x'))*180/Math.PI+(b.angle??0);
    return ['右','右下','下','左下','左','左上','上','右上'][(Math.round(t/45)%8+8)%8];
  }

  // ---- 手描きペンの線。形は見分けず、揺れだけをならす ----
  // 点から線までの離れ方が near までに収まるよう、点を間引く。長い線でも止まらないよう、再帰を使わない。
  function thin(points,near){
    const keep=new Set([0,points.length-1]),todo=[[0,points.length-1]];
    while(todo.length){
      const [a,z]=todo.pop();let far=near,at=0;
      for(let i=a+1;i<z;i++){const d=toSegment(points[i],points[a],points[z]);if(d>far){far=d;at=i}}
      if(at){keep.add(at);todo.push([a,at],[at,z])}
    }
    return points.filter((_,i)=>keep.has(i));
  }
  // 手の揺れをならし、点を減らす。どの点も元の位置から SHIFT より動かさないので、角も小さい字もつぶれない。両端は動かさない。
  const SHIFT=.8,NEAR=.25;
  function steady(points){
    let p=points.filter((q,i)=>!i||dist(q,points[i-1])>0);if(p.length<3)return p.map(q=>[...q]);
    const from=p;
    for(let k=0;k<3;k++)p=p.map((q,i)=>{
      const a=p[i-1],z=p[i+1];if(!a||!z)return q;
      // 離れた点どうしは混ぜない。速く書いた線の曲がり角を残すため。
      if(Math.max(dist(a,q),dist(q,z))>6)return q;
      const to=[(a[0]+2*q[0]+z[0])/4,(a[1]+2*q[1]+z[1])/4],d=dist(to,from[i]),s=d>SHIFT?SHIFT/d:1;
      return [from[i][0]+(to[0]-from[i][0])*s,from[i][1]+(to[1]-from[i][1])*s];
    });
    return thin(p,NEAR);
  }
  // 点を通る、なめらかな曲線の SVG の d。鋭い角は角のまま残す。点だけの線は、丸い点になる長さ0の線にする。
  function curve(points){
    const n=v=>Math.round(v*100)/100,at=p=>p.map(n).join(' '),last=points.length-1;
    let out='M'+at(points[0]);if(!last)return out+'L'+at(points[0]);
    // 各点での向き。前後の長さが大きく違っても膨らまないよう、手の長さは短いほうに合わせる。
    const hands=points.map((p,i)=>{
      if(!i||i===last)return null;const a=points[i-1],z=points[i+1],d=dist(a,p),e=dist(p,z);if(!d||!e)return null;
      const u=[(p[0]-a[0])/d,(p[1]-a[1])/d],v=[(z[0]-p[0])/e,(z[1]-p[1])/e];if(u[0]*v[0]+u[1]*v[1]<.5)return null; // 60°より鋭い角
      const t=[u[0]+v[0],u[1]+v[1]],size=Math.hypot(...t),reach=Math.min(d,e)/3;return [t[0]/size*reach,t[1]/size*reach];
    });
    for(let i=1;i<=last;i++){
      const a=points[i-1],z=points[i],h=hands[i-1],k=hands[i];
      out+=h||k?`C${at(h?[a[0]+h[0],a[1]+h[1]]:a)} ${at(k?[z[0]-k[0],z[1]-k[1]]:z)} ${at(z)}`:'L'+at(z);
    }
    return out;
  }
  const exports={forms,arrows,has,recognize,path,facing,boundsOf,steady,curve};
  if(typeof module!=="undefined")module.exports=exports;else root.PdfShapes=exports;
})(globalThis);
