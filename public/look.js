// ブロックごとの設定の検証と、CSSへの変換。項目、範囲、使えるブロックの一覧は block-settings.json だけに書く。画面に依存しない。
// 設定のない項目は持たない。持たない項目は、これまでどおりテーマと共通デザインに従う。
(function(root){
  "use strict";
  const {settings,tones,ai}=typeof module!=="undefined"?require('./block-settings.json'):root.BlockSettings;
  const fields=Object.fromEntries(settings.map(f=>[f.key,f])),initial=key=>fields[key].default;
  const isObject=o=>Boolean(o)&&typeof o==='object'&&!Array.isArray(o);
  // 楕円に角はない。描いた線で角を丸くできるのは、四角に整えた形だけ。切り抜く位置は、枠を埋めるときだけ意味がある。
  const supports=(b,key)=>fields[key].types.includes(b.type)&&!(key==='corner'&&(b.shape==='ellipse'||b.type==='ink'&&!['rect','round'].includes(b.form)))&&!(key.startsWith('crop')&&b.fit!=='cover');
  const get=(b,key)=>fields[key].at==='look'?b.look?.[key]:b[key];
  // 1つの値を確かめる。使えない値は undefined にし、範囲外の数値は端に寄せる。既定と同じ値は持たない。
  function value(key,v,fonts){
    const f=fields[key];let out;
    if(f.kind==='flag')out=v===true?true:undefined;
    else if(f.kind==='choice')out=typeof v==='string'&&Object.hasOwn(f.options,v)?v:undefined;
    else if(f.kind==='font')out=typeof v==='string'&&v!=='original'&&Object.hasOwn(fonts,v)?v:undefined;
    else if(f.kind==='color')out=typeof v==='string'&&(Object.hasOwn(tones,v)||/^#[\da-f]{6}$/i.test(v))?v:undefined;
    else if(typeof v==='number'&&Number.isFinite(v)){
      // 角度は -180 より大きく 180 以下。
      if(f.kind==='angle'){const n=Math.round((((v+180)%360+360)%360-180)*10)/10;out=n===-180?180:n||0}
      else out=Math.round(Math.max(f.min,Math.min(f.max,v))*100)/100;
      if(['angle','border','spacing','clear'].includes(key)&&!out)out=undefined;
    }
    return out;
  }
  function put(b,key,v){
    if(fields[key].at==='block'){if(v===undefined)delete b[key];else b[key]=v;return}
    const look={...b.look};if(v===undefined)delete look[key];else look[key]=v;
    if(Object.keys(look).length)b.look=look;else delete b.look;
  }
  // 保存データから検証して写す。壊れた値は、その項目だけを外す。
  function read(source,b,fonts){
    const look=isObject(source.look)?source.look:{};
    for(const f of settings){
      const from=f.at==='look'?look:source;if(!Object.hasOwn(from,f.key)||!supports(b,f.key))continue;
      const v=value(f.key,from[f.key],fonts);if(v!==undefined)put(b,f.key,v);
    }
    if(typeof source.group==='string'&&/^[\w-]{1,40}$/.test(source.group))b.group=source.group;
  }
  const SHADOWS=['shadowX','shadowY','shadowBlur'],BORDERS=['borderStyle','borderColor'];
  // 1項目を変える。undefined なら外して、テーマに従わせる。
  function set(b,key,v,fonts){
    if(!supports(b,key))return;const next=v===undefined?undefined:value(key,v,fonts);put(b,key,next===undefined&&key==='stroke'?initial(key):next); // 線の太さは、いつも持つ
    if(key==='shadow'&&!next)for(const k of SHADOWS)put(b,k);
    if(key==='border'&&next===undefined)for(const k of BORDERS)put(b,k);
    if(key==='fit'&&next!=='cover'){put(b,'cropX');put(b,'cropY')}
    // 太さのない枠線と、濃さのない影は見えないので、細かい項目だけを選んだときは本体も付ける。
    if(BORDERS.includes(key)&&next!==undefined&&supports(b,'border')&&!b.look.border)put(b,'border',2);
    if(SHADOWS.includes(key)&&next!==undefined&&!b.look.shadow)put(b,'shadow',35);
  }
  const px=n=>n+'px';
  // 中身を枠の内側へ寄せる量。文章の余白は本文の側で付けるので、枠線だけを数える。
  const inset=b=>(b.look?.border??0)+(b.type==='part'?b.look?.pad??0:0);
  // colors は配色、family は書体の名前を返す関数。box は外側の箱、text は文章、inner は画像と線に当てる。
  function css(b,colors,family){
    const l=b.look??{},box={},text={},inner={},offset=k=>px(l[k]??initial(k));
    if(b.angle)box.transform=`rotate(${b.angle}deg)`;
    if(l.clear)box.opacity=String(1-l.clear/100);
    if(l.border)box.border=`${l.border}px ${l.borderStyle??initial('borderStyle')} ${borderColor(b,colors)}`;
    if(b.type!=='ink'&&l.corner!==undefined&&supports(b,'corner'))box.borderRadius=px(Math.min(l.corner,b.w/2,b.h/2));
    if(l.shadow!==undefined&&b.type!=='ink'){
      const value=`${offset('shadowX')} ${offset('shadowY')} ${offset('shadowBlur')} rgba(0, 0, 0, ${l.shadow/100})`;
      // 塗りも枠線もない文章は、箱ではなく文字に影を付ける。
      if(b.type==='text'&&b.fill==='transparent'&&!l.border){if(l.shadow)text.textShadow=value}else box.boxShadow=l.shadow?value:'none';
    }
    if(b.type==='part'&&l.pad)box.padding=px(l.pad);
    if(b.type==='text'){
      if(l.valign&&l.valign!=='top')Object.assign(box,{display:'flex',flexDirection:'column',justifyContent:l.valign==='middle'?'safe center':'safe flex-end'});
      if(l.align)text.textAlign=l.align;if(l.font)text.fontFamily=family(l.font);if(l.italic)text.fontStyle='italic';
      if(l.underline||l.strike)text.textDecoration=[l.underline&&'underline',l.strike&&'line-through'].filter(Boolean).join(' ');
      if(l.line)text.lineHeight=String(l.line);if(l.spacing)text.letterSpacing=l.spacing/100+'em';if(l.pad!==undefined)text.padding=px(l.pad);
    }
    if(b.fit)inner.objectFit=b.fit;
    if(b.cropX!==undefined||b.cropY!==undefined)inner.objectPosition=`${b.cropX??initial('cropX')}% ${b.cropY??initial('cropY')}%`;
    if(b.flip)inner.transform=`scale(${b.flip.includes('x')?-1:1}, ${b.flip.includes('y')?-1:1})`;
    return {box,text,inner};
  }
  const borderColor=(b,colors)=>{const c=b.look?.borderColor??initial('borderColor');return c[0]==='#'?c:colors[c]??colors.accent};
  // ペン線の破線と点線。太さに合わせる。
  const dash=b=>({dashed:`${b.stroke*3} ${b.stroke*2.5}`,dotted:`0 ${b.stroke*2}`})[b.look?.borderStyle];
  // 線の影。ぼかしの効果はPDFで粗い画像になるので、太さの違う淡い線を重ねて作る。後ろに描く順に返す。
  // ずれは、反転しても向きが変わらないようにする。
  function lineShadow(b){
    const l=b.look;if(!l?.shadow)return [];
    const blur=l.shadowBlur??initial('shadowBlur'),n=blur?Math.min(24,blur+2):1,alpha=1-(1-Math.min(l.shadow,99)/100)**(1/n);
    const at=(k,axis)=>(l[k]??initial(k))*(b.flip?.includes(axis)?-1:1);
    return Array.from({length:n},(_,i)=>({x:at('shadowX','x'),y:at('shadowY','y'),width:b.stroke+(n>1?blur*(1-2*i/(n-1)):0),alpha:Math.round(alpha*1e4)/1e4})).filter(s=>s.width>0); // 線より大きくぼかすと、中心まで淡くなる
  }
  // 線と枠線の間で、太さと色を写せるようにする。色は、配色の名前か、色の値。
  const lineOf=b=>b.type==='ink'?{width:b.stroke,color:b.own?b.color:value('borderColor',b.colorTone)??b.color}:b.look?.border?{width:b.look.border,color:b.look.borderColor??initial('borderColor')}:null;
  // 箇条書き。元の文章は変えず、描くときに印を付ける。文章にすでに印があれば、二重に付けない。
  function lines(text,list){
    let n=0;const mark=list==='dot'?/^\s*(?:[・•●]|[-*]\s)\s*/:/^\s*(?:\d{1,3}[.．)）、](?!\d)|[①-⑳])\s*/;
    return text.split('\n').map(s=>s.trim()?{mark:list==='dot'?'・':`${++n}.`,text:s.replace(mark,'')}:{mark:'',text:''});
  }
  // 今の設定を、AIに伝える形にする。なければ null。描いた線は、いつも太さを伝える。
  function describe(b){
    const out={...b.look,...(b.type==='ink'?{stroke:b.stroke}:{}),...Object.fromEntries(settings.filter(f=>f.at==='block'&&f.group==='place'&&b[f.key]!==undefined).map(f=>[f.key,b[f.key]]))};
    return Object.keys(out).length?out:null;
  }
  // AIの返した変更を当てる。false と none は、その設定を外す。
  function change(b,style,fonts){
    if(!isObject(style))return;
    if(b.type==='ink'&&style.border&&style.stroke===undefined)style={...style,stroke:style.border}; // 枠線の太さと書かれても、線の太さとして読む
    for(const key of ai)if(Object.hasOwn(style,key)&&supports(b,key)){const v=style[key]===false||style[key]==='none'?undefined:value(key,style[key],fonts);if(v!==undefined||[false,'none',0].includes(style[key]))set(b,key,v,fonts)}
  }
  // 置き換える前のブロックから、設定を引き継ぐ。種類が違えば、使える項目だけを写す。
  function inherit(b,from,fonts){
    for(const f of settings){const v=get(from,f.key);if(v!==undefined&&f.group!=='image'&&supports(b,f.key))put(b,f.key,v)}
    if(from.group)b.group=from.group;
    if(from.pin)Object.assign(b,{x:from.x,y:from.y,w:from.w,h:from.h});
  }
  // 利用者に見せる、付いている設定の名前と値。
  function names(b,fontLabel=k=>k){
    return settings.filter(f=>f.key!=='stroke'&&(!f.key.startsWith('shadow')||f.key==='shadow')).flatMap(f=>{
      const v=get(b,f.key);if(v===undefined)return [];
      return [f.kind==='flag'||f.kind==='color'?f.label:f.kind==='choice'?`${f.label}「${f.options[v]}」`:f.kind==='font'?`${f.label}「${fontLabel(v)}」`:`${f.label.replace(/（.*）/,'')} ${v}${f.kind==='angle'?'°':''}`];
    });
  }
  const exports={settings,fields,tones,supports,get,value,read,set,inset,css,borderColor,dash,lineShadow,lineOf,lines,describe,change,inherit,names};
  if(typeof module!=="undefined")module.exports=exports;else root.PdfLook=exports;
})(globalThis);
