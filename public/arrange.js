// 回転、整列、等間隔、重なり順、目安線の計算。画面に依存しない。位置は、どれも資料の座標（CSSピクセル）。
(function(root){
  "use strict";
  const rad=a=>(a??0)*Math.PI/180;
  const spin=([x,y],a)=>{const c=Math.cos(rad(a)),s=Math.sin(rad(a));return [x*c-y*s,x*s+y*c]};
  // 回転した後の四隅。左上、右上、右下、左下の順。
  function corners(b){
    const cx=b.x+b.w/2,cy=b.y+b.h/2;
    return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>{const [x,y]=b.angle?spin([i*b.w/2,j*b.h/2],b.angle):[i*b.w/2,j*b.h/2];return [cx+x,cy+y]});
  }
  // 見た目の外側を囲む四角。回転していなければ、元の枠と同じ。
  function bounds(b){
    if(!b.angle)return {x:b.x,y:b.y,w:b.w,h:b.h};
    const p=corners(b),xs=p.map(a=>a[0]),ys=p.map(a=>a[1]),x=Math.min(...xs),y=Math.min(...ys);
    return {x,y,w:Math.max(...xs)-x,h:Math.max(...ys)-y};
  }
  function union(boxes){
    const x=Math.min(...boxes.map(b=>b.x)),y=Math.min(...boxes.map(b=>b.y));
    return {x,y,w:Math.max(...boxes.map(b=>b.x+b.w))-x,h:Math.max(...boxes.map(b=>b.y+b.h))-y};
  }
  const outside=(b,width,height)=>{const r=bounds(b);return r.x<-1||r.y<-1||r.x+r.w>width+1||r.y+r.h>height+1};
  // 傾けて紙面からはみ出したものを、収まる分だけ内側へ寄せる。
  function keepInside(b,width,height){
    const r=bounds(b),move=(at,size,room)=>size>room?0:at<0?-at:at+size>room?room-at-size:0;
    b.x=Math.round(b.x+move(r.x,r.w,width));b.y=Math.round(b.y+move(r.y,r.h,height));
  }
  // 右下のつまみで大きさを変える。回転していても、左上の角を動かさない。
  function resize(a,dx,dy,keep,min=8,max=4800){
    const [lx,ly]=a.angle?spin([dx,dy],-a.angle):[dx,dy],fit=n=>Math.max(min,Math.min(max,n));let w=fit(a.w+lx),h=fit(a.h+ly);
    if(keep){const k=Math.max(min/a.w,min/a.h,Math.min(max/a.w,max/a.h,Math.max(w/a.w,h/a.h)));w=a.w*k;h=a.h*k}
    if(!a.angle)return {x:a.x,y:a.y,w,h};
    const [tx,ty]=corners(a)[0],[ox,oy]=spin([w/2,h/2],a.angle);return {x:tx+ox-w/2,y:ty+oy-h/2,w,h};
  }
  // 回すつまみの位置から角度を決める。step があればその刻み、なければ水平と垂直の近くで吸い付く。
  function rotate(b,[x,y],step=0){
    const a=Math.atan2(y-b.y-b.h/2,x-b.x-b.w/2)*180/Math.PI+90;
    if(step)return Math.round(a/step)*step;
    const near=Math.round(a/90)*90;return Math.abs(a-near)<=3?near:Math.round(a);
  }
  // グループは1つのまとまりとして動かす。
  function units(blocks){
    const map=new Map();for(const b of blocks){const key=b.group?'g:'+b.group:'b:'+b.id;map.set(key,[...(map.get(key)??[]),b])}
    return [...map.values()].map(list=>({list,pinned:list.some(b=>b.pin),...union(list.map(bounds))}));
  }
  const shift=(u,dx,dy)=>{if(!u.pinned)for(const b of u.list){b.x=Math.round(b.x+dx);b.y=Math.round(b.y+dy)}};
  // 紙面、余白の内側、選んだ要素どうしのどれかの枠（area）にそろえる。slack は、枠の内側の余白の分だけ外へ出す量。
  function align(blocks,side,area,slack=()=>0){
    const list=units(blocks),box=area??union(list);
    for(const u of list){
      const s=u.list.length===1?slack(u.list[0]):0;
      if(side==='left')shift(u,box.x-s-u.x,0);if(side==='right')shift(u,box.x+box.w+s-u.x-u.w,0);if(side==='center')shift(u,box.x+box.w/2-u.x-u.w/2,0);
      if(side==='top')shift(u,0,box.y-u.y);if(side==='bottom')shift(u,0,box.y+box.h-u.y-u.h);if(side==='middle')shift(u,0,box.y+box.h/2-u.y-u.h/2);
    }
  }
  // 両端を動かさず、間の空きを等しくする。
  function distribute(blocks,axis){
    const [at,size]=axis==='x'?['x','w']:['y','h'],list=units(blocks).sort((a,b)=>a[at]+a[size]/2-b[at]-b[size]/2);if(list.length<3)return;
    const first=list[0],last=list.at(-1),gap=(last[at]+last[size]-first[at]-list.reduce((n,u)=>n+u[size],0))/(list.length-1);let to=first[at];
    for(const u of list){const d=to-u[at];if(u!==first&&u!==last)shift(u,axis==='x'?d:0,axis==='x'?0:d);to+=u[size]+gap}
  }
  // 選んだものを、まとめて拡大縮小する。グループや複数のときは、並び方の比も保つ。
  function scale(blocks,k){
    const box=union(blocks.map(bounds)),cx=box.x+box.w/2,cy=box.y+box.h/2;
    k=Math.max(...blocks.map(b=>8/Math.min(b.w,b.h)),Math.min(...blocks.map(b=>4800/Math.max(b.w,b.h)),k));
    for(const b of blocks.filter(b=>!b.pin)){const mx=cx+(b.x+b.w/2-cx)*k,my=cy+(b.y+b.h/2-cy)*k;b.w=Math.round(b.w*k);b.h=Math.round(b.h*k);b.x=Math.round(mx-b.w/2);b.y=Math.round(my-b.h/2)}
  }
  // 重なり順。forward、backward は、重なる相手を1つだけ越える。指示と完成物は別々に数える。
  function order(blocks,picked,to){
    const is=b=>picked.includes(b),chosen=blocks.filter(is),rest=blocks.filter(b=>!is(b));
    if(to==='front')return [...rest,...chosen];if(to==='back')return [...chosen,...rest];
    const out=[...blocks],up=to==='forward',index=up?[...out.keys()].reverse():[...out.keys()];
    for(const i of index){
      if(!is(out[i]))continue;const b=out[i];let j=i+(up?1:-1);while(out[j]&&Boolean(out[j].note)!==Boolean(b.note))j+=up?1:-1;
      if(!out[j]||is(out[j]))continue;out.splice(i,1);out.splice(j,0,b);
    }
    return out;
  }
  // 動かしている枠を、近くの線に吸い付ける。返すのは、ずらす量と、表示する目安線。
  function snap(box,others,lines,near){
    const axis=(at,size,more)=>{
      const own=[box[at],box[at]+box[size]/2,box[at]+box[size]],goals=[...more,...others.flatMap(o=>[o[at],o[at]+o[size]/2,o[at]+o[size]])];let best=null;
      for(const g of goals)for(const o of own)if(Math.abs(g-o)<=near&&(!best||Math.abs(g-o)<Math.abs(best.d)))best={d:g-o,at:g};
      return best;
    };
    const x=axis('x','w',lines.x),y=axis('y','h',lines.y);
    return {dx:x?.d??0,dy:y?.d??0,guides:[...(x?[{axis:'x',at:x.at}]:[]),...(y?[{axis:'y',at:y.at}]:[])]};
  }
  const exports={corners,bounds,union,outside,keepInside,resize,rotate,units,align,distribute,scale,order,snap};
  if(typeof module!=="undefined")module.exports=exports;else root.PdfArrange=exports;
})(globalThis);
