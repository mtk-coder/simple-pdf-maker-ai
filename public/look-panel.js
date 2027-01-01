// 右パネルの、ブロックごとの設定の欄。項目は block-settings.json の一覧から作る。よく使うものだけを先に出し、残りは折りたたむ。
(function(root){
  "use strict";
  const L=root.PdfLook,make=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e};
  const GROUPS={text:'文字の詳しい設定',effect:'線・影・透明度',image:'画像の見せ方',place:'大きさ・反転・固定'};
  const SHADOWS={0:'なし',20:'弱い',35:'ふつう',55:'強い'},open=new Set();
  // 揃えと整列のボタンの絵。数字は線の始まり、高さ、長さ。
  const ICONS={left:[[2,3,12],[2,7,7],[2,11,10]],center:[[2,3,12],[4.5,7,7],[3,11,10]],right:[[2,3,12],[7,7,7],[4,11,10]],justify:[[2,3,12],[2,7,12],[2,11,12]]};
  function icon(key){
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 16 14');svg.setAttribute('aria-hidden','true');
    for(const [x,y,w] of ICONS[key]){const p=document.createElementNS(ns,'path');p.setAttribute('d',`M${x} ${y}h${w}`);svg.append(p)}
    return svg;
  }
  // blocks は選んだ完成物。apply(key,value) で1項目を変える。value が undefined なら外す。
  function render(box,blocks,{apply,reset,scale,fonts,colors,middle}){
    const common=key=>{const all=blocks.map(b=>L.get(b,key));return all.every(v=>v===all[0])?{value:all[0]}:{mixed:true}};
    const can=key=>blocks.every(b=>L.supports(b,key));
    const fallback=f=>f.default==='theme'?'テーマに合わせる':f.kind==='choice'&&f.options[f.default]?`指定なし（${f.options[f.default]}）`:'指定なし';
    function control(f){
      const {value,mixed}=common(f.key),label=make('label'),send=v=>apply(f.key,v);let el;label.append(f.key==='borderStyle'&&blocks.every(b=>b.type==='ink')?'線の種類':f.label);
      if(f.kind==='flag'){
        el=make('input');el.type='checkbox';el.checked=value===true;el.indeterminate=Boolean(mixed);el.addEventListener('change',()=>send(el.checked||undefined));label.prepend(el);
      }else if(f.kind==='choice'||f.kind==='font'){
        el=make('select');const options=f.kind==='font'?Object.entries(fonts).filter(([k])=>k!=='original').map(([k,o])=>[k,o.label]):Object.entries(f.options);
        el.append(...(mixed?[new Option('（混在）','?')]:[]),new Option(f.key==='fit'?'枠に合わせて伸ばす':fallback(f),''),...options.map(([k,t])=>new Option(t,k)));el.value=mixed?'?':value??'';
        el.addEventListener('change',()=>{if(el.value!=='?')send(el.value||undefined)});label.append(el);
      }else if(f.kind==='color'){
        const b=blocks[0],drop=make('button','','戻す');el=make('input');el.type='color';el.value=L.borderColor(b,colors);el.addEventListener('change',()=>send(el.value));
        drop.type='button';drop.setAttribute('aria-label',f.label+'をテーマの色に戻す');drop.disabled=!mixed&&value===undefined;drop.onclick=e=>{e.preventDefault();send()};label.className='color-row';label.append(el,drop);
      }else{
        el=make('input');el.type='number';Object.assign(el,{min:f.min,max:f.max,step:f.step,value:value??'',placeholder:mixed?'混在':f.default==='theme'?'テーマ':String(f.default)});
        el.addEventListener('change',()=>{const n=el.value.trim();if(n===''&&el.validity.badInput){el.value=value??'';return}send(n===''?undefined:Number(n))});label.append(el);
      }
      el.dataset.setting=f.key;return label;
    }
    const field=key=>control(L.fields[key]),quick=make('div','look-quick');
    if(can('align')){
      const row=make('div','look-align'),{value}=common('align');row.setAttribute('role','group');row.setAttribute('aria-label',L.fields.align.label);
      for(const [k,text] of Object.entries(L.fields.align.options)){
        const b=make('button');b.type='button';b.title=text+(k==='justify'?'をそろえる':'にそろえる');b.setAttribute('aria-label','文字を'+b.title);b.setAttribute('aria-pressed',String(value===k));b.dataset.setting='align-'+k;b.append(icon(k));b.onclick=()=>apply('align',value===k?undefined:k);row.append(b);
      }
      quick.append(row);
    }
    if(can('fit'))quick.append(field('fit'));
    const pair=make('div','duo');
    if(can('stroke'))pair.append(field('stroke'));
    if(can('corner'))pair.append(field('corner'));
    if(can('shadow')){
      const {value,mixed}=common('shadow'),label=make('label','','影'),el=make('select'),known=value===undefined||Object.hasOwn(SHADOWS,value);
      el.append(...(mixed?[new Option('（混在）','?')]:[]),new Option(blocks.every(b=>b.type==='ink')?'指定なし':'テーマに合わせる',''),...Object.entries(SHADOWS).map(([k,t])=>new Option(t,k)),...(known?[]:[new Option(`調整済み（${value}％）`,value)]));
      el.value=mixed?'?':value??'';el.dataset.setting='shadow-preset';el.addEventListener('change',()=>{if(el.value!=='?')apply('shadow',el.value===''?undefined:Number(el.value))});label.append(el);pair.append(label);
    }
    if(pair.children.length)quick.append(pair);
    if(quick.children.length)box.append(quick);
    middle?.();
    const shown=new Set(['align','fit','stroke','corner','angle']);
    for(const [group,title] of Object.entries(GROUPS)){
      // 1つだけ選んだときの枠線の色は、ほかの色と一緒に「色」の欄に出す。
      const list=L.settings.filter(f=>f.group===group&&!shown.has(f.key)&&can(f.key)&&(f.key!=='borderColor'||blocks.length>1));
      // 細かい項目は、本体を設定したときだけ出す。
      const rows=list.filter(f=>!f.needs||f.needs==='border'||blocks.every(b=>L.get(b,f.needs))).map(control);
      if(group==='place'&&scale){
        const label=make('label','','拡大・縮小（％）'),el=make('input');Object.assign(el,{type:'number',min:10,max:1000,step:5,value:100});el.dataset.setting='scale';
        el.addEventListener('change',()=>{const n=Number(el.value);if(el.value.trim()&&n>=10&&n<=1000&&n!==100)scale(n/100);else el.value=100});label.append(el);rows.unshift(label);
      }
      if(!rows.length)continue;
      const more=make('details','look-more');more.open=open.has(group);const head=make('summary','',group==='text'&&blocks.every(b=>b.type==='part')?'内側の余白':title),used=list.filter(f=>blocks.some(b=>L.get(b,f.key)!==undefined)).length;
      if(used)head.append(make('span','now',`${used}つ設定中`));more.append(head,...rows);
      more.addEventListener('toggle',()=>more.open?open.add(group):open.delete(group));box.append(more);
    }
    const back=make('button','full','見た目をテーマに戻す');back.type='button';back.dataset.setting='reset';back.title='揃え、書体、角、影、枠線、透明度など、このブロックだけの見た目を外します。位置、大きさ、角度は変わりません。';
    back.disabled=!blocks.some(b=>b.look);back.onclick=reset;box.append(back);
  }
  root.PdfLookPanel={render};
})(globalThis);
