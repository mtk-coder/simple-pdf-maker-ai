// 比較画面に出す、設定の変更案の一覧。何を、何から何へ変えるかと、影響するページを示す。
(function(root){
  "use strict";
  const make=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e};
  const swatch=color=>{const e=make('span','swatch');e.style.background=color;e.setAttribute('aria-hidden','true');return e};
  function line(l){
    const li=make('li'),value=(text,color)=>{const e=make('span','value');if(color)e.append(swatch(color));e.append(text);return e};
    li.append(make('strong','',(l.block?l.block+' の':'')+l.label),'：');
    if(l.from)li.append(value(l.from,l.colors?.[0]),' → ');
    li.append(value(l.to,l.colors?.[1]));
    if(l.later)li.append(make('small','',l.page||l.label!=='ページの種類'?'（次のAI生成・修正で紙面に反映）':''));
    if(l.quote)li.append(make('small','quote',`指示「${l.quote}」`));
    return li;
  }
  // result は settings.js の apply の結果。shown は今見ている、変更後のページの番号。open(i) で、そのページの見本に移る。
  function render(box,{result,unable,shown,open,notes=[]}){
    const {lines,failed,affected,removed,doc}=result,out=[],groups=new Map();
    for(const l of lines)groups.set(l.page,[...(groups.get(l.page)??[]),l]);
    if(lines.length)out.push(make('strong','plan-title','変える設定'));
    for(const [page,list] of [...groups].sort((a,b)=>a[0]-b[0])){
      const ul=make('ul');ul.append(...list.map(line));
      out.push(make('p','plan-scope',page?`${page}ページ目だけ`:list.every(l=>/^ページの(追加|複製)/.test(l.label))?'ページ':'資料全体（固定したページを除く全ページ）'),ul);
    }
    if(lines.length){
      const row=make('div','line plan-pages');row.setAttribute('role','group');row.setAttribute('aria-label','変更後のページの見本');
      row.append(make('span','','見本を見る：'),...doc.pages.map((p,i)=>{
        const b=make('button','',`${i+1}${affected.includes(i)?'':'（変更なし）'}`);b.type='button';b.title=p.title+(p.locked?'（固定）':'');b.setAttribute('aria-label',`変更後の${i+1}ページ目「${p.title}」を見る${affected.includes(i)?'':'（変更なし）'}`);
        b.setAttribute('aria-pressed',String(i===shown));b.dataset.affected=String(affected.includes(i));b.onclick=()=>open(i);return b;
      }));
      out.push(make('p','plan-scope',affected.length||removed.length?`影響するページ：${[...affected.map(i=>i+1)].join('、')||'なし'}${removed.length?`（消すページ：今の${removed.map(i=>i+1).join('、')}ページ目）`:''}`:'影響するページ：なし'),row);
    }
    const cannot=[...unable.map(u=>[u.what,u.reason].filter(Boolean).join(' — ')),...failed.map(f=>`${f.what} — ${f.reason}変えませんでした`)];
    if(cannot.length){const ul=make('ul');ul.append(...cannot.map(t=>make('li','',t)));out.push(make('strong','','変えられなかった指示'),ul)}
    out.push(...notes.map(t=>make('p','plan-warn',t)));
    box.hidden=!out.length;box.replaceChildren(...out);
  }
  root.PdfSettingsPanel={render};
})(globalThis);
