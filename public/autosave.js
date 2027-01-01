// 編集中の資料の自動保存。資料は IndexedDB に置き、閉じる直前の変更だけを localStorage に控える。画面の部品には依存しない。
(function(root){
  "use strict";
  const DB='simple-pdf-maker',STORE='autosave',LEGACY='simple-pdf-maker-project.v1',EXIT='simple-pdf-maker-exit.',DRAFT='simple-pdf-maker-draft',VIEW='simple-pdf-maker-view';
  // 入力が止まってから待つ時間と、変更が続くときに待つ上限。
  const WAIT=500,LONGEST=3000,OPEN_LIMIT=5000;
  // 容量を超えるときは、生成前の内容、修正案の順に省き、資料本体を優先する。
  const LEVELS=[[],['before'],['before','candidate']];
  const newId=()=>globalThis.crypto?.randomUUID?.()??Math.random().toString(36).slice(2);
  const attempt=f=>{try{return f()}catch{return undefined}};
  const conflictError=()=>Object.assign(Error('別の画面で保存されています'),{name:'ConflictError'});

  // 終了直前の控え。1行目は控えの情報、2行目からは資料のJSON。
  const packExit=(info,json)=>JSON.stringify(info)+'\n'+json;
  function unpackExit(key,raw){
    const at=raw.indexOf('\n'),info=at<0?null:attempt(()=>JSON.parse(raw.slice(0,at)));
    return info&&typeof info==='object'?{key,json:raw.slice(at+1),base:info.base??null,tab:info.tab,at:Number(info.at)||0,apart:info.apart===true}:{key,json:raw,base:null,at:0,apart:true};
  }
  // 起動時に、保存した資料より新しいと確かめられる控えだけを続きとして使う。ほかは上書きせず、別に残す。
  function choose(record,exits){
    const same=exits.filter(e=>record&&e.json===record.json),rest=exits.filter(e=>!same.includes(e));
    const follows=e=>!e.apart&&(record?e.base===record.rev&&record.rev!==null||e.tab!==undefined&&e.tab===record.tab:e.base===null);
    const next=rest.filter(follows).sort((a,b)=>b.at-a.at)[0]??null;
    return {next,others:rest.filter(e=>e!==next),same};
  }

  function open(){
    return new Promise((ok,no)=>{
      const timer=setTimeout(()=>no(Error('保存場所を開けません')),OPEN_LIMIT),request=indexedDB.open(DB,1);
      request.onupgradeneeded=()=>request.result.createObjectStore(STORE);
      request.onsuccess=()=>{clearTimeout(timer);ok(request.result)};
      request.onerror=()=>{clearTimeout(timer);no(request.error)};
    });
  }

  // serialize(省く項目) は資料をJSONにする。show(状態) は、状態が変わるたびに呼ぶ。
  function create({serialize,show}){
    const tab=newId();
    let exitKey=EXIT+tab,drafted=false,missed=false,db=null,base=null,version=0,savedVersion=0,since=0,timer=null,running=null,blocked=null,asked=false,used=[],exitVersion=-1;
    const channel=attempt(()=>new BroadcastChannel(DB));
    const dirty=()=>version!==savedVersion;
    const drop=key=>attempt(()=>localStorage.removeItem(key));
    async function connect(){
      if(db)return db;
      db=await open();
      db.onversionchange=()=>{db?.close();db=null};db.onclose=()=>{db=null};
      return db;
    }
    async function transact(mode,f){
      const t=(await connect()).transaction(STORE,mode,mode==='readwrite'?{durability:'strict'}:undefined),store=t.objectStore(STORE);
      return new Promise((ok,no)=>{
        let value,failure;
        t.oncomplete=()=>ok(value);t.onabort=()=>no(failure??t.error??Error('保存を完了できません'));
        f(store,v=>value=v,e=>{failure=e;t.abort()});
      });
    }
    const read=()=>transact('readonly',(store,done)=>{
      const meta=store.get('meta'),doc=store.get('doc');
      doc.onsuccess=()=>done(doc.result===undefined?{rev:meta.result?.rev??null,json:null}:{rev:meta.result?.rev??null,tab:meta.result?.tab,json:typeof doc.result==='string'?doc.result:JSON.stringify(doc.result)??''});
    });
    // 読んだときの版と違えば書かない。確認と書き込みは1つの処理なので、ほかのタブは割り込めない。
    const write=(json,force)=>transact('readwrite',(store,done,fail)=>{
      const meta=store.get('meta');
      meta.onsuccess=()=>{
        if(!force&&(meta.result?.rev??null)!==base)return fail(conflictError());
        try{const rev=newId();store.put(json,'doc');store.put({rev,tab,at:Date.now()},'meta');done(rev)}catch(e){fail(e)}
      };
    });
    function exits(){
      return attempt(()=>{
        const list=Object.keys(localStorage).filter(k=>k.startsWith(EXIT)&&k!==exitKey).map(k=>unpackExit(k,localStorage.getItem(k)));
        const old=localStorage.getItem(LEGACY);if(old!==null)list.push({key:LEGACY,json:old,base:null,at:0,apart:false});
        return list;
      })??[];
    }
    async function start(){
      let record=null,error=null;
      try{const r=await read();base=r.rev;if(r.json!==null)record=r}catch(e){error=e;blocked='unavailable'}
      const found=choose(record,exits());for(const e of found.same)drop(e.key);
      return {record,error,next:found.next,others:found.others};
    }
    function schedule(){
      clearTimeout(timer);
      timer=setTimeout(()=>flush(),Math.max(0,Math.min(WAIT,since+LONGEST-Date.now())));
    }
    function changed(){
      if(!dirty())since=Date.now();
      version++;
      if(blocked)return show({state:blocked,dirty:true});
      show({state:'saving'});schedule();
    }
    function flush(force=false){
      clearTimeout(timer);
      if(running)return running.then(()=>force||dirty()?flush(force):undefined);
      if(!force&&(blocked||!dirty()))return Promise.resolve();
      return running=save(force).finally(()=>{running=null;if(missed){missed=false;check()}});
    }
    async function save(force){
      const now=version;
      try{
        let rev,omitted;
        for(omitted of LEVELS)try{rev=await write(serialize(omitted),force);break}
        catch(e){if(e?.name!=='QuotaExceededError'||omitted===LEVELS.at(-1))throw e}
        base=rev;savedVersion=now;blocked=null;
        drop(exitKey);exitVersion=-1;for(const key of used.splice(0))drop(key);
        attempt(()=>channel?.postMessage({rev}));
        // 空き容量が減ったときに、ブラウザーが資料を消さないよう頼む。
        if(!asked){asked=true;attempt(()=>navigator.storage?.persist?.()?.catch(()=>{}))}
        if(dirty()){since=Date.now();show({state:'saving'});schedule()}else show({state:'saved',omitted,at:new Date()});
      }catch(e){
        if(e?.name==='ConflictError')blocked='conflict';
        show({state:blocked??'failed',dirty:true,full:e?.name==='QuotaExceededError'});
      }
    }
    // ほかのタブの保存に気づいたら、この画面からの保存を止める。
    async function check(){
      if(running){missed=true;return}
      if(blocked)return;
      const mine=base;
      try{
        const rev=await transact('readonly',(store,done)=>{const meta=store.get('meta');meta.onsuccess=()=>done(meta.result?.rev??null)});
        // 確かめている間にこの画面が保存していたら、その保存が版を確かめている。
        if(running){missed=true;return}
        if(rev!==base&&mine===base&&!blocked){blocked='conflict';clearTimeout(timer);show({state:'conflict',dirty:dirty()})}
      }catch{}
    }
    if(channel)channel.onmessage=()=>check();
    // 閉じる直前に呼ぶ。控えを残せたか、残す必要がなければ true。
    function exit(){
      if(!dirty())return true;
      if(exitVersion===version)return true;
      try{localStorage.setItem(exitKey,packExit({base,tab,at:Date.now(),...(blocked?{apart:true}:{})},serialize([])));exitVersion=version;return true}
      catch{drop(exitKey);exitVersion=-1;if(!blocked)flush();return false}
    }
    return {start,changed,flush,exit,check,dirty,drop,
      // 起動時に使った控えは、資料を保存し終えてから消す。
      consume(key){used.push(key)},
      // 続きとして使った控えは、保存できないまま閉じるときに、同じ場所へ書き直す。控えを増やさないため。
      continueFrom(key){if(key.startsWith(EXIT))exitKey=key;else used.push(key)},
      pause:()=>{blocked='paused'},
      async resume(){blocked=null;version++;await flush();if(dirty()&&!blocked)blocked='paused';return !dirty()},
      overwrite:()=>flush(true),
      // ほかの画面で保存した内容を読む。accept が例外を出したら、この画面の状態を変えない。
      async takeOther(accept){const r=await read();if(r.json===null)return false;accept(r.json);base=r.rev;savedVersion=version;blocked=null;drop(exitKey);exitVersion=-1;show({state:'saved',at:new Date()});return true},
      async erase(){
        clearTimeout(timer);await running;
        await transact('readwrite',store=>store.clear());
        attempt(()=>{for(const k of Object.keys(localStorage))if(k.startsWith(EXIT)||[LEGACY,DRAFT,VIEW].includes(k))localStorage.removeItem(k)});
        attempt(()=>sessionStorage.removeItem(VIEW));
        base=null;savedVersion=version;blocked=null;used=[];exitVersion=-1;attempt(()=>channel?.postMessage({}));show({state:'empty'});
      },
      // 書きかけのフォーム。value がなければ、この画面が書いたものだけを消す。残せなければ false。
      draft(value){try{if(value)localStorage.setItem(DRAFT,JSON.stringify(value));else if(drafted)localStorage.removeItem(DRAFT);drafted=Boolean(value);return true}catch{return false}},
      takeDraft(){const raw=attempt(()=>localStorage.getItem(DRAFT)),value=raw?attempt(()=>JSON.parse(raw)):null;if(raw)drop(DRAFT);return value&&typeof value==='object'?value:null},
      // 開いていたページと左側のタブ。同じタブの再読込では、そのタブの値を優先する。
      saveView(value){for(const s of ['sessionStorage','localStorage'])attempt(()=>root[s].setItem(VIEW,JSON.stringify(value)))},
      view:()=>attempt(()=>JSON.parse(sessionStorage.getItem(VIEW)??localStorage.getItem(VIEW)))??null};
  }
  const exports={create,choose,packExit,unpackExit};
  if(typeof module!=="undefined")module.exports=exports;else root.PdfAutosave=exports;
})(globalThis);
