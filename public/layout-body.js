// 中身のレイアウト。表、グラフ、画像、文章の多いページを、読む順番と横並びの関係を保ったまま、決まった場所へ並べる（docs/13-layouts.md の5章）。
// layouts.js から使う。画面には依存しない。文字の大きさ、色、そろえ方は1つも変えない。読めなくなるものは置かず、理由を返す。
(function(root){
  "use strict";
  const node=typeof module!=="undefined";
  const D=node?require('./design.js'):root.PdfDesign,T=node?require('./theme.js'):root.PdfTheme,A=node?require('./arrange.js'):root.PdfArrange,P=node?require('./parts.js'):root.PdfParts,defs=node?require('./slide-types.json'):root.SlideTypes;
  const R=Math.round,sum=l=>l.reduce((a,b)=>a+b,0),most=l=>Math.max(0,...l),GAP=18,BOND=8,SIDE=28;
  // near は、図形やペンの線を、隣のものの一部と見なす近さ。narrow は、文字の段に要る字数。pair は、図と文章を横に並べておく幅の下限。shrink は、グラフと図を縮めてよい割合。picture は、画像を縮めてよい割合。
  const NEAR=24,NARROW=8,PAIR=210,SHRINK=.6,PICTURE=.5,BACKDROP=.5;
  // 置く場所の形が、種類で決まっているページ。並べ直さない。
  const fixed=p=>defs.types.find(t=>t.id===p.slideType)?.arranged===true;

  function make({Stay,nameOf,same}){
    const drawing=b=>b.type==='shape'||b.type==='ink',stuck=b=>Boolean(b.pin||b.angle||b.group),words=b=>b.type==='text'&&b.text.trim()!=='';
    const long='「AIによる生成」で短くするか、文字サイズを小さくすると入ります';

    // ---- 1. まとまりに分ける ----
    // 重なっているもの、グループ、図形とそのすぐそばのものは、1つのまとまりにし、形を変えずに動かす。
    const inked=(b,doc)=>{const q=D.inkBox(b);if(b.type!=='text'||b.angle)return q;const lines=sum(b.text.split('\n').map(l=>Math.max(1,Math.ceil(T.textWidth(l,b.font)/Math.max(b.font,b.w-10-b.font*.6)))));return {...q,h:Math.min(b.h,lines*b.font*1.7+14)}};
    const line=b=>drawing(b)&&!b.angle&&b.h<=12&&b.w>=b.h*6&&b.form!=='arrow'&&(b.type==='shape'||b.form==='line');
    function atoms(list){
      const all=A.units(list).map(u=>{const boxes=u.list.map(b=>inked(b)),q=A.union(boxes);return {list:u.list,ink:q,box:A.union(u.list.map(b=>A.bounds(b))),pen:u.list.every(b=>drawing(b)&&!line(b))}}),up=all.map((_,i)=>i),top=i=>up[i]===i?i:up[i]=top(up[i]);
      const meets=(a,b)=>{
        const near=a.pen||b.pen?NEAR:0,x=Math.min(a.ink.x+a.ink.w,b.ink.x+b.ink.w)-Math.max(a.ink.x,b.ink.x),y=Math.min(a.ink.y+a.ink.h,b.ink.y+b.ink.h)-Math.max(a.ink.y,b.ink.y);
        if(near)return x>-near&&y>-near;const texts=[a,b].every(u=>u.list.every(c=>c.type==='text'));
        return x>2&&y>(texts?Math.min(a.ink.h,b.ink.h)*.35:2);
      };
      for(let i=0;i<all.length;i++)for(let j=i+1;j<all.length;j++)if(top(i)!==top(j)&&meets(all[i],all[j]))up[top(j)]=top(i);
      const groups=new Map();all.forEach((u,i)=>groups.set(top(i),[...(groups.get(top(i))??[]),u]));
      return [...groups.values()].map(join);
    }
    const join=us=>({list:us.flatMap(u=>u.list),ink:A.union(us.map(u=>u.ink)),box:A.union(us.map(u=>u.box))});

    // ---- 2. 見出しを決める ----
    // 表題と同じ文、見出しの段階、大きさの順に見分ける。同じ段階なら、いちばん上のもの。
    function titleOf(p,units){
      const texts=units.flatMap(u=>u.list).filter(words),top=l=>[...l].sort((a,b)=>a.y-b.y||a.x-b.x)[0],big=most(texts.map(b=>b.font));
      const level=l=>texts.filter(b=>b.level===l),given=p.input?.common?.title,found=texts.find(b=>b.slot==='title')??texts.find(b=>same(b.text,given))??top(level('h1'))??top(level('h2'))??top(texts.filter(b=>b.font===big));
      if(!found||texts.length>1&&!found.slot&&!['h1','h2'].includes(found.level)&&!same(found.text,given)&&(texts.every(b=>b.font===big)||found.text.length>80))throw new Stay('見出しになる文字がないため','見出しを足すと使えます');
      return found;
    }

    // ---- 3. 読む順番 ----
    // 空きで区切り、縦の並び（v）と横の並び（h）の入れ子にする。行と列の両方で区切れるものは格子（g）にし、ばらさない。
    const gaps=(list,at,size,box,slack)=>{const out=[];let end=-Infinity;for(const u of [...list].sort((a,b)=>a[box][at]-b[box][at])){if(u[box][at]>=end-slack)out.push([]);out.at(-1).push(u);end=Math.max(end,u[box][at]+u[box][size])}return out};
    const leaf=(u,region)=>({kind:'leaf',list:u.list,region}),spread=list=>A.union(list.map(u=>u.box));
    function cut(list,region,box='box'){
      if(list.length===1)return leaf(list[0],region);
      const rows=gaps(list,'y','h',box,6),cols=gaps(list,'x','w',box,6),share=cols.map(c=>spread(c).w);
      if(rows.length>1&&cols.length>1&&rows.filter(r=>cols.filter(c=>c.some(u=>r.includes(u))).length>1).length>1){
        return {kind:'g',share,cells:rows.flatMap((r,i)=>cols.flatMap((c,j)=>{const cell=c.filter(u=>r.includes(u));return cell.length?[{row:i,col:j,node:cut(cell,share[j])}]:[]}))};
      }
      if(rows.length>1&&!(cols.length>1&&rows.some(r=>cols.filter(c=>c.some(u=>r.includes(u))).length>1)))return bonded({kind:'v',items:rows.map(r=>cut(r,region))});
      if(cols.length>1)return {kind:'h',share,items:cols.map((c,j)=>cut(c,share[j]))};
      return box==='box'?cut(list,region,'ink'):leaf(join(list),region);
    }
    const only=n=>n.kind==='leaf'&&n.list.length===1?n.list[0]:null,text=n=>{const b=only(n);return b&&b.type==='text'&&!stuck(b)?b:null},first=n=>n.kind==='leaf'?n.list[0]:first(n.items?.[0]??n.cells[0].node),bottom=n=>most(blocksOf(n).map(b=>b.y+b.h));
    const blocksOf=n=>n.kind==='leaf'?n.list:(n.items??n.cells.map(c=>c.node)).flatMap(blocksOf);
    // 小見出しと次のもの、図とすぐ下の説明は、離さない。
    function bonded(v){
      const size=b=>b.type==='text'?b.font:0,out=[];
      const heads=(a,b)=>{const t=text(a),n=first(b);return t&&!t.look?.list&&t.text.trim().length<=40&&!t.text.trim().includes('\n')&&(['h1','h2'].includes(t.level)||t.bold||t.level==='h3'&&n.type!=='text')&&!(n.type==='text'&&(size(n)>size(t)||size(n)===size(t)&&n.bold))};
      const notes=(a,b)=>{const t=text(b),n=only(a);return t&&n&&['part','image'].includes(n.type)&&t.y-bottom(a)<=16&&t.font<16&&t.text.length<=80};
      for(const item of v.items){const last=out.at(-1);if(last&&(heads(last.at(-1),item)||notes(last.at(-1),item)))last.push(item);else out.push([item])}
      const items=out.map(l=>l.length===1?l[0]:{kind:'v',bond:true,items:l});return items.length===1?{...items[0]}:{kind:'v',items};
    }

    // ---- 4. 順番の記録 ----
    // 並べた後も元の順番と横並びが分かるように、ブロックに道筋を残す。「v2/h0-58」は、3番目の行の、幅58の列。
    function mark(n,path=''){
      const at=s=>path?path+'/'+s:s;
      if(n.kind==='leaf'){for(const b of n.list)b.flow={at:path||'v0',w:b.flow?.w??b.w,h:b.flow?.h??b.h,of:b.flow?.of??Math.max(8,R(n.region))}}
      else if(n.kind==='g'){const all=sum(n.share);for(const c of n.cells)mark(c.node,at(`g${c.row}.${c.col}-${Math.max(1,R(n.share[c.col]/all*100))}`))}
      else{const all=n.kind==='h'&&sum(n.share);n.items.forEach((m,i)=>mark(m,at(n.kind==='h'?`h${i}-${Math.max(1,R(n.share[i]/all*100))}`:`${n.bond?'b':'v'}${i}`)))}
    }
    function unmark(units){
      const build=(list,depth,region)=>{
        const token=u=>u.at[depth];if(list.every(u=>token(u)===undefined))return leaf(list.length===1?list[0]:join(list),list[0].list[0].flow.of);
        if(list.some(u=>token(u)===undefined))throw new Error('flow');
        const by=new Map();for(const u of list)by.set(token(u),[...(by.get(token(u))??[]),u]);
        const keys=[...by].map(([k,us])=>{const m=/^([vbhg])(\d+)(?:\.(\d+))?(?:-(\d+))?$/.exec(k);return {t:m[1],i:+m[2],j:+(m[3]??0),w:+(m[4]??100),us}}).sort((a,b)=>a.i-b.i||a.j-b.j),t=keys[0].t;
        if(keys.some(k=>k.t!==t))throw new Error('flow');
        if(t==='g'){const cols=[...new Set(keys.map(k=>k.j))].sort((a,b)=>a-b);return {kind:'g',share:cols.map(j=>keys.find(k=>k.j===j).w),cells:keys.map(k=>({row:k.i,col:cols.indexOf(k.j),node:build(k.us,depth+1)}))}}
        const items=keys.map(k=>build(k.us,depth+1));if(items.length===1)return items[0];
        return t==='h'?{kind:'h',share:keys.map(k=>k.w),items}:{kind:'v',...(t==='b'?{bond:true}:{}),items};
      };
      return build(units.map(u=>({...u,at:u.list[0].flow.at.split('/')})),0);
    }

    // 図か画像と、その隣の文章。狭い段では、順番のまま縦に積んでよい。ほかの横並び（比較など）は、ばらさない。
    const splits=n=>n.kind==='h'&&n.items.length===2&&n.items.some(text)&&n.items.some(m=>['part','image'].includes(only(m)?.type));

    // ---- 5. 大きさ ----
    // 幅を決めたときの、要る高さ（min）、望む高さ（want）、置き方（put）。need は測った値。
    function sized(n,w,c){
      w=Math.floor(w);
      if(n.kind==='v'){
        const items=n.items.map(m=>sized(m,w,c)),gap=n.bond?BOND:c.gap,space=gap*(items.length-1);
        return {min:sum(items.map(i=>i.min))+space,want:sum(items.map(i=>i.want))+space,put(x,y,h){const hs=deal(items,h-space);items.forEach((m,i)=>{m.put(x,y,hs[i]);y+=hs[i]+gap})}};
      }
      if(n.kind==='h'&&splits(n)&&(w-SIDE)*Math.min(...n.share)/sum(n.share)<PAIR)return sized({kind:'v',bond:true,items:n.items},w,c);
      if(n.kind==='h'||n.kind==='g'){
        const all=sum(n.share),room=w-SIDE*(n.share.length-1),ws=n.share.map(s=>Math.floor(room*s/all)),xs=ws.map((_,i)=>sum(ws.slice(0,i))+SIDE*i);
        if(n.kind==='h'){const items=n.items.map((m,i)=>sized(m,ws[i],c));return {min:most(items.map(i=>i.min)),want:most(items.map(i=>i.want)),put(x,y,h){items.forEach((m,i)=>m.put(x+xs[i],y,Math.min(h,m.want)))}}}
        const cells=n.cells.map(k=>({...k,...sized(k.node,ws[k.col],c)})),rows=[...new Set(cells.map(k=>k.row))].map(r=>{const mine=cells.filter(k=>k.row===r);return {mine,min:most(mine.map(k=>k.min)),want:most(mine.map(k=>k.want))}}),space=c.gap*(rows.length-1);
        return {min:sum(rows.map(r=>r.min))+space,want:sum(rows.map(r=>r.want))+space,put(x,y,h){const hs=deal(rows,h-space);rows.forEach((r,i)=>{r.mine.forEach(k=>k.put(x+xs[k.col],y,Math.min(hs[i],k.want)));y+=hs[i]+c.gap})}};
      }
      const b=only(n),set=(b,q)=>c.out.set(b,{x:R(q.x),y:R(q.y),w:q.w,h:q.h});
      if(!b||b.angle){
        // まとまりは、形を変えずに動かす。
        const q=A.union(n.list.map(b=>A.bounds(b)));if(q.w>w+1)throw new Stay(`重ねたり近くに置いたりしたまとまり（${[...new Set(n.list.map(b=>b.type==='text'?'文字':nameOf(b)))].slice(0,3).join('、')}）が、段の幅に入らないため`,'幅の広いレイアウトなら使えることがあります');
        return {min:q.h,want:q.h,put(x,y){const dx=R(x-q.x),dy=R(y-q.y);for(const b of n.list)set(b,{x:b.x+dx,y:b.y+dy,w:b.w,h:b.h})}};
      }
      const was=b.flow??{w:b.w,h:b.h,of:n.region};
      if(b.type==='image'){
        const full=was.w/Math.max(was.of,1),best=Math.min(full>=.85?w:w*full,was.w*1.25),ratio=was.h/was.w;
        if(best<was.w*PICTURE)throw new Stay('画像が小さくなりすぎるため','幅の広いレイアウトなら使えることがあります');
        const want=best*ratio;return {min:Math.max(8,Math.min(want,Math.max(want*SHRINK,was.h*PICTURE))),want,put(x,y,h){const k=Math.min(h,want);set(b,{x,y,w:Math.max(8,R(k/ratio)),h:Math.max(8,R(k))})}};
      }
      if(drawing(b)){if(!line(b)&&b.w>w+1)throw new Stay(`${nameOf(b)}が、段の幅に入らないため`);const width=line(b)?Math.min(w,Math.max(8,R(w*Math.min(1,was.w/Math.max(was.of,1))))):b.w;return {min:b.h,want:b.h,put(x,y){set(b,{x,y,w:width,h:b.h})}}}
      if(b.type==='text'){
        if(w<Math.min(b.font*NARROW,T.textWidth(b.text,b.font)+24))throw new Stay('横に並んだ文字の段が狭くなり、読みにくいため','幅の広いレイアウトなら使えることがあります');
        const h=Math.ceil(c.need(b,w,8).h);return {min:h,want:h,put(x,y){set(b,{x,y,w,h})}};
      }
      // 表、グラフ、カード、図。数値や名前が省かれるほど狭いときは、置かない。
      const flexible=!['table','cards'].includes(b.part),name=P.labels[b.part],calm=!c.stiff.has(b),low=flexible?Math.max(120,R(Math.min(was.h,b.part==='chart'?420:was.h)*(calm?SHRINK:1))):8,at=c.need(b,w,low);
      if(at.narrow)throw new Stay(`${name}が、段の幅に入らないため`,'幅の広いレイアウトなら使えることがあります');
      const min=Math.ceil(Math.max(low,at.h)),want=b.part==='table'?min:Math.max(min,was.h),base=c.need(b,was.w,was.h);
      c.parts.push({b,w,name,base});return {min,want,put(x,y,h){set(b,{x,y,w,h:Math.floor(h)})}};
    }
    // 高さの配分。足りないときは、縮められるものを同じ割合で縮める。
    function deal(items,h){const min=sum(items.map(i=>i.min)),want=sum(items.map(i=>i.want)),k=want>min?Math.min(1,Math.max(0,(h-min)/(want-min))):1;return items.map(i=>i.min+(i.want-i.min)*k)}
    const place=(s,x,y,h)=>{if(s.min>h+.5)throw new Stay('文字や図が入りきらないため',long);s.put(x,y,Math.min(h,s.want));return Math.min(h,s.want)};

    // ---- 6. 5種の置き方 ----
    const stack=(items,bond)=>items.length===1?items[0]:{kind:'v',items,...(bond?{bond}:{})},pair=n=>(n.kind==='h'||n.kind==='g')&&n.share.length===2;
    // 横に並んだ2列を、1列ずつに分ける。
    const columns=n=>n.kind==='h'?n.items:[0,1].map(j=>stack(n.cells.filter(c=>c.col===j).map(c=>c.node)));
    function two(items,w,c){
      if(items.length===1){if(!pair(items[0]))throw new Stay('2つの段に分けるものがないため');const n={...items[0],share:[1,1]};return sized(n,w,c)}
      const cw=Math.floor((w-SIDE)/2),all=items.map(n=>sized(n,cw,c)),col=l=>({min:sum(l.map(i=>i.min))+c.gap*(l.length-1),want:sum(l.map(i=>i.want))+c.gap*(l.length-1),l});let best=null;
      // 順番を変えずに、2つの段の高さがいちばん近くなる所で分ける。
      for(let k=1;k<items.length;k++){const v=[col(all.slice(0,k)),col(all.slice(k))],min=Math.max(v[0].min,v[1].min),want=Math.max(v[0].want,v[1].want);if(!best||want<best.want)best={v,min,want}}
      return {min:best.min,want:best.want,put(x,y,h){best.v.forEach((v,i)=>{const hs=deal(v.l,Math.min(h,v.want)-c.gap*(v.l.length-1));let q=y;v.l.forEach((m,k)=>{m.put(x+i*(cw+SIDE),q,hs[k]);q+=hs[k]+c.gap})})}};
    }
    // 脇に分けてよいのは、図や表の隣の文章だけ。文章どうしの横並びは比較なので、分けない。
    const wordy=n=>blocksOf(n).every(b=>b.type==='text'&&!stuck(b));
    function beside(items){
      if(items.length===1&&pair(items[0])){const [a,b]=columns(items[0]);if(wordy(b)&&!wordy(a)&&items[0].kind==='h')return [[a],b]}
      if(items.length>1&&splits(items.at(-1))&&text(items.at(-1).items[1]))return [[...items.slice(0,-1),items.at(-1).items[0]],items.at(-1).items[1]];
      if(items.length>1&&wordy(items.at(-1))&&items.at(-1).kind!=='h'&&items.at(-1).kind!=='g')return [items.slice(0,-1),items.at(-1)];
      throw new Stay(items.length>1?'最後のものが文章ではなく、脇に置くものがないため':'脇に分けて置く文章がないため','最後に短い文章を置くと使えます');
    }

    // doc、p は写し。room は紙面の使える範囲。need(ブロック, 幅, 高さ) は {h, narrow, less, size}。返すのは、置く場所と、脇の面。
    function arrange({doc,p,id,room,need,seen,reuse}){
      const {W,H,M:m,tall}=room,w=W-2*m,small=room.sizes.h5;
      if(fixed(p))throw new Stay('形の決まっている種類のページのため','ほかの種類に変えると使えます');
      const wide=b=>['shape','image'].includes(b.type)&&b.w*b.h>=W*H*BACKDROP&&(b.type==='shape'||b.w>=W*.9&&b.h>=H*.9);
      const mine=seen.filter(b=>words(b)||b.type!=='text'||D.faceOf(b)),grouped=new Set(mine.filter(b=>b.pin&&b.group).map(b=>b.group)),loose=mine.filter(b=>!b.pin&&!grouped.has(b.group)&&!wide(b));
      if(!loose.some(words))throw new Stay('見出しになる文字がないため','見出しを足すと使えます');
      // 記録した道筋があり、手で動かしていなければ、それを使う。1つでも記録のないものがあれば、今の場所から読み取り直す。
      const known=reuse&&loose.every(b=>b.flow?.at||['title','above'].includes(b.slot))&&loose.some(b=>b.slot==='title')&&/^[vbhg]/.test(loose.find(b=>b.flow&&!['t','s'].includes(b.flow.at))?.flow.at??'');if(!known)for(const b of mine)delete b.flow;
      const ofMarks=()=>{const by=new Map();for(const b of loose){const key=b.slot==='title'||b.flow?.at==='t'?'t':b.flow?.at==='s'||b.slot==='above'?b:b.flow.at;by.set(key,[...(by.get(key)??[]),b])}return [...by.values()].map(list=>({list,ink:A.union(list.map(b=>inked(b))),box:A.union(list.map(b=>A.bounds(b)))}))};
      let all=known?ofMarks():atoms(loose);const pinned=mine.filter(b=>!loose.includes(b)&&!wide(b)&&b.type==='text'&&(b.slot==='title'||b.level==='h1'));
      if(pinned.length)throw new Stay('見出しの位置を固定しているため','それをやめると使えます');
      const title=titleOf(p,all),head=all.find(u=>u.list.includes(title)),t=inked(title);all=all.filter(u=>u!==head);
      // 見出しと同じ行の右にある小さいもの（ロゴ、日付）と、そばに何もない図形は、その場所に残す。
      const beside1=u=>u.box.y<t.y+t.h&&u.box.y+u.box.h>t.y&&u.box.h<=Math.max(t.h,title.h)*1.2;
      const logo=u=>u.list.length===1&&u.list[0].type==='image'&&u.box.w*u.box.h<W*H*.02&&(u.box.y+u.box.h<H*.16||u.box.y>H*.86),lonely=u=>u.list.every(b=>drawing(b)&&!line(b));
      const still=all.filter(u=>known?u.list[0].flow?.at==='s':lonely(u)||logo(u)||beside1(u)&&u.box.x>t.x);all=all.filter(u=>!still.includes(u));
      const above=all.filter(u=>known?u.list[0].slot==='above':u.box.y+u.box.h<=t.y+Math.min(t.h,u.box.h)/2).sort((a,b)=>a.box.y-b.box.y),odd=above.find(u=>u.list.length>1||!words(u.list[0])||stuck(u.list[0]));
      if(odd)throw new Stay(`見出しより上に、${nameOf(odd.list[0])}があるため`,'見出しをいちばん上に置くと使えます');
      all=all.filter(u=>!above.includes(u));
      if(!all.length)throw new Stay('見出しのほかに、並べるものがないため');
      let tree=null;if(known)try{tree=unmark(all)}catch{tree=null}
      if(!tree){for(const u of all)for(const b of u.list)delete b.flow;tree=cut(all,Math.max(w,spread(all).w));if(tree.kind==='leaf')tree.region=Math.max(w,spread(all).w)}
      mark(tree);for(const [list,at] of [[head.list.filter(b=>b!==title),'t'],[still.flatMap(u=>u.list),'s']])for(const b of list)b.flow={at,w:b.w,h:b.h,of:R(w)};
      // 道筋から組み直し、初めて当てるときと、当て直すときを、同じ計算にする。
      tree=unmark(all);
      const items=tree.kind==='v'&&!tree.bond?[...tree.items]:[tree],foot=[];
      // ページの下の小さい注記は、段や脇に入れず、本文の下に、幅いっぱいで置く。
      while(items.length>1&&foot.length<3){const b=text(items.at(-1));if(!b||b.font>small&&b.level!=='h5'||items.length===2&&!blocksOf(items[0]).some(b=>b.type!=='text'||b.font>small))break;foot.unshift(items.pop())}
      const stiff=new Set();let result;
      for(let round=0;round<3;round++){
        let error;
        for(const gap of [GAP,12,8]){
          const c={gap,need,out:new Map(),parts:[],stiff},body=(x,y,w,f)=>{const end=foot.length?sized(stack(foot,true),w,c):null,low=room.bottom-(end?end.min+14:0);const h=f(x,y,w,low-y);if(end)end.put(x,room.bottom-end.min,end.min);return h};
          const flow=l=>(x,y,w,h)=>place(sized(stack(l),w,c),x,y,h);
          // 見出し。図形が付いているときは、そのまま動かす。
          const heading=(x,w)=>{
            let y=room.top;for(const u of above){const b=u.list[0],h=Math.ceil(need(b,Math.floor(w),8).h);c.out.set(b,{x:R(x),y:R(y),w:Math.floor(w),h});y+=h}
            if(head.list.length>1||stuck(title)){const s=sized({kind:'leaf',list:head.list,region:w},w,c);s.put(x,y,s.min);return y+s.min}
            const q=Math.floor(w),widest=most(title.text.split(/\s+/).filter(t=>/^[\x21-\x7e]+$/.test(t)).map(t=>T.textWidth(t,title.font)));if(q<title.font*5||widest+title.font+20>q)throw new Stay('見出しが、段の幅に入らないため');
            const h=Math.ceil(need(title,q,8).h),lines=v=>R((v-12)/(title.font*room.lh));
            // 両端の丸い帯は、3行になると角から文字が出る。
            if(D.headingStyle(D.of(doc,p))==='pill'&&lines(h)>2&&lines(h)>lines(need(title,title.w,8).h))throw new Stay('見出しが3行以上になり、見出しの丸い帯からはみ出すため','見出しを短くすると使えます');
            c.out.set(title,{x:R(x),y:R(y),w:q,h});return y+h;
          };
          let panel=null;error=null;
          try{
            if(id==='body-side-head'){
              const lw=R(w*(tall?.3:.28)),y=heading(m,lw);if(y>room.top+(room.bottom-room.top)*.7)throw new Stay('見出しが長く、左の段に入りきらないため','見出しを短くすると使えます');
              body(m+lw+32,room.top,w-lw-32,flow(items));
            }else if(id==='body-airy'){const x=Math.max(m,R(W*(tall?.16:.18))),q=W-2*x,y=heading(x,q);body(x,y+28,q,flow(items))}
            else{
              const y=heading(m,w)+24;
              if(id==='body-top')body(m,y,w,flow(items));
              else if(id==='body-two')body(m,y,w,(x,y,w,h)=>place(two(items,w,c),x,y,h));
              else{
                const [main,side]=beside(items),sw=R(w*(tall?.34:.3)),sx=m+w-sw;
                body(m,y,w,(x,y,w,h)=>{
                  const a=sized(stack(main),w-sw-SIDE,c),b=sized(side,sw-28,c);if(b.min+28>h||b.min>Math.max(a.want*1.6,240))throw new Stay('脇に置く文章が長いため','最後の文章を短くすると使えます');
                  const used=place(a,x,y,h);b.put(sx+14,y+14,b.min);panel={x:sx,y,w:sw,h:Math.min(h,Math.max(b.min+28,tall?0:140))};return used;
                });
              }
            }
            result={out:c.out,panel,title,above:above.map(u=>u.list[0]),still:still.flatMap(u=>u.list),backdrop:mine.filter(wide),parts:c.parts};break;
          }catch(e){if(!(e instanceof Stay))throw e;error=e}
        }
        if(error)throw error;
        // 決めた大きさで、もう一度確かめる。数値や名前が新しく省かれるなら、縮めずにやり直す。
        let again=false;
        for(const {b,name,base} of result.parts){
          const q=result.out.get(b),now=need(b,q.w,q.h);if(now.narrow||now.h>q.h+2)throw new Stay(`${name}が入りきらないため`,long);
          if(now.less>base.less||now.size<base.size-.1){if(stiff.has(b)||['table','cards'].includes(b.part))throw new Stay(`${name}が狭くなり、文字が小さくなるか、数値や名前が省かれるため`,'幅の広いレイアウトなら使えることがあります');stiff.add(b);again=true}
        }
        if(!again)return result;
      }
      throw new Stay('表や図が入りきらないため',long);
    }
    return {arrange};
  }
  const exports={make,fixed};
  if(node)module.exports=exports;else root.PdfLayoutBody=exports;
})(globalThis);
