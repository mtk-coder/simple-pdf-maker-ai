const test=require('node:test');
const assert=require('node:assert/strict');
const {STALL,until,step,pick}=require('./waiting.cjs');

// 偽の時計で、画面の表示が時間とともに変わる様子を作る。show には経過した秒を渡す。
const watch=(show,end=Infinity)=>{let t=0;return until(()=>({done:t>=end,step:step(show(t/1000))}),{now:()=>t,sleep:()=>{t+=1000}}).then(()=>t,e=>{throw Object.assign(e,{at:t})})};
const stuck=(show,at)=>assert.rejects(watch(show),e=>/進まない/.test(e.message)&&e.at===at);

test('進んでいる間は、合計が長くても待つ',async()=>{
 const end=46*50*1000;assert.equal(await watch(s=>`全ページを修正中… ${Math.floor(s/50)} / 46ページ（${s}秒）`,end),end);
});
test('進まなくなったら、秒数の表示が増えていても失敗にする',async()=>{
 await stuck(s=>`全ページを修正中… ${Math.min(7,Math.floor(s/10))} / 46ページ（${s}秒）`,70000+STALL);
 await stuck(s=>`1ページ目を生成中…（${s}秒）`,STALL);
 await stuck(s=>s<5?`1ページ目を生成中…（${s}秒）`:'',5000+STALL); // 終わったのに、お知らせが出ない
});
test('同じ表示を行き来するだけなら、進んだことにしない',()=>stuck(s=>`${s%2} / 2ページ`,1000+STALL));
test('場面は、分けたものを合わせると全部になり、ない名前では止まる',()=>{
 const names=['charts-wide','charts-edit','edit','lock','theme'];
 assert.deepEqual(pick(names),names);
 for(const n of [1,2,3,5])assert.deepEqual(Array.from({length:n},(_,i)=>pick(names,`${i+1}/${n}`)).flat().sort(),[...names].sort());
 assert.deepEqual(pick(names,'edit'),['edit']);assert.deepEqual(pick(names,'charts,lock'),['charts-wide','charts-edit','lock']);
 for(const wrong of ['ない','lock,ない','4/3','0/2','6/6'])assert.throws(()=>pick(names,wrong),/当たる場面がない/);
});
