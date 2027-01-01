// PowerPointのグラフ（chartML）と、その数値の表（埋め込みのExcel）を作る。画面に依存しない。
(function(root){
  "use strict";
  // XMLに書けない文字は外す。対になっていないサロゲートも外す。
  const esc=s=>String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'').replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const emu=px=>Math.round(px*9525)||0;
  // 色は {color:'#rrggbb', alpha:0〜1}。
  const colorXml=c=>{const v=c.color.replace('#','').toUpperCase(),a=c.alpha??1;return a<1?`<a:srgbClr val="${v}"><a:alpha val="${Math.round(a*100000)}"/></a:srgbClr>`:`<a:srgbClr val="${v}"/>`};
  const fillXml=c=>c&&(c.alpha??1)>0?`<a:solidFill>${colorXml(c)}</a:solidFill>`:'<a:noFill/>';
  // 線は {color, alpha, width, dash:[線,間] か 'dot', round, tail}。破線の長さは、線の太さに対する割合で書く。
  function lineXml(l,tag='a:ln'){
    const dash=l.dash==='dot'?'<a:prstDash val="sysDot"/>':l.dash?`<a:custDash><a:ds d="${Math.round(l.dash[0]/l.width*100000)}" sp="${Math.round(l.dash[1]/l.width*100000)}"/></a:custDash>`:'<a:prstDash val="solid"/>';
    return `<${tag} w="${Math.max(0,Math.min(20116800,emu(l.width)))}"${l.round?' cap="rnd"':' cap="flat"'}>${fillXml(l)}${dash}${l.round?'<a:round/>':'<a:miter lim="800000"/>'}${l.tail?'<a:tailEnd type="triangle" w="lg" len="lg"/>':''}</${tag}>`;
  }
  const fontXml=f=>f?`<a:latin typeface="${esc(f)}"/><a:ea typeface="${esc(f)}"/><a:cs typeface="${esc(f)}"/>`:'';

  const v=(tag,val)=>`<c:${tag} val="${val}"/>`,z=n=>Number(n.toFixed(6));
  // 列の名前。0→A、26→AA。
  const column=i=>{let s='';for(let n=i+1;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s};
  const txPr=(s,t,more='')=>`<c:txPr><a:bodyPr${more}/><a:lstStyle/><a:p><a:pPr>${rich(s,t,'a:defRPr')}</a:pPr><a:endParaRPr lang="ja-JP"/></a:p></c:txPr>`;
  const rich=(s,t,tag)=>`<${tag}${tag==='a:rPr'?' lang="ja-JP"':''} sz="${Math.round((t.size??s.size)*75)}" b="${t.bold?1:0}">${fillXml(t.color??s.ink)}${fontXml(s.font)}</${tag}>`;
  const area=(fill,line)=>`<c:spPr>${fill?fillXml(fill):'<a:noFill/>'}${line?lineXml(line):'<a:ln><a:noFill/></a:ln>'}</c:spPr>`;

  // spec.sheet は、見出しの行を含む表。1列目が分類の名前。series の col と cats の列は、この表の番号で指す。
  const ref=(spec,col)=>`Sheet1!$${column(col)}$2:$${column(col)}$${spec.sheet.length}`;
  const strings=(spec,col)=>{const rows=spec.sheet.slice(1);return `<c:strRef><c:f>${ref(spec,col)}</c:f><c:strCache><c:ptCount val="${rows.length}"/>${rows.map((r,i)=>`<c:pt idx="${i}"><c:v>${esc(r[col]??'')}</c:v></c:pt>`).join('')}</c:strCache></c:strRef>`};
  const numbers=(spec,col)=>{const rows=spec.sheet.slice(1);return `<c:numRef><c:f>${ref(spec,col)}</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${rows.length}"/>${rows.map((r,i)=>r[col]===null||r[col]===undefined?'':`<c:pt idx="${i}"><c:v>${r[col]}</c:v></c:pt>`).join('')}</c:numCache></c:numRef>`};

  const shows=(on)=>v('showLegendKey',0)+v('showVal',on==='val'?1:0)+v('showCatName',0)+v('showSerName',0)+v('showPercent',on==='percent'?1:0)+v('showBubbleSize',0);
  const labelBody=(spec,l,show)=>`${l.format?`<c:numFmt formatCode="${esc(l.format)}" sourceLinked="0"/>`:''}<c:spPr>${l.back?fillXml(l.back):'<a:noFill/>'}<a:ln><a:noFill/></a:ln></c:spPr>${txPr(spec,l,' wrap="none"')}${l.at?v('dLblPos',l.at):''}${shows(show)}`;
  // labels は点ごとの書き方（なければ null）。いちばん多い書き方を全体に当て、違う点だけを書く。
  function labelsXml(spec,s){
    const list=s.labels??[],show=s.show??'val',keys=list.map(l=>l&&!l.text?JSON.stringify(l):''),count=new Map();for(const k of keys)if(k)count.set(k,(count.get(k)??0)+1);
    const main=[...count].sort((a,b)=>b[1]-a[1])[0]?.[0],here=spec.sheet.slice(1).map((r,i)=>r[s.col]!==null&&r[s.col]!==undefined?i:-1).filter(i=>i>=0),shown=here.filter(i=>list[i]).length,all=main&&shown*2>=here.length;
    const points=here.flatMap(i=>{
      const l=list[i];if(!l)return all?[`<c:dLbl>${v('idx',i)}${v('delete',1)}</c:dLbl>`]:[];
      if(l.text)return [`<c:dLbl>${v('idx',i)}<c:tx><c:rich><a:bodyPr wrap="none"/><a:lstStyle/><a:p><a:r>${rich(spec,l,'a:rPr')}<a:t>${esc(l.text)}</a:t></a:r></a:p></c:rich></c:tx>${labelBody(spec,l,show)}</c:dLbl>`];
      return all&&keys[i]===main?[]:[`<c:dLbl>${v('idx',i)}${labelBody(spec,l,show)}</c:dLbl>`];
    });
    if(!points.length&&!all)return '';
    return `<c:dLbls>${points.join('')}${all?labelBody(spec,JSON.parse(main),show):shows()}</c:dLbls>`;
  }
  const markerXml=m=>m?`<c:marker>${v('symbol','circle')}${v('size',Math.max(2,Math.min(72,Math.round(m.size*.75))))}${area(m.fill,m.line)}</c:marker>`:`<c:marker>${v('symbol','none')}</c:marker>`;

  // ---- 系列 ----
  const head=(spec,s,idx)=>`${v('idx',idx)}${v('order',idx)}<c:tx><c:strRef><c:f>Sheet1!$${column(s.col)}$1</c:f><c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>${esc(spec.sheet[0][s.col])}</c:v></c:pt></c:strCache></c:strRef></c:tx>`;
  const catVal=(spec,s)=>`<c:cat>${strings(spec,0)}</c:cat><c:val>${numbers(spec,s.col)}</c:val>`;
  const kinds={
    bar:{tag:'barChart',open:p=>v('barDir',p.horizontal?'bar':'col')+v('grouping',p.grouping??'clustered')+v('varyColors',0),close:p=>v('gapWidth',Math.max(0,Math.min(500,Math.round(p.gap))))+v('overlap',Math.max(-100,Math.min(100,Math.round(p.overlap??0)))),
      ser:(spec,s)=>`${area(s.fill,s.line)}${v('invertIfNegative',0)}${(s.points??[]).map(d=>`<c:dPt>${v('idx',d.i)}${v('invertIfNegative',0)}${v('bubble3D',0)}${area(d.fill,d.line)}</c:dPt>`).join('')}${labelsXml(spec,s)}${catVal(spec,s)}`},
    line:{tag:'lineChart',open:()=>v('grouping','standard')+v('varyColors',0),close:()=>v('marker',1),
      ser:(spec,s)=>`<c:spPr>${lineXml(s.line)}</c:spPr>${markerXml(s.marker)}${(s.points??[]).map(d=>`<c:dPt>${v('idx',d.i)}${markerXml(d.marker)}${v('bubble3D',0)}<c:spPr>${lineXml(s.line)}</c:spPr></c:dPt>`).join('')}${labelsXml(spec,s)}${catVal(spec,s)}${v('smooth',0)}`},
    area:{tag:'areaChart',open:p=>v('grouping',p.grouping??'standard')+v('varyColors',0),close:()=>'',ser:(spec,s)=>`${area(s.fill,s.line)}${catVal(spec,s)}`},
    pie:{tag:'pieChart',open:()=>v('varyColors',1),close:()=>v('firstSliceAng',0),ser:pieSeries,flat:true},
    donut:{tag:'doughnutChart',open:()=>v('varyColors',1),close:p=>v('firstSliceAng',0)+v('holeSize',p.hole),ser:pieSeries,flat:true},
    radar:{tag:'radarChart',open:()=>v('radarStyle','marker')+v('varyColors',0),close:()=>'',
      ser:(spec,s)=>`<c:spPr>${lineXml(s.line)}</c:spPr>${markerXml(s.marker)}${(s.points??[]).map(d=>`<c:dPt>${v('idx',d.i)}${markerXml(d.marker)}${v('bubble3D',0)}</c:dPt>`).join('')}${labelsXml(spec,s)}${catVal(spec,s)}`},
    scatter:{tag:'scatterChart',open:()=>v('scatterStyle','lineMarker')+v('varyColors',0),close:()=>'',
      ser:(spec,s)=>`<c:spPr><a:ln w="19050"><a:noFill/></a:ln></c:spPr>${markerXml(s.marker)}${(s.points??[]).map(d=>`<c:dPt>${v('idx',d.i)}${markerXml(d.marker)}${v('bubble3D',0)}</c:dPt>`).join('')}${labelsXml(spec,s)}<c:xVal>${numbers(spec,s.x)}</c:xVal><c:yVal>${numbers(spec,s.col)}</c:yVal>${v('smooth',0)}`},
    bubble:{tag:'bubbleChart',open:()=>v('varyColors',0),close:p=>v('bubbleScale',Math.max(1,Math.min(300,Math.round(p.scale))))+v('showNegBubbles',0)+v('sizeRepresents','area'),
      ser:(spec,s)=>`${area(s.fill,s.line)}${v('invertIfNegative',0)}${(s.points??[]).map(d=>`<c:dPt>${v('idx',d.i)}${v('invertIfNegative',0)}${v('bubble3D',0)}${area(d.fill,d.line)}</c:dPt>`).join('')}${labelsXml(spec,s)}<c:xVal>${numbers(spec,s.x)}</c:xVal><c:yVal>${numbers(spec,s.col)}</c:yVal><c:bubbleSize>${numbers(spec,s.amount)}</c:bubbleSize>${v('bubble3D',0)}`},
  };
  function pieSeries(spec,s){
    return `${(s.points??[]).map(d=>`<c:dPt>${v('idx',d.i)}${v('bubble3D',0)}${d.explosion?v('explosion',Math.round(d.explosion)):''}${area(d.fill,d.line)}</c:dPt>`).join('')}${labelsXml(spec,s)}${catVal(spec,s)}`;
  }

  // ---- 軸 ----
  // axis: {kind:'cat'|'val', id, cross, at:'b'|'l'|'r'|'t', hidden, reverse, min, max, unit, format, grid, line, color, crosses, skip, low}
  function axisXml(spec,a){
    const scaling=`<c:scaling>${v('orientation',a.reverse?'maxMin':'minMax')}${a.max===undefined?'':v('max',a.max)}${a.min===undefined?'':v('min',a.min)}</c:scaling>`,tag=a.kind==='cat'?'catAx':'valAx';
    return `<c:${tag}>${v('axId',a.id)}${scaling}${v('delete',a.hidden?1:0)}${v('axPos',a.at)}${a.grid?`<c:majorGridlines><c:spPr>${lineXml(a.grid)}</c:spPr></c:majorGridlines>`:''}<c:numFmt formatCode="${esc(a.format??'General')}" sourceLinked="0"/>${v('majorTickMark','none')}${v('minorTickMark','none')}${v('tickLblPos',a.labels===false?'none':a.low?'low':'nextTo')}<c:spPr>${a.line?lineXml(a.line):'<a:ln><a:noFill/></a:ln>'}</c:spPr>${txPr(spec,{color:a.color},a.kind==='cat'?' rot="0" vert="horz"':'')}${v('crossAx',a.cross)}${v('crosses',a.crosses??'autoZero')}${a.kind==='cat'?v('auto',0)+v('lblAlgn','ctr')+v('lblOffset',100)+v('tickLblSkip',a.skip??1)+v('noMultiLvlLbl',1):v('crossBetween',a.between??'between')+(a.unit?v('majorUnit',a.unit):'')}</c:${tag}>`;
  }
  const place=(b,s,inner)=>`<c:layout><c:manualLayout>${inner?v('layoutTarget','inner'):''}${v('xMode','edge')}${v('yMode','edge')}${v('x',z(b.x/s.width))}${v('y',z(b.y/s.height))}${v('w',z(b.w/s.width))}${v('h',z(b.h/s.height))}</c:manualLayout></c:layout>`;
  // spec: {width,height,font,size,ink,sheet,plots:[{type,series,axes:[id,id],…}],axes,plot:{x,y,w,h},legend:{x,y,w,h,drop:[番号]}}
  function chartXml(spec){
    let idx=0;
    const plots=spec.plots.map(p=>{const k=kinds[p.type];return `<c:${k.tag}>${k.open(p)}${p.series.map(s=>`<c:ser>${head(spec,s,idx++)}${k.ser(spec,s)}</c:ser>`).join('')}${k.close(p)}${k.flat?'':p.axes.map(a=>v('axId',a)).join('')}</c:${k.tag}>`}).join('');
    const l=spec.legend,legend=l?`<c:legend>${v('legendPos','t')}${(l.drop??[]).map(i=>`<c:legendEntry>${v('idx',i)}${v('delete',1)}</c:legendEntry>`).join('')}${place(l,spec)}${v('overlay',1)}${txPr(spec,{})}</c:legend>`:'';
    return `<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${v('date1904',0)}${v('roundedCorners',0)}<c:chart>${v('autoTitleDeleted',1)}<c:plotArea>${place(spec.plot,spec,true)}${plots}${(spec.axes??[]).map(a=>axisXml(spec,a)).join('')}<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr></c:plotArea>${legend}${v('plotVisOnly',1)}${v('dispBlanksAs','gap')}</c:chart><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${txPr(spec,{})}<c:externalData r:id="rId1">${v('autoUpdate',0)}</c:externalData></c:chartSpace>`;
  }

  // ---- 数値の表 ----
  function workbook(spec){
    const H='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n',S='http://schemas.openxmlformats.org/spreadsheetml/2006/main',R='http://schemas.openxmlformats.org/officeDocument/2006/relationships',P='http://schemas.openxmlformats.org/package/2006',T='application/vnd.openxmlformats-officedocument.spreadsheetml.',strings=[],known=new Map();
    const text=s=>{if(!known.has(s)){known.set(s,strings.length);strings.push(s)}return known.get(s)};
    const rows=spec.sheet.map((row,i)=>`<row r="${i+1}">${row.map((c,j)=>c===null||c===undefined?'':typeof c==='number'?`<c r="${column(j)}${i+1}"><v>${c}</v></c>`:`<c r="${column(j)}${i+1}" t="s"><v>${text(c)}</v></c>`).join('')}</row>`).join('');
    return [
      ['[Content_Types].xml',H+`<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${T}sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${T}worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${T}styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="${T}sharedStrings+xml"/></Types>`],
      ['_rels/.rels',H+`<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml',H+`<workbook xmlns="${S}" xmlns:r="${R}"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels',H+`<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${R}/styles" Target="styles.xml"/><Relationship Id="rId3" Type="${R}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`],
      ['xl/worksheets/sheet1.xml',H+`<worksheet xmlns="${S}"><cols><col min="1" max="1" width="24" customWidth="1"/></cols><sheetData>${rows}</sheetData></worksheet>`],
      ['xl/styles.xml',H+`<styleSheet xmlns="${S}"><fonts count="1"><font><sz val="11"/><name val="Yu Gothic"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
      ['xl/sharedStrings.xml',H+`<sst xmlns="${S}" count="${strings.length}" uniqueCount="${strings.length}">${strings.map(s=>`<si><t xml:space="preserve">${esc(s)}</t></si>`).join('')}</sst>`],
    ];
  }
  const exports={chartXml,workbook,column,kit:{esc,emu,colorXml,fillXml,lineXml,fontXml}};
  if(typeof module!=="undefined")module.exports=exports;else root.PdfPptxCharts=exports;
})(globalThis);
