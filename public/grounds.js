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
  };
  // 地をそのまま見せるカードか。
  const bare=card=>['chalk','rule','wobble','column'].includes(card);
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
  };
  // id は背景の番号、c は配色、s は模様の濃さ、M は左右の余白。
  function draw(id,{W,H,c,cover=false,s=1,avoid=[],M=64}){return {faces:[],solid:[],...makers[id]({W,H,c,s,cover,avoid,M,a:around(avoid,W,H)})}}
  const exports={draw,under,cardFaces,bare,headTint,isDark,ids:Object.keys(makers)};
  if(typeof module!=="undefined")module.exports=exports;else root.PdfGrounds=exports;
})(globalThis);
