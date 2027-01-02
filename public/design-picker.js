// デザイン（土台）を選ぶ画面。一覧は design-patterns.json から作り、土台ごとの画面は書かない。
// 選ぶだけで、資料は変えない。試し表示は、資料の写しに当てて描く。
(function(root){
  "use strict";
  const D=root.PdfDesign,{open,make,button}=root.PdfTypeDialogs,KEY='simple-pdf-maker-design-favorites',{categories,uses,tones,colors:all}=D.patterns,bases=Object.values(D.bases);
  // お気に入りは、このブラウザーだけに残す。使えないときは、開いている間だけ覚える。
  let liked=new Set();try{liked=new Set(JSON.parse(localStorage.getItem(KEY)??'[]').filter(id=>D.bases[id]))}catch{}
  const like=id=>{if(!liked.delete(id))liked.add(id);try{localStorage.setItem(KEY,JSON.stringify([...liked]))}catch{}};
  const same=(a,b)=>['base','main','accent'].every(k=>a[k].toLowerCase()===b[k].toLowerCase());
  // 今の3色。選んでいない色は、今のデザインの色。
  function currentColors(design){const t=design.theme??{},c=D.colorsOf(design);return {base:t.bgColor??c.bg,main:t.mainColor??c.accent,accent:t.accentColor??c.highlight??c.accent}}
  // 自分で決めた3色か。おすすめのどれかと同じなら、土台と一緒に変えてよい。
  const handMade=design=>Boolean(design.theme?.colorSet)&&!all.some(c=>same(c,currentColors(design)));
  // 一覧に出す見本。文字は架空の表紙。
  const words=[['見出しの文字',.36,60,46,'h1','text',true],['説明の文字と、数字の 1234',.52,40,24,'h3','muted',false]];
  const sampleOf=id=>{const b=D.bases[id],width=1056,height=594,sizes={...D.defaultSizes(),h1:54,h3:27};
    return D.apply({width,height,title:'',design:{...D.normalize({template:id,font:b.font,line:'normal'}),sizes},pages:[{id,title:'',background:'#ffffff',tone:'bg',blocks:words.map(([text,y,h,font,level,colorTone,bold],i)=>({id:`${id}-${i}`,type:'text',x:84,y:Math.round(height*y),w:560,h:h+24,text,font,level,colorTone,color:'#000000',fill:'transparent',bold}))}]})};
  const cards=new Map();
  // ひらがなとカタカナ、全角と半角の違いをそろえて探す。
  const fold=t=>t.normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96));

  // doc は今の資料、at は開いているページの番号。render(資料, 番号, 幅, 高さ) は、ページの画像を返す。names は設定の名前、kind はページの種類の名前。
  // 選んだら {id, colors, all, keep}、並べ方を選ぶ画面へ移るなら 'layout'、やめたら undefined を返す。
  function pick({doc,at,render,names,kind='',whole=true}){
    const dialog=document.getElementById('designPicker'),page=doc.pages[at],locked=page.locked===true;
    return open(dialog,close=>{
      let wide=locked||whole,view='all',use='',chosen=null,turn=0;
      const now=()=>wide?doc.design:D.of(doc,page),advice=D.recommend(doc,page,kind);
      let id=D.baseOf(now())?.id??advice[0];
      const colors=()=>chosen??(D.baseOf(now())?.id===id||handMade(now())?currentColors(now()):D.bases[id].three);
      const search=make('input',{type:'search',placeholder:'名前や用途で探す'}),side=make('div',{className:'design-filters'}),grid=make('div',{className:'design-cards'}),show=make('div',{className:'design-try'}),form=make('div',{className:'design-choices'}),notes=make('div',{className:'design-notes'}),apply=button('',()=>close({id,colors:{...colors()},all:wide,keep:keep.checked}),{className:'primary'});
      const keep=make('input',{type:'checkbox'}),keepLabel=make('label',{},keep,make('span'));
      search.setAttribute('aria-label','デザインを探す');notes.setAttribute('aria-live','polite');apply.id='applyDesign';

      const pressed=(b,on)=>{b.setAttribute('aria-pressed',String(on));return b};
      function drawSide(){
        const count=c=>bases.filter(b=>b.cat===c).length,focus=document.activeElement?.dataset?.filter;
        const views=[['all','すべて',bases.length],...Object.entries(categories).map(([k,v])=>[k,v,count(k)]),['liked','★ お気に入り',liked.size]];
        side.replaceChildren(make('h3',{textContent:'分類'}),...views.map(([k,text,n])=>{const b=button('',()=>{view=k;search.value='';draw()});b.dataset.filter=k;b.append(text,make('span',{className:'count',textContent:n}));return pressed(b,view===k)}),
          make('h3',{textContent:'用途'}),...Object.entries(uses).map(([k,text])=>{const b=button('',()=>{use=use===k?'':k;draw()});b.append(text,make('span',{className:'count',textContent:bases.filter(x=>x.uses.includes(k)).length}));b.dataset.filter='use-'+k;return pressed(b,use===k)}));
        side.querySelector(`[data-filter="${focus}"]`)?.focus();
      }
      const waiting=new Map(),seen=new IntersectionObserver(list=>{for(const e of list)if(e.isIntersecting){seen.unobserve(e.target);waiting.get(e.target)?.();waiting.delete(e.target)}},{root:grid,rootMargin:'160px'});
      function card(b,place){
        const img=make('span',{className:'design-picture'}),choose=button('',()=>select(b.id),{className:'design-card',ondblclick:()=>apply.click()}),star=button('',()=>{like(b.id);draw(true);dialog.querySelector(`[data-place="${place}"] [data-star="${b.id}"]`)?.focus()},{className:'design-star'});
        choose.dataset.base=b.id;star.dataset.star=b.id;choose.append(img,make('strong',{textContent:b.label}),make('small',{textContent:b.about}));
        star.textContent=liked.has(b.id)?'★':'☆';star.setAttribute('aria-label',`${b.label}をお気に入りに入れる`);pressed(star,liked.has(b.id));
        // 見本は、見えている所から描く。一度描いたものは使い回す。
        const fill=()=>{if(!cards.has(b.id))cards.set(b.id,render(sampleOf(b.id),0,320,180));cards.get(b.id).then(i=>{if(i)img.append(Object.assign(i.cloneNode(),{alt:''}));else cards.delete(b.id)})};
        if(cards.has(b.id))fill();else{waiting.set(img,fill);seen.observe(img)}
        return make('div',{className:'design-cell'},choose,star);
      }
      const marks=()=>{for(const b of grid.querySelectorAll('[data-base]'))pressed(b,b.dataset.base===id)};
      // stay は、見ている位置を変えないとき。
      function draw(stay=false){
        const y=stay?grid.scrollTop:0;
        drawSide();seen.disconnect();waiting.clear();
        const word=fold(search.value.trim()),hit=b=>[b.label,b.about,categories[b.cat],...b.words,...b.uses.map(u=>uses[u])].some(t=>fold(t).includes(word));
        const list=bases.filter(b=>(view==='all'||(view==='liked'?liked.has(b.id):b.cat===view))&&(!use||b.uses.includes(use))&&(!word||hit(b)));
        const group=(name,title,hint,items)=>{const box=make('div',{className:'design-group'},...items.map(b=>card(b,name)));box.dataset.place=name;box.setAttribute('role','group');box.setAttribute('aria-label',title);return [make('h3',{},title,make('small',{textContent:hint})),box]};
        grid.replaceChildren(...(view==='all'&&!use&&!word?group('advice','おすすめ','目的、読み手、ページの種類から',advice.map(i=>D.bases[i])):[]),
          // 全部を見るときは、分類ごとに分ける。
          ...(list.length?(view==='all'&&!word?Object.entries(categories).map(([k,v])=>[v,list.filter(b=>b.cat===k)]).filter(([,l])=>l.length):[[word?'検索の結果':view==='liked'?'お気に入り':categories[view],list]]).flatMap(([title,items])=>group('list',title,`${items.length}種`,items)):[make('p',{textContent:view==='liked'&&!word&&!use?'まだありません。見本の右上の ☆ を押すと、ここに入ります。':'見つかりません。別の言葉で探すか、左の分類を「すべて」にしてください。'})]));
        grid.scrollTop=y;marks();
      }
      function select(next){id=next;marks();drawForm();preview()}
      // 右側。おすすめの色は、押すと3色が入る。その後、1色ずつ変えられる。
      function drawForm(){
        const c=colors(),mine=currentColors(now()),focus=document.activeElement?.dataset?.choice,base=D.bases[id];
        const swatch=x=>{const b=button('',()=>{chosen={base:x.base,main:x.main,accent:x.accent};drawForm();preview()},{className:'design-swatch',title:x.label});b.dataset.choice=x.id;b.style.background=`radial-gradient(circle at 68% 30%, ${x.accent} 0 20%, transparent 21%), linear-gradient(${x.base} 50%, ${x.main} 50%)`;b.setAttribute('aria-label',`おすすめの色「${x.label}」`);return pressed(b,same(x,c))};
        const row=([tone,text])=>make('div',{className:'design-row'},make('span',{textContent:text}),...all.filter(x=>x.tone===tone).map(swatch));
        const three=[['base','ベース'],['main','メイン'],['accent','アクセント']].map(([k,text])=>{const e=make('input',{type:'color',value:c[k]});e.dataset.choice=k;e.addEventListener('change',()=>{chosen={...colors(),[k]:e.value};drawForm();preview()});return make('label',{},text,e)});
        const back=button('今の色のまま',()=>{chosen=mine;drawForm();preview()});back.dataset.choice='mine';pressed(back,same(mine,c));
        const scope=[[true,'全ページ'],[false,'このページだけ']].map(([v,text])=>{const b=button(text,()=>{wide=v;drawForm();preview()});b.disabled=locked&&!v;b.dataset.choice='scope'+v;return pressed(b,wide===v)});
        const changed=D.madeChanges(now());keepLabel.hidden=!changed.length;keepLabel.lastChild.textContent=`変えてある設定（${changed.map(names).join('、')}）を残す`;
        form.replaceChildren(make('h3',{textContent:'使う範囲'}),make('div',{className:'design-row scope'},...scope),
          make('h3',{},'3色',make('small',{textContent:'文字と線の色は、読めるように自動で決めます'})),make('div',{className:'design-row three'},...three),
          make('h3',{},'おすすめの色',make('small',{textContent:'押すと3色が入ります'})),...Object.entries(tones).map(row),make('div',{className:'design-row'},back),keepLabel);
        form.querySelector(`[data-choice="${focus}"]`)?.focus();
        apply.textContent=wide?'全ページをこのデザインにする':'このページをこのデザインにする';apply.title=base.label;
      }
      // 今の資料で試す。開いているページを大きく、ほかの2ページを小さく出す。中身のないページでは、見本の表紙を使う。
      async function preview(){
        const mine=++turn,d={...doc,design:JSON.parse(JSON.stringify(doc.design)),pages:doc.pages.map(p=>({...p,...(p.ownDesign?{ownDesign:JSON.parse(JSON.stringify(p.ownDesign))}:{}),blocks:p.blocks.map(b=>({...b}))}))},c=colors();
        D.adoptBase(d,{id,colors:c,page:wide?null:d.pages[at],keep:keep.checked});D.apply(d);
        const filled=i=>d.pages[i].blocks.some(b=>!b.note),others=wide?d.pages.map((_,i)=>i).filter(i=>i!==at&&filled(i)&&!d.pages[i].locked).slice(0,2):[],own=filled(at)&&!locked;
        let first=d;if(!own){first=sampleOf(id);first.design=JSON.parse(JSON.stringify(D.of(d,wide?{}:d.pages[at])));first.design.sizes={...first.design.sizes,h1:54,h3:27};D.apply(first)}
        const size=(x,w)=>[w,Math.round(w*x.height/x.width)],pictures=await Promise.all([render(first,own?at:0,...size(first,760)),...others.map(i=>render(d,i,...size(d,360)))]);
        if(mine!==turn||!dialog.open)return;
        const label=i=>`${i+1}ページ目`,about=make('p',{className:'hint',textContent:own?`この資料の${label(at)}で試しています。まだ変わっていません。`:'見本の表紙で試しています。まだ変わっていません。'});
        show.replaceChildren(make('h3',{},D.bases[id].label,make('small',{textContent:D.bases[id].about})),about,...pictures.filter(Boolean).map((img,i)=>{img.alt=i?label(others[i-1])+'の見本':own?label(at)+'の見本':'見本の表紙';return img}));
        show.classList.toggle('tall',first.height>first.width);
        const target=wide?{}:d.pages[at],design=D.of(d,target),seen=D.colorsOf(design),messages=[],unset=wide?doc.pages.flatMap((p,i)=>!p.tone&&!p.locked&&p.blocks.length?[i+1]:[]):[],fixed=wide?doc.pages.flatMap((p,i)=>p.locked?[i+1]:[]):[];
        messages.push(D.baseAdvice(design));
        if(root.PdfGrounds.isDark(seen.bg))messages.push('濃い地なので、紙に刷るとインクを多く使います。');
        if(unset.length)messages.push(`${unset.join('、')}ページ目は、背景を個別に決めている（取り込んだPPTXや以前の資料を含む）ため、背景の絵は付きません。付けるときは、そのページを開き「このページだけ」で選びます。`);
        if(fixed.length)messages.push(`${fixed.join('、')}ページ目は固定しているため、変わりません。`);
        notes.replaceChildren(...messages.filter(Boolean).map(t=>make('p',{textContent:t})));
      }
      search.dataset.first='';search.addEventListener('input',()=>{view='all';draw()});keep.addEventListener('change',preview);
      search.addEventListener('keydown',e=>{if(e.key==='Escape'&&!e.isComposing){e.preventDefault();close(undefined)}});
      dialog.append(make('div',{className:'dialog-head'},make('h2',{id:'designPickerTitle',textContent:'デザインを選ぶ'}),search,button('やめる',()=>close(undefined))),
        make('div',{className:'design-body'},side,grid,make('div',{className:'design-side'},make('div',{className:'design-scroll'},show,notes,form),make('div',{className:'design-send'},apply,make('p',{className:'hint'},'ブロックの場所は変わりません。',button('並べ方を選ぶ画面へ',()=>close('layout'),{className:'to-layouts'}))))));
      draw();drawForm();preview();
    });
  }
  root.PdfDesignPicker={pick};
})(globalThis);
