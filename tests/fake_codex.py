"""Stands in for the Codex CLI: same arguments, fixed answers chosen by the note text."""
import json, os, re, subprocess, sys, time
from pathlib import Path

from planner import Planner


def styles(notes):
    """指示の「align:center」を、そのまま設定の変更にする。"""
    return re.findall(r"\b([a-zA-Z]+):([\w.-]+)", notes)


def block(**values):
    base = dict(type="text", x=48, y=48, w=690, h=60, text="", level="h3", bold=False,
                color="text", fill="none", shape="rect", asset=0, replaces=0)
    return {**base, **values}


# 本物と同じく、知らない機能名を渡されたら起動せずに止まる。image_generation のない版を模擬する。
FEATURES = ["apps", "browser_use", "browser_use_external", "code_mode_host", "computer_use", "goals", "hooks", "in_app_browser",
            "plugins", "shell_tool", "skill_mcp_dependency_install", "sleep_tool", "tool_suggest", "view_image"]


class Tools:
    """渡された指定どおりに本物の slide_tools.py を起動し、Codexと同じ順で話す。"""
    def __init__(self, settings):
        read = lambda key: json.loads(settings["mcp_servers.slide." + key])
        self.process = subprocess.Popen([read("command"), *read("args")], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
        self.count = 0
        assert "error" in self.ask("server/discover")
        self.ask("initialize", protocolVersion="2025-06-18")
        self.schemas = {t["name"]: t["inputSchema"] for t in self.ask("tools/list")["result"]["tools"]}
        self.names = list(self.schemas)
        assert self.names == read("enabled_tools")

    def ask(self, method, **params):
        self.count += 1
        line = json.dumps({"jsonrpc": "2.0", "id": self.count, "method": method, "params": params})
        self.process.stdin.write(line.encode() + b"\n")
        self.process.stdin.flush()
        return json.loads(self.process.stdout.readline())

    def __call__(self, name, **arguments):
        reply = self.ask("tools/call", name=name, arguments=arguments)["result"]
        return json.loads(reply["content"][0]["text"])


def assemble(settings, data, notes, label):
    """種類を選んだページ。フォームの入力を読み、置けるものを上から順に置く。"""
    tools = Tools(settings)
    if label is None:
        return untyped(tools, data, notes)
    if "put_cards" in tools.names or os.environ.get("FAKE_PLANNER"):
        types = json.loads((Path(__file__).parent.parent / "public" / "slide-types.json").read_text(encoding="utf-8"))["types"]
        kind = next(t["id"] for t in types if t["label"] == label)
        Planner(lambda name, args: tools(name, **args), tools.schemas, bool(re.search("4月=", notes)), sum(b["type"] == "asset" for b in data["blocks"]), kind, (data["width"], data["height"])).run()
        return
    form = tools("get_page_input") if "get_page_input" in tools.names else {}
    values = {**form.get("common", {}), **form.get("group", {}).get("values", {}), **form.get("content", {}).get("values", {})}
    if "作れない" in notes:
        tools("report_missing", what="対象の期間", reason="何の記録か分からないため", handling="")
        tools("finish_page")
        return
    y = 64

    def place(name, h, **more):
        nonlocal y
        result = tools(name, x=59, y=y, w=676, h=h, **more)
        y += h + 8 if result["ok"] else 0
        return result
    source = re.sub(r"[（(].*?[)）]", "", notes) or "種類の見本"
    place("put_text", 50, text=values.get("title", {}).get("value") or source[:20], level="h1", bold=True)
    for key, field in values.items():
        shown = field.get("value")
        if key != "title" and isinstance(shown, str) and shown not in ("はい", "いいえ"):
            place("put_text", 40, text=shown[:60], level="h4")
        if isinstance(shown, list) and shown and isinstance(shown[0], dict):
            place("put_text", 30 * len(shown) * 2, text="\n".join("・" + " ".join(str(v) for v in row.values()) for row in shown), level="h4")
    pairs = re.findall(r"(\S+?)=([\d.]+)", notes)
    for name, kind in (("put_chart", "numberTable"), ("put_table", "table")):
        ref = next((f["ref"] for f in values.values() if "columns" in f), None)
        if name not in tools.names:
            continue
        more = {"kind": "bar"} if name == "put_chart" else {}
        if ref:
            place(name, 300, title="入力の内容", data_ref=ref, **more)
        elif pairs and name == "put_chart":
            place(name, 300, title="指示の内容", categories=[k for k, _ in pairs], series=[{"name": "", "values": [float(v) for _, v in pairs]}], sources=["n1"], **more)
        elif pairs:
            place(name, 300, title="指示の内容", columns=["項目", "値"], rows=[list(p) for p in pairs], sources=["n1"])
    for i, _ in enumerate(b for b in data["blocks"] if b["type"] == "asset"):
        place("put_asset", 150, asset=i + 1)
    if "食い違い" in notes:
        tools("report_conflict", form_ref=next(iter(values.values()))["ref"], note_ref="n1", detail="5月は、フォームの1,500を使いました（指示では1,600）")
    if "足りない" in notes:
        tools("report_missing", what="7月の売上", reason="入力が空のため", handling="空けて描きました")
    if "未確認" in notes:
        place("put_text", 40, text="前年比で987%の伸び", level="h3")
    if "合図なし" in notes:
        return
    if not tools("finish_page")["ok"]:
        tools("finish_page")


def drawn(b):
    return b.get("kind") == "手描き"


def look(tools, b, notes):
    """「図形の見た目 stroke:9」を、描いた図形の設定の変更にする。"""
    if not drawn(b) or "図形の見た目" not in notes:
        return {}
    kinds = tools.schemas["put_asset"]["properties"]["style"]["properties"]
    return {"style": {k: float(v) if kinds[k]["type"] == "number" else v for k, v in styles(notes)}}


def untyped(tools, data, notes):
    """種類を選ばない、新しいページ。今の方法の模擬と同じ紙面を、ツールで組み立てる。「4月=1200」があればグラフと表も置く。"""
    def place(name, **args):
        # 高さの足りない文章は1度断られる。画面側が枠を広げることも確かめるため、そのまま置き直す。
        return tools(name, **args)["ok"] or tools(name, **args)["ok"]
    if "作れない" in notes:
        tools("report_missing", what="対象の期間", reason="何の記録か分からないため", handling="")
        tools("finish_page")
        return
    if "壊れた" in notes:
        return
    if "get_page_input" in tools.names:
        tools("get_page_input")
    if "置き直し" in notes:
        # 今の文章をそのまま置き直す。「元を示して」があれば元の番号を付け、「書き直し」なら言葉を変える。見た目の指示は1つ目だけに当てる。
        kinds = {k: (lambda v: v == "true") if s["type"] == "boolean" else float if s["type"] == "number" else str for k, s in tools.schemas["put_text"]["properties"]["style"]["properties"].items()}
        for i, b in enumerate(b for b in data["blocks"] if b["type"] == "text"):
            more = {"replaces": b["ref"]} if "元を示して" in notes else {}
            if i == 0 and styles(notes):
                more["style"] = {k: kinds[k](v) for k, v in styles(notes)}
            place("put_text", **{k: b[k] for k in "xywh"}, text=b["text"] + "（直した）" * ("書き直し" in notes), level=b.get("level", "h3"), **more)
        for n, _ in enumerate(b for b in data["blocks"] if b["type"] == "asset"):
            place("put_asset", asset=n + 1, x=60, y=800, w=200, h=100)
        tools("finish_page")
        return
    if "空" not in notes:
        box = dict(x=48, w=690)
        place("put_shape", x=0, y=0, w=data["width"], h=140, shape="rect", fill="accent")
        place("put_text", **box, y=40, h=70, text=f"生成した表題{data['page']}", level="h1")
        place("put_text", **box, y=180, h=20, text="日本語の本文です。漢字、ひらがな、カタカナ、全角記号「」を含み、枠の幅に合わせて折り返します。" * 2, level="h3")
        place("put_text", **box, y=220, h=40, text="次の見出し", level="h2", color="accent")
        pairs = re.findall(r"(\S+?)=([\d.]+)", notes)
        if pairs:
            place("put_chart", **box, y=270, h=300, title="指示のグラフ", kind="bar", categories=[k for k, _ in pairs], series=[{"name": "", "values": [float(v) for _, v in pairs]}], sources=["n1"])
            place("put_table", **box, y=590, h=200, title="指示の表", columns=["項目", "値"], rows=[list(p) for p in pairs], sources=["n1"])
        for n, b in enumerate(b for b in data["blocks"] if b["type"] == "asset"):
            if drawn(b) and "図形を消して" in notes:
                tools("remove_asset", asset=n + 1, note_ref="n1")
            elif not (drawn(b) and "図形を忘れて" in notes):
                place("put_asset", asset=n + 1, x=48, y=800 if pairs else 500, w=200, h=100, **look(tools, b, notes))
    # 描いた図形を忘れると1度断られる。それでも置かないときは、アプリが元の場所に残す。
    if not tools("finish_page")["ok"]:
        tools("finish_page")


def sort_out(settings, data):
    """設定の読み分け。指示の「[[change_settings {…}]]」を、そのままツールの呼び出しにする。

    ほかの指示は、紙面を作る作業へ回す。「紙面も」があれば両方。失敗の言葉は、紙面を作るときの模擬と分けるため「読み分けで…」と書く。
    """
    notes = [n for p in data["pages"] for n in p.get("notes", []) if n.get("text")]
    text = " ".join(n["text"] for n in notes)
    if "読み分けで遅い" in text:
        time.sleep(60)
    if "読み分けで失敗" in text:
        sys.exit("stream error at C:/private/path")
    tools, layout = Tools(settings), []
    design = "layout" not in tools.schemas["finish"]["properties"]
    for n in notes:
        calls = re.findall(r"\[\[(\w+) (\{.*?\})\]\]", n["text"])
        for name, args in calls:
            args = {"note": n["ref"], **({} if name == "report_unable" else {"quote": n["text"][:20]}), **json.loads(args)}
            answer = tools(name, **args)
            if not answer["ok"]:
                print(answer, file=sys.stderr)
                tools("report_unable", note=n["ref"], what=name, reason=answer.get("error", "断られました"))
        if design and not calls:
            tools("report_unable", note=n["ref"], what=n["text"][:40], reason="合うデザインの設定がないため")
        elif not design and (not calls or "紙面も" in n["text"]):
            layout.append(n["ref"])
    if "読み分けで終わらない" not in text:
        tools("finish", **({} if design else {"layout": layout}))


def home(name):
    """FAKE_CODEX_HOME のファイルで、ログインの状態と動きを決める。認証情報の代わりに、方法の名前だけを置く。"""
    folder = os.environ.get("FAKE_CODEX_HOME")
    return Path(folder) / name if folder else None


def account(args):
    """本物の 0.180.0 と同じ文言と終了コード。URLと鍵の一部は、画面やログに漏れないことを確かめるための偽物。"""
    auth, plan = home("auth"), home("plan")
    method = (auth.read_text() if auth.exists() else "") if auth else "chatgpt"
    todo = plan.read_text() if plan and plan.exists() else ""
    with open(home("calls"), "a") if auth else open(os.devnull, "a") as calls:
        calls.write(" ".join(args) + "\n")
    if args == ["login", "status"]:
        if todo == "broken":
            sys.exit("Error loading configuration: private/config.toml")
        print({"chatgpt": "Logged in using ChatGPT", "apikey": "API key configured - sk-priva***12345", "": "Not logged in"}.get(method, "Logged in using " + method), file=sys.stderr)
        sys.exit(0 if method else 1)
    if args == ["login"]:
        assert auth, "FAKE_CODEX_HOME がないのにログインしようとした"
        print("Starting local login server\nhttps://auth.example.com/private-login-url", file=sys.stderr, flush=True)
        home("pid").write_text(str(os.getpid()))
        for _ in range(1200):  # plan が finish か deny になるまで、ブラウザーの操作を待つ
            todo = plan.read_text() if plan.exists() else ""
            if todo in ("finish", "deny"):
                break
            time.sleep(.05)
        if todo != "finish":
            sys.exit("Login failed: private reason")
        auth.write_text("chatgpt")
        return
    assert args == ["logout"] and auth, args
    if todo == "stuck":
        sys.exit("Error logging out: private reason")
    auth.unlink(missing_ok=True)
    print("Successfully logged out", file=sys.stderr)


def reply(data, notes):
    """ツールを使わない方法の返答。描いた図形は「図形を消して」で消し、「図形を忘れて」では何も知らせずに落とす。"""
    lines = [b["asset"] for b in data["blocks"] if drawn(b)]
    gone = {"removed": lines if "図形を消して" in notes else []} if lines else {}
    if data.get("area"):
        targets = [b for b in data["blocks"] if b["target"] and not drawn(b)]
        # 範囲外への書き込みも混ぜ、アプリ側で防げることを確かめる。
        blocks = [block(**{k: b[k] for k in "xywh"}, text=f"直した文章{b['number']}", replaces=b["number"],
                        **({"style": [dict(key=k, value=v) for k, v in styles(notes)]} if b["type"] == "text" else {})) for b in targets]
        if "図形の見た目" in notes:
            blocks += [block(type="asset", asset=b["asset"], replaces=b["number"], **{k: b[k] for k in "xywh"}, style=[dict(key=k, value=v) for k, v in styles(notes)]) for b in data["blocks"] if b["target"] and drawn(b)]
        blocks.insert(0, block(type="shape", x=0, y=0, w=2000, h=2000, fill="surface", replaces=99))
        # 表や図の中身は、指示の「r0.v0=1600」「+r0」「-r1」をそのまま変更にする。範囲外への変更も混ぜる。
        part = next((b for b in targets if b.get("fields")), None)
        more = {}
        if part:
            edits = [dict(target=99, op="set", key="r0.c0", value="範囲外")]
            edits += [dict(target=part["number"], op="add", key=k, value="") for k in re.findall(r"\+(r\d+|head)", notes)]
            edits += [dict(target=part["number"], op="set", key=k, value=v) for k, v in re.findall(r"((?:r|new|head)\d*\.\w+)=(\S+)", notes)]
            edits += [dict(target=part["number"], op="remove", key=k, value="") for k in re.findall(r"-(r\d+)", notes)]
            blocks = [b for b in blocks if b["replaces"] != part["number"]] + [block(type="asset", asset=part["asset"], replaces=part["number"], **{k: part[k] for k in "xywh"})]
            more = {"edits": edits, "unable": ["折れ線に変える"] if "折れ線" in notes else []}
        return {"blocks": [] if "消して" in notes and not part else blocks, **more, **gone}
    blocks = [
        block(type="shape", x=0, y=0, w=data["width"], h=140, fill="accent"),
        block(y=40, h=70, text=f"生成した表題{data['page']}", level="h1"),
        block(y=180, h=20, text="日本語の本文です。漢字、ひらがな、カタカナ、全角記号「」を含み、枠の幅に合わせて折り返します。" * 2),
        block(y=200, h=20, text="5種類以外の大きさ", level="huge", fontSize=55),
        block(y=220, h=40, text="次の見出し", level="h2", color="accent"),
    ]
    blocks += [block(type="asset", asset=n + 1, y=500, w=200, h=100) for n in range(data["assetCount"]) if n + 1 not in lines or not re.search("図形を(消して|忘れて)", notes)]
    if "空" in notes:
        blocks = []
    return {"blocks": blocks, **gone}


def main():
    if sys.argv[1:] == ["--version"]:
        print("codex-cli 0.180.0")
        return
    if sys.argv[1] in ("login", "logout"):
        return account(sys.argv[1:])
    if sys.argv[1:] == ["features", "list"]:
        print("\n".join(f"{name:<40} stable             true" for name in FEATURES))
        return
    for flag, name in zip(sys.argv, sys.argv[1:]):
        if flag == "--disable" and name not in FEATURES:
            sys.exit(f"Error: Unknown feature flag: {name}")
    prompt = sys.stdin.buffer.read().decode("utf-8")
    args = sys.argv[1:]
    data = json.loads(re.search(r"<page_data>\n(.*)\n</page_data>", prompt, re.S).group(1))
    settings = dict(v.split("=", 1) for flag, v in zip(args, args[1:]) if flag == "-c")
    if "pages" in data:
        if home("auth") and not home("auth").exists():
            sys.exit("Error: Not logged in. Run `codex login` or set CODEX_API_KEY.")
        return sort_out(settings, data)
    notes = " ".join(n.get("text") or n.get("description", "") for n in data["notes"])
    if "未ログイン" in notes or (home("auth") and not home("auth").exists()):
        sys.exit("Error: Not logged in. Run `codex login` or set CODEX_API_KEY.")
    if "上限" in notes:
        sys.exit("You have hit your usage limit")
    if "失敗" in notes:
        sys.exit("stream error at C:/private/path")
    if "道具が間に合わない" in notes:
        sys.exit("Error: required MCP servers failed to initialize: slide: timed out handshaking with MCP server after 30s")
    if "道具がない" in notes:
        sys.exit("Error: required MCP servers failed to initialize: slide: program not found")
    if "遅い" in notes:
        time.sleep(60)
    if "mcp_servers.slide.command" in settings:
        kind = re.search(r"## 紙面の種類\n(?!- ).*?「(.+?)」（", prompt)
        return assemble(settings, data, notes, kind and kind.group(1))
    out = Path(args[args.index("--output-last-message") + 1])
    if "壊れた" in notes:
        out.write_text("not json", encoding="utf-8")
        return
    out.write_text(json.dumps(reply(data, notes), ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    main()
