// ページの種類の選択画面と、内容の入力フォーム。どちらも slide-types.json の定義から作り、種類ごとの画面は書かない。
(function(root){
  "use strict";
  const T=root.PdfTypes,$=id=>document.getElementById(id),SVG='http://www.w3.org/2000/svg';
  const make=(tag,props={},...children)=>{const e=document.createElement(tag);Object.assign(e,props);e.append(...children);return e};
  const button=(text,onclick,props={})=>make('button',{type:'button',textContent:text,onclick,...props});

  // 開いて、閉じるまで待つ。Escは取り消し。
  function open(dialog,build){
    return new Promise(done=>{
      // close の知らせは遅れて届くことがあり、すぐ開き直すと新しい中身を消してしまう。閉じた時点で片付ける。
      const finish=value=>{
        if(!stop)return;
        stop.abort();stop=null;if(dialog.open)dialog.close();dialog.replaceChildren();done(value);
      };
      let stop=new AbortController();
      const {signal}=stop;
      dialog.addEventListener('cancel',e=>{if(e.target===dialog){e.preventDefault();finish(undefined)}},{signal});
      dialog.addEventListener('close',()=>{if(!dialog.open)finish(undefined)},{signal});
      dialog.replaceChildren();build(finish);
      dialog.showModal();
      dialog.querySelector('[data-first]')?.focus();
    });
  }

  // ---- 選択画面 ----
  // 見本図。80×44の枠に、定義の四角を並べる。文字列で始まるものは線で、3つ目が true なら塗る。
  // colors は、そのページの配色（3色と、そこから導いた色）。渡すと、見本図も同じ色で描く。
  function sketch(type,colors){
    const svg=document.createElementNS(SVG,'svg');svg.setAttribute('class','type-sketch');
    if(colors)for(const [k,v] of [['main',colors.accent],['pale',colors.line??colors.muted],['base',colors.bg]])svg.style.setProperty('--sketch-'+k,v);
    svg.setAttribute('viewBox','0 0 80 44');svg.setAttribute('aria-hidden','true');
    for(const [x,y,width,height,tone] of type.sketch??[]){
      if(typeof x==='string'){
        const line=document.createElementNS(SVG,'path');line.setAttribute('d',x);line.setAttribute('class',(width?'tone':'stroke')+y);if(height)line.setAttribute('stroke-width',height);svg.append(line);continue;
      }
      const r=document.createElementNS(SVG,'rect');
      for(const [k,v] of Object.entries({x,y,width,height,rx:Math.min(1.5,width/2,height/2),class:'tone'+tone}))r.setAttribute(k,v);
      svg.append(r);
    }
    return svg;
  }
  // 選んだ種類のID、「AIに任せる」なら null、取り消しなら undefined を返す。isNew は、これから作るページの種類を選ぶとき。
  function pick({current,used,colors,isNew=false}){
    const dialog=$('typePicker');
    return open(dialog,close=>{
      const groups=T.groups.filter(g=>T.available.some(t=>t.group===g.id)),inUse=T.available.filter(t=>used.includes(t.id));
      const views=[...(inUse.length?[{id:'used',label:'この資料で使用中',types:inUse}]:[]),...groups.map(g=>({id:g.id,label:g.label,types:T.available.filter(t=>t.group===g.id)}))];
      let view=views.find(v=>v.id===T.find(current)?.group)??views.find(v=>v.id!=='used');
      const search=make('input',{type:'search',placeholder:'名前、読み、別名で探す（例: 比べる）'}),side=make('div',{className:'picker-groups'}),grid=make('div',{className:'picker-types'}),about=make('div',{className:'picker-about'}),foot=make('p',{className:'hint'});
      search.setAttribute('aria-label','種類を探す');grid.setAttribute('role','group');
      const needs=t=>[t.numbers==='required'?'数値が必要です。「内容を入力」の表か、ページ上の指示で渡します。':'',t.assets==='required'?'画像が必要です。「＋ 画像」か、「内容を入力」で追加します。':''].join('');
      // 見ているカードの種類を、右側に大きく出す。
      const explain=t=>{foot.textContent=needs(t)||'数値や画像がなくても作れます。';about.replaceChildren(sketch(t,colors),make('strong',{textContent:t.label}),make('p',{textContent:t.description}),foot)};
      function draw(){
        const word=search.value.trim(),types=word?T.search(word):view.types;
        side.replaceChildren(...views.map(v=>{
          const b=button('',()=>{search.value='';view=v;draw();side.querySelector('[aria-pressed=true]').focus()});b.append(v.label,make('span',{className:'count',textContent:v.types.length}));b.setAttribute('aria-pressed',String(!word&&v===view));return b;
        }));
        grid.setAttribute('aria-label',word?'検索の結果':view.label);
        grid.replaceChildren(...types.map((t,i)=>{
          const b=button('',()=>close(t.id),{className:'picker-type',onfocus:()=>explain(t),onmouseenter:()=>explain(t)});
          b.dataset.type=t.id;b.tabIndex=i?-1:0;if(t.id===current)b.setAttribute('aria-current','true');
          b.append(sketch(t,colors),make('strong',{textContent:t.label}),make('span',{className:'sr',textContent:t.description}));return b;
        }));
        if(types.length)explain(types.find(t=>t.id===current)??types[0]);
        else{grid.append(make('p',{textContent:'見つかりません。別の言葉で探すか、左から選んでください。'}));about.replaceChildren()}
      }
      function move(items,to){if(!items[to])return;items.forEach((b,i)=>{b.tabIndex=i===to?0:-1});items[to].focus()}
      grid.addEventListener('keydown',e=>{
        const items=[...grid.querySelectorAll('button')],i=items.indexOf(document.activeElement);if(i<0)return;
        const columns=items.filter(b=>b.offsetTop===items[0].offsetTop).length;
        const to={ArrowRight:i+1,ArrowLeft:i-1,ArrowDown:i+columns,ArrowUp:i-columns,Home:0,End:items.length-1}[e.key];
        if(to===undefined)return;
        e.preventDefault();if(e.key==='ArrowUp'&&to<0)search.focus();else move(items,to);
      });
      side.addEventListener('keydown',e=>{
        const items=[...side.children],i=items.indexOf(document.activeElement);
        if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();items[i+(e.key==='ArrowDown'?1:-1)]?.focus()}
        if(e.key==='ArrowRight'){e.preventDefault();grid.querySelector('button')?.focus()}
      });
      search.addEventListener('input',draw);
      search.addEventListener('keydown',e=>{
        if(e.isComposing)return;
        if(e.key==='ArrowDown'){e.preventDefault();grid.querySelector('button')?.focus()}
        if(e.key==='Enter'&&search.value.trim()){e.preventDefault();grid.querySelector('button')?.click()}
        // 検索欄のEscは、ブラウザーが文字を消すだけで終わることがあるので、画面を閉じる。
        if(e.key==='Escape'){e.preventDefault();close(undefined)}
      });
      const auto=button('AIに任せる（種類を選ばない）',()=>close(null),{className:'picker-auto'});if(!isNew)auto.setAttribute('aria-current',String(!current));
      search.dataset.first='';draw();
      dialog.append(make('div',{className:'dialog-head'},make('h2',{id:'pickerTitle',textContent:isNew?'新しいページの種類を選ぶ':'このページの種類を選ぶ'}),search,button(isNew?'やめる':'閉じる',()=>close(undefined))),
        make('div',{className:'line picker-lead'},auto,make('span',{className:'hint',textContent:isNew?'迷ったら、こちらを選べます。種類も内容も、後から変えられます。':'種類を変えても、今の紙面と入力は消えません。'})),make('div',{className:'picker-body'},side,grid,about));
    });
  }

  // ---- フォーム ----
  // 保存するなら {input, added, refs}、取り消しなら undefined を返す。入力した画像の追加も、保存するまで資料に入れない。
  // added は、書きかけから開き直すときの、まだ資料に入れていない画像。
  let writing=null;
  function fill({page,theme,given={},images,readImage,room,added:restored,isNew=false}){
    const dialog=$('typeForm'),type=T.find(page.slideType);
    return open(dialog,close=>{
      const added=(restored??[]).map(b=>({block:b,ref:b.ref})),pool=[...images.map(b=>({block:b,ref:b.ref??null})),...added],removed=[],watchers=new Map(),editors={},imageViews=[];
      const message=make('p',{className:'form-error'});message.setAttribute('role','alert');
      const fail=(text,el)=>{message.textContent=text;el?.focus();return false};
      const refOf=item=>item.ref??='img-'+(globalThis.crypto?.randomUUID?.()??Math.random().toString(36).slice(2)).slice(0,13);

      // 1行の入力欄。get は保存する値、el は誤りがあったときに移る場所。
      function single(field,value){
        if(field.type==='choice'||field.type==='boolean'){
          const el=make('select'),options=field.type==='boolean'?[{id:'true',label:'はい'},{id:'false',label:'いいえ'}]:field.options;
          el.append(make('option',{value:'',textContent:given[field.theme]?`テーマに合わせる（${given[field.theme]}）`:'AIに任せる'}),...options.map(o=>make('option',{value:o.id,textContent:o.label})));
          // この版にない選択肢は、選び直すまで残す。
          const known=value===undefined||options.some(o=>o.id===String(value));
          if(!known)el.append(make('option',{value:'?',textContent:'この版では使えない値'}));
          el.value=known?String(value??''):'?';
          return {el,get:()=>el.value==='?'?value:el.value===''?undefined:field.type==='boolean'?el.value==='true':el.value};
        }
        const el=make(field.type==='longText'?'textarea':'input',{maxLength:field.type==='longText'||field.type==='text'?T.textLimit(field.type):60});
        if(el.tagName==='INPUT')el.type='text';else el.rows=3;
        if(given[field.theme])el.placeholder=`テーマ: ${given[field.theme]}`;
        if(field.type==='number')el.inputMode='decimal';
        if(field.type==='date')el.placeholder='2027年4月1日';
        el.value=field.type==='date'&&value?T.showDate(value):value??'';
        return {el,get:()=>!el.value.trim()?undefined:field.type==='date'?T.parseDate(el.value)??el.value:el.value};
      }
      function imageSelect(value){
        const el=make('select');let now=value;
        const draw=()=>{
          el.replaceChildren(make('option',{value:'',textContent:'なし'}),...pool.map((p,i)=>make('option',{value:String(i),textContent:`画像 ${i+1}`})));
          if(now&&!pool.some(p=>p.ref===now))el.append(make('option',{value:'?',textContent:'画像が見つかりません'}));
          const i=pool.findIndex(p=>p.ref&&p.ref===now);el.value=i>=0?String(i):now?'?':'';
        };
        el.addEventListener('change',()=>{now=el.value===''?undefined:el.value==='?'?value:refOf(pool[el.value])});imageViews.push(draw);draw();
        return {el,get:()=>now};
      }
      function imageField(field,value){
        const box=make('div',{className:'image-choice'});let now=value;
        box.setAttribute('role','radiogroup');box.setAttribute('aria-label',field.label);
        const name='image-'+field.key,draw=()=>{
          const option=(text,item,src)=>{
            const input=make('input',{type:'radio',name,checked:item?Boolean(item.ref)&&item.ref===now:!now,onchange:()=>{now=item?refOf(item):undefined;draw();box.querySelector(':checked')?.focus()}}),label=make('label',{},input);
            if(src)label.append(make('img',{src,alt:''}));label.append(text);return label;
          };
          const file=make('input',{type:'file',accept:'image/png,image/jpeg,image/gif,image/webp',onchange:async()=>{
            const f=file.files[0];if(!f)return;
            if(added.length>=room){fail('1ページのブロックの上限に達しているため、画像を追加できません。');return}
            try{const block=await readImage(f),item={block,ref:null};pool.push(item);added.push(item);now=refOf(item);fail('');imageViews.forEach(v=>v())}
            catch(error){fail(error instanceof Error&&error.name==='Error'?error.message:'画像を読み込めませんでした。')}
          }});
          box.replaceChildren(option('選ばない',null),...pool.map((p,i)=>option(`画像 ${i+1}`,p,p.block.src)),make('label',{className:'btn'},'＋ 画像を追加',file));
          if(now&&!pool.some(p=>p.ref===now))box.append(make('span',{className:'form-error',textContent:'画像が見つかりません。選び直してください。'}));
        };
        imageViews.push(draw);draw();return {el:box,get:()=>now};
      }
      // 表と、決まった列を持つ行。貼り付けは、全部が正しいときだけ入れる。
      function gridField(field,value,changed){
        const fixed=field.type==='rows',max=T.gridLimits(field),box=make('div',{className:'grid'});
        const blankRow=n=>Array(n).fill('');
        let columns=fixed?field.columns:(value?.columns??(field.type==='numberTable'?['分類','']:['','',''])).slice();
        // 決まった列の値は、もとの行に残した知らない項目ごと持つ。
        let rows=fixed?(value??[]).map(r=>({extra:r,cells:field.columns.map(c=>r[c.key])})):(value?.rows??[]).map(r=>({cells:r.slice()}));
        const empty=()=>fixed?{extra:{},cells:Array(columns.length).fill(undefined)}:{cells:blankRow(columns.length)};
        while(rows.length<3)rows.push(empty());
        let controls=[];
        const sync=()=>controls.forEach((line,i)=>line.forEach((c,j)=>rows[i].cells[j]=c.get()));
        const redraw=(f,at)=>{sync();f();draw();changed();if(at)box.querySelectorAll('tbody tr')[at[0]]?.querySelectorAll('input,textarea,select')[at[1]]?.focus()};
        const name=j=>fixed?columns[j].label:columns[j]||`${j+1}列目`;
        function paste(e,row,column){
          const text=e.clipboardData?.getData('text/plain')??'';if(!/[\t\n\r]/.test(text))return;
          e.preventDefault();sync();
          const cells=T.parseCells(text),wide=Math.max(...cells.map(r=>r.length)),head=row<0?cells.shift():null,from=Math.max(0,row);
          const width=column+wide,height=from+cells.length;
          if(width>(fixed?columns.length:max.columns)){fail(`貼り付けを止めました。「${field.label}」は${fixed?columns.length:max.columns}列までです（貼り付けると${width}列）。`);return}
          if(height>max.rows){fail(`貼り付けを止めました。「${field.label}」は${max.rows}行までです（貼り付けると${height}行）。`);return}
          if(head?.some(c=>c.length>max.label)){fail(`貼り付けを止めました。見出しは${max.label}文字までです。`);return}
          const values=[];
          for(const [i,line] of cells.entries())for(const [j,raw] of line.entries()){
            const at=`${from+i+1}行${column+j+1}列目`,c=fixed?columns[column+j]:null;let v=raw.trim();
            if(c&&v){
              if(c.type==='image'){fail(`貼り付けを止めました。${at}は画像の欄です。`);return}
              if(c.type==='choice')v=c.options.find(o=>o.label===v)?.id;
              else if(c.type==='boolean')v={はい:true,いいえ:false}[v];
              else if(c.type==='date')v=T.parseDate(v)??undefined;
              if(v===undefined){fail(`貼り付けを止めました。${at}「${raw.slice(0,20)}」は「${c.label}」として読めません。`);return}
              const bad=T.problem(c,v);if(bad){fail(`貼り付けを止めました。${at}：${bad}`);return}
            }else if(!c){
              if(v.length>max.cell){fail(`貼り付けを止めました。${at}は${max.cell}文字までです。`);return}
              if(field.type==='numberTable'&&column+j>0&&v&&!T.isNumber(v)){fail(`貼り付けを止めました。${at}「${v.slice(0,20)}」は数値ではありません。見出しは、見出しの欄に貼り付けてください。`);return}
            }
            values.push([from+i,column+j,c&&!v&&v!==false?undefined:v]);
          }
          while(!fixed&&columns.length<width){columns.push('');for(const r of rows)r.cells.push('')}
          while(rows.length<height)rows.push(empty());
          head?.forEach((h,j)=>columns[column+j]=h.trim());
          for(const [i,j,v] of values)rows[i].cells[j]=v;
          fail('');draw();changed();
        }
        function draw(){
          const head=make('tr'),body=make('tbody');
          columns.forEach((c,j)=>{
            const th=make('th',{scope:'col'});
            if(fixed)th.textContent=c.label;
            else{
              const el=make('input',{type:'text',value:c,maxLength:max.label,placeholder:field.type==='numberTable'?(j?'系列の名前':'分類'):`${j+1}列目の見出し`,oninput:()=>{columns[j]=el.value;changed()},onpaste:e=>paste(e,-1,j)});
              el.setAttribute('aria-label',`${j+1}列目の見出し`);th.append(el);
              if(columns.length>(field.type==='numberTable'?2:1)){const del=button('×',()=>redraw(()=>{columns.splice(j,1);for(const r of rows)r.cells.splice(j,1)}));del.setAttribute('aria-label',`${name(j)}の列を消す`);th.append(del)}
            }
            head.append(th);
          });
          head.append(make('td'));
          controls=rows.map((r,i)=>{
            const tr=make('tr'),line=r.cells.map((v,j)=>{
              const c=fixed?columns[j]:{type:'text'},control=c.type==='image'?imageSelect(v):single(c,v);
              if(!fixed){control.el.maxLength=max.cell;control.get=()=>control.el.value}
              if(field.type==='numberTable'&&j)control.el.inputMode='decimal';
              if(control.el.tagName==='TEXTAREA')control.el.rows=2;
              control.el.setAttribute('aria-label',`${i+1}行目 ${name(j)}`);control.el.addEventListener('input',()=>{sync();changed()});control.el.addEventListener('paste',e=>paste(e,i,j));
              tr.append(make('td',{},control.el));return control;
            });
            const del=button('×',()=>redraw(()=>{rows.splice(i,1);if(!rows.length)rows.push(empty())}));del.setAttribute('aria-label',`${i+1}行目を消す`);tr.append(make('td',{},del));
            body.append(tr);return line;
          });
          const addRow=button('＋ 行',()=>redraw(()=>rows.push(empty()),[rows.length,0]),{disabled:rows.length>=max.rows}),tools=make('div',{className:'line'},addRow);
          if(!fixed)tools.append(button('＋ 列',()=>redraw(()=>{columns.push('');for(const r of rows)r.cells.push('')}),{disabled:columns.length>=max.columns}));
          tools.append(make('span',{className:'hint',textContent:'表計算ソフトからコピーした範囲を、そのまま貼り付けられます。'}));
          box.replaceChildren(make('table',{},make('thead',{},head),body),tools);
        }
        draw();
        const get=()=>{
          sync();
          if(!fixed)return {columns:columns.slice(),rows:rows.map(r=>r.cells.slice())};
          return rows.map(r=>{const out={...r.extra};columns.forEach((c,j)=>{if(r.cells[j]===undefined)delete out[c.key];else out[c.key]=r.cells[j]});return out});
        };
        return {el:box,get};
      }
      // 同じフォームの表の、列の見出しか1列目の名前から選ぶ。
      function multiField(field,value,source){
        const box=make('div',{className:'checks'}),chosen=new Set(value??[]);
        const names=()=>{const v=source?.get();if(!v)return [];return [...new Set((field.from.axis==='columns'?v.columns??[]:v.rows?v.rows.map(r=>r[0]):[]).map(s=>s.trim()).filter(Boolean))]};
        const draw=()=>{
          const list=names();
          box.replaceChildren(...list.map(n=>make('label',{},make('input',{type:'checkbox',checked:chosen.has(n),onchange:e=>{if(e.target.checked)chosen.add(n);else chosen.delete(n)}}),n)));
          if(!list.length)box.append(make('span',{className:'hint',textContent:'上の表に入力すると、ここで選べます。'}));
        };
        draw();return {el:box,draw,get:()=>names().filter(n=>chosen.has(n))};
      }

      function section(title,hint,list){
        const box=make('section',{},make('h3',{textContent:title}));if(hint)box.append(make('p',{className:'hint',textContent:hint}));
        for(const {field,layer,value} of list){
          const id=`${layer}.${field.key}`,notify=()=>{for(const m of watchers.get(`${layer}.${field.key}`)??[])m.draw()};
          const grid=['rows','table','numberTable'].includes(field.type),group=grid||['multi','image'].includes(field.type);
          const control=field.type==='multi'?multiField(field,value,editors[`${layer}.${field.from.field}`]):field.type==='image'?imageField(field,value):grid?gridField(field,value,notify):single(field,value);
          if(field.type==='multi'){const from=`${layer}.${field.from.field}`;watchers.set(from,[...(watchers.get(from)??[]),control])}
          editors[id]={...control,field,layer};
          const caption=make('span',{className:'field-name',textContent:field.label});
          if(field.required)caption.append(make('small',{textContent:'必要'}));
          const row=make(group?'div':'label',{className:'field'},caption);row.dataset.field=id;
          if(field.hint)row.append(make('span',{className:'hint',textContent:field.hint}));
          if(group&&!control.el.hasAttribute('role')){control.el.setAttribute('role','group');control.el.setAttribute('aria-label',field.label)}
          row.append(control.el);box.append(row);
        }
        return box;
      }
      const [common,group,content]=T.layers(type).map(l=>{const values=T.stored(page.input,l);return l.fields.map(field=>({field,layer:l.layer,value:values[field.key]}))});
      const old=T.unused(page),rest=make('section',{},make('h3',{textContent:'使っていない入力'}),make('p',{className:'hint',textContent:'前に選んだ種類の入力です。その種類に戻すと、また使えます。'}));
      for(const item of old){const row=make('div',{className:'line'},item.label,button('消す',()=>{removed.push(item);row.remove();if(removed.length===old.length)rest.hidden=true}));rest.append(row)}

      function save(){
        const values={common:{},group:{},content:{}};
        for(const e of Object.values(editors)){
          const value=T.trimmed(e.field,e.get()),bad=value===undefined?null:T.problem(e.field,value);
          if(bad)return fail(bad,e.el.matches('input,textarea,select')?e.el:wrongCell(e)??e.el.querySelector('input,textarea,select'));
          values[e.layer][e.field.key]=value;
        }
        const input=T.merge(page.input,type,values,removed);
        if(JSON.stringify(input??{}).length>T.limits.total)return fail(`1ページの入力は、合わせて${T.limits.total/10000}万文字までです。短くするか、使っていない入力を消してください。`);
        const used=JSON.stringify(input??{}),refs=pool.filter(p=>p.ref&&used.includes(`"${p.ref}"`)&&p.block.ref!==p.ref&&!added.includes(p)).map(p=>[p.block,p.ref]);
        close({input,added:added.map(p=>({...p.block,ref:p.ref})),refs});
      }
      const wrongCell=e=>[...e.el.querySelectorAll('tbody input')].find(el=>e.field.type==='numberTable'&&el.closest('td').cellIndex&&el.value.trim()&&!T.isNumber(el.value));

      const themeBox=make('section',{},make('h3',{textContent:'1. テーマ設定（全ページ共通）'}),make('p',{textContent:theme,className:'theme-now'}),make('p',{className:'hint',textContent:'画面の上の「設定」で変えます。下の欄に値を入れると、このページだけ、その値を優先します。'}));
      const body=make('div',{className:'form-body'},themeBox,section(`2. グループの設定（${T.group(type.group).label}）`,'同じグループの種類に変えても残ります。',group),
        section(`3. 内容（${type.label}）`,'空欄はAIに任せます。数値と事実は作らせず、足りなければ知らせます。',[...common,...content]));
      if(old.length)body.append(rest);
      const form=make('form',{noValidate:true,onsubmit:e=>{e.preventDefault();save()}},make('div',{className:'dialog-head'},make('h2',{id:'formTitle',textContent:`内容を入力：${type.label}`}),button(isNew?'あとで入力する':'取り消す',()=>close(undefined)),make('button',{type:'submit',className:'primary',textContent:'入力を保存'})),message,...(isNew?[make('p',{className:'form-lead',textContent:'入力は空のままでもかまいません。種類と内容は、右側の「AIに頼む」で、いつでも変えられます。'})]:[]),body);
      // 1行の欄のEnterで、書きかけのまま保存されないようにする。
      form.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('input:not([type=submit])'))e.preventDefault()});
      (body.querySelector('section:nth-of-type(3) input,section:nth-of-type(3) textarea')??form).dataset.first='';
      dialog.append(form);
      // 保存する前の値。誤りがあってもそのまま残し、開いてから変えていなければ null。
      const now=()=>{const values={common:{},group:{},content:{}};for(const e of Object.values(editors))values[e.layer][e.field.key]=e.get();return T.merge(page.input,type,values,removed)};
      const first=JSON.stringify(now());
      writing=()=>{const input=now();return restored||added.length||JSON.stringify(input)!==first?{input,added:added.map(p=>({...p.block,ref:refOf(p)}))}:null};
    }).finally(()=>{writing=null});
  }
  root.PdfTypeDialogs={open,make,button,pick,fill,sketch,draft:()=>writing?.()??null};
})(globalThis);
