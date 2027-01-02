// 「AIの接続」の画面。ログインそのものは公式のプログラムとブラウザーに任せ、ここでは選ぶ、始める、取り消す、知らせるだけを行う。
globalThis.PdfConnection=(panel,chosenChanged)=>{
  "use strict";
  const make=(tag,text='',cls='')=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e};
  const AUTH={none:'未ログイン',chatgpt:'ChatGPTでログイン中',apikey:'APIキーでログイン中',other:'ログイン中（その他の方法）',unknown:'確認できません',
    console:'Consoleでログイン中（使った分だけ課金）',subscription:'契約でログイン中（生成には使いません）'};
  const RESULT={done:'ログインしました。',cancelled:'ログインを取り消しました。',
    timeout:'時間内にログインが終わらなかったため、取り消しました。もう一度試してください。',
    failed:'ログインできませんでした。ブラウザーの画面で許可しなかったか、会社の設定で使えないか、別のログインが進んでいる可能性があります。確かめてから、もう一度試してください。'};
  // AIごとに違う文言だけを、ここに集める。
  const AI={
    codex:{cli:'Codex CLI',site:'https://developers.openai.com/codex/cli',
      hint:'「ログイン」を押すと、公式のログイン画面がブラウザーで開きます。会社のSSOも、その画面で進めます。このアプリは、パスワードや認証情報を扱いません。生成でログインを求められるのに「ログイン中」と出るときは、ログアウトしてからログインし直してください。',
      logout:'Codexからログアウトしますか？\n\nこのアプリだけでなく、このPCのCodex全体（CLIやエディターの拡張機能など）からログアウトします。もう一度使うには、ログインが必要です。編集中の資料は変わりません。'},
    claude:{cli:'Claude Code',site:'https://code.claude.com/docs/en/setup',
      hint:'「ログイン」を押すと、公式のClaude Consoleのログイン画面がブラウザーで開きます。使った分の料金が、そのConsoleの組織にかかります。ProやMaxなどの契約の枠は使いません。会社のSSOは、Consoleの組織で設定してあれば使えます。ログインはこのアプリ専用で、普段お使いのClaude Codeとは別に保存されます。このアプリは、パスワードや認証情報を扱いません。',
      logout:'Claudeからログアウトしますか？\n\nこのアプリ専用のログインだけを消します。普段お使いのClaude Codeのログインは変わりません。もう一度使うには、ログインが必要です。編集中の資料は変わりません。'}};
  const cards=new Map(),state={chosen:'codex',limit:0,settings:0,model:''};let working=false,latest=0,timer=null;

  const choices=make('fieldset','','connection choices'),picks=new Map(),picked=make('p');picked.setAttribute('role','status');
  choices.append(make('legend','生成に使うAI'));
  for(const [id,text] of [['codex','Codex（ChatGPTの利用枠など）'],['claude','Claude（使った分だけ課金）']]){
    const label=make('label'),el=make('input');el.type='radio';el.name='aiProvider';el.value=id;label.append(el,' '+text);choices.append(label);picks.set(id,el);
    el.addEventListener('change',()=>{
      if(id==='claude'&&!confirm(`生成に使うAIをClaudeに変えますか？\n\n生成するたびに、使った分の料金がClaude Consoleの組織にかかります。1ページの上限は約${money(state.limit)}です（最後の返答の分だけ、少し超えることがあります）。ページの内容は、Anthropicへ送られます。\n\nいつでもCodexに戻せます。`)){showChosen();return}
      send('choose',id,false,{agreed:true});
    });
  }
  choices.append(make('p','選んだAIは、このPCの設定として残ります。資料には入りません。失敗しても、別のAIには切り替えません。','hint'),picked);
  const money=v=>`${v<.01&&v>0?'0.01':v.toFixed(2)}ドル`;
  function showChosen(){for(const [id,el] of picks)el.checked=id===state.chosen}
  function take(result){for(const k of Object.keys(state))if(result[k]!==undefined)state[k]=result[k];showChosen();chosenChanged(state)}

  function card(c){
    const words=AI[c.id],box=make('fieldset','','connection'),dl=make('dl'),value={};box.dataset.provider=c.id;
    for(const [key,name] of [['cli',words.cli],['version','版'],['auth','ログイン']]){value[key]=make('dd');dl.append(make('dt',name),value[key])}
    const message=make('p');message.setAttribute('role','status');
    const button=(key,text,cls,run)=>{const b=make('button',text,'full '+cls);b.dataset.action=key;b.addEventListener('click',run);return b};
    const buttons={
      login:button('login','ログイン','primary',()=>send('login',c.id)),
      cancel:button('cancel','ログインをやめる','',()=>send('cancel',c.id)),
      logout:button('logout','ログアウト','',()=>{if(confirm(words.logout))send('logout',c.id)}),
      status:button('status','状態を更新','',()=>send('status',c.id))};
    const guide=make('a',words.cli+'の公式の案内を開く');guide.href=words.site;guide.target='_blank';guide.rel='noopener noreferrer';
    box.append(make('legend',`AIの接続（${c.label}）`),dl,message,...Object.values(buttons),guide,make('p',words.hint,'hint'));
    panel.append(box);
    return {value,message,buttons,guide};
  }
  function show(c,error){
    if(!cards.has(c.id))cards.set(c.id,card(c));
    const {value,message,buttons,guide}=cards.get(c.id),waiting=c.changing==='login',signedIn=['chatgpt','apikey','other','console','subscription'].includes(c.auth);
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
  async function send(action,provider,auto=false,more={}){
    if(working)return;
    const turn=++latest,focused=document.activeElement;clearTimeout(timer);
    if(!auto){working=true;for(const el of picks.values())el.disabled=true;for(const {buttons} of cards.values())for(const b of Object.values(buttons))b.disabled=true}
    if(!cards.size)panel.replaceChildren(make('p','接続の状態を確かめています…','hint'));
    let result=null,failed='';
    try{
      const r=await fetch('/api/ai/connection/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(provider?{provider,...more}:{})});
      result=await r.json();if(!r.ok)failed=result.error;
    }catch{failed='アプリのサーバーに接続できません。起動しているか確認して、「AIの接続」をもう一度押してください。'}
    if(turn!==latest)return;
    working=false;for(const el of picks.values())el.disabled=false;
    if(failed){showChosen();cards.clear();const p=make('p',failed);p.setAttribute('role','alert');panel.replaceChildren(p);return}
    if(!cards.size)panel.replaceChildren(choices);
    take(result);
    const choosing=action==='choose';picked.dataset.error=String(choosing&&Boolean(result.error));if(!auto)picked.textContent=choosing?result.error||`次の生成から${state.chosen==='claude'?'Claude':'Codex'}を使います。`:'';
    for(const c of result.connections)show(c,c.id===provider&&!choosing?result.error:'');
    // 押したボタンが消えたら、代わりに出たボタンへ移る。
    if(!auto&&panel.contains(focused)&&document.activeElement===document.body){
      const next=focused.hidden?[...cards.values()].flatMap(c=>Object.values(c.buttons)).find(b=>!b.hidden&&!b.disabled):focused;next?.focus();
    }
    const wait=result.connections.some(c=>c.changing)?1500:result.connections.some(c=>c.generating)?4000:0;
    if(wait)timer=setTimeout(()=>send('status',undefined,true),wait);
  }
  // 起動したときと、選び直しに気づいたときに、選択だけを読む。AIのプログラムは起動しない。
  async function load(){
    try{const r=await fetch('/api/ai/connection/choice',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});if(r.ok)take(await r.json())}catch{}
  }
  return {refresh:()=>send('status'),load,money,get state(){return state}};
};
