// 自動保存の控えから、どれを続きとして使い、どれを別に残すか。
const test=require('node:test');
const assert=require('node:assert/strict');
const {choose,packExit,unpackExit}=require('../public/autosave.js');
const exit=(info,json='控え')=>unpackExit('k',packExit({at:1,...info},json));

test('控えは、改行や壊れた文字を含む資料でも、そのまま戻る',()=>{
 const json='{"a":"1行目\\n2行目"}\n壊れた続き';
 assert.deepEqual(unpackExit('k',packExit({base:'r1',tab:'t',at:5},json)),{key:'k',json,base:'r1',tab:'t',at:5,apart:false});
 for(const broken of ['','改行なし','null\n本文','{\n本文'])assert.deepEqual([unpackExit('k',broken).json,unpackExit('k',broken).apart],[broken,true]);
});
test('同じ版から続く控えと、同じ画面が後から書いた控えだけを続きにする',()=>{
 const record={rev:'r1',tab:'a',json:'本体'};
 assert.equal(choose(record,[exit({base:'r1',tab:'b'})]).next.json,'控え');
 assert.equal(choose(record,[exit({base:'r0',tab:'a'})]).next.json,'控え');
 for(const info of [{base:'r0',tab:'b'},{base:null,tab:'b'},{base:'r1',tab:'a',apart:true}]){const r=choose(record,[exit(info)]);assert.equal(r.next,null);assert.equal(r.others.length,1)}
});
test('保存済みの内容と同じ控えは片付け、続きが2つあれば新しいほうを使って残りも捨てない',()=>{
 const record={rev:'r1',tab:'a',json:'本体'},r=choose(record,[exit({base:'r1',tab:'b'},'本体'),exit({base:'r1',tab:'c',at:2},'古い'),exit({base:'r1',tab:'d',at:9},'新しい')]);
 assert.deepEqual([r.same.length,r.next.json,r.others.map(e=>e.json)],[1,'新しい',['古い']]);
});
test('以前の版の保存は、新しい保存先が空のときだけ引き継ぐ',()=>{
 const old={key:'old',json:'以前',base:null,at:0,apart:false};
 assert.equal(choose(null,[old]).next,old);
 assert.deepEqual(choose({rev:'r1',json:'本体'},[old]).others,[old]);
 assert.deepEqual(choose({rev:null,json:'本体'},[old]).others,[old]);
});
