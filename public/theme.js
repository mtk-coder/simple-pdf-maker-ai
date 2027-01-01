// テーマ設定（全ページ共通）の項目、検証、色の計算、ロゴとヘッダー・フッターの配置。項目はここだけに定義し、設定画面はここから作る。
// 値があるものだけを design.theme に残す。何も設定しない資料は、見た目もAIへの指示も変わらない。画面には依存しない。
(function(root){
  "use strict";
  const option=(id,label)=>({id,label});
  const slots=[option('headerLeft','ヘッダー 左'),option('headerCenter','ヘッダー 中央'),option('headerRight','ヘッダー 右'),option('footerLeft','フッター 左'),option('footerCenter','フッター 中央'),option('footerRight','フッター 右')];
  const corners=[option('topLeft','左上'),option('topRight','右上'),option('bottomLeft','左下'),option('bottomRight','右下')];
  // キーと選択肢のIDは保存データに残るので、公開後に変えたり消したりしない。
  // tab は設定画面の置き場所、now はすぐに反映するか（ないものは次のAI生成から）、ai はAIへ渡すときのまとまり、auto は空欄の表示。
  const fields=[
    {key:'mainColor',label:'メイン',type:'color',tab:'look',group:'色',now:true,tone:'accent',ai:'colors'},
    {key:'accentColor',label:'アクセント',type:'color',tab:'look',group:'色',now:true,tone:'highlight',ai:'colors'},
    {key:'bgColor',label:'背景',type:'color',tab:'look',group:'色',now:true,tone:'bg',ai:'colors'},
    {key:'margin',label:'左右の余白',type:'choice',tab:'look',group:'余白',auto:'デザインに合わせる',options:[option('narrow','狭い'),option('normal','標準'),option('wide','広い')],ai:'look'},
    {key:'headingStyle',label:'見出しの飾り',type:'choice',tab:'look',group:'見出し',now:true,options:[option('underline','下線'),option('band','帯'),option('left','左線'),option('none','なし')],ai:'look'},
    {key:'corner',label:'図形の角',type:'choice',tab:'look',group:'図形',now:true,detail:true,options:[option('square','角ばった'),option('round','丸い')],ai:'look'},
    {key:'shadow',label:'図形に影を付ける',type:'boolean',tab:'look',group:'図形',now:true,detail:true,ai:'look'},
    {key:'rules',label:'罫線の量',type:'choice',tab:'look',group:'表とグラフ',now:true,detail:true,options:[option('less','少なめ'),option('normal','標準'),option('more','多め')],ai:'look'},
    {key:'chartColors',label:'系列の色',type:'choice',tab:'look',group:'表とグラフ',now:true,detail:true,options:[option('distinct','見分けやすさ優先'),option('warm','暖色'),option('cool','寒色')],ai:'look'},
    {key:'audience',label:'読み手',type:'text',tab:'text',group:'読み手と目的',suggest:['社内','顧客','取引先','経営層','初心者','専門家','一般の方'],ai:'writing'},
    {key:'purpose',label:'目的',type:'text',tab:'text',group:'読み手と目的',suggest:['提案','報告','説明','案内','依頼','教育','紹介'],ai:'writing'},
    {key:'tone',label:'文体',type:'choice',tab:'text',group:'文章の調子',options:[option('polite','です・ます'),option('plain','である'),option('short','体言止め')],ai:'writing'},
    {key:'amount',label:'情報量',type:'choice',tab:'text',group:'文章の調子',options:[option('less','少なめ（発表用）'),option('normal','標準'),option('more','多め（配布用）')],ai:'writing'},
    {key:'language',label:'AIが書く言語',type:'choice',tab:'text',group:'言語',options:[option('ja','日本語'),option('en','英語')],ai:'writing'},
    {key:'formality',label:'かたさ',type:'choice',tab:'text',group:'文章の調子',detail:true,options:[option('soft','やわらかい'),option('normal','標準'),option('formal','かたい')],ai:'writing'},
    {key:'era',label:'年の書き方',type:'choice',tab:'text',group:'表記のルール',detail:true,options:[option('western','西暦'),option('japanese','和暦')],ai:'notation'},
    {key:'digits',label:'数字の桁区切り',type:'choice',tab:'text',group:'表記のルール',detail:true,options:[option('comma','付ける（1,200）'),option('none','付けない（1200）')],ai:'notation'},
    {key:'useWords',label:'使ってほしい言葉',type:'textarea',limit:200,tab:'text',group:'表記のルール',detail:true,ai:'notation'},
    {key:'avoidWords',label:'避けたい言葉',type:'textarea',limit:200,tab:'text',group:'表記のルール',detail:true,ai:'notation'},
    {key:'logo',label:'ロゴ',type:'logo',tab:'frame',group:'ロゴ',now:true},
    {key:'logoPosition',label:'ロゴの位置',type:'choice',tab:'frame',group:'ロゴ',now:true,auto:'右上',options:corners},
    {key:'logoPages',label:'ロゴを出すページ',type:'choice',tab:'frame',group:'ロゴ',now:true,auto:'全ページ',options:[option('all','全ページ'),option('cover','表紙だけ')]},
    {key:'pageNumber',label:'ページ番号',type:'choice',tab:'frame',group:'ヘッダー・フッター',now:true,auto:'出さない',options:slots},
    {key:'docTitle',label:'資料名',type:'choice',tab:'frame',group:'ヘッダー・フッター',now:true,auto:'出さない',options:slots},
    {key:'companyText',label:'会社名',type:'text',tab:'frame',group:'ヘッダー・フッター',now:true},
    {key:'company',label:'会社名の位置',type:'choice',tab:'frame',group:'ヘッダー・フッター',now:true,auto:'フッター 左',options:slots},
    {key:'dateText',label:'日付',type:'date',tab:'frame',group:'ヘッダー・フッター',now:true},
    {key:'date',label:'日付の位置',type:'choice',tab:'frame',group:'ヘッダー・フッター',now:true,auto:'ヘッダー 右',options:slots},
    {key:'labelText',label:'表示する文字',type:'text',tab:'frame',group:'ヘッダー・フッター',now:true,suggest:['社外秘','部外秘','関係者限り','案']},
    {key:'label',label:'表示する文字の位置',type:'choice',tab:'frame',group:'ヘッダー・フッター',now:true,auto:'ヘッダー 左',options:slots},
    {key:'frameOnCover',label:'表紙にも出す',type:'boolean',tab:'frame',group:'ヘッダー・フッター',now:true},
  ];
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
  // 正しい値だけを残す。1つもなければ null。
  function normalize(t){
    const out={};
    if(t!==null&&typeof t==='object')for(const f of fields)if(Object.hasOwn(t,f.key)&&valid(f,t[f.key]))out[f.key]=f.type==='logo'?{id:t.logo.id,ratio:t.logo.ratio}:t[f.key];
    return Object.keys(out).length?out:null;
  }
  // 値を1つ変える。空にした項目は消し、全部が空なら theme ごと消す。
  function set(design,key,value){
    const next=normalize({...design.theme,[key]:value});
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
  function colors(base,theme){
    if(!theme?.mainColor&&!theme?.accentColor&&!theme?.bgColor)return base;
    const bg=theme.bgColor??base.bg,accent=theme.mainColor??base.accent;
    let surface=theme.mainColor||theme.bgColor?mix(bg,accent,.09):base.surface;
    let text=pick([base.text,'#1b2634','#ffffff'],[bg,surface]);
    if(!reads(text,[bg,surface])){surface=bg;text=pick([base.text],[bg])}
    let muted=base.muted;for(let t=.35;!reads(muted,[bg,surface]);t-=.05)muted=mix(text,bg,Math.max(0,t));
    const highlight=theme.accentColor??accent;
    return {bg,surface,accent,onAccent:pick(['#ffffff',text],[accent]),text,muted,highlight,onHighlight:pick(['#ffffff',text],[highlight]),accentText:adjust(accent,[bg,surface]),highlightText:adjust(highlight,[bg,surface])};
  }
  // 部品1つに選んだ色（design.js の partColors）を、配色に重ねる。選んでいない色はテーマのまま使い、選んだ色の上に載る文字だけを読める色に直す。
  function withOwn(c,own){
    if(!own||!Object.keys(own).length)return c;
    const bg=isHex(own.fill)?own.fill:c.bg,clear=own.surface==='transparent',surface=clear?bg:own.surface??c.surface,accent=own.accent??c.accent,text=own.text??c.text;
    let muted=c.muted;if(own.text||own.fill)for(let t=.35;t>=0;t-=.05){muted=mix(text,bg,t);if(reads(muted,[bg]))break}
    const on=pick(['#ffffff',text],[accent]);
    return {...c,bg,surface:clear?'transparent':surface,accent,text,muted,...(own.accent?{onAccent:on,highlight:accent,onHighlight:on}:{}),accentText:adjust(accent,[bg,surface])};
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
  function frame({theme,size,width,height,margin,number,title,cover}){
    if(!theme)return null;
    const value=key=>theme[key]??defaults[key],shown=!cover||theme.frameOnCover;
    const words=!shown?[]:[['label',theme.labelText],['docTitle',title],['company',theme.companyText],['date',theme.dateText&&years(showDate(theme.dateText),theme.era)],['pageNumber',String(number)]].filter(([k,t])=>value(k)&&t);
    const logo=theme.logo&&(cover||value('logoPages')==='all')?value('logoPosition'):null;
    if(!words.length&&!logo)return null;
    const edge=Math.round(Math.max(10,Math.min(32,margin*.45))),line=Math.ceil(size*1.4),items=[];let fits=true;
    const inset={};
    for(const band of ['header','footer']){
      const here=words.filter(([k])=>value(k).startsWith(band)),side=logo?.startsWith(band==='header'?'top':'bottom')?(logo.endsWith('Left')?'Left':'Right'):null;
      if(!here.length&&!side){inset[band]=0;continue}
      const h=Math.max(here.length?line:0,side?LOGO.h:0),y=band==='header'?edge:height-edge-h;
      const ratio=theme.logo?.ratio??1,lw=Math.round(Math.min(LOGO.w,LOGO.h*ratio)),lh=Math.round(lw/ratio);
      if(side)items.push({kind:'logo',id:theme.logo.id,x:side==='Left'?margin:width-margin-lw,y:Math.round(y+(h-lh)/2),w:lw,h:lh});
      const room=width-margin*2,used={};
      for(const at of ['Left','Center','Right']){
        const text=here.filter(([k])=>value(k)===band+at).map(([,t])=>t).join('　');
        const skip=side===at?lw+GAP:0;used[at]=skip+(text?Math.ceil(textWidth(text,size))+2:0);
        if(!text)continue;
        const w=Math.min(room-skip,used[at]-skip),x=at==='Left'?margin+skip:at==='Right'?width-margin-skip-w:Math.round((width-w)/2);
        items.push({kind:'text',text,align:at.toLowerCase(),size,x,y:Math.round(y+(h-line)/2),w,h:line});
      }
      if(used.Center?Math.max(used.Left,used.Right)+GAP+used.Center/2>room/2:used.Left+used.Right+(used.Left&&used.Right?GAP:0)>room)fits=false;
      inset[band]=edge+h+GAP;
    }
    return {items,top:inset.header,bottom:inset.footer,fits};
  }

  // ---- AIへ渡す形 ----
  // 設定した項目だけを、名前の付いた構造で渡す。色は、段階や配色と同じ場所（colors）にも実際の値が入る。
  function describe(theme,frame){
    if(!theme)return null;
    const out={};
    for(const f of fields)if(f.ai&&theme[f.key]!==undefined)(out[f.ai]??={})[f.key]=f.type==='choice'?f.options.find(o=>o.id===theme[f.key]).label:theme[f.key];
    if(frame)out.drawnByApp=frame.items.map(i=>i.kind==='logo'?'ロゴ':i.text);
    return Object.keys(out).length?out:null;
  }
  const exports={withOwn,isHex,fields,field:k=>byKey.get(k),defaults,limitOf,normalize,set,colors,years,digits,amounts,cardValue,tableText,colorWarnings,contrast,pick,mix,frame,describe,textWidth};
  if(typeof module!=="undefined")module.exports=exports;else root.PdfTheme=exports;
})(globalThis);
