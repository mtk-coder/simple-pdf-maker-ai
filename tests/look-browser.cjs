// ブロックごとの設定を、実際の画面で確かめる。設定、解除、再読込、JSONの往復、回転中の操作、複数選択、整列、PDF。
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs/promises');
const run=require('./browser-helper.cjs'),L=require('../public/look.js');
const {deck,PHOTO}=require('./look-sample.cjs');

const text=(x,y,value,extra={})=>({type:'text',x,y,w:200,h:60,text:value,font:20,color:'#1b2634',fill:'transparent',level:'h3',colorTone:'text',...extra});
const shape=(x,y,extra={})=>({type:'shape',shape:'rect',x,y,w:120,h:80,fill:'#eaf1f8',fillTone:'surface',...extra});
const doc=(...blocks)=>({version:1,title:'架空の資料',width:794,height:1123,design:{template:'business',font:'gothic',line:'normal',sizes:{h1:28,h2:24,h3:20,h4:16,h5:13}},pages:[{title:'一',background:'#ffffff',tone:'bg',blocks}]});

const samples=[text(60,60,'一つ目\n二つ目'),shape(60,200),{type:'image',src:PHOTO,x:60,y:320,w:200,h:120},{type:'ink',x:60,y:500,w:200,h:60,points:[[0,0],[1,1]],color:'#ce2545',stroke:4,form:'rect'},{type:'part',part:'table',x:60,y:600,w:400,h:140,data:{title:'',columns:[{label:'項目'},{label:'値'}],rows:[['甲','2']]}}];
const opened=tab=>tab.evaluate(()=>document.querySelectorAll('#inspector .look-more').forEach(d=>d.open=true));
// 項目ごとに、画面で設定し、1回で戻り、外すと元のデータに戻る。
async function each({tab,saved,load},only){
 await load(doc(...samples));const first=await saved(),now=async i=>(await saved()).pages[0].blocks[i];
 const at=i=>tab.locator('#layers').selectOption({index:samples.length-1-i}),openAll=()=>opened(tab);
 const value={choice:f=>Object.keys(f.options).at(-1),font:()=>'mincho',color:()=>'#aa3366',number:f=>f.max>10?10:f.max,angle:()=>15};
 for(const i of only){const b=samples[i];
  await at(i);await openAll();
  const keys=L.settings.filter(f=>f.types.includes(b.type)&&!f.needs&&!['align','angle'].includes(f.key)).map(f=>f.key);
  for(const key of keys){
   const f=L.fields[key],el=tab.locator(`#inspector [data-setting=${key}]`),v=value[f.kind]?.(f)??true;
   await openAll();
   if(f.kind==='flag')await el.check();else if(['choice','font'].includes(f.kind))await el.selectOption(v);else{await el.fill(String(v));await el.press('Tab')}
   assert.equal(L.get(await now(i),key),v,key);
   await tab.click('#undo');assert.deepEqual(await saved(),first,`${key} は1回で戻る`);await tab.click('#redo');
   await openAll();
   if(f.kind==='flag')await el.uncheck();else if(['choice','font'].includes(f.kind))await el.selectOption('');else{await el.fill('');await el.press('Tab')}
   assert.deepEqual(await saved(),first,`${key} を外すと元のデータ`);
  }
  // 種類に合わない項目は出さない。
  for(const f of L.settings.filter(f=>!f.types.includes(b.type)))assert.equal(await tab.locator(`#inspector [data-setting=${f.key}]`).count(),0,f.key);
 }
}

const scenes={
 async text(t){await each(t,[0])},
 async shapes(t){await each(t,[1,2])},
 async lines(t){await each(t,[3,4])},
 async reset({tab,saved,load}){
  const at=i=>tab.locator('#layers').selectOption({index:samples.length-1-i}),openAll=()=>opened(tab),now=async i=>(await saved()).pages[0].blocks[i];await load(doc(...samples));
  // 揃えのボタン、角度、細かい影、まとめて戻すボタン。
  await at(0);await tab.getByRole('button',{name:'文字を中央にそろえる'}).click();assert.equal((await now(0)).look.align,'center');
  assert.equal(await tab.getByRole('button',{name:'文字を中央にそろえる'}).getAttribute('aria-pressed'),'true');
  await tab.locator('#inspector [data-setting=shadow-preset]').selectOption('35');await openAll();await tab.locator('#inspector [data-setting=shadowX]').fill('6');await tab.keyboard.press('Tab');
  assert.deepEqual((await now(0)).look,{align:'center',shadow:35,shadowX:6});
  await tab.locator('#inspector .geom input').nth(4).fill('-20');await tab.keyboard.press('Tab');assert.equal((await now(0)).angle,-20);
  // 枠線の色は、枠線を付けると「色」の欄に出る。「テーマの色に戻す」で外れ、枠線は残る。
  await at(1);await openAll();assert.equal(await tab.locator('[data-color=border]').count(),0);await tab.locator('#inspector [data-setting=border]').fill('3');await tab.keyboard.press('Tab');
  await tab.locator('[data-color=border]').fill('#aa3366');await tab.locator('[data-color=border]').blur();assert.deepEqual((await now(1)).look,{border:3,borderColor:'#aa3366'});await tab.click('#themeColors');assert.deepEqual((await now(1)).look,{border:3});
  const styled=await saved();await tab.reload();assert.deepEqual(await saved(),styled);
  const [download]=await Promise.all([tab.waitForEvent('download'),tab.click('#save')]),json=JSON.parse(await fs.readFile(await download.path(),'utf8'));
  await load(json);const clean=d=>JSON.parse(JSON.stringify(d,(k,v)=>k==='id'?undefined:v));assert.deepEqual(clean(await saved()),clean(styled));
  await at(0);await tab.getByRole('button',{name:'見た目をテーマに戻す'}).click();assert.ok(!(await now(0)).look);assert.equal((await now(0)).angle,-20);
  // 指示には、場所と言葉の欄だけを出す。
  await tab.click('#addText');assert.equal(await tab.locator('#inspector [data-setting]').count(),0);assert.equal(await tab.locator('#inspector .geom input').count(),4);assert.ok(await tab.locator('#group').isDisabled());
 },
 // 回転した要素の選択、移動、サイズ変更、角度のつまみ、範囲指定。
 async rotation({tab,saved,load,requests,notice,shot}){
  const at=async(x,y)=>{const r=await tab.locator('#stage').boundingBox(),k=r.width/794;return [r.x+x*k,r.y+y*k]},block=async(i=0)=>(await saved()).pages[0].blocks[i];
  const drag=async(from,to,key)=>{await tab.mouse.move(...await at(...from));await tab.mouse.down();if(key)await tab.keyboard.down(key);await tab.mouse.move(...await at(...to),{steps:4});await tab.mouse.up();if(key)await tab.keyboard.up(key)};
  await load(doc(text(300,500,'縦に回した文章',{w:300,h:40,angle:90}),text(60,900,'離れた文章')));
  // 元の枠の左端には何もなく、回した先で選べる。
  await tab.mouse.click(...await at(310,520));assert.equal(await tab.locator('#stage .selected').count(),0);
  await tab.mouse.click(...await at(450,400));assert.equal(await tab.locator('#stage .selected').count(),1);
  const before=await block();await drag([450,400],[500,450],'Alt');let b=await block();assert.deepEqual([b.x-before.x,b.y-before.y,b.angle],[50,50,90]);
  await tab.click('#undo');assert.deepEqual(await block(),before);
  // つまみは回した右下（左下に見える）にあり、左上の角（右上に見える）は動かない。
  await tab.mouse.click(...await at(450,400));const h=await tab.locator('.handle').boundingBox(),s=await tab.locator('#stage').boundingBox(),k=s.width/794,hx=(h.x+h.width/2-s.x)/k,hy=(h.y+h.height/2-s.y)/k;
  assert.ok(hx<440&&hy>655);await drag([hx,hy],[hx-20,hy+60]);b=await block();assert.ok(Math.abs(b.w-360)<2&&Math.abs(b.h-60)<2);
  const corner=b=>[b.x+b.w/2+b.h/2,b.y+b.h/2-b.w/2];corner(b).forEach((v,i)=>assert.ok(Math.abs(v-corner(before)[i])<1));await tab.click('#undo');
  // 角度のつまみ。Shiftキーで15°ずつ。1回で戻り、Escキーや取り消しの後に余計なものが残らない。
  await tab.mouse.click(...await at(450,400));const t=await tab.locator('.turn').boundingBox();await drag([(t.x+t.width/2-s.x)/k,(t.y+t.height/2-s.y)/k],[520,400],'Shift');b=await block();assert.equal(b.angle,30);await shot('look-rotated');
  await tab.click('#undo');assert.deepEqual(await block(),before);
  // 囲みは、見えている場所で判定する。回した先を囲めば対象になり、元の枠の左端を囲んでも対象にならない。
  const ring=async v=>{await tab.click('#addShape');for(const [i,n] of v.entries()){await tab.locator('#inspector .geom input').nth(i).fill(String(n));await tab.keyboard.press('Tab')}};
  await ring([305,505,40,30]);assert.equal(await tab.locator('.in-range').count(),0);await tab.click('#generateRange');await notice('直せる要素がありません');await tab.click('#delete');
  await ring([440,385,30,30]);assert.equal(await tab.locator('.in-range').count(),1);
  await tab.click('#generateRange');await notice('修正案ができました');const area=requests.at(-1).area;assert.ok(area.y<=370&&area.y+area.h>=669);
  const after=await saved();assert.deepEqual({...after.pages[0].candidate.blocks.at(-1),id:''},{...after.pages[0].blocks[1],id:''},'範囲外は変わらない');
 },
 // 複数選択、まとめて移動と削除、整列、グループ、複製、重なり、スタイル、矢印キー。
 async many({tab,saved,load,shot}){
  const at=async(x,y)=>{const r=await tab.locator('#stage').boundingBox(),k=r.width/794;return [r.x+x*k,r.y+y*k]},click=async(x,y,...modifiers)=>{for(const m of modifiers)await tab.keyboard.down(m);await tab.mouse.click(...await at(x,y));for(const m of modifiers)await tab.keyboard.up(m)};
  const drag=async(from,to)=>{await tab.mouse.move(...await at(...from));await tab.mouse.down();await tab.mouse.move(...await at(...to),{steps:4});await tab.mouse.up()};
  const blocks=async()=>(await saved()).pages[0].blocks,xs=async k=>(await blocks()).map(b=>b[k]),chosen=()=>tab.locator('#stage .selected').count();
  const start=doc(shape(100,100),shape(300,160),shape(560,260),text(100,600,'文章'));await load(start);
  // Shiftキーで足し引きし、どれかを動かすと全部が動く。1回で戻る。
  await click(150,140);await click(350,200,'Shift');await click(600,300,'Control');assert.equal(await chosen(),3);assert.equal(await tab.locator('.handle').count(),0);assert.match(await tab.textContent('#inspector'),/^3個を選択中/);
  await click(600,300,'Shift');assert.equal(await chosen(),2);await shot('look-many');
  await tab.keyboard.down('Alt');await drag([150,140],[170,170]);await tab.keyboard.up('Alt');assert.deepEqual(await xs('x'),[120,320,560,100]);assert.deepEqual(await xs('y'),[130,190,260,600]);assert.equal(await chosen(),2);
  await tab.click('#undo');assert.deepEqual(await xs('x'),[100,300,560,100]);
  // 空いた所から囲んで選ぶ。Deleteキーで全部を消し、1回で戻る。
  await click(700,900);assert.equal(await chosen(),0);await drag([80,80],[700,350]);assert.equal(await chosen(),3);assert.equal(await tab.locator('.area').count(),0);
  await tab.keyboard.press('Delete');assert.equal((await blocks()).length,1);await tab.keyboard.press('Control+z');assert.equal((await blocks()).length,4);assert.equal(await chosen(),3);
  // 互いにそろえる、等間隔、紙面の中央。
  assert.ok(await tab.locator('#arrangeMore').evaluate(e=>e.open),'複数を選ぶと、そろえる欄が開いて出る');assert.equal(await tab.inputValue('#alignTo'),'each');
  await tab.click('[data-align=top]');assert.deepEqual(await xs('y'),[100,100,100,600]);await tab.click('#spaceX');assert.deepEqual(await xs('x'),[100,330,560,100]);
  await tab.selectOption('#alignTo','page');await tab.click('[data-align=center]');assert.deepEqual(await xs('x'),[337,337,337,100]);
  for(let i=0;i<3;i++)await tab.click('#undo');assert.deepEqual(await xs('x'),[100,300,560,100]);
  // グループは、1つを押せば全部が選ばれる。ダブルクリックと一覧では1つだけ。複製は別のグループになる。
  await tab.click('#group');await click(700,900);await click(150,140);assert.equal(await chosen(),3);
  await tab.keyboard.press('Control+d');let all=await blocks();assert.equal(all.length,7);assert.equal(new Set(all.map(b=>b.group).filter(Boolean)).size,2);assert.equal(new Set(all.map(b=>b.id)).size,7);assert.equal(await chosen(),3);
  await tab.click('#undo');await tab.mouse.dblclick(...await at(150,140));assert.equal(await chosen(),1);
  await click(700,900);await click(150,140);await tab.click('#ungroup');assert.ok((await blocks()).every(b=>!b.group));
  // 一覧でも、Shiftキーで続けて選べる。
  await tab.locator('#layers option').nth(1).click();await tab.locator('#layers option').nth(3).click({modifiers:['Shift']});assert.equal(await chosen(),3);
  // 矢印キー。続けて押した分は1回で戻る。位置の固定は、ドラッグ、整列、矢印キーのどれにも効く。
  await click(150,140);for(let i=0;i<3;i++)await tab.keyboard.press('ArrowRight');await tab.keyboard.press('Shift+ArrowDown');assert.deepEqual([(await xs('x'))[0],(await xs('y'))[0]],[103,110]);await tab.click('#undo');assert.deepEqual([(await xs('x'))[0],(await xs('y'))[0]],[100,100]);
  await click(150,140);await tab.evaluate(()=>document.querySelectorAll('#inspector .look-more').forEach(d=>d.open=true));await tab.locator('[data-setting=pin]').check();
  const pinned=await blocks();await drag([150,140],[250,240]);await tab.mouse.click(...await at(150,140));await tab.keyboard.press('ArrowLeft');assert.deepEqual(await blocks(),pinned);assert.ok(await tab.locator('[data-align=left]').isDisabled());assert.equal(await tab.locator('.handle,.turn').count(),0);
  // 重なり順は1つずつでも、端までもできる。
  const ids=(await blocks()).map(b=>b.id),now=async()=>(await blocks()).map(b=>ids.indexOf(b.id)).join('');
  await tab.click('#forward');assert.equal(await now(),'1023');await tab.click('#front');assert.equal(await now(),'1230');await tab.click('#backward');assert.equal(await now(),'1203');await tab.click('#back');assert.equal(await now(),'0123');
  // 目安線は、動かす間だけ出て、近くの端に吸い付く。
  await tab.mouse.move(...await at(350,200));await tab.mouse.down();await tab.mouse.move(...await at(300,203),{steps:3});await tab.mouse.move(...await at(153,203),{steps:3});assert.ok(await tab.locator('.guide').count()>0);await shot('look-guides');await tab.mouse.up();assert.equal(await tab.locator('.guide').count(),0);assert.equal((await xs('x'))[1],100);
  // スタイルのコピーと貼り付け。位置と中身は写さない。余白の内側へは、文字の端をそろえる。
  await click(600,300);await tab.locator('[data-setting=corner]').fill('20');await tab.keyboard.press('Tab');await tab.click('#copyStyle');await click(140,620);const was=(await blocks())[3];await tab.click('#pasteStyle');
  assert.deepEqual((await blocks())[3],{...was,look:{corner:20}});await tab.selectOption('#alignTo','margin');await tab.click('[data-align=left]');assert.equal((await xs('x'))[3],59);
 },
 // AIとの関係。範囲指定とツールで、設定が変わり、残り、外れたものは知らせる。1回で戻る。
 async ai({tab,saved,load,note,notice,requests,shot}){
  const page=async()=>(await saved()).pages[0],made={...doc(text(60,100,'一つ目の文章',{w:400,look:{align:'right',shadow:20},angle:3}),text(60,300,'二つ目の文章',{w:400,look:{italic:true}}),{type:'image',src:PHOTO,x:60,y:800,w:200,h:100,look:{corner:12}})};made.pages[0].method='tools';
  await load(made);await note('置き直し 元を示して 書き直し align:center corner:12');await tab.click('#generate');await notice('修正案ができました');
  assert.deepEqual(requests[0].blocks[0].style,{align:'right',shadow:20,angle:3});
  let c=(await page()).candidate;assert.deepEqual(c.blocks.map(b=>[b.look,b.angle]),[[{align:'center',shadow:20,corner:12},3],[{italic:true},undefined],[{corner:12},undefined]]);assert.ok(await tab.locator('#findings').isHidden());await shot('look-compare');
  // 前後比較、採用、生成前に戻すで同じ見た目。
  assert.equal(await tab.locator('#panes figure').nth(1).locator('.textbody').first().evaluate(e=>getComputedStyle(e).textAlign),'center');
  await tab.click('#adopt');assert.deepEqual((await page()).blocks[0].look,{align:'center',shadow:20,corner:12});await tab.click('#revert');assert.deepEqual((await page()).blocks[0].look,{align:'right',shadow:20});
  // 元が分からないまま言葉が変わると外れる。どれが外れたかを知らせる。
  await tab.locator('#noteLayers').selectOption({index:0});await tab.fill('#inspector textarea','置き直し 書き直し');await tab.keyboard.press('Tab');await tab.click('#generate');await notice('修正案ができました');
  const text2=await tab.textContent('#findings');assert.match(text2,/設定が外れたブロック/);assert.match(text2,/一つ目の文章.*文字の揃え「右」.*影の濃さ 20.*角度 3°/);assert.match(text2,/二つ目の文章.*斜体/);await shot('look-lost');
  await tab.click('#discard');
  // 範囲指定。囲んだ文章だけが変わり、ほかは完全に同じ。
  await tab.locator('#noteLayers').selectOption({index:0});await tab.fill('#inspector textarea','align:center angle:-5');await tab.keyboard.press('Tab');
  await tab.click('#addShape');for(const [i,v] of [50,290,420,80].entries()){await tab.locator('#inspector .geom input').nth(i).fill(String(v));await tab.keyboard.press('Tab')}
  await tab.click('#generateRange');await notice('修正案ができました');const now=await page(),strip=b=>({...b,id:''});
  // 模擬の返答は、面を1つ余分に足す。
  const fixed=now.candidate.blocks.filter(b=>b.type!=='shape');assert.deepEqual([fixed[1].look,fixed[1].angle],[{align:'center',italic:true},-5]);for(const i of [0,2])assert.deepEqual(strip(fixed[i]),strip(now.blocks[i]));
  await tab.click('#adopt');await tab.click('#undo');assert.ok((await page()).candidate);
 },
 // 全項目の見本ページ。画面とPDFで同じ見た目になり、文字を選べ、文字が画像にならない。
 async sample({tab,load,pdf,temp}){
  await load(deck());await tab.selectOption('#zoom','1');
  // 画面と印刷で、どのブロックと中身にも同じ見た目が当たっているか。
  const styles=selector=>tab.evaluate(selector=>{
   const printer=document.querySelector('#printer'),keys=['transform','opacity','borderTopWidth','borderTopStyle','borderTopColor','borderTopLeftRadius','boxShadow','textAlign','fontFamily','fontStyle','textDecorationLine','letterSpacing','lineHeight','paddingTop','textShadow','objectFit','objectPosition'];
   printer.style.display='block';const of=e=>{const c=getComputedStyle(e);return keys.map(k=>c[k]).join('|')},out=[...document.querySelectorAll(selector)].map(b=>[of(b),of(b.firstChild??b)]);printer.style.display='';return out;
  },selector);
  const screen=await styles('#stage > .preview-block'),out=await pdf('look.pdf'),print=await styles('#printer .paper:first-child > .block');
  assert.ok(screen.length>15);assert.deepEqual(print,screen);
  assert.equal(out.pages,1);for(const b of deck().pages[0].blocks)if(b.type==='text')for(const line of b.text.split('\n').filter(Boolean)){const plain=line.normalize('NFKC').replace(/\s/g,'');assert.equal(out.text.split(plain).length-1,1,`「${line}」を1回だけ取り出せる`)}
  if(process.env.SHOTS){await fs.copyFile(path.join(temp,'look.pdf'),path.join(process.env.SHOTS,'look.pdf'));await tab.locator('#stage').screenshot({path:path.join(process.env.SHOTS,'look-screen.png')})}
 },
};
const only=process.argv[2];
(async()=>{for(const [name,scene] of Object.entries(scenes))if(!only||only===name)await run('block settings: '+name,t=>scene({...t,shot:n=>process.env.SHOTS&&t.tab.screenshot({path:path.join(process.env.SHOTS,n+'.png')})}))})();
