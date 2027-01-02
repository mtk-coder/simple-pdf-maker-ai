// テーマ設定（全ページ共通）の項目、検証、色の計算、ロゴとヘッダー・フッターの配置。
// 値があるものだけを design.theme に残す。何も設定しない資料は、見た目もAIへの指示も変わらない。画面には依存しない。
(function(root){
  "use strict";
  // 項目の名前、選択肢、置き場所は document-settings.json だけに書く。ここでは、画面が使う形に直す。
  const defs=typeof module!=="undefined"?require('./document-settings.json'):root.DocumentSettings;
  const types={flag:'boolean',words:'textarea'};
  // tab は設定画面の置き場所、now はすぐに反映するか（ないものは次のAI生成から）、ai はAIへ渡すときのまとまり、auto は空欄の表示。
  const fields=defs.document.filter(f=>f.at==='theme').map(f=>({...f,type:types[f.kind]??f.kind,...(f.options?{options:Object.entries(f.options).map(([id,label])=>({id,label}))}:{})}));
  const byKey=new Map(fields.map(f=>[f.key,f]));
  const textLimit=60;
  const defaults={logoPosition:'topRight',logoPages:'all',company:'footerLeft',date:'headerRight',label:'headerLeft'};
  const isHex=v=>typeof v==='string'&&/^#[\da-f]{6}$/i.test(v);
  const isDate=v=>{const m=typeof v==='string'&&/^(\d{4})(?:-(\d\d)(?:-(\d\d))?)?$/.exec(v);return Boolean(m)&&(!m[2]||m[2]>=1&&m[2]<=12)&&(!m[3]||m[3]>=1&&Number(m[3])<=new Date(Date.UTC(m[1],m[2],0)).getUTCDate())};
  const limitOf=f=>f.limit??textLimit;
  function valid(f,v){
    if(f.type==='color')return isHex(v);
    if(f.type==='choice')return f.options.some(o=>o.id===v);
    if(f.type==='boolean')return v===true;
    if(f.type==='date')return isDate(v);
    if(f.type==='logo')return v!==null&&typeof v==='object'&&typeof v.id==='string'&&/^[\w-]{1,40}$/.test(v.id)&&Number.isFinite(v.ratio)&&v.ratio>=.05&&v.ratio<=50;
    return typeof v==='string'&&v.trim()!==''&&v.length<=limitOf(f);
  }
  // 3色（ベース、メイン、アクセント）。ほかの色は、この3つから計算する。
  const three=['bgColor','mainColor','accentColor'];
  // 正しい値だけを残す。1つもなければ null。
  // colorSet は、3色から導く計算を使う印。3色のどれかを変えたときに付ける。印のない以前の資料は、前の計算のまま開き、見た目を変えない。
  function normalize(t){
    const out={};
    if(t!==null&&typeof t==='object')for(const f of fields)if(Object.hasOwn(t,f.key)&&valid(f,t[f.key]))out[f.key]=f.type==='logo'?{id:t.logo.id,ratio:t.logo.ratio}:t[f.key];
    if(t?.colorSet===1&&three.some(k=>out[k]))out.colorSet=1;
    return Object.keys(out).length?out:null;
  }
  // 値を1つ変える。空にした項目は消し、全部が空なら theme ごと消す。
  function set(design,key,value){
    const next=normalize({...design.theme,[key]:value,...(three.includes(key)?{colorSet:1}:{})});
    if(next)design.theme=next;else delete design.theme;
  }

  // ---- 色 ----
  const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
  const mix=(a,b,t)=>'#'+rgb(a).map((v,i)=>Math.round(v*(1-t)+rgb(b)[i]*t).toString(16).padStart(2,'0')).join('');
  const luminance=h=>rgb(h).map(v=>v/255).map(c=>c<=.03928?c/12.92:((c+.055)/1.055)**2.4).reduce((s,c,i)=>s+c*[.2126,.7152,.0722][i],0);
  const contrast=(a,b)=>{const [x,y]=[luminance(a),luminance(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05)};
  const reads=(color,grounds,least=4.5)=>grounds.every(g=>contrast(color,g)>=least);
  // 候補のうち、どの面でも読める最初の色。なければ、黒か白のうち差の大きいほう。
  const pick=(candidates,grounds)=>candidates.find(c=>reads(c,grounds))??['#000000','#ffffff'].sort((a,b)=>Math.min(...grounds.map(g=>contrast(b,g)))-Math.min(...grounds.map(g=>contrast(a,g))))[0];
  // 色合いを残したまま、読める濃さになるまで黒か白へ寄せる。
  function adjust(color,grounds,least=4.5){
    const to=pick([],grounds);
    for(let t=0;t<1;t+=.05){const c=mix(color,to,t);if(reads(c,grounds,least))return c}
    return to;
  }
  // テンプレートの配色に、選んだ色を重ねる。accentText と highlightText は、同じ色を文字に使うときの読める濃さ。
  // grounds は、背景と面のほかに文字が載りうる色（模様の色など）。いくつでも渡せる。文字の色は、その全部の上で読めるものにする。
  function colors(base,theme,grounds=[]){
    if(!theme?.mainColor&&!theme?.accentColor&&!theme?.bgColor)return base;
    if(theme.colorSet)return derive(theme.bgColor??base.bg,theme.mainColor??base.accent,theme.accentColor??theme.mainColor??base.accent,grounds);
    const bg=theme.bgColor??base.bg,accent=theme.mainColor??base.accent;
    let surface=theme.mainColor||theme.bgColor?mix(bg,accent,.09):base.surface;
    let text=pick([base.text,'#1b2634','#ffffff'],[bg,surface]);
    if(!reads(text,[bg,surface])){surface=bg;text=pick([base.text],[bg])}
    let muted=base.muted;for(let t=.35;!reads(muted,[bg,surface]);t-=.05)muted=mix(text,bg,Math.max(0,t));
    const highlight=theme.accentColor??accent;
    return {bg,surface,accent,onAccent:pick(['#ffffff',text],[accent]),text,muted,highlight,onHighlight:pick(['#ffffff',text],[highlight]),accentText:adjust(accent,[bg,surface]),highlightText:adjust(highlight,[bg,surface])};
  }
  // 3色から、1組の色を決まった計算で導く。選んだ3色（bg、accent、highlight）は変えず、読めない組み合わせでは文字の側を変える。
  // surface はカードや表の見出しの淡い面、line は罫線と目盛り、muted は補足の文字。文字（text、muted、accentText、highlightText）は、
  // bg、surface、grounds の全部との差を4.5以上に保つ。明るい色と暗い色が混ざり、どの色でも届かないときは、いちばん差の大きい黒か白にする。届いたかは worst で確かめられる。
  const greys=Array.from({length:256},(_,i)=>'#'+i.toString(16).padStart(2,'0').repeat(3));
  // 候補、黒か白、灰色の順に、全部の上で読める色を探す。どこにもなければ、差の大きい黒か白。
  const solve=(candidates,on)=>{const c=pick(candidates,on);return reads(c,on)?c:greys.find(g=>reads(g,on))??c};
  const derived=new Map();
  function derive(bg,accent,highlight,grounds=[]){
    const key=[bg,accent,highlight,...grounds].join();if(derived.has(key))return derived.get(key);
    const dark=luminance(bg)<.18,ink=dark?mix('#ffffff',accent,.06):mix('#14181f',accent,.18);
    let surface=mix(bg,accent,.09);
    // メインがベースに近すぎて面が見えないときは、文字の色を混ぜる。
    if(contrast(surface,bg)<1.06)surface=mix(bg,ink,.07);
    let on=[bg,surface,...grounds],text=pick([ink],on);if(!reads(text,on)){surface=bg;on=[bg,...grounds];text=solve([ink],on)}
    let muted=text;for(let t=.4;t>0;t-=.05){const c=mix(text,mix(bg,accent,.25),t);if(reads(c,on)){muted=c;break}}
    const over=c=>pick(['#ffffff',text],[c]),word=c=>{const near=adjust(c,on);return reads(near,on)?near:text};
    const out={bg,surface,accent,onAccent:over(accent),text,muted,line:mix(bg,mix(text,accent,.5),.3),highlight,onHighlight:over(highlight),accentText:word(accent),highlightText:word(highlight)};
    if(derived.size>200)derived.clear();derived.set(key,out);return out;
  }
  // 文字の色と、載りうる色の差のうち、いちばん小さいもの。
  const worst=(c,grounds=[])=>Math.min(...['text','muted','accentText','highlightText'].flatMap(k=>[c.bg,c.surface,...grounds].map(g=>contrast(c[k]??c.accent,g))));
  // 色の見え方。色覚の違い（1型、2型、3型）でも比べ、2色の差はいちばん小さいものを使う。
  const sights=[[[1,0,0],[0,1,0],[0,0,1]],[[.152286,1.052583,-.204868],[.114503,.786281,.099216],[-.003882,-.048116,1.051998]],[[.367322,.860646,-.227968],[.280085,.672501,.047413],[-.01182,.04294,.968881]],[[1.255528,-.076749,-.178779],[-.078411,.930809,.147602],[.004733,.691367,.3039]]];
  const seen=h=>{const c=rgb(h).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return sights.map(m=>{const [r,g,b]=m.map(row=>Math.max(0,Math.min(1,row.reduce((n,v,i)=>n+v*c[i],0)))),l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),e=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);return [.2104542553*l+.793617785*e-.0040720468*s,1.9779984951*l-2.428592205*e+.4505937099*s,.0259040371*l+.7827717662*e-.808675766*s]})};
  const apart=(a,b)=>Math.min(...a.map((p,i)=>Math.hypot(...p.map((v,j)=>v-b[i][j]))));
  // グラフの系列の色。1つ目がメイン、2つ目がアクセントで、残りは2色の濃淡と中間の色から、先に選んだ色といちばん見分けやすいものを順に選ぶ。
  // どれも、背景と面、extra（模様の色）との差を3以上にする。
  const sets=new Map();
  function series(c,count=6,extra=[]){
    const key=[c.bg,c.accent,c.highlight,...extra].join();if(sets.has(key))return sets.get(key);
    const grounds=[c.bg,c.surface,...extra],clear=h=>adjust(h,grounds,3),main=clear(c.accent),out=[main],views=[seen(main)];
    const add=h=>{out.push(h);views.push(seen(h))},far=h=>{const v=seen(h);return Math.min(...views.map(w=>apart(v,w)))};
    const second=clear(c.highlight);if(far(second)>=.08)add(second);
    const hues=[c.accent,c.highlight,mix(c.accent,c.highlight,.5),c.muted],pool=[...new Set(hues.flatMap(h=>[h,...[.2,.4,.6,.8].flatMap(t=>[mix(h,'#000000',t),mix(h,'#ffffff',t)])]))].filter(h=>reads(h,grounds,3));
    while(out.length<count){const next=pool.map(h=>[far(h),h]).sort((a,b)=>b[0]-a[0])[0];add(next?.[0]>0?next[1]:c.text)}
    if(sets.size>200)sets.clear();sets.set(key,out);return out;
  }
  // 部品1つに選んだ色（design.js の partColors）を、配色に重ねる。選んでいない色はテーマのまま使い、選んだ色の上に載る文字だけを読める色に直す。
  // grounds は、背景を選んでいない部品の文字の下に来る、模様の色。
  function withOwn(c,own,grounds=[]){
    if(!own||!Object.keys(own).length)return c;
    const bg=isHex(own.fill)?own.fill:c.bg,clear=own.surface==='transparent',surface=clear?bg:own.surface??c.surface,accent=own.accent??c.accent,text=own.text??c.text;
    const below=isHex(own.fill)?[]:grounds;let muted=c.muted;if(own.text||own.fill)for(let t=.35;t>=0;t-=.05){muted=mix(text,bg,t);if(reads(muted,[bg,...below]))break}
    const on=pick(['#ffffff',text],[accent]);
    return {...c,...(c.line?{line:mix(bg,mix(text,accent,.5),.3)}:{}),bg,surface:clear?'transparent':surface,accent,text,muted,...(own.accent?{onAccent:on,highlight:accent,onHighlight:on}:{}),accentText:adjust(accent,[bg,surface,...below])};
  }
  // 選んだ色のままでは読みにくく、文字色を変えた組み合わせ。
  function colorWarnings(c){
    return [['メイン','accent'],['アクセント','highlight']].filter(([,k])=>c[k+'Text']&&c[k+'Text']!==c[k]&&c[k]!==c.bg&&(k==='accent'||c.highlight!==c.accent)).map(([name])=>name);
  }

  // ---- 表記。描くときだけ書き換え、元の値は変えない ----
  // 元号の始まり。年だけでは1つに決まらない改元の年は、月日まで分かるときだけ和暦にする。
  const eras=[['令和',2019,5,1],['平成',1989,1,8],['昭和',1926,12,25],['大正',1912,7,30],['明治',1868,10,23]];
  function toEra(y,m,d){
    const begin=eras.find(e=>e[1]===y),from=n=>n===1?'元':String(n);
    if(begin){
      if(!m||(m===begin[2]&&!d&&begin[3]>1))return null;
      if(m>begin[2]||(m===begin[2]&&(d??1)>=begin[3]))return begin[0]+'元';
    }
    const own=eras.find(e=>e[1]<y);return own?own[0]+from(y-own[1]+1):null;
  }
  const half=s=>s.normalize('NFKC');
  // 文章の中の「2027年」「令和9年」を、選んだ書き方にする。
  function years(text,era){
    if(era==='japanese')return text.replace(/(?:西暦)?(?<![\d０-９.,])([12１２][\d０-９]{3})年(?!間)(?:(\s*)([\d０-９]{1,2})月(?:(\s*)([\d０-９]{1,2})日)?)?/g,(all,y,a,m,b,d)=>{
      const name=toEra(Number(half(y)),m&&Number(half(m)),d&&Number(half(d)));
      return name?name+'年'+(m?a+m+'月'+(d?b+d+'日':''):''):all;
    });
    if(era==='western')return text.replace(/(令和|平成|昭和|大正|明治)\s*(元|[\d０-９]{1,2})年/g,(_,name,n)=>eras.find(e=>e[0]===name)[1]+(n==='元'?1:Number(half(n)))-1+'年');
    return text;
  }
  const amount=/^(\s*[¥￥$+＋\-−▲△]{0,2})([\d０-９]+|[\d０-９]{1,3}(?:[,，][\d０-９]{3})+)((?:[.．][\d０-９]+)?\s*(?:円|千円|万円|億円|ドル|人|名|件|個|台|本|枚|社|%|％)?\s*)$/;
  const isYear=text=>/^\s*(19\d\d|20\d\d|2100)\s*$/.test(half(text));
  // 数だけのセルの桁区切りをそろえる。0で始まる番号は変えない。
  function digits(text,rule){
    const m=rule&&amount.exec(text);if(!m||/^[0０]./.test(m[2]))return text;
    const plain=m[2].replace(/[,，]/g,'');
    return m[1]+(rule==='comma'?plain.replace(/[\d０-９](?=(?:[\d０-９]{3})+$)/g,'$&,'):plain)+m[3];
  }
  // 桁区切りの既定。新しく作った表とカード（digits が comma のもの）で、テーマの設定がないときに使う。
  // 数量だと分かるものだけに付け、年、番号、電話番号などは入力のまま残す。
  const codeName=/番号|番地|コード|型番|型式|品番|電話|携帯|内線|郵便|〒|口座|ロット|シリアル|製番|会員|号室|パスワード|暗証|^\s*(?:no|id|tel|fax|phone|url|sku|code|zip|isbn|jan)\b|(?:number|code)\s*$/i;
  const yearName=/年$|年度|西暦|設立|創業|創立|開業|開店|year|founded|since/i;
  const amountName=/金額|価格|単価|費用|料金|売上|利益|予算|原価|合計|数量|人数|件数|個数|来客|数$|額$|[（(](?:円|人|名|件|個|台|本|枚|社|kg|km|m)|price|amount|cost|sales|total|quantity|count/i;
  const counted='千円|百万円|万円|億円|円|ドル|人|名|件|個|台|本|枚|社|店|席|組|部|回|冊|箱|袋|点|食|杯|kg|km|yen|people|customers|visitors|units|dollars';
  // 文章の中の「30000円」のように、数える言葉が続く数だけにそろえる。
  const amounts=text=>text.replace(new RegExp(`(?<![\\d０-９A-Za-z.,．，:/#_\\-－第])([1-9１-９][\\d０-９]{3,})(?=(?:[.．][\\d０-９]+)?\\s*(?:${counted})(?![A-Za-z]))`,'g'),s=>digits(s,'comma'));
  const cardValue=({head='',value,unit=''})=>codeName.test(half(head))||/^\s*(年|号|番|版)/.test(unit)||(isYear(value)&&(yearName.test(half(head))||!unit&&!amountName.test(half(head))))?value:digits(value,'comma');
  function commaTable(data){
    const quantity=data.columns.map((c,j)=>{
      const name=half(c.label),filled=data.rows.map(r=>r[j]).filter(t=>t.trim()),numeric=filled.length>0&&filled.every(t=>amount.test(t)||/^[\s\-–—ー―]*$/.test(t));
      if(c.total||data.computed&&(j===data.columns.length-1||data.computed.columns.includes(j)))return 'yes';
      if(codeName.test(name)||yearName.test(name)&&filled.some(isYear))return 'no';
      return amountName.test(name)?'yes':numeric&&!filled.every(isYear)?'yes':'maybe';
    });
    // 「項目と内容」の表では、行の見出しで見分ける。
    const show=(text,j,row)=>{
      const name=half(row[0]);
      if(quantity[j]==='no'||j>0&&(codeName.test(name)||isYear(text)&&yearName.test(name)))return text;
      return quantity[j]==='yes'||amount.test(text)&&!isYear(text)&&j>0&&/[^\d０-９,，.．\s]/.test(text)?digits(text,'comma'):amounts(text);
    };
    return {...data,rows:data.rows.map(r=>r.map((t,j)=>show(t,j,r)))};
  }
  // 表の見せ方。年や番号の列には、桁区切りを付けない。standard は、その表に残した桁区切りの既定。
  function tableText(data,{era,digits:rule}={},standard){
    if(!rule&&standard==='comma')return tableText(commaTable(data),{era});
    if(!era&&!rule)return data;
    const asIs=data.columns.map((c,j)=>{
      const filled=data.rows.map(r=>r[j]).filter(t=>amount.test(t));
      return /番号|コード|型番|電話|郵便|^\s*(no\.?|id)\s*$/i.test(half(c.label))||(filled.length>0&&filled.every(isYear));
    });
    const show=(text,j,row)=>years(rule&&!asIs[j]&&!(isYear(text)&&/年度?\s*$/.test(row[0]))?digits(text,rule):text,era);
    return {...data,columns:data.columns.map(c=>({...c,label:years(c.label,era)})),rows:data.rows.map(r=>r.map((t,j)=>show(t,j,r)))};
  }

  // ---- ロゴとヘッダー・フッター ----
  const LOGO={w:140,h:36},GAP=12;
  const showDate=value=>value.split('-').map((p,i)=>Number(p)+'年月日'[i]).join('');
  const textWidth=(text,size)=>[...text].reduce((n,c)=>n+(/[\u0000-\u00ff\uff61-\uff9f]/.test(c)?.62:1),0)*size;
  // アプリが紙面の端に描くもの。items は描く位置、top と bottom は本文に使えない高さ、fits は文字どうしが重ならないか。
  // base は、デザインの土台の決まり。edge は文字を置かない端の幅、lead はヘッダーの右側を空ける幅、frame は飾り方。土台のない資料では渡さない。
  const ways={slash:(n,total)=>['',` / ${total}`],dash:()=>['— ',' —']};
  function frame({theme,size,width,height,margin,number,total=number,title,cover,base}){
    const bare=base?{items:[],top:base.edge.top,bottom:base.edge.bottom,fits:true}:null;
    if(!theme)return bare;
    const value=key=>theme[key]??defaults[key],shown=!cover||theme.frameOnCover;
    const [before,after]=ways[base?.frame]?.(number,total)??['',''],pageText=before+number+after;
    const words=!shown?[]:[['label',theme.labelText],['docTitle',title],['company',theme.companyText],['date',theme.dateText&&years(showDate(theme.dateText),theme.era)],['pageNumber',pageText]].filter(([k,t])=>value(k)&&t);
    const logo=theme.logo&&(cover||value('logoPages')==='all')?value('logoPosition'):null;
    if(!words.length&&!logo)return bare;
    const edges=base?{header:base.edge.top,footer:base.edge.bottom}:null,plain=Math.round(Math.max(10,Math.min(32,margin*.45))),line=Math.ceil(size*1.4),items=[];let fits=true;
    const inset={};
    for(const band of ['header','footer']){
      const edge=edges?.[band]??plain,here=words.filter(([k])=>value(k).startsWith(band)),side=logo?.startsWith(band==='header'?'top':'bottom')?(logo.endsWith('Left')?'Left':'Right'):null;
      if(!here.length&&!side){inset[band]=edges?.[band]??0;continue}
      const h=Math.max(here.length?line:0,side?LOGO.h:0),y=band==='header'?edge:height-edge-h;
      const ratio=theme.logo?.ratio??1,lw=Math.round(Math.min(LOGO.w,LOGO.h*ratio)),lh=Math.round(lw/ratio);
      if(side)items.push({kind:'logo',id:theme.logo.id,x:side==='Left'?margin:width-margin-(band==='header'&&!cover?base?.lead??0:0)-lw,y:Math.round(y+(h-lh)/2),w:lw,h:lh});
      const lead=band==='header'&&!cover?base?.lead??0:0,right=width-margin-lead,room=right-margin,used={};
      for(const at of ['Left','Center','Right']){
        const text=here.filter(([k])=>value(k)===band+at).map(([,t])=>t).join('　');
        const skip=side===at?lw+GAP:0;used[at]=skip+(text?Math.ceil(textWidth(text,size))+2:0);
        if(!text)continue;
        // 番号だけの所は、土台の飾り方で、色の丸か四角に入れる。
        const slot=here.filter(([k])=>value(k)===band+at),numbered=slot.at(-1)[0]==='pageNumber',badge=numbered&&slot.length===1&&['circle','box'].includes(base?.frame)?base.frame:null;
        const w=Math.min(room-skip,badge?Math.max(line+4,used[at]-skip+10):used[at]-skip),x=at==='Left'?margin+skip:at==='Right'?right-skip-w:Math.round((width-w)/2);
        items.push({kind:'text',text,align:badge?'center':at.toLowerCase(),size,x,y:Math.round(y+(h-line)/2),w,h:line,...(numbered&&base?{number:[before,String(number),after]}:{}),...(badge?{badge}:{})});
      }
      if(used.Center?Math.max(used.Left,used.Right)+GAP+used.Center/2>room/2:used.Left+used.Right+(used.Left&&used.Right?GAP:0)>room)fits=false;
      const rule=base?.frame==='line'&&here.length&&!cover?5:0;if(rule)items.push({kind:'rule',x:margin,y:band==='header'?y+h+4:y-5,w:room,h:1});
      inset[band]=edge+h+rule+GAP;
    }
    return {items,top:inset.header,bottom:inset.footer,fits};
  }

  // ---- AIへ渡す形 ----
  // 設定した項目だけを、名前の付いた構造で渡す。色は、段階や配色と同じ場所（colors）にも実際の値が入る。
  function describe(theme,frame){
    if(!theme)return null;
    const out={};
    for(const f of fields)if(f.ai&&theme[f.key]!==undefined)(out[f.ai]??={})[f.key]=f.type==='choice'?f.options.find(o=>o.id===theme[f.key]).label:theme[f.key];
    if(frame?.items.length)out.drawnByApp=frame.items.filter(i=>i.kind!=='rule').map(i=>i.kind==='logo'?'ロゴ':i.text);
    return Object.keys(out).length?out:null;
  }
  const exports={three,derive,worst,series,adjust,withOwn,isHex,fields,field:k=>byKey.get(k),defaults,limitOf,normalize,set,colors,years,digits,amounts,cardValue,tableText,colorWarnings,contrast,pick,mix,frame,describe,textWidth};
  if(typeof module!=="undefined")module.exports=exports;else root.PdfTheme=exports;
})(globalThis);
