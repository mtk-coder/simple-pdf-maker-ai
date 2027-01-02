// デザインの土台の背景を、計算だけで描く。画像も乱数も使わず、同じページからは、いつも同じ絵になる。画面には依存しない。
// 飾りは、ページの中身（avoid）をよける。よけられないときは、小さくするか、描かない。文字の下に残るのは、under が返す淡い色だけ。
(function(root){
  "use strict";
  const T=typeof module!=="undefined"?require('./theme.js'):root.PdfTheme;
  const {mix}=T,z=n=>Math.round(n*10)/10,isDark=c=>T.contrast(c,'#ffffff')>T.contrast(c,'#000000');
  const box=(x,y,w,h)=>`M${z(x)} ${z(y)}H${z(x+w)}V${z(y+h)}H${z(x)}Z`;
  const circle=(x,y,r)=>`M${z(x-r)} ${z(y)}a${z(r)} ${z(r)} 0 1 0 ${z(2*r)} 0a${z(r)} ${z(r)} 0 1 0 ${z(-2*r)} 0Z`;
  // 数の多い丸と弧は、3次の曲線で書く。円弧のままだと、PDFの中で細かい曲線に分けられて重くなる。
  const dot=(x,y,r)=>{const k=z(r*.5523),q=z(r),s=z(q-k);return `M${z(x-r)} ${z(y)}c0 ${-k} ${s} ${-q} ${q} ${-q}c${k} 0 ${q} ${s} ${q} ${q}c0 ${k} ${-s} ${q} ${-q} ${q}c${-k} 0 ${-q} ${-s} ${-q} ${-q}Z`};
  const bow=(x,y,r,from,to)=>{const h=4/3*Math.tan((to-from)/4)*r,at=(t,u)=>`${z(x+r*Math.cos(t)-u*Math.sin(t))} ${z(y-r*Math.sin(t)-u*Math.cos(t))}`;return `M${at(to,0)}C${at(to,-h)} ${at(from,h)} ${at(from,0)}`};
  const poly=list=>'M'+list.map(p=>p.map(z).join(' ')).join('L')+'Z';
  const round=(x,y,w,h,r)=>`M${z(x+r)} ${z(y)}h${z(w-2*r)}a${r} ${r} 0 0 1 ${r} ${r}v${z(h-2*r)}a${r} ${r} 0 0 1 ${-r} ${r}h${z(2*r-w)}a${r} ${r} 0 0 1 ${-r} ${-r}v${z(2*r-h)}a${r} ${r} 0 0 1 ${r} ${-r}Z`;
  // 番号から決まる、並びのばらつき。
  const scatter=seed=>()=>{seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};

  // ---- 季節と業種の小さい絵 ----
  // 向きと大きさを変えて置く形。shape は、半径1の中に書いた線の並び。
  const spot=(shape,x,y,r,t=0)=>{const C=Math.cos(t)*r,S=Math.sin(t)*r;return shape.map(([k,...p])=>{let d=k;for(let i=0;i<p.length;i+=2)d+=`${i?' ':''}${z(x+p[i]*C-p[i+1]*S)} ${z(y+p[i]*S+p[i+1]*C)}`;return d}).join('')};
  const PETAL=[['M',.1,0],['C',.35,-.46,.8,-.46,1,-.14],['L',.85,0],['L',1,.14],['C',.8,.46,.35,.46,.1,0],['Z']];
  const petal=(x,y,r,t)=>spot(PETAL,x-r*.5*Math.cos(t),y-r*.5*Math.sin(t),r,t),five=f=>[0,1,2,3,4].map(i=>f(i*Math.PI*.4-Math.PI/2)).join('');
  const blossom=(x,y,r,turn=0)=>five(t=>spot(PETAL,x,y,r,t+turn)),plum=(x,y,r)=>five(t=>dot(x+r*.56*Math.cos(t),y+r*.56*Math.sin(t),r*.42));
  // もみじの葉。7つに分かれた先と、その間のくびれ。
  const LOBES=[[-128,.5],[-84,.8],[-42,.95],[0,1],[42,.95],[84,.8],[128,.5]],MAPLE=(()=>{const at=(a,k)=>[k*Math.sin(a*Math.PI/180),-k*Math.cos(a*Math.PI/180)],out=[[.03,.95],[-.03,.95],[-.025,.2]];LOBES.forEach(([a,k],i)=>{out.push(at(a-9,k*.62),at(a,k),at(a+9,k*.62));if(i<6)out.push(at((a+LOBES[i+1][0])/2,.3))});out.push([.025,.2]);return [['M',...out[0]],...out.slice(1).map(q=>['L',...q]),['Z']]})();
  const maple=(x,y,r,t=0)=>spot(MAPLE,x,y,r,t);
  // 雪の結晶。線で描く。
  const crystal=(x,y,r)=>[0,1,2,3,4,5].map(i=>spot([['M',0,0],['L',0,-1],['M',-.24,-.9],['L',0,-.66],['L',.24,-.9],['M',-.24,-.6],['L',0,-.36],['L',.24,-.6]],x,y,r,i*Math.PI/3)).join('');
  const LEAF=[['M',0,0],['Q',.45,-.34,1,0],['Q',.45,.34,0,0],['Z']];
  const star=(x,y,r,turn=-Math.PI/2)=>poly(Array.from({length:10},(_,i)=>[x+r*(i%2?.42:1)*Math.cos(turn+i*Math.PI/5),y+r*(i%2?.42:1)*Math.sin(turn+i*Math.PI/5)]));
  // 水引の結び目。輪を2つ重ねる。
  const knot=(x,y,r)=>{const at=(u,v)=>`${z(x+u*r)} ${z(y+v*r)}`;return `M${at(-.15,0)}C${at(-.5,-.75)} ${at(-1.3,-.6)} ${at(-1.2,0)}C${at(-1.3,.6)} ${at(-.5,.75)} ${at(.15,0)}C${at(.5,-.75)} ${at(1.3,-.6)} ${at(1.2,0)}C${at(1.3,.6)} ${at(.5,.75)} ${at(-.15,0)}`};
  const fir=(x,y,h)=>poly([[0,-1],[.2,-.62],[.1,-.62],[.28,-.3],[.14,-.3],[.36,0],[-.36,0],[-.14,-.3],[-.28,-.3],[-.1,-.62],[-.2,-.62]].map(([u,v])=>[x+u*h,y+v*h]));
  // 積もった雪の色。濃い地と淡い地では白、白い紙では淡い影。
  const snowOf=c=>isDark(c.bg)?mix(c.bg,'#ffffff',.86):T.contrast(c.bg,'#ffffff')>1.12?'#ffffff':mix(c.bg,c.accent,.13);
  // 見出しとカードの飾りに使う、100×100 の中の絵。
  const ring=[[-20,20],[70,110],[160,200],[250,290]].map(([p,q])=>{const at=(k,t)=>`${z(50+k*Math.cos(t*Math.PI/180))} ${z(50+k*Math.sin(t*Math.PI/180))}`;return `M${at(46,p)}A46 46 0 0 1 ${at(46,q)}L${at(22,q)}A22 22 0 0 0 ${at(22,p)}Z`}).join('');
  const icons={buoy:circle(50,50,46)+'M28 50a22 22 0 1 1 44 0a22 22 0 1 1 -44 0Z',ring,knot:knot(50,22,40),blossom:blossom(50,52,50),maple:maple(50,50,50),crystal:crystal(50,50,48),tree:fir(50,98,82),star:star(50,16,15)};

  // ---- 文字が載りうる色 ----
  // s は模様の濃さ（1が標準、0で地だけ）。選んだ3色で文字が読めなくなるときに、design.js が下げる。
  const pale=(c,light,dark,s)=>mix(c.bg,c.accent,(isDark(c.bg)?dark:light)*s);
  const ends=(c,s)=>[pale(c,.04,.1,s),pale(c,.24,.3,s)];
  const unders={
    gradient:(c,s)=>{const [a,b]=ends(c,s);return [a,mix(a,b,.5),b]},
    grid:(c,s)=>[pale(c,.09,.11,s),pale(c,.22,.24,s)],
    board:(c,s)=>[mix(c.bg,'#ffffff',.045*s),mix(c.bg,'#ffffff',.13*s)],
    desk:(c,s)=>[pale(c,.3,.3,s)],
    whiteboard:(c,s)=>[mix(c.bg,isDark(c.bg)?'#ffffff':'#000000',.03*s)],
    notebook:(c,s)=>[pale(c,.2,.2,s)],
    // クラフト紙の茶は素材の色。1色目が地、残りは繊維。
    kraft:(c,s)=>['#d6b688','#dfc59d','#c9a673'].map(k=>mix(c.bg,k,s)),
  };
  // カードの面。1枚目から順に使う色。null は、配色の surface をそのまま使う。
  const faces={
    paper:(c,s)=>[isDark(c.bg)?mix(c.bg,'#ffffff',.08*s):mix(c.bg,'#ffffff',.6)],
    sticky:(c,s)=>[mix(c.bg,c.highlight,.24*s),mix(c.bg,'#e9b800',.34*s),mix(c.bg,c.accent,.24*s)],
    outline:c=>[c.bg],hairline:c=>[c.bg],hard:(c,s)=>isDark(c.bg)?null:[mix(c.bg,'#ffffff',.6)],
    dashed:c=>[c.bg],penbox:c=>[c.bg],label:c=>[c.bg],pinned:(c,s)=>[mix(c.bg,isDark(c.bg)?'#ffffff':c.accent,.07*s)],fat:(c,s)=>isDark(c.bg)?null:[mix(c.bg,'#ffffff',.6)],
    draft:c=>[c.bg],noshi:c=>isDark(c.bg)?null:[mix(c.bg,'#ffffff',.6)],petal:c=>isDark(c.bg)?null:[mix(c.bg,'#ffffff',.6)],window:c=>isDark(c.bg)?null:[mix(c.bg,'#ffffff',.6)],
  };
  // 地をそのまま見せるカードか。
  const bare=card=>['chalk','rule','wobble','column','course'].includes(card);
  const cardFaces=(card,c,s=1)=>bare(card)?['transparent']:faces[card]?.(c,s)??null;
  // 見出しの文字の下に敷く、テープ、蛍光ペン、筆の跡の色。
  const tints={tape:[.3,.35],marker:[.32,.38],brush:[.22,.3]};
  const headTint=(heading,c,s=1)=>tints[heading]?mix(c.bg,c.highlight,tints[heading][isDark(c.bg)?1:0]*s):null;
  // c は bg、accent、highlight の3色。
  const under=(base,c,s=1)=>[...(unders[base.ground]?.(c,s)??[]),...(cardFaces(base.card,c,s)??[]).filter(f=>f!=='transparent'),...(tints[base.heading]?[headTint(base.heading,c,s)]:[])];

  // ---- よける計算 ----
  // avoid の1つは {x,y,w,h,ink,head}。ink は、メインの色の上に載ったら文字の色を変えられるもの、head は見出し。
  function around(avoid,W,H){
    const hits=(x,y,w,h,pad=8)=>avoid.some(b=>b.x<x+w+pad&&b.x+b.w>x-pad&&b.y<y+h+pad&&b.y+b.h>y-pad);
    const top=Math.min(H,...avoid.map(b=>b.y)),low=Math.max(0,...avoid.map(b=>b.y+b.h)),left=Math.min(W,...avoid.map(b=>b.x)),right=Math.max(0,...avoid.map(b=>b.x+b.w));
    return {free:(...a)=>!hits(...a),top,low,left,right,
      // 点から、いちばん近い中身までの距離。
      near:(x,y)=>Math.min(1e4,...avoid.map(b=>Math.hypot(Math.max(b.x-x,0,x-b.x-b.w),Math.max(b.y-y,0,y-b.y-b.h)))),
      // 上から下まで並んだ中身の切れ目のうち、want にいちばん近い高さ。下側に残るのは、文字の色を変えられるものだけ。
      cut(want,gap=10){
        const ok=y=>avoid.every(b=>b.y+b.h<=y-gap||b.y>=y+gap&&b.ink),list=[];for(let y=Math.round(H*.45);y<=H-24;y+=4)if(ok(y))list.push(y);
        return list.sort((a,b)=>Math.abs(a-want)-Math.abs(b-want))[0]??null;
      },
      // 中身が全部入るように広げた、中央の紙。
      plate(x,y,pad){
        const l=Math.max(0,Math.min(x,...avoid.map(b=>b.x-pad))),t=Math.max(0,Math.min(y,...avoid.map(b=>b.y-pad))),r=Math.min(W,Math.max(W-x,...avoid.map(b=>b.x+b.w+pad))),d=Math.min(H,Math.max(H-y,...avoid.map(b=>b.y+b.h+pad)));
        return [l,t,r-l,d-t];
      },
      // 表紙に置く紙。左右の空きをそろえる。
      sheet(...at){const [l,t,w,h]=this.plate(...at),x=Math.min(l,W-l-w);return [x,t,W-2*x,h]}};
  }
  // 斜めの縞を、四角の中だけに切って並べる。
  function slants(x0,y0,w,h,step,thick){
    const out=[],clip=(pts,at,keep)=>pts.flatMap((p,i)=>{const q=pts[(i+1)%pts.length],a=keep(p[0]),b=keep(q[0]),m=()=>[at,p[1]+(q[1]-p[1])*(at-p[0])/(q[0]-p[0])];return a?b?[p]:[p,m()]:b?[m()]:[]});
    for(let x=x0-h-step;x<x0+w+step;x+=step){const pts=clip(clip([[x,y0+h],[x+h,y0],[x+h+thick,y0],[x+thick,y0+h]],x0,v=>v>=x0),x0+w,v=>v<=x0+w);if(pts.length>2)out.push(poly(pts))}
    return out.join('');
  }

  // 多角形を、紙面の中だけに切る。PPTXで、スライドの外にはみ出さないようにする。
  function crop(points,W,H){
    for(const [k,at,sign] of [[0,0,1],[0,W,-1],[1,0,1],[1,H,-1]]){
      const keep=p=>(p[k]-at)*sign>=0;points=points.flatMap((p,i)=>{const q=points[(i+1)%points.length],t=(at-p[k])/(q[k]-p[k]),m=()=>[p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t];return keep(p)?keep(q)?[p]:[p,m()]:keep(q)?[m()]:[]});
    }
    return points;
  }
  // 線分を、四角の中だけに切る。入らなければ空。
  function cropLine([x1,y1],[x2,y2],[l,t,r,d]){
    let a=0,b=1;const dx=x2-x1,dy=y2-y1;for(const [p,q] of [[-dx,x1-l],[dx,r-x1],[-dy,y1-t],[dy,d-y1]]){if(!p){if(q<0)return '';continue}const k=q/p;if(p<0)a=Math.max(a,k);else b=Math.min(b,k)}
    return b-a>.001?`M${z(x1+a*dx)} ${z(y1+a*dy)}L${z(x1+b*dx)} ${z(y1+b*dy)}`:'';
  }
  // 紙の下に隠れて見えない模様は描かない。模様の多い土台でも、PDFを軽くするため。
  const hidden=([x,y,w,h],pad=8)=>(l,t,r=l,d=t)=>l>x+pad&&r<x+w-pad&&t>y+pad&&d<y+h-pad;

  // ---- 背景 ----
  // 返すもの: paths（塗りか線）、fade（左上から右下へのグラデーション）、faces（メインの色の面。上の文字の色を変える）、solid（よけられない枠）。
  const makers={
    plain:({c,H,cover,a})=>({paths:cover&&a.free(0,0,14,H)?[{d:box(0,0,14,H),fill:c.accent}]:[]}),
    gradient:({c,s,cover})=>{const e=ends(c,s);return {paths:[],fade:cover?[...e].reverse():e}},
    split:({W,H,c,cover,a,avoid})=>{
      if(cover){const y=a.cut(H*.62);return y===null?{paths:a.low<H-20?[{d:box(0,H-10,W,10),fill:c.accent}]:[]}:{paths:[{d:box(0,y,W,H-y),fill:c.accent}],faces:[{x:0,y,w:W,h:H-y,color:c.accent}]}}
      // 帯は、いちばん上の見出しの下まで。見出しの横や上に、色を変えられないものがあれば、細い線にする。
      const head=avoid.filter(b=>b.head&&b.y<H*.2).sort((p,q)=>p.y-q.y)[0],next=head&&Math.min(H,...avoid.filter(b=>b.y+b.h>head.y+head.h+1).map(b=>b.y)),h=head?Math.min(head.y+head.h+16,(head.y+head.h+next)/2+4):0;
      if(!head||next<head.y+head.h+6||avoid.some(b=>b.y<h&&!b.ink)){const thin=Math.min(14,a.top-8);return {paths:thin>=4?[{d:box(0,0,W,thin),fill:c.accent}]:[]}}
      return {paths:[{d:box(0,0,W,h),fill:c.accent}],faces:[{x:0,y:0,w:W,h,color:c.accent}]};
    },
    vstripe:({W,H,c,cover,a})=>{
      let d='';for(let x=0;x<W;x+=32)d+=box(x,0,Math.min(16,W-x),H);
      const [x,y,w,h]=cover?a.plate(W*.13,H*.15,26):a.plate(40,34,14);
      return {paths:[{d,fill:mix(c.bg,c.accent,isDark(c.bg)?.34:.26)},{d:box(x,y,w,h),fill:c.bg,stroke:c.accent,width:1.5},...(w>40&&h>40?[{d:box(x+6,y+6,w-12,h-12),stroke:c.accent,width:.8}]:[])]};
    },
    dstripe:({W,H,c,cover,a})=>{
      const color=mix(c.accent,c.bg,.72),band=(y,h)=>h<8?[]:[{d:box(0,y,W,h),fill:c.accent},{d:slants(0,y,W,h,40,20),fill:color}];
      if(!cover)return {paths:band(0,Math.min(30,a.top-8))};
      const up=Math.min(H*.16,a.top-20),down=Math.max(H*.84,a.low+20);return {paths:[...band(0,up),...band(down,H-down)]};
    },
    grid:({W,H,c,s,cover,a})=>{
      let thin='',bold='';for(let x=16;x<W;x+=16)x%80?thin+=`M${x} 0V${H}`:bold+=`M${x} 0V${H}`;for(let y=16;y<H;y+=16)y%80?thin+=`M0 ${y}H${W}`:bold+=`M0 ${y}H${W}`;
      const [light,strong]=unders.grid(c,s),paths=[{d:thin,stroke:light,width:.8},{d:bold,stroke:strong,width:1}];
      // 表紙の、製図のような図。
      if(cover)for(const [x,y] of [[W-240,80],[W-240,H-280]])if(a.free(x-10,y-10,190,220)){paths.push({d:box(x,y,160,160)+`M${x} ${y+80}H${x+160}M${x+80} ${y}V${y+160}`,stroke:c.accent,width:2},{d:circle(x+80,y+80,80),stroke:c.accent,width:2},{d:`M${x} ${y+184}H${x+160}M${x} ${y+178}v12M${x+160} ${y+178}v12`,stroke:c.highlight,width:1.5});break}
      return {paths};
    },
    geo:({W,H,c,cover,a})=>{
      const A=c.accent,B=c.highlight,P=mix(c.bg,c.accent,.3),q=cover?z(H/Math.max(1,Math.round(H/(Math.min(W,H)*.19)))):52,paths=[];
      const cell=(X,Y,kind,back,front)=>{if(X<0||Y<0||Y+q>H+1||!a.free(X,Y,q,Math.min(q,H-Y),cover?14:4))return;
        paths.push({d:box(X,Y,q,Math.min(q,H-Y)),fill:back});paths.push({d:{quarter:`M${z(X)} ${z(Y)}h${q}a${q} ${q} 0 0 1 ${-q} ${q}Z`,circle:circle(X+q/2,Y+q/2,q*.36),half:`M${z(X)} ${z(Y+q/2)}a${q/2} ${q/2} 0 0 1 ${q} 0Z`,slope:poly([[X,Y+q],[X+q,Y],[X+q,Y+q]])}[kind],fill:front})};
      if(!cover){cell(W-3*q,0,'slope',c.bg,P);cell(W-2*q,0,'quarter',P,A);cell(W-q,0,'circle',A,B);return {paths}}
      const set=[['quarter',P,A],['circle',A,B],['slope',c.bg,B],['quarter',B,P],['half',A,P],['slope',P,A],['circle',P,A],['quarter',A,B]];
      for(let j=0;j*q<H-q*.4;j++)for(let i=0;i<2;i++)cell(W-(2-i)*q,j*q,...set[(j*2+i)%set.length]);
      return {paths};
    },
    board:({W,H,c,s,cover,a})=>{
      const r=scatter(3),wood='#9a6a3c',[haze,dust]=unders.board(c,s),n=Math.round(W*H/1500);let smear='',grain='';
      for(let i=0;i<14;i++){const x=30+r()*(W-330),y=40+r()*(H-120),w=120+r()*Math.min(260,W*.3),h=10+r()*26;smear+=`M${z(x)} ${z(y)}q${z(w/2)} ${z(-h)} ${z(w)} ${z(h*.3)}l-6 ${z(h)}q${z(-w/2)} ${z(-h*.6)} ${z(6-w)} ${z(h*.1)}Z`}
      for(let i=0;i<n;i++)grain+=`M${z(18+r()*(W-40))} ${z(18+r()*(H-48))}h${z(1+r()*2)}v1h-2Z`;
      const edge=[[0,0,W,16],[0,H-24,W,24],[0,16,16,H-40],[W-16,16,16,H-40]],paths=[{d:smear,fill:haze},{d:grain,fill:dust},{d:edge.map(e=>box(...e)).join(''),fill:wood},{d:box(16,16,W-32,H-40),stroke:mix(wood,'#000000',.45),width:2},{d:box(0,H-24,W,5),fill:mix(wood,'#ffffff',.25)},
        ...[['#ffffff',190,46],['#ffd1dc',136,38],['#fff2a8',90,30]].map(([fill,x,w])=>({d:box(W-x,H-19,w,8),fill}))];
      if(cover)for(const [x,y] of [[W-220,90],[W-220,H-190]])if(a.free(x-10,y-40,190,120)){paths.push({d:`M${x} ${y}q40 -60 80 0q40 60 80 0M${x+40} ${y+62}l30 -40l30 40Z`,stroke:mix(c.bg,c.accent,.8),width:3,round:true});break}
      return {paths,solid:edge.map(([x,y,w,h])=>({x,y,w,h}))};
    },
    desk:({W,H,c,s,cover,a})=>{
      let d='';for(let y=28;y<H;y+=28)for(let x=28;x<W;x+=28)d+=`M${x-.9} ${y-.9}h1.8v1.8h-1.8Z`;
      const paths=[{d,fill:unders.desk(c,s)[0]}],k=Math.min(150,W*.17);
      // 表紙に貼った付箋。右下の角が、めくれている。
      const note=(x,y,turn,fill)=>{
        if(!a.free(x-8,y-8,k+20,k+20))return;const t=turn*Math.PI/180,C=Math.cos(t),S=Math.sin(t),m=x+k/2,n=y+k/2,at=(u,v,dx=0,dy=0)=>[m+(u-k/2)*C-(v-k/2)*S+dx,n+(u-k/2)*S+(v-k/2)*C+dy],e=k*.84;
        paths.push({d:poly([at(0,0,3,5),at(k,0,3,5),at(k,e,3,5),at(e,k,3,5),at(0,k,3,5)]),fill:mix(c.bg,'#000000',.16)},{d:poly([at(0,0),at(k,0),at(k,e),at(e,k),at(0,k)]),fill},{d:poly([at(k,e),at(e,k),at(e,e)]),fill:mix(fill,'#000000',.16)});
      };
      if(cover)[mix(c.bg,'#e9b800',.42),mix(c.bg,c.highlight,.3),mix(c.bg,c.accent,.3)].forEach((f,i)=>{const row=H*[.14,.4,.66][i];note(W-k-[150,30,120][i]*W/1056,row,[-5,4,3][i],f)});
      return {paths};
    },
    corporate:({W,H,c,cover,a})=>{
      if(cover){
        const y=a.cut(H*.7,14),paths=a.free(64,56,80,8)?[{d:box(64,58,80,4),fill:c.accent}]:[];
        if(y!==null)return {paths:[...paths,{d:box(0,y,W,H-y),fill:c.accent},{d:box(0,y-8,W,8),fill:c.highlight}],faces:[{x:0,y,w:W,h:H-y,color:c.accent}]};
        return {paths:[...paths,...(a.low<H-20?[{d:box(0,H-10,W,10),fill:c.accent}]:[])]};
      }
      const foot=Math.min(22,H-a.low-12);
      return {paths:[...(a.top>=14?[{d:box(0,0,W,8),fill:c.accent}]:[]),...(foot>=6?[{d:box(0,H-foot,W,foot),fill:c.accent},{d:box(0,H-foot-4,W,4),fill:c.highlight}]:[])]};
    },
    frame:({W,H,c,cover,a})=>{const [x,y,w,h]=a.plate(cover?26:20,cover?26:20,16);return {paths:[{d:box(0,0,W,H),fill:c.accent},{d:box(x,y,w,h),fill:c.bg},...(w>40&&h>40?[{d:box(x+7,y+7,w-14,h-14),stroke:c.accent,width:1.5}]:[])]}},
    hstripe:({W,H,c,cover,a})=>{
      let d='';const up=Math.min(cover?H*.28:40,a.top-(cover?24:8)),from=Math.max(H-(cover?H*.28:26),a.low+(cover?24:8));
      for(let y=0;y+8<=up;y+=16)d+=box(0,y,W,8);for(let y=H-8;y>=from;y-=16)d+=box(0,y,W,8);
      return {paths:d?[{d,fill:mix(c.bg,c.accent,.8)}]:[]};
    },
    dots:({W,H,c,cover,a})=>{
      // 中央の、点を置かない所。
      const plate=cover?a.sheet(W*.13,H*.18,34):a.plate(34,30,16),[l,t,w,h]=plate;let d='';
      for(let y=0,i=0;y<=H;y+=24,i++)for(let x=i%2?24:0;x<=W;x+=48)if((x+8<l||x-8>l+w||y+8<t||y-8>t+h)&&x>=6&&y>=6&&x<=W-6&&y<=H-6)d+=dot(x,y,6);
      return {paths:[...(d?[{d,fill:mix(c.bg,c.accent,isDark(c.bg)?.45:.34)}]:[])]};
    },
    gingham:({W,H,c,cover,a})=>{
      const s=28,[x,y,w,h]=cover?a.sheet(W*.13,H*.17,30):a.plate(38,34,16),under=hidden([x,y,w,h],10);let one='',two='';
      // 縦と横の帯。重なる所は濃くする。
      for(let X=0;X<W;X+=2*s)one+=box(X,0,Math.min(s,W-X),H);for(let Y=0;Y<H;Y+=2*s)one+=box(0,Y,W,Math.min(s,H-Y));
      for(let Y=0;Y<H;Y+=2*s)for(let X=0;X<W;X+=2*s)if(!under(X,Y,X+s,Y+s))two+=box(X,Y,Math.min(s,W-X),Math.min(s,H-Y));
      return {paths:[{d:one,fill:mix(c.bg,c.accent,.3)},{d:two,fill:mix(c.bg,c.accent,.62)},{d:round(x,y,w,h,10),fill:c.bg},...(w>40&&h>40?[{d:round(x+7,y+7,w-14,h-14,5),stroke:c.accent,width:1.5,dash:[7,5]}]:[])]};
    },
    wave:({W,H,c,cover,a})=>{
      const from=Math.max(cover?H*.66:H-54,a.low+(cover?24:8)),k=H-from,paths=[];if(k<12)return {paths};
      const wave=(y,high,long,turn)=>{let d=`M0 ${H}V${z(y+high*Math.sin(turn*6.283))}`;const n=Math.ceil(W/24);for(let i=1;i<=n;i++){const x=W*i/n;d+=`L${z(x)} ${z(y+high*Math.sin((x/long+turn)*6.283))}`}return d+`V${H}Z`},high=Math.min(26,k*.16);
      return {paths:[[from+high,high,W*.9,.1,.2],[from+k*.3+high,high*.9,W*.7,.45,.45],[from+k*.62+high*.5,high*.7,W*1.1,.8,1]].map(([y,h,l,t,m])=>({d:wave(y,h,l,t),fill:mix(c.bg,c.accent,m)}))};
    },
    seigaiha:({W,H,c,cover,a})=>{
      const r=W/(2*Math.round(W/(cover?88:60))),from=Math.max(cover?H*.64:H-46,a.low+(cover?24:8)),paths=a.top>=18?[{d:box(0,0,W,cover?10:8),fill:c.accent}]:[];
      // 手前の波に隠れる所を引かずに済むよう、輪ごとに、見える角度だけを描く。
      const rows=Math.floor((H-from-r/2)/(r/2));if(rows<1)return {paths};
      const rings=[1,.72,.44,.18].map(k=>[k*r,Math.acos((k*k+.25)/(2*k)/Math.sqrt(1.25))-Math.atan(.5)]),top=H+r/2-rows*r/2;let d='',fill='';
      for(let j=0;j<=rows;j++){const y=top+j*r/2;for(let x=j%2?r:0;x<=W+1;x+=2*r)for(const [q,low] of rings){if(y-H>=q)continue;const t=Math.max(low,y>H?Math.asin((y-H)/q):0);d+=bow(x,y,q,x>W-1?Math.PI/2:t,x<1?Math.PI/2:Math.PI-t)}}
      const n=Math.round(W/(2*r)),y=top-r/2;fill=`M0 ${H}V${z(top-r)}`;for(let i=0;i<n;i++){const x=i*2*r;fill+=`A${z(r)} ${z(r)} 0 0 1 ${z(x+r)} ${z(top)}A${z(r)} ${z(r)} 0 0 1 ${z(x+2*r)} ${z(top-r)}`}fill+=`V${H}Z`;
      const dark=isDark(c.bg);return {paths:[...paths,{d:fill,fill:mix(c.bg,c.accent,dark?.16:.1)},{d,stroke:mix(c.bg,c.accent,dark?.7:.62),width:1.1}]};
    },
    asanoha:({W,H,c,cover,a})=>{
      const w=Math.min(cover?W*.3:54,W-a.right-14);if(w<20)return {paths:[]};
      const s=36,h=s*Math.sqrt(3)/2,l=W-w,area=[l,0,W,H],seg=(p,q)=>cropLine(p,q,area);let d='';
      // 三角の格子は長い線でまとめて引き、三角の中の3本だけを1つずつ引く。
      for(let y=0;y<=H;y+=h)d+=seg([l,y],[W,y]);
      const lean=H/Math.sqrt(3);for(let x=l-((l%s)+s)-Math.ceil(lean/s)*s;x<W+lean+s;x+=s)d+=seg([x,0],[x+lean,H])+seg([x,0],[x-lean,H]);
      for(let j=0,y=0;y<H;y+=h,j++)for(let x=l-l%s-2*s+(j%2?s/2:0);x<W+s;x+=s){const up=[x+s/2,y+h/3],down=[x+s,y+h*2/3];for(const p of [[x,y],[x+s,y],[x+s/2,y+h]])d+=seg(up,p);for(const p of [[x+s/2,y+h],[x+s*1.5,y+h],[x+s,y]])d+=seg(down,p)}
      const dark=isDark(c.bg);return {paths:[{d:box(l,0,w,H),fill:mix(c.bg,c.accent,dark?.14:.12)},{d,stroke:mix(c.bg,c.accent,dark?.65:.55),width:1},{d:box(l-5,0,2,H),fill:c.accent}]};
    },
    confetti:({W,H,c,cover,a})=>{
      const r=scatter(7),d=['','','',''],by=[c.accent,c.highlight,mix(c.bg,c.accent,.45),mix(c.bg,c.highlight,.5)],[l,t]=cover?[W*.14,H*.2]:[54,50],n=Math.round((W*H-(W-2*l)*(H-2*t))/(cover?2600:1500));
      for(let i=0,made=0;made<n&&i<n*8;i++){
        const x=12+r()*(W-24),y=12+r()*(H-24),s=4+r()*6,turn=r()*6.28,C=Math.cos(turn),S=Math.sin(turn);if(x>l&&x<W-l&&y>t&&y<H-t||!a.free(x-s,y-s,2*s,2*s,10))continue;
        d[made%4]+=made%3?poly([[-s,-s*.45],[s,-s*.45],[s,s*.45],[-s,s*.45]].map(([u,v])=>[x+u*C-v*S,y+u*S+v*C])):dot(x,y,s*.6);made++;
      }
      return {paths:d.flatMap((v,i)=>v?[{d:v,fill:by[i]}]:[])};
    },
    whiteboard:({W,H,c,s,cover,a})=>{
      const edge=[[0,0,W,14],[0,H-28,W,28],[0,14,14,H-42],[W-14,14,14,H-42]],paths=[];
      // 板の照り返し。
      for(const [x,w] of [[.12,.1],[.26,.03],[.62,.16]]){const q=crop([[W*x+H*.35,14],[W*(x+w)+H*.35,14],[W*(x+w)-H*.25,H-28],[W*x-H*.25,H-28]],W,H);if(q.length>2)paths.push({d:poly(q),fill:unders.whiteboard(c,s)[0]})}
      paths.push({d:edge.map(e=>box(...e)).join(''),fill:'#b8bec5'},{d:box(14,14,W-28,H-42),stroke:'#8f969e',width:1.5},{d:box(0,H-18,W,18),fill:'#9aa1a9'},{d:round(60,H-25,64,13,2),fill:'#4b5563'});
      for(const [i,f] of ['#222222','#c8102e','#1d5fd1'].entries())paths.push({d:round(W-270+i*74,H-23,60,10,4),fill:f},{d:round(W-228+i*74,H-23,18,10,4),fill:'#eceff2'});
      if(cover)for(const [x,y] of [[W-260,70],[W-260,H-170]])if(a.free(x-10,y-10,210,80)){paths.push({d:box(x,y,60,42)+box(x+120,y,60,42),stroke:c.highlight,width:3,round:true},{d:`M${x+68} ${y+21}h43M${x+101} ${y+12}l10 9l-10 9`,stroke:c.accent,width:3,round:true});break}
      return {paths,solid:edge.map(([x,y,w,h])=>({x,y,w,h}))};
    },
    notebook:({W,H,c,s,a})=>{
      let d='',hole='';for(let y=92;y<H-10;y+=30)d+=`M0 ${y}H${W}`;
      const x=Math.min(58,a.left-12),paths=[{d,stroke:unders.notebook(c,s)[0],width:1}];if(x<16)return {paths};
      paths.push({d:`M${x-4} 0V${H}M${x} 0V${H}`,stroke:mix(c.bg,'#d23b4e',.6),width:1});
      if(x>=40){const n=Math.round(H/86);for(let i=0;i<n;i++)hole+=circle(x/2-2,H*(i+.5)/n,8);paths.push({d:hole,fill:mix(c.bg,isDark(c.bg)?'#ffffff':'#000000',.24)})}
      return {paths};
    },
    kraft:({W,H,c,s,cover,a})=>{
      const r=scatter(5),[ground,...fibres]=unders.kraft(c,s),paths=[{d:box(0,0,W,H),fill:ground}];
      for(const f of fibres){let d='';for(let i=0;i<Math.round(W*H/5200);i++){const x=12+r()*(W-24),y=12+r()*(H-24),l=3+r()*9,t=r()*3.14;d+=`M${z(x)} ${z(y)}l${z(l*Math.cos(t))} ${z(l*Math.sin(t))}`}paths.push({d,stroke:f,width:1})}
      // 表紙は、貼ったラベル。本文は、端の縫い目。
      if(cover){const [x,y,w,h]=a.sheet(W*.14,H*.22,34);paths.push({d:round(x,y,w,h,6),fill:c.bg},{d:round(x+9,y+9,w-18,h-18,3),stroke:c.accent,width:2})}
      else{const i=Math.min(22,a.left-10,a.top-10,W-a.right-10,H-a.low-10);if(i>=8)paths.push({d:box(i,i,W-2*i,H-2*i),stroke:mix(ground,'#5a3d1c',.6),width:1.5,dash:[9,6]})}
      return {paths};
    },
    cork:({W,H,c,cover,a})=>{
      const r=scatter(9),[x,y,w,h]=cover?a.sheet(W*.14,H*.16,36):a.plate(34,30,16),under=hidden([x,y,w,h],6),paths=[{d:box(0,0,W,H),fill:'#c1935a'}];
      for(const f of ['#a97b45','#d9ae76','#8f6434','#e3bd88']){let d='';for(let i=0;i<Math.round(W*H/2700);i++){const u=6+r()*(W-12),v=6+r()*(H-12),s=1.2+r()*3;if(!under(u-s,v-s,u+s*1.3,v+s))d+=poly([[u,v-s],[u+s*1.3,v],[u+s*.3,v+s],[u-s,v+s*.3]])}if(d)paths.push({d,fill:f})}
      paths.push({d:box(Math.min(x+4,W),Math.min(y+6,H),Math.min(w,W-x-4),Math.min(h,H-y-6)),fill:'#8a6336'},{d:box(x,y,w,h),fill:c.bg});
      for(const [u,f] of [[x+20,c.accent],[x+w-20,c.highlight]])if(a.free(u-9,y+5,18,20,2))paths.push({d:circle(u+2,y+18,7),fill:mix(c.bg,'#000000',.22)},{d:circle(u,y+15,7),fill:f},{d:circle(u-2,y+13,2),fill:mix(f,'#ffffff',.65)});
      return {paths};
    },
    watercolor:({W,H,c,cover,a})=>{
      const r=scatter(11),A=c.accent,B=c.highlight,paths=[],k=Math.min(W,H)/594;
      // にじみ。外ほど淡い面を重ねる。中身に届かない大きさにし、透かしは使わない。
      const blot=(x,y,R,color)=>{
        R=Math.min(R,a.near(x,y)-8);if(R<26)return;const n=30,wave=Array.from({length:n},(_,i)=>.84+.09*Math.sin(i/n*18.85+R)+r()*.07);
        for(let j=0;j<7;j++){const q=R*(1-j*.085),p=wave.map((v,i)=>{const t=i/n*6.283,u=q*(v+(r()-.5)*.05);return [Math.min(W,Math.max(0,x+u*Math.cos(t))),Math.min(H,Math.max(0,y+u*Math.sin(t)))]}),mid=i=>[(p[i%n][0]+p[(i+1)%n][0])/2,(p[i%n][1]+p[(i+1)%n][1])/2].map(z).join(' ');
          let d='M'+mid(0);for(let i=1;i<=n;i++)d+=`Q${p[i%n].map(z).join(' ')} ${mid(i)}`;paths.push({d:d+'Z',fill:mix(c.bg,color,.1+j*.065)})}
      };
      for(const [x,y,R,f] of cover?[[W*.08,H*.08,230*k,A],[W*.92,H*.9,260*k,A],[W*.78,H*.12,150*k,B],[W*.16,H*.94,150*k,B]]:[[0,0,150,A],[W,H,150,A],[W,0,96,B]])blot(x,y,R,f);
      return {paths};
    },
    doodle:({W,H,c,cover,a})=>{
      const r=scatter(21),line=(x1,y1,x2,y2)=>{const n=Math.max(4,Math.round(Math.hypot(x2-x1,y2-y1)/40));let d='';for(let i=1;i<=n;i++){const t=i/n,j=i<n?4:0;d+=`L${z(x1+(x2-x1)*t+(r()-.5)*j)} ${z(y1+(y2-y1)*t+(r()-.5)*j)}`}return d};
      const paths=[],i=Math.min(18,a.left-10,a.top-10,W-a.right-10,H-a.low-10),pen=(d,stroke,width)=>paths.push({d,stroke,width,round:true});
      if(i>=8)pen(`M${i} ${i+2}`+line(i,i+2,W-i,i)+line(W-i,i,W-i-2,H-i)+line(W-i-2,H-i,i,H-i-1)+line(i,H-i-1,i,i+2),mix(c.bg,isDark(c.bg)?'#ffffff':'#222222',.6),2);
      const sun=(x,y,R)=>{if(!a.free(x-R*1.5,y-R*1.5,R*3,R*3))return;let d=circle(x,y,R);for(let k=0;k<10;k++){const t=k*.628;d+=`M${z(x+R*1.18*Math.cos(t))} ${z(y+R*1.18*Math.sin(t))}L${z(x+R*1.42*Math.cos(t))} ${z(y+R*1.42*Math.sin(t))}`}pen(d,c.highlight,2.6)};
      if(!cover)sun(W-58,54,15);
      else{sun(W-130,120,40);const x=W-330,y=H-60;if(a.free(x-10,y-110,280,110))pen(`M${x} ${y}q35 -100 70 0m-54 -40h38M${x+120} ${y}v-64q-36 -20 0 -52q36 32 0 52M${x+190} ${y}v-44q-28 -16 0 -40q28 24 0 40M${x-10} ${y}h270`,c.accent,2.6)}
      return {paths};
    },
    sunburst:({W,H,c,cover,a})=>{
      const sun=cover?Math.min(150,H-a.low-56):0,X=W/2,Y=cover?H:-60,far=W+H,rays=[];
      for(let i=0;i<36;i+=2){const at=k=>[X+far*Math.cos(k*Math.PI/18),Y+far*Math.sin(k*Math.PI/18)],q=crop([[X,Y],at(i),at(i+1)],W,H);if(q.length>2)rays.push(poly(q))}
      const [x,y,w,h]=cover?a.sheet(W*.13,H*.14,28):a.plate(32,28,14),low=sun>=50?Math.min(y+h,H-sun-18):y+h,half=(R,fill)=>({d:`M${z(X-R)} ${H}a${z(R)} ${z(R)} 0 0 1 ${z(2*R)} 0Z`,fill});
      return {paths:[{d:rays.join(''),fill:mix(c.bg,c.accent,isDark(c.bg)?.26:.3)},...(sun>=50?[half(sun,c.accent),half(sun*.8,c.highlight),half(sun*.6,c.accent)]:[]),{d:round(x,y,w,low-y,22),fill:c.bg,stroke:c.accent,width:cover?4:3}]};
    },
    ornate:({W,H,c,cover,a})=>{
      const i=Math.min(cover?34:28,a.left-12,a.top-12,W-a.right-12,H-a.low-12);if(i<14)return {paths:[]};
      const paths=[{d:box(i-8,i-8,W-2*i+16,H-2*i+16),stroke:c.accent,width:.8},{d:box(i,i,W-2*i,H-2*i),stroke:c.accent,width:2}],ends=[[i+9,i+9,1,1],[W-i-9,i+9,-1,1],[i+9,H-i-9,1,-1],[W-i-9,H-i-9,-1,-1]];let d='';
      // 四隅の飾り。どの隅でも中身に当たらない大きさにそろえる。入らなければ、どこにも付けない。
      const n=[cover?64:36,26,18].find(n=>ends.every(([x,y,u,v])=>a.free(u>0?x:x-n,v>0?y:y-n,n,n,3)));
      if(n)for(const [x,y,u,v] of ends)d+=`M${x} ${y+v*n}V${y}H${x+u*n}M${x+u*n*.16} ${y+v*n*.62}A${n*.46} ${n*.46} 0 0 ${u*v>0?0:1} ${x+u*n*.62} ${y+v*n*.16}`+circle(x+u*n*.2,y+v*n*.2,n*.05);
      if(d)paths.push({d,stroke:c.accent,width:1.2});return {paths};
    },
    cyber:({W,H,c,cover,a})=>{
      const Y=Math.max(cover?H*.64:H-50,a.low+(cover?24:8)),paths=[],area=[0,Y,W,H];let d='';
      if(cover){const r=scatter(4);for(let i=0;i<70;i++){const x=24+r()*(W-48),y=24+r()*(Y-60);if(a.free(x-2,y-2,4,4))d+=box(x-.8,y-.8,1.6,1.6)}if(d)paths.push({d,fill:mix(c.bg,c.accent,.6)});d=''}
      if(H-Y>=16){const n=cover?8:4;for(let i=-16;i<=16;i++)d+=cropLine([W/2+i*(cover?30:60),Y],[W/2+i*(cover?170:110),H],area);for(let k=1;k<n;k++)d+=`M0 ${z(Y+(H-Y)*(k/n)**1.8)}H${W}`;paths.push({d,stroke:mix(c.bg,c.accent,cover?.42:.3),width:1},{d:box(0,Y-1,W,cover?2:1),fill:cover?c.accent:mix(c.bg,c.accent,.6)})}
      // 四隅のかぎと、右上の配線。
      const i=Math.min(18,a.left-8,a.top-8,W-a.right-8,H-a.low-8);if(i>=6)paths.push({d:`M${i} ${i+40}V${i}H${i+40}M${W-i-40} ${i}H${W-i}V${i+40}M${i} ${H-i-40}V${H-i}H${i+40}M${W-i-40} ${H-i}H${W-i}V${H-i-40}`,stroke:c.accent,width:2});
      if(a.free(W-220,16,150,16,2))paths.push({d:`M${W-220} 18h90l12 12h46`,stroke:mix(c.bg,c.accent,.6),width:1.5});
      return {paths};
    },
    magazine:({W,H,c,cover,a,M})=>{
      const text=isDark(c.bg)?'#ffffff':c.text;
      if(!cover)return {paths:a.top>=46?[{d:box(M,28,W-2*M,5),fill:text},{d:box(M,28,64,5),fill:c.accent}]:[]};
      const x=Math.max(W*.66,a.right+26),w=W-x,paths=a.top>=70&&x-2*M>60?[{d:box(M,48,x-2*M,5),fill:text}]:[];if(w<W*.14)return {paths:[...paths,{d:box(0,0,10,H),fill:c.accent}]};
      const R=Math.min(w*.3,H*.2),on=T.pick(['#ffffff',c.text,'#1b2634'],[c.accent]),X=x+w/2,Y=H*.38;
      return {paths:[...paths,{d:box(x,0,w,H),fill:c.accent},{d:circle(X,Y,R*1.35),stroke:on,width:2},{d:circle(X,Y,R),fill:c.highlight},{d:`M${z(x+w*.12)} ${H-92}H${z(W-w*.12)}M${z(x+w*.12)} ${H-76}H${z(W-w*.36)}`,stroke:on,width:2}]};
    },
    minimal:({H,c,cover,a,M})=>{const [w,h,y]=cover?[56,4,H-120]:[28,2,H-36],x=M+5;return {paths:a.free(x,y,w,h,6)?[{d:box(x,y,w,h),fill:c.accent}]:[]}},
    pop:({W,H,c,cover,a})=>{
      const t=isDark(c.bg)?'#ffffff':c.text,dark=isDark(c.bg),A=mix(c.bg,c.accent,dark?.35:.28),B=mix(c.bg,c.highlight,dark?.4:.35),paths=[];
      if(!cover){
        const k=[1,.75,.5].find(k=>a.free(W-130*k,0,130*k,60*k)&&a.free(W-60*k,0,60*k,108*k));
        if(k)paths.push({d:poly([[W-170*k,0],[W,0],[W,110*k]]),fill:A,stroke:t,width:3},{d:circle(W-40*k,28*k,15*k),fill:c.highlight,stroke:t,width:3});return {paths};
      }
      if(a.top>=30)paths.push({d:box(0,0,W,18),fill:c.accent},{d:`M0 20H${W}`,stroke:t,width:4});
      if(a.free(0,H-170,170,170)){let d='';for(let y=0;y<9;y++)for(let x=0;x<9-y;x++)d+=circle(12+x*18,H-12-y*18,5.5-y*.4);paths.push({d,fill:c.accent})}
      const star=(x,y,R)=>poly(Array.from({length:20},(_,i)=>{const q=i%2?R*.68:R,g=i/20*Math.PI*2;return [x+q*Math.cos(g),y+q*Math.sin(g)]}));
      const at=[150,115,85].flatMap(R=>[.5,.72,.3].map(k=>[W-R-36,Math.min(H-R-30,Math.max(R+40,H*k)),R])).find(([x,y,R])=>a.free(x-R,y-R,2*R+10,2*R+10));
      if(at){const [x,y,R]=at;paths.push({d:star(x+9,y+9,R),fill:t},{d:star(x,y,R),fill:B,stroke:t,width:4},{d:circle(x,y,R*.46),fill:c.accent,stroke:t,width:4})}
      return {paths};
    },
    // ---- 季節・行事 ----
    sakura:({W,H,c,cover,a})=>{
      const r=scatter(31),dark=isDark(c.bg),light=mix(c.bg,c.accent,dark?.45:.24),deep=mix(c.bg,c.accent,dark?.68:.42),wood=mix(c.bg,c.accent,.8),paths=[],by=['',''];let hearts='';
      const k=cover?Math.min(1,W/900,H/594)*(H>W?1:1.15):.42,X=u=>W-u*k,Y=v=>v*k,flower=(u,v,R,i)=>{const x=X(u),y=Y(v),q=R*k;if(x+q>W||y-q<0||!a.free(x-q,y-q,2*q,2*q,4))return;by[i%2]+=blossom(x,y,q,i*.5);hearts+=dot(x,y,q*.16)};
      // 右上から伸びる枝と花。
      const twigs=[[[0,40],[90,30],[190,70],[330,62]],[[120,42],[170,100],[200,130],[250,190]],[[0,130],[50,150],[80,200],[110,270]]];
      if(a.free(X(330),0,330*k,(cover?280:110)*k,4)){
        twigs.slice(0,cover?3:1).forEach(([p,q,s,e],i)=>paths.push({d:`M${z(X(p[0]))} ${z(Y(p[1]))}C${z(X(q[0]))} ${z(Y(q[1]))} ${z(X(s[0]))} ${z(Y(s[1]))} ${z(X(e[0]))} ${z(Y(e[1]))}`,stroke:wood,width:z([9,5,6][i]*Math.max(.45,k)),round:true}));
        [[40,40,34],[112,58,30],[78,92,26],[178,46,32],[238,78,28],[300,52,24],[150,20,18],[330,78,16],...(cover?[[170,118,28],[214,164,24],[252,200,18],[48,160,28],[84,214,26],[28,216,20],[112,262,17]]:[])].forEach(([u,v,R],i)=>flower(u,v,R,i));
      }
      // 舞う花びら。本文では、端だけに置く。
      const n=cover?26:12,fall=['',''];for(let i=0,made=0;made<n&&i<n*12;i++){const x=16+r()*(W-32),y=cover?H*.3+r()*(H*.7-20):r()<.5?H-14-r()*26:60+r()*(H-90),q=(cover?9:6)+r()*5;if(!cover&&y<H-44&&x>20&&x<W-20||!a.free(x-q,y-q,2*q,2*q,cover?16:3))continue;fall[made++%2]+=petal(x,y,q,r()*6.28)}
      return {paths:[...paths,...[by[0]+fall[0],by[1]+fall[1]].flatMap((d,i)=>d?[{d,fill:[light,deep][i]}]:[]),...(hearts?[{d:hearts,fill:wood}]:[])]};
    },
    beach:({W,H,c,cover,a})=>{
      const dark=isDark(c.bg),paths=[],Y=Math.max(cover?H*.64:H-58,a.low+(cover?26:8)),k=H-Y,sand=mix(c.bg,c.highlight,dark?.5:.34);
      // 太陽と、入道雲。
      const R=cover?Math.min(62,W*.07):24,x=cover?W-R*2.6:W-R-22,y=cover?R*2:R+14;if(a.free(x-R*1.4,y-R*1.4,R*2.8,R*2.8,2))paths.push({d:circle(x,y,R*1.35),fill:mix(c.bg,c.highlight,dark?.35:.22)},{d:circle(x,y,R),fill:mix(c.highlight,'#ffffff',dark?0:.25)});
      if(k<22)return {paths};
      if(cover){const s=Math.min(W*.3,300),l=W-s*1.15,t=s*.42;if(a.free(l,Y-t,s,t,6)){let d='';for(const [u,v,q] of [[.14,.84,.15],[.3,.62,.2],[.48,.4,.24],[.66,.56,.2],[.84,.82,.16]])d+=circle(l+u*s,Y-t+v*t,Math.min(q*t*1.6,t*(1-v)+2));const fill=mix(c.bg,c.accent,dark?.3:.14);paths.push({d,fill},{d:box(l+s*.06,Y-t*.34,s*.88,t*.34),fill})}}
      // 水平線のある海と、光。下は砂浜。
      const shore=Y+k*.62,bend=u=>shore+k*.1*Math.sin(u*9)+k*.05*Math.sin(u*23),edge=low=>{let d='';const n=Math.ceil(W/20);for(let i=0;i<=n;i++)d+=`L${z(W*i/n)} ${z(Math.min(H,bend(i/n)+low))}`;return d};
      paths.push({d:box(0,Y,W,k),fill:mix(c.bg,c.accent,.82)},{d:box(0,Y+k*.3,W,k*.7),fill:mix(c.bg,c.accent,.6)});
      const r=scatter(12);let d='';for(let i=0;i<(cover?34:20);i++){const u=r()*W,v=Y+k*(.08+r()*.42),w=(cover?16:10)+r()*30;d+=`M${z(u)} ${z(v)}h${z(Math.min(w,W-u))}`}paths.push({d,stroke:mix(c.bg,c.accent,dark?1:.3),width:cover?2:1.2});
      const foam=Math.max(3,k*.05);paths.push({d:`M0 ${H}`+edge(0)+`L${W} ${H}Z`,fill:dark?mix(c.bg,'#ffffff',.8):'#ffffff'},{d:`M0 ${H}`+edge(foam)+`L${W} ${H}Z`,fill:sand});
      // ヨットと、砂浜のひとで。
      const s=cover?58:17,v=Y+(cover?8:3),u=cover?W*.16:W*.72;if(a.free(u-s,v-s*1.3,s*2,s*1.3,2))paths.push({d:poly([[u-s*.05,v-s*1.2],[u-s*.05,v-s*.2],[u-s*.7,v-s*.2]])+poly([[u+s*.05,v-s],[u+s*.05,v-s*.2],[u+s*.55,v-s*.2]]),fill:dark?'#ffffff':c.highlight},{d:poly([[u-s*.8,v-s*.12],[u+s*.75,v-s*.12],[u+s*.5,v+s*.16],[u-s*.5,v+s*.16]]),fill:dark?c.highlight:mix(c.accent,'#000000',.3)});
      const q=Math.min(15,k*.11);paths.push({d:star(W*.86,H-q*1.25,q,-1.3)+star(W*.1,H-q*1.1,q*.8,-1.9),fill:mix(c.highlight,c.bg,.15)});
      return {paths};
    },
    momiji:({W,H,c,cover,a})=>{
      const r=scatter(23),dark=isDark(c.bg),by=['','','',''],tones=[mix(c.bg,c.accent,.9),mix(c.bg,c.accent,dark?.45:.5),mix(c.bg,mix(c.accent,c.highlight,.45),.85),mix(c.bg,c.accent,dark?.68:.72)],put=(x,y,R,t,i,pad=4)=>{if(x-R<1||x+R>W-1||y-R<1||y+R>H-1||!a.free(x-R,y-R,2*R,2*R,pad))return;by[i%4]+=maple(x,y,R,t)};
      // 下に積もった葉。中身に届かない高さまで。
      const deep=Math.min(cover?H*.24:46,H-a.low-10),n=Math.round(W/(cover?15:19));
      for(let i=0;i<n;i++){const x=W*(i+.5)/n,hill=cover?.35+.65*Math.abs(x/W-.4)/.6:.6+.4*Math.sin(x/90),R=(cover?24:14)+r()*(cover?16:6);if(deep>R*2)put(x+r()*10-5,H-R-2-r()*Math.max(0,deep*hill-R*2),R,r()*6.28,i,3)}
      // 右上から散る葉。
      (cover?[[70,70,52],[170,58,38],[112,150,34],[240,110,24],[58,232,28],[190,196,20],[320,54,18],[120,290,17]]:[[34,32,22],[78,24,15],[30,78,12],[112,38,9]]).forEach(([u,v,R],i)=>put(W-u,v,R,[.5,-.7,2.2,1.2,-1.6,.2,2.8,-.4][i],i));
      return {paths:by.flatMap((d,i)=>d?[{d,fill:tones[i]}]:[])};
    },
    snow:({W,H,c,cover,a})=>{
      const r=scatter(17),dark=isDark(c.bg),paths=[],far=mix(c.bg,dark?'#ffffff':c.accent,dark?.3:.2),flake=dark?mix(c.bg,'#ffffff',.75):mix(c.bg,c.accent,.42);
      const Y=Math.max(cover?H*.68:H-60,a.low+(cover?30:8)),k=H-Y,top=(x,[y,high,long,turn])=>y+high*Math.sin((x/long+turn)*6.283);
      const hill=line=>{let d=`M0 ${H}`;const n=Math.ceil(W/24);for(let i=0;i<=n;i++)d+=`L${z(W*i/n)} ${z(top(W*i/n,line))}`;return d+`V${H}Z`};
      if(k>=24){
        const one=[Y+k*.34,k*.12,W*1.1,.15],two=[Y+k*.62,k*.1,W*.8,.6];paths.push({d:hill(one),fill:far});
        // 木。先に雪をかぶせる。
        let wood='',cap='';for(const [u,h] of cover?[[.72,.72],[.79,1],[.87,.82],[.94,.62],[.08,.58],[.15,.4]]:[[.8,.62],[.85,.85],[.9,.7],[.06,.6],[.1,.45]]){const x=W*u,t=Math.min(k*(cover?.85:.62),W*.17)*h,y=top(x,two)+3;if(!a.free(x-t*.4,y-t,t*.8,t,3))continue;wood+=fir(x,y,t);cap+=poly([[x,y-t],[x+t*.13,y-t*.76],[x+t*.04,y-t*.8],[x-t*.03,y-t*.72],[x-t*.13,y-t*.76]])}
        if(wood)paths.push({d:wood,fill:dark?mix(c.bg,'#ffffff',.5):mix(c.bg,c.accent,.85)},{d:cap,fill:dark?'#ffffff':mix(c.bg,'#ffffff',.9)});
        paths.push({d:hill(two),fill:snowOf(c)});
      }
      // 結晶と、降る雪。
      let big='',fine='';for(const [u,v,R] of cover?[[90,84,46],[210,60,26],[178,170,20],[60,210,18],[300,120,14]]:[[34,34,20],[78,26,11],[28,74,8]])if(a.free(W-u-R,v-R,2*R,2*R,4))big+=crystal(W-u,v,R);
      for(let i=0;i<(cover?110:60);i++){const x=8+r()*(W-16),y=8+r()*(Y-20),q=1.3+r()*(cover?2.8:1.6);if((cover||x<46||x>W-46||y<30)&&a.free(x-q,y-q,2*q,2*q,cover?10:5))fine+=dot(x,y,q)}
      if(fine)paths.push({d:fine,fill:flake});if(big)paths.push({d:big,stroke:flake,width:cover?2.2:1.5,round:true});
      return {paths};
    },
    xmas:({W,H,c,cover,a})=>{
      const dark=isDark(c.bg),paths=[],drop=Math.min(cover?66:36,a.top-16);
      const gift=(x,y,w,f,b)=>paths.push({d:box(x,y-w*.8,w,w*.8),fill:f},{d:box(x+w*.42,y-w*.8,w*.16,w*.8),fill:b},{d:`M${z(x+w*.5)} ${z(y-w*.78)}q${z(-w*.34)} ${z(-w*.34)} ${z(-w*.34)} ${z(-w*.06)}ZM${z(x+w*.5)} ${z(y-w*.78)}q${z(w*.34)} ${z(-w*.34)} ${z(w*.34)} ${z(-w*.06)}Z`,fill:b});
      // 上の端に下げた電球。
      if(drop>=14){
        const n=Math.max(2,Math.round(W/(cover?300:240))),w=W/n,s=Math.min(cover?9:6,drop*.2),sag=drop-s*2.6,bulbs=['','',''];let cord='M0 3',caps='',i=0;
        for(let j=0;j<n;j++){cord+=`Q${z((j+.5)*w)} ${z(sag*2)} ${z((j+1)*w)} 3`;for(const t of [.1,.26,.42,.58,.74,.9]){const x=(j+t)*w,y=3*(1-2*t*(1-t))+sag*4*t*(1-t);caps+=box(x-s*.4,y-1,s*.8,s*.6);bulbs[i++%3]+=`M${z(x-s*.45)} ${z(y+s*.5)}C${z(x-s*1.1)} ${z(y+s*1.2)} ${z(x-s*.6)} ${z(y+s*2.3)} ${z(x)} ${z(y+s*2.5)}C${z(x+s*.6)} ${z(y+s*2.3)} ${z(x+s*1.1)} ${z(y+s*1.2)} ${z(x+s*.45)} ${z(y+s*.5)}Z`}}
        paths.push({d:cord,stroke:mix(c.bg,c.accent,.75),width:cover?2.5:1.8},...bulbs.map((d,i)=>({d,fill:[c.highlight,c.accent,dark?'#ffffff':mix(c.bg,c.highlight,.5)][i]})),{d:caps,fill:mix(c.bg,dark?'#ffffff':'#000000',.5)});
      }
      if(cover){
        // ツリーと、贈り物の箱。
        const h=[.62,.5,.4,.32,.26].map(k=>H*k).find(h=>h*.8<W*.42&&a.free(W-h*.86,H-h*1.2,h*.86,h*1.2,6));
        if(h){const x=W-h*.46,y=H-h*.12;let balls='',other='';for(const [i,[u,v]] of [[-.08,.5],[.06,.66],[-.16,.82],[.1,.87],[.19,.93],[-.02,.92],[.02,.38]].entries())if(i%2)other+=dot(x+u*h,y-h+v*h,h*.024);else balls+=dot(x+u*h,y-h+v*h,h*.024);
          paths.push({d:box(x-h*.045,y,h*.09,h*.08),fill:mix(c.accent,'#000000',.35)},{d:fir(x,y,h),fill:c.accent},{d:`M${z(x-h*.1)} ${z(y-h*.6)}Q${z(x)} ${z(y-h*.52)} ${z(x+h*.12)} ${z(y-h*.58)}M${z(x-h*.2)} ${z(y-h*.28)}Q${z(x)} ${z(y-h*.16)} ${z(x+h*.2)} ${z(y-h*.26)}`,stroke:mix(c.accent,c.bg,.55),width:3,round:true},{d:balls,fill:c.highlight},{d:other,fill:mix(c.accent,c.bg,.78)},{d:star(x,y-h,h*.07),fill:c.highlight});
          for(const [u,s,f,b] of [[-.36,.17,c.highlight,c.accent],[.26,.13,mix(c.bg,c.accent,.45),c.highlight]])if(x+u*h+s*h<W)gift(x+u*h,H-h*.04,s*h,f,b);
          paths.push({d:box(0,H-h*.04,W,h*.04),fill:mix(c.bg,c.accent,dark?.3:.24)});
        }
        return {paths};
      }
      // 下の両端の、贈り物の箱。
      for(const x of [18,W-60])if(a.free(x,H-36,42,30,3)){gift(x,H-7,24,c.highlight,c.accent);gift(x+26,H-7,16,mix(c.bg,c.accent,.5),c.highlight)}
      return {paths};
    },
    newyear:({W,H,c,cover,a})=>{
      const dark=isDark(c.bg),paths=[],two=mix(c.bg,c.highlight,dark?.85:.75);
      // 霞。丸い端の帯を、ずらして重ねる。
      const haze=list=>{const d=list.map(([x,y,w,h])=>{const l=Math.max(0,x),q=Math.min(W,x+w)-l;return q>h&&a.free(l,y,q,h,4)?round(l,y,q,h,z(h/2)):''}).join('');if(d)paths.push({d,fill:mix(c.bg,c.accent,dark?.24:.13)})};
      if(cover){
        const R=[.25,.2,.16].map(k=>Math.min(W,H)*k).find(R=>a.free(W-R*2.5,R*.5,R*2.2,R*2.2,8));if(R)paths.push({d:circle(W-R*1.4,R*1.6,R),fill:c.accent});
        // 富士山。
        const y=Math.max(H*.72,a.low+26),h=H-y;if(h>50){const w=Math.min(W*.62,h*3.6),x=W-w*1.02,at=(u,v)=>[x+u*w,y+v*h];paths.push({d:poly([at(0,1),at(.2,.72),at(.41,.06),at(.47,0),at(.53,.02),at(.58,.07),at(.8,.7),at(1,1)]),fill:mix(c.bg,dark?'#ffffff':c.highlight,dark?.35:.62)},{d:poly([at(.41,.06),at(.47,0),at(.53,.02),at(.58,.07),at(.655,.28),at(.6,.22),at(.56,.36),at(.5,.22),at(.45,.38),at(.41,.24),at(.345,.27)]),fill:dark?'#ffffff':mix(c.bg,c.highlight,.08)})}
        haze([[W*.52,H*.3,W*.3,18],[W*.6,H*.3+24,W*.4,18],[W*.5,H*.84,W*.34,16],[W*.58,H*.84+22,W*.5,16],[-20,H*.88,W*.3,16],[-20,H*.88+22,W*.2,16]]);
      }else{haze([[W-250,H-38,190,11],[W-180,H-22,200,11],[-20,H-30,130,11],[-20,H-16,80,9]]);let p='';for(const [x,y,R] of [[W-52,H-34,12],[W-24,H-24,9],[22,H-26,10]])if(a.free(x-R,y-R,2*R,2*R,3))p+=plum(x,y,R);if(p)paths.push({d:p,fill:mix(c.bg,c.accent,.75)})}
      // 水引。上の端に通し、途中で結ぶ。
      const y=cover?30:20,s=cover?17:11,x=cover?W*.3:W*.5;if(a.top>=y+s+8){const g=cover?4:3,l=x-s*1.1,q=x+s*1.1;paths.push(...[-1,0,1].map(i=>({d:`M0 ${y+i*g}H${z(l-4)}M${z(q+4)} ${y+i*g}H${W}`,stroke:i?c.accent:two,width:cover?2.4:1.8})),{d:knot(x,y,s),stroke:c.accent,width:cover?3:2.2,round:true},{d:knot(x,y,s*.72),stroke:two,width:cover?2.4:1.6,round:true})}
      return {paths};
    },
    // ---- 業種 ----
    // 赤十字の標章と紛れるため、どの色でも十字は描かない。
    medical:({W,H,c,cover,a})=>{
      const dark=isDark(c.bg),paths=[],soft=mix(c.bg,c.accent,dark?.3:.18);
      // 心電図の線。
      const s=cover?Math.min(74,(H-a.low-30)*.42):Math.min(17,(H-a.low-10)*.42),y=cover?Math.max(H*.8,a.low+s+22):H-s*1.15-4;
      if(s>=8){let d=`M0 ${z(y)}`;const step=s*(cover?6.2:13),n=Math.ceil(W/step);for(let i=0;i<n;i++){const x=(i+.35)*step;if(x+s*2.3>W)break;d+=`H${z(x)}q${z(s*.2)} ${z(-s*.34)} ${z(s*.4)} 0h${z(s*.2)}l${z(s*.13)} ${z(s*.22)}l${z(s*.24)} ${z(-s*1.2)}l${z(s*.26)} ${z(s*1.75)}l${z(s*.2)} ${z(-s*.77)}h${z(s*.2)}q${z(s*.26)} ${z(-s*.5)} ${z(s*.54)} 0`}
        if(cover)paths.push({d:box(0,y+s*.75,W,H-y-s*.75),fill:soft});paths.push({d:d+`H${W}`,stroke:c.accent,width:cover?3.5:1.8,round:true})}
      // カプセルと錠剤。
      const pill=(x,y,R,t)=>{const L=R*1.25,e=(L+R)*1.02;if(x+e>W||y-e<0||!a.free(x-e,y-e,2*e,2*e,3))return;const C=Math.cos(t),S=Math.sin(t),at=(u,v)=>`${z(x+u*C-v*S)} ${z(y+u*S+v*C)}`,k=R*.5523,half=m=>`M${at(0,-R)}L${at(m*L,-R)}C${at(m*(L+k),-R)} ${at(m*(L+R),-k)} ${at(m*(L+R),0)}C${at(m*(L+R),k)} ${at(m*(L+k),R)} ${at(m*L,R)}L${at(0,R)}Z`;paths.push({d:half(1),fill:c.accent},{d:half(-1),fill:mix(c.bg,c.highlight,dark?.8:.7)},{d:`M${at(-L*.8,-R*.45)}L${at(L*.8,-R*.45)}`,stroke:'#ffffff',width:z(R*.16),round:true})};
      const tablet=(x,y,R)=>{if(x+R<=W&&a.free(x-R,y-R,2*R,2*R,3))paths.push({d:circle(x,y,R),fill:soft},{d:`M${z(x-R*.55)} ${z(y+R*.55)}L${z(x+R*.55)} ${z(y-R*.55)}`,stroke:mix(c.bg,c.accent,.55),width:z(Math.max(1.2,R*.08)),round:true})};
      if(cover){const k=Math.min(1,W/1000);pill(W-130*k,130*k,46*k,-.7);tablet(W-270*k,92*k,40*k);tablet(W-92*k,286*k,52*k);pill(W-236*k,232*k,26*k,.5);tablet(W-340*k,180*k,20*k)}
      else{pill(W-36,34,11,-.7);tablet(W-78,28,13);tablet(W-106,42,7)}
      return {paths};
    },
    blueprint:({W,H,c,cover,a})=>{
      const line=mix(c.bg,c.accent,.8),thin=mix(c.bg,c.accent,.5),paths=[],i=Math.min(22,a.left-12,a.top-12,W-a.right-12,H-a.low-12);
      if(i>=12){
        // 図面の枠と、区画の印。
        let d='';for(let k=1;k<8;k++)d+=`M${z(W*k/8)} ${i-8}V${i}M${z(W*k/8)} ${H-i}V${H-i+8}`;for(let k=1;k<6;k++)d+=`M${i-8} ${z(H*k/6)}H${i}M${W-i} ${z(H*k/6)}H${W-i+8}`;
        paths.push({d:box(i-8,i-8,W-2*i+16,H-2*i+16)+d,stroke:thin,width:.9},{d:box(i,i,W-2*i,H-2*i),stroke:line,width:2.4});
        // 右下の表題欄。
        const w=cover?330:270,h=cover?64:26,x=W-i-w,y=H-i-h;if(a.free(x,y,w,h,5)){let g=`M${x} ${y}V${H-i}M${x} ${y}H${W-i}M${z(x+w*.5)} ${y}V${H-i}M${z(x+w*.78)} ${y}V${H-i}`,t='';if(cover)g+=`M${x} ${y+h/2}H${W-i}`;for(const [u,v,q] of cover?[[.04,.25,.3],[.54,.25,.16],[.82,.25,.1],[.04,.75,.38],[.54,.75,.12],[.82,.75,.13]]:[[.05,.5,.32],[.55,.5,.15],[.83,.5,.1]])t+=`M${z(x+w*u)} ${z(y+h*v)}h${z(w*q)}`;paths.push({d:g,stroke:line,width:1.4},{d:t,stroke:thin,width:cover?4:3})}
      }
      if(!cover)return {paths};
      // 表紙の間取り図。壁、戸の開き、窓、寸法線。
      const spots=[1.25,1,.8,.62].flatMap(k=>[H*.13,H*.56].map(y=>[k,y])),[k,y]=spots.find(([k,y])=>a.free(W-i-36-270*k,y,270*k,236*k,8))??[];if(!k)return {paths};
      const X=u=>z(W-i-36-270*k+u*k),Y=v=>z(y+v*k),seg=(list,more)=>paths.push({d:list.map(([p,q,s,t])=>`M${X(p)} ${Y(q)}L${X(s)} ${Y(t)}`).join(''),...more});
      paths.push({d:box(X(30),Y(30),240*k,170*k),fill:mix(c.bg,c.accent,.1)});
      seg([[30,30,90,30],[140,30,270,30],[270,26,270,90],[270,140,270,204],[270,200,200,200],[160,200,30,200],[30,204,30,26],[150,30,150,80],[150,112,150,200],[150,130,196,130],[228,130,270,130]],{stroke:c.accent,width:z(6*k)});
      seg([[90,27,140,27],[90,33,140,33],[267,90,267,140],[273,90,273,140]],{stroke:line,width:1.2});
      paths.push({d:`M${X(160)} ${Y(200)}V${Y(160)}A${z(40*k)} ${z(40*k)} 0 0 1 ${X(200)} ${Y(200)}M${X(150)} ${Y(112)}H${X(118)}A${z(32*k)} ${z(32*k)} 0 0 1 ${X(150)} ${Y(80)}M${X(196)} ${Y(130)}V${Y(162)}A${z(32*k)} ${z(32*k)} 0 0 0 ${X(228)} ${Y(130)}`,stroke:line,width:1.4});
      seg([[30,12,270,12],[30,6,30,18],[150,6,150,18],[270,6,270,18],[10,30,10,200],[4,30,16,30],[4,200,16,200]],{stroke:c.highlight,width:1.4});
      paths.push({d:circle(X(54),Y(222),11*k),stroke:line,width:1.4},{d:poly([[X(54),Y(208)],[X(59),Y(228)],[X(54),Y(224)],[X(49),Y(228)]]),fill:line});
      return {paths};
    },
    school:({W,H,c,cover,a})=>{
      const dark=isDark(c.bg),paths=[],h=Math.min(cover?44:28,a.top-12);
      // 上の端の定規。
      if(h>=14){let d='';for(let x=10,i=0;x<W-4;x+=8,i++)d+=`M${x} ${h}v${z(-h*(i%10?i%5?.24:.38:.58))}`;paths.push({d:box(0,0,W,h),fill:mix(c.bg,c.highlight,dark?.35:.24)},{d,stroke:mix(c.bg,dark?'#ffffff':'#000000',.6),width:1.1},{d:box(0,h,W,2),fill:mix(c.bg,c.highlight,.75)})}
      const pencil=(x,y,w,t)=>{const tip=t*1.5;paths.push({d:box(x+t*1.1,y,w-tip-t*1.1,t),fill:c.accent},{d:box(x+t*1.1,y+t*.34,w-tip-t*1.1,t*.32),fill:mix(c.accent,dark?'#000000':'#ffffff',.3)},{d:box(x,y,t*.8,t),fill:c.highlight},{d:box(x+t*.8,y,t*.5,t),fill:'#b4bac1'},{d:poly([[x+w-tip,y],[x+w,y+t/2],[x+w-tip,y+t]]),fill:'#ecd0a4'},{d:poly([[x+w-tip*.36,y+t*.32],[x+w,y+t/2],[x+w-tip*.36,y+t*.68]]),fill:mix(c.accent,'#000000',.45)})};
      if(!cover){
        // 下の端の、鉛筆と消しゴム。
        if(a.free(28,H-30,220,13,5))pencil(28,H-30,220,13);
        const x=W-96;if(a.free(x,H-36,64,22,5))paths.push({d:round(x,H-34,58,20,4),fill:mix(c.bg,dark?'#ffffff':c.accent,.22)},{d:box(x+20,H-34,38,20),fill:c.highlight});return {paths};
      }
      // 表紙の校舎。時計の付いた塔と、並んだ窓。
      const w=[.5,.42,.34].map(k=>W*k).find(w=>a.free(W-w-20,H-w*.56-30,w,w*.56+30,8));
      if(!w){if(a.free(28,H-30,220,13,5))pencil(28,H-30,220,13);return {paths}}
      const x=W-w-24,y=H-34,t=w*.3,glass=dark?mix(c.bg,'#000000',.2):mix(c.bg,'#ffffff',.85),X=x+w/2,b=w*.16;let win='',green='';for(let j=0;j<3;j++)for(let i=0;i<4;i++)for(const s of [x+w*.035+i*w*.088,X+b/2+w*.045+i*w*.088])win+=box(s,y-t+t*(.12+j*.3),w*.06,t*.17);
      for(const u of [.1,.2,.8,.9])green+=dot(x+u*w,y-w*.035,w*.045);
      paths.push({d:box(x,y-t,w,t),fill:mix(c.bg,c.accent,dark?.4:.26)},{d:box(x-5,y-t-7,w+10,7),fill:c.accent},{d:win,fill:glass},{d:box(X-b/2,y-t*1.5,b,t*1.5),fill:mix(c.bg,c.accent,dark?.55:.42)},{d:poly([[X-b*.66,y-t*1.5],[X,y-t*1.5-b*.42],[X+b*.66,y-t*1.5]]),fill:c.accent},{d:circle(X,y-t*1.18,b*.26),fill:glass,stroke:c.accent,width:2},{d:`M${z(X)} ${z(y-t*1.18-b*.17)}V${z(y-t*1.18)}H${z(X+b*.12)}`,stroke:c.accent,width:2,round:true},{d:box(X-b*.26,y-t*.42,b*.52,t*.42),fill:c.accent},{d:green,fill:mix(c.bg,c.highlight,.7)},{d:box(0,y,W,5),fill:mix(c.bg,c.accent,.6)});
      return {paths};
    },
    eatery:({W,H,c,cover,a})=>{
      const dark=isDark(c.bg),paths=[],h=Math.min(cover?92:40,a.top-12);
      // 店先の日よけ。
      if(h>=14){const n=Math.round(W/(cover?66:44)/2)*2+1,w=W/n,q=Math.min(w/2,h*.45),y=h-q,one=['',''];for(let i=0;i<n;i++)one[i%2]+=`M${z(i*w)} 0H${z((i+1)*w)}V${z(y)}C${z((i+1)*w)} ${z(y+q*1.33)} ${z(i*w)} ${z(y+q*1.33)} ${z(i*w)} ${z(y)}Z`;
        paths.push({d:one[0],fill:c.accent},{d:one[1],fill:dark?mix(c.bg,c.accent,.3):mix(c.bg,'#ffffff',.7),stroke:c.accent,width:1},{d:box(0,0,W,cover?10:5),fill:mix(c.accent,'#000000',.25)})}
      const line=mix(c.bg,c.accent,.75),fork=(x,y,s)=>`M${z(x-s*.18)} ${z(y-s)}V${z(y-s*.5)}Q${z(x-s*.18)} ${z(y-s*.25)} ${z(x)} ${z(y-s*.25)}Q${z(x+s*.18)} ${z(y-s*.25)} ${z(x+s*.18)} ${z(y-s*.5)}V${z(y-s)}M${z(x)} ${z(y-s)}V${z(y+s)}`,knife=(x,y,s)=>`M${z(x)} ${z(y+s)}V${z(y-s)}q${z(s*.24)} ${z(s*.3)} ${z(s*.2)} ${z(s*.95)}H${z(x)}`;
      if(cover){
        // 皿と、ナイフとフォーク。皿には葉を1枚。
        const [R,y]=[.24,.2,.16,.13].flatMap(k=>[.56,.72].map(v=>[Math.min(W,H)*k,H*v])).find(([R,y])=>y+R<H-14&&a.free(W-R*3.4,y-R,R*3.2,R*2,8))??[];
        if(R){const x=W-R*1.8;paths.push({d:circle(x,y,R),fill:dark?mix(c.bg,'#ffffff',.14):mix(c.bg,'#ffffff',.75),stroke:line,width:2.5},{d:circle(x,y,R*.68),stroke:mix(c.bg,c.accent,.4),width:1.5},{d:[-2.35,-1.57,-.79].map(t=>spot(LEAF,x,y+R*.3,R*.62,t)).join(''),fill:mix(c.bg,c.highlight,.75)},{d:fork(x-R*1.34,y,R*.82)+knife(x+R*1.24,y,R*.82),stroke:line,width:z(Math.max(3,R*.045)),round:true})}
        return {paths};
      }
      const y=H-24;if(a.free(W/2-16,y-15,32,30,4))paths.push({d:fork(W/2-7,y,13)+knife(W/2+6,y,13),stroke:line,width:1.6,round:true});
      const side=[[28,W/2-34],[W/2+34,W-28]].filter(([l,q])=>a.free(l,y-2,q-l,4,4)).map(([l,q])=>`M${z(l)} ${y}H${z(q)}`).join('');if(side)paths.push({d:side,stroke:mix(c.bg,c.accent,.5),width:1.2});
      return {paths};
    },
    estate:({W,H,c,cover,a})=>{
      const r=scatter(41),dark=isDark(c.bg),paths=[],k=Math.min(cover?H*.3:54,H-a.low-(cover?26:8));
      if(k>=22){
        const base=H-Math.max(6,k*.1);let back='',body='',roof='',win='',door='',tree='';
        for(let x=-4;x<W;){const w=k*(.3+r()*.25),h=k*(.55+r()*.35),l=Math.max(0,x);back+=box(l,base-h,Math.min(W,x+w)-l,h);x+=w+k*.06}
        // 手前の並び。家、木、集合住宅。
        for(let x=k*.1,i=0;;i++){
          const kind=i%4,w=k*[.62,.24,.46,.56][kind];if(x+w>W-4)break;
          if(kind===1)tree+=dot(x+w/2,base-k*.3,w*.5)+box(x+w*.44,base-k*.19,w*.12,k*.19);
          else if(kind===2){const h=k*.8;body+=box(x,base-h,w,h);for(let j=0;j<4;j++)for(let m=0;m<2;m++)win+=box(x+w*(.16+m*.4),base-h+h*(.1+j*.19),w*.28,h*.11);door+=box(x+w*.38,base-h*.16,w*.24,h*.16)}
          else{const h=k*(kind?.42:.34),e=w*.1;body+=box(x+e,base-h,w-2*e,h);roof+=poly([[x,base-h],[x+w/2,base-h-w*.36],[x+w,base-h]]);win+=box(x+w*.2,base-h*.78,w*.22,h*.36);door+=box(x+w*.58,base-h*.68,w*.18,h*.68)}
          x+=w+k*.12;
        }
        paths.push({d:back,fill:mix(c.bg,c.accent,dark?.28:.2)},{d:tree,fill:mix(c.bg,c.highlight,dark?.5:.55)},{d:body,fill:mix(c.bg,c.accent,dark?.6:.62)},{d:roof,fill:c.accent},{d:win,fill:dark?c.highlight:mix(c.bg,'#ffffff',.7)},{d:door,fill:mix(c.accent,'#000000',dark?.45:.3)},{d:box(0,base,W,H-base),fill:c.accent});
      }
      // 表紙の、地図の印。
      if(cover){const s=Math.min(W*.085,88),x=W-s*1.7,y=s*.9;if(a.free(x-s,y-s*.7,s*2,s*2.5,6))paths.push({d:`M${z(x)} ${z(y+s*1.5)}C${z(x-s*.25)} ${z(y+s*1.05)} ${z(x-s*.75)} ${z(y+s*.6)} ${z(x-s*.75)} ${z(y+s*.1)}C${z(x-s*.75)} ${z(y-s*.9)} ${z(x+s*.75)} ${z(y-s*.9)} ${z(x+s*.75)} ${z(y+s*.1)}C${z(x+s*.75)} ${z(y+s*.6)} ${z(x+s*.25)} ${z(y+s*1.05)} ${z(x)} ${z(y+s*1.5)}Z`,fill:c.highlight},{d:poly([[x-s*.42,y+s*.06],[x,y-s*.36],[x+s*.42,y+s*.06],[x+s*.28,y+s*.06],[x+s*.28,y+s*.42],[x-s*.28,y+s*.42],[x-s*.28,y+s*.06]]),fill:c.bg})}
      return {paths};
    },
    app:({W,H,c,cover,a})=>{
      const dark=isDark(c.bg),paths=[],bar=Math.min(cover?36:28,a.top-10),foot=Math.min(18,H-a.low-10),mid=mix(c.bg,c.accent,.45),side=Math.min(34,a.left-12),top=bar>=14?bar:0,low=foot>=8?foot:0,l=side>=16?side:20;
      // 編集画面の枠。上の帯、行番号の列、下の帯。
      if(top){const q=top*.17,w=cover?196:146;paths.push({d:box(0,0,W,top),fill:mix(c.bg,c.accent,dark?.22:.14)},{d:box(l,top*.28,w,top*.72),fill:c.bg},{d:box(l,top*.22,w,2.5),fill:c.accent},{d:box(l+14,top*.56,70,4)+circle(W-20-q*3.6,top/2,q)+circle(W-20-q*7.2,top/2,q),fill:mid},{d:circle(W-20,top/2,q),fill:c.highlight})}
      if(side>=16){let d='';for(let y=top+18,i=0;y<H-low-8;y+=20,i++)d+=box(side-6-(i%7===3?12:8),y,i%7===3?12:8,3);paths.push({d:box(0,top,side,H-top-low),fill:mix(c.bg,c.accent,dark?.1:.06)},{d,fill:mix(c.bg,c.accent,.34)})}
      if(low)paths.push({d:box(0,H-low,W,low),fill:c.accent},{d:box(l,H-low/2-1.5,60,3)+box(W-90,H-low/2-1.5,30,3)+box(W-50,H-low/2-1.5,30,3),fill:mix(c.accent,c.bg,.6)});
      if(!cover)return {paths};
      // 表紙の、つながる点と、色分けした行。
      const k=[1,.8,.62].find(k=>a.free(W-340*k,top+20,310*k,180*k,6));
      if(k){const X=u=>z(W-340*k+u*k),Y=v=>z(top+20+v*k),N=[[40,60],[130,24],[150,112],[232,60],[290,130],[60,150]];paths.push({d:[[0,1],[0,2],[1,3],[2,3],[3,4],[2,5],[1,2]].map(([i,j])=>`M${X(N[i][0])} ${Y(N[i][1])}L${X(N[j][0])} ${Y(N[j][1])}`).join(''),stroke:mid,width:2},...N.map(([u,v],i)=>({d:circle(X(u),Y(v),[13,10,18,13,10,9][i]*k),fill:[c.accent,mid,c.accent,c.highlight,c.accent,mid][i]})))}
      const w=Math.min(W*.4,380),h=170,x=W-w-34,y=H-low-h-26;
      if(a.free(x,y,w,h,8)){const r=scatter(6),d=['','',''];for(let j=0;j<6;j++){let u=x+22+[0,18,36,36,18,0][j];for(let i=0;i<4&&u<x+w-70;i++){const q=18+r()*60;d[(i+j)%3]+=round(u,y+40+j*20,Math.min(q,x+w-20-u),7,3.5);u+=q+9}}
        paths.push({d:round(x,y,w,h,8),fill:dark?mix(c.bg,'#000000',.35):mix(c.bg,c.accent,.08),stroke:mid,width:1.2},{d:[0,1,2].map(i=>circle(x+18+i*14,y+17,4)).join(''),fill:mid},...d.map((v,i)=>({d:v,fill:[c.accent,mid,c.highlight][i]})))}
      return {paths};
    },
  };
  // id は背景の番号、c は配色、s は模様の濃さ、M は左右の余白。
  function draw(id,{W,H,c,cover=false,s=1,avoid=[],M=64}){return {faces:[],solid:[],...makers[id]({W,H,c,s,cover,avoid,M,a:around(avoid,W,H)})}}
  const exports={draw,under,cardFaces,bare,headTint,isDark,icons,snowOf,ids:Object.keys(makers)};
  if(typeof module!=="undefined")module.exports=exports;else root.PdfGrounds=exports;
})(globalThis);
