// docs/09-ai-settings.md に載せる、設定とツールの対応の表。画面とAIが読む一覧から作る。
// node tests/settings-table.cjs で表、node tests/settings-table.cjs keys で公開した名前の一覧を出す。
const defs=require('../public/document-settings.json'),own=require('../public/block-settings.json'),types=require('../public/slide-types.json');
const kinds={text:'文字',shape:'図形',image:'画像',part:'部品',ink:'ペン線'},range=f=>f.options?Object.values(f.options).join('、'):f.kind==='flag'?'オン、オフ':'min' in f?`${f.min}〜${f.max}`:{color:'色',date:'日付',font:'書体',logo:'ページにある画像',slideType:'70種類の中から'}[f.kind]??`${f.limit??60}文字まで`;
const name=f=>['色','文字サイズ'].includes(f.group)&&f.kind!=='flag'?`${f.group}（${f.label}）`:f.label,rows=(list,tool,more=()=>[])=>list.map((f,i)=>`| ${i+1} | ${[name(f),...more(f)].join(' | ')} | \`${tool}\` | \`${f.key??f.op}\` |`).join('\n');
// どちらの系統のツールで変えるか。割り当ては document-settings.json の tracks だけにある。
const track=(scope,f)=>Object.values(defs.tracks).filter(t=>t[scope]==='*'||t[scope].includes(f.key??f.op)).map(t=>t.label).join('、');
const head=(...c)=>`| ${c.join(' | ')} |\n|${c.map(()=>'---').join('|')}|`;
const fields=[...own.basic,...own.settings],forms=[...types.common,...types.groups.flatMap(g=>g.fields),...types.types.filter(t=>t.ready).flatMap(t=>t.fields??[])].length;
const ready=types.types.filter(t=>t.ready).length;
const layouts=require('../public/layouts.json'),layoutTrack=Object.values(defs.tracks).filter(t=>t.layout).map(t=>t.label).join('、');
const table=[
 `### 資料全体（${defs.document.length}項目）`,head('番号','設定','使える値','系統','ツール','key'),rows(defs.document,'change_settings',f=>[range(f),track('document',f)]),
 `\n### ページ（${defs.page.length}項目と、フォーム）`,head('番号','設定','使える値','系統','ツール','key'),rows(defs.page,'change_settings',f=>[range(f).replace('70種類',`${ready}種類`),track('page',f)]),`| ${defs.page.length+1} | フォームの入力（全${ready}種類の、画像のほかの全項目） | 項目ごと | ${Object.values(defs.tracks).filter(t=>t.form).map(t=>t.label).join('、')} | \`change_form\` | \`common.title\` など |`,
 `\n### ブロック（${fields.length}項目）`,head('番号','設定','使えるブロック','使える値','ツール','key'),rows(fields,'change_settings',f=>[f.types.map(t=>kinds[t]).join('、'),range(f)]),
 `\n### ブロックの並べ方と操作（${own.operations.length}個）`,head('番号','操作','ツール','op'),rows(own.operations,'arrange_blocks'),
 `\n### レイアウト（${layouts.layouts.length}種）`,head('番号','役割','レイアウト','系統','ツール','layout'),layouts.layouts.map((l,i)=>`| ${i+1} | ${layouts.roles[l.role].label} | ${l.label} | ${layoutTrack} | \`set_layout\` | \`${l.id}\` |`).join('\n'),
 `\n### ページの操作（${defs.operations.length}個）`,head('番号','操作','採用の前の確認','ツール','op'),rows(defs.operations,'edit_pages',o=>[o.confirm?'もう一度確かめる':'なし']),
 `\n### 対象外（${defs.excluded.length}種類）`,head('対象外の操作','理由'),defs.excluded.map(e=>`| ${e.label} | ${e.reason} |`).join('\n'),
].join('\n');
const map=list=>Object.fromEntries(list.map(f=>[f.key??f.op,Object.keys(f.options??{})]));
module.exports=table;
// 文字列に関数は付けられないので、表と名前の両方を返せる形にする。
module.exports=Object.assign(Object(table),{keys:()=>({document:map(defs.document),page:map(defs.page),pages:map(defs.operations),block:map(own.basic),blocks:map(own.operations),layouts:Object.fromEntries(layouts.layouts.map(l=>[l.id,[]]))})});
if(require.main===module)console.log(process.argv[2]==='keys'?JSON.stringify(module.exports.keys(),null,1):table);
