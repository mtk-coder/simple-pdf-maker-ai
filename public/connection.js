// 「AIの接続」の画面。ログインそのものは公式のプログラムとブラウザーに任せ、ここでは始める、取り消す、知らせるだけを行う。
globalThis.PdfConnection=panel=>{
  "use strict";
  const make=(tag,text='',cls='')=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e};
  const AUTH={none:'未ログイン',chatgpt:'ChatGPTでログイン中',apikey:'APIキーでログイン中',other:'ログイン中（その他の方法）',unknown:'確認できません'};
  const RESULT={done:'ログインしました。',cancelled:'ログインを取り消しました。',
    timeout:'時間内にログインが終わらなかったため、取り消しました。もう一度試してください。',
    failed:'ログインできませんでした。ブラウザーの画面で許可しなかったか、会社の設定で使えないか、別のログインが進んでいる可能性があります。確かめてから、もう一度試してください。'};
  const cards=new Map();let working=false,latest=0,timer=null;

  function card(c){
    const box=make('fieldset','','connection'),dl=make('dl'),value={};
    for(const [key,name] of [['cli',`${c.label} CLI`],['version','版'],['auth','ログイン']]){value[key]=make('dd');dl.append(make('dt',name),value[key])}
    const message=make('p');message.setAttribute('role','status');
    const button=(key,text,cls,run)=>{const b=make('button',text,'full '+cls);b.dataset.action=key;b.addEventListener('click',run);return b};
    const buttons={
      login:button('login','ログイン','primary',()=>send('login',c.id)),
      cancel:button('cancel','ログインをやめる','',()=>send('cancel',c.id)),
      logout:button('logout','ログアウト','',()=>{
        if(confirm(`${c.label}からログアウトしますか？\n\nこのアプリだけでなく、このPCの${c.label}全体（CLIやエディターの拡張機能など）からログアウトします。もう一度使うには、ログインが必要です。編集中の資料は変わりません。`))send('logout',c.id);
      }),
      status:button('status','状態を更新','',()=>send('status',c.id))};
    const guide=make('a','Codex CLIの公式の案内を開く');guide.href='https://developers.openai.com/codex/cli';guide.target='_blank';guide.rel='noopener noreferrer';
    const hint=make('p','「ログイン」を押すと、公式のログイン画面がブラウザーで開きます。会社のSSOも、その画面で進めます。このアプリは、パスワードや認証情報を扱いません。生成でログインを求められるのに「ログイン中」と出るときは、ログアウトしてからログインし直してください。','hint');
    box.append(make('legend',`AIの接続（${c.label}）`),dl,message,...Object.values(buttons),guide,hint);
    panel.append(box);
    return {value,message,buttons,guide};
  }
  function show(c,error){
    if(!cards.has(c.id))cards.set(c.id,card(c));
    const {value,message,buttons,guide}=cards.get(c.id),waiting=c.changing==='login',signedIn=['chatgpt','apikey','other'].includes(c.auth);
    value.cli.textContent=c.found?'見つかりました':'見つかりません';
    if(!waiting)value.version.textContent=c.version||'確認できません';
    value.auth.textContent=waiting?'ログインを待っています':c.found?AUTH[c.auth]:'—';
    const bad=error||c.problem||(!signedIn&&['failed','timeout'].includes(c.result)?RESULT[c.result]:'');
    message.dataset.error=String(Boolean(bad));
    const text=waiting&&!error?'ブラウザーで開いた公式の画面で、ログインを終えてください。終わると、ここの表示が自動で変わります。'
      :bad||(c.generating?'生成中は、ログインの状態を変えられません。':c.result==='done'&&!signedIn?'ログインの状態を確認できませんでした。もう一度試してください。':RESULT[c.result]&&(c.result==='cancelled'?!signedIn:c.result==='done')?RESULT[c.result]:'');
    if(message.textContent!==text)message.textContent=text; // 待っている間、同じ文を読み上げ直さない
    buttons.login.hidden=waiting||c.auth!=='none'||!c.found;buttons.login.textContent=['failed','timeout'].includes(c.result)?'もう一度ログイン':'ログイン';
    buttons.cancel.hidden=!waiting;buttons.logout.hidden=waiting||!signedIn;buttons.status.hidden=waiting;guide.hidden=c.found;
    for(const b of Object.values(buttons))b.disabled=working;
    buttons.login.disabled||=c.generating||Boolean(c.changing);buttons.logout.disabled||=c.generating||Boolean(c.changing);
  }
  // 自動の確認（auto）の間もボタンを押せる。押されたら、後から届いた確認の結果は使わない。
  async function send(action,provider,auto=false){
    if(working)return;
    const turn=++latest,focused=document.activeElement;clearTimeout(timer);
    if(!auto){working=true;for(const {buttons} of cards.values())for(const b of Object.values(buttons))b.disabled=true}
    if(!cards.size)panel.replaceChildren(make('p','接続の状態を確かめています…','hint'));
    let result=null,failed='';
    try{
      const r=await fetch('/api/ai/connection/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(provider?{provider}:{})});
      result=await r.json();if(!r.ok)failed=result.error;
    }catch{failed='アプリのサーバーに接続できません。起動しているか確認して、「AIの接続」をもう一度押してください。'}
    if(turn!==latest)return;
    working=false;
    if(failed){cards.clear();const p=make('p',failed);p.setAttribute('role','alert');panel.replaceChildren(p);return}
    if(!cards.size)panel.replaceChildren();
    for(const c of result.connections)show(c,c.id===provider?result.error:'');
    // 押したボタンが消えたら、代わりに出たボタンへ移る。
    if(!auto&&panel.contains(focused)&&document.activeElement===document.body){
      const next=focused.hidden?[...cards.values()].flatMap(c=>Object.values(c.buttons)).find(b=>!b.hidden&&!b.disabled):focused;next?.focus();
    }
    const wait=result.connections.some(c=>c.changing)?1500:result.connections.some(c=>c.generating)?4000:0;
    if(wait)timer=setTimeout(()=>send('status',undefined,true),wait);
  }
  return {refresh:()=>send('status')};
};
