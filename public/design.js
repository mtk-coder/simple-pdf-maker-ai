// 共通デザイン設定の値と、資料への適用。値はこのファイルだけに書く（docs/03-rules.md）。
(function(root){
  "use strict";
  const T=typeof module!=="undefined"?require('./theme.js'):root.PdfTheme;
  const L=typeof module!=="undefined"?require('./look.js'):root.PdfLook;
  const N=typeof module!=="undefined"?require('./grounds.js'):root.PdfGrounds;
  const patterns=typeof module!=="undefined"?require('./design-patterns.json'):root.DesignPatterns;
  const A=typeof module!=="undefined"?require('./arrange.js'):root.PdfArrange;
  // 保存データに残る識別子なので、公開後にキーを変えたり消したりしない。名前（label）と大きさの範囲は、document-settings.json の一覧から入れる。
  const templates={
    original:{},
    business:{guide:'提案書や報告書向け。濃紺の帯や見出しで要点を示し、淡い青の面で情報をまとめる。整然とした格子状の配置。',
      colors:{bg:'#ffffff',surface:'#eaf1f8',accent:'#17456e',onAccent:'#ffffff',text:'#1b2634',muted:'#4a5b6c'}},
    simple:{guide:'文章を主役にする。面や帯は最小限にし、余白と文字の大きさの差で構成を見せる。',
      colors:{bg:'#ffffff',surface:'#f2f2f2',accent:'#222222',onAccent:'#ffffff',text:'#1f1f1f',muted:'#595959'}},
    natural:{guide:'案内や紹介向け。生成りの背景に深い緑を合わせ、角丸の面と広めの余白で落ち着いた印象にする。',
      colors:{bg:'#fbf8f1',surface:'#edf0e2',accent:'#3c5a36',onAccent:'#ffffff',text:'#2f2c26',muted:'#5f5a4e'}},
    pop:{guide:'催しや告知向け。はっきりした色の面を大きく使い、短い言葉で目を引く。角丸の図形を使う。',
      colors:{bg:'#fffdf7',surface:'#ffe9d6',accent:'#b3261e',onAccent:'#ffffff',text:'#2b2230',muted:'#62525e'}},
  };
  // デザインの土台。背景、見出し、カード、ヘッダーとフッターの飾り、書体、角の一式を、利用者が決めていない項目の初めの値として使う。
  // 定義は design-patterns.json、背景の描き方は grounds.js に置く。選べるデザインは、上のデザインと合わせて designs にまとめる。
  const recommended=Object.fromEntries(patterns.colors.map(c=>[c.id,c]));
  const bases=Object.fromEntries(patterns.bases.map(b=>[b.id,{...b,three:recommended[b.colors[0]]}])),baseOf=design=>bases[design?.template]??null;
  const designs={...templates,...Object.fromEntries(Object.values(bases).map(b=>[b.id,{guide:b.guide,base:b,get colors(){return tuned({template:b.id}).colors}}]))};
  // 3色から導いた配色を使う資料か。
  const derives=design=>Boolean(design.theme?.colorSet||baseOf(design));
  // グラフの系列の色。この順に使う。隣り合う色を色覚の違いでも見分けられ、全テンプレートの背景と面に対して3以上の差がある。
  const series=['#1f5f99','#c2571a','#1a8a72','#a87900','#6f4bb0','#c23f6e'];
  // テーマで選べる系列の色。1型、2型、3型の色覚でも、どの2色も見分けられる組だけを置く（tests/theme.test.cjs で計算）。dark は濃い背景で使う。
  const chartSets={
    distinct:{light:['#b94884','#540f22','#b07e40','#2d1d83','#5988d7','#1c5d07'],dark:['#e98092','#93fef7','#8169aa','#e3cc36','#308319','#55b8f8']},
    warm:{light:['#6b5e00','#b2719c','#712c23','#d36614','#530042','#a53473'],dark:['#b94884','#cbb94c','#7c6f1e','#fa8cd7','#f7ea9b','#e07a6a']},
    cool:{light:['#65389f','#0d9298','#3d1b52','#2f6e1f','#8a74e2','#083900'],dark:['#9457bd','#308319','#86da73','#cd8ff9','#93fef7','#33a6a0']},
  };
  function seriesOf(design){
    // 系列の色を選んでいればそれを、3色を変えていれば3色から導いた色を使う。
    const set=chartSets[design.theme?.chartColors];if(!set)return derives(design)?T.series(colorsOf(design),6,groundsOf(design)):series;
    const {bg,surface}=colorsOf(design),least=list=>Math.min(...list.flatMap(c=>[T.contrast(c,bg),T.contrast(c,surface)]));
    return least(set.light)>=least(set.dark)?set.light:set.dark;
  }
  // 増えた、減った、合計の色。意味のある色なので、3色から導かず、3色を変えても同じ色合いを保つ。背景との差だけを3以上に直す。
  function signsOf(design){
    const list=seriesOf(design);if(!derives(design)||chartSets[design.theme?.chartColors])return list;
    const c=colorsOf(design),clear=h=>T.adjust(h,[c.bg,c.surface,...groundsOf(design)],3);return [clear(series[0]),clear(series[1]),clear(c.muted)];
  }
  // 強調しない棒の色。muted を背景色に混ぜて淡くする。透かすと、後ろの目盛り線が見えてしまう。
  const restColor=colors=>'#'+[1,3,5].map(i=>Math.round(parseInt(colors.muted.slice(i,i+2),16)*.62+parseInt(colors.bg.slice(i,i+2),16)*.38).toString(16).padStart(2,'0')).join('');
  const fonts={
    original:{family:'system-ui, sans-serif'},
    gothic:{family:'"Yu Gothic", "YuGothic", "Hiragino Sans", "Noto Sans CJK JP", "Noto Sans JP", sans-serif'},
    meiryo:{family:'"Meiryo", "Hiragino Sans", "Noto Sans CJK JP", "Noto Sans JP", sans-serif'},
    mincho:{family:'"Yu Mincho", "YuMincho", "Hiragino Mincho ProN", "Noto Serif CJK JP", "Noto Serif JP", serif'},
    kyokasho:{family:'"UD Digi Kyokasho NP-R", "UD デジタル 教科書体 NP-R", "UD Digi Kyokasho NP", "YuKyokasho", "Yu Gothic", "Hiragino Sans", "Noto Sans CJK JP", sans-serif'},
    ud:{family:'"BIZ UDPGothic", "BIZ UDGothic", "Hiragino Sans", "Noto Sans CJK JP", "Noto Sans JP", sans-serif'},
  };
  const lines={
    original:{value:1.18},
    narrow:{value:1.3},
    normal:{value:1.5},
    wide:{value:1.75},
    xwide:{value:2},
  };
  // 文字サイズの5段階。size が既定の大きさで、既定を変えるときはここだけを直す。大きい順に並べる。
  const levels={h1:{size:28},h2:{size:24},h3:{size:20},h4:{size:16},h5:{size:13}};
  const listed=Object.fromEntries((typeof module!=="undefined"?require('./document-settings.json'):root.DocumentSettings).document.map(f=>[f.key,f]));
  for(const [key,list] of Object.entries({template:templates,font:fonts,line:lines}))for(const id of Object.keys(list)){list[id]={label:listed[key].options[id],...list[id]};if(key==='template')designs[id]=list[id]}
  for(const b of Object.values(bases))designs[b.id].label=b.label;
  for(const k of Object.keys(levels))levels[k].label=listed[k].label;
  const sizeRange=Object.freeze({min:listed.h1.min,max:listed.h1.max});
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
    return {template:has(designs,d?.template)?d.template:'original',font:has(fonts,d?.font)?d.font:'original',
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
  const margin=(width,design)=>Math.max(Math.round(width*margins[design?.theme?.margin??'normal']),baseOf(design)?.edge.x??0);
  // 見出しの飾り。共通デザインの色を使う h1 と h2 に、アプリが描くときだけ付ける。表紙、面の上の文字、個別に色を変えた文字には付けない。
  // 数は、1行に使えなくなる幅。土台の飾りには、利用者が選べる3つのほかに、土台だけのものがある。
  const headingInset={band:20,left:16,tag:28,square:42,tape:20,sticker:28,lines:21,bracket:28,pill:36,stamp:24,ribbon:60,angle:34,blossom:33,buoy:33,leafline:30,crystal:33,tree:33,cords:42,pulse:72,house:36,tab:41};
  const headingStyle=design=>design.theme?.headingStyle??baseOf(design)?.heading;
  // faces は、背景のうち、文字の色を変えて載せる面。その上の見出しは、面が飾りになる。
  function headingOf(doc,p,b,faces=[]){
    const style=headingStyle(of(doc,p));
    return style&&!onFace(faces,b)&&style!=='none'&&b.type==='text'&&!b.note&&['h1','h2'].includes(b.level)&&['text','muted','accent','highlight'].includes(b.colorTone)&&!b.fillTone&&b.fill==='transparent'&&!isCover(doc,doc.pages.indexOf(p))?style:null;
  }
  // ---- ブロックごとの色 ----
  // 選べる色の一覧。右パネルの欄、検証、「テーマの色に戻す」は、ここから作る。項目を増やすときは、ここに足す。
  // key は値を置く項目、tone は結び付く配色の名前を置く項目、clear は透明を選べるもの。キーは保存データに残るので、公開後に変えたり消したりしない。
  const blockColors={
    text:[{key:'color',tone:'colorTone',label:'文字色'},{key:'fill',tone:'fillTone',label:'背景色',clear:true}],
    shape:[{key:'fill',tone:'fillTone',label:'塗り',clear:true}],
    ink:[{key:'color',tone:'colorTone',label:'線の色'}],
  };
  // 部品の色は、選んだものだけを colors に残す。from は、選んでいないときに使う配色の名前。
  const partColors=[{key:'text',label:'文字色',from:'text'},{key:'fill',label:'背景色',from:'bg',clear:true},{key:'surface',label:'面の色',from:'surface',clear:true,except:['chart']},{key:'accent',label:'主な色',from:'accent'}];
  // 枠線の色は、枠線を付けたときだけ選べる。値は、ほかの枠線の設定と一緒に look に置く（look.js）。
  const borderColor={key:'border',label:'枠線の色',look:'borderColor'};
  const colorFields=b=>b.note?[]:[...(b.type==='part'?partColors.filter(f=>!f.except?.includes(b.part)):blockColors[b.type]??[]),...(b.look?.border?[borderColor]:[])];
  const colorsFor=(design,b)=>T.withOwn(colorsOf(design),b.colors,groundsOf(design));
  const hasOwnColors=b=>Boolean(b.own||b.colors);
  // 色を1つ選ぶ。文字と図形は、戻せるように、それまでの配色の名前（なければ元の色）を own に残す。
  function setColor(b,key,value){
    if(key===borderColor.key){L.set(b,borderColor.look,value,fonts);return}
    if(b.type==='part'){
      const colors={...b.colors,[key]:value};if(key==='fill'&&value==='transparent')delete colors.fill; // 部品の背景は、もともと透明
      if(Object.keys(colors).length)b.colors=colors;else delete b.colors;
      return;
    }
    const f=colorFields(b).find(f=>f.key===key);
    if(f){if(b.own?.[key]===undefined)b.own={...b.own,[key]:b[f.tone]??b[key]};delete b[f.tone]}
    b[key]=value;
  }
  function resetColors(b,design){
    for(const f of blockColors[b.type]??[]){
      const was=b.own?.[f.key];if(was===undefined)continue;
      if(tones.includes(was)){b[f.tone]=was;b[f.key]=toneColor(colorsOf(design),f.key,was)}else b[f.key]=was;
    }
    delete b.own;delete b.colors;L.set(b,borderColor.look,undefined,fonts);
  }
  // 色を1つだけ、選ぶ前に戻す。
  function resetColor(b,key,design){
    if(b.type==='part'){if(b.colors?.[key]===undefined)return;const {[key]:gone,...rest}=b.colors;if(Object.keys(rest).length)b.colors=rest;else delete b.colors;return}
    const f=blockColors[b.type]?.find(f=>f.key===key),was=b.own?.[key];if(!f||was===undefined)return;
    if(tones.includes(was)){b[f.tone]=was;b[key]=toneColor(colorsOf(design),key,was)}else b[key]=was;
    const {[key]:gone,...rest}=b.own;if(Object.keys(rest).length)b.own=rest;else delete b.own;
  }
  // テーマに従っていない、取り込んだ色や以前に直した色か。
  const isLoose=b=>!b.note&&!b.own&&(['text','ink'].includes(b.type)?!b.colorTone:b.type==='shape'&&!b.fillTone);
  function followTheme(b,blocks){
    if(b.type==='ink'){b.colorTone=b.hand?'text':'accent';return}
    L.set(b,borderColor.look,undefined,fonts);
    if(b.fill!=='transparent')b.fillTone??='surface';
    // 取り込んだ図形。配色に合わせても、AIが置いた飾りとは見なさない（layout-drop.js）。
    if(b.type==='shape'&&!b.drew)b.drew=false;
    if(b.type==='text')b.colorTone={accent:'onAccent',highlight:'onHighlight'}[b.fillTone??under(blocks,b)?.fillTone]??'text';
  }
  // 面として塗られている色。なければ null。
  const faceOf=b=>{const c=b.note?null:b.type==='part'?b.colors?.fill:['text','shape'].includes(b.type)?b.fill:null;return T.isHex(c)?c:null};
  const under=(blocks,b)=>{const cx=b.x+b.w/2,cy=b.y+b.h/2;return blocks.slice(0,blocks.indexOf(b)).filter(q=>!q.note&&(q.type==='image'||faceOf(q))&&q.x<=cx&&q.x+q.w>=cx&&q.y<=cy&&q.y+q.h>=cy).at(-1)};
  // 文字と、その下の色の差が小さいか。画像の上は、色を決められないので数えない。
  function hardToRead(doc,p,blocks,b){
    if(!['text','part'].includes(b.type)||b.note)return false;
    const below=under(blocks,b),on=faceOf(b)??(below?faceOf(below):p.background),face=b.type==='text'&&!faceOf(b)&&!below?onFace(ground(doc,p,blocks)?.faces??[],b):null,least=b.type==='text'&&(b.font>=24||b.bold&&b.font>=19)?3:4.5,poor=(color,on)=>T.isHex(on)&&T.contrast(color,on)<least;
    if(b.type==='text')return face?poor(inkOn(of(doc,p),face,b)??b.color,face.color):headingOf(doc,p,b)!=='band'&&poor(b.color,on);
    const c=colorsFor(of(doc,p),b);return poor(c.text,on)||Boolean(b.colors?.text||b.colors?.surface)&&b.part!=='chart'&&poor(c.text,c.surface);
  }
  // 選んだブロックの色で読みにくくなっている所。なければ空の文字列。
  function colorTrouble(doc,p,blocks,b){
    if(hardToRead(doc,p,blocks,b))return '文字と背景の色の差が小さく、読みにくくなっています。';
    return faceOf(b)&&blocks.some(q=>q!==b&&under(blocks,q)===b&&!faceOf(q)&&hardToRead(doc,p,blocks,q))?'この上に載っている文字が、色の差が小さく、読みにくくなっています。':'';
  }

  const shadow='0 2px 8px rgba(0, 0, 0, .2)';
  // 角の丸み。選んでいなければ、土台の値。
  const cornerOf=(design,plain=6)=>({round:15,square:0})[design.theme?.corner]??baseOf(design)?.corner??plain;
  // 図形の角と影。共通デザインの色を使う面だけに効く。紙面の端に付く帯や背景は、角ばったまま影を付けない。
  function shapeLook(doc,p,b){
    const design=of(doc,p),t=design.theme,base=baseOf(design),out={};
    if(!(b.fillTone||tones.includes(b.own?.fill))||b.note||!(t?.corner||t?.shadow||base)||b.x<=4||b.y<=4||b.x+b.w>=doc.width-4||b.y+b.h>=doc.height-4)return out;
    if((t?.corner||base)&&b.shape!=='ellipse'){const r=Math.min(cornerOf(design),b.w/2,b.h/2);out.borderRadius=r?r+'px':'0'}
    if(t?.shadow&&b.fill!=='transparent'&&Math.min(b.w,b.h)>=12)out.boxShadow=shadow;
    return out;
  }
  // ブロックごとの設定を、テーマの見た目に重ねる。設定のない項目は、テーマのまま。
  const look=(doc,p,b)=>{const {box,...rest}=L.css(b,colorsOf(of(doc,p)),k=>fonts[k].family);return {box:{...shapeLook(doc,p,b),...box},...rest}};
  // 固定したページは、固定した時点の設定を使い続ける。このページだけの設定（ownDesign）があれば、資料全体の設定に重ねる。
  const of=(doc,p)=>p.locked&&p.design?p.design:p.ownDesign?overlay(doc.design,p.ownDesign):doc.design;
  // ---- このページだけのデザイン ----
  // 変えた項目だけを持つ。文字サイズは5つを1組で持つ。theme の null は、資料全体で選んだ設定を、このページでは外す印。
  // ground は、ベースの色を選ぶ前の背景。資料の色に合わせていなかったページを、元に戻すために使う。
  const sizeKeys=Object.keys(levels),plainKeys={template:designs,font:fonts,line:lines};
  function overlay(design,own){
    const given={...design.theme,...own.theme};for(const k of Object.keys(given))if(given[k]===null)delete given[k];
    if(T.three.some(k=>own.theme&&k in own.theme))given.colorSet=1;
    const {theme:gone,...rest}=design,theme=T.normalize(given);
    return {...rest,...Object.fromEntries(Object.keys(plainKeys).filter(k=>own[k]).map(k=>[k,own[k]])),...(own.sizes?{sizes:own.sizes}:{}),...(theme?{theme}:{})};
  }
  // 正しい値だけを残す。1つもなければ null。
  function normalizeOwn(own){
    if(own===null||typeof own!=='object')return null;
    const out={};for(const [k,list] of Object.entries(plainKeys))if(has(list,own[k]))out[k]=own[k];
    if(own.sizes&&JSON.stringify(normalizeSizes(own.sizes))===JSON.stringify(Object.fromEntries(sizeKeys.map(k=>[k,own.sizes[k]]))))out.sizes=normalizeSizes(own.sizes);
    const given=own.theme!==null&&typeof own.theme==='object'?own.theme:{},{colorSet,...theme}=T.normalize(given)??{};
    for(const f of T.fields)if(Object.hasOwn(given,f.key)&&given[f.key]===null)theme[f.key]=null;
    if(Object.keys(theme).length)out.theme=theme;
    if(!Object.keys(out).length)return null;
    if(T.isHex(own.ground)&&(theme.bgColor||has(bases,out.template)))out.ground=own.ground;
    return out;
  }
  // このページだけの設定を1つ変える。undefined は資料全体に合わせる、null は指定なしにする。文字サイズは、5つの値を1組で渡す（key は sizes）。
  // 使えない値なら false を返し、何も変えない。
  function setOwn(doc,p,key,value){
    const own=JSON.parse(JSON.stringify(p.ownDesign??{})),unset=value===undefined;let good;
    if(key==='sizes'){if(unset||JSON.stringify(value)===JSON.stringify(doc.design.sizes))delete own.sizes;else own.sizes=value;good=n=>JSON.stringify(n?.sizes)===JSON.stringify(own.sizes)}
    else if(has(plainKeys,key)){if(unset)delete own[key];else own[key]=value;good=n=>n?.[key]===own[key]}
    else if(T.field(key)){
      const v=value===false?null:value;own.theme={...own.theme};if(unset)delete own.theme[key];else own.theme[key]=v;good=n=>JSON.stringify(n?.theme?.[key])===JSON.stringify(own.theme[key]);
    }else return false;
    if(!good(normalizeOwn(own)))return false;
    // ベースの色か土台を選んだページは、背景をデザインに合わせる。両方をやめたら、選ぶ前の背景に戻す。
    if(key==='bgColor'||key==='template'){
      const follows=Boolean(own.theme?.bgColor)||has(bases,own.template);
      if(follows&&!p.tone){own.ground=p.background;p.tone='bg'}
      else if(!follows&&own.ground){p.background=own.ground;delete p.tone;delete own.ground}
    }
    const next=normalizeOwn(own);if(next)p.ownDesign=next;else delete p.ownDesign;return true;
  }
  // このページだけに決めてある項目の名前。文字サイズは、5つとも入れる。
  const ownKeys=p=>{const o=p.ownDesign;return !o?[]:[...Object.keys(plainKeys).filter(k=>o[k]),...(o.sizes?sizeKeys:[]),...Object.keys(o.theme??{})]};
  // 資料全体に合わせ直す。keys を省くと全部。合わせ直した項目を返す。
  function followDocument(doc,p,keys=ownKeys(p)){
    const gone=ownKeys(p).filter(k=>keys.includes(k));
    for(const k of new Set(gone.map(k=>sizeKeys.includes(k)?'sizes':k)))setOwn(doc,p,k,undefined);
    return gone;
  }
  // テーマの色を重ねた配色。デザインの指定も色の設定もない資料では null。
  // grounds は、背景と面のほかに文字が載りうる色。紙面に模様を敷くデザインを足すときに渡す。
  // 土台は、模様の上の色を自分で数える。
  const palette=(design,grounds=[])=>{if(baseOf(design))return tuned(design,grounds).colors;const base=templates[design.template].colors,custom=['mainColor','accentColor','bgColor'].some(k=>design.theme?.[k]);return base||custom?T.colors(base??templates.business.colors,design.theme,grounds):null};
  // 土台の配色と、模様の濃さ。模様の色まで数えて文字の色を決め、それでも読めない3色では、読めるまで模様を淡くする。
  const settled=new Map();
  function tuned(design,more=[]){
    const base=baseOf(design),t=design.theme??{},three=[t.bgColor??base.three.base,t.mainColor??base.three.main,t.accentColor??base.three.accent],key=[base.id,...three,...more].join();
    if(settled.has(key))return settled.get(key);
    let out;const [bg,accent,highlight]=three;
    for(let s=1;;s=Math.max(0,Math.round((s-.1)*10)/10)){
      const under=[...N.under(base,{bg,accent,highlight},s),...more],colors=T.derive(bg,accent,highlight,under);out={colors,strength:s,under};
      if(!s||T.worst(colors,under)>=4.5)break;
    }
    if(settled.size>200)settled.clear();settled.set(key,out);return out;
  }
  // 背景と面のほかに、文字が載りうる色。土台のない資料では空。
  const groundsOf=design=>baseOf(design)?tuned(design).under:[];
  // ベースの色が土台に合わないときの知らせ。選ぶことは止めない。
  function baseAdvice(design){
    const needs=baseOf(design)?.needs;if(!needs)return '';const light=T.contrast(colorsOf(design).bg,'#000000');
    return (needs.tone==='dark'?N.isDark(colorsOf(design).bg):light>=12)?'':needs.why;
  }
  // 文字が載っている背景の面。中心で見分ける。
  const onFace=(faces,b)=>{const x=b.x+b.w/2,y=b.y+b.h/2;return faces.find(f=>x>=f.x&&x<=f.x+f.w&&y>=f.y&&y<=f.y+f.h)??null};
  // 面の上に載せたとき、アプリが色を変えてよい文字か。色や背景を自分で選んだ文字は変えない。
  const turns=b=>b.type==='text'&&!b.note&&['text','muted','accent','highlight'].includes(b.colorTone)&&!b.own?.color&&!b.fillTone&&b.fill==='transparent';
  const inkOn=(design,face,b)=>turns(b)?T.pick(['#ffffff',colorsOf(design).text],[face.color]):null;
  // 文字の箱のうち、字がある所。幅は、字の数から見積もる。
  function inkBox(b,wide){
    if(b.type!=='text'||b.angle||wide)return A.bounds(b);
    const w=Math.min(b.w,Math.max(0,...b.text.split('\n').map(l=>T.textWidth(l,b.font)))*(1+(b.look?.spacing??0)/100)*1.05+(b.look?.list?b.font*1.5:0)+12),rest=b.w-w;
    return {x:b.x+(b.look?.align==='center'?rest/2:b.look?.align==='right'?rest:0),y:b.y,w,h:b.h};
  }
  // そのページの、土台の背景。背景をデザインに合わせていないページと、土台のない資料では null。side は、見ている内容（ページか修正案）。
  // 紙面をほぼ覆うものは、背景と同じなので、よけない。
  function ground(doc,p,blocks,side=p){
    const design=of(doc,p),base=baseOf(design);if(!base||side.tone!=='bg')return null;
    const {colors,strength}=tuned(design),cover=isCover(doc,doc.pages.indexOf(p)),{width:W,height:H}=doc,style=headingStyle(design);
    const things=blocks.filter(b=>!b.note&&!(b.w>=W*.9&&b.h>=H*.9)),wide=b=>['band','underline','double','center','diamond','leafline','cords','pulse','dimension','pencil','cutlery'].includes(style)&&['h1','h2'].includes(b.level)&&!cover;
    const avoid=[...things.map(b=>({...inkBox(b,wide(b)),ink:turns(b)&&!under(blocks,b),head:['h1','h2'].includes(b.level)})),...(frame(doc,p)?.items??[]).map(i=>({x:i.x,y:i.y,w:i.w,h:i.h,ink:i.kind!=='logo'}))];
    return N.draw(base.ground,{W,H,c:colors,cover,s:strength,avoid,M:margin(W,design)});
  }
  // 背景の枠（黒板の木の枠など）に重なる中身。
  const groundHits=(doc,p,blocks=p.blocks,side=p)=>{const solid=ground(doc,p,blocks,side)?.solid??[];return blocks.filter(b=>{if(b.note||b.type==='shape'||b.w>=doc.width*.9&&b.h>=doc.height*.9)return false;const q=A.bounds(b);return solid.some(s=>q.x<s.x+s.w-1&&q.x+q.w>s.x+1&&q.y<s.y+s.h-1&&q.y+q.h>s.y+1)})};
  // カードの見せ方。own は、そのカードに選んだ色があるとき。土台のない資料では null。
  function cardLook(design,colors,own){
    const base=baseOf(design);if(!base)return null;const {strength}=tuned(design),faces=own?null:N.cardFaces(base.card,colors,strength);
    return {card:base.card,face:i=>faces?faces[i%faces.length]:N.bare(base.card)&&!own?.surface?'transparent':colors.surface,line:base.card==='chalk'?T.mix(colors.bg,colors.text,.7):colors.accent};
  }
  const tintOf=design=>N.headTint(headingStyle(design),colorsOf(design),baseOf(design)?tuned(design).strength:1);
  // ---- 土台を選ぶ ----
  // 土台に合わせるために外す項目。文字サイズ、行間、余白、ロゴ、ヘッダーとフッター、ブロックごとに選んだ色は、いつも残す。
  const baseTaken=['headingStyle','corner','shadow','chartColors'],startFont=design=>baseOf(design)?.font??(design.template==='original'?'original':'gothic');
  const madeChanges=design=>[...(design.font!==startFont(design)?['font']:[]),...baseTaken.filter(k=>design.theme?.[k]!==undefined)];
  // colors は {base,main,accent}。null なら、今の3色のまま。page を渡すと、そのページだけに当てる。keep は、前に変えた項目を残すか。
  function adoptBase(doc,{id,colors=null,page=null,keep=false}){
    const base=bases[id];if(!base)return false;
    const now=page?of(doc,page):doc.design,left=keep?madeChanges(now):[],three=colors&&{bgColor:colors.base,mainColor:colors.main,accentColor:colors.accent};
    const wanted={...(left.includes('font')?{}:{font:base.font}),...three};
    if(page){
      const put=(k,v)=>setOwn(doc,page,k,v===doc.design[k]&&k==='font'?undefined:v);
      setOwn(doc,page,'template',id);for(const [k,v] of Object.entries(wanted))put(k,v);
      for(const k of baseTaken)if(!left.includes(k))setOwn(doc,page,k,doc.design.theme?.[k]!==undefined?null:undefined);
      return true;
    }
    doc.design.template=id;if(wanted.font)doc.design.font=wanted.font;
    for(const [k,v] of Object.entries(three??{}))T.set(doc.design,k,v);for(const k of baseTaken)if(!left.includes(k))T.set(doc.design,k);
    for(const p of doc.pages)if(!p.locked)followDocument(doc,p,['template',...(wanted.font?['font']:[]),...(three?T.three:[]),...baseTaken.filter(k=>!left.includes(k))]);
    return true;
  }
  // 資料の目的、読み手、ページの種類から、おすすめを3つ選ぶ。AIは使わない。分類が重ならないように、点の高い順に取る。季節・行事と業種の言葉は題材がはっきりしているので、「説明」「案内」などの広い言葉より重く数える。
  function recommend(doc,p,kind=''){
    const t=doc.design.theme??{},text=[t.purpose,t.audience,doc.title,kind].filter(Boolean).join(' '),score=(b,n)=>n&&['season','trade'].includes(b.cat)?n+1.5:n,scored=Object.values(bases).map((b,i)=>({b,i,n:score(b,b.words.filter(w=>text.includes(w)).length)})).sort((x,y)=>y.n-x.n||x.i-y.i),out=[];
    for(const {b} of scored)if(out.length<3&&!out.some(o=>o.cat===b.cat))out.push(b);return out.map(b=>b.id);
  }
  // 部品の配色。デザインの指定がない資料では、ビジネスの配色を使う。
  const colorsOf=(design,grounds)=>palette(design,grounds)??templates.business.colors;
  // 文字に使う色。メインとアクセントは、背景の上で読める濃さに直したものを使う。
  const textColor=(colors,tone)=>colors[tone+'Text']??colors[tone];
  const toneColor=(colors,key,tone)=>key==='color'?textColor(colors,tone)??textColor(colors,tone==='onHighlight'?'onAccent':'accent'):colors[tone]??colors.accent;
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
        // レイアウトで並べた題と章の番号だけは、h1 の何倍かで決める（docs/13-layouts.md）。
        else if(b.scale)b.font=Math.max(8,Math.min(180,Math.round(design.sizes.h1*b.scale)));
        if(colors&&b.colorTone)b.color=toneColor(colors,'color',b.colorTone);
        if(colors&&b.fillTone)b.fill=toneColor(colors,'fill',b.fillTone);
      }
    }
    return doc;
  }
  function lock(doc,p){p.design=JSON.parse(JSON.stringify(of(doc,p)));p.locked=true;
    // 資料名と、表紙かどうかも、固定した時点のものを使い続ける。ページ番号だけは今の番号を出す。
    if(p.design.theme)p.frame={title:doc.title,cover:isCover({...doc,pages:doc.pages.map(q=>q===p?{...q,frame:undefined}:q)},doc.pages.indexOf(p))};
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
    return T.frame({theme:design.theme,size:design.sizes.h5,width:doc.width,height:doc.height,margin:margin(doc.width,design),number:index+1,total:doc.pages.length,base:baseOf(design),title:p.locked&&p.frame?p.frame.title:doc.title,cover:isCover(doc,index)});
  }
  // アプリが描くものと重なる要素。端まで覆う面や帯は、背景なので数えない。
  function frameHits(doc,p,blocks=p.blocks){
    const items=frame(doc,p)?.items??[];
    return blocks.filter(block=>{const b=A.bounds(block);return !block.note&&items.some(i=>b.x<i.x+i.w&&b.x+b.w>i.x&&b.y<i.y+i.h&&b.y+b.h>i.y&&!(block.type==='shape'&&b.x<=i.x&&b.y<=i.y&&b.x+b.w>=i.x+i.w&&b.y+b.h>=i.y+i.h))});
  }
  // ブロックに付く、指示と共通デザインの項目を検証して写す。
  // 以前の役割は、保存時の大きさに直して外す。design は、そのページに効く検証前の設定。
  function extras(source,b,design){
    if(source.note===true&&!['image','part'].includes(b.type)){b.note=true;if(source.done===true)b.done=true;return}
    if(b.type==='text'&&has(levels,source.level)){b.level=source.level;b.font=normalizeSizes(design?.sizes)[b.level]}
    else if(b.type==='text'&&isLegacy(design)&&has(legacyRoles,source.role))b.font=Math.round(legacySizes[has(legacySizes,design?.size)?design.size:'M']*legacyRoles[source.role].scale);
    // 透明な図形は、色を選んだ印（own）があるときだけ認める。印のない以前の資料の見た目を変えないため。
    for(const f of blockColors[b.type]??[]){
      const was=source.own?.[f.key];
      if(tones.includes(was)||T.isHex(was)||f.clear&&was==='transparent'){b.own={...b.own,[f.key]:was};if(f.clear&&source[f.key]==='transparent')b[f.key]='transparent'}
      else if(tones.includes(source[f.tone]))b[f.tone]=source[f.tone];
    }
    if(b.type==='part')for(const f of colorFields(b)){const v=source.colors?.[f.key];if(T.isHex(v)||f.clear&&f.key!=='fill'&&v==='transparent')b.colors={...b.colors,[f.key]:v}}
    L.read(source,b,fonts);
  }
  // 以前の形式で保存した修正案の文字に付ける段階。
  const legacyLevel=(source,design)=>source.type==='text'&&isLegacy(design)&&!has(levels,source.level)&&has(legacyRoles,source.role)?legacyRoles[source.role].level:null;
  const exports={icons:N.icons,snowOf:N.snowOf,patterns,bases,designs,recommended,baseOf,derives,tuned,groundsOf,baseAdvice,ground,groundHits,onFace,inkOn,cardLook,tintOf,cornerOf,headingStyle,madeChanges,adoptBase,recommend,overlay,normalizeOwn,setOwn,ownKeys,followDocument,signsOf,templates,series,chartSets,seriesOf,headingInset,headingOf,inkBox,shapeLook,look,shadow,restColor,colorsOf,fonts,lines,levels,sizeRange,tones,fresh,normalize,defaultSizes,sizeError,legacyLevel,margin,of,palette,isCover,frame,frameHits,family,lineHeight,apply,lock,unlock,blockColors,partColors,colorFields,colorsFor,hasOwnColors,setColor,resetColor,resetColors,isLoose,followTheme,faceOf,under,hardToRead,colorTrouble,extras};
  if(typeof module!=="undefined")module.exports=exports;else root.PdfDesign=exports;
})(globalThis);
