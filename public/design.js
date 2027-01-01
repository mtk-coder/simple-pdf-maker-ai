// 共通デザイン設定の値と、資料への適用。値はこのファイルだけに書く（docs/03-rules.md）。
(function(root){
  "use strict";
  const T=typeof module!=="undefined"?require('./theme.js'):root.PdfTheme;
  const L=typeof module!=="undefined"?require('./look.js'):root.PdfLook;
  const A=typeof module!=="undefined"?require('./arrange.js'):root.PdfArrange;
  // 保存データに残る識別子なので、公開後にキーを変えたり消したりしない。
  const templates={
    original:{label:'指定なし（元の見た目）'},
    business:{label:'ビジネス',guide:'提案書や報告書向け。濃紺の帯や見出しで要点を示し、淡い青の面で情報をまとめる。整然とした格子状の配置。',
      colors:{bg:'#ffffff',surface:'#eaf1f8',accent:'#17456e',onAccent:'#ffffff',text:'#1b2634',muted:'#4a5b6c'}},
    simple:{label:'シンプル',guide:'文章を主役にする。面や帯は最小限にし、余白と文字の大きさの差で構成を見せる。',
      colors:{bg:'#ffffff',surface:'#f2f2f2',accent:'#222222',onAccent:'#ffffff',text:'#1f1f1f',muted:'#595959'}},
    natural:{label:'ナチュラル',guide:'案内や紹介向け。生成りの背景に深い緑を合わせ、角丸の面と広めの余白で落ち着いた印象にする。',
      colors:{bg:'#fbf8f1',surface:'#edf0e2',accent:'#3c5a36',onAccent:'#ffffff',text:'#2f2c26',muted:'#5f5a4e'}},
    pop:{label:'ポップ',guide:'催しや告知向け。はっきりした色の面を大きく使い、短い言葉で目を引く。角丸の図形を使う。',
      colors:{bg:'#fffdf7',surface:'#ffe9d6',accent:'#b3261e',onAccent:'#ffffff',text:'#2b2230',muted:'#62525e'}},
  };
  // グラフの系列の色。この順に使う。隣り合う色を色覚の違いでも見分けられ、全テンプレートの背景と面に対して3以上の差がある。
  const series=['#1f5f99','#c2571a','#1a8a72','#a87900','#6f4bb0','#c23f6e'];
  // テーマで選べる系列の色。1型、2型、3型の色覚でも、どの2色も見分けられる組だけを置く（tests/theme.test.cjs で計算）。dark は濃い背景で使う。
  const chartSets={
    distinct:{light:['#b94884','#540f22','#b07e40','#2d1d83','#5988d7','#1c5d07'],dark:['#e98092','#93fef7','#8169aa','#e3cc36','#308319','#55b8f8']},
    warm:{light:['#6b5e00','#b2719c','#712c23','#d36614','#530042','#a53473'],dark:['#b94884','#cbb94c','#7c6f1e','#fa8cd7','#f7ea9b','#e07a6a']},
    cool:{light:['#65389f','#0d9298','#3d1b52','#2f6e1f','#8a74e2','#083900'],dark:['#9457bd','#308319','#86da73','#cd8ff9','#93fef7','#33a6a0']},
  };
  function seriesOf(design){
    const set=chartSets[design.theme?.chartColors];if(!set)return series;
    const {bg,surface}=colorsOf(design),least=list=>Math.min(...list.flatMap(c=>[T.contrast(c,bg),T.contrast(c,surface)]));
    return least(set.light)>=least(set.dark)?set.light:set.dark;
  }
  // 強調しない棒の色。muted を背景色に混ぜて淡くする。透かすと、後ろの目盛り線が見えてしまう。
  const restColor=colors=>'#'+[1,3,5].map(i=>Math.round(parseInt(colors.muted.slice(i,i+2),16)*.62+parseInt(colors.bg.slice(i,i+2),16)*.38).toString(16).padStart(2,'0')).join('');
  const fonts={
    original:{label:'指定なし（元の見た目）',family:'system-ui, sans-serif'},
    gothic:{label:'ゴシック',family:'"Yu Gothic", "YuGothic", "Hiragino Sans", "Noto Sans CJK JP", "Noto Sans JP", sans-serif'},
    meiryo:{label:'メイリオ',family:'"Meiryo", "Hiragino Sans", "Noto Sans CJK JP", "Noto Sans JP", sans-serif'},
    mincho:{label:'明朝',family:'"Yu Mincho", "YuMincho", "Hiragino Mincho ProN", "Noto Serif CJK JP", "Noto Serif JP", serif'},
    ud:{label:'UDゴシック',family:'"BIZ UDPGothic", "BIZ UDGothic", "Hiragino Sans", "Noto Sans CJK JP", "Noto Sans JP", sans-serif'},
  };
  const lines={
    original:{label:'指定なし（元の見た目）',value:1.18},
    narrow:{label:'狭い',value:1.3},
    normal:{label:'標準',value:1.5},
    wide:{label:'広い',value:1.75},
    xwide:{label:'とても広い',value:2},
  };
  // 文字サイズの5段階。size が既定の大きさで、既定を変えるときはここだけを直す。大きい順に並べる。
  const levels={h1:{label:'表題',size:28},h2:{label:'見出し',size:24},h3:{label:'本文',size:20},h4:{label:'補足・表',size:16},h5:{label:'注記',size:13}};
  const sizeRange=Object.freeze({min:8,max:180});
  const defaultSizes=()=>Object.fromEntries(Object.entries(levels).map(([k,l])=>[k,l.size]));
  // 以前の資料（LL〜SS と役割の倍率）を、保存時の大きさで開くためだけに使う。既定値を変えても、ここは変えない。
  const legacySizes={LL:28,L:24,M:20,S:16,SS:13};
  const legacyRoles={title:{scale:1.9,level:'h1'},heading:{scale:1.35,level:'h2'},body:{scale:1,level:'h3'},caption:{scale:.8,level:'h5'}};
  const tones=['bg','surface','accent','onAccent','text','muted','highlight','onHighlight'];
  const has=(o,k)=>typeof k==='string'&&Object.hasOwn(o,k);

  const fresh=()=>({template:'business',font:'gothic',line:'normal',sizes:defaultSizes()});
  // 設定のない以前の資料は、元の見た目を保つ。
  function normalize(d){
    const theme=T.normalize(d?.theme);
    return {template:has(templates,d?.template)?d.template:'original',font:has(fonts,d?.font)?d.font:'original',
      line:has(lines,d?.line)?d.line:'original',sizes:normalizeSizes(d?.sizes),...(theme?{theme}:{})};
  }
  const validSize=n=>Number.isInteger(n)&&n>=sizeRange.min&&n<=sizeRange.max;
  // 欠けた値、範囲外の値、大小が逆の値があれば、5つとも既定に戻す。
  function normalizeSizes(s){
    const values=Object.keys(levels).map(k=>s?.[k]);
    return values.every((n,i)=>validSize(n)&&(i===0||values[i-1]>=n))?Object.fromEntries(Object.keys(levels).map((k,i)=>[k,values[i]])):defaultSizes();
  }
  // 入力された大きさを変えられない理由。変えられるときは空の文字列を返す。同じ大きさは認め、逆転は認めない。
  function sizeError(sizes,key,input){
    const n=String(input).trim()===''?NaN:Number(input),keys=Object.keys(levels),i=keys.indexOf(key),[up,down]=[keys[i-1],keys[i+1]];
    if(!validSize(n))return `${key}の大きさは、${sizeRange.min}から${sizeRange.max}までの整数で入力してください。元の大きさに戻しました。`;
    if(up&&n>sizes[up])return `${key}は${up}（${sizes[up]}）より大きくできません。先に${up}を大きくしてください。元の大きさに戻しました。`;
    if(down&&n<sizes[down])return `${key}は${down}（${sizes[down]}）より小さくできません。先に${down}を小さくしてください。元の大きさに戻しました。`;
    return '';
  }
  // 段階を持つ前の形式か。
  const isLegacy=design=>!design?.sizes;
  // 左右の余白。全ページで同じ値を使う。
  const margins={narrow:.05,normal:.08,wide:.12};
  const margin=(width,design)=>Math.round(width*margins[design?.theme?.margin??'normal']);
  // 見出しの飾り。共通デザインの色を使う h1 と h2 に、アプリが描くときだけ付ける。表紙、面の上の文字、個別に色を変えた文字には付けない。
  const headingInset={band:20,left:16};
  function headingOf(doc,p,b){
    const style=of(doc,p).theme?.headingStyle;
    return style&&style!=='none'&&b.type==='text'&&!b.note&&['h1','h2'].includes(b.level)&&['text','muted','accent','highlight'].includes(b.colorTone)&&!b.fillTone&&b.fill==='transparent'&&!isCover(doc,doc.pages.indexOf(p))?style:null;
  }
  const shadow='0 2px 8px rgba(0, 0, 0, .2)';
  // 図形の角と影。共通デザインの色を使う面だけに効く。紙面の端に付く帯や背景は、角ばったまま影を付けない。
  function shapeLook(doc,p,b){
    const t=of(doc,p).theme,out={};
    if(!b.fillTone||b.note||!(t?.corner||t?.shadow)||b.x<=4||b.y<=4||b.x+b.w>=doc.width-4||b.y+b.h>=doc.height-4)return out;
    if(t.corner&&b.shape!=='ellipse')out.borderRadius=t.corner==='round'?Math.min(15,b.w/2,b.h/2)+'px':'0';
    if(t.shadow&&Math.min(b.w,b.h)>=12)out.boxShadow=shadow;
    return out;
  }
  // ブロックごとの設定を、テーマの見た目に重ねる。設定のない項目は、テーマのまま。
  const look=(doc,p,b)=>{const {box,...rest}=L.css(b,colorsOf(of(doc,p)),k=>fonts[k].family);return {box:{...shapeLook(doc,p,b),...box},...rest}};
  // 固定したページは、固定した時点の設定を使い続ける。
  const of=(doc,p)=>p.locked&&p.design?p.design:doc.design;
  // テーマの色を重ねた配色。デザインの指定も色の設定もない資料では null。
  const palette=design=>{const base=templates[design.template].colors,custom=['mainColor','accentColor','bgColor'].some(k=>design.theme?.[k]);return base||custom?T.colors(base??templates.business.colors,design.theme):null};
  // 部品の配色。デザインの指定がない資料では、ビジネスの配色を使う。
  const colorsOf=design=>palette(design)??templates.business.colors;
  // 文字に使う色。メインとアクセントは、背景の上で読める濃さに直したものを使う。
  const textColor=(colors,tone)=>colors[tone+'Text']??colors[tone];
  const family=design=>fonts[design.font].family;
  const lineHeight=design=>lines[design.line].value;

  // 段階と配色の名前から、実際の大きさと色を計算し直す。何度呼んでも結果は同じ。
  function apply(doc){
    for(const p of doc.pages)for(const side of p.candidate?[p,p.candidate]:[p]){
      const design=of(doc,p),colors=palette(design);
      if(colors&&side.tone)side.background=colors[side.tone];
      for(const b of side.blocks){
        if(b.note)continue;
        if(b.level)b.font=design.sizes[b.level];
        if(colors&&b.colorTone)b.color=textColor(colors,b.colorTone)??textColor(colors,b.colorTone==='onHighlight'?'onAccent':'accent');
        if(colors&&b.fillTone)b.fill=colors[b.fillTone]??colors.accent;
      }
    }
    return doc;
  }
  function lock(doc,p){p.design=JSON.parse(JSON.stringify(doc.design));p.locked=true;
    // 資料名と、表紙かどうかも、固定した時点のものを使い続ける。ページ番号だけは今の番号を出す。
    if(doc.design.theme)p.frame={title:doc.title,cover:isCover({...doc,pages:doc.pages.map(q=>q===p?{...q,frame:undefined}:q)},doc.pages.indexOf(p))};
  }
  function unlock(p){delete p.locked;delete p.design;delete p.frame}
  // 表紙。種類が「タイトル（表紙）」のページ。そのページがない資料では、種類を選んでいない1ページ目。
  function isCover(doc,index){
    const p=doc.pages[index];if(p?.locked&&p.frame)return p.frame.cover;
    const cover='structure.cover';
    return doc.pages.some(q=>q.slideType===cover)?p?.slideType===cover:index===0&&!p?.slideType;
  }
  // そのページに、アプリが描くロゴとヘッダー・フッター。なければ null。
  function frame(doc,p){
    const design=of(doc,p),index=doc.pages.indexOf(p);
    return T.frame({theme:design.theme,size:design.sizes.h5,width:doc.width,height:doc.height,margin:margin(doc.width,design),number:index+1,title:p.locked&&p.frame?p.frame.title:doc.title,cover:isCover(doc,index)});
  }
  // アプリが描くものと重なる要素。端まで覆う面や帯は、背景なので数えない。
  function frameHits(doc,p,blocks=p.blocks){
    const items=frame(doc,p)?.items??[];
    return blocks.filter(block=>{const b=A.bounds(block);return !block.note&&items.some(i=>b.x<i.x+i.w&&b.x+b.w>i.x&&b.y<i.y+i.h&&b.y+b.h>i.y&&!(block.type==='shape'&&b.x<=i.x&&b.y<=i.y&&b.x+b.w>=i.x+i.w&&b.y+b.h>=i.y+i.h))});
  }
  // 個別に直した項目は、共通設定との結び付きを外す。
  function detach(b,key){
    const link={font:'level',color:'colorTone',fill:'fillTone'}[key];
    if(link)delete b[link];
  }
  // ブロックに付く、指示と共通デザインの項目を検証して写す。
  // 以前の役割は、保存時の大きさに直して外す。design は、そのページに効く検証前の設定。
  function extras(source,b,design){
    if(source.note===true&&!['image','part'].includes(b.type)){b.note=true;if(source.done===true)b.done=true;return}
    if(b.type==='text'&&has(levels,source.level)){b.level=source.level;b.font=normalizeSizes(design?.sizes)[b.level]}
    else if(b.type==='text'&&isLegacy(design)&&has(legacyRoles,source.role))b.font=Math.round(legacySizes[has(legacySizes,design?.size)?design.size:'M']*legacyRoles[source.role].scale);
    if(b.type==='text'&&tones.includes(source.colorTone))b.colorTone=source.colorTone;
    if(['text','shape'].includes(b.type)&&tones.includes(source.fillTone))b.fillTone=source.fillTone;
    L.read(source,b,fonts);
  }
  // 以前の形式で保存した修正案の文字に付ける段階。
  const legacyLevel=(source,design)=>source.type==='text'&&isLegacy(design)&&!has(levels,source.level)&&has(legacyRoles,source.role)?legacyRoles[source.role].level:null;
  const exports={templates,series,chartSets,seriesOf,headingInset,headingOf,shapeLook,look,shadow,restColor,colorsOf,fonts,lines,levels,sizeRange,tones,fresh,normalize,defaultSizes,sizeError,legacyLevel,margin,of,palette,isCover,frame,frameHits,family,lineHeight,apply,lock,unlock,detach,extras};
  if(typeof module!=="undefined")module.exports=exports;else root.PdfDesign=exports;
})(globalThis);
