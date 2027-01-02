// PPTXのファイルを組み立てる。スライドに置くもの（図形、文字、画像、表、グラフ）の一覧を受け取り、OOXMLのzipにする。
// 画面に依存しない。外へ通信しない。長さの単位は、受け取るときは紙面と同じpx（96dpi）。
(function(root){
  "use strict";
  const charts=typeof module!=="undefined"?require('./pptx-charts.js'):root.PdfPptxCharts;
  const {esc,emu,colorXml,fillXml,lineXml,fontXml}=charts.kit;
  const NS='xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
  const HEAD='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n',REL='http://schemas.openxmlformats.org/officeDocument/2006/relationships',PKG='http://schemas.openxmlformats.org/package/2006',APP='Simple PDF Maker AI';
  const n100=v=>Math.round(v*100),sum=a=>a.reduce((x,y)=>x+y,0),clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

  // ---- zip ----
  const table=Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^c>>>1:c>>>1;return c>>>0});
  const crc=bytes=>{let c=0xffffffff;for(let i=0;i<bytes.length;i++)c=table[(c^bytes[i])&255]^c>>>8;return (c^0xffffffff)>>>0};
  async function deflate(bytes){
    try{return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer())}
    catch{return null} // 圧縮できないブラウザーでは、そのまま入れる
  }
  // 日時は入れない（1980年1月1日にそろえる）。
  async function zip(files){
    const text=new TextEncoder(),parts=[],central=[];let at=0;
    for(const [name,data] of files){
      const raw=typeof data==='string'?text.encode(data):data,small=/\.(png|jpe?g|xlsx)$/.test(name)?null:await deflate(raw),body=small&&small.length<raw.length?small:raw,title=text.encode(name);
      const field=(size,put)=>{const v=new DataView(new ArrayBuffer(size));put(v);return new Uint8Array(v.buffer)},common=(v,o)=>{v.setUint16(o,20,true);v.setUint16(o+2,0x800,true);v.setUint16(o+4,body===raw?0:8,true);v.setUint16(o+6,0,true);v.setUint16(o+8,33,true);v.setUint32(o+10,crc(raw),true);v.setUint32(o+14,body.length,true);v.setUint32(o+18,raw.length,true);v.setUint16(o+22,title.length,true)};
      central.push(field(46,v=>{v.setUint32(0,0x02014b50,true);v.setUint16(4,20,true);common(v,6);v.setUint32(42,at,true)}),title);
      const local=field(30,v=>{v.setUint32(0,0x04034b50,true);common(v,4)});parts.push(local,title,body);at+=local.length+title.length+body.length;
    }
    const size=sum(central.map(c=>c.length)),end=new DataView(new ArrayBuffer(22));
    end.setUint32(0,0x06054b50,true);end.setUint16(8,files.length,true);end.setUint16(10,files.length,true);end.setUint32(12,size,true);end.setUint32(16,at,true);
    const all=[...parts,...central,new Uint8Array(end.buffer)],out=new Uint8Array(at+size+22);let o=0;for(const p of all){out.set(p,o);o+=p.length}return out;
  }

  // ---- 文字 ----
  // text: {paras, anchor, ins:[左,上,右,下], wrap}。paras の1つは {runs, align, line, before, bullet, indent}。
  function runXml(r,deco=''){
    if(r.br)return `<a:br>${props(r,'a:rPr')}</a:br>`;
    const t=`<a:t>${esc(r.text)}</a:t>`;
    return r.field?`<a:fld id="{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}" type="slidenum">${props(r,'a:rPr',deco)}${t}</a:fld>`:`<a:r>${props(r,'a:rPr',deco)}${t}</a:r>`;
  }
  const props=(r,tag,deco='')=>`<${tag} lang="ja-JP" altLang="en-US" sz="${clamp(Math.round(r.size*75),100,400000)}" b="${r.bold?1:0}" i="${r.italic?1:0}"${r.underline?' u="sng"':''}${r.strike?' strike="sngStrike"':''}${r.spacing?` spc="${Math.round(r.spacing*75)}"`:''} dirty="0">${fillXml(r.color)}${deco}${fontXml(r.font)}</${tag}>`;
  function paraXml(p,deco){
    const b=p.bullet,mark=b?`<a:buFont typeface="${esc(p.runs[0]?.font||'+mn-ea')}"/>${b.number?`<a:buAutoNum type="arabicPeriod"${b.number>1?` startAt="${b.number}"`:''}/>`:`<a:buChar char="${esc(b.char)}"/>`}`:'<a:buNone/>',first=p.runs[0];
    const align={left:'l',center:'ctr',right:'r',justify:'just'}[p.align]??'l';
    return `<a:p><a:pPr marL="${emu(p.indent??0)}" indent="${b?-emu(p.indent??0):0}" algn="${align}">${p.line?`<a:lnSpc><a:spcPts val="${clamp(n100(p.line*.75),0,158400)}"/></a:lnSpc>`:''}<a:spcBef><a:spcPts val="${clamp(n100((p.before??0)*.75),0,158400)}"/></a:spcBef><a:spcAft><a:spcPts val="0"/></a:spcAft>${mark}</a:pPr>${p.runs.filter(r=>r.br||r.text).map(r=>runXml(r,deco)).join('')}${first?props(first,'a:endParaRPr'):''}</a:p>`;
  }
  const body=(t,tag='p:txBody')=>`<${tag}><a:bodyPr wrap="${t.wrap===false?'none':'square'}" lIns="${emu(Math.max(0,t.ins[0]))}" tIns="${emu(Math.max(0,t.ins[1]))}" rIns="${emu(Math.max(0,t.ins[2]))}" bIns="${emu(Math.max(0,t.ins[3]))}" rtlCol="0" anchor="${t.anchor??'t'}"><a:noAutofit/></a:bodyPr><a:lstStyle/>${t.paras.map(p=>paraXml(p,t.shadow?shadowXml(t.shadow):'')).join('')}</${tag}>`;

  // ---- 図形 ----
  const shadowXml=s=>s&&s.alpha>0?`<a:effectLst><a:outerShdw blurRad="${emu(s.blur)}" dist="${emu(Math.hypot(s.x,s.y))}" dir="${Math.round(((Math.atan2(s.y,s.x)*180/Math.PI+360)%360)*60000)%21600000}" algn="ctr" rotWithShape="1"><a:srgbClr val="${(s.color??'#000000').slice(1).toUpperCase()}"><a:alpha val="${Math.round(s.alpha*100000)}"/></a:srgbClr></a:outerShdw></a:effectLst>`:'';
  const xfrm=(i,tag='a:xfrm',more='')=>`<${tag}${i.rot?` rot="${Math.round(((i.rot%360+360)%360)*60000)%21600000}"`:''}${i.flipH?' flipH="1"':''}${i.flipV?' flipV="1"':''}><a:off x="${emu(i.x)}" y="${emu(i.y)}"/><a:ext cx="${emu(Math.max(0,i.w))}" cy="${emu(Math.max(0,i.h))}"/>${more}</${tag}>`;
  // path は、始点からの並び。[['M',x,y],['L',x,y],['C',x1,y1,x2,y2,x,y],['Z']]。座標は図形の左上から。
  function geomXml(i){
    if(!i.path){const adj=i.prst==='roundRect'?`<a:gd name="adj" fmla="val ${clamp(Math.round(i.radius/Math.max(1e-6,Math.min(i.w,i.h))*100000),0,50000)}"/>`:'';return `<a:prstGeom prst="${i.prst??'rect'}"><a:avLst>${adj}</a:avLst></a:prstGeom>`}
    const pt=(x,y)=>`<a:pt x="${emu(x)}" y="${emu(y)}"/>`,step={M:c=>`<a:moveTo>${pt(c[1],c[2])}</a:moveTo>`,L:c=>`<a:lnTo>${pt(c[1],c[2])}</a:lnTo>`,C:c=>`<a:cubicBezTo>${pt(c[1],c[2])}${pt(c[3],c[4])}${pt(c[5],c[6])}</a:cubicBezTo>`,Z:()=>'<a:close/>'};
    return `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst><a:path w="${emu(i.w)}" h="${emu(i.h)}"${i.fill?'':' fill="none"'}>${i.path.map(c=>step[c[0]](c)).join('')}</a:path></a:pathLst></a:custGeom>`;
  }
  const lineOr=l=>l?lineXml(l):'<a:ln><a:noFill/></a:ln>';
  const nv=(i,ctx,fallback)=>{const id=++ctx.id;return `<p:cNvPr id="${id}" name="${esc(i.name??fallback)} ${id}"${i.descr?` descr="${esc(i.descr.slice(0,1000))}"`:''}${i.hidden?' hidden="1"':''}/>`};
  const makers={
    shape(i,ctx){
      const box=i.text&&!i.fill&&!i.line&&!i.path;
      return `<p:sp><p:nvSpPr>${nv(i,ctx,i.title?'タイトル':box?'文字':'図形')}<p:cNvSpPr${box&&!i.title?' txBox="1"':''}>${i.title?'<a:spLocks noGrp="1"/>':''}</p:cNvSpPr><p:nvPr>${i.title?'<p:ph type="title"/>':''}</p:nvPr></p:nvSpPr><p:spPr>${xfrm(i)}${geomXml(i)}${i.fill?fillXml(i.fill):'<a:noFill/>'}${lineOr(i.line)}${shadowXml(i.shadow)||(i.title?'<a:effectLst/>':'')}</p:spPr>${i.text?body(i.text):'<p:txBody><a:bodyPr rtlCol="0" anchor="ctr"/><a:lstStyle/><a:p><a:endParaRPr lang="ja-JP"/></a:p></p:txBody>'}</p:sp>`;
    },
    line:(i,ctx)=>`<p:cxnSp><p:nvCxnSpPr>${nv(i,ctx,'線')}<p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr>${xfrm(i)}<a:prstGeom prst="line"><a:avLst/></a:prstGeom>${lineOr(i.line)}${shadowXml(i.shadow)}</p:spPr></p:cxnSp>`,
    pic(i,ctx){
      const c=i.crop,cut=c&&Object.values(c).some(v=>v>0)?`<a:srcRect ${['l','t','r','b'].filter(k=>c[k]>0).map(k=>`${k}="${Math.round(c[k]*100000)}"`).join(' ')}/>`:'';
      return `<p:pic><p:nvPicPr>${nv(i,ctx,'画像')}<p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${ctx.media(i.src)}">${i.alpha<1?`<a:alphaModFix amt="${Math.round(i.alpha*100000)}"/>`:''}</a:blip>${cut}<a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm(i)}${geomXml(i)}${i.line?lineXml(i.line):''}${shadowXml(i.shadow)}</p:spPr></p:pic>`;
    },
    table(i,ctx){
      const edge=(k,l)=>l?lineXml(l,'a:ln'+k):`<a:ln${k} w="0"><a:noFill/></a:ln${k}>`;
      const cell=c=>`<a:tc>${body({...c.text,ins:[0,0,0,0]},'a:txBody').replace(/<a:bodyPr.*?<\/a:bodyPr>/,'<a:bodyPr/>')}<a:tcPr marL="${emu(c.text.ins[0])}" marR="${emu(c.text.ins[2])}" marT="${emu(c.text.ins[1])}" marB="${emu(c.text.ins[3])}" anchor="t">${edge('L',c.left)}${edge('R',c.right)}${edge('T',c.top)}${edge('B',c.bottom)}${c.fill?fillXml(c.fill):'<a:noFill/>'}</a:tcPr></a:tc>`;
      return frame(i,ctx,'表',`<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1"${i.total?' lastRow="1"':''}/><a:tblGrid>${i.cols.map(w=>`<a:gridCol w="${emu(w)}"/>`).join('')}</a:tblGrid>${i.rows.map(r=>`<a:tr h="${emu(r.h)}">${r.cells.map(cell).join('')}</a:tr>`).join('')}</a:tbl></a:graphicData>`,true);
    },
    chart:(i,ctx)=>frame(i,ctx,'グラフ',`<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="${ctx.chart(i.chart)}"/></a:graphicData>`),
    group(i,ctx){
      const head=nv(i,ctx,'グループ'),b=boundsOf(i.items),box={...b};
      return `<p:grpSp><p:nvGrpSpPr>${head}<p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr>${xfrm(box,'a:xfrm',`<a:chOff x="${emu(b.x)}" y="${emu(b.y)}"/><a:chExt cx="${emu(b.w)}" cy="${emu(b.h)}"/>`)}</p:grpSpPr>${i.items.map(c=>makers[c.kind](c,ctx)).join('')}</p:grpSp>`;
    },
  };
  const frame=(i,ctx,name,inner,fixed)=>`<p:graphicFrame><p:nvGraphicFramePr>${nv(i,ctx,name)}<p:cNvGraphicFramePr>${fixed?'<a:graphicFrameLocks noGrp="1"/>':''}</p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>${xfrm(i,'p:xfrm')}<a:graphic>${inner}</a:graphic></p:graphicFrame>`;
  // 回した図形は、回した後の外枠で数える。
  function boundsOf(items){
    const boxes=items.map(i=>{if(i.kind==='group')return boundsOf(i.items);if(!i.rot)return i;const t=i.rot*Math.PI/180,c=Math.abs(Math.cos(t)),s=Math.abs(Math.sin(t)),w=i.w*c+i.h*s,h=i.w*s+i.h*c;return {x:i.x+(i.w-w)/2,y:i.y+(i.h-h)/2,w,h}});
    const x=Math.min(...boxes.map(b=>b.x)),y=Math.min(...boxes.map(b=>b.y));return {x,y,w:Math.max(...boxes.map(b=>b.x+b.w))-x,h:Math.max(...boxes.map(b=>b.y+b.h))-y};
  }

  // ---- 部品（パート）の一覧 ----
  const relsXml=list=>HEAD+`<Relationships xmlns="${PKG}/relationships">${list.map(([id,type,target])=>`<Relationship Id="${id}" Type="${type.includes('/')?type:`${REL}/${type}`}" Target="${target}"/>`).join('')}</Relationships>`;
  const tree=inner=>`<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${inner}</p:spTree>`;
  const plain=c=>c.replace('#','').toUpperCase();
  function themeXml(d){
    const c=d.colors,slot=(k,v)=>`<a:${k}><a:srgbClr val="${plain(v)}"/></a:${k}>`,font=k=>`<a:${k}><a:latin typeface="${esc(d.font)}"/><a:ea typeface="${esc(d.font)}"/><a:cs typeface=""/></a:${k}>`,fill='<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>',ln=w=>`<a:ln w="${w}">${fill}</a:ln>`,fx='<a:effectStyle><a:effectLst/></a:effectStyle>';
    return HEAD+`<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="${APP}"><a:themeElements><a:clrScheme name="${APP}">${slot('dk1',c.text)}${slot('lt1',c.bg)}${slot('dk2',c.accent)}${slot('lt2',c.surface)}${d.series.slice(0,6).map((v,i)=>slot('accent'+(i+1),v)).join('')}${slot('hlink',c.accent)}${slot('folHlink',c.muted)}</a:clrScheme><a:fontScheme name="${APP}">${font('majorFont')}${font('minorFont')}</a:fontScheme><a:fmtScheme name="${APP}"><a:fillStyleLst>${fill.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${ln(6350)}${ln(12700)}${ln(19050)}</a:lnStyleLst><a:effectStyleLst>${fx.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${fill.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>`;
  }
  const titleHolder=(d,text)=>`<p:sp><p:nvSpPr><p:cNvPr id="2" name="タイトル 1"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="${emu(d.width*.08)}" y="${emu(d.height*.05)}"/><a:ext cx="${emu(d.width*.84)}" cy="${emu(d.height*.1)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr anchor="ctr"/><a:lstStyle/><a:p><a:r><a:rPr lang="ja-JP"/><a:t>${text}</a:t></a:r></a:p></p:txBody></p:sp>`;
  const masterXml=(d,layouts)=>HEAD+`<p:sldMaster ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:schemeClr val="bg1"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>${tree(titleHolder(d,'タイトル'))}</p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst>${Array.from({length:layouts},(_,i)=>`<p:sldLayoutId id="${2147483649+i}" r:id="rId${i+1}"/>`).join('')}</p:sldLayoutIdLst><p:txStyles><p:titleStyle>${level('a:lvl1pPr',2100,'mj')}</p:titleStyle><p:bodyStyle>${level('a:lvl1pPr',1500,'mn')}</p:bodyStyle><p:otherStyle>${level('a:lvl1pPr',1200,'mn')}</p:otherStyle></p:txStyles></p:sldMaster>`;
  const level=(tag,size,font)=>`<${tag} marL="0" algn="l"><a:buNone/><a:defRPr sz="${size}"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+${font}-lt"/><a:ea typeface="+${font}-ea"/></a:defRPr></${tag}>`;

  // スライドの背景。fade は、左上から右下へのグラデーション。
  const backXml=(color,fade)=>`<p:bg><p:bgPr>${fade?`<a:gradFill rotWithShape="1"><a:gsLst>${fade.map((c,i)=>`<a:gs pos="${Math.round(i/(fade.length-1)*100000)}"><a:srgbClr val="${plain(c)}"/></a:gs>`).join('')}</a:gsLst><a:lin ang="2700000" scaled="1"/></a:gradFill>`:fillXml({color,alpha:1})}<a:effectLst/></p:bgPr></p:bg>`;
  // 土台の背景を置いたレイアウト。スライドの後ろに固定され、編集の画面では選べない。「スライドマスター」で直せる。
  function layoutXml(deck,ground,n){
    const ctx={id:10,media(){throw new Error('背景に画像は置けません。')},chart(){throw new Error('背景にグラフは置けません。')}};
    return HEAD+`<p:sldLayout ${NS} preserve="1" userDrawn="1"><p:cSld name="${esc(ground.name)} ${n}">${tree(ground.items.map(i=>makers[i.kind](i,ctx)).join('')+titleHolder(deck,'タイトル'))}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;
  }

  // deck: {title,width,height,font,colors,series,slides:[{background,items,ground}],media:{src→{bytes,ext}}}。ground は {name,fade,items}
  async function write(deck,progress=()=>{}){
    const files=[],types=[],media=new Map(),put=(name,data,type)=>{files.push([name,data]);if(type)types.push([name,type])},PML='application/vnd.openxmlformats-officedocument.presentationml.',OFF='application/vnd.openxmlformats-officedocument.';let charted=0;
    // 同じ背景のスライドは、1つのレイアウトを分け合う。1番目は、背景のないレイアウト。
    const layouts=[null],shared=new Map(),layoutOf=g=>{if(!g?.items.length)return 1;const key=JSON.stringify(g.items);if(!shared.has(key)){layouts.push(g);shared.set(key,layouts.length)}return shared.get(key)};
    for(const [n,s] of deck.slides.entries()){
      const rels=[['rId1','slideLayout',`../slideLayouts/slideLayout${layoutOf(s.ground)}.xml`]],found=new Map(),ctx={id:1,
        media(src){
          if(!found.has(src)){
            if(!media.has(src)){const m=deck.media[src];if(!m)throw new Error('画像がありません。');media.set(src,`image${media.size+1}.${m.ext}`)}
            const id='rId'+(rels.length+1);rels.push([id,'image','../media/'+media.get(src)]);found.set(src,id);
          }
          return found.get(src);
        },
        chart(spec){const k=++charted,id='rId'+(rels.length+1);rels.push([id,'chart',`../charts/chart${k}.xml`]);pending.push([k,spec]);return id}},pending=[];
      const inner=s.items.map(i=>makers[i.kind](i,ctx)).join('');
      put(`ppt/slides/slide${n+1}.xml`,HEAD+`<p:sld ${NS}><p:cSld>${backXml(s.background,s.ground?.fade)}${tree(inner)}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`,PML+'slide+xml');
      put(`ppt/slides/_rels/slide${n+1}.xml.rels`,relsXml(rels));
      for(const [k,spec] of pending){
        put(`ppt/charts/chart${k}.xml`,HEAD+charts.chartXml(spec),OFF+'drawingml.chart+xml');
        put(`ppt/charts/_rels/chart${k}.xml.rels`,relsXml([['rId1','package',`../embeddings/Microsoft_Excel_Sheet${k}.xlsx`]]));
        put(`ppt/embeddings/Microsoft_Excel_Sheet${k}.xlsx`,await zip(charts.workbook(spec)));
      }
      await progress(n+1);
    }
    for(const [src,name] of media)put('ppt/media/'+name,deck.media[src].bytes);
    put('ppt/theme/theme1.xml',themeXml(deck),OFF+'theme+xml');
    put('ppt/slideMasters/slideMaster1.xml',masterXml(deck,layouts.length),PML+'slideMaster+xml');
    put('ppt/slideMasters/_rels/slideMaster1.xml.rels',relsXml([...layouts.map((_,i)=>[`rId${i+1}`,'slideLayout',`../slideLayouts/slideLayout${i+1}.xml`]),[`rId${layouts.length+1}`,'theme','../theme/theme1.xml']]));
    put('ppt/slideLayouts/slideLayout1.xml',HEAD+`<p:sldLayout ${NS} type="titleOnly" preserve="1"><p:cSld name="タイトルのみ">${tree(titleHolder(deck,'タイトル'))}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`,PML+'slideLayout+xml');
    layouts.forEach((g,i)=>{
      if(g)put(`ppt/slideLayouts/slideLayout${i+1}.xml`,layoutXml(deck,g,i),PML+'slideLayout+xml');
      put(`ppt/slideLayouts/_rels/slideLayout${i+1}.xml.rels`,relsXml([['rId1','slideMaster','../slideMasters/slideMaster1.xml']]));
    });
    const main=[['rId1','slideMaster','slideMasters/slideMaster1.xml'],...deck.slides.map((_,i)=>[`rId${i+2}`,'slide',`slides/slide${i+1}.xml`])],next=main.length+1;
    main.push(['rId'+next,'presProps','presProps.xml'],['rId'+(next+1),'viewProps','viewProps.xml'],['rId'+(next+2),'theme','theme/theme1.xml'],['rId'+(next+3),'tableStyles','tableStyles.xml']);
    put('ppt/presentation.xml',HEAD+`<p:presentation ${NS} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${deck.slides.map((_,i)=>`<p:sldId id="${256+i}" r:id="rId${i+2}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${emu(deck.width)}" cy="${emu(deck.height)}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,PML+'presentation.main+xml');
    put('ppt/_rels/presentation.xml.rels',relsXml(main));
    put('ppt/presProps.xml',HEAD+`<p:presentationPr ${NS}/>`,PML+'presProps+xml');
    put('ppt/viewProps.xml',HEAD+`<p:viewPr ${NS}/>`,PML+'viewProps+xml');
    put('ppt/tableStyles.xml',HEAD+'<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>',PML+'tableStyles+xml');
    // 作成者には、このアプリの名前だけを入れる。利用者の名前とフォルダーは、ブラウザーから分からず、入らない。
    put('docProps/core.xml',HEAD+`<cp:coreProperties xmlns:cp="${PKG}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(deck.title)}</dc:title><dc:creator>${APP}</dc:creator><cp:lastModifiedBy>${APP}</cp:lastModifiedBy></cp:coreProperties>`,'application/vnd.openxmlformats-package.core-properties+xml');
    put('docProps/app.xml',HEAD+`<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>${APP}</Application><Slides>${deck.slides.length}</Slides></Properties>`,OFF+'extended-properties+xml');
    const root=relsXml([['rId1','officeDocument','ppt/presentation.xml'],['rId2',`${PKG}/relationships/metadata/core-properties`,'docProps/core.xml'],['rId3','extended-properties','docProps/app.xml']]);
    const content=HEAD+`<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="xlsx" ContentType="${OFF}spreadsheetml.sheet"/>${types.map(([n,t])=>`<Override PartName="/${n}" ContentType="${t}"/>`).join('')}</Types>`;
    return zip([['[Content_Types].xml',content],['_rels/.rels',root],...files]);
  }
  charts.kit.zip=zip;
  const exports={write,zip,boundsOf,crc};
  if(typeof module!=="undefined")module.exports=exports;else root.PdfPptx=exports;
})(globalThis);
