// 種類の選択画面と、内容の入力フォームの重なりとはみ出しを、要素の座標で確かめる。Codexは使わない。
// 画面の大きさと表示倍率の組み合わせごとに、全グループと全種類を開く。環境変数 SHOTS にフォルダーを指定すると、画像を残す。
const assert=require('node:assert/strict');
const path=require('node:path');
const run=require('./browser-helper.cjs');
const defs=require('../public/slide-types.json');
const shots=process.env.SHOTS;

// 表示倍率を上げると、CSSで見た画面はその分だけ小さくなる。
const screens=[1000,1280,1440,1920].flatMap(w=>[700,900,1080].flatMap(h=>[1,1.25,1.5].map(z=>({name:`${w}x${h}-${z*100}`,width:Math.round(w/z),height:Math.round(h/z)}))));

// 画面の中で動かす測り方。問題のある所を文字で返す。
const tools=()=>{
 const R=e=>e.getBoundingClientRect(),hit=(a,b)=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1;
 const out=(a,b)=>a.left<b.left-1||a.right>b.right+1||a.top<b.top-1||a.bottom>b.bottom+1;
 const name=e=>(e.dataset?.type??e.dataset?.field??(e.textContent||e.tagName)).slice(0,24);
 const pairs=(list,bad,what)=>{const all=list.filter(e=>R(e).width&&R(e).height).map(e=>[e,R(e)]);all.forEach(([a,r],i)=>{for(const [b,q] of all.slice(i+1))if(hit(r,q))bad.push(`${what}が重なる: ${name(a)} と ${name(b)}`)})};
 const frame=(d,bad)=>{if(out(R(d),{left:0,top:0,right:innerWidth,bottom:innerHeight}))bad.push('画面の外に出る');if(d.scrollWidth>d.clientWidth+1)bad.push('横にはみ出す')};
 window.measurePicker=()=>{
  const d=document.querySelector('#typePicker'),bad=[],cards=[...d.querySelectorAll('.picker-type')];frame(d,bad);
  if(d.scrollHeight>d.clientHeight+1)bad.push('選択画面が二重にスクロールする');
  pairs([...d.children],bad,'上下の部分');pairs([...d.querySelectorAll('.picker-groups button')],bad,'グループ');pairs(cards,bad,'カード');
  for(const c of cards){
   for(const e of c.children)if(out(R(e),R(c)))bad.push(`カードからはみ出す: ${name(c)}`);
   pairs([...c.children],bad,`カードの中（${name(c)}）`);
   const s=R(c.querySelector('svg'));if(Math.abs(s.width/s.height-80/44)>.05)bad.push(`見本図がつぶれる: ${name(c)}`);
  }
  for(const e of d.querySelectorAll('.picker-groups button,.picker-type,.picker-lead button'))if(e.scrollWidth>e.clientWidth+1)bad.push(`文字がはみ出す: ${name(e)}`);
  const body=d.querySelector('.picker-types');if(R(body).height<120)bad.push('一覧が低すぎる');
  return {bad,cards:cards.length};
 };
 window.measureForm=()=>{
  const d=document.querySelector('#typeForm'),bad=[];frame(d,bad);
  pairs([...d.querySelectorAll('.dialog-head > *')],bad,'見出しの行');pairs([...d.querySelectorAll('.form-body > section')],bad,'まとまり');
  for(const s of d.querySelectorAll('.form-body > section'))pairs([...s.children],bad,'項目');
  for(const f of d.querySelectorAll('.field')){
   pairs([...f.children],bad,`項目の中（${name(f)}）`);
   for(const e of f.children)if(out(R(e),R(f)))bad.push(`項目からはみ出す: ${name(f)}`);
   // 表は、入りきらないときに表の中だけを横に動かせる。欄どうしは、いつも重ならない。
   pairs([...f.querySelectorAll('td > *,th > *')],bad,`表の欄（${name(f)}）`);
   for(const c of f.querySelectorAll('td,th'))for(const e of c.children)if(out(R(e),R(c)))bad.push(`表の欄からはみ出す: ${name(f)}`);
   pairs([...f.querySelectorAll('.image-choice > *,.checks > *')],bad,`選択肢（${name(f)}）`);
  }
  return bad;
 };
};

run(`picker and input form do not overlap or overflow: ${screens.length} screens, ${defs.groups.length} groups, ${defs.types.length} types`,async({tab})=>{
 await tab.evaluate(tools);const problems=[];
 for(const s of screens){
  await tab.setViewportSize({width:s.width,height:s.height});
  // これから作るページと、後から変えるときの、両方の選択画面。
  for(const isNew of [true,false]){
   const seen=await tab.evaluate(async isNew=>{
    const done=PdfTypeDialogs.pick({current:undefined,used:['chart.bar'],isNew}),out=[];let cards=0;
    for(let i=0;i<document.querySelectorAll('.picker-groups button').length;i++){const b=document.querySelectorAll('.picker-groups button')[i];b.click();const r=measurePicker();cards+=r.cards;out.push(...r.bad.map(t=>`${b.textContent}: ${t}`))}
    const search=document.querySelector('#typePicker input');search.value='くらべる';search.dispatchEvent(new Event('input'));out.push(...measurePicker().bad.map(t=>'検索: '+t));
    document.querySelector('#typePicker .dialog-head button').click();await done;return {out,cards};
   },isNew);
   assert.equal(seen.cards,defs.types.length+1);problems.push(...seen.out.map(t=>`${s.name} 種類を選ぶ ${t}`));
  }
  const bad=await tab.evaluate(async()=>{
   const out=[];
   for(const type of PdfTypes.available){
    const done=PdfTypeDialogs.fill({page:{slideType:type.id},theme:'ビジネス、ゴシック、行間 標準',images:[],readImage:null,room:10,isNew:true});
    out.push(...measureForm().map(t=>`${type.id}: ${t}`));document.querySelector('#typeForm .dialog-head button').click();await done;
   }
   return out;
  });
  problems.push(...bad.map(t=>`${s.name} 内容を入力 ${t}`));
  if(shots&&['1000x700-150','1280x900-100','1280x900-150','1920x1080-100'].includes(s.name)){
   await tab.click('#chooseType');await tab.locator('.picker-groups button',{hasText:'グラフ'}).click();await tab.screenshot({path:path.join(shots,`picker-${s.name}.png`)});await tab.keyboard.press('Escape');
  }
 }
 assert.deepEqual([problems.length,problems.slice(0,12)],[0,[]]);
});
