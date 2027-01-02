// デザインの土台の背景を、計算だけで描く。画像も乱数も使わず、同じページからは、いつも同じ絵になる。画面には依存しない。
// 飾りは、ページの中身（avoid）をよける。よけられないときは、小さくするか、描かない。文字の下に残るのは、under が返す淡い色だけ。
(function(root){
  "use strict";
  const T=typeof module!=="undefined"?require('./theme.js'):root.PdfTheme;
  const {mix}=T,z=n=>Math.round(n*10)/10,isDark=c=>T.contrast(c,'#ffffff')>T.contrast(c,'#000000');
  const box=(x,y,w,h)=>`M${z(x)} ${z(y)}H${z(x+w)}V${z(y+h)}H${z(x)}Z`;
  const circle=(x,y,r)=>`M${z(x-r)} ${z(y)}a${z(r)} ${z(r)} 0 1 0 ${z(2*r)} 0a${z(r)} ${z(r)} 0 1 0 ${z(-2*r)} 0Z`;
  const poly=list=>'M'+list.map(p=>p.map(z).join(' ')).join('L')+'Z';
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
  };
  // カードの面。1枚目から順に使う色。null は、配色の surface をそのまま使う。
  const faces={
    paper:(c,s)=>[isDark(c.bg)?mix(c.bg,'#ffffff',.08*s):mix(c.bg,'#ffffff',.6)],
    sticky:(c,s)=>[mix(c.bg,c.highlight,.24*s),mix(c.bg,'#e9b800',.34*s),mix(c.bg,c.accent,.24*s)],
    outline:c=>[c.bg],hairline:c=>[c.bg],hard:(c,s)=>isDark(c.bg)?null:[mix(c.bg,'#ffffff',.6)],
    chalk:()=>['transparent'],rule:()=>['transparent'],
  };
  const cardFaces=(card,c,s=1)=>faces[card]?.(c,s)??null;
  // 見出しに貼るテープの色。
  const tape=(c,s=1)=>mix(c.bg,c.highlight,(isDark(c.bg)?.35:.3)*s);
  // c は bg、accent、highlight の3色。
  const under=(base,c,s=1)=>[...(unders[base.ground]?.(c,s)??[]),...(cardFaces(base.card,c,s)??[]).filter(f=>f!=='transparent'),...(base.heading==='tape'?[tape(c,s)]:[])];

  // ---- よける計算 ----
  // avoid の1つは {x,y,w,h,ink,head}。ink は、メインの色の上に載ったら文字の色を変えられるもの、head は見出し。
  function around(avoid,W,H){
    const hits=(x,y,w,h,pad=8)=>avoid.some(b=>b.x<x+w+pad&&b.x+b.w>x-pad&&b.y<y+h+pad&&b.y+b.h>y-pad);
    const top=Math.min(H,...avoid.map(b=>b.y)),low=Math.max(0,...avoid.map(b=>b.y+b.h));
    return {free:(...a)=>!hits(...a),top,low,
      // 上から下まで並んだ中身の切れ目のうち、want にいちばん近い高さ。下側に残るのは、文字の色を変えられるものだけ。
      cut(want,gap=10){
        const ok=y=>avoid.every(b=>b.y+b.h<=y-gap||b.y>=y+gap&&b.ink),list=[];for(let y=Math.round(H*.45);y<=H-24;y+=4)if(ok(y))list.push(y);
        return list.sort((a,b)=>Math.abs(a-want)-Math.abs(b-want))[0]??null;
      },
      // 中身が全部入るように広げた、中央の紙。
      plate(x,y,pad){
        const l=Math.max(0,Math.min(x,...avoid.map(b=>b.x-pad))),t=Math.max(0,Math.min(y,...avoid.map(b=>b.y-pad))),r=Math.min(W,Math.max(W-x,...avoid.map(b=>b.x+b.w+pad))),d=Math.min(H,Math.max(H-y,...avoid.map(b=>b.y+b.h+pad)));
        return [l,t,r-l,d-t];
      }};
  }
  // 斜めの縞を、四角の中だけに切って並べる。
  function slants(x0,y0,w,h,step,thick){
    const out=[],clip=(pts,at,keep)=>pts.flatMap((p,i)=>{const q=pts[(i+1)%pts.length],a=keep(p[0]),b=keep(q[0]),m=()=>[at,p[1]+(q[1]-p[1])*(at-p[0])/(q[0]-p[0])];return a?b?[p]:[p,m()]:b?[m()]:[]});
    for(let x=x0-h-step;x<x0+w+step;x+=step){const pts=clip(clip([[x,y0+h],[x+h,y0],[x+h+thick,y0],[x+thick,y0+h]],x0,v=>v>=x0),x0+w,v=>v<=x0+w);if(pts.length>2)out.push(poly(pts))}
    return out.join('');
  }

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
  const exports={draw,under,cardFaces,tape,isDark,ids:Object.keys(makers)};
  if(typeof module!=="undefined")module.exports=exports;else root.PdfGrounds=exports;
})(globalThis);
