// ページの種類と、フォームの入力。定義は slide-types.json だけに置き、ここでは読み方と検証を扱う。画面には依存しない。
(function(root){
  "use strict";
  const defs=typeof module!=="undefined"?require('./slide-types.json'):root.SlideTypes;
  const {limits,partLimits}=defs,types=new Map(defs.types.map(t=>[t.id,t])),groups=new Map(defs.groups.map(g=>[g.id,g]));
  const find=id=>types.get(id)??null,group=id=>groups.get(id)??null;
  // 生成に使える種類。まだ作っていない種類は、定義があっても選べない。
  const ready=id=>find(id)?.ready?find(id):null;
  const isObject=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
  // 共通の項目は sharedFields から呼び、種類ごとの名前と選択肢で上書きする。
  const expand=f=>{
    const out=f.use?{...defs.sharedFields[f.use],...f}:f;
    return out.type==='rows'&&out.options?{...out,columns:out.columns.map(c=>c.type==='choice'&&!c.options.length?{...c,options:out.options}:c)}:out;
  };
  // フォームの3つの置き場所。layer と id で、保存場所が決まる。
  const layers=type=>[{layer:'common',fields:defs.common},{layer:'group',id:type.group,fields:group(type.group).fields},{layer:'content',id:type.id,fields:type.fields.map(expand)}];
  const label=id=>find(id)?.label??'この版では使えない種類';

  // ---- 値の読み取り ----
  const plain=text=>text.normalize('NFKC').replace(/[−▲△]/g,'-').trim();
  const isNumber=text=>/^[+-]?(\d+|\d{1,3}(,\d{3})+)(\.\d{1,6})?$/.test(plain(text))&&Math.abs(Number(plain(text).replace(/,/g,'')))<=partLimits.value;
  // 年、年月、年月日のどれかを、2027-04-01 の形にそろえる。読めなければ null。
  function parseDate(text){
    const m=/^(\d{4})(?:年|[-/.](?=\d)|$)(?:(\d{1,2})(?:月|[-/.](?=\d)|$)(?:(\d{1,2})日?)?)?$/.exec(plain(text).replace(/\s/g,''));
    if(!m)return null;
    const [y,mo,d]=[m[1],m[2],m[3]].map(v=>v===undefined?null:Number(v));
    if(mo!==null&&(mo<1||mo>12)||d!==null&&(d<1||d>new Date(Date.UTC(y,mo,0)).getUTCDate()))return null;
    return [m[1],...[mo,d].filter(v=>v!==null).map(v=>String(v).padStart(2,'0'))].join('-');
  }
  const showDate=value=>value.split('-').map((p,i)=>Number(p)+'年月日'[i]).join('');
  // 表計算ソフトからの貼り付け。引用符で囲んだセルの中の改行とタブを守る。
  function parseCells(text){
    const rows=[[]];let cell='',quoted=false;
    const s=text.replace(/\r\n?/g,'\n').replace(/\n$/,'');
    for(let i=0;i<s.length;i++){
      const c=s[i];
      if(quoted){if(c!=='"')cell+=c;else if(s[i+1]==='"'){cell+='"';i++}else quoted=false}
      else if(c==='"'&&cell==='')quoted=true;
      else if(c==='\t'||c==='\n'){rows.at(-1).push(cell);cell='';if(c==='\n')rows.push([])}
      else cell+=c;
    }
    rows.at(-1).push(cell);return rows;
  }
  // 表の大きさとセルの文字数の上限。グラフにできる項目と系列の数に合わせる。
  const gridLimits=field=>field.type==='numberTable'?{columns:partLimits.series+1,rows:field.rows??partLimits.categories,cell:partLimits.label,label:partLimits.label}
    :field.type==='table'?{columns:partLimits.columns,rows:partLimits.rows,cell:partLimits.cell,label:partLimits.label}:{columns:limits.columns,rows:limits.rows};
  const textLimit=type=>type==='longText'?limits.longText:limits.text;

  // 1つの値の誤り。正しければ null。at は、行などの場所。
  function problem(field,value,at=''){
    const wrong=text=>`「${field.label}」${at}${text}`;
    const string=max=>typeof value!=='string'?wrong('は文字列で指定してください。'):value.length>max?wrong(`は${max}文字までです。`):null;
    switch(field.type){
      case 'text':case 'longText':return string(textLimit(field.type));
      case 'choice':case 'image':return string(60);
      case 'boolean':return typeof value==='boolean'?null:wrong('は true か false にしてください。');
      case 'number':return string(60)??(isNumber(value)?null:wrong('は数値で入力してください。'));
      case 'date':return string(60)??(parseDate(value)===value?null:wrong('は「2027年4月」や「2027年4月1日」のように入力してください。'));
      case 'multi':return Array.isArray(value)&&value.length<=limits.rows&&value.every(v=>typeof v==='string'&&v.length<=limits.longText)?null:wrong('の形式が不正です。');
      case 'rows':{
        if(!Array.isArray(value)||!value.every(isObject))return wrong('の形式が不正です。');
        if(value.length>limits.rows)return wrong(`は${limits.rows}行までです。`);
        for(const [i,row] of value.entries())for(const c of field.columns)if(Object.hasOwn(row,c.key)){
          const bad=problem(c,row[c.key],'');if(bad)return wrong(`の${i+1}行目：${bad}`);
        }
        return null;
      }
      default:{
        const max=gridLimits(field);
        if(!isObject(value)||!Array.isArray(value.columns)||!Array.isArray(value.rows)||!value.columns.length||!value.columns.every(c=>typeof c==='string'))return wrong('の形式が不正です。');
        if(value.columns.length>max.columns)return wrong(`は${max.columns}列までです。`);
        if(value.rows.length>max.rows)return wrong(`は${max.rows}行までです。`);
        if(value.columns.some(c=>c.length>max.label))return wrong(`の見出しは${max.label}文字までです。`);
        for(const [i,row] of value.rows.entries()){
          if(!Array.isArray(row)||row.length!==value.columns.length||!row.every(c=>typeof c==='string'))return wrong(`の${i+1}行目は、列と同じ${value.columns.length}個の文字列にしてください。`);
          const long=row.findIndex(c=>c.length>max.cell);if(long>=0)return wrong(`の${i+1}行${long+1}列目は${max.cell}文字までです。`);
          const bad=field.type==='numberTable'?row.findIndex((c,j)=>j&&c.trim()&&!isNumber(c)):-1;
          if(bad>=0)return wrong(`の${i+1}行${bad+1}列目「${row[bad].slice(0,20)}」は数値ではありません。`);
        }
        return null;
      }
    }
  }
  // 空欄を省く。全部が空なら undefined。
  function trimmed(field,value){
    if(typeof value==='string')return value.trim()?value:undefined;
    if(field.type==='multi')return value?.length?value:undefined;
    if(field.type==='rows'){
      const rows=(value??[]).map(r=>Object.fromEntries(Object.entries(r).filter(([,v])=>typeof v!=='string'||v.trim()))).filter(r=>Object.keys(r).length);
      return rows.length?rows:undefined;
    }
    if(['table','numberTable'].includes(field.type)){
      if(!value)return undefined;
      const rows=value.rows.filter(r=>r.some(c=>c.trim()));
      return rows.length||value.columns.some(c=>c.trim())?{columns:value.columns,rows}:undefined;
    }
    return value;
  }

  // ---- 保存データ ----
  const idShape=/^[a-z][a-z0-9-]{0,40}\.[a-z0-9][a-z0-9-]{0,40}$/,keyShape=/^[A-Za-z][\w.-]{0,80}$/;
  // 知らない種類や項目も、形が正しければ残す。新しい版で開けば、また使えるため。
  function wellFormed(v,depth=0){
    if(v===null||['string','boolean'].includes(typeof v)||Number.isFinite(v))return true;
    if(depth>7||typeof v!=='object')return false;
    if(Array.isArray(v))return v.every(x=>wellFormed(x,depth+1));
    return Object.entries(v).every(([k,x])=>keyShape.test(k)&&wellFormed(x,depth+1));
  }
  function normalizePage(p,page){
    const out={};
    if(p?.slideType!==undefined){
      if(typeof p.slideType!=='string'||!idShape.test(p.slideType))throw new Error(page+'の種類（slideType）が不正です。');
      out.slideType=p.slideType;
    }
    if(p?.input===undefined)return out;
    const where=page+'のフォームの入力（input）',input=p.input;
    if(!isObject(input)||!wellFormed(input)||!Object.values(input).every(isObject)||!['group','content'].every(k=>Object.values(input[k]??{}).every(isObject)))throw new Error(where+'の形式が不正です。');
    if(JSON.stringify(input).length>limits.total)throw new Error(`${where}は、1ページに${limits.total/10000}万文字までです。`);
    const check=(fields,values)=>{for(const f of fields)if(Object.hasOwn(values??{},f.key)){const bad=problem(f,values[f.key]);if(bad)throw new Error(`${where}：${bad}`)}};
    check(defs.common,input.common);
    for(const [id,values] of Object.entries(input.group??{}))if(group(id))check(group(id).fields,values);
    for(const [id,values] of Object.entries(input.content??{}))if(find(id))check(find(id).fields.map(expand),values);
    const kept=JSON.parse(JSON.stringify(input));
    if(Object.values(kept).some(v=>Object.keys(v).length))out.input=kept;
    return out;
  }

  const stored=(input,{layer,id})=>(id?input?.[layer]?.[id]:input?.[layer])??{};
  // 今の種類で使う入力だけを、AIへ渡す形にする。number は、画像の ref をページの画像の番号に直す。
  function current(p,number=ref=>ref){
    const type=find(p.slideType),out={};if(!type)return out;
    const convert=(f,v)=>f.type==='image'?number(v):f.type==='rows'?v.map(r=>Object.fromEntries(Object.entries(r).map(([k,x])=>[k,f.columns.find(c=>c.key===k)?.type==='image'?number(x):x]))):v;
    for(const l of layers(type)){
      const values=stored(p.input,l);
      out[l.layer]=Object.fromEntries(l.fields.filter(f=>Object.hasOwn(values,f.key)).map(f=>[f.key,convert(f,values[f.key])]));
    }
    return out;
  }
  const hasInput=p=>{const c=current(p);return ['common','content'].some(k=>Object.keys(c[k]??{}).length)};
  // 今の種類では使わない入力。種類を戻すと、また使える。
  function unused(p){
    const type=find(p.slideType),list=(layer,now,name)=>Object.entries(p.input?.[layer]??{}).filter(([id,v])=>id!==now&&Object.keys(v).length).map(([id])=>({layer,id,label:name(id)}));
    return [...list('group',type?.group,id=>`${group(id)?.label??id}の設定`),...list('content',type?.id,id=>find(id)?.label??id)];
  }
  // フォームの値を、空欄を省いて今の入力に重ねる。知らない項目と、ほかの種類の入力は残す。
  function merge(input,type,values,removed=[]){
    const out=JSON.parse(JSON.stringify(input??{}));
    for(const l of layers(type)){
      const at={...stored(out,l)};
      for(const f of l.fields){const v=trimmed(f,values[l.layer][f.key]);if(v===undefined)delete at[f.key];else at[f.key]=v}
      if(l.id){out[l.layer]??={};out[l.layer][l.id]=at}else out[l.layer]=at;
    }
    for(const {layer,id} of removed)delete out[layer]?.[id];
    for(const layer of ['group','content'])for(const id of Object.keys(out[layer]??{}))if(!Object.keys(out[layer][id]).length)delete out[layer][id];
    for(const layer of Object.keys(out))if(!Object.keys(out[layer]).length)delete out[layer];
    return Object.keys(out).length?out:undefined;
  }

  // ---- 検索 ----
  const fold=s=>s.normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-0x60)).replace(/\s/g,'');
  const available=defs.types.filter(t=>t.ready);
  function search(text){
    const word=fold(text);if(!word)return available;
    return available.filter(t=>[t.label,...t.aliases,group(t.group).label].some(s=>fold(s).includes(word)));
  }
  const exports={defs,limits,find,ready,group,groups:defs.groups,available,layers,label,isNumber,parseDate,showDate,parseCells,gridLimits,textLimit,problem,trimmed,normalizePage,stored,current,hasInput,unused,merge,search};
  if(typeof module!=="undefined")module.exports=exports;else root.PdfTypes=exports;
})(globalThis);
