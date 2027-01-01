// 流れ図と時間軸の位置を計算する。画面にも色にも依存しない。描くのは parts.js の sceneEl にまかせる。
// 返すのは、図形（shapes）、文字（texts）、必要な高さ（needed）。座標は部品の左上が原点。
(function(root){
  "use strict";
  // ---- 日付。年、年月、年月日のどれか。年のない日付は --04 や --04-01 と書く ----
  const DAY=86400000,UNITS=['day','week','month','quarter','year'],MONTH='Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
  const utc=(y,m=1,d=1)=>{const t=new Date(0);t.setUTCFullYear(y,m-1,d);return Math.round(t.getTime()/DAY)};
  const pieces=s=>{const m=/^(\d{4}|-)(?:-(\d\d)(?:-(\d\d))?)?$/.exec(s);return m&&{y:m[1]==='-'?null:Number(m[1]),m:m[2]&&Number(m[2]),d:m[3]&&Number(m[3])}};
  function validDate(s){
    const p=typeof s==='string'?pieces(s):null;if(!p||p.y===null&&!p.m)return false;
    return !(p.m!==undefined&&(p.m<1||p.m>12)||p.d!==undefined&&(p.d<1||p.d>new Date(Date.UTC(p.y??2000,p.m,0)).getUTCDate()));
  }
  // 手で直すときの書き方を、保存する形にそろえる。読めなければ null。
  function readDate(text){
    const s=text.normalize('NFKC').replace(/\s/g,'');if(validDate(s))return s;
    const full=/^(\d{4})(?:年|[-/.](?=\d)|$)(?:(\d{1,2})(?:月|[-/.](?=\d)|$)(?:(\d{1,2})日?)?)?$/.exec(s),short=/^(?:--)?(\d{1,2})(?:月|[-/.](?=\d))(?:(\d{1,2})日?)?$/.exec(s);
    const two=v=>String(v).padStart(2,'0'),out=full?[full[1],full[2],full[3]].filter(Boolean).map((v,i)=>i?two(v):v).join('-'):short?'--'+[short[1],short[2]].filter(Boolean).map(two).join('-'):null;
    return out&&validDate(out)?out:null;
  }
  const dateText=(s,lang)=>{
    const {y,m,d}=pieces(s);
    return lang==='en'?[m?MONTH[m-1]+(d?' '+d:''):'',y===null?'':String(y)].filter(Boolean).join(m&&d&&y!==null?', ':' '):(y===null?'':y+'年')+(m?m+'月':'')+(d?d+'日':'');
  };
  // 年のない日付は、月の並びでいちばん長く空いた所を年の変わり目とみなす。11月、12月、1月 は、この順に並ぶ。
  function calendar(dates){
    const months=[...new Set(dates.map(pieces).filter(p=>p.y===null).map(p=>p.m))].sort((a,b)=>a-b);let first=months[0]??1,widest=months.length?months[0]+12-months.at(-1):0;
    for(let i=1;i<months.length;i++)if(months[i]-months[i-1]>widest){widest=months[i]-months[i-1];first=months[i]}
    const year=p=>p.y??(p.m<first?2001:2000);
    // 始まりの日と、終わった次の日。年月だけなら、その月の全部を指す。
    return {from:s=>{const p=pieces(s);return utc(year(p),p.m,p.d)},to:s=>{const p=pieces(s),y=year(p);return p.d?utc(y,p.m,p.d)+1:p.m?utc(y,p.m+1,1):utc(y+1)}};
  }

  const make=({textWidth,lineOf,words,tidy=rows=>rows})=>{
    // 折り返し。英単語を切らず、句読点や閉じかっこを行の頭に置かない。
    function fold(text,size,width,single=false){
      const lines=[];
      for(const part of text.split('\n')){
        const tokens=(part.match(/[A-Za-z0-9][\w.,:%'’/+-]*|\s+|[^]/gu)??[]).reduce((out,t)=>{if(out.length&&/^[、。，．,.）」』】〕）)\]！？!?ー…・ぁぃぅぇぉっゃゅょァィゥェォッャュョ%％々]$/u.test(t)||out.length&&/^[（「『【〔(［]$/u.test(out.at(-1)))out[out.length-1]+=t;else out.push(t);return out},[]);
        const rows=[];let line='';
        for(let t of tokens){
          if(line&&textWidth(line+t.trimEnd(),size)>width){rows.push(line.trimEnd());line='';t=t.trimStart()}
          if(textWidth(t,size)>width)for(const c of t){if(line&&textWidth(line+c,size)>width){rows.push(line);line=''}line+=c}
          else line+=t;
        }
        rows.push(line.trimEnd());lines.push(...(single?rows:tidy(rows,width,size,(t,w)=>fold(t,size,w,true))));
      }
      return lines;
    }
    const sum=a=>a.reduce((x,y)=>x+y,0),widest=(lines,size)=>Math.max(0,...lines.map(t=>textWidth(t,size)));
    // 題を上に、出典を下に置く。body(高さ) が中身を返す。
    function framed(data,width,height,sizes,body){
      const title=data.title?fold(data.title,sizes.h4,width):[],notes=data.source?fold(`${words(data).source}: ${data.source}`,sizes.h5,width):[],big=lineOf(sizes.h4),small=lineOf(sizes.h5);
      const top=title.length?title.length*big+8:0,foot=notes.length?notes.length*small+8:0,inner=body(Math.max(0,height-top-foot)),needed=top+inner.needed+foot;
      const down=p=>[p[0],p[1]+top];
      return {...inner,needed:Math.ceil(needed),top,shapes:inner.shapes.map(s=>({...s,...(s.y===undefined?{}:{y:s.y+top}),...(s.points?{points:s.points.map(down)}:{})})),
        texts:[...title.map((text,i)=>({x:0,y:big*(i+.5),text,size:sizes.h4,bold:true,anchor:'start',role:'title'})),...inner.texts.map(t=>({...t,y:t.y+top})),...notes.map((text,i)=>({x:0,y:top+inner.needed+8+small*(i+.5),text,size:sizes.h5,tone:'muted',anchor:'start',role:'note'}))]};
    }

    // ---- 流れ図 ----
    const PAD=12,GAP=36;
    // 1つの段の中身。番号、名前、時期、内容、担当の順に積む。
    function stack(step,i,data,width,sizes,{wide=false}={}){
      const t=words(data),big=lineOf(sizes.h4),small=lineOf(sizes.h5),badge=data.numbered&&i!==null?big+6:0,parts=[],split=wide&&step.head&&step.body;
      const left=split?Math.round(width*.34):width,right=split?width-left-16:width,rows=[];
      const head=step.head?fold(step.head,sizes.h4,Math.max(sizes.h4,left-badge)):badge?['']:[];
      head.forEach(text=>parts.push({text,size:sizes.h4,bold:true,h:big,x:badge,role:'head'}));
      const extra=[...(step.period?fold(step.period,sizes.h5,left).map(text=>({text,size:sizes.h5,h:small,x:0,tone:'muted',role:'period'})):[])],owner=step.owner?fold(`${t.owner}: ${step.owner}`,sizes.h5,left).map(text=>({text,size:sizes.h5,h:small,x:0,tone:'muted',role:'owner'})):[];
      const body=step.body?fold(step.body,sizes.h4,right).map(text=>({text,size:sizes.h4,h:big,x:split?left+16:0,role:'body'})):[];
      const pile=(list,from)=>{let y=from,last=null;for(const p of list){if(last&&last!==p.role)y+=3;rows.push({...p,y:y+p.h/2});y+=p.h;last=p.role}return y};
      const h=split?Math.max(pile([...parts,...extra,...owner],0),pile(body,0)):pile([...parts,...extra,...body,...owner],0);
      return {rows,h,badge:badge?{x:big/2-1,y:big/2,r:big/2-1,n:i+1}:null,simple:!step.body&&!step.owner&&!step.period,width:widest(head,sizes.h4)};
    }
    // 段を箱に入れて置く。current は、今の段。
    function place(out,cell,box,{tone,ink,round,step,sizes,data}){
      const center=cell.simple&&!data.numbered,y=box.y+Math.max(PAD,(box.h-cell.h)/2),on=tone==='mark';
      out.shapes.push({kind:'box',tone,round,step,...box});
      if(cell.badge)out.shapes.push({kind:'dot',x:box.x+PAD+cell.badge.x,y:y+cell.badge.y,r:cell.badge.r,tone:on?'onMark':'accent',step,badge:true}),out.texts.push({x:box.x+PAD+cell.badge.x,y:y+cell.badge.y,text:String(cell.badge.n),size:sizes.h5,bold:true,anchor:'middle',tone:on?'mark':'onAccent',step});
      for(const r of cell.rows)if(r.text)out.texts.push({x:center?box.x+box.w/2:box.x+PAD+r.x,y:y+r.y,text:r.text,size:r.size,bold:r.bold,anchor:center?'middle':'start',tone:on?'onMark':ink&&r.bold?ink:r.tone,step});
    }
    const grow=(needed,height)=>Math.max(1,Math.min(1.6,height/needed));
    function arrows(data,width,height,sizes){
      const steps=data.steps.map((s,i)=>({...s,i})),nodes=[...(data.start?[{head:data.start,end:true}]:[]),...steps,...(data.goal?[{head:data.goal,end:true}]:[])],n=nodes.length;
      const long=steps.some(s=>s.body||s.owner||s.period),least=Math.min(width,sizes.h4*(long?8:5)+PAD*2+(data.numbered?lineOf(sizes.h4):0)),each=c=>(width-GAP*(c-1))/c,vertical=data.direction==='vertical';
      const out={shapes:[],texts:[]},tone=s=>s.i!==undefined&&s.i===data.current?'mark':s.end?'none':'surface';
      const cellOf=(s,w,wide)=>stack(s,s.end?null:s.i,data,w-PAD*2,sizes,{wide});
      const line=points=>out.shapes.push({kind:'line',points,arrow:true,tone:'accent'});
      if(vertical){
        const gap=26,cells=nodes.map(s=>cellOf(s,width,width>=420)),base=sum(cells.map(c=>c.h+PAD*2)),g=grow(base+gap*(n-1),height);let y=0;
        cells.forEach((cell,k)=>{const h=(cell.h+PAD*2)*g;place(out,cell,{x:0,y,w:width,h},{tone:tone(nodes[k]),round:nodes[k].end,step:k,sizes,data});y+=h;if(k<n-1){line([[width/2,y+3],[width/2,y+gap-3]]);y+=gap}});
        return {...out,needed:y,fits:width>=sizes.h4*6,columns:1};
      }
      let columns=Math.min(n,Math.max(1,Math.floor((width+GAP)/(least+GAP))));const rows=Math.ceil(n/columns);columns=Math.ceil(n/rows);
      const w=each(columns),cells=nodes.map(s=>cellOf(s,w)),tall=Array.from({length:rows},(_,r)=>Math.max(...cells.slice(r*columns,(r+1)*columns).map(c=>c.h))+PAD*2),g=grow(sum(tall)+GAP*(rows-1),height);let y=0;
      tall.forEach((t,r)=>{
        const h=t*g,count=Math.min(columns,n-r*columns);
        for(let c=0;c<count;c++){
          const k=r*columns+c,x=c*(w+GAP);place(out,cells[k],{x,y,w,h},{tone:tone(nodes[k]),round:nodes[k].end,step:k,sizes,data});
          if(c<count-1)line([[x+w+4,y+h/2],[x+w+GAP-4,y+h/2]]);
          // 段の折り返し。下に出て、段の間を通り、次の段の頭へ入る。
          else if(k<n-1){const mid=y+h+GAP/2;line(c===0?[[x+w/2,y+h+4],[x+w/2,y+h+GAP-4]]:[[x+w/2,y+h+4],[x+w/2,mid],[w/2,mid],[w/2,y+h+GAP-4]])}
        }
        y+=h+GAP;
      });
      return {...out,needed:y-GAP,fits:w>=Math.min(least,sizes.h4*4+PAD*2)-1,columns};
    }
    // 矢羽根。名前を矢羽根の中に、時期と内容をその下に置く。
    function chevrons(data,width,height,sizes){
      const n=data.steps.length,notch=14,big=lineOf(sizes.h4),least=sizes.h4*5+notch*2+PAD,over=notch-4,out={shapes:[],texts:[]};
      let columns=Math.min(n,Math.max(1,Math.floor((width-over)/(least-over))));const rows=Math.ceil(n/columns);columns=Math.ceil(n/rows);
      const w=(width+(columns-1)*over)/columns,pitch=w-over,inner=w-notch*2-8,numbered=s=>data.numbered?`${s.i+1}. ${s.head??''}`:s.head??'',steps=data.steps.map((s,i)=>({...s,i})),heads=steps.map(s=>fold(numbered(s),sizes.h4,inner));
      const under=steps.map(s=>stack({period:s.period,body:s.body,owner:s.owner},null,{...data,numbered:false},pitch-notch-6,sizes));
      const band=Math.max(...heads.map(h=>h.length))*big+PAD*1.5,tall=Array.from({length:rows},(_,r)=>{const h=Math.max(...under.slice(r*columns,(r+1)*columns).map(u=>u.h));return band+(h?h+10:0)}),free=Math.max(0,Math.min(.6*band*rows,height-sum(tall)-20*(rows-1)))/rows;let y=0;
      tall.forEach((t,r)=>{
        const h=band+free;
        for(let k=r*columns;k<Math.min(n,(r+1)*columns);k++){
          const x=(k-r*columns)*pitch,strong=data.current===undefined||data.current===k,z=v=>Math.round(v*100)/100;
          out.shapes.push({kind:'chevron',tone:strong?'mark':'surface',step:k,x,y,w,h,d:`M0 0H${z(w-notch)}L${z(w)} ${z(h/2)}L${z(w-notch)} ${z(h)}H0${k%columns?`L${notch} ${z(h/2)}`:''}Z`});
          const cx=x+(k%columns?notch:0)+(w-notch-(k%columns?notch:0))/2+(k%columns?2:notch/3);
          heads[k].forEach((text,j)=>text&&out.texts.push({x:cx,y:y+h/2+(j-(heads[k].length-1)/2)*big,text,size:sizes.h4,bold:true,anchor:'middle',tone:strong?'onMark':undefined,step:k}));
          for(const t of under[k].rows)out.texts.push({x:x+(k%columns?notch/2:0)+2,y:y+h+10+t.y,text:t.text,size:t.size,bold:t.role==='period',tone:t.tone,anchor:'start',step:k});
        }
        y+=t+free+20;
      });
      return {...out,needed:y-20,fits:inner>=sizes.h4*2,columns};
    }
    // 輪。だ円の上に等間隔に置き、箱の外側だけに矢印を描くので、線は交わらない。
    function cycle(data,width,height,sizes){
      const n=data.steps.length,small=12,at=i=>-Math.PI/2+i*2*Math.PI/n;let best=null;
      const apart=(a,b,g)=>a.x+a.w+g<=b.x||b.x+b.w+g<=a.x||a.y+a.h+g<=b.y||b.y+b.h+g<=a.y;
      for(const share of [.34,.29,.25,.21,.18]){
        const w=Math.min(240,Math.max(sizes.h4*4+PAD*2,width*share)),cells=data.steps.map((s,i)=>stack(s,i,data,w-PAD*2,sizes)),h=Math.max(...cells.map(c=>c.h))+PAD*2,rx=Math.min((width-w)/2,width*.4);if(rx<w*.55)continue;
        const text=data.center?fold(data.center,sizes.h3,Math.max(sizes.h3*3,Math.min(rx*2-w-50,260))):[],middle={w:widest(text,sizes.h3),h:text.length*lineOf(sizes.h3)};
        const centers=(ry,mid)=>data.steps.map((_,i)=>[width/2+Math.cos(at(i))*rx,mid+Math.sin(at(i))*ry]);
        const good=ry=>{const c=centers(ry,0).map(([x,y])=>({x:x-w/2,y:y-h/2,w,h})),core={x:width/2-middle.w/2,y:-middle.h/2,w:middle.w,h:middle.h};return c.every((a,i)=>c.slice(i+1).every(b=>apart(a,b,n>1?26:0))&&(!data.center||apart(a,core,14)))&&(!data.center||(middle.h/2+12)/ry<1)};
        let ry=Math.max(h*.5,40);while(ry<4000&&!good(ry))ry+=6;
        // 輪の上下の端を、段の箱の位置から求める。
        const ends=r=>{const ys=centers(r,0).map(c=>c[1]);return [Math.min(-r,Math.min(...ys)-h/2),Math.max(r,Math.max(...ys)+h/2)]},total=r=>ends(r)[1]-ends(r)[0]+4;
        if(!best||total(ry)<best.total(best.ry)-20)best={w,h,cells,rx,ry,text,centers,ends,total};
      }
      if(!best)return {shapes:[],texts:[],needed:height,fits:false};
      const {w,h,cells,rx,text,centers,ends,total}=best,least=best.ry,room=Math.min(height,total(least)*1.6);let ry=least;while(total(ry+4)<=room&&ry<rx*1.1)ry+=4;
      const mid=-ends(ry)[0]+2,c=centers(ry,mid),boxes=c.map(([x,y])=>({x:x-w/2,y:y-h/2,w,h})),out={shapes:[],texts:[]},inside=(b,[x,y],g)=>x>b.x-g&&x<b.x+b.w+g&&y>b.y-g&&y<b.y+b.h+g,lines=[];
      if(n>1)boxes.forEach((b,i)=>{
        const next=boxes[(i+1)%n],points=Array.from({length:181},(_,k)=>{const t=at(i)+k/180*2*Math.PI/n;return [width/2+Math.cos(t)*rx,mid+Math.sin(t)*ry]}).filter(p=>!inside(b,p,5)&&!inside(next,p,5));
        lines.push({kind:'line',points:points.filter((_,k)=>k%6===0||k===points.length-1),arrow:true,tone:'accent',curve:true,from:i});
      });
      out.shapes.push(...lines);
      boxes.forEach((b,i)=>place(out,cells[i],b,{tone:i===data.current?'mark':'surface',step:i,sizes,data}));
      text.forEach((t,j)=>out.texts.push({x:width/2,y:mid+(j-(text.length-1)/2)*lineOf(sizes.h3),text:t,size:sizes.h3,bold:true,anchor:'middle'}));
      return {...out,needed:total(ry),fits:lines.every(l=>l.points.length>1)&&total(ry)<4000,boxes,least:total(least)};
    }
    const flow=(data,width,height,sizes)=>framed(data,width,height,sizes,h=>(data.shape==='cycle'?cycle:data.shape==='chevron'&&data.direction!=='vertical'?chevrons:arrows)(data,width,h,sizes));

    // ---- 時間軸 ----
    // 期間。終わりが同じ年なら、年を省く。
    const period=(item,lang)=>{
      if(!item.end||item.end===item.date)return dateText(item.date,lang);
      const a=pieces(item.date),b=pieces(item.end),same=a.y!==null&&a.y===b.y&&b.m;
      return lang==='en'?`${dateText(same?item.date.replace(/^\d{4}/,'-'):item.date,lang)} – ${dateText(item.end,lang)}`:`${dateText(item.date)}〜${dateText(same?item.end.replace(/^\d{4}/,'-'):item.end)}`;
    };
    // 日付の順。同じ日なら入力の順のまま。
    function ordered(items,days=calendar(items.flatMap(i=>[i.date,i.end].filter(Boolean)))){
      return items.map((item,index)=>({...item,index,from:days.from(item.date),to:days.to(item.end??item.date)})).sort((a,b)=>a.from-b.from||a.to-b.to||a.index-b.index);
    }
    const sideways=(count,width,sizes)=>count*Math.max(110,sizes.h4*6.5)<=width&&count<=8;
    function events(data,width,height,sizes){
      const items=ordered(data.items),n=items.length,big=lineOf(sizes.h4),small=lineOf(sizes.h5),out={shapes:[],texts:[]};
      if(data.direction!=='vertical'&&sideways(n,width,sizes)){
        // 点は、始まりの日の間隔どおりに置く。説明は等間隔に並べ、点と線で結ぶ。日付の順なので、線は交わらない。
        const slot=width/n,w=slot-14,center=i=>slot*(i+.5),a=items[0].from,span=items.at(-1).from-a,left=center(0),length=center(n-1)-left,dot=i=>n>1&&span?left+(items[i].from-a)/span*length:center(i),axis=10,reach=span&&n>2?46:26;
        out.shapes.push({kind:'line',points:[[0,axis],[width,axis]],tone:'muted'});let needed=0;
        items.forEach((item,i)=>{
          const x=center(i);let y=axis+reach;
          out.shapes.push({kind:'line',points:[[dot(i),axis],[dot(i),axis+12],[x,y-8],[x,y]],tone:'muted',leader:i});
          for(const [text,size,h,more] of [[data.lang==='en'?dateText(item.date,'en'):dateText(item.date),sizes.h5,small,{bold:true,date:true}],[item.head,sizes.h4,big,{bold:true}],[item.body,sizes.h4,big,{}]])if(text){y+=3;for(const line of fold(text,size,w)){out.texts.push({x,y:y+h/2,text:line,size,anchor:'middle',item:item.index,...more});y+=h}}
          needed=Math.max(needed,y);
        });
        items.forEach((item,i)=>out.shapes.push({kind:'dot',x:dot(i),y:axis,r:6,tone:'accent',item:item.index,from:item.from}));
        return {...out,needed:needed+2,fits:w>=sizes.h4*3,items,horizontal:true};
      }
      const dates=items.map(i=>fold(dateText(i.date,data.lang),sizes.h4,width*.34)),dateWidth=widest(dates.flat(),sizes.h4),axis=dateWidth+20,x=axis+20,w=width-x,cells=items.map(i=>[...(i.head?fold(i.head,sizes.h4,w).map(text=>({text,bold:true})):[]),...(i.body?fold(i.body,sizes.h4,w).map(text=>({text})):[])]);
      const tall=cells.map((c,i)=>Math.max(1,c.length,dates[i].length)*big),base=sum(tall)+12*(n-1),gap=12+Math.max(0,Math.min(n>1?28:0,(height-base)/Math.max(1,n-1)));let y=0;const dots=[];
      items.forEach((item,i)=>{
        dates[i].forEach((text,k)=>out.texts.push({x:dateWidth,y:y+big*(k+.5),text,size:sizes.h4,bold:true,anchor:'end',date:true,item:item.index}));
        cells[i].forEach((c,k)=>out.texts.push({x,y:y+big*(k+.5),text:c.text,size:sizes.h4,bold:c.bold,anchor:'start',item:item.index}));
        dots.push({kind:'dot',x:axis,y:y+big/2,r:6,tone:'accent',item:item.index,from:item.from});y+=tall[i]+(i<n-1?gap:0);
      });
      if(n>1)out.shapes.push({kind:'line',points:[[axis,dots[0].y],[axis,dots.at(-1).y]],tone:'muted'});out.shapes.push(...dots);
      return {...out,needed:y,fits:w>=sizes.h4*5,items,horizontal:false};
    }
    // 目盛り。指定の単位から始め、名前が入らなければ粗くする。
    function ruler(from,to,width,size,wanted,lang,yearless){
      const en=lang==='en',parts=d=>{const t=new Date(d*DAY);return [t.getUTCFullYear(),t.getUTCMonth()+1,t.getUTCDate()]},down=(d,u)=>{const [y,m]=parts(d);return u==='day'?d:u==='week'?d-(((d+3)%7)+7)%7:u==='month'?utc(y,m):u==='quarter'?utc(y,Math.floor((m-1)/3)*3+1):utc(y)};
      const next=(d,u)=>{const [y,m]=parts(d);return u==='day'?d+1:u==='week'?d+7:u==='month'?utc(y,m+1):u==='quarter'?utc(y,m+3):utc(y+1)};
      const name=(d,u)=>{const [y,m,day]=parts(d);return u==='day'?String(day):u==='week'?en?`${MONTH[m-1]} ${day}`:`${m}/${day}〜`:u==='month'?en?MONTH[m-1]:m+'月':u==='quarter'?en?`${MONTH[m-1]}–${MONTH[m+1]}`:`${m}〜${m+2}月`:en?String(y):y+'年'};
      const build=u=>{const a=down(from,u),b=(d=>d<to?next(d,u):d)(down(to,u)),cells=[];for(let d=a;d<b&&cells.length<400;d=next(d,u))cells.push({from:d,to:next(d,u),text:name(d,u)});return {unit:u,from:a,to:b,cells}};
      const fits=r=>r.cells.length<400&&r.cells.every(c=>textWidth(c.text,size)+4<=(c.to-c.from)/(r.to-r.from)*width);
      const start=Math.max(0,UNITS.indexOf(wanted??'day')),every=UNITS.slice(start,yearless?4:5).map(build),out=every.find(fits)??every.at(-1);
      const above=out.unit==='year'||yearless&&!['day','week'].includes(out.unit)?[]:(['day','week'].includes(out.unit)?'month':'year'),upper=[];
      if(above.length)for(let d=down(out.from,above);d<out.to;d=next(d,above)){const [y,m]=parts(Math.max(d,out.from)),a=Math.max(d,out.from),b=Math.min(next(d,above),out.to);upper.push({from:a,to:b,text:above==='year'?en?String(y):y+'年':yearless?en?MONTH[m-1]:m+'月':en?`${MONTH[m-1]} ${y}`:`${y}年${m}月`})}
      return {...out,upper,ok:fits(out)};
    }
    function spans(data,width,height,sizes){
      const lanes=data.form==='lanes',days=calendar([...data.items.flatMap(i=>[i.date,i.end].filter(Boolean)),...(data.milestones??[]).map(m=>m.date)]),items=ordered(data.items,days),marks=ordered(data.milestones??[],days),big=lineOf(sizes.h4),small=lineOf(sizes.h5),out={shapes:[],texts:[]};
      const groups=lanes?[...new Set(items.slice().sort((a,b)=>a.index-b.index).map(i=>i.lane??''))]:null,limit=Math.min(width*.34,260);
      const names=lanes?groups.map(g=>g?fold(g,sizes.h4,limit):[]):items.map(i=>fold(i.head||'—',sizes.h4,limit)),subs=lanes?[]:items.map(i=>{const all=[i.lane,period(i,data.lang)].filter(Boolean),one=all.join(data.lang==='en'?', ':'　');return textWidth(one,sizes.h5)<=limit?[one]:all.flatMap(t=>fold(t,sizes.h5,limit))});
      const label=Math.max(widest(names.flat(),sizes.h4),widest(subs.flat(),sizes.h5)),x0=label?label+14:0,w=Math.max(60,width-x0),all=[...items,...marks],from=Math.min(...all.map(i=>i.from)),to=Math.max(...all.map(i=>i.to));
      const r=ruler(from,to,w,sizes.h5,data.unit,data.lang,pieces(data.items[0].date).y===null),at=d=>x0+(d-r.from)/(r.to-r.from)*w;let y=0;
      if(r.upper.length){let free=x0-1;for(const u of r.upper)if(at(u.from)>=free&&at(u.from)+textWidth(u.text,sizes.h5)<=width){out.texts.push({x:at(u.from)+3,y:y+small/2,text:u.text,size:sizes.h5,bold:true,anchor:'start',tone:'muted'});free=at(u.from)+textWidth(u.text,sizes.h5)+9}y+=small}
      const head=y;if(r.ok)for(const c of r.cells)out.texts.push({x:(at(c.from)+at(c.to))/2,y:y+small/2,text:c.text,size:sizes.h5,anchor:'middle',tone:'muted'});y+=small+3;const top=y;y+=5;
      // 節目。名前が重ならないよう、段を分けて置く。線は、名前の段より下だけに引く。
      const rows=[],points=[];
      for(const m of marks){
        const x=at(m.from),text=`${m.head||''}${m.head?data.lang==='en'?' ':'　':''}${dateText(m.date,data.lang)}`,tw=textWidth(text,sizes.h5)+22,flip=x+tw>width,a=flip?Math.max(0,x-tw):x-7,b=flip?x+7:x+tw;let k=0;
        while((rows[k]??[]).some(([c,d])=>b+6>c&&d+6>a))k++;
        (rows[k]??=[]).push([a,b]);points.push({x,k,text,flip,item:m.index,from:m.from});
      }
      for(const p of points){const py=y+p.k*(small+4)+small/2;out.shapes.push({kind:'diamond',x:p.x,y:py,r:6,tone:'mark',item:p.item,from:p.from});out.texts.push({x:p.flip?p.x-11:p.x+11,y:py,text:p.text,size:sizes.h5,bold:true,anchor:p.flip?'end':'start',mark:p.item});p.y=py}
      y+=rows.length*(small+4)+(rows.length?4:0);const grids=rows.length?y:top;
      let block;
      if(lanes){
        // 同じ分野の中で、期間か名前が重なるものは段を分ける。
        block=groups.map((g,k)=>{
          const tracks=[],own=items.filter(i=>(i.lane??'')===g).map(item=>{
            const a=at(item.from),b=at(item.to),lines=fold(item.head||period(item,data.lang),sizes.h5,Math.max(b-a,Math.min(w,sizes.h5*12))),tw=widest(lines,sizes.h5),tx=Math.max(x0,Math.min(a,width-tw)),left=Math.min(a,tx),right=Math.max(b,tx+tw);
            let t=tracks.findIndex(track=>track.every(([c,d])=>right+8<=c||d+8<=left));if(t<0)t=tracks.push([])-1;tracks[t].push([left,right]);return {item,a,b,lines,tx,t};
          });
          const tall=tracks.map((_,t)=>Math.max(...own.filter(o=>o.t===t).map(o=>o.lines.length))*small+14+8);
          return {own,tall,h:Math.max(sum(tall),names[k].length*big)+8,names:names[k]};
        });
      }else block=items.map((item,i)=>({item,h:names[i].length*big+subs[i].length*small+10}));
      const g=Math.max(1,Math.min(1.6,(height-y)/sum(block.map(b=>b.h)))),body=y;
      block.forEach((b,i)=>{
        const h=b.h*g;
        if(i%2===0)out.shapes.unshift({kind:'band',x:0,y,w:width,h,tone:'surface'});
        if(lanes){
          b.names.forEach((text,k)=>out.texts.push({x:6,y:y+h/2+(k-(b.names.length-1)/2)*big,text,size:sizes.h4,bold:true,anchor:'start'}));
          let top=y+(h-sum(b.tall))/2;b.tall.forEach((t,k)=>{for(const o of b.own.filter(o=>o.t===k)){const count=Math.max(...b.own.filter(o=>o.t===k).map(o=>o.lines.length));o.lines.forEach((text,j)=>out.texts.push({x:o.tx,y:top+3+small*(count-o.lines.length+j+.5),text,size:sizes.h5,bold:true,anchor:'start',item:o.item.index}));out.shapes.push({kind:'bar',x:o.a,y:top+5+small*count,w:o.b-o.a,h:10,tone:'accent',item:o.item.index,from:o.item.from,to:o.item.to})}top+=t});
        }else{
          const text=y+(h-(names[i].length*big+subs[i].length*small))/2;
          names[i].forEach((t,k)=>out.texts.push({x:6,y:text+big*(k+.5),text:t,size:sizes.h4,bold:true,anchor:'start',item:b.item.index}));
          subs[i].forEach((t,k)=>out.texts.push({x:6,y:text+names[i].length*big+small*(k+.5),text:t,size:sizes.h5,tone:'muted',anchor:'start',item:b.item.index}));
          const thick=Math.min(22,h-12);out.shapes.push({kind:'bar',x:at(b.item.from),y:y+(h-thick)/2,w:at(b.item.to)-at(b.item.from),h:thick,tone:'accent',item:b.item.index,from:b.item.from,to:b.item.to});
        }
        y+=h;
      });
      const grid=[...r.cells.map(c=>c.from),r.to].map(d=>({kind:'line',points:[[at(d),grids],[at(d),y]],tone:'muted',faint:true})),bands=out.shapes.filter(s=>s.kind==='band').length;
      out.shapes.splice(bands,0,...(grid.length<=80?grid:[]),{kind:'line',points:[[x0,top],[width,top]],tone:'muted'},...points.map(p=>({kind:'line',points:[[p.x,grids],[p.x,y]],tone:'mark',dash:true})));
      return {...out,needed:y,fits:w>=120&&r.ok,items,marks,plot:{x:x0,w,y:body},range:{from:r.from,to:r.to},unit:r.unit,cells:r.cells};
    }
    const timeline=(data,width,height,sizes)=>framed(data,width,height,sizes,h=>(data.form==='list'?events:spans)(data,width,h,sizes));
    return {flow,timeline,fold,framed,ordered};
  };
  const exports={make,validDate,readDate,dateText,calendar,pieces,UNITS};
  if(typeof module!=="undefined")module.exports=exports;else root.PdfFlows=exports;
})(globalThis);
