// 画面のテストの待ち方と、場面の選び方。ブラウザーには頼らないので、waiting.test.cjs で確かめられる。
// かかった時間の合計ではなく、進み具合が止まっている時間で失敗にする。PCが混んでいても、進む間は待つ。
const STALL=60000;

// read は {done, step, about} を返す。step が初めての値になったら、進んだと見なす。同じ値の行き来は、進んだことにしない。
async function until(read,{stall=STALL,now=Date.now,sleep=ms=>new Promise(ok=>setTimeout(ok,ms))}={}){
 const seen=new Set();let moved=now();
 for(;;){
  const {done,step,about=step}=await read();if(done)return;
  if(!seen.has(step)){seen.add(step);moved=now()}
  else if(now()-moved>=stall)throw Error(`${stall/1000}秒たっても進まない。${about}`);
  await sleep(100);
 }
}
// 生成中の表示のうち、進み具合だけ。経過した秒数は、止まっていても増えるので除く。
const step=text=>text.replace(/（\d+秒）$/,'');

// 引数で場面を選ぶ。なしは全部、「1/3」は3つに分けた1つ目、ほかは名前（一部でもよい）をコンマで区切ったもの。
function pick(names,arg){
 if(!arg)return names;
 const part=arg.match(/^(\d+)\/(\d+)$/),words=arg.split(',');
 const unknown=part?[]:words.filter(w=>!names.some(n=>n.includes(w)));
 const chosen=part?names.filter((_,i)=>i%part[2]===part[1]-1):names.filter(n=>words.some(w=>names.includes(w)?n===w:n.includes(w)));
 if(unknown.length||!chosen.length)throw Error(`「${arg}」に当たる場面がない。場面: ${names.join('、')}`);
 return chosen;
}
module.exports={STALL,until,step,pick};
