// 画面の部品で、資料の中身を変えないもの。開いて使うメニューと、ページ一覧の縮小図。
(function(root){
  "use strict";
  // 開くと中身が重なって出るメニュー。外を押すか、Escキーか、別のメニューを開くと閉じる。
  function menus(){
    const all=[...document.querySelectorAll('details.menu')],close=m=>{m.open=false};
    for(const m of all){
      m.addEventListener('toggle',()=>{if(m.open)for(const other of all)if(other!==m)close(other)});
      m.addEventListener('keydown',e=>{
        if(e.key!=='Escape'||e.isComposing||!m.open)return;
        e.preventDefault();e.stopPropagation();m.querySelector('summary').focus();close(m);
      });
    }
    document.addEventListener('pointerdown',e=>{for(const m of all)if(m.open&&!m.contains(e.target))close(m)},true);
    // 並んだ項目は、選んだら閉じる。入力欄のあるメニューは、続けて直せるように開いたままにする。
    for(const m of all.filter(m=>m.querySelector('.items')))m.querySelector('.items').addEventListener('click',e=>{if(e.target.closest('button,input'))close(m)});
  }

  // ページ一覧の縮小図。見えている分だけを、手が止まってから描く。draw は、ページを幅 width の画像にして返す。
  function thumbs(list,draw){
    const WIDTH=112,seen=new WeakMap();let version=0,timer=null,running=false,last=[];
    // ページごとに同じ絵を使い回す。元に戻したときなど、ページが作り直されたときは、描き直すまで同じ場所の前の絵を見せる。
    function of(page,index,ratio){
      let t=seen.get(page);
      if(!t){
        const el=document.createElement('canvas');el.className='thumb';el.setAttribute('aria-hidden','true');
        t={el,at:-1};seen.set(page,t);
      }
      const height=Math.max(1,Math.round(WIDTH*ratio));
      if(t.el.width!==WIDTH||t.el.height!==height){
        t.el.width=WIDTH;t.el.height=height;t.at=-1;
        const old=last[index];if(old&&old!==t.el&&old.width)t.el.getContext('2d').drawImage(old,0,0,WIDTH,height);
      }
      t.page=page;return t.el;
    }
    const visible=el=>{const r=el.getBoundingClientRect(),box=list.getBoundingClientRect();return r.height>0&&r.bottom>box.top&&r.top<box.bottom};
    async function paint(){
      if(running)return;
      running=true;
      try{
        for(const t of last.map(el=>el.owner))if(t.at!==version&&t.el.isConnected&&visible(t.el)){
          const now=version,image=await draw(t.page,t.el.width,t.el.height);
          if(image){const g=t.el.getContext('2d');g.clearRect(0,0,t.el.width,t.el.height);g.drawImage(image,0,0)}
          t.at=now;
          if(now!==version)break;
        }
      }finally{running=false}
      if(last.some(el=>el.owner.at!==version&&el.isConnected&&visible(el)))later();
    }
    function later(){clearTimeout(timer);timer=setTimeout(()=>requestIdleCallback(paint,{timeout:1000}),250)}
    list.addEventListener('scroll',later,{passive:true});
    return {
      changed(){version++},
      elements(pages,ratio){last=pages.map((p,i)=>{const el=of(p,i,ratio);el.owner=seen.get(p);return el});later();return last},
    };
  }
  root.PdfPanels={menus,thumbs};
})(globalThis);
