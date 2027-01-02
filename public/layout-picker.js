// レイアウトを選ぶ画面。一覧は layouts.json から作り、役割ごとに段を分ける。
// 選ぶだけで、資料は変えない。変わるページは、資料の写しに当てて、前と後を並べて見せる。
(function(root){
  "use strict";
  const K=root.PdfLayouts,D=root.PdfDesign,{open,make,button}=root.PdfTypeDialogs,roles=K.defs.roles,SHOWN=6,TRIED=12,FAINT=.25;
  const pressed=(b,on)=>{b.setAttribute('aria-pressed',String(on));return b},pagesOf=list=>list.join('、')+'ページ目';
  // 見本に使う架空の写真。外から取り込まず、その場で描く。
  let drawn='';
  function photo(){
    if(drawn)return drawn;const c=make('canvas',{width:320,height:240}),g=c.getContext('2d'),sky=g.createLinearGradient(0,0,0,170);
    sky.addColorStop(0,'#8fb7d6');sky.addColorStop(1,'#f2ddc0');g.fillStyle=sky;g.fillRect(0,0,320,240);g.fillStyle='#fff3d2';g.beginPath();g.arc(236,70,24,0,7);g.fill();
    for(const [color,y,a] of [['#7f9bab',150,34],['#567a78',178,26],['#345650',206,18]]){g.fillStyle=color;g.beginPath();g.moveTo(0,240);for(let x=0;x<=320;x+=8)g.lineTo(x,y+Math.sin(x/46+y)*a);g.lineTo(320,240);g.fill()}
    return drawn=c.toDataURL('image/png');
  }
  // 土台の背景の絵が、何も置かないときに比べて、どれだけ見えているか。0から1。色の面と写真の下になった所は、見えないものとして数える。絵のない土台では null。
  function visible(doc,p=doc.pages[0]){
    const {width,height}=doc,design=D.of(doc,p),base=D.baseOf(design);if(!base)return null;
    const colors=D.colorsOf(design),k=.2,c=make('canvas',{width:Math.round(width*k),height:Math.round(height*k)}),g=c.getContext('2d',{willReadFrequently:true}),bg=[1,3,5].map(i=>parseInt(colors.bg.slice(i,i+2),16));
    const area=(drawing,covers)=>{
      g.setTransform(k,0,0,k,0,0);g.fillStyle=colors.bg;g.fillRect(0,0,width,height);
      for(const q of drawing?.paths??[]){const line=new Path2D(q.d);if(q.fill&&q.fill!=='none'){g.fillStyle=q.fill;g.fill(line)}if(q.stroke){g.strokeStyle=q.stroke;g.lineWidth=q.width;g.stroke(line)}}
      g.fillStyle=colors.bg;for(const b of covers)g.fillRect(b.x,b.y,b.w,b.h);
      const px=g.getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<px.length;i+=4)if(Math.abs(px[i]-bg[0])+Math.abs(px[i+1]-bg[1])+Math.abs(px[i+2]-bg[2])>24)n++;return n/(c.width*c.height);
    };
    const all=area(root.PdfGrounds.draw(base.ground,{W:width,H:height,c:colors,cover:D.isCover(doc,doc.pages.indexOf(p)),avoid:[],M:D.margin(width,design)}),[]);
    return all<.002?null:Math.min(1,area(D.ground(doc,p,p.blocks),p.blocks.filter(b=>['image','shape'].includes(b.type)))/all);
  }
  // 当ててみるための写し。並べ直しが書き換えるのは、ページとブロックだけ。
  const copyOf=doc=>({...doc,pages:doc.pages.map(p=>({...p,blocks:p.blocks.map(b=>({...b}))}))});

  // doc は今の資料、at は開いているページの番号。render(資料, 番号, 幅, 高さ) は、ページの画像を返す。
  // 選んだら {chosen:{役割:id}, roles:[[番号, 役割]], pages:番号の並びか null, moved, drop}、やめたら undefined を返す。
  function pick({doc,at,render}){
    const dialog=document.getElementById('layoutPicker'),size=w=>[w,Math.round(w*doc.height/doc.width)];
    return open(dialog,close=>{
      const changed=new Map(),chosen={},touched=new Set();let turn=0,wide=!K.ofRole(K.roleOf(doc,doc.pages[at])).length;
      // 役割を変えた後の資料の写し。
      const trial=()=>{const d=copyOf(doc);for(const [i,role] of changed)K.setRole(d,d.pages[i],role);return d};
      const targets=d=>wide?d.pages.map((_,i)=>i):[at];
      // まだ選んでいない役割には、今のレイアウトを出す。ページごとに違えば、何も選ばない。
      function suggest(){
        const d=trial();for(const role of Object.keys(roles))if(!touched.has(role)){const now=new Set(targets(d).map(i=>d.pages[i]).filter(p=>!p.locked&&K.roleOf(d,p)===role).map(p=>p.layout));if(now.size===1&&[...now][0])chosen[role]=[...now][0];else delete chosen[role]}
      }
      const moved=make('input',{type:'checkbox'}),movedLabel=make('label',{className:'layout-moved'},moved,'手で動かしたページも並べ直す'),drop=make('input',{type:'checkbox',id:'dropShapes'}),dropLabel=make('label',{className:'layout-drop'},drop,make('span',{},'飾りの図形を外して並べ直す',make('small',{textContent:'図形があって変えられないページだけ、じゃまになる飾りを外します。文字の入った図形、表、写真、手描き、自分で置いた図形は外しません。'}))),grid=make('div',{className:'layout-groups'}),scope=make('div',{className:'design-row scope'}),list=make('div',{className:'layout-roles'}),notes=make('div',{className:'design-notes'}),show=make('div',{className:'layout-try'}),apply=button('',()=>close({chosen:{...chosen},roles:[...changed],pages:wide?null:[at],moved:moved.checked,drop:drop.checked}),{className:'primary'});
      apply.id='applyLayout';notes.setAttribute('aria-live','polite');

      // 左側。役割ごとの見本。今の土台、色、用紙で描く。
      const cards=new Map(),groups=new Map();
      for(const role of Object.keys(roles)){
        const layouts=K.ofRole(role);if(!layouts.length)continue;const box=make('div',{className:'layout-cards'}),hint=make('small');box.setAttribute('role','group');box.setAttribute('aria-label',roles[role].label);
        for(const l of layouts){
          const pic=make('span',{className:'design-picture'}),state=make('small',{className:'layout-state'}),b=button('',()=>{touched.add(role);if(chosen[role]===l.id)delete chosen[role];else chosen[role]=l.id;draw()},{className:'design-card'});
          pic.style.aspectRatio=`${doc.width} / ${doc.height}`;b.dataset.layout=l.id;b.append(pic,make('strong',{textContent:l.label}),make('small',{textContent:l.about}),state);cards.set(l.id,{b,pic,state});box.append(b);
        }
        groups.set(role,{box,hint});grid.append(make('h3',{},roles[role].label,hint),box);
      }
      let sampled='';const faint=new Set(),tight=new Set();
      function samples(){
        const design=D.of(doc,wide?{}:doc.pages[at]),key=JSON.stringify(design);if(key===sampled)return;sampled=key;faint.clear();tight.clear();
        for(const [id,{pic}] of cards){
          // 中身の見本は、文章2つとグラフ1つ。入らない土台と用紙の組では、グラフを除いて描き、中身の少ないページ向きだと知らせる。
          let r=K.sample({width:doc.width,height:doc.height,design},id,photo());if(r.why&&K.find(id).role==='body'){tight.add(id);r=K.sample({width:doc.width,height:doc.height,design},id,photo(),{chart:false})}
          if(r.why)pic.replaceChildren(make('small',{textContent:'今の文字サイズでは、見本の文章が入りません'}));
          else{if((visible(r.doc)??1)<FAINT)faint.add(id);render(r.doc,0,...size(300)).then(img=>{if(img&&sampled===key)pic.replaceChildren(Object.assign(img.cloneNode(),{alt:''}))})}
        }
      }

      // 右側。範囲、ページの役割、変わるページの前と後。
      function drawScope(){
        const focus=document.activeElement?.dataset?.choice;
        scope.replaceChildren(...[[false,'このページだけ'],[true,'全ページ']].map(([v,text])=>{const b=button(text,()=>{wide=v;draw()});b.dataset.choice='scope'+v;return pressed(b,wide===v)}));
        scope.querySelector(`[data-choice="${focus}"]`)?.focus();
      }
      function drawRoles(d){
        const focus=document.activeElement?.dataset?.page,y=list.scrollTop;
        list.replaceChildren(...targets(d).map(i=>{
          const p=d.pages[i],el=make('select',{disabled:p.locked===true||Boolean(p.candidate)}),now=K.roleOf(d,p);el.dataset.page=i;el.setAttribute('aria-label',`${i+1}ページ目「${p.title}」の役割`);
          el.append(...Object.entries(roles).map(([value,r])=>make('option',{value,textContent:r.label,selected:value===now})));
          el.addEventListener('change',()=>{changed.set(i,el.value);draw()});
          return make('label',{className:i===at?'current':''},make('span',{className:'page-number',textContent:i+1}),make('span',{className:'layout-title',textContent:p.title+(p.locked?'（固定）':'')}),el);
        }));
        list.scrollTop=y;list.querySelector(`[data-page="${focus}"]`)?.focus();
      }
      // 外す図形を、今の紙面の上に、番号の付いた枠で示す。図形の色にも紙の色にも紛れないように、濃い線と白い線を重ねる。
      const shapeName=b=>({rect:'長方形',round:'角の丸い長方形',ellipse:'だ円'})[b.shape],short=t=>`「${t.trim().replace(/\s+/g,' ').slice(0,14)}」`;
      function marked(img,gone){
        const box=make('span',{className:'layout-marked'},img),pc=(n,all)=>n/all*100+'%';
        gone.shapes.forEach((b,i)=>{const l=Math.max(0,b.x),t=Math.max(0,b.y),e=make('i',{},make('b',{textContent:i+1}));Object.assign(e.style,{left:pc(l,doc.width),top:pc(t,doc.height),width:pc(Math.min(doc.width,b.x+b.w)-l,doc.width),height:pc(Math.min(doc.height,b.y+b.h)-t,doc.height)});box.append(e)});
        return box;
      }
      function goneNote(gone){
        const on=b=>{const list=doc.pages[gone.page-1].blocks,t=list.slice(list.indexOf(list.find(q=>q.id===b.id))+1).find(q=>q.type==='text'&&!q.note&&q.text.trim()&&q.x+q.w/2>=b.x&&q.x+q.w/2<=b.x+b.w&&q.y+q.h/2>=b.y&&q.y+q.h/2<=b.y+b.h);return t?`（${short(t.text)}の下）`:''},chip=c=>{const e=make('i',{className:'color-chip'});e.style.background=c;return e};
        return make('div',{className:'layout-gone'},make('p',{},make('strong',{textContent:`外れる図形 ${gone.shapes.length}個：`}),gone.shapes.map((b,i)=>`${i+1} ${shapeName(b)}${on(b)}`).join('、')),
          ...(gone.colors.length?[make('p',{},make('strong',{textContent:'文字の色も変わります：'}),...gone.colors.flatMap((c,i)=>[(i?'、':'')+short(c.text),chip(c.from),'→',chip(c.to)]))]:[]));
      }
      let more=false;
      // 当ててみて、変わるページと、変わらないページの理由を出す。
      async function preview(){
        const mine=++turn,d=trial(),r=K.run(d,chosen,{pages:wide?null:[at],moved:moved.checked,drop:drop.checked}),gone=new Map(r.removed.map(g=>[g.page,g])),messages=[],roleNow=K.roleOf(d,d.pages[at]),picked=Object.keys(chosen).length>0;
        if(!wide&&!picked)messages.push(`このページは「${roles[roleNow].label}」です。ほかの役割の並べ方を使うときは、上の役割を変えてください。`);
        for(const id of Object.values(chosen))if(tight.has(id))messages.push(`「${K.find(id).label}」は、このデザインと用紙では、文章とグラフが1つずつあるページでも入りきりません。中身の少ないページだけが変わります。`);
        for(const id of Object.values(chosen))if(faint.has(id))messages.push(`「${K.find(id).label}」では、デザイン「${D.baseOf(D.of(doc,wide?{}:doc.pages[at])).label}」の背景の絵がほとんど隠れます。`);
        const reasons=new Map();for(const k of r.kept){const text=`${k.why}、変わりません。${k.hint?k.hint+'。':''}`;reasons.set(text,[...(reasons.get(text)??[]),k.page])}
        for(const [text,pages] of reasons)messages.push(`${pagesOf(pages)}は、${text}`);
        if(gone.size)messages.unshift(`飾りの図形が外れるページ：${r.removed.map(g=>`${g.page}ページ目 ${g.shapes.length}個`).join('、')}。下の「今」の紙面で、外れる図形に番号と枠を付けています。`);
        const old=r.removed.filter(g=>g.shapes.some(b=>!b.drew)).map(g=>g.page);if(old.length)messages.splice(1,0,`${pagesOf(old)}の外れる図形は、AIが置いたままか、手で動かしたものか、アプリには分かりません。残したい図形が入っていないか、確かめてください。`);
        const unknown=r.done.filter(n=>!doc.pages[n-1].blocks.some(b=>b.placed));
        if(unknown.length)messages.push(`${pagesOf(unknown)}は、今の並びが手で直したものか、アプリには分かりません。前と後を見比べてください。`);
        notes.replaceChildren(...messages.map(t=>make('p',{textContent:t})));
        const roleOnly=!r.done.length&&changed.size>0;apply.disabled=!r.done.length&&!roleOnly;
        apply.textContent=r.done.length?`この並べ方にする（${r.done.length}ページ）`:roleOnly?'役割だけを変える':picked?'変わるページはありません':'レイアウトを選んでください';
        show.classList.toggle('tall',doc.height>doc.width);
        const head=make('h3',{},'変わるページ',make('small',{textContent:r.done.length?'左が今、右が並べ直した後。まだ変わっていません':picked?'なし':'左からレイアウトを選ぶと、ここで試せます'}));
        if(!r.done.length){show.replaceChildren(head);return}
        // 図形の外れるページを先に見せる。
        const order=[...r.done.filter(n=>gone.has(n)),...r.done.filter(n=>!gone.has(n))],shown=more?order:order.slice(0,SHOWN),rest=order.slice(shown.length);
        const rows=await Promise.all(shown.map(async n=>{
          const pair=await Promise.all([render(doc,n-1,...size(340)),render(d,n-1,...size(340))]);
          return make('div',{className:'layout-pair'},make('p',{textContent:`${n}ページ目「${doc.pages[n-1].title}」`}),...pair.filter(Boolean).map((img,i)=>{img=Object.assign(img.cloneNode(),{alt:`${n}ページ目の${i?'並べ直した後':'今'}`});return !i&&gone.has(n)?marked(img,gone.get(n)):img}),...(gone.has(n)?[goneNote(gone.get(n))]:[]));
        }));
        if(mine!==turn||!dialog.open)return;
        show.replaceChildren(head,...rows,...(rest.length?[make('p',{className:'hint',textContent:`ほか${rest.length}ページも変わります（${pagesOf(rest)}）。`}),button('残りのページも見比べる',()=>{more=true;preview()},{className:'layout-more'})]:[]));
      }
      // 見本の下に、今の範囲のページで使えるかを出す。ページが多いときは、選んだものだけを右側で確かめる。
      function drawCards(d){
        const mine=targets(d);
        for(const [role,{box,hint}] of groups){
          const pages=mine.filter(i=>K.roleOf(d,d.pages[i])===role);hint.textContent=pages.length?pagesOf(pages.map(i=>i+1)):wide?'このページはありません。右側の「ページの役割」で決められます':'このページは別の役割です';box.classList.toggle('off',!pages.length);
          for(const l of K.ofRole(role)){
            const {b,state}=cards.get(l.id),answers=pages.length&&pages.length<=TRIED?pages.map(i=>K.plan(d,d.pages[i],l.id,{moved:moved.checked,drop:drop.checked})):[],no=answers.length&&answers.every(a=>a.why)?answers[0].why:'';
            b.disabled=!pages.length;pressed(b,chosen[role]===l.id&&pages.length>0);state.textContent=no?`今は使えません（${no.replace(/ため$/,'')}）`:tight.has(l.id)?'中身の少ないページ向き':faint.has(l.id)?'背景の絵は、ほとんど隠れます':'';
          }
        }
      }
      function draw(){
        more=false;suggest();const d=trial();for(const role of Object.keys(chosen))if(!targets(d).some(i=>K.roleOf(d,d.pages[i])===role))delete chosen[role];
        movedLabel.hidden=!targets(doc).some(i=>!doc.pages[i].locked&&K.moved(doc.pages[i]));
        samples();drawScope();drawRoles(d);drawCards(d);preview();
      }
      moved.addEventListener('change',draw);drop.addEventListener('change',draw);
      dialog.append(make('div',{className:'dialog-head'},make('h2',{id:'layoutPickerTitle',textContent:'レイアウトを選ぶ'}),make('p',{className:'hint',textContent:'文章と画像はそのままで、置く場所だけを変えます。AIは使いません。'}),button('やめる',()=>close(undefined))),
        make('div',{className:'layout-body'},grid,make('div',{className:'design-side'},make('div',{className:'design-scroll'},make('h3',{textContent:'使う範囲'}),scope,make('h3',{},'ページの役割',make('small',{textContent:'表紙、章の区切り、中身のどれとして並べるか'})),list,movedLabel,dropLabel,notes,show),make('div',{className:'design-send'},apply))));
      draw();(dialog.querySelector('.design-card[aria-pressed=true]:enabled')??dialog.querySelector('.design-card:enabled')??scope.firstElementChild).dataset.first='';
    });
  }
  root.PdfLayoutPicker={pick,visible};
})(globalThis);
