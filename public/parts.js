// 表とグラフの部品。元データを検証し、長さ、目盛り、合計を計算して描く。描いた結果は保存しない（docs/05-slide-types.md）。
(function(root){
  "use strict";
  const D=typeof module!=="undefined"?require('./design.js'):root.PdfDesign,T=typeof module!=="undefined"?require('./theme.js'):root.PdfTheme;
  const limits=Object.freeze((typeof module!=="undefined"?require('./slide-types.json'):root.SlideTypes).partLimits);
  const labels={table:'表',chart:'グラフ'};
  // アプリが添える言葉。英語で作った部品だけを英語にする。
  const words=data=>data.lang==='en'?{unit:'Unit',source:'Source',total:'Total'}:{unit:'単位',source:'出典',total:'合計'};
  const lineOf=size=>Math.ceil(size*1.4);

  // ---- 検証 ----
  const isObject=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
  function string(v,name,max,where,required=false){
    if(v===undefined&&!required)return '';
    if(typeof v!=='string')throw new Error(where+name+'は文字列で指定してください。');
    if(required&&!v.trim())throw new Error(where+name+'がありません。');
    if(v.length>max)throw new Error(where+name+'は'+max+'文字までです。');
    return v;
  }
  function list(v,name,max,where){
    if(!Array.isArray(v)||!v.length)throw new Error(where+name+'がありません。');
    if(v.length>max)throw new Error(where+name+'は'+max+'個までです（現在'+v.length+'個）。');
    return v;
  }
  function choice(v,name,values,where,fallback){
    if(v===undefined&&fallback)return fallback;
    if(!values.includes(v))throw new Error(where+name+'は '+values.join('、')+' のどれかにしてください。');
    return v;
  }
  // 強調する列や項目の番号。0から数える。
  function emphasis(v,count,where){
    if(v===undefined)return [];
    if(!Array.isArray(v)||!v.every(i=>Number.isInteger(i)&&i>=0&&i<count)||new Set(v).size!==v.length)throw new Error(where+'強調する番号（emphasis）が不正です。');
    return [...v];
  }
  // 表のセルの数値。桁区切りと全角を認め、それ以外の文字があれば null を返す。
  function cellNumber(text){
    const s=text.normalize('NFKC').replace(/[−▲△]/g,'-').trim();
    return /^[+-]?(\d+|\d{1,3}(,\d{3})+)(\.\d{1,6})?$/.test(s)&&Math.abs(Number(s.replace(/,/g,'')))<=limits.value?s.replace(/,/g,''):null;
  }
  const isBlank=text=>/^[\s\-–—ー―]*$/.test(text);
  function table(d,where){
    const columns=list(d.columns,'表の列',limits.columns,where).map((c,i)=>{
      if(!isObject(c))throw new Error(where+(i+1)+'列目の形式が不正です。');
      if(c.total!==undefined&&typeof c.total!=='boolean')throw new Error(where+(i+1)+'列目の合計の指定（total）が不正です。');
      return {label:string(c.label,(i+1)+'列目の見出し',limits.label,where),...(c.align===undefined?{}:{align:choice(c.align,(i+1)+'列目のそろえ方',['left','center','right'],where)}),...(c.total?{total:true}:{})};
    });
    const rows=list(d.rows,'表の行',limits.rows,where).map((r,i)=>{
      if(!Array.isArray(r)||r.length!==columns.length)throw new Error(`${where}表の${i+1}行目は、列と同じ${columns.length}個にしてください。`);
      return r.map((c,j)=>{
        const value=string(c,`表の${i+1}行${j+1}列目`,limits.cell,where);
        if(columns[j].total&&!isBlank(value)&&cellNumber(value)===null)throw new Error(`${where}表の${i+1}行${j+1}列目は、合計する列なので数値だけにしてください。`);
        return value;
      });
    });
    return {title:string(d.title,'表の題',limits.title,where),source:string(d.source,'表の出典',limits.source,where),columns,rows,emphasis:emphasis(d.emphasis,columns.length,where)};
  }
  function chart(d,where){
    const kind=choice(d.kind,'グラフの種類（kind）',['bar'],where);
    const categories=list(d.categories,'グラフの項目',limits.categories,where).map((c,i)=>string(c,(i+1)+'番目の項目名',limits.label,where,true));
    const series=list(d.series,'グラフの系列',limits.series,where).map((s,i)=>{
      const name=(i+1)+'番目の系列';
      if(!isObject(s)||!Array.isArray(s.values)||s.values.length!==categories.length)throw new Error(`${where}${name}の値は、項目と同じ${categories.length}個にしてください。`);
      const bad=s.values.findIndex(v=>v!==null&&(typeof v!=='number'||!Number.isFinite(v)||Math.abs(v)>limits.value));
      if(bad>=0)throw new Error(`${where}${name}の${bad+1}番目の値は、数値にしてください。値がないときは null にします。`);
      return {name:string(s.name,name+'の名前',limits.label,where,d.series.length>1),values:s.values.map(v=>v===0?0:v)};
    });
    if(series.every(s=>s.values.every(v=>v===null)))throw new Error(where+'グラフの数値が1つもありません。');
    if(d.showValues!==undefined&&typeof d.showValues!=='boolean')throw new Error(where+'数値の表示（showValues）が不正です。');
    return {kind,direction:choice(d.direction,'棒の向き（direction）',['vertical','horizontal'],where,'vertical'),title:string(d.title,'グラフの題',limits.title,where),
      unit:string(d.unit,'単位',limits.unit,where),source:string(d.source,'グラフの出典',limits.source,where),showValues:d.showValues!==false,categories,series,emphasis:emphasis(d.emphasis,categories.length,where)};
  }
  const kinds={table,chart};
  // 保存データの部品を検証する。不正なら、場所を付けて知らせる。
  function normalize(source,where=''){
    if(typeof source.part!=='string'||!Object.hasOwn(kinds,source.part))throw new Error(where+'未対応の部品です。');
    if(!isObject(source.data))throw new Error(where+labels[source.part]+'の元データ（data）がありません。');
    return {part:source.part,data:{...kinds[source.part](source.data,where),...(source.data.lang==='en'?{lang:'en'}:{})}};
  }

  // ---- 計算。画面に依存しない ----
  // 文字の幅の見積もり。全角は文字の大きさと同じ、半角は0.62倍とみなす。
  const textWidth=(text,size)=>[...text].reduce((n,c)=>n+(/[\u0000-\u00ff\uff61-\uff9f]/.test(c)?.62:1),0)*size;
  function wrap(text,size,width){
    const lines=[];
    for(const part of text.split('\n')){
      let line='';
      for(const c of part){if(line&&textWidth(line+c,size)>width){lines.push(line);line=''}line+=c}
      lines.push(line);
    }
    return lines;
  }
  // 0を必ず含む、きりのよい目盛り。
  function scale(values,count){
    const min=Math.min(0,...values),max=Math.max(0,...values),span=max-min||1,raw=span/count,power=10**Math.floor(Math.log10(raw));
    const step=[1,2,2.5,5,10].map(m=>m*power).find(s=>s>=raw*(1-1e-9)),digits=Math.max(0,Math.ceil(-Math.log10(step))+1);
    const from=Math.floor(min/step+1e-9),to=Math.max(from+1,Math.ceil(max/step-1e-9));
    return {min:from*step,max:to*step,ticks:Array.from({length:to-from+1},(_,i)=>Number(((from+i)*step).toFixed(Math.min(20,digits)))+0)};
  }
  // 合計する列の和。小数の誤差が出ないよう、桁をそろえた整数で足す。
  function totals(data){
    if(!data.columns.some(c=>c.total))return null;
    return data.columns.map((c,j)=>{
      if(!c.total)return null;
      const cells=data.rows.map(r=>cellNumber(r[j])).filter(v=>v!==null),digits=Math.max(0,...cells.map(v=>(v.split('.')[1]??'').length));
      const sum=cells.reduce((n,v)=>{const [whole,rest='']=v.replace(/^[+-]/,'').split('.');const k=BigInt(whole+rest.padEnd(digits,'0'));return n+(v.startsWith('-')?-k:k)},0n);
      const text=String(sum<0n?-sum:sum).padStart(digits+1,'0'),at=text.length-digits;
      return (sum<0n?'-':'')+text.slice(0,at).replace(/\B(?=(\d{3})+$)/g,',')+(digits?'.'+text.slice(at):'');
    });
  }
  const PAD=8;
  // 列の幅。入りきるときは中身の長さに応じて広げ、足りないときは長い文章の列から縮める。
  function columnWidths(data,width,sizes,digits){
    const sum=totals(data)?.map(t=>t&&T.digits(t,digits)),size=sizes.h4,extra=PAD*2+2;
    const numeric=data.columns.map((c,j)=>data.rows.some(r=>cellNumber(r[j])!==null)&&data.rows.every(r=>isBlank(r[j])||cellNumber(r[j])!==null));
    const widest=j=>Math.max(...[data.columns[j].label,sum?.[j]??'',...data.rows.map(r=>r[j])].flatMap(t=>t.split('\n')).map(t=>textWidth(t,size)));
    const want=data.columns.map((c,j)=>Math.max(size*2,Math.min(size*24,widest(j)))+extra);
    const least=data.columns.map((c,j)=>numeric[j]?want[j]:Math.min(want[j],size*4+extra));
    const total=a=>a.reduce((x,y)=>x+y,0),room=width-total(least),fits=room>=0;
    const widths=total(want)<=width?want.map(w=>w*width/total(want)):fits?least.map((w,j)=>w+room*(want[j]-w)/(total(want)-total(least))):least.map(w=>w*width/total(least));
    return {widths,numeric,sum,fits};
  }
  // 棒グラフの配置。棒の長さは、0の線からの距離を数値から計算する。needed は、収めるのに必要な高さ。
  function barLayout(data,width,height,sizes,digits){
    // 出典は、下端に置く。
    const notes=data.source?wrap(sourceText(data),sizes.h5,width):[],foot=notes.length?notes.length*lineOf(sizes.h5)+6:0;
    const out=bars(data,width,height-foot,sizes,digits),from=out.needed+6;
    notes.forEach((text,i)=>out.texts.push({x:0,y:from+lineOf(sizes.h5)*(i+.5),text,size:sizes.h5,tone:'muted',anchor:'start'}));
    return {...out,needed:out.needed+foot};
  }
  const sourceText=data=>words(data).source+': '+data.source;
  function bars(data,width,height,sizes,digits){
    const format=n=>n.toLocaleString('ja-JP',{maximumFractionDigits:12,useGrouping:digits!=='none'});
    // 値がない棒は描かず、0と見分けられるよう「—」を出す。
    const shown=v=>v===null?'—':format(v);
    const small=sizes.h5,line=lineOf(small),many=data.series.length>1,values=data.series.flatMap(s=>s.values).filter(v=>v!==null),horizontal=data.direction==='horizontal';
    const n=data.categories.length,m=data.series.length,texts=[],valueWidth=Math.max(...values.map(v=>textWidth(format(v),small)));
    let top=0,fits=true;
    if(data.title){const h=lineOf(sizes.h4);for(const t of wrap(data.title,sizes.h4,width)){texts.push({x:0,y:top+h/2,text:t,size:sizes.h4,bold:true,anchor:'start'});top+=h}top+=4}
    if(data.unit){texts.push({x:0,y:top+line/2,text:`${words(data).unit}: ${data.unit}`,size:small,tone:'muted',anchor:'start'});top+=line+4}
    const legend=[];
    if(many){
      let x=0;
      data.series.forEach((s,i)=>{const w=18+textWidth(s.name,small);if(x&&x+w>width){x=0;top+=line}if(w>width)fits=false;legend.push({x,y:top+line/2-5,series:i});texts.push({x:x+16,y:top+line/2,text:s.name,size:small,anchor:'start'});x+=w+14});
      top+=line+6;
    }
    // 目盛りの数は、数字どうしが重ならない範囲で決める。
    const tickWidth=s=>Math.max(...s.ticks.map(t=>textWidth(format(t),small)));
    const marks=[],ticks=[],gap=2;
    let plot,axis;
    const place=(at,slot,cross)=>{
      const thick=Math.min(56,(slot*.72-gap*(m-1))/m),group=thick*m+gap*(m-1);
      if(thick<3)fits=false;
      data.series.forEach((s,i)=>s.values.forEach((v,j)=>marks.push({category:j,series:i,value:v,...cross(at+slot*j+(slot-group)/2+i*(thick+gap),Math.max(1,thick),v??0)})));
      return thick;
    };
    if(horizontal){
      const names=data.categories.map(c=>wrap(c,small,width*.34)),nameWidth=Math.max(...names.flat().map(t=>textWidth(t,small)))+8;
      const left=nameWidth+(values.some(v=>v<0)?valueWidth+6:0),right=width-valueWidth-8,plotWidth=Math.max(40,right-left);
      if(right-left<40)fits=false;
      for(let count=5;count>=1;count--){axis=scale(values,count);if(tickWidth(axis)+10<=plotWidth/(axis.ticks.length-1))break}
      const bottom=line+4,slots=names.map(t=>Math.max(t.length*line+6,m*12)),plotHeight=Math.max(height-top-bottom,n*Math.max(...slots));
      plot={x:left,y:top,w:plotWidth,h:plotHeight};
      const at=v=>left+(v-axis.min)/(axis.max-axis.min)*plotWidth,slot=plotHeight/n;
      const thick=place(top,slot,(y,h,v)=>({x:Math.min(at(0),at(v)),y,w:Math.abs(at(v)-at(0)),h}));
      names.forEach((t,j)=>t.forEach((text,k)=>texts.push({x:nameWidth-8,y:top+slot*(j+.5)+(k-(t.length-1)/2)*line,text,size:small,anchor:'end',bold:data.emphasis.includes(j),category:j})));
      for(const t of axis.ticks){ticks.push({value:t,x1:at(t),y1:top,x2:at(t),y2:top+plotHeight});texts.push({x:at(t),y:top+plotHeight+4+line/2,text:format(t),size:small,tone:'muted',anchor:'middle'})}
      if(data.showValues&&thick>=small)for(const b of marks)texts.push({x:b.value<0?b.x-5:b.x+b.w+5,y:b.y+b.h/2,text:shown(b.value),size:small,bold:data.emphasis.includes(b.category),anchor:b.value<0?'end':'start',value:true});
      return {width,needed:Math.ceil(top+plotHeight+bottom-1e-6),fits,plot,axis,bars:marks,ticks,texts,legend};
    }
    axis=scale(values,5);
    const left=tickWidth(axis)+8,plotWidth=Math.max(40,width-left),slot=plotWidth/n,names=data.categories.map(c=>wrap(c,small,Math.max(small,slot-4)));
    if(width-left<40||slot<small+2)fits=false;
    const nameHeight=Math.max(...names.map(t=>t.length))*line+6,negative=values.some(v=>v<0)?line:0,y0=top+line;
    const plotHeight=Math.max(80,height-y0-negative-nameHeight);
    plot={x:left,y:y0,w:plotWidth,h:plotHeight};
    const at=v=>y0+(axis.max-v)/(axis.max-axis.min)*plotHeight;
    const thick=place(left,slot,(x,w,v)=>({x,y:Math.min(at(0),at(v)),w,h:Math.abs(at(v)-at(0))}));
    for(const t of axis.ticks){ticks.push({value:t,x1:left,y1:at(t),x2:left+plotWidth,y2:at(t)});texts.push({x:left-6,y:at(t),text:format(t),size:small,tone:'muted',anchor:'end'})}
    names.forEach((t,j)=>t.forEach((text,k)=>texts.push({x:left+slot*(j+.5),y:y0+plotHeight+negative+4+line*(k+.5),text,size:small,anchor:'middle',bold:data.emphasis.includes(j),category:j})));
    // 隣の数字と重なるときは、数字を全部省き、目盛りで読んでもらう。一部だけを省くと、値がないように見える。
    if(data.showValues&&valueWidth<=(many?thick+gap:slot-4))for(const b of marks)texts.push({x:b.x+b.w/2,y:b.value<0?b.y+b.h+line/2:b.y-line/2,text:shown(b.value),size:small,bold:data.emphasis.includes(b.category),anchor:'middle',value:true});
    return {width,needed:Math.ceil(y0+plotHeight+negative+nameHeight-1e-6),fits,plot,axis,bars:marks,ticks,texts,legend};
  }

  // ---- 描画。画面、比較、印刷、AIへ渡す画像で同じものを使う ----
  const SVG='http://www.w3.org/2000/svg';
  const html=(tag,style={},text)=>{const e=document.createElement(tag);Object.assign(e.style,style);if(text!==undefined)e.textContent=text;return e};
  const svg=(tag,attributes,text)=>{const e=document.createElementNS(SVG,tag);for(const [k,v] of Object.entries(attributes))e.setAttribute(k,v);if(text!==undefined)e.textContent=text;return e};
  const px=n=>n+'px';
  function tableEl(source,width,design,colors){
    // 右端の罫線が枠で切れないよう、格子のときは線の分だけ狭くする。
    const {digits,rules}=design.theme??{},inner=rules==='more'?width-2:width,data=T.tableText(source,design.theme),{widths,numeric,sum,fits}=columnWidths(data,inner,design.sizes,digits),out=html('table',{width:px(inner),fontSize:px(design.sizes.h4),color:colors.text}),group=html('colgroup');
    for(const w of widths)group.append(html('col',{width:px(w)}));
    const row=(cells,tag,style)=>{
      const tr=html('tr',style);
      cells.forEach((text,j)=>{
        const strong=data.emphasis.includes(j),cell=html(tag,{textAlign:data.columns[j].align??(numeric[j]?'right':'left'),padding:`6px ${PAD}px`,fontWeight:tag==='th'||strong||style.total?'700':'400',
          ...(rules==='less'&&tag==='td'?{}:{borderBottom:`1px solid ${colors.muted}${rules==='less'?'':'55'}`}),...(rules==='more'?{border:`1px solid ${colors.muted}88`}:{}),...(tag==='th'?{background:strong?colors.highlight??colors.accent:colors.surface,color:strong?colors.onHighlight??colors.onAccent:colors.text}:strong?{background:colors.surface}:{})},text);
        if(tag==='th')cell.scope='col';
        tr.append(cell);
      });
      return tr;
    };
    if(rules==='less')out.style.borderBottom=`1px solid ${colors.muted}`;
    const head=html('thead'),body=html('tbody');head.append(row(data.columns.map(c=>c.label),'th',{}));
    body.append(...data.rows.map(r=>row(r,'td',{})));
    if(sum){
      const first=sum.indexOf(null),tr=row(sum.map((s,j)=>s??(j===first?words(data).total:'')),'td',{total:true});
      for(const cell of tr.children)cell.style.borderTop=`2px solid ${colors.accent}`;
      tr.className='total';body.append(tr);
    }
    out.append(group,head,body);
    const box=html('div',{width:px(width),color:colors.text}),line={lineHeight:'1.4',fontSize:px(design.sizes.h4)};
    if(data.title)box.append(html('div',{...line,fontWeight:'700',paddingBottom:'6px'},data.title));
    box.append(out);
    if(data.source)box.append(html('div',{...line,fontSize:px(design.sizes.h5),color:colors.muted,paddingTop:'6px'},sourceText(data)));
    return {el:box,fits};
  }
  // 0の線の側は角のまま、値の側だけを丸めた棒。
  function barPath({x,y,w,h,value},horizontal){
    const r=Math.min(4,w/2,h/2),z=n=>Math.round(n*100)/100;
    const [a,b,c,d]=horizontal?(value<0?[r,0,0,r]:[0,r,r,0]):(value<0?[0,0,r,r]:[r,r,0,0]);
    return `M${z(x+a)} ${z(y)}H${z(x+w-b)}${b?`a${b} ${b} 0 0 1 ${b} ${b}`:''}V${z(y+h-c)}${c?`a${c} ${c} 0 0 1 ${-c} ${c}`:''}H${z(x+d)}${d?`a${d} ${d} 0 0 1 ${-d} ${-d}`:''}V${z(y+a)}${a?`a${a} ${a} 0 0 1 ${a} ${-a}`:''}Z`;
  }
  function chartEl(source,width,height,design,colors){
    const {digits,rules,era}=design.theme??{},data=era?{...source,categories:source.categories.map(c=>T.years(c,era)),series:source.series.map(s=>({...s,name:T.years(s.name,era)}))}:source;
    const l=barLayout(data,width,height,design.sizes,digits),series=D.seriesOf(design),out=svg('svg',{viewBox:`0 0 ${width} ${l.needed}`,role:'img','aria-label':data.title||labels.chart});
    out.style.height=px(l.needed);
    const many=data.series.length>1,horizontal=data.direction==='horizontal';
    // 選んだ背景の上で見えにくい色の棒には、輪郭を付ける。
    const edge=fill=>T.contrast(fill,colors.bg)<3?{stroke:colors.text,'stroke-width':1}:{};
    for(const t of l.ticks)if(rules!=='less'||t.value===0)out.append(svg('line',{x1:t.x1,y1:t.y1,x2:t.x2,y2:t.y2,stroke:colors.muted,'stroke-opacity':t.value===0?1:rules==='more'?.6:.25,'stroke-width':1}));
    // 1系列で強調があるときは、ほかの棒を控えめな色にする。
    for(const b of l.bars){
      if(b.value===null)continue;
      const rest=!many&&data.emphasis.length>0&&!data.emphasis.includes(b.category);
      const fill=many?series[b.series]:rest?D.restColor(colors):colors.highlight??colors.accent;
      out.append(svg('path',{class:'bar',d:barPath(b,horizontal),fill,...(rest?{}:edge(fill))}));
    }
    for(const k of l.legend)out.append(svg('rect',{x:k.x,y:k.y,width:11,height:11,rx:2,fill:series[k.series],...edge(series[k.series])}));
    for(const t of l.texts)out.append(svg('text',{x:t.x,y:t.y,'font-size':t.size,'font-weight':t.bold?700:400,'text-anchor':t.anchor,'dominant-baseline':'central',fill:t.tone==='muted'?colors.muted:colors.text},t.text));
    return {el:out,fits:l.fits};
  }
  // 部品の中身。枠の高さに収まらないときは、必要な高さのまま返す。横に収まらないときは印を付ける。
  function element(b,design){
    const colors=D.colorsOf(design),out=html('div');out.className='part';
    const {el,fits}=b.part==='table'?tableEl(b.data,b.w,design,colors):chartEl(b.data,b.w,b.h,design,colors);
    out.append(el);if(!fits)out.dataset.fits='false';
    return out;
  }
  const exports={limits,labels,normalize,cellNumber,totals,columnWidths,scale,barLayout,wrap,textWidth,element};
  if(typeof module!=="undefined")module.exports=exports;else root.PdfParts=exports;
})(globalThis);
