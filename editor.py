"""Bounded local-only editor server and PPTX importer."""
import argparse, base64, io, json, re, select, socket, zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path, PurePosixPath
from posixpath import normpath, join
from xml.etree import ElementTree as E

import ai, connections

# 本文が届かなくなってから、あきらめるまでの秒数。AIを呼ぶ前なので、待っても利用枠は使わない。
BODY_TIMEOUT = 60
class Unread(Exception):
    """要求の本文を最後まで受け取れなかった。code は slow（時間切れ）か cut（途中で切れた）。"""
    TEXT={"slow":"を受け取るのに時間がかかっています。PCの負荷が下がってから、もう一度試してください。","cut":"が途中で切れました。もう一度試してください。"}
    def __init__(self, code, what): super().__init__(what+self.TEXT[code]); self.code=code
ROOT = Path(__file__).resolve().parent / "public"
MAX = 24*1024*1024
NS = dict(p="http://schemas.openxmlformats.org/presentationml/2006/main",
          a="http://schemas.openxmlformats.org/drawingml/2006/main",
          r="http://schemas.openxmlformats.org/officeDocument/2006/relationships")
def tag(k): return "{"+NS[k[0]]+"}"+k[2:]
def parse_pptx(data):
    warnings = set()
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        files = z.infolist()
        if len(files) > 3000 or sum(f.file_size for f in files) > 100*1024*1024:
            raise ValueError("展開後のPPTXが上限を超えています")
        def xml(path):
            f=z.getinfo(path)
            if f.file_size > 3*1024*1024: raise ValueError("XMLが大きすぎます")
            dat = z.read(f)
            if b'<!doctype' in dat.replace(b'\0',b'').lower() or b'<!entity' in dat.replace(b'\0',b'').lower():
                raise ValueError("DTD付きXMLは読み込めません")
            return E.fromstring(dat)
        def rels(path):
            p=PurePosixPath(path)
            rel=join(str(p.parent), "_rels", p.name+".rels")
            if rel not in z.namelist(): return {}
            return {n.attrib["Id"]: normpath(n.attrib["Target"].lstrip("/") if n.attrib["Target"].startswith("/") else join(str(p.parent),n.attrib["Target"]))
                    for n in xml(rel) if n.attrib.get("TargetMode") != "External"}
        deck="ppt/presentation.xml"; root=xml(deck); links=rels(deck)
        sz=root.find("p:sldSz",NS)
        cx,cy=(int(sz.get("cx")),int(sz.get("cy"))) if sz is not None else (12192000,6858000)
        if min(cx,cy)<=0 or not .12<=cx/cy<=8: raise ValueError("未対応のスライド寸法です")
        width=round(1056*min(1,cx/cy)); height=round(width*cy/cx)
        pages=[]; media_bytes=0
        for s in root.findall("p:sldIdLst/p:sldId",NS)[:100]:
            source=links.get(s.get(tag("r:id")),"")
            if not re.fullmatch(r"ppt/slides/[^/]+\.xml",source): continue
            tree=xml(source).find("p:cSld/p:spTree",NS); media=rels(source)
            bgc=xml(source).find("p:cSld/p:bg/p:bgPr/a:solidFill/a:srgbClr",NS)
            background="#"+bgc.get("val") if bgc is not None else "#ffffff"
            blocks=[]
            if tree is None: continue
            for n in list(tree)[:400]:
                kind=n.tag.split("}")[-1]
                if kind in ("nvGrpSpPr","grpSpPr"): continue
                if kind not in ("sp","pic"):
                    warnings.add("グループ・図表・線などの未対応要素は省略しました")
                    continue
                xfrm=n.find("p:spPr/a:xfrm",NS)
                off=xfrm.find("a:off",NS) if xfrm is not None else None
                ext=xfrm.find("a:ext",NS) if xfrm is not None else None
                if off is None or ext is None:
                    warnings.add("マスターから座標を継承した要素は初期位置に配置しました")
                    x,y,w,h=30,30+len(blocks)*32,min(width-60,500),65
                else:
                    x=int(off.get("x"))*width/cx; y=int(off.get("y"))*height/cy
                    w=int(ext.get("cx"))*width/cx; h=int(ext.get("cy"))*height/cy
                if xfrm is not None and any(xfrm.get(k) for k in ("rot","flipV","flipH")):
                    warnings.add("回転と反転は再現していません")
                b=dict(x=round(x),y=round(y),w=max(8,round(w)),h=max(8,round(h)))
                if kind=="pic":
                    blip=n.find("p:blipFill/a:blip",NS)
                    name=media.get(blip.get(tag("r:embed")),"") if blip is not None else ""
                    mime={".jpg":"jpeg",".jpeg":"jpeg",".png":"png",".gif":"gif",".webp":"webp"}.get(PurePosixPath(name).suffix.lower())
                    if not mime or not name.startswith("ppt/media/") or name not in z.namelist():
                        warnings.add("対応外の画像を省略しました"); continue
                    size=z.getinfo(name).file_size
                    if size > 4*1024*1024 or media_bytes+size > 16*1024*1024:
                        warnings.add("画像の容量上限により一部を省略しました"); continue
                    media_bytes+=size
                    b.update(type="image",src=f"data:image/{mime};base64,"+base64.b64encode(z.read(name)).decode())
                else:
                    geom=n.find("p:spPr/a:prstGeom",NS)
                    fill=n.find("p:spPr/a:solidFill/a:srgbClr",NS)
                    shape=geom.get("prst") if geom is not None else None
                    rect={"rect":"rect","roundRect":"round","ellipse":"ellipse"}.get(shape,"rect")
                    tx=n.findall("p:txBody/a:p", NS)
                    lines=[]
                    for p in tx:
                        lines.append("".join("".join(child.itertext()) if child.tag==tag("a:t") else "\n" if child.tag==tag("a:br") else "" for child in p.iter()))
                    value="\n".join(lines).strip()
                    if value:
                        rp=n.find(".//a:rPr",NS)
                        c=rp.find("a:solidFill/a:srgbClr",NS) if rp is not None else None
                        try: font=max(8,min(180,round(int(rp.get("sz","1650"))/100*12700*width/cx))) if rp is not None else 22
                        except ValueError: font=22
                        b.update(type="text",text=value,font=font,color="#"+c.get("val") if c is not None else "#1e2230",
                                 fill="#"+fill.get("val") if fill is not None else "transparent",
                                 bold=rp is not None and rp.get("b") in ("1","true"))
                    elif shape or fill is not None:
                        b.update(type="shape",shape=rect,fill="#"+fill.get("val") if fill is not None else "#dcecfb")
                    else: continue
                blocks.append(b)
            pages.append(dict(title=f"スライド {len(pages)+1}",background=background,blocks=blocks))
        if not pages: raise ValueError("読み込めるスライドがありません")
        if len(root.findall("p:sldIdLst/p:sldId",NS)) > 100: warnings.add("先頭100枚に限定しました")
        warnings.add("テーマ・フォント・複雑な書式・トリミングは元と異なる場合があります")
        return dict(version=1,title="PPTXから取り込み",width=width,height=height,pages=pages), sorted(warnings)

class Handler(BaseHTTPRequestHandler):
    def permitted(self):
        return self.headers.get("Host") == f"127.0.0.1:{self.server.server_port}"
    def send_data(self, status, payload, mime):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src data: 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'")
        self.end_headers(); self.wfile.write(payload)
    def do_GET(self):
        known={"/":("index.html","text/html"),"/editor.js":("editor.js","text/javascript"),"/style.css":("style.css","text/css"),"/model.js":("model.js","text/javascript"),"/look.js":("look.js","text/javascript"),"/arrange.js":("arrange.js","text/javascript"),"/look-panel.js":("look-panel.js","text/javascript"),"/panels.js":("panels.js","text/javascript"),"/settings.js":("settings.js","text/javascript"),"/settings-panel.js":("settings-panel.js","text/javascript"),"/document-settings.js":("document-settings.json","text/javascript"),"/block-settings.js":("block-settings.json","text/javascript"),"/design-patterns.js":("design-patterns.json","text/javascript"),"/grounds.js":("grounds.js","text/javascript"),"/design-picker.js":("design-picker.js","text/javascript"),"/shapes.js":("shapes.js","text/javascript"),"/design.js":("design.js","text/javascript"),"/parts.js":("parts.js","text/javascript"),"/analytics.js":("analytics.js","text/javascript"),"/volumes.js":("volumes.js","text/javascript"),"/icons.js":("icons.js","text/javascript"),"/charts.js":("charts.js","text/javascript"),"/flows.js":("flows.js","text/javascript"),"/frames.js":("frames.js","text/javascript"),"/relations.js":("relations.js","text/javascript"),"/theme.js":("theme.js","text/javascript"),"/generation.js":("generation.js","text/javascript"),"/types.js":("types.js","text/javascript"),"/connection.js":("connection.js","text/javascript"),"/type-dialogs.js":("type-dialogs.js","text/javascript"),"/slide-types.js":("slide-types.json","text/javascript"),"/layouts-data.js":("layouts.json","text/javascript"),"/layouts.js":("layouts.js","text/javascript"),"/layout-body.js":("layout-body.js","text/javascript"),"/layout-drop.js":("layout-drop.js","text/javascript"),"/layout-picker.js":("layout-picker.js","text/javascript")}
        known["/autosave.js"]=("autosave.js","text/javascript")
        for name in ("pptx-charts","pptx","pptx-page","pptx-graph","pptx-export"): known[f"/{name}.js"]=(f"{name}.js","text/javascript")
        if not self.permitted() or self.path not in known:
            return self.send_data(404,b"Not found","text/plain")
        name,mime=known[self.path]; payload=(ROOT/name).read_bytes()
        # 種類とブロックの設定の定義は1か所だけに書き、画面には起動時に待たずに読める形で配る。
        if name.endswith(".json"): payload=b"globalThis."+{"slide-types.json":b"SlideTypes","block-settings.json":b"BlockSettings","document-settings.json":b"DocumentSettings","design-patterns.json":b"DesignPatterns","layouts.json":b"PageLayouts"}[name]+b"="+payload.strip()+b";"
        self.send_data(200,payload,mime+"; charset=utf-8")
    def do_POST(self):
        routes={"/api/pptx":("application/octet-stream",self.import_pptx),"/api/ai/page":("application/json",self.generate_page),"/api/ai/settings":("application/json",self.generate_page),
                **{f"/api/ai/connection/{name}":("application/json",lambda name=name:self.connection_action(name)) for name in connections.ACTIONS}}
        mime,action=routes.get(self.path,(None,None))
        if not self.permitted() or not action or self.headers.get("Origin")!=f"http://127.0.0.1:{self.server.server_port}" or self.headers.get("Content-Type")!=mime:
            self.discard_body()
            return self.send_data(403,b"Forbidden","text/plain")
        action()
    def discard_body(self):
        """断る要求の短い本文を読み捨てる。残したまま閉じると、断った返事が届かないことがある。"""
        try:
            self.connection.settimeout(1)
            self.rfile.read(min(max(int(self.headers.get("Content-Length","0")),0),65536))
        except (ValueError, OSError): pass
    def send_json(self, status, value):
        self.send_data(status,json.dumps(value,ensure_ascii=False).encode(),"application/json")
    def disconnected(self):
        """生成の中止や、画面を閉じたことを見分ける。"""
        try:
            return bool(select.select([self.connection],[],[],0)[0]) and self.connection.recv(1,socket.MSG_PEEK)==b""
        except OSError: return True
    def read_body(self, limit, what):
        """要求の本文。大きさが違えば ValueError、届かなければ Unread。どちらも、まだ何も始めていない。"""
        length=int(self.headers.get("Content-Length","0"))
        if not 0 < length <= limit: raise ValueError("invalid length")
        self.connection.settimeout(BODY_TIMEOUT)
        try: body=self.rfile.read(length)
        except OSError as error:
            ai.note("read",error)
            raise Unread("slow" if isinstance(error,TimeoutError) else "cut",what) from None
        if len(body)<length:
            ai.note("read",EOFError())
            raise Unread("cut",what)
        return body
    def connection_action(self, name):
        try: result=connections.act(name,json.loads(self.read_body(1000,"操作の内容")))
        except Unread as error: return self.send_json(400,{"error":str(error)})
        except (ValueError, OSError, RecursionError):
            return self.send_json(400,{"error":"操作を読み取れませんでした。画面を再読込して、もう一度試してください。"})
        self.send_json(200,result)
    def generate_page(self):
        try:
            result=connections.generate(json.loads(self.read_body(MAX,"AIへ渡す内容")),self.disconnected,self.headers.get("X-AI-Provider",connections.DEFAULT))
        except ai.Cancelled: return
        except ai.AIError as error: return self.send_json(502,{"error":str(error),"code":error.code,**({"cost":error.cost} if error.cost else {})})
        except Unread as error: return self.send_json(400,{"error":str(error),"code":error.code})
        except OSError as error:
            ai.note("prepare",error); failed=ai.unprepared()
            return self.send_json(502,{"error":str(failed),"code":failed.code})
        except (ValueError, RecursionError) as error:
            # ここに来るのは、始める前の検証だけ。始めた後のPCの側の失敗は、ai.py が別の種類にする。
            ai.note("request",error)
            return self.send_json(400,{"error":"AIへ渡す内容を読み取れませんでした。画面を再読込して、もう一度試してください。","code":"request"})
        self.send_json(200,result)
    def import_pptx(self):
        try:
            model,warnings=parse_pptx(self.read_body(MAX,"PPTX"))
            self.send_data(200,json.dumps(dict(model=model,warnings=warnings),ensure_ascii=False).encode(),"application/json")
        except Unread as error: self.send_json(400,{"error":str(error)})
        except (ValueError, OverflowError, KeyError, TypeError, E.ParseError, zipfile.BadZipFile, NotImplementedError, RuntimeError, OSError):
            self.send_data(400,json.dumps({"error":"PPTXを読み込めませんでした。形式・容量・圧縮状態を確認してください。"},ensure_ascii=False).encode(),"application/json")

class Server(ThreadingHTTPServer):
    # 既定の5では、画面が部品をまとめて読むときに、接続を断ってしまうことがある。
    request_queue_size=128

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--port",type=int,default=8765)
    parser.add_argument("--open", action="store_true", help="Open the local editor in the default browser")
    args=parser.parse_args()
    with Server(("127.0.0.1",args.port),Handler) as server:
        print(f"Simple PDF Maker: http://127.0.0.1:{server.server_port}",flush=True)
        if args.open:
            import threading, webbrowser
            threading.Thread(target=webbrowser.open, args=(f"http://127.0.0.1:{server.server_port}",), daemon=True).start()
        try: server.serve_forever()
        except KeyboardInterrupt: pass
        finally: connections.close()

if __name__=="__main__": main()
