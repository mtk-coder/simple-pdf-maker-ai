// 表とグラフの部品。元データを検証し、長さ、目盛り、合計を計算して描く。描いた結果は保存しない（docs/05-slide-types.md）。
(function(root){
  "use strict";
  const D=typeof module!=="undefined"?require('./design.js'):root.PdfDesign,T=typeof module!=="undefined"?require('./theme.js'):root.PdfTheme,makeCharts=typeof module!=="undefined"?require('./charts.js'):root.PdfCharts,F=typeof module!=="undefined"?require('./flows.js'):root.PdfFlows;
  const defs=typeof module!=="undefined"?require('./slide-types.json'):root.SlideTypes,limits=Object.freeze(defs.partLimits),frames=defs.frames,makeFrames=typeof module!=="undefined"?require('./frames.js'):root.PdfFrames,makeRelations=typeof module!=="undefined"?require('./relations.js'):root.PdfRelations,icons=typeof module!=="undefined"?require('./icons.js'):root.PdfIcons;
  // 絵記号の番号と呼び名。呼び名は、「アイコンの並び」のフォームの選択肢と同じものを使う。
  const iconNames=defs.types.find(t=>t.id==='visual.icons').fields.find(f=>f.key==='items').columns.find(c=>c.key==='icon').options;
  const labels={table:'表',chart:'グラフ',cards:'カード',flow:'流れ図',timeline:'時間軸',frame:'枠の図',relation:'関係図'};
  // アプリが添える言葉。英語で作った部品だけを英語にする。
  const words=data=>data.lang==='en'?{owner:'Owner',unit:'Unit',source:'Source',total:'Total',amount:'Amount',other:'Other',left:'left axis',right:'right axis',gap:'Gaps mean no data.',offZero:'The vertical axis does not start at zero.',noBars:all=>all?'Bar values are omitted; read them on the left axis.':'Some bar values are omitted.',noLine:all=>all?'Line values are omitted; read them on the right axis.':'Some line values are omitted.',omitted:'Some values are omitted because they do not fit.',
      cumulative:'Cumulative share',amount2:'Amount',bubble:name=>`Bubble area shows ${name||'the amount'}.`,unnamed:n=>n===1?'1 point has no name in the input.':`${n} points have no name in the input.`,items:n=>`n = ${n}`,boxes:'Box: the middle half of the values. Thick line: median. Whiskers: values within 1.5 times the box length. Dots: values beyond them.',fewBoxes:n=>`Groups with fewer than ${n} values are shown as dots only.`,inGroup:(name,items)=>`${name}: ${items.join(', ')}`,areas:total=>`Areas are proportional to the values. Total: ${total}`,smallAreas:names=>`Too small to label: ${names.join(', ')}`,noAmount:n=>`${n} items with no value or a value of 0 are not shown.`,uneven:names=>`Incoming and outgoing amounts differ: ${names.join(', ')}`,inOut:(name,a,b)=>`${name} (in ${a}, out ${b})`,lost:n=>`Names of ${n} points are omitted because they overlap.`,noPoint:n=>`${n} items without values are not shown.`,up:'Increase',down:'Decrease',lostLinks:n=>`Names of ${n} lines are omitted because they overlap.`,support:'Support activities',primary:'Primary activities',order:axes=>`Positions follow the given order (${axes.map(a=>a.toLowerCase()).join(', ')}); distances have no meaning.`,previous:'Previous',ofTarget:p=>p+'% of target',points:p=>p+' pts',target:'Target',over:'The value is above the maximum.',under:'The value is below the minimum.',vertical:'Vertical',horizontal:'Horizontal',count:'count',bins:n=>`${n} values. Each interval includes its left end and excludes its right end.`,stage:'vs. previous stage',overall:(a,b,p)=>`${b} is ${p} of ${a}.`,partial:'* Calculated without the series that have no data.',thin:'Values of thin segments are omitted.',noValue:'— means no data; not included in the shares.',rounded:'Shares may not add up to 100% because of rounding.',top:(n,all)=>`Top ${n} of ${all}`,folded:names=>`Other: ${names.join(', ')}`}
    :{owner:'担当',unit:'単位',source:'出典',total:'合計',amount:'金額',other:'その他',left:'左軸',right:'右軸',gap:'途切れた所は、値がありません。',offZero:'縦軸は0から始まっていません。',noBars:all=>all?'棒の数値は省いています。左の目盛りで読んでください。':'棒の数値の一部は省いています。',noLine:all=>all?'折れ線の数値は省いています。右の目盛りで読んでください。':'折れ線の数値の一部は省いています。',omitted:'入りきらない数値は省いています。',
      cumulative:'累積の割合',amount2:'値',bubble:name=>`円の面積は、${name||'量'}を表します。`,unnamed:n=>`入力に名前がない点が${n}個あります。`,items:n=>`${n}件`,boxes:'箱は中央の半分の値、太い線は中央値、ひげは箱の長さの1.5倍以内の値、点はその外の値です。',fewBoxes:n=>`値が${n}件より少ないグループは、点だけで示しています。`,inGroup:(name,items)=>`分類「${name}」: ${items.join('、')}`,areas:total=>`面積は値に比例します。合計は${total}です。`,smallAreas:names=>`小さくて名前が入らない項目: ${names.join('、')}`,noAmount:n=>`値がないか0の${n}件は載せていません。`,uneven:names=>`入る量と出る量が違います: ${names.join('、')}`,inOut:(name,a,b)=>`${name}（入${a}、出${b}）`,lost:n=>`重なるため、${n}個の点の名前を省いています。`,noPoint:n=>`値のない${n}件は載せていません。`,up:'増加',down:'減少',lostLinks:n=>`重なるため、${n}本の線の名前を省いています。`,support:'支援活動',primary:'主活動',order:axes=>`${axes.join('と')}の位置は、入力にある順番です。間隔に意味はありません。`,previous:'前回',ofTarget:p=>`目標の${p}%`,points:p=>p+'ポイント',target:'目標',over:'上限を超えています。',under:'下限より小さい値です。',vertical:'縦',horizontal:'横',count:'件数',bins:n=>`値は${n}件。各区間は、左の値以上、右の値未満です。`,stage:'前の段との比',overall:(a,b,p)=>`「${b}」は「${a}」の${p}です。`,partial:'* は、値のない系列を除いて計算しています。',thin:'細い部分の数値は省いています。',noValue:'「—」は値がなく、割合に含めていません。',rounded:'四捨五入のため、割合の合計が100%にならないことがあります。',top:(n,all)=>`全${all}件のうち、上位${n}件`,folded:names=>`その他: ${names.join('、')}`};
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
    return {title:string(d.title,'表の題',limits.title,where),source:string(d.source,'表の出典',limits.source,where),columns,rows,emphasis:emphasis(d.emphasis,columns.length,where),...(d.computed===undefined?{}:{computed:computed(d.computed,columns,rows,where)})};
  }
  // アプリが右端に足す列。sum は行ごとの合計、product は数量×単価などの積。計算した値は保存しない。
  function computed(c,columns,rows,where){
    if(!isObject(c))throw new Error(where+'計算する列の指定（computed）が不正です。');
    const type=choice(c.type,'計算のしかた（computed.type）',['sum','product'],where),from=emphasis(c.columns,columns.length,where);
    if(!from.length)throw new Error(where+'計算する列（computed.columns）がありません。');
    for(const [i,r] of rows.entries())for(const j of from)if(!isBlank(r[j])&&cellNumber(r[j])===null)throw new Error(`${where}表の${i+1}行${j+1}列目は、計算に使う列なので数値だけにしてください。`);
    if(c.total!==undefined&&typeof c.total!=='boolean')throw new Error(where+'計算する列の合計の指定（computed.total）が不正です。');
    return {type,columns:from,total:c.total===true,unit:string(c.unit,'計算する列の単位',limits.label,where)};
  }
  const photoPlaces=['top','bottom','side'];
  function cards(d,where){
    const flag=(key,name)=>{if(d[key]!==undefined&&typeof d[key]!=='boolean')throw new Error(where+name+`（${key}）が不正です。`);return d[key]===true?{[key]:true}:{}};
    const all=list(d.cards,'カード',limits.cards,where).map((c,i)=>{
      const name=(i+1)+'枚目のカードの';
      if(!isObject(c))throw new Error(`${where}${i+1}枚目のカードの形式が不正です。`);
      const out={head:string(c.head,name+'見出し',limits.head,where),body:string(c.body,name+'本文',limits.body,where),value:string(c.value,name+'数値',limits.label,where),unit:string(c.unit,name+'単位',limits.label,where),target:string(c.target,name+'目標',limits.label,where),previous:string(c.previous,name+'前回',limits.label,where)};
      if(!isBlank(out.value)&&cellNumber(out.value)===null)throw new Error(where+name+'数値は、数値だけにしてください。単位は別の欄に分けます。');
      for(const key of ['target','previous'])if(!isBlank(out[key])&&cellNumber(out[key])===null)throw new Error(where+name+(key==='target'?'目標':'前回')+'は、数値だけにしてください。');
      if(c.image!==undefined&&!(typeof c.image==='string'&&/^[\w-]{1,40}$/.test(c.image)))throw new Error(where+name+'画像の番号（image）が不正です。');
      if(c.icon!==undefined&&!iconNames.some(o=>o.id===c.icon))throw new Error(where+name+'絵記号の番号（icon）が不正です。');
      const card=Object.fromEntries(Object.entries(out).filter(([,v])=>v.trim()));
      if(c.image!==undefined)card.image=c.image;
      if(c.icon!==undefined)card.icon=c.icon;
      return card;
    });
    if(all.every(c=>!Object.keys(c).length))throw new Error(where+'カードの中身が1つもありません。');
    if(d.columns!==undefined&&!(Number.isInteger(d.columns)&&d.columns>=1&&d.columns<=4))throw new Error(where+'カードの列の数（columns）は1から4までにしてください。');
    return {title:string(d.title,'カードの題',limits.title,where),source:string(d.source,'カードの出典',limits.source,where),cards:all,...(d.columns?{columns:d.columns}:{}),emphasis:emphasis(d.emphasis,all.length,where),
      ...flag('numbered','番号の指定'),...flag('arrow','矢印の指定'),...(d.photo===undefined?{}:{photo:choice(d.photo,'画像の位置（photo）',photoPlaces,where)}),...(d.fit==='cover'?{fit:'cover'}:{})};
  }
  function chart(d,where){
    const kind=choice(d.kind,'グラフの種類（kind）',['bar','line','area','combo','pie','donut',...Object.keys(analysis)],where),rule=analysis[kind]??{};
    const categories=list(d.categories,'グラフの項目',rule.most??limits.categories,where).map((c,i)=>string(c,(i+1)+'番目の項目名',limits.label,where,!rule.nameless));
    const series=list(d.series,'グラフの系列',limits.series,where).map((s,i)=>{
      const name=(i+1)+'番目の系列';
      if(!isObject(s)||!Array.isArray(s.values)||s.values.length!==categories.length)throw new Error(`${where}${name}の値は、項目と同じ${categories.length}個にしてください。`);
      const bad=s.values.findIndex(v=>v!==null&&(typeof v!=='number'||!Number.isFinite(v)||Math.abs(v)>limits.value));
      if(bad>=0)throw new Error(`${where}${name}の${bad+1}番目の値は、数値にしてください。値がないときは null にします。`);
      return {name:string(s.name,name+'の名前',limits.label,where,d.series.length>1&&!rule.nameless),values:s.values.map(v=>v===0?0:v)};
    });
    if(series.every(s=>s.values.every(v=>v===null)))throw new Error(where+'グラフの数値が1つもありません。');
    if(d.showValues!==undefined&&typeof d.showValues!=='boolean')throw new Error(where+'数値の表示（showValues）が不正です。');
    const more=chartOptions(d,kind,categories,series,where);
    return {kind,direction:choice(d.direction,'棒の向き（direction）',['vertical','horizontal'],where,'vertical'),title:string(d.title,'グラフの題',limits.title,where),
      unit:string(d.unit,'単位',limits.unit,where),source:string(d.source,'グラフの出典',limits.source,where),showValues:d.showValues!==false,categories,series,emphasis:emphasis(d.emphasis,categories.length,where),...more};
  }
  // 分析用のグラフの決まり。series は系列の数、nameless は名前が空でもよいもの、most は項目の数、options は数値の設定。
  const analysis={scatter:{series:2,nameless:true,most:limits.points},bubble:{series:3,nameless:true,most:limits.points},radar:{options:['maxValue']},histogram:{series:1,nameless:true,most:limits.values,options:['binWidth']},waterfall:{series:1},pareto:{series:1,options:['threshold']},heatmap:{},gauge:{series:1,nameless:true,most:1,options:['min','max','target']},funnel:{series:1},box:{nameless:true,most:limits.values},treemap:{series:1},sankey:{series:1,most:limits.flows}};
  const rowText={treemap:['groups','分類'],sankey:['targets','先']};
  const optionNames={maxValue:'最大の値',binWidth:'区間の幅',threshold:'目安の線（%）',min:'下限',max:'上限',target:'目標'};
  function analysisOptions(d,kind,categories,series,where){
    const rule=analysis[kind],values=series.map(s=>s.values.filter(v=>v!==null)),all=values.flat(),out={},fail=text=>{throw new Error(where+text)},name={scatter:'散布図',bubble:'バブル',radar:'レーダー',histogram:'ヒストグラム',waterfall:'ウォーターフォール',pareto:'パレート図',heatmap:'ヒートマップ',gauge:'ゲージ',funnel:'ファネル',box:'箱ひげ図',treemap:'ツリーマップ',sankey:'サンキー図'}[kind];
    if(rule.series&&series.length!==rule.series)fail(`${name}の系列は、${rule.series}つにしてください。`);
    for(const key of rule.options??[])if(d[key]!==undefined){if(typeof d[key]!=='number'||!Number.isFinite(d[key])||Math.abs(d[key])>limits.value)fail(`${optionNames[key]}（${key}）は数値にしてください。`);out[key]=d[key]}
    if(['pareto','funnel','radar','treemap','sankey'].includes(kind)&&all.some(v=>v<0))fail(`${name}の数値は、0以上にしてください。`);
    if(['pareto','funnel','treemap','sankey'].includes(kind)&&!all.some(v=>v>0))fail(`${name}の数値は、1つは0より大きくしてください。`);
    if(['scatter','bubble'].includes(kind)&&!categories.some((_,i)=>series.every(s=>s.values[i]!==null)))fail(`${name}の点が1つもありません。横と縦の値をそろえてください。`);
    if(kind==='bubble'&&values[2].some(v=>v<0))fail('バブルの量は、0以上にしてください。');
    if(kind==='radar'){
      if(categories.length<3||categories.length>limits.radar)fail(`レーダーの項目は、3個から${limits.radar}個までにしてください。`);
      if(out.maxValue!==undefined&&(out.maxValue<=0||all.some(v=>v>out.maxValue)))fail('レーダーの最大の値は、どの値よりも小さくできません。');
    }
    if(kind==='histogram'&&out.binWidth!==undefined&&(out.binWidth<=0||charts.bins(all,out.binWidth).count>60))fail('ヒストグラムの区間の幅は0より大きくし、区間が60個までになるようにしてください。');
    if(kind==='pareto'&&out.threshold!==undefined&&!(out.threshold>0&&out.threshold<=100))fail('目安の線は、0より大きく100以下にしてください。');
    // 項目ごとの言葉。ツリーマップは分類（groups）、サンキー図は流れの先（targets）。
    if(rowText[kind]){
      const [key,label]=rowText[kind],need=kind==='sankey';
      if(d[key]!==undefined&&(!Array.isArray(d[key])||d[key].length!==categories.length)||need&&d[key]===undefined)fail(`${label}（${key}）は、項目と同じ${categories.length}個にしてください。`);
      if(d[key])out[key]=d[key].map((v,i)=>string(v,`${i+1}番目の${label}`,limits.label,where,need));if(!need&&out[key]?.every(s=>!s.trim()))delete out[key];
      if(need&&charts.flowsOf({categories,series,targets:out.targets}).loop)fail('サンキー図の流れが、元の場所に戻っています。戻る流れは載せられません。');
    }
    if(kind==='waterfall'&&d.totals!==undefined){const totals=emphasis(d.totals,categories.length,where+'合計の');if(totals.length)out.totals=totals}
    if(kind==='funnel'&&d.rate!==undefined){if(typeof d.rate!=='boolean')fail('率の表示（rate）が不正です。');if(!d.rate)out.rate=false}
    if(kind==='gauge'){
      if(out.max===undefined)fail('ゲージの上限（max）がありません。');if(out.max<=(out.min??0))fail('ゲージの上限は、下限より大きくしてください。');
    }
    return out;
  }
  // 種類ごとの設定。その種類で使わない設定は残さない。
  function chartOptions(d,kind,categories,series,where){
    const values=series.flatMap(s=>s.values).filter(v=>v!==null),negative=values.some(v=>v<0),out={};
    if(analysis[kind])return analysisOptions(d,kind,categories,series,where);
    if(['pie','donut'].includes(kind)){
      if(series.length>1)throw new Error(where+'円とドーナツは、1つの系列だけで作ります。');
      if(negative||!values.some(v=>v>0))throw new Error(where+'円とドーナツの数値は、0以上にし、1つは0より大きくしてください。');
      if(kind==='donut'&&d.center!==undefined)out.center=choice(d.center,'中央に出すもの（center）',['total','none'],where);
    }
    if(d.stack!==undefined&&['bar','area'].includes(kind)){
      out.stack=choice(d.stack,'積み方（stack）',kind==='bar'?['value','share']:['value'],where);
      if(negative&&(kind==='area'||out.stack==='share'))throw new Error(where+'負の値があるので、'+(kind==='area'?'面を積み上げ':'割合にで')+'きません。');
    }
    if(kind==='line'&&d.fromZero!==undefined){if(typeof d.fromZero!=='boolean')throw new Error(where+'軸を0から始める指定（fromZero）が不正です。');if(!d.fromZero)out.fromZero=false}
    if(kind==='combo'){
      out.lineSeries=emphasis(d.lineSeries,series.length,where);out.lineUnit=string(d.lineUnit,'折れ線の単位',limits.unit,where);
      if(!out.lineSeries.length||out.lineSeries.length===series.length)throw new Error(where+'複合グラフは、棒にする系列と、折れ線にする系列（lineSeries）が1つずつ以上要ります。');
      for(const line of [true,false])if(series.every((s,i)=>out.lineSeries.includes(i)!==line||s.values.every(v=>v===null)))throw new Error(where+'複合グラフの棒か折れ線に、数値が1つもありません。');
    }
    if(kind==='bar'&&!out.stack&&d.sort!==undefined){
      out.sort=choice(d.sort,'並べ方（sort）',['desc'],where);
      if(d.top!==undefined){if(!(Number.isInteger(d.top)&&d.top>=1&&d.top<=limits.categories))throw new Error(where+'上位の件数（top）は1から'+limits.categories+'までにしてください。');out.top=d.top}
    }
    return out;
  }
  const filled=o=>Object.fromEntries(Object.entries(o).filter(([,v])=>typeof v!=='string'||v.trim()));
  const flag=(d,key,name,where)=>{if(d[key]!==undefined&&typeof d[key]!=='boolean')throw new Error(where+name+`（${key}）が不正です。`);return d[key]===true?{[key]:true}:{}};
  function flow(d,where){
    const shape=choice(d.shape,'流れ図の形（shape）',['arrow','chevron','cycle'],where,'arrow');
    const steps=list(d.steps,'流れ図の段',shape==='cycle'?limits.cycle:limits.steps,where).map((s,i)=>{
      const name=`${i+1}番目の段の`;if(!isObject(s))throw new Error(`${where}${i+1}番目の段の形式が不正です。`);
      return filled({head:string(s.head,name+'名前',limits.head,where),period:string(s.period,name+'時期',limits.head,where),body:string(s.body,name+'内容',limits.body,where),owner:string(s.owner,name+'担当',limits.head,where)});
    });
    if(steps.every(s=>!Object.keys(s).length))throw new Error(where+'流れ図の中身が1つもありません。');
    if(d.current!==undefined&&!(Number.isInteger(d.current)&&d.current>=0&&d.current<steps.length))throw new Error(where+'今の段の番号（current）が不正です。');
    return {shape,...(d.direction===undefined?{}:{direction:choice(d.direction,'流れ図の向き（direction）',['horizontal','vertical'],where)}),title:string(d.title,'流れ図の題',limits.title,where),source:string(d.source,'流れ図の出典',limits.source,where),steps,
      ...(d.current===undefined?{}:{current:d.current}),...flag(d,'numbered','番号の指定',where),...filled({start:string(d.start,'始まり',limits.head,where),goal:string(d.goal,'終わり',limits.head,where),center:string(d.center,'中央の言葉',limits.head,where)})};
  }
  function timeline(d,where){
    const form=choice(d.form,'時間軸の形（form）',['list','bars','lanes'],where);
    const day=(v,name)=>{if(!F.validDate(v))throw new Error(where+name+'は「2027年4月」や「2027年4月1日」のような日付にしてください。');return v};
    const items=list(d.items,'時間軸の項目',limits.items,where).map((s,i)=>{
      const name=`${i+1}番目の項目の`;if(!isObject(s))throw new Error(`${where}${i+1}番目の項目の形式が不正です。`);
      return {date:day(s.date,name+(form==='list'?'日付':'開始')),...(s.end===undefined||form==='list'?{}:{end:day(s.end,name+'終了')}),...filled({head:string(s.head,name+'名前',limits.head,where),body:string(s.body,name+'説明',limits.body,where),lane:string(s.lane,name+'分野',limits.head,where)})};
    });
    const milestones=form==='list'||d.milestones===undefined?[]:(Array.isArray(d.milestones)&&!d.milestones.length?[]:list(d.milestones,'節目',limits.items,where)).map((m,i)=>{
      if(!isObject(m))throw new Error(`${where}${i+1}番目の節目の形式が不正です。`);return {date:day(m.date,`${i+1}番目の節目の日付`),...filled({head:string(m.head,`${i+1}番目の節目の名前`,limits.head,where)})};
    });
    const dates=[...items.flatMap(s=>[s.date,...(s.end?[s.end]:[])]),...milestones.map(m=>m.date)],yearless=dates.filter(s=>s.startsWith('--')).length;
    if(yearless&&yearless<dates.length)throw new Error(where+'時間軸の日付は、全部に年を付けるか、全部を年なしにしてください。');
    const days=F.calendar(dates);items.forEach((s,i)=>{if(s.end&&days.to(s.end)<=days.from(s.date))throw new Error(`${where}${i+1}番目の項目は、終了が開始より前です。`)});
    return {form,title:string(d.title,'時間軸の題',limits.title,where),source:string(d.source,'時間軸の出典',limits.source,where),items,...(milestones.length?{milestones}:{}),
      ...(d.unit===undefined||form==='list'?{}:{unit:choice(d.unit,'目盛りの単位（unit）',F.UNITS,where)}),...(d.direction===undefined||form!=='list'?{}:{direction:choice(d.direction,'時間軸の向き（direction）',['horizontal','vertical'],where)})};
  }
  function frame(d,where){
    const form=choice(d.form,'枠の形（form）',[...Object.keys(frames),'map'],where),out={form,title:string(d.title,'図の題',limits.title,where),source:string(d.source,'図の出典',limits.source,where)};
    if(['map','matrix'].includes(form))Object.assign(out,filled({xAxis:string(d.xAxis,'横軸の名前',limits.label,where),yAxis:string(d.yAxis,'縦軸の名前',limits.label,where)}));
    if(form==='map'){
      out.points=list(d.points,'図の点',limits.points,where).map((p,i)=>{
        const name=`${i+1}番目の点の`;if(!isObject(p))throw new Error(`${where}${name}形式が不正です。`);
        for(const k of ['x','y'])if(typeof p[k]!=='number'||!Number.isFinite(p[k])||Math.abs(p[k])>limits.value)throw new Error(`${where}${name}${k==='x'?'横':'縦'}の値が不正です。`);
        return {...filled({head:string(p.head,name+'名前',limits.label,where)}),x:p.x,y:p.y};
      });
      if(d.own!==undefined){if(!(Number.isInteger(d.own)&&d.own>=0&&d.own<out.points.length))throw new Error(where+'自社の番号（own）が不正です。');out.own=d.own}
      if(d.ordinal!==undefined){if(!Array.isArray(d.ordinal)||new Set(d.ordinal).size!==d.ordinal.length||!d.ordinal.every(k=>k==='x'||k==='y'))throw new Error(where+'順番だけの軸（ordinal）が不正です。');if(d.ordinal.length)out.ordinal=[...d.ordinal].sort()}
      return out;
    }
    const count=frames[form].cells.length;if(!Array.isArray(d.cells)||d.cells.length!==count)throw new Error(`${where}図の区画（cells）は${count}個にしてください。`);
    out.cells=d.cells.map((c,i)=>{if(!isObject(c))throw new Error(`${where}${i+1}番目の区画の形式が不正です。`);return filled({head:string(c.head,`${i+1}番目の区画の名前`,limits.head,where),body:string(c.body,`${i+1}番目の区画の内容`,limits.body,where)})});
    if(out.cells.every(c=>!Object.keys(c).length))throw new Error(where+'図の中身が1つもありません。');
    return out;
  }
  // 関係図で、要素どうしのつながりを持つ形と、親を持つ形。
  const linked=['graph','lanes','network'],nested=['tree','mind','fishbone'],centred=['tree','mind','hub','fishbone'];
  function relation(d,where){
    const form=choice(d.form,'関係図の形（form）',['tree','graph','lanes','mind','hub','network','pyramid','venn','fishbone'],where),has=(v,n)=>Number.isInteger(v)&&v>=0&&v<n;
    const nodes=list(d.nodes,'図の要素',limits.nodes,where).map((s,i)=>{
      const name=`${i+1}番目の要素の`;if(!isObject(s))throw new Error(`${where}${name}形式が不正です。`);
      const out=filled({head:string(s.head,name+'名前',limits.head,where),body:string(s.body,name+'説明',limits.body,where),...(['graph','lanes'].includes(form)?{group:string(s.group,name+'区画',limits.head,where),image:string(s.image,name+'画像',40,where)}:{})});
      if(!out.head&&!out.body)throw new Error(`${where}${name}名前がありません。`);if(s.ask===true&&form==='graph')out.ask=true;
      if(nested.includes(form)&&s.parent!==undefined){if(!has(s.parent,d.nodes.length)||s.parent===i)throw new Error(`${where}${name}親の番号（parent）が不正です。`);out.parent=s.parent}
      return out;
    });
    for(let i=0;i<nodes.length;i++){let v=i,n=0;while(nodes[v].parent!==undefined&&n<=nodes.length){v=nodes[v].parent;n++}if(n>nodes.length)throw new Error(`${where}${i+1}番目の要素は、親のつながりが輪になっています。`)}
    if(form==='venn'&&(nodes.length<2||nodes.length>3))throw new Error(where+'ベン図の円は、2個か3個にしてください。');
    const out={form,title:string(d.title,'関係図の題',limits.title,where),source:string(d.source,'関係図の出典',limits.source,where),...(d.direction===undefined?{}:{direction:choice(d.direction,'関係図の向き（direction）',['down','right'],where)}),nodes};
    if(linked.includes(form)){
      if(d.links!==undefined&&!Array.isArray(d.links))throw new Error(where+'つながり（links）の形式が不正です。');if(d.links?.length>limits.links)throw new Error(`${where}つながりは${limits.links}本までです。`);
      out.links=(d.links??[]).map((l,i)=>{if(!isObject(l)||!has(l.from,nodes.length)||!has(l.to,nodes.length)||l.from===l.to)throw new Error(`${where}${i+1}番目のつながりの、元か先が不正です。`);return {from:l.from,to:l.to,...filled({label:string(l.label,`${i+1}番目のつながりの名前`,limits.label,where)})}});
      if(d.showLabels===false)out.showLabels=false;
    }
    return Object.assign(out,filled({...(centred.includes(form)?{center:string(d.center,'中心の言葉',limits.head,where)}:{}),...(form==='venn'?{overlap:string(d.overlap,'重なりの言葉',limits.head,where)}:{})}));
  }
  const kinds={table,chart,cards,flow,timeline,frame,relation};
  // 保存データの部品を検証する。不正なら、場所を付けて知らせる。
  function normalize(source,where=''){
    if(typeof source.part!=='string'||!Object.hasOwn(kinds,source.part))throw new Error(where+'未対応の部品です。');
    if(!isObject(source.data))throw new Error(where+labels[source.part]+'の元データ（data）がありません。');
    return {part:source.part,data:{...kinds[source.part](source.data,where),...(source.data.lang==='en'?{lang:'en'}:{}),...(source.data.digits==='comma'&&['table','cards'].includes(source.part)?{digits:'comma'}:{})}};
  }

  // ---- 右パネルで直す欄の一覧。画面に依存しない ----
  // 1つの欄は、読み方（get）と書き方（set）を持つ。正しいかは、書いた後に normalize で確かめる。
  function editable({part,data}){
    const field=(key,label,max,get,set,long=false)=>({key,label,max,get,set,long});
    const own=(key,label,max)=>field(key,label,max,d=>d[key]??'',(d,v)=>{d[key]=v});
    const short=(text,n=14)=>{const s=text.replace(/\s+/g,' ').trim();return s.length>n?s.slice(0,n)+'…':s};
    const shift=(d,i)=>{for(const key of ['emphasis','totals'])if(d[key])d[key]=d[key].filter(n=>n!==i).map(n=>n>i?n-1:n);if(d.totals&&!d.totals.length)delete d.totals};
    const amount=(key,label)=>field(key,label,40,d=>d[key]===undefined?'':formatNumber(d[key]),(d,v)=>{const n=cellNumber(v);if(v.trim()&&n===null)throw new Error(`「${short(v)}」は数値ではありません。`);if(v.trim())d[key]=Number(n);else delete d[key]});
    const beside=part==='chart'&&rowText[data.kind],common=[own('title','題',limits.title),own('source','出典',limits.source)];
    if(part==='table')return {
      sections:[{key:'head',label:()=>'題と見出し',fields:[...common,...data.columns.map((c,j)=>field('c'+j,`${j+1}列目の見出し`,limits.label,d=>d.columns[j].label,(d,v)=>{d.columns[j].label=v}))]},
        ...data.rows.map((r,i)=>({key:'r'+i,label:d=>`${i+1}行目 ${short(d.rows[i][0])}`,fields:data.columns.map((c,j)=>field('c'+j,c.label||`${j+1}列目`,limits.cell,d=>d.rows[i][j],(d,v)=>{d.rows[i][j]=v},/\n/.test(r[j])||r[j].length>24)),remove:{label:'この行を削除',run:d=>{d.rows.splice(i,1)}}}))],
      add:{label:'行を追加',key:d=>'r'+d.rows.length,run:d=>{d.rows.push(d.columns.map(()=>''))}}};
    if(part==='chart')return {
      sections:[{key:'head',label:()=>'題、単位、系列の名前',fields:[...common,own('unit','単位',limits.unit),...(data.kind==='combo'?[own('lineUnit','折れ線の単位',limits.unit)]:[]),...(analysis[data.kind]?.options??[]).map(key=>amount(key,optionNames[key])),...data.series.map((s,i)=>field('s'+i,seriesLabel(data,i)??`${i+1}番目の系列の名前`,limits.label,d=>d.series[i].name,(d,v)=>{d.series[i].name=v}))]},
        ...data.categories.map((c,j)=>({key:'r'+j,label:d=>`${j+1} ${short(d.categories[j])}`,fields:[field('name',data.kind==='sankey'?'元':'項目名',limits.label,d=>d.categories[j],(d,v)=>{d.categories[j]=v}),
          ...(beside?[field('beside',beside[1],limits.label,d=>d[beside[0]]?.[j]??'',(d,v)=>{d[beside[0]]??=d.categories.map(()=>'');d[beside[0]][j]=v})]:[]),
          ...data.series.map((s,i)=>field('v'+i,s.name||{scatter:['横の値','縦の値'],bubble:['横の値','縦の値','量']}[data.kind]?.[i]||'数値',40,d=>d.series[i].values[j]===null?'':formatNumber(d.series[i].values[j]),(d,v)=>{
            const n=cellNumber(v);if(v.trim()&&n===null)throw new Error(`「${short(v)}」は数値ではありません。`);d.series[i].values[j]=v.trim()?Number(n):null;
          }))],remove:{label:'この項目を削除',run:d=>{d.categories.splice(j,1);d.series.forEach(s=>s.values.splice(j,1));if(beside)d[beside[0]]?.splice(j,1);shift(d,j)}}}))],
      add:data.kind==='gauge'?null:{label:'項目を追加',key:d=>'r'+d.categories.length,run:d=>{if(beside)d[beside[0]]?.push(data.kind==='sankey'?d.targets.at(-1):'');d.categories.push(data.kind==='sankey'?d.categories.at(-1):`項目${d.categories.length+1}`);d.series.forEach(s=>s.values.push(null))}}};
    if(part==='flow')return {
      sections:[{key:'head',label:()=>'題と出典',fields:[...common,...(data.shape==='cycle'?[own('center','中央の言葉',limits.head)]:data.shape==='arrow'?[own('start','始まり',limits.head),own('goal','終わり',limits.head)]:[])]},
        ...data.steps.map((s,i)=>{const at=(key,label,max,long)=>field(key,label,max,d=>d.steps[i][key]??'',(d,v)=>{d.steps[i][key]=v},long);return {key:'r'+i,label:d=>`${i+1}段目 ${short(d.steps[i].head??'')}`,fields:[at('head','名前',limits.head),at('period','時期',limits.head),at('body','内容',limits.body,true),at('owner','担当',limits.head)],
          remove:{label:'この段を削除',run:d=>{d.steps.splice(i,1);if(d.current===i)delete d.current;else if(d.current>i)d.current--}}}})],
      add:{label:'段を追加',key:d=>'r'+d.steps.length,run:d=>{d.steps.push({head:`段${d.steps.length+1}`})}}};
    if(part==='frame'&&data.form==='map')return {
      sections:[{key:'head',label:()=>'題と軸',fields:[...common,own('xAxis','横軸の名前',limits.label),own('yAxis','縦軸の名前',limits.label)]},
        ...data.points.map((p,i)=>({key:'r'+i,label:d=>`${i+1} ${short(d.points[i].head??'')}`,fields:[field('name','名前',limits.label,d=>d.points[i].head??'',(d,v)=>{d.points[i].head=v}),...['x','y'].map(k=>field(k,(k==='x'?'横':'縦')+(data.ordinal?.includes(k)?'の順番':'の値'),40,d=>formatNumber(d.points[i][k]),(d,v)=>{const n=cellNumber(v);if(n===null)throw new Error(`「${short(v)}」は数値ではありません。`);d.points[i][k]=Number(n)}))],
          remove:{label:'この点を削除',run:d=>{d.points.splice(i,1);if(d.own===i)delete d.own;else if(d.own>i)d.own--}}}))],
      add:{label:'点を追加',key:d=>'r'+d.points.length,run:d=>{const last=d.points.at(-1);d.points.push({head:`点${d.points.length+1}`,x:last.x,y:last.y})}}};
    if(part==='relation'){
      // 名前で、ほかの要素を指す。同じ名前があるときは、番号で見分ける。
      const same=s=>s.normalize('NFKC').replace(/\s/g,''),nameOf=(d,i)=>{const s=d.nodes[i].head??d.nodes[i].body.split('\n')[0];return d.nodes.some((o,k)=>k!==i&&same(o.head??'')===same(s))?`${s}（${i+1}）`:s};
      const seek=(d,v)=>{const i=d.nodes.findIndex((_,k)=>same(nameOf(d,k))===same(v));if(i<0)throw new Error(`「${short(v)}」という名前の要素がありません。`);return i};
      const parent=nested.includes(data.form),zone=data.form==='lanes'?'担当':'区画',group=data.form==='lanes'||data.form==='graph'&&!data.nodes.some(s=>s.ask);
      return {
        sections:[{key:'head',label:()=>'題と出典',fields:[...common,...(centred.includes(data.form)?[own('center',data.form==='tree'?'いちばん上の言葉':data.form==='fishbone'?'結果':'中心の言葉',limits.head)]:[]),...(data.form==='venn'?[own('overlap','重なりの言葉',limits.head)]:[])]},
          ...data.nodes.map((s,i)=>{const at=(key,label,max,long)=>field(key,label,max,d=>d.nodes[i][key]??'',(d,v)=>{d.nodes[i][key]=v},long);return {key:'r'+i,label:d=>`${i+1} ${short(nameOf(d,i))}`,fields:[{...at('head','名前',limits.head),key:'name'},...(parent?[field('parent','親の名前（なければ空）',limits.head+8,d=>d.nodes[i].parent===undefined?'':nameOf(d,d.nodes[i].parent),(d,v)=>{if(v.trim())d.nodes[i].parent=seek(d,v);else delete d.nodes[i].parent})]:[]),...(group?[at('group',zone,limits.head)]:[]),at('body','説明',limits.body,true)],
            remove:{label:'この要素を削除',run:d=>{const up=d.nodes[i].parent,down=n=>n>i?n-1:n;d.nodes.forEach(o=>{if(o.parent===i){if(up===undefined)delete o.parent;else o.parent=up}});d.nodes.splice(i,1);d.nodes.forEach(o=>{if(o.parent!==undefined)o.parent=down(o.parent)});if(d.links)d.links=d.links.filter(l=>l.from!==i&&l.to!==i).map(l=>({...l,from:down(l.from),to:down(l.to)}))}}}}),
          ...(data.links??[]).map((l,i)=>({key:'k'+i,label:d=>`線 ${short(nameOf(d,d.links[i].from),8)} → ${short(nameOf(d,d.links[i].to),8)}`,fields:[...['from','to'].map(k=>field(k,k==='from'?'元':'先',limits.head+8,d=>nameOf(d,d.links[i][k]),(d,v)=>{d.links[i][k]=seek(d,v)})),field('label','線の名前',limits.label,d=>d.links[i].label??'',(d,v)=>{d.links[i].label=v})],remove:{label:'この線を削除',run:d=>{d.links.splice(i,1)}}}))],
        add:data.form==='venn'&&data.nodes.length>2?null:{label:'要素を追加',key:d=>'r'+d.nodes.length,run:d=>{d.nodes.push({head:`要素${d.nodes.length+1}`})}},
        ...(linked.includes(data.form)&&data.nodes.length>1?{more:[{label:'線を追加',key:d=>'k'+d.links.length,run:d=>{d.links.push({from:0,to:1})}}]}:{})};
    }
    if(part==='frame')return {
      sections:[{key:'head',label:()=>data.form==='matrix'?'題と軸':'題と出典',fields:[...common,...(data.form==='matrix'?[own('xAxis','横軸の名前',limits.label),own('yAxis','縦軸の名前',limits.label)]:[])]},
        ...data.cells.map((c,i)=>{const name=(data.lang==='en'?frames[data.form].en:frames[data.form].heads)[i],own=data.form==='matrix'?'':name;return {key:'r'+i,label:d=>short(d.cells[i].head??name),fields:[field('name','区画の名前',limits.head,d=>d.cells[i].head??own,(d,v)=>{if(v.trim()&&v!==own)d.cells[i].head=v;else delete d.cells[i].head}),field('body','内容（1行に1項目）',limits.body,d=>d.cells[i].body??'',(d,v)=>{d.cells[i].body=v},true)]}})],
      add:null};
    if(part==='timeline'){
      const day=(list,i,key,label)=>field(key,label,30,d=>d[list][i][key]?F.dateText(d[list][i][key]):'',(d,v)=>{
        if(!v.trim()&&key==='end'){delete d[list][i].end;return}
        const value=F.readDate(v);if(!value)throw new Error(`「${short(v)}」は日付として読めません。「2027年4月」や「2027年4月1日」のように入力してください。`);d[list][i][key]=value;
      });
      const at=(list,i,key,label,max,long)=>field(key,label,max,d=>d[list][i][key]??'',(d,v)=>{d[list][i][key]=v},long),bars=data.form!=='list';
      const row=(list,i,name,fields)=>({key:(list==='items'?'r':'m')+i,label:d=>`${name}${i+1} ${short(d[list][i].head??'')}`,fields,remove:{label:`この${name}を削除`,run:d=>{d[list].splice(i,1)}}});
      return {
        sections:[{key:'head',label:()=>'題と出典',fields:common},...data.items.map((s,i)=>row('items',i,'項目',[day('items',i,'date',bars?'開始':'日付'),...(bars?[day('items',i,'end','終了')]:[]),at('items',i,'head','名前',limits.head),...(bars?[at('items',i,'lane','分野・担当',limits.head)]:[at('items',i,'body','説明',limits.body,true)])])),
          ...(data.milestones??[]).map((m,i)=>row('milestones',i,'節目',[day('milestones',i,'date','日付'),at('milestones',i,'head','名前',limits.head)]))],
        add:{label:'項目を追加',key:d=>'r'+d.items.length,run:d=>{const last=d.items.at(-1);d.items.push({date:last.date,...(last.end?{end:last.end}:{}),...(last.lane?{lane:last.lane}:{}),head:`項目${d.items.length+1}`})}}};
    }
    const pictured=data.cards.some(c=>c.icon),compared=data.cards.some(c=>c.target||c.previous),slot=(i,key,label,max,long)=>field(key,label,max,d=>d.cards[i][key]??'',(d,v)=>{d.cards[i][key]=v},long);
    return {
      sections:[{key:'head',label:()=>'題と出典',fields:common},
        ...data.cards.map((c,i)=>({key:'r'+i,label:d=>`${i+1}枚目 ${short(d.cards[i].head??d.cards[i].body??'')}`,fields:[...(pictured?[{...slot(i,'icon','絵記号',20),set:(d,v)=>{const name=v.trim();if(name)d.cards[i].icon=iconNames.find(o=>o.label===name)?.id??name;else delete d.cards[i].icon},options:[{id:'',label:'なし'},...iconNames]}]:[]),slot(i,'head','見出し',limits.head),slot(i,'value','数値',limits.label),slot(i,'unit','単位',limits.label),...(compared?[slot(i,'target','目標',limits.label),slot(i,'previous','前回',limits.label)]:[]),slot(i,'body','本文',limits.body,true)],
          remove:{label:'このカードを削除',run:d=>{d.cards.splice(i,1);shift(d,i)}}}))],
      add:{label:'カードを追加',key:d=>'r'+d.cards.length,run:d=>{d.cards.push({head:`見出し${d.cards.length+1}`})}}};
  }

  const seriesLabel=(data,i)=>({scatter:['横軸の名前','縦軸の名前'],bubble:['横軸の名前','縦軸の名前','量の名前']})[data.kind]?.[i];

  // 行、項目、カード、段の並び。1つを別の場所へ移し、強調と今の段も一緒に動かす。
  function move({part,data},from,to){
    const shift=list=>list.splice(to,0,list.splice(from,1)[0]),at=i=>i===from?to:i>from&&i<=to?i-1:i<from&&i>=to?i+1:i;
    if(part==='chart'){shift(data.categories);data.series.forEach(s=>shift(s.values));for(const [key] of Object.values(rowText))if(data[key])shift(data[key])}else shift(data[{table:'rows',cards:'cards',flow:'steps',timeline:'items',frame:'points',relation:'nodes'}[part]]);
    if(['chart','cards'].includes(part))data.emphasis=data.emphasis.map(at);if(data.totals)data.totals=data.totals.map(at);
    if(part==='relation'){for(const s of data.nodes)if(s.parent!==undefined)s.parent=at(s.parent);if(data.links)data.links=data.links.map(l=>({...l,from:at(l.from),to:at(l.to)}))}
    for(const key of ['current','own'])if(data[key]!==undefined)data[key]=at(data[key]);
  }

  // ---- 計算。画面に依存しない ----
  const formatNumber=(n,digits)=>n.toLocaleString('ja-JP',{maximumFractionDigits:12,useGrouping:digits!=='none'});
  // 文字の幅の見積もり。全角は文字の大きさと同じ、半角は0.62倍とみなす。
  const textWidth=(text,size)=>[...text].reduce((n,c)=>n+(/[\u0000-\u00ff\uff61-\uff9f]/.test(c)?.62:1),0)*size;
  // 最後の行が1文字だけになるときは、前の行から文字を送る。行の数は変えない。
  function tidy(rows,width,size,split){
    const last=rows.at(-1),bare=last.replace(/[\s、。，．,.!?！？）」』】〕)\]ー…・]/gu,'');if(rows.length<2||[...bare].length>1||!/[^\u0000-\u00ff]/.test(bare))return rows;
    const text=rows.at(-2)+last,even=rows.length===2;let best=rows.slice(-2);
    for(let w=width-size/2;w>=size*2;w-=size/2){const next=split(text,w);if(next.length!==2||textWidth(next[1],size)>width)break;best=next;if(!even&&[...next[1]].length>=3)break;if(even&&[...next[1]].length>=[...next[0]].length)break}
    return [...rows.slice(0,-2),...best];
  }
  function wrap(text,size,width,single=false){
    const lines=[];
    for(const part of text.split('\n')){
      let line='';
      const rows=[];for(const c of part){if(line&&textWidth(line+c,size)>width){rows.push(line);line=''}line+=c}
      rows.push(line);lines.push(...(single?rows:tidy(rows,width,size,(t,w)=>wrap(t,size,w,true))));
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
  // 誤差が出ないよう、小数は整数と桁数に分けて計算する。数値でなければ null。
  function exact(text){
    const m=/^([+-]?)(\d+)(?:\.(\d+))?$/.exec(text.normalize('NFKC').replace(/[−▲△]/g,'-').replace(/,/g,'').trim());
    return m&&{n:BigInt(m[2]+(m[3]??''))*(m[1]==='-'?-1n:1n),d:(m[3]??'').length};
  }
  const add=all=>{const d=Math.max(0,...all.map(v=>v.d));return {n:all.reduce((n,v)=>n+v.n*10n**BigInt(d-v.d),0n),d}};
  function written({n,d},comma){
    const text=String(n<0n?-n:n).padStart(d+1,'0'),at=text.length-d,whole=text.slice(0,at);
    return (n<0n?'-':'')+(comma?whole.replace(/\B(?=(\d{3})+$)/g,','):whole)+(d?'.'+text.slice(at):'');
  }
  // 計算した値の桁区切りは、元のセルの書き方にそろえる。4桁以上の数がなく決められないときは付ける。
  const usesComma=cells=>cells.some(t=>/[,，]/.test(t))||!cells.some(t=>/\d{4}/.test(t.normalize('NFKC').split('.')[0]));
  // 合計する列の和。
  function totals(data){
    if(!data.columns.some(c=>c.total))return null;
    return data.columns.map((c,j)=>{
      if(!c.total)return null;
      const cells=data.rows.map(r=>r[j]).filter(t=>exact(t));
      return written(add(cells.map(exact)),usesComma(cells));
    });
  }
  // アプリが計算する列を、右端に足す。空欄があって計算できない積と、数値のない行の合計は「—」にする。
  function withComputed(data){
    const c=data.computed;if(!c)return data;
    const comma=usesComma(data.rows.flatMap(r=>c.columns.map(j=>r[j])).filter(t=>exact(t)));
    const result=r=>{
      const all=c.columns.map(j=>exact(r[j])),known=all.filter(Boolean);
      if(c.type==='sum')return known.length?written(add(known),comma):'—';
      if(known.length<all.length)return '—';
      const out=known.reduce((a,b)=>({n:a.n*b.n,d:a.d+b.d}),{n:1n,d:0});while(out.d&&out.n%10n===0n){out.n/=10n;out.d--}
      return written(out,comma);
    };
    const label=words(data)[c.type==='sum'?'total':'amount']+(c.unit?data.lang==='en'?` (${c.unit})`:`（${c.unit}）`:'');
    return {...data,columns:[...data.columns,{label,...(c.total?{total:true}:{}),align:'right'}],rows:data.rows.map(r=>[...r,result(r)])};
  }
  // カードの値を、目標と前回に比べた文。比はアプリが計算する。単位が割合なら、差をポイントで示す。
  function comparisons(card,data,digits){
    const t=words(data),n=v=>v&&cellNumber(v)!==null?Number(cellNumber(v)):null,value=n(card.value),unit=card.unit??'',show=v=>formatNumber(Number(v.toPrecision(12)),digits),round=v=>(Math.round(v*10)/10).toLocaleString('ja-JP'),signed=v=>(v>0?'+':'')+v;
    return [['target',t.target],['previous',t.previous]].flatMap(([key,label])=>{
      const base=n(card[key]);if(base===null)return [];
      const rate=value===null?'':key==='target'?base>0&&value>=0?t.ofTarget(round(value/base*100)):'':/%|％|パーセント/.test(unit)?t.points(signed(round(value-base))):base>0?`${signed(round((value-base)/base*100))}%`:signed(show(value-base));
      return [[`${label} ${show(base)}${/^[%％]$/.test(unit)?unit:''}`,rate?data.lang==='en'?`(${rate})`:`（${rate}）`:'']];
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
    const own=data.sort?charts.ranked(data):data,plain=data.kind==='bar'&&!data.stack,draw=foot=>plain?bars(own,width,height-foot,sizes,digits):charts.layout(own,width,height-foot,sizes,digits);
    const first=draw(0),notes=[...(first.notes??own.notes??[]),...(data.source?[sourceText(data)]:[])].flatMap(t=>wrap(t,sizes.h5,width)),foot=notes.length?notes.length*lineOf(sizes.h5)+6:0;
    const out=foot?draw(foot):first,from=out.needed+6;
    notes.forEach((text,i)=>out.texts.push({x:0,y:from+lineOf(sizes.h5)*(i+.5),text,size:sizes.h5,tone:'muted',anchor:'start',role:'note'}));
    return {...out,needed:out.needed+foot,source:own};
  }
  const sourceText=data=>words(data).source+': '+data.source;
  // 題、単位、凡例。caption は、単位の代わりに出す文字。
  function head(data,width,sizes,{lines=[],caption}={}){
    const small=sizes.h5,line=lineOf(small),texts=[],legend=[],about=caption??(data.unit?`${words(data).unit}: ${data.unit}`:'');let top=0,fits=true;
    if(data.title){const h=lineOf(sizes.h4);for(const t of wrap(data.title,sizes.h4,width)){texts.push({x:0,y:top+h/2,text:t,size:sizes.h4,bold:true,anchor:'start',role:'title'});top+=h}top+=4}
    if(about){texts.push({x:0,y:top+line/2,text:about,size:small,tone:'muted',anchor:'start',role:'unit'});top+=line+4}
    if(data.series.length>1){
      let x=0;
      data.series.forEach((s,i)=>{const w=18+textWidth(s.name,small);if(x&&x+w>width){x=0;top+=line}if(w>width)fits=false;legend.push({x,y:top+line/2-5,series:i,...(lines[i]?{line:true}:{})});texts.push({x:x+16,y:top+line/2,text:s.name,size:small,anchor:'start',role:'legend'});x+=w+14});
      top+=line+6;
    }
    return {top,texts,legend,fits};
  }
  const charts=makeCharts({wrap,textWidth,scale,lineOf,words,formatNumber,head});
  function bars(data,width,height,sizes,digits){
    const format=n=>formatNumber(n,digits);
    // 値がない棒は描かず、0と見分けられるよう「—」を出す。
    const shown=v=>v===null?'—':format(v);
    const small=sizes.h5,line=lineOf(small),many=data.series.length>1,values=data.series.flatMap(s=>s.values).filter(v=>v!==null),horizontal=data.direction==='horizontal';
    const n=data.categories.length,m=data.series.length,valueWidth=Math.max(...values.map(v=>textWidth(format(v),small)));
    const {top,texts,legend,...start}=head(data,width,sizes);let fits=start.fits;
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
      if(data.showValues&&thick>=small)for(const b of marks)texts.push({x:b.value<0?b.x-5:b.x+b.w+5,y:b.y+b.h/2,text:shown(b.value),size:small,bold:data.emphasis.includes(b.category),anchor:b.value<0?'end':'start',value:true,item:b.category,series:b.series});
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
    if(data.showValues&&valueWidth<=(many?thick+gap:slot-4))for(const b of marks)texts.push({x:b.x+b.w/2,y:b.value<0?b.y+b.h+line/2:b.y-line/2,text:shown(b.value),size:small,bold:data.emphasis.includes(b.category),anchor:'middle',value:true,item:b.category,series:b.series});
    return {width,needed:Math.ceil(y0+plotHeight+negative+nameHeight-1e-6),fits,plot,axis,bars:marks,ticks,texts,legend};
  }

  // ---- 描画。画面、比較、印刷、AIへ渡す画像で同じものを使う ----
  const SVG='http://www.w3.org/2000/svg';
  const html=(tag,style={},text)=>{const e=document.createElement(tag);Object.assign(e.style,style);if(text!==undefined)e.textContent=text;return e};
  const svg=(tag,attributes,text)=>{const e=document.createElementNS(SVG,tag);for(const [k,v] of Object.entries(attributes))e.setAttribute(k,v);if(text!==undefined)e.textContent=text;return e};
  const px=n=>n+'px';
  // 描いたSVGと、その元の配置の対応。PPTXの書き出しが、数値と図形の意味を知るために使う。
  const drawings=new WeakMap(),drawing=el=>drawings.get(el);
  function tableEl(source,width,design,colors){
    // 右端の罫線が枠で切れないよう、格子のときは線の分だけ狭くする。
    const {digits,rules}=design.theme??{},inner=rules==='more'?width-2:width,data=T.tableText(withComputed(source),design.theme,source.digits),{widths,numeric,sum,fits}=columnWidths(data,inner,design.sizes,digits??source.digits),out=html('table',{width:px(inner),fontSize:px(design.sizes.h4),color:colors.text}),group=html('colgroup');
    for(const w of widths)group.append(html('col',{width:px(w)}));
    // 罫線。3色から導いた色があればそれを、なければ補足の文字の色を薄くして使う。
    const edgeLine=alpha=>colors.line??colors.muted+alpha;
    const row=(cells,tag,style)=>{
      const tr=html('tr',style);
      cells.forEach((text,j)=>{
        const strong=data.emphasis.includes(j),cell=html(tag,{textAlign:data.columns[j].align??(numeric[j]?'right':'left'),padding:`6px ${PAD}px`,textWrap:'pretty',fontWeight:tag==='th'||strong||style.total?'700':'400',
          ...(rules==='less'&&tag==='td'?{}:{borderBottom:`1px solid ${rules==='less'?colors.muted:edgeLine('55')}`}),...(rules==='more'?{border:`1px solid ${edgeLine('88')}`}:{}),...(tag==='th'?{background:strong?colors.highlight??colors.accent:colors.surface,color:strong?colors.onHighlight??colors.onAccent:colors.text}:strong?{background:colors.surface}:{})},text);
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
  function barPath({x,y,w,h,value,flat},horizontal){
    const r=flat?0:Math.min(4,w/2,h/2),z=n=>Math.round(n*100)/100;
    const [a,b,c,d]=horizontal?(value<0?[r,0,0,r]:[0,r,r,0]):(value<0?[0,0,r,r]:[r,r,0,0]);
    return `M${z(x+a)} ${z(y)}H${z(x+w-b)}${b?`a${b} ${b} 0 0 1 ${b} ${b}`:''}V${z(y+h-c)}${c?`a${c} ${c} 0 0 1 ${-c} ${c}`:''}H${z(x+d)}${d?`a${d} ${d} 0 0 1 ${-d} ${-d}`:''}V${z(y+a)}${a?`a${a} ${a} 0 0 1 ${a} ${-a}`:''}Z`;
  }
  function chartEl(source,width,height,design,colors){
    const {digits,rules,era}=design.theme??{},data=era?{...source,categories:source.categories.map(c=>T.years(c,era)),series:source.series.map(s=>({...s,name:T.years(s.name,era)})),...Object.fromEntries(Object.values(rowText).filter(([k])=>source[k]).map(([k])=>[k,source[k].map(c=>T.years(c,era))]))}:source;
    const l=barLayout(data,width,height,design.sizes,digits),series=data.kind==='waterfall'?D.signsOf(design):D.seriesOf(design),signs=D.signsOf(design),z=n=>Math.round(n*100)/100,out=svg('svg',{viewBox:`0 0 ${width} ${l.needed}`,role:'img','aria-label':data.title||labels.chart});
    out.style.height=px(l.needed);
    const many=data.series.length>1,horizontal=data.direction==='horizontal';
    // 選んだ背景の上で見えにくい色の棒には、輪郭を付ける。
    const edge=fill=>T.contrast(fill,colors.bg)<3?{stroke:colors.text,'stroke-width':1}:{};
    for(const t of l.ticks)if(rules!=='less'||t.value===0||t.base)out.append(svg('line',{x1:t.x1,y1:t.y1,x2:t.x2,y2:t.y2,...(t.value===0||t.base||!colors.line?{stroke:colors.muted,'stroke-opacity':t.value===0||t.base?1:rules==='more'?.6:.25}:{stroke:colors.line,'stroke-opacity':rules==='more'?1:.6}),'stroke-width':1}));
    // 1系列で強調があるときは、ほかの棒を控えめな色にする。3色から導いた色では、アクセントを強調だけに使い、強調がなければメインで描く。
    const only=D.derives(design)&&!data.emphasis?.length?colors.accent:colors.highlight??colors.accent;
    const paint=i=>i<0?D.restColor(colors):many&&!['scatter','bubble','box'].includes(data.kind)||l.slices||l.colored?series[i%series.length]:only;
    // 塗り、線、点の順に重ねる。点と、隣り合う面の境には、背景色の縁を付ける。
    // ヒートマップの色。値がない所は、面の色にしない。
    // 負の値もある表では、正と負を意味のある2色（signsOf）で塗り分ける。
    const both=D.derives(design)&&(l.shapes??[]).some(s=>s.heat?.down),heat=h=>h?T.mix(colors.bg,h.down?signs[1]:both?signs[0]:colors.accent,.06+h.t*.84):colors.bg;
    const nodes=new Map();
    for(const s of l.shapes??[]){
      const color=s.tone==='rest'?D.restColor(colors):s.tone==='rail'?T.mix(colors.surface,colors.muted,.18):paint(s.series);
      if(s.kind==='cell')out.append(svg('rect',{class:'cell',x:z(s.x),y:z(s.y),width:z(s.w),height:z(s.h),fill:heat(s.heat),...(s.heat?{}:{stroke:colors.muted,'stroke-opacity':.4})}));
      else if(s.kind==='grid')out.append(svg('path',{d:s.d,fill:'none',stroke:colors.muted,'stroke-opacity':s.strong?.7:.3}));
      else if(s.kind==='leader')out.append(svg('path',{class:'leader',d:s.d,fill:'none',stroke:colors.muted,'stroke-opacity':.8}));
      else if(s.kind==='rule'||s.kind==='mark')out.append(svg('path',{class:s.kind,d:s.d,fill:'none',stroke:colors.text,'stroke-width':s.kind==='mark'?3:1.25,...(s.kind==='rule'?{'stroke-dasharray':'5 4'}:{})}));
      else if(s.kind==='arc')out.append(svg('path',{class:'arc',d:s.d,fill:color,...(s.tone?{}:edge(color))}));
      else if(s.kind==='bar')out.append(svg('path',{class:'bar','data-series':s.series,d:barPath({...s,...(data.stack||s.flat?{flat:true}:{})},horizontal&&Boolean(data.stack)),fill:color,...(data.kind==='treemap'&&s.tone?{}:edge(color))}));
      else if(s.kind==='box')out.append(svg('rect',{class:'quartiles',x:z(s.x),y:z(s.y),width:z(s.w),height:z(s.h),fill:T.mix(colors.bg,colors.accent,.35),stroke:colors.text,'stroke-width':1}));
      else if(s.kind==='slice')out.append(svg('path',{class:'slice',d:s.d,fill:color,...(s.gap?{stroke:colors.bg,'stroke-width':2}:edge(color))}));
      else if(s.kind==='area')out.append(svg('path',{class:'area',d:s.d,fill:color,'fill-opacity':s.opacity,...(s.gap?{stroke:colors.bg,'stroke-width':1.5}:{})}));
      else if(s.kind==='line')out.append(svg('path',{class:'line',d:s.d,fill:'none',stroke:color,'stroke-width':2.5,'stroke-linejoin':'round','stroke-linecap':'round'}));
      else out.append(svg('circle',{class:'dot',cx:s.x,cy:s.y,r:s.r,fill:color,...(s.opacity?{'fill-opacity':s.opacity}:{}),stroke:colors.bg,'stroke-width':2}));
      nodes.set(s,out.lastChild);
    }
    for(const b of l.bars??[]){
      if(b.value===null)continue;
      const rest=!many&&data.emphasis.length>0&&!data.emphasis.includes(b.category);
      const fill=many?series[b.series]:rest?D.restColor(colors):only;
      out.append(svg('path',{class:'bar',d:barPath(b,horizontal),fill,...(rest?{}:edge(fill))}));nodes.set(b,out.lastChild);
    }
    for(const k of l.legend){out.append(svg('rect',{x:k.x,y:k.line?k.y+4:k.y,width:k.line?13:11,height:k.line?3:11,rx:k.line?1:2,fill:paint(k.series),...edge(paint(k.series))}));nodes.set(k,out.lastChild)}
    // 線や棒に重なる数字の下には、背景色の面を敷く。文字に縁を付けると、PDFで文字として取り出せなくなる。
    for(const t of l.texts.filter(t=>t.halo)){const w=textWidth(t.text,t.size)+4;out.append(svg('rect',{class:'halo',x:t.x-w/2,y:t.y-t.size*.55,width:w,height:t.size*1.1,rx:2,fill:colors.bg,'fill-opacity':.85}))}
    for(const t of l.texts)out.append(svg('text',{x:t.x,y:t.y,'font-size':t.size,'font-weight':t.bold?700:400,'text-anchor':t.anchor,'dominant-baseline':'central',fill:t.heat?T.pick([colors.text,'#ffffff','#000000'],[heat(t.heat)]):t.on!==undefined?T.pick(['#ffffff',colors.text,'#000000'],[paint(t.on)]):t.tone==='muted'?colors.muted:colors.text},t.text)),nodes.set(t,out.lastChild);
    drawings.set(out,{kind:'chart',data,layout:l,nodes,colors,sizes:design.sizes,digits,width});
    return {el:out,fits:l.fits};
  }
  // ---- カード ----
  // 絵記号。丸い地の上に、線の図形を置く。
  const ICON=52;
  function iconEl(id,colors){
    const out=svg('svg',{class:'icon',viewBox:'0 0 52 52',width:ICON,height:ICON,'aria-hidden':'true'});Object.assign(out.style,{display:'block',flex:'none',width:px(ICON),height:px(ICON)});
    out.append(svg('circle',{cx:26,cy:26,r:26,fill:colors.accent}),svg('path',{d:icons[id],transform:'translate(11 11) scale(1.25)',fill:'none',stroke:colors.onAccent,'stroke-width':1.7,'stroke-linecap':'round','stroke-linejoin':'round'}));return out;
  }
  const CARD={gap:16,arrow:34,pad:14,least:150};
  // カードの列の数と幅。列の数を省いたカードは、枚数と幅から決める。
  function cardLayout(data,width){
    const n=data.cards.length,gap=data.arrow?CARD.arrow:CARD.gap,each=c=>(width-gap*(c-1))/c;
    let columns=data.columns??(n<=3?n:n===4?2:3);
    if(!data.columns)while(columns>1&&each(columns)<CARD.least)columns--;
    return {columns:Math.min(columns,n),gap,width:each(Math.min(columns,n))};
  }
  // 画像の高さ。枠に余りがあれば、文章の分を見積もって残した高さまで、どの画像も同じだけ大きくする。
  function photoHeight(data,width,height,sizes,line){
    const {columns,gap,width:each}=cardLayout(data,width),inner=each-CARD.pad*2,least=Math.round(Math.min(inner*.66,190)),rows=Math.ceil(data.cards.length/columns);
    const count=(text,size)=>text?wrap(text,size,inner).length:0;
    const words=c=>(c.icon?ICON+8:0)+count(c.head,sizes.h4)*sizes.h4*1.4+(c.value?sizes.h1*1.2+4:0)+((c.target?1:0)+(c.previous?1:0))*(sizes.h5*1.4+4)+(c.body?count(c.body,sizes.h4)*sizes.h4*line+4:0)+8;
    const notes=(data.title?count(data.title,sizes.h4)*sizes.h4*1.4+6:0)+(data.source?sizes.h5*2.8+6:0);
    const room=(height-notes-gap*(rows-1))/rows-CARD.pad*2-Math.max(...data.cards.map(words));
    return Math.max(least,Math.floor(Math.min(room,inner*.9)));
  }
  // 土台のカードの飾り。線や帯は要素で描き、PPTXでも図形として読めるようにする。強調したカードは、土台の枠の代わりに強調の枠を付ける。
  function dressCard(card,i,look,colors,marked){
    const s=card.style,strip=(more,color)=>{const e=html('i',{position:'absolute',display:'block',boxSizing:'border-box',background:color,...more});e.className='card-deco';card.append(e)},inner=()=>strip({inset:marked?'2px':'4px',border:`1px solid ${colors.accent}`},'transparent'),line=(width,kind,color)=>{if(!marked){s.border=`${width}px ${kind} ${color}`;s.padding=px(CARD.pad-width)}},out=marked?'-3px':'0',second=i%2?colors.highlight??colors.accent:colors.accent;
    s.background=look.face(i);
    if(look.card==='paper'&&!s.boxShadow)s.boxShadow='0 2px 10px rgba(0, 0, 0, .18)';
    if(look.card==='sticky'&&!s.boxShadow)s.boxShadow='2px 5px 7px rgba(0, 0, 0, .22)';
    if(look.card==='outline')line(2,'solid',colors.accent);
    if(look.card==='hairline')line(1,'solid',colors.accent);
    if(look.card==='chalk')line(2,'dashed',look.line);
    if(look.card==='hard'){line(3,'solid',colors.text);if(!s.boxShadow)s.boxShadow=`4px 4px 0 ${colors.text}`}
    if(look.card==='leftbar')strip({left:out,top:out,bottom:out,width:'7px'},colors.accent);
    if(look.card==='topline')strip({left:out,right:out,top:out,height:'5px'},colors.accent);
    if(look.card==='block')strip({left:out,right:out,top:out,height:'9px'},second);
    if(look.card==='dashed')line(2,'dashed',colors.accent);
    if(look.card==='fat')line(3,'solid',second);
    if(look.card==='penbox')line(2,'solid',second);
    if(look.card==='label'){line(1,'solid',colors.accent);inner()}
    if(look.card==='double'){line(2,'solid',colors.accent);inner()}
    if(look.card==='pinned'){if(!s.boxShadow)s.boxShadow='1px 3px 7px rgba(0, 0, 0, .25)';strip({left:'calc(50% - 6px)',top:marked?'-9px':'-6px',width:'12px',height:'12px',borderRadius:'50%'},second)}
    if(look.card==='column')strip({left:out,top:out,bottom:out,width:'2px'},i%2?colors.accent:colors.text);
    // 左上と右下のかぎ。
    if(look.card==='ticks')for(const [x,y] of [['left','top'],['right','bottom']]){strip({[x]:out,[y]:out,width:'22px',height:'2px'},colors.accent);strip({[x]:out,[y]:out,width:'2px',height:'22px'},colors.accent)}
    // 手で引いた線。長さの向きだけを伸ばすので、どの大きさのカードでも太さが変わらない。
    if(look.card==='wobble'&&!marked)for(const [side,d] of [['top','M0 1.4Q30 -.4 62 1Q84 1.8 100 .6V2.6Q66 3.4 40 2.4Q18 1.6 0 3.4Z'],['bottom','M0 .8Q26 2.4 55 1Q80 0 100 1.6V3.4Q70 2.4 38 3.4Q16 4 0 2.8Z'],['left','M1 0Q-.2 34 1.2 60Q2 82 .8 100H2.8Q3.4 62 2.6 36Q2 16 3 0Z'],['right','M1.4 0Q2.4 28 1 58Q.2 82 1.6 100H3.6Q2.6 66 3.4 40Q4 18 3.2 0Z']]){
      const tall=side==='left'||side==='right',svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),p=document.createElementNS('http://www.w3.org/2000/svg','path');svg.setAttribute('class','card-deco');svg.setAttribute('viewBox',tall?'0 0 4 100':'0 0 100 4');svg.setAttribute('preserveAspectRatio','none');
      Object.assign(svg.style,{position:'absolute',display:'block',[side]:'0',...(tall?{top:'0',width:'4px',height:'100%'}:{left:'0',width:'100%',height:'4px'})});p.setAttribute('d',d);p.setAttribute('fill',look.line);svg.append(p);card.append(svg);
    }
    // 季節と業種のカード。絵は、文字に届かない、上下の余白とカードの外側だけに描く。
    const paint=(more,view,d,fill,stroke,width)=>{const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),p=document.createElementNS('http://www.w3.org/2000/svg','path');svg.setAttribute('class','card-deco');svg.setAttribute('viewBox',view);svg.setAttribute('preserveAspectRatio','none');Object.assign(svg.style,{position:'absolute',display:'block',...more});for(const [k,v] of Object.entries({d,fill,...(stroke?{stroke,'stroke-width':width,'stroke-linecap':'round'}:{})}))p.setAttribute(k,v);svg.append(p);card.append(svg)},off=marked?3:0,at=n=>px(n-off),wide=marked?'calc(100% + 6px)':'100%';
    if(look.card==='petal'){line(1,'solid',colors.accent);paint({right:at(-7),top:at(-7),width:'24px',height:'24px'},'0 0 100 100',D.icons.blossom,second)}
    if(look.card==='towel'){strip({left:out,right:out,top:out,height:'8px'},colors.accent);paint({left:out,top:out,width:wide,height:'8px'},'0 0 160 8',Array.from({length:8},(_,k)=>`M${k*20+10} 0h10v8h-10Z`).join(''),colors.highlight??colors.bg)}
    if(look.card==='fold'&&!marked){strip({left:out,right:out,top:out,height:'2px'},colors.accent);paint({right:out,bottom:out,width:'16px',height:'16px'},'0 0 16 16','M16 0V16H0Z',colors.bg);paint({right:out,bottom:out,width:'16px',height:'16px'},'0 0 16 16','M0 16V0H16Z',T.mix(colors.surface,colors.accent,.45))}
    if(look.card==='snowcap')paint({left:out,top:out,width:wide,height:'11px'},'0 0 200 11','M0 0H200V7Q194 12 186 7Q176 2 168 6Q160 12 150 8Q138 2 128 6Q118 13 106 8Q96 3 86 5Q76 7 68 10Q58 12 50 6Q40 2 30 7Q20 12 12 8Q6 5 0 7Z',T.contrast(colors.bg,'#ffffff')>T.contrast(colors.bg,'#000000')?D.snowOf(colors):'#ffffff');
    if(look.card==='gift'){strip({left:out,right:out,top:out,height:'6px'},second);paint({left:'calc(50% - 18px)',top:at(-10),width:'36px',height:'16px'},'0 0 36 16','M18 11C10 -3 0 0 3 8C5 14 13 12 18 11C23 12 31 14 33 8C36 0 26 -3 18 11ZM15 8H21V14H15Z',second)}
    if(look.card==='noshi'){line(1,'solid',T.mix(colors.bg,colors.accent,.4));strip({left:out,right:out,top:marked?'2px':'5px',height:'2px'},colors.accent);strip({left:out,right:out,top:marked?'-2px':'1px',height:'2px'},colors.highlight??colors.accent);paint({right:at(12),top:at(-4),width:'30px',height:'15px'},'0 0 100 44',D.icons.knot,'none',colors.accent,7)}
    if(look.card==='capsule'){line(1,'solid',colors.accent);paint({left:at(16),top:at(-6),width:'19px',height:'12px'},'0 0 19 12','M19 0H6C-2 0 -2 12 6 12H19Z',colors.accent);paint({left:at(35),top:at(-6),width:'19px',height:'12px'},'0 0 19 12','M0 0H13C21 0 21 12 13 12H0Z',colors.highlight??colors.accent)}
    if(look.card==='draft')for(const [side,near] of [['top','left'],['bottom','left'],['left','top'],['right','top']])strip({[side]:marked?'-3px':'0',[near]:at(-6),...(near==='left'?{right:at(-6),height:'2px'}:{bottom:at(-6),width:'2px'})},colors.accent);
    if(look.card==='index'){strip({left:out,right:out,top:out,height:'3px'},second);paint({left:out,top:at(-9),width:'64px',height:'10px'},'0 0 64 10','M0 10V3Q0 0 3 0H52Q55 0 57 3L64 10Z',second)}
    if(look.card==='course'){strip({left:out,right:out,top:out,height:'2px'},colors.accent);strip({left:out,right:out,top:marked?'1px':'4px',height:'1px'},colors.accent);strip({left:out,right:out,bottom:out,height:'1px'},colors.accent)}
    if(look.card==='gable'){paint({left:out,top:at(-12),width:wide,height:'13px'},'0 0 100 13','M0 12L50 0L100 12V13H0Z',second);strip({left:out,right:out,top:out,height:'3px'},second)}
    if(look.card==='window'){line(1,'solid',colors.accent);strip({left:out,right:out,top:out,height:'11px'},colors.accent);for(const k of [0,1,2])strip({left:at(7+k*9),top:at(3),width:'5px',height:'5px',borderRadius:'50%'},k?T.mix(colors.accent,colors.bg,.7):colors.bg)}
    if(look.card==='rule')strip({left:out,right:out,top:out,height:'2px'},colors.text);
  }
  // カードの外へ出る影と飾りの分の、まわりの空き。
  const GRID_ROOM={hard:'0 5px 7px 0',sticky:'0 5px 7px 0',paper:'0 5px 7px 0',pinned:'7px 5px 7px 2px',petal:'8px 8px 1px 1px',gift:'11px 0 0',noshi:'5px 0 0',capsule:'7px 0 0',draft:'7px',index:'10px 0 0',gable:'13px 0 0'};
  function cardsEl(data,width,height,design,colors,images,own){
    const {columns,gap,width:each}=cardLayout(data,width),{sizes,theme:t={}}=design,inner=each-CARD.pad*2,strong=colors.highlight??colors.accent,ink=colors.accentText??colors.accent;
    const look=D.cardLook(design,colors,own),radius=t.corner||look?D.cornerOf(design)+'px':'6px';
    const box=html('div',{width:px(width),minHeight:px(height),display:'flex',flexDirection:'column',color:colors.text,fontSize:px(sizes.h4)});
    if(data.title)box.append(html('div',{fontWeight:'700',lineHeight:'1.4',paddingBottom:'6px'},data.title));
    // 1列のときは中身の高さ、2列からは全部の高さをそろえる。
    const grid=html('div',{display:'grid',flex:'1',gap:px(gap),gridTemplateColumns:`repeat(${columns},minmax(0,1fr))`,gridAutoRows:columns>1?'1fr':'auto',...(look&&GRID_ROOM[look.card]?{padding:GRID_ROOM[look.card]}:{})});
    const photos=photoHeight(data,width,height,sizes,D.lineHeight(design));
    data.cards.forEach((c,i)=>{
      const marked=data.emphasis.includes(i),image=images[c.image],side=data.photo==='side'&&image,edge=marked?3:0;
      const card=html('div',{position:'relative',boxSizing:'border-box',padding:px(CARD.pad-edge),border:edge?`${edge}px solid ${strong}`:'0',background:colors.surface,borderRadius:radius,display:'flex',flexDirection:side?'row':'column',gap:side?'14px':'8px',minWidth:'0',...(t.shadow?{boxShadow:D.shadow}:{})});
      card.className='card';if(look)dressCard(card,i,look,colors,marked);
      const words=html('div',{display:'flex',flexDirection:'column',gap:'4px',minWidth:'0',flex:side?'1':'none'});
      if(c.head||data.numbered){
        const head=html('div',{display:'flex',gap:'8px',alignItems:'flex-start',fontWeight:'700',lineHeight:'1.4',color:ink});
        if(data.numbered)head.append(html('span',{flex:'none',minWidth:px(sizes.h5*1.3),boxSizing:'border-box',padding:'0 5px',textAlign:'center',borderRadius:'99px',background:colors.accent,color:colors.onAccent,fontSize:px(sizes.h5),lineHeight:px(sizes.h4*1.4)},String(i+1)));
        if(c.head)head.append(html('span',{minWidth:'0'},T.years(c.head,t.era)));
        words.append(head);head.style.textWrap='pretty';
      }
      if(c.value){
        const value=html('div',{lineHeight:'1.2',fontWeight:'700',fontSize:px(sizes.h1),color:ink},t.digits||!data.digits?T.digits(c.value,t.digits):T.cardValue(c));
        if(c.unit)value.append(html('span',{fontSize:px(sizes.h4),marginLeft:'4px',color:colors.text},c.unit));
        words.append(value);
      }
      for(const [base,rate] of comparisons(c,data,t.digits)){ // 入らないときは、かっこの前で折り返す
        const line=html('div',{lineHeight:'1.4',fontSize:px(sizes.h5),color:colors.muted},base+(data.lang==='en'&&rate?' ':''));
        if(rate)line.append(html('span',{display:'inline-block'},rate));words.append(line);
      }
      if(c.body)words.append(html('div',{whiteSpace:'pre-wrap',textWrap:'pretty',lineHeight:'var(--line, 1.18)'},T.years(t.digits||!data.digits?c.body:T.amounts(c.body),t.era)));
      let photo=null;
      if(image){
        // 横に並べるときは、小さい正方形の枠にする。
        photo=html('img',{display:'block',flex:'none',objectFit:data.fit??'contain',...(side?{width:px(Math.min(120,inner*.35)),height:px(Math.min(120,inner*.35))}:{width:'100%',height:px(photos)})});
        photo.src=image;photo.alt='';photo.draggable=false;
      }
      card.append(...[data.photo==='bottom'?[words,photo]:[c.icon?iconEl(c.icon,colors):null,photo,words]].flat().filter(e=>e&&(e!==words||e.children.length)));
      if(data.arrow&&i<data.cards.length-1&&(columns===1||(i+1)%columns)){
        const down=columns===1,size=9;
        card.append(html('div',{position:'absolute',width:'0',height:'0',...(down?{left:'50%',bottom:px(-gap/2-size/2-edge),marginLeft:px(-size),borderLeft:`${size}px solid transparent`,borderRight:`${size}px solid transparent`,borderTop:`${size}px solid ${colors.accent}`}
          :{top:'50%',right:px(-gap/2-size/2-edge),marginTop:px(-size),borderTop:`${size}px solid transparent`,borderBottom:`${size}px solid transparent`,borderLeft:`${size}px solid ${colors.accent}`})}));
      }
      grid.append(card);
    });
    box.append(grid);
    if(data.source)box.append(html('div',{lineHeight:'1.4',fontSize:px(sizes.h5),color:colors.muted,paddingTop:'6px'},sourceText(data)));
    return {el:box,fits:inner>=sizes.h4*4};
  }
  // ---- 流れ図と時間軸。flows.js が決めた位置に描く ----
  const flows=F.make({textWidth,lineOf,words,tidy}),scenes={flow:flows.flow,timeline:flows.timeline,...makeFrames({textWidth,lineOf,words,fold:flows.fold,framed:flows.framed,fitted:charts.fitted,spread:charts.spread,frames}),...makeRelations({textWidth,lineOf,words,fold:flows.fold,framed:flows.framed})};
  const sceneLayout=({part,data},width,height,sizes)=>scenes[part](data,width,height,sizes);
  function sceneEl(part,source,width,height,design,colors,images={}){
    const {theme:t={}}=design,say=v=>typeof v==='string'?T.years(v,t.era):v,plain=['date','end','shape','form','unit','direction','lang','ordinal','image'];
    const shown=o=>Array.isArray(o)?o.map(shown):isObject(o)?Object.fromEntries(Object.entries(o).map(([k,v])=>[k,plain.includes(k)?v:shown(v)])):say(o),data=t.era?shown(source):source;
    const l=sceneLayout({part,data},width,height,design.sizes),out=svg('svg',{viewBox:`0 0 ${width} ${Math.max(1,l.needed)}`,role:'img','aria-label':data.title||labels[part]});out.style.height=px(l.needed);
    const tones={surface:colors.surface,accent:colors.accent,onAccent:colors.onAccent,mark:colors.highlight??colors.accent,onMark:colors.onHighlight??colors.onAccent,muted:colors.muted,none:colors.bg},round=t.corner==='round'?14:D.cornerOf(design),z=n=>Math.round(n*100)/100;
    const edge=fill=>T.contrast(fill,colors.bg)<3?{stroke:colors.text,'stroke-width':1}:{};
    const series=D.seriesOf(design);
    for(const s of l.shapes){
      const fill=tones[s.tone];
      if(s.kind==='band')out.append(svg('rect',{x:s.x,y:z(s.y),width:s.w,height:z(s.h),fill}));
      else if(s.kind==='box')out.append(svg('rect',{class:'step',x:z(s.x+.75),y:z(s.y+.75),width:z(s.w-1.5),height:z(s.h-1.5),rx:s.round?Math.min(s.h/2,26):round,fill,stroke:s.tone==='none'?colors.accent:s.tone==='mark'?fill:colors.muted,'stroke-width':s.tone==='none'?2:1,'stroke-opacity':s.tone==='surface'?.45:1}));
      else if(s.kind==='hex'){const c=Math.min(12,s.h/3),x=s.x+1,y=s.y+1,w=s.w-2,h=s.h-2;out.append(svg('path',{class:'step',d:`M${z(x+c)} ${z(y)}H${z(x+w-c)}L${z(x+w)} ${z(y+h/2)}L${z(x+w-c)} ${z(y+h)}H${z(x+c)}L${z(x)} ${z(y+h/2)}Z`,fill:colors.bg,stroke:colors.accent,'stroke-width':2}))}
      else if(s.kind==='region')out.append(svg('rect',{class:'region',x:z(s.x),y:z(s.y),width:z(s.w),height:z(s.h),rx:round,fill,stroke:colors.muted,'stroke-opacity':.35}));
      else if(s.kind==='ellipse')out.append(svg('ellipse',{class:'step',cx:z(s.x+s.w/2),cy:z(s.y+s.h/2),rx:z(s.w/2),ry:z(s.h/2),fill,...edge(fill)}));
      else if(s.kind==='circle')out.append(svg('circle',{class:'area',cx:z(s.x),cy:z(s.y),r:z(s.r),fill:series[s.series],'fill-opacity':.16,stroke:series[s.series],'stroke-width':2}));
      else if(s.kind==='image'){if(images[s.image])out.append(svg('image',{href:images[s.image],x:z(s.x),y:z(s.y),width:s.w,height:s.h,preserveAspectRatio:'xMidYMid meet'}))}
      else if(s.kind==='chevron')out.append(svg('path',{class:'step',d:s.d,transform:`translate(${z(s.x)} ${z(s.y)})`,fill,...(s.faintly?{'fill-opacity':z(s.faintly)}:{}),...(s.tone==='surface'?{stroke:colors.muted,'stroke-opacity':.45}:edge(fill))}));
      else if(s.kind==='bar')out.append(svg('rect',{class:'span',x:z(s.x),y:z(s.y),width:z(Math.max(1,s.w)),height:z(s.h),rx:Math.min(3,s.w/2),fill,...edge(fill)}));
      else if(s.kind==='dot')out.append(svg('circle',{class:s.badge?'badge':'dot',cx:z(s.x),cy:z(s.y),r:s.r,fill,...(s.badge?{}:{stroke:colors.bg,'stroke-width':2})}));
      else if(s.kind==='diamond')out.append(svg('path',{class:'milestone',d:`M${z(s.x)} ${z(s.y-s.r)}l${s.r} ${s.r}l${-s.r} ${s.r}l${-s.r} ${-s.r}Z`,fill,...edge(fill)}));
      else{
        const p=s.points.map(a=>a.map(z)),[x,y]=p.at(-1),from=[...p].reverse().find(a=>Math.hypot(a[0]-x,a[1]-y)>(s.curve?8:0))??p[0],angle=Math.atan2(y-from[1],x-from[0]),back=7;
        const path=s.arrow?[...p.slice(0,-1).filter(a=>Math.hypot(a[0]-x,a[1]-y)>back),[z(x-Math.cos(angle)*back),z(y-Math.sin(angle)*back)]]:p;
        out.append(svg('path',{class:'link',d:path.map((a,i)=>(i?'L':'M')+a.join(' ')).join(''),fill:'none',stroke:fill,'stroke-width':s.thin?1.75:s.arrow?2.5:s.branch?1.5:1.25,'stroke-opacity':s.faint?.25:1,'stroke-linejoin':'round',...(s.dash?{'stroke-dasharray':'4 3'}:{})}));
        if(s.arrow)out.append(svg('path',{class:'arrow',d:`M${x} ${y}L${z(x-Math.cos(angle-.5)*12)} ${z(y-Math.sin(angle-.5)*12)}L${z(x-Math.cos(angle+.5)*12)} ${z(y-Math.sin(angle+.5)*12)}Z`,fill}));
      }
    }
    const texts=new Map();
    for(const s of l.texts){const w=textWidth(s.text,s.size);if(s.halo)out.append(svg('rect',{class:'halo',x:z(s.x-(s.anchor==='middle'?w/2:s.anchor==='end'?w:0)-2),y:z(s.y-(s.tall??s.size*1.2)/2),width:z(w+4),height:z(s.tall??s.size*1.2),fill:s.on==='bg'?colors.bg:colors.surface}));out.append(svg('text',{x:z(s.x),y:z(s.y),'font-size':s.size,'font-weight':s.bold?700:400,'text-anchor':s.anchor,'dominant-baseline':'central',fill:s.tone?tones[s.tone]:colors.text},say(s.text)));texts.set(out.lastChild,s)}
    drawings.set(out,{kind:part,data,texts});
    return {el:out,fits:l.fits};
  }
  // カードに載せる画像は、ページの画像のブロックを番号で指す。載せた画像は、単独では描かない。
  const cardImages=blocks=>new Set(blocks.flatMap(b=>b.part==='cards'||b.part==='relation'?(b.data.cards??b.data.nodes).map(c=>c.image).filter(Boolean):[]));
  const inCard=blocks=>{const refs=cardImages(blocks);return b=>b.type==='image'&&!b.note&&refs.has(b.ref)};
  const visible=blocks=>{const hidden=inCard(blocks);return blocks.filter(b=>!hidden(b))};
  const imagesOf=blocks=>Object.fromEntries(blocks.filter(b=>b.type==='image'&&b.ref).map(b=>[b.ref,b.src]));
  // 部品の中身。images は、番号から画像を引く表。枠の高さに収まらないときは、必要な高さのまま返す。横に収まらないときは印を付ける。
  function element(b,design,images={}){
    const colors=D.colorsFor(design,b),out=html('div');out.className='part';
    const {el,fits}=b.part==='cards'?cardsEl(b.data,b.w,b.h,design,colors,images,b.colors):b.part==='table'?tableEl(b.data,b.w,design,colors):Object.hasOwn(scenes,b.part)?sceneEl(b.part,b.data,b.w,b.h,design,colors,images):chartEl(b.data,b.w,b.h,design,colors);
    out.append(el);if(!fits)out.dataset.fits='false';
    return out;
  }
  // 入りきらずに省いた数値や名前の知らせの数。狭くしたために増えるなら、その大きさには置かない（layout-body.js）。
  const LEFT=/省いて|名前が入らない|重なるため|omitted|Too small to label/g,omissions=text=>(text.match(LEFT)??[]).length;
  // 画面がないときの、要る高さの見積もり。グラフと図は描くときと同じ計算、表とカードは行数から出す。
  function guess(b,design){
    const {sizes}=design,line=lineOf(sizes.h4),data=b.data,extra=(data.title?line+6:0)+(data.source?lineOf(sizes.h5)*2+6:0);
    if(b.part==='table'){const {widths,fits}=columnWidths(withComputed(data),b.w,sizes),high=cells=>Math.max(...cells.map((t,j)=>Math.ceil(wrap(String(t??''),sizes.h4,Math.max(sizes.h4,widths[j]-PAD*2)).length)))*line+13;return {h:extra+high(data.columns.map(c=>c.label))+data.rows.reduce((n,r)=>n+high(r),0)+(totals(data)?line+14:0),narrow:!fits,less:0}}
    if(b.part==='cards'){const {columns,width}=cardLayout(data,b.w),inner=width-CARD.pad*2,rows=Math.ceil(data.cards.length/columns),count=(t,size)=>t?wrap(t,size,Math.max(size,inner)).length:0,tall=Math.max(...data.cards.map(c=>(c.icon?50:0)+(c.image?Math.min(inner*.66,190):0)+count(c.head,sizes.h4)*line+(c.value?sizes.h1*1.3:0)+((c.target?1:0)+(c.previous?1:0))*lineOf(sizes.h5)+count(c.body,sizes.h4)*line*1.1+CARD.pad*2+12));return {h:Math.max(b.h,extra+tall*rows+CARD.gap*(rows-1)),narrow:inner<sizes.h4*4,less:0}}
    const l=b.part==='chart'?barLayout(data,b.w,b.h,sizes,design.theme?.digits):sceneLayout(b,b.w,b.h,sizes);return {h:l.needed,narrow:!l.fits,less:omissions(l.texts.map(t=>t.text).join('')),size:Math.min(99,...l.texts.map(t=>t.size))};
  }
  // この部品で選べる色。変えても見た目が変わらない色は出さない。
  function colorFields(b,design,images){
    const draw=colors=>element({...b,colors},design,images).outerHTML,now=draw(b.colors);
    return D.colorFields(b).filter(f=>f.key==='fill'||f.look||b.colors?.[f.key]!==undefined||draw({...b.colors,[f.key]:'#12ab34'})!==now);
  }
  const exports={colorFields,omissions,guess,limits,labels,normalize,editable,move,readDate:F.readDate,cellNumber,totals,withComputed,comparisons,cardLayout,inCard,visible,imagesOf,columnWidths,scale,barLayout,charts,sceneLayout,wrap,textWidth,element,drawing,formatNumber,words};
  if(typeof module!=="undefined")module.exports=exports;else root.PdfParts=exports;
})(globalThis);
