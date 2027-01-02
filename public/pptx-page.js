// 画面に描いた1ページを読み取り、PPTXに置くものの一覧（pptx.js の items）にする。
// プレビューとPDFで使うものと同じ要素を読むので、位置、折り返し、色は画面と同じ計算になる。
(function(root){
  "use strict";
  const {PdfDesign:D,PdfParts:P,PdfLook:L,PdfShapes:S}=root;
  const num=v=>parseFloat(v)||0,round=v=>Math.round(v*100)/100,near=(a,b,d=1.5)=>Math.abs(a-b)<=d,sum=a=>a.reduce((x,y)=>x+y,0);
  // 計算済みの色。{color,alpha} にし、透明なら null。
  function paint(value,opacity=1){
    const m=/^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)$/.exec(value);if(!m)return null;
    const alpha=(m[4]===undefined?1:Number(m[4]))*opacity;if(alpha<=0)return null;
    return {color:'#'+[1,2,3].map(i=>Math.round(Number(m[i])).toString(16).padStart(2,'0')).join(''),alpha:Math.round(alpha*1e4)/1e4};
  }
  const fontOf=family=>family.split(',')[0].trim().replace(/^["']|["']$/g,'').replace(/^(system-ui|sans-serif)$/,'Yu Gothic UI');

  // ---- SVGの path ----
  // すべての命令を、絶対座標の M、L、C、Z に直す。円弧は3次の曲線で表す。
  function commands(d){
    const out=[],tokens=d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g)??[];let i=0,x=0,y=0,sx=0,sy=0,c='',handle=null;
    const next=()=>Number(tokens[i++]);
    while(i<tokens.length){
      if(/[a-zA-Z]/.test(tokens[i]))c=tokens[i++];
      const rel=c===c.toLowerCase(),ox=rel?x:0,oy=rel?y:0,C=c.toUpperCase();let keep=null;
      if(C==='M'){x=ox+next();y=oy+next();sx=x;sy=y;out.push(['M',x,y]);c=rel?'l':'L'}
      else if(C==='L'){x=ox+next();y=oy+next();out.push(['L',x,y])}
      else if(C==='H'){x=ox+next();out.push(['L',x,y])}
      else if(C==='V'){y=oy+next();out.push(['L',x,y])}
      else if(C==='C'||C==='S'){
        const a=C==='C'?[ox+next(),oy+next()]:handle?[2*x-handle[0],2*y-handle[1]]:[x,y],b=[ox+next(),oy+next()];x=ox+next();y=oy+next();out.push(['C',...a,...b,x,y]);keep=b;
      }else if(C==='Q'){const qx=ox+next(),qy=oy+next(),tx=ox+next(),ty=oy+next();out.push(['C',x+(qx-x)*2/3,y+(qy-y)*2/3,tx+(qx-tx)*2/3,ty+(qy-ty)*2/3,tx,ty]);x=tx;y=ty}
      else if(C==='A'){const r=[next(),next(),next(),next(),next()],tx=ox+next(),ty=oy+next();out.push(...arc(x,y,...r,tx,ty));x=tx;y=ty}
      else if(C==='Z'){out.push(['Z']);x=sx;y=sy}
      else throw new Error('読めない線があります: '+c);
      handle=keep;
    }
    return out;
  }
  function arc(x1,y1,rx,ry,turn,large,sweep,x2,y2){
    if(!rx||!ry||x1===x2&&y1===y2)return [['L',x2,y2]];
    const t=turn*Math.PI/180,cos=Math.cos(t),sin=Math.sin(t),dx=(x1-x2)/2,dy=(y1-y2)/2,px=cos*dx+sin*dy,py=-sin*dx+cos*dy,k=Math.sqrt(Math.max(1,px*px/(rx*rx)+py*py/(ry*ry)));rx=Math.abs(rx)*k;ry=Math.abs(ry)*k;
    const q=Math.sqrt(Math.max(0,(rx*rx*ry*ry-rx*rx*py*py-ry*ry*px*px)/(rx*rx*py*py+ry*ry*px*px)))*(large===sweep?-1:1),cx1=q*rx*py/ry,cy1=-q*ry*px/rx,cx=cos*cx1-sin*cy1+(x1+x2)/2,cy=sin*cx1+cos*cy1+(y1+y2)/2;
    const from=Math.atan2((py-cy1)/ry,(px-cx1)/rx);let span=Math.atan2((-py-cy1)/ry,(-px-cx1)/rx)-from;if(sweep&&span<0)span+=2*Math.PI;if(!sweep&&span>0)span-=2*Math.PI;
    const n=Math.max(1,Math.ceil(Math.abs(span)/(Math.PI/2)-1e-9)),step=span/n,h=4/3*Math.tan(step/4),at=(u,v)=>[cx+cos*rx*u-sin*ry*v,cy+sin*rx*u+cos*ry*v];
    return Array.from({length:n},(_,i)=>{const a=from+step*i,b=a+step,ca=Math.cos(a),sa=Math.sin(a),cb=Math.cos(b),sb=Math.sin(b);return ['C',...at(ca-h*sa,sa+h*ca),...at(cb+h*sb,sb-h*cb),...at(cb,sb)]});
  }
  const moved=(list,f)=>list.map(c=>{const out=[c[0]];for(let i=1;i<c.length;i+=2)out.push(...f(c[i],c[i+1]));return out});
  const ends=list=>list.filter(c=>c.length>1).map(c=>c.slice(-2));
  function boxOf(list){
    const xs=[],ys=[];for(const c of list)for(let i=1;i<c.length;i+=2){xs.push(c[i]);ys.push(c[i+1])}
    const x=Math.min(...xs),y=Math.min(...ys);return {x,y,w:Math.max(...xs)-x,h:Math.max(...ys)-y};
  }
  // 点の並びを図形にする。まっすぐな2点は線、横と縦だけの四角は四角にして、PowerPointで直しやすくする。
  function shapeFrom(list,fill,line){
    const points=ends(list),box=boxOf(list),closed=list.at(-1)[0]==='Z',plain=list.every(c=>c[0]!=='C'),starts=list.filter(c=>c[0]==='M').length;
    if(plain&&starts===1&&!closed&&points.length===2&&line){const [a,b]=points;return {kind:'line',...box,flipH:b[0]<a[0],flipV:b[1]<a[1],line}}
    const loop=closed&&points.length===5&&near(points[0][0],points[4][0],.01)&&near(points[0][1],points[4][1],.01)?points.slice(0,4):points;
    if(plain&&starts===1&&closed&&loop.length===4&&loop.every(([x,y],i)=>{const [u,w]=loop[(i+1)%4];return near(x,u,.01)!==near(y,w,.01)}))return {kind:'shape',prst:'rect',...box,fill,line};
    return {kind:'shape',...box,fill,line,path:moved(list,(x,y)=>[x-box.x,y-box.y])};
  }

  // ---- 1ページ分の読み取り ----
  // paper は、画面に置いてある（大きさを測れる）紙面。blocks と frames は、paper の子と同じ順。
  function read({paper,blocks,doc,page,number,background}){
    const home=paper.getBoundingClientRect(),font=fontOf(getComputedStyle(paper).fontFamily),items=[];
    const rect=el=>{const r=el.getBoundingClientRect();return {x:r.left-home.left,y:r.top-home.top,w:r.width,h:r.height}};
    const caption=`${page.title}の画像`;

    // ---- HTMLの箱と文字 ----
    const radiusOf=(s,w,h)=>{const v=s.borderTopLeftRadius;return Math.min(v.includes('%')?num(v)/100*Math.min(w,h):num(v),w/2,h/2)};
    function dashOf(style,width){return style==='dashed'?[width*2,width]:style==='dotted'?'dot':null}
    // 端の丸い破線は、画面では線の両端に丸みが足される。PowerPointの破線の長さは丸みを含むので、その分を線に足し、間から引く。
    const capped=(on,off,cap)=>[on+cap,Math.max(.1,off-cap)];
    function shadowOf(s,alpha,key='boxShadow'){
      const v=s[key];if(!v||v==='none'||v.includes('inset'))return null;const c=paint(/rgba?\([^)]*\)/.exec(v)?.[0]??'',alpha),[x,y,blur]=v.replace(/rgba?\([^)]*\)/,'').trim().split(/\s+/).map(num);return c?{x,y,blur,alpha:c.alpha,...(c.color!=='#000000'?{color:c.color}:{})}:null;
    }
    // 背景、枠線、角丸、影のある箱。見えるものがなければ null。枠線は、PowerPointでは輪郭の中央に引かれるので、半分だけ内側に寄せる。
    function face(el,alpha,ellipse=false){
      const s=getComputedStyle(el),r=rect(el),bw=num(s.borderTopWidth),same=['Right','Bottom','Left'].every(k=>num(s[`border${k}Width`])===bw),edge=bw&&same&&s.borderTopStyle!=='none'?paint(s.borderTopColor,alpha):null,fill=paint(s.backgroundColor,alpha),shadow=shadowOf(s,alpha);
      if(!fill&&!edge)return null;
      const inset=edge?bw/2:0,w=r.w-inset*2,h=r.h-inset*2,radius=Math.max(0,radiusOf(s,r.w,r.h)-inset);
      return {kind:'shape',prst:ellipse?'ellipse':radius>.5?'roundRect':'rect',radius,x:r.x+inset,y:r.y+inset,w,h,fill,line:edge?{...edge,width:bw,dash:dashOf(s.borderTopStyle,bw),round:s.borderTopStyle==='dotted'}:null,shadow};
    }
    const runStyle=(s,alpha)=>({size:num(s.fontSize),bold:num(s.fontWeight)>=600,italic:s.fontStyle==='italic',underline:s.textDecorationLine.includes('underline'),strike:s.textDecorationLine.includes('line-through'),spacing:num(s.letterSpacing),color:paint(s.color,alpha)??{color:'#000000',alpha},font:fontOf(s.fontFamily)});
    // 要素の中の文字を、改行で段落に分けて読む。
    function paragraphs(el,alpha){
      const s=getComputedStyle(el),out=[[]],deco=runStyle(s,alpha);
      const walk=(node,style)=>{for(const n of node.childNodes){
        if(n.nodeType===3)n.data.split('\n').forEach((t,i)=>{if(i)out.push([]);const text=t.replace(/\u200b/g,'');if(text)out.at(-1).push({...style,text})});
        else if(n.nodeType===1){
          const cs=getComputedStyle(n),own=runStyle(cs,alpha),gap=num(cs.marginLeft),last=out.at(-1).at(-1);
          // 前の文字との間隔（金額と単位の間など）は、前の1文字の字間にする。
          if(gap>0&&last){const tail=[...last.text].at(-1);last.text=last.text.slice(0,-tail.length);if(!last.text)out.at(-1).pop();out.at(-1).push({...last,text:tail,spacing:last.spacing+gap})}
          walk(n,{...own,underline:own.underline||style.underline,strike:own.strike||style.strike});
        }
      }};
      walk(el,deco);return out.map(runs=>({runs:runs.length?runs:[{...deco,text:''}],align:{start:'left',end:'right'}[s.textAlign]??s.textAlign,line:num(s.lineHeight)}));
    }
    function inkBox(el){const range=document.createRange();range.selectNodeContents(el);const list=[...range.getClientRects()].filter(r=>r.width);if(!list.length)return {w:0,rows:0};return {w:Math.max(...list.map(r=>r.right))-Math.min(...list.map(r=>r.left)),rows:new Set(list.map(r=>Math.round(r.bottom/3))).size}}
    // 文字の箱。PowerPointの字の幅は画面と少し違うので、ぎりぎりの1行は折り返さず、ほかは右の余白を少しだけ詰める。
    function textItem(el,alpha,own=null){
      const s=getComputedStyle(el),r=rect(el),side=k=>num(s['padding'+k])+num(s[`border${k}Width`]),ins=[side('Left'),side('Top'),side('Right'),side('Bottom')],room=r.w-ins[0]-ins[2],paras=paragraphs(el,alpha),ink=inkBox(el),single=r.h-ins[1]-ins[3]<=paras[0].line*1.3;
      const tight=single&&ink.w>room*.94;if(!tight){const slack=Math.min(2,ins[2]);ins[2]-=slack;if(paras[0].align==='center')ins[0]-=Math.min(slack,ins[0])}
      // 番号の丸のように、色の面に1行だけ入る文字は、行間の余りの置き方がアプリで違っても中央に来るようにする。
      const badge=own?.fill&&single&&paras.length===1&&paras[0].line>=(r.h-ins[1]-ins[3])*.9;if(badge)paras[0].line=Math.min(paras[0].line,paras[0].runs[0].size*1.4);
      return {kind:'shape',x:r.x,y:r.y,w:r.w,h:r.h,prst:own?.prst??'rect',radius:own?.radius,fill:own?.fill??null,line:null,shadow:own?.shadow,text:{paras,ins,wrap:!tight,anchor:badge?'ctr':'t'}};
    }
    const inline=el=>[...el.childNodes].every(n=>n.nodeType===3||n.nodeType===1&&n.tagName==='SPAN'&&/^inline/.test(getComputedStyle(n).display)&&!paint(getComputedStyle(n).backgroundColor));
    // 部品の中のHTML。文字だけの要素はテキスト、画像は画像、箱は図形にし、カードは1枚ずつまとめる。
    function html(el,alpha,name){
      const s=getComputedStyle(el),tag=el.tagName.toLowerCase();
      if(s.display==='none')return [];
      if(tag==='svg')return svg(el,alpha,name);
      if(tag==='img')return picture(el,alpha,{descr:name||caption});
      if(tag==='table')return [tableItem(el,alpha)];
      const edges=['Top','Right','Bottom','Left'].map(k=>num(s[`border${k}Width`]));
      if(!el.clientWidth&&!el.clientHeight&&edges.some(Boolean)&&!el.childNodes.length)return [triangle(el,edges,s,alpha)];
      const box=face(el,alpha);
      if(el.textContent&&inline(el))return [textItem(el,alpha,box)];
      const card=el.classList.contains('card'),label=card?el.textContent.slice(0,80):name,inner=[...el.children].flatMap(c=>html(c,alpha,label)),out=[...(box?[box]:[]),...inner];
      return card&&out.length>1?[{kind:'group',name:'カード',items:out}]:out;
    }
    // 枠線だけで描いた三角（カードの間の矢印）。
    function triangle(el,[t,r,b,l],s,alpha){
      const at=rect(el),right=l&&paint(s.borderLeftColor),color=paint(right?s.borderLeftColor:s.borderTopColor,alpha);
      const list=right?[['M',0,0],['L',l,t],['L',0,t+b],['Z']]:[['M',0,0],['L',l+r,0],['L',l,t],['Z']];
      return {kind:'shape',x:at.x,y:at.y,w:right?l:l+r,h:right?t+b:t,path:list,fill:color,line:null,name:'矢印'};
    }
    // 画像。枠の中での見せ方（切り抜き、全体、引き伸ばし）を、切り抜きと位置に直す。
    function picture(img,alpha,more={},outer=null){
      const s=getComputedStyle(img),r=outer??rect(img),nw=img.naturalWidth||1,nh=img.naturalHeight||1,fit=s.objectFit,[px,py]=s.objectPosition.split(' ').map(v=>num(v)/100);
      if(!img.src)return [];
      const base={kind:'pic',src:img.src,alpha,...more},k=fit==='cover'?Math.max(r.w/nw,r.h/nh):Math.min(r.w/nw,r.h/nh),w=nw*k,h=nh*k;
      if(fit==='cover'){const cw=Math.max(0,1-r.w/w),ch=Math.max(0,1-r.h/h);return [{...base,...r,crop:{l:cw*px,r:cw*(1-px),t:ch*py,b:ch*(1-py)}}]}
      if(fit==='contain')return [{...base,x:r.x+(r.w-w)*px,y:r.y+(r.h-h)*py,w,h}];
      return [{...base,...r}];
    }
    function tableItem(el,alpha){
      const at=rect(el),rows=[...el.rows],widths=[...rows[0].cells].map(c=>rect(c).w),own=getComputedStyle(el),grid=rows.map(r=>[...r.cells].map(c=>({c,s:getComputedStyle(c)})));
      const edge=(s,k)=>{const w=num(s[`border${k}Width`]),c=s[`border${k}Style`]!=='none'&&w?paint(s[`border${k}Color`],alpha):null;return c?{...c,width:w}:null},thick=(a,b)=>!a?b:!b?a:b.width>a.width?b:a;
      const out=rows.map((r,i)=>({h:rect(r).h,cells:grid[i].map(({c,s},j)=>{
        const ins=['Left','Top','Right','Bottom'].map(k=>num(s['padding'+k]));ins[2]=Math.max(0,ins[2]-2);
        return {text:{paras:paragraphs(c,alpha),ins},fill:paint(s.backgroundColor,alpha),
          top:thick(edge(s,'Top'),i?edge(grid[i-1][j].s,'Bottom'):edge(own,'Top')),bottom:thick(edge(s,'Bottom'),grid[i+1]?edge(grid[i+1][j].s,'Top'):edge(own,'Bottom')),
          left:thick(edge(s,'Left'),j?edge(grid[i][j-1].s,'Right'):null),right:thick(edge(s,'Right'),grid[i][j+1]?edge(grid[i][j+1].s,'Left'):null)};
      })}));
      return {kind:'table',x:at.x,y:at.y,w:sum(widths),h:sum(out.map(r=>r.h)),cols:widths,rows:out,total:rows.at(-1).classList.contains('total')};
    }

    // ---- SVG ----
    // only を渡すと、その要素だけを読む。
    function svg(el,alpha,name,only=null){
      const made=[],drawing=P.drawing(el),owners=drawing?.texts??new Map([...(drawing?.nodes??[])].map(([k,v])=>[v,k]));
      for(const n of el.children){
        if(only&&!only(n))continue;
        const s=getComputedStyle(n),m=n.getScreenCTM(),at=(x,y)=>[m.a*x+m.c*y+m.e-home.left,m.b*x+m.d*y+m.f-home.top],scale=Math.sqrt(Math.abs(m.a*m.d-m.b*m.c)),a=k=>num(n.getAttribute(k)),tag=n.tagName,role=n.getAttribute('class')??'';
        const width=num(s.strokeWidth)*scale,fill=paint(s.fill,num(s.fillOpacity)*alpha),stroke=width?paint(s.stroke,num(s.strokeOpacity)*alpha):null,dash=s.strokeDasharray==='none'?null:s.strokeDasharray.split(/[,\s]+/).map(v=>num(v)*scale),rounded=s.strokeLinecap==='round';
        const line=stroke&&{...stroke,width,round:rounded||s.strokeLinejoin==='round',dash:dash&&(dash[0]<.01?'dot':capped(dash[0],dash[1]??dash[0],rounded?width:0))};
        const add=i=>made.push({...i,role});
        if(tag==='text'){
          const size=num(s.fontSize)*scale,[x,y]=at(a('x'),a('y')),w=n.getComputedTextLength()*scale,anchor=s.textAnchor,own=owners?.get(n);if(!n.textContent)continue;
          add({kind:'text',x,y,w,size,anchor,step:0,lines:[n.textContent],style:{size,bold:num(s.fontWeight)>=600,color:fill??{color:'#000000',alpha},font:fontOf(s.fontFamily)},own,owner:own?JSON.stringify(Object.entries(own).filter(([k])=>!['x','y','text','size','anchor','bold','tone','halo','on','tall','indent'].includes(k))):''});
        }else if(tag==='image'){
          const [x,y]=at(a('x'),a('y')),bw=a('width')*scale,bh=a('height')*scale,src=n.getAttribute('href'),q=n.dataset.size?.split(',').map(Number)??[bw,bh],k=Math.min(bw/q[0],bh/q[1]);add({kind:'pic',src,alpha,x:x+(bw-q[0]*k)/2,y:y+(bh-q[1]*k)/2,w:q[0]*k,h:q[1]*k,descr:name||caption});
        }else if(tag==='rect'){const [x,y]=at(a('x'),a('y')),rw=a('width')*scale,rh=a('height')*scale,r=Math.min(a('rx')*scale,rw/2,rh/2);add({kind:'shape',prst:r>.3?'roundRect':'rect',radius:r,x,y,w:rw,h:rh,fill,line})}
        else if(tag==='circle'||tag==='ellipse'){const rx=(tag==='circle'?a('r'):a('rx'))*scale,ry=(tag==='circle'?a('r'):a('ry'))*scale,[x,y]=at(a('cx'),a('cy'));add({kind:'shape',prst:'ellipse',x:x-rx,y:y-ry,w:rx*2,h:ry*2,fill,line})}
        else if(tag==='line'||tag==='path'||tag==='polyline'){
          const raw=tag==='line'?[['M',a('x1'),a('y1')],['L',a('x2'),a('y2')]]:tag==='path'?commands(n.getAttribute('d')):n.getAttribute('points').trim().split(/\s+/).map((p,i)=>[i?'L':'M',...p.split(',').map(Number)]);if(!raw.length)continue;
          const last=made.at(-1);
          // 線と矢じりは、矢印の付いた1本の線にする。
          if(role==='arrow'&&last?.role==='link'&&last.line){
            const tip=at(raw[0][1],raw[0][2]),list=last.list.map(c=>[...c]);list.at(-1).splice(-2,2,...tip);made.pop();add({...shapeFrom(list,null,{...last.line,tail:true}),name:'矢印'});continue;
          }
          const list=moved(raw,at);
          // 長さのない線は、端の丸みだけが点に見える。PowerPointでは消えるので、円にする。
          const dots=[],rest=[];for(const c of list){if(c[0]==='M')rest.push([c]);else rest.at(-1).push(c)}
          const strokes=rest.filter(part=>{const b=boxOf(part);if(rounded&&line&&!fill&&Math.max(b.w,b.h)<.6){dots.push(b);return false}return true}).flat();
          if(strokes.length)add({...shapeFrom(strokes,fill,line),list:strokes});
          for(const b of dots)add({kind:'shape',prst:'ellipse',x:b.x+b.w/2-width/2,y:b.y+b.h/2-width/2,w:width,h:width,fill:stroke,line:null});
        }
      }
      return settle(made,el,name);
    }
    // 折り返した行を1つの文字にまとめ、図形の中の文字は図形に入れる。
    function settle(made,el,name){
      const full=rect(el).w,out=[];
      for(const i of made){
        const prev=i.kind==='text'&&out.findLast(o=>o.kind==='text'),gap=prev?i.y-(prev.y+prev.step*(prev.lines.length-1)):0;
        const like=prev&&prev.owner===i.owner&&near(prev.x,i.x,.6)&&prev.anchor===i.anchor&&JSON.stringify(prev.style)===JSON.stringify(i.style)&&gap>=i.size*.95&&gap<=i.size*1.9&&(!prev.step||near(gap,prev.step,.6)),role=i.own?.role;
        if(like&&(i.own?.total===undefined&&!['legend'].includes(role))&&(role?prev.w>full*.6:i.owner!=='[]'&&i.owner!=='')){prev.lines.push(i.lines[0]);prev.step=gap;prev.w=Math.max(prev.w,i.w)}
        else out.push({...i});
      }
      // 数字の下に敷いた面は、文字の箱の塗りにする。
      for(const t of out.filter(o=>o.kind==='text')){const k=out.findIndex(o=>o.role==='halo'&&near(o.y+o.h/2,t.y)&&t.lines.length===1&&near(o.x+o.w/2,t.x+(t.anchor==='start'?t.w/2:t.anchor==='end'?-t.w/2:0),o.w/2));if(k>=0){t.back=out[k];out.splice(k,1)}}
      const spans=t=>{const h=t.step||t.size*1.4,left=t.anchor==='start'?t.x:t.anchor==='end'?t.x-t.w:t.x-t.w/2;return {x:left,y:t.y-h/2,w:t.w,h:h*t.lines.length,line:h}},holds=(s,b)=>b.x>=s.x-2&&b.y>=s.y-2&&b.x+b.w<=s.x+s.w+2&&b.y+b.h<=s.y+s.h+2;
      const para=(t,before=0)=>({runs:t.lines.flatMap((text,i)=>[...(i?[{...t.style,br:true}]:[]),{...t.style,text}]),align:{start:'left',middle:'center',end:'right'}[t.anchor],line:spans(t).line,before});
      const taken=new Set(),inside=new Map(),homes=out.filter(o=>o.kind==='shape'&&o.fill&&/step|badge|region/.test(o.role));
      for(const t of out.filter(o=>o.kind==='text'&&!o.back)){const b=spans(t),s=homes.filter(h=>holds(h,b)).sort((p,q)=>p.w*p.h-q.w*q.h)[0];if(s)inside.set(s,[...(inside.get(s)??[]),t])}
      for(const [s,list] of inside){
        list.sort((a,b)=>a.y-b.y);const first=list[0],b=list.map(spans),same=list.every(t=>near(t.x,first.x,.6)&&t.anchor===first.anchor),order=b.every((c,i)=>!i||c.y>=b[i-1].y+b[i-1].h-1),center=first.anchor==='middle'&&near(first.x,s.x+s.w/2),round=s.prst==='ellipse';
        if(same&&order&&(center||!round&&first.anchor!=='middle')){
          // 角丸の図形は、文字の置ける範囲が角の分だけ狭い。
          const shy=s.prst==='roundRect'?s.radius*.2929:0,top=b[0].y-s.y,bottom=s.y+s.h-b.at(-1).y-b.at(-1).h,middle=near(top,bottom,3)||round;
          s.text={wrap:false,anchor:middle?'ctr':'t',ins:[first.anchor==='start'?first.x-s.x-shy:0,middle?0:top-shy,first.anchor==='end'?s.x+s.w-first.x-shy:0,0],paras:list.map((t,i)=>para(t,i?Math.max(0,b[i].y-b[i-1].y-b[i-1].h):0))};
          for(const t of list)taken.add(t);
        }else s.extra=list;
      }
      const toText=t=>{const b=spans(t),f=t.back;return {kind:'shape',prst:'rect',...(f?{x:f.x,y:f.y,w:f.w,h:f.h}:{x:b.x,y:b.y,w:b.w,h:b.h}),fill:f?.fill??null,line:null,text:{wrap:false,anchor:'ctr',ins:[0,0,0,0],paras:[para(t)]},own:t.own,head:t.own?.role==='title'}};
      return out.flatMap(o=>{
        if(o.kind==='text')return taken.has(o)||homes.some(h=>h.extra?.includes(o))?[]:[toText(o)];
        const {role,list,extra,...i}=o;i.role=role;return extra?[{kind:'group',name:'まとまり',items:[i,...extra.map(toText)]}]:[i];
      });
    }

    // ---- ブロック ----
    function partItems(b,el,alpha){
      const box=face(el,alpha),inner=el.querySelector('.part'),drawn=inner.querySelector('svg'),label=b.data.title||P.labels[b.part],info=drawn&&P.drawing(drawn);let list;
      const native=info?.kind==='chart'&&!b.angle&&root.PdfPptxGraph.make(info,{font,alpha,box:rect(drawn)});
      if(native){
        const rest=svg(drawn,alpha,label,n=>native.keep.has(n));
        list=[{kind:'chart',...rect(drawn),chart:native.spec,name:'グラフ',descr:native.descr},...rest];
      }else if(b.part==='table'){
        list=html(inner,alpha,label).map(i=>i.kind==='table'?{...i,name:'表',descr:b.data.title||'表'}:i);if(b.data.title&&list[0]?.text)list[0].head=true;
        if(b.angle)list=list.flatMap(i=>i.kind==='table'?cellsOf(i):[i]);
      }else{list=html(inner,alpha,label);if(b.part==='cards'&&b.data.title&&list[0]?.text)list[0].head=true}
      return {name:P.labels[b.part],descr:label,items:[...(box?[box]:[]),...list]};
    }
    // 回した表は、PowerPointの表にできないので、マス目ごとの図形にする。
    function cellsOf(t){
      let y=t.y;const out=[];for(const r of t.rows){let x=t.x;r.cells.forEach((c,j)=>{const w=t.cols[j];out.push({kind:'shape',prst:'rect',x,y,w,h:r.h,fill:c.fill,line:null,text:{...c.text,anchor:'t'}});
        for(const [l,x1,y1,w1,h1] of [[c.bottom,x,y+r.h,w,0],[c.top,x,y,w,0],[c.left,x,y,0,r.h],[c.right,x+w,y,0,r.h]])if(l)out.push({kind:'line',x:x1,y:y1,w:w1,h:h1,line:l});x+=w});y+=r.h}
      return out;
    }
    function textBlock(b,el,alpha){
      const t=el.querySelector('.textbody'),s=getComputedStyle(t),outer=rect(el),inner=rect(t),own=getComputedStyle(el),box=face(el,alpha),deco=[];
      // 見出しの飾り（帯、下線、左の線）。土台だけの飾りは、要素を図形として読む。
      for(const e of el.querySelectorAll('.heading-deco'))deco.push(...(e.tagName==='svg'?svg(e,alpha,''):[face(e,alpha)]).filter(Boolean).map(i=>({...i,name:'見出しの飾り'})));
      const band=paint(s.backgroundColor,alpha),inset=s.boxShadow.includes('inset')&&s.boxShadow,tone=inset&&paint(/rgba?\([^)]*\)/.exec(inset)[0],alpha);
      if(band)deco.push({kind:'shape',prst:'rect',...inner,fill:band,line:null,name:'見出しの飾り'});
      if(tone)deco.push({kind:'shape',prst:'rect',...(t.classList.contains('heading-left')?{x:inner.x,y:inner.y,w:6,h:inner.h}:{x:inner.x,y:inner.y+inner.h-3,w:inner.w,h:3}),fill:tone,line:null,name:'見出しの飾り'});
      // 箱からはみ出した飾りは、画面と同じように切る。
      if(own.overflow!=='visible')for(const d of deco){const y=Math.max(d.y,outer.y),h=Math.min(d.y+d.h,outer.y+outer.h)-y;Object.assign(d,{y,h})}
      const base=box??{kind:'shape',prst:'rect',...outer,fill:null,line:null},over=inner.h>outer.h-num(own.borderTopWidth)*2+1,anchor=over?'t':{middle:'ctr',bottom:'b'}[b.look?.valign]??'t',pad=k=>num(s['padding'+k]);
      const ins=[inner.x-base.x+pad('Left'),anchor==='t'?inner.y-base.y+pad('Top'):pad('Top')+num(own.borderTopWidth)/2,base.x+base.w-inner.x-inner.w+pad('Right'),pad('Bottom')+num(own.borderBottomWidth)/2];let paras;
      if(b.look?.list){
        const style=runStyle(s,alpha),align=paragraphsAlign(s),line=num(s.lineHeight);let startAt=1,n=0,on=false;
        paras=L.lines(b.text,b.look.list).map(l=>{if(!l.mark){on=false;return {runs:[{...style,text:''}],align,line}}n++;if(!on){startAt=n;on=true}return {runs:[{...style,text:l.text}],align,line,indent:style.size*1.5,bullet:b.look.list==='dot'?{char:'・'}:{number:startAt}}});
      }else paras=paragraphs(t,alpha);
      const ink=inkBox(t),rows=paras.length,tight=inner.h-pad('Top')-pad('Bottom')<=paras[0].line*(rows+.3)&&ink.w>(inner.w-pad('Left')-pad('Right'))*.96&&!b.look?.list&&paras[0].align!=='justify';
      if(!tight){const slack=Math.min(2,ins[2]);ins[2]-=slack;if(paras[0].align==='center')ins[0]-=Math.min(slack,ins[0])}
      return [...deco.filter(d=>d.h>.5),{...base,text:{paras,ins,anchor,wrap:!tight,shadow:shadowOf(s,alpha,'textShadow')},level:b.level,font:b.font}];
    }
    const paragraphsAlign=s=>({start:'left',end:'right'})[s.textAlign]??s.textAlign;
    function inkBlock(b,el,alpha){
      const line=el.querySelector('svg'),shade=L.lineShadow(b).length,count=line.children.length/(shade+1)*shade,skip=new Set([...line.children].slice(0,count)),l=b.look??{},flip=axis=>b.flip?.includes(axis)?-1:1;
      const shadow=shade?{x:l.shadowX??L.fields.shadowX.default,y:l.shadowY??L.fields.shadowY.default,blur:l.shadowBlur??L.fields.shadowBlur.default,alpha:l.shadow/100*alpha}:null;
      line.style.transform='none';const name=b.hand?'手描きの線':b.form?S.forms?.[b.form]?.label??'図形':'線',drawn=svg(line,alpha,name,n=>!skip.has(n)),tidy=b.form&&!b.asDrawn,prst={rect:'rect',round:'roundRect',ellipse:'ellipse',diamond:'diamond'}[b.form];
      let out=drawn;
      if(tidy&&prst&&!b.corners?.length){const s=b.stroke/2,r=b.look?.corner,w=Math.max(1,b.w-b.stroke),h=Math.max(1,b.h-b.stroke),radius=r===undefined?b.form==='round'?Math.min(15,w/3,h/3):0:Math.min(Math.max(0,r-s),w/2,h/2);out=[{kind:'shape',prst:prst==='rect'&&radius||prst==='roundRect'?radius?'roundRect':'rect':prst,radius,x:b.x+s,y:b.y+s,w,h,fill:null,line:drawn[0].line}]}
      return out.map(i=>({...i,name,shadow,...(b.flip?{x:flip('x')<0?2*b.x+b.w-i.x-i.w:i.x,y:flip('y')<0?2*b.y+b.h-i.y-i.h:i.y,flipH:Boolean(i.flipH)!==(flip('x')<0),flipV:Boolean(i.flipV)!==(flip('y')<0)}:{})}));
    }
    function imageBlock(b,el,alpha){
      const box=face(el,alpha),img=el.querySelector('img'),s=getComputedStyle(el),bw=num(s.borderTopWidth),r=rect(el),area={x:r.x+bw/2,y:r.y+bw/2,w:r.w-bw,h:r.h-bw},shadow=shadowOf(s,alpha);img.style.transform='none';
      const [pic]=picture(img,alpha,{descr:caption},area),radius=Math.max(0,radiusOf(s,r.w,r.h)-bw/2),turn={flipH:Boolean(b.flip?.includes('x')),flipV:Boolean(b.flip?.includes('y'))};
      // 全体を見せるときは、枠と画像の大きさが違うので、枠を別の図形にする。
      if(b.fit==='contain'){if(b.flip){pic.x=2*area.x+area.w-pic.x-pic.w;pic.y=2*area.y+area.h-pic.y-pic.h}const frame=shadow&&!box?{kind:'shape',prst:'rect',...area,fill:null,line:null}:box;return [...(frame&&(frame.fill||frame.line)?[{...frame,fill:null}]:[]),{...pic,...turn,...(shadow&&!box?{shadow}:{})}]}
      return [{...pic,...turn,prst:radius>.5?'roundRect':'rect',radius,line:box?.line??null,shadow}];
    }
    // 角度は、ブロックの中央を軸に、中身を1つずつ回す。
    function turn(i,b){
      if(i.kind==='group')return {...i,items:i.items.map(c=>turn(c,b))};
      const t=b.angle*Math.PI/180,cx=b.x+b.w/2,cy=b.y+b.h/2,dx=i.x+i.w/2-cx,dy=i.y+i.h/2-cy;
      return {...i,x:cx+dx*Math.cos(t)-dy*Math.sin(t)-i.w/2,y:cy+dx*Math.sin(t)+dy*Math.cos(t)-i.h/2,rot:(i.rot??0)+b.angle};
    }
    // 半透明のブロック。画面では面と文字をまとめて薄くするが、PowerPointでは別々に薄くなり、文字が下の面の色に沈む。
    // 下に別のブロックがなければ、文字を紙の色と混ぜた不透明な色にして、画面と同じ色にする。
    const sheet=paint(getComputedStyle(paper).backgroundColor)?.color??background,mix=c=>({color:'#'+[1,3,5].map(i=>Math.round(parseInt(c.color.slice(i,i+2),16)*c.alpha+parseInt(sheet.slice(i,i+2),16)*(1-c.alpha)).toString(16).padStart(2,'0')).join(''),alpha:1});
    const filled=i=>i.items?i.items.some(filled):Boolean(i.fill)||Boolean(i.rows?.some(r=>r.cells.some(c=>c.fill)));
    function solidText(i){
      i.items?.forEach(solidText);
      for(const t of [i.text,...(i.rows??[]).flatMap(r=>r.cells.map(c=>c.text))])for(const p of t?.paras??[])for(const r of p.runs)if(r.color)r.color=mix(r.color);
    }
    const spread=b=>{const t=(b.angle??0)*Math.PI/180,c=Math.abs(Math.cos(t)),s=Math.abs(Math.sin(t)),w=b.w*c+b.h*s,h=b.w*s+b.h*c;return {x:b.x+(b.w-w)/2,y:b.y+(b.h-h)/2,w,h}};
    const covers=(p,q)=>{const a=spread(p),b=spread(q);return a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h};
    // 土台の背景は、スライドではなく、その後ろのレイアウトに置く。
    const under=paper.querySelector(':scope > .ground'),kids=[...paper.children].filter(e=>e!==under);
    const sets=blocks.map((b,k)=>{
      const el=kids[k],alpha=el.style.opacity===''?1:Number(el.style.opacity);el.style.transform='none';let set;
      if(b.type==='text')set={name:'文字',items:textBlock(b,el,alpha),text:true};
      else if(b.type==='shape'){const f=face(el,alpha,b.shape==='ellipse'&&!(b.look?.corner!==undefined));set={name:'図形',items:f?[f]:[]}}
      else if(b.type==='image')set={name:'画像',items:imageBlock(b,el,alpha)};
      else if(b.type==='ink')set={name:'手描き',items:inkBlock(b,el,alpha)};
      else set={...partItems(b,el,alpha),part:true};
      if(alpha<1&&set.items.some(filled)&&!blocks.slice(0,k).some(o=>covers(o,b)))set.items.forEach(solidText);
      if(b.angle)set.items=set.items.map(i=>turn(i,b));
      return {...set,group:b.group};
    });
    // ヘッダー、フッター、ロゴ。ページ番号は、PowerPointの番号の欄にする。並べ替えても正しい番号になる。
    const last=(D.frame(doc,page)?.items??[]).map((i,k)=>{
      const el=kids[blocks.length+k];if(i.kind==='rule')return {...face(el,1),name:'線'};if(i.kind==='logo')return picture(el.querySelector('img'),1,{descr:'ロゴ',name:'ロゴ'})[0];
      const box=i.badge?face(el,1):null,item=textItem(el,1,box),[run]=item.text.paras[0].runs,at=D.of(doc,page).theme?.pageNumber,band=(i.y<doc.height/2?'header':'footer')+i.align[0].toUpperCase()+i.align.slice(1),text=String(number);
      item.text.wrap=false;item.text.anchor='ctr';item.text.ins=[0,0,0,0];
      if(i.number){const [before,mid,after]=i.number,lead=run.text.slice(0,run.text.length-before.length-mid.length-after.length)+before;item.text.paras[0].runs=[{...run,text:lead},{...run,text:mid,field:true},{...run,text:after}].filter(r=>r.text)}
      else if(at===band&&run.text.endsWith(text))item.text.paras[0].runs=[{...run,text:run.text.slice(0,-text.length)},{...run,text,field:true}].filter(r=>r.text);
      return {...item,name:band.startsWith('header')?'ヘッダー':'フッター'};
    }).filter(Boolean);

    // ---- スライドの題名 ----
    // 表題、見出し、大きな文字、部品の題の順に探す。どれもなければ、見えない題名にページ見出しを入れる。
    const written=i=>i.text?.paras.some(p=>p.runs.some(r=>r.text?.trim())),texts=sets.filter(s=>s.text).map(s=>s.items.at(-1)).filter(written);
    const title=texts.find(i=>i.level==='h1')??texts.find(i=>i.level==='h2')??[...texts].filter(i=>i.font>=18).sort((a,b)=>b.font-a.font)[0]??sets.filter(s=>s.part).flatMap(s=>s.items).find(i=>i.head&&!i.rot&&written(i));
    if(title)title.title=true;
    for(const set of sets){
      // 表と題名は、PowerPointではまとめられない。
      if(set.part){const free=set.items.filter(i=>i.title),rest=set.items.filter(i=>!i.title);set.items=rest.length>1&&!rest.some(i=>i.kind==='table')?[...free,{kind:'group',name:set.name,descr:set.descr,items:rest}]:[...free,...rest]}
    }
    // 利用者のグループ。重なり順で続いているものだけをまとめる。
    for(let k=0;k<sets.length;){
      let end=k+1;while(sets[k].group&&end<sets.length&&sets[end].group===sets[k].group)end++;
      const list=sets.slice(k,end).flatMap(s=>s.items);if(end-k>1&&list.length>1&&!list.some(i=>i.title||i.kind==='table'))items.push({kind:'group',name:'グループ',items:list});else items.push(...list);k=end;
    }
    items.push(...last);
    if(!title)items.unshift({kind:'shape',prst:'rect',x:0,y:-60,w:Math.min(600,doc.width),h:40,fill:null,line:null,title:true,hidden:true,text:{wrap:true,anchor:'t',ins:[0,0,0,0],paras:[{align:'left',runs:[{text:page.title||`ページ ${number}`,size:20,color:{color:'#000000',alpha:1},font}]}]}});
    const ground=under?{fade:under.dataset.fade?.split(',')??null,items:svg(under,1,'背景').map(({role,own,...i})=>({...i,name:'背景'}))}:null;
    return {background:sheet,items,...(ground?{ground}:{})};
  }
  root.PdfPptxPage={read,commands,shapeFrom,paint,round};
})(globalThis);
