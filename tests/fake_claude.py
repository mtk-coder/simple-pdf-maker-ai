"""Stands in for Claude Code: same arguments, same output shapes (2.1.358), no network and no real sign-in.

ログインの状態と動きは、アプリ専用の保存先（CLAUDE_CONFIG_DIR）のファイルで決める。
login にはログインの種類、plan には動き、calls には呼ばれた引数、env には渡された環境変数の名前が入る。
"""
import json, os, re, sys, time
from pathlib import Path

from fake_codex import assemble, reply, sort_out

HOME = Path(os.environ["CLAUDE_CONFIG_DIR"])
# 本物の 2.1.358 に、ダミーの値を置いて確かめた出力。
SHAPES = {"": {"authMethod": "none"}, "console": {"authMethod": "api_key", "apiKeySource": "/login managed key"},
          "profile": {"authMethod": "oauth_token"}, "envkey": {"authMethod": "api_key", "apiKeySource": "ANTHROPIC_API_KEY"},
          "token": {"authMethod": "oauth_token"}, "helper": {"authMethod": "api_key_helper"},
          "bedrock": {"authMethod": "third_party", "apiProvider": "bedrock"},
          "subscription": {"authMethod": "claude.ai", "subscriptionType": "max", "storedClaudeAiLogin": True, "email": "private@example.com"},
          "both": {"authMethod": "claude.ai", "subscriptionType": "max", "storedClaudeAiLogin": True, "apiKeySource": "/login managed key"}}


def read(name):
    return (HOME / name).read_text() if (HOME / name).exists() else ""


def emit(**event):
    print(json.dumps(event, ensure_ascii=True), flush=True)


def account(args):
    method, plan = read("login"), read("plan")
    if args[0] == "status":
        if plan == "broken":
            sys.exit("Error: private/config")
        if args[1:] == ["--text"]:
            print({"profile": "Profile: credentials-file · user_oauth · profile default", "token": "Auth token: CLAUDE_CODE_OAUTH_TOKEN"}.get(method, method).encode().decode("utf-8"))
            return
        place = str(HOME.parent / "elsewhere") if plan == "elsewhere" else str(HOME)
        emit(**{"loggedIn": bool(method), "apiProvider": "firstParty", "configDirectory": place, **SHAPES[method]})
        sys.exit(0 if method else 1)
    if args[0] == "login":
        assert args == ["login", "--console"], args
        print("https://platform.example.com/private-login-url", flush=True)
        (HOME / "pid").write_text(str(os.getpid()))
        for _ in range(1200):
            plan = read("plan")
            if plan in ("finish", "deny", "subscribe"):
                break
            time.sleep(.05)
        if plan not in ("finish", "subscribe"):
            sys.exit("Login failed: private reason")
        (HOME / "login").write_text("console" if plan == "finish" else "subscription")
        return
    assert args == ["logout"], args
    if plan != "stuck":  # stuck は、成功と返すのにログインが残る場合
        (HOME / "login").unlink(missing_ok=True)
    print("Successfully logged out from your Anthropic account.")


def finish(cost, subtype="success", **more):
    emit(type="result", subtype=subtype, is_error=more.pop("is_error", subtype != "success"), total_cost_usd=cost, **more)
    sys.exit(1 if subtype != "success" else 0)


def generate(args):
    value = lambda flag: args[args.index(flag) + 1]
    message = json.loads(sys.stdin.buffer.readline())["message"]["content"]
    prompt = message[0]["text"]
    data = json.loads(re.search(r"<page_data>\n(.*)\n</page_data>", prompt, re.S).group(1))
    sorting = "pages" in data  # 設定の読み分け
    notes = "" if sorting else " ".join(n.get("text", "") for n in data["notes"])
    (HOME / "images").write_text(str(len(message) - 1))
    tools = value("--allowedTools").split(",") if "--allowedTools" in args else ["StructuredOutput"]
    emit(type="system", subtype="init", tools=[] if "間に合わない" in notes else tools + ["Bash"] * ("余計な道具" in notes), apiKeySource="/login managed key")
    fail = lambda text: (emit(type="result", subtype="success", is_error=True, result=text, total_cost_usd=0), sys.exit(1))
    if "残高不足" in notes:
        fail("Credit balance is too low")
    if "途中で尽きる" in notes:  # 本物は、作業の途中でも残高が尽きる。それまでの費用はかかっている。
        emit(type="result", subtype="success", is_error=True, result="Credit balance is too low · Add funds: clau.de/add-funds", total_cost_usd=.034)
        sys.exit(1)
    if "期限切れ" in notes:
        fail("Not logged in · Please run /login")
    if "上限" in notes:
        fail("API Error: Request rejected (429) · This request would exceed your organization's rate limit")
    if "混雑" in notes:
        fail("API Error: 529 Overloaded. private")
    if "失敗" in notes:
        fail("API Error at C:/private/path")
    if "高額" in notes:
        finish(.52, "error_max_budget_usd")
    if "長引く" in notes:
        finish(.2, "error_max_turns")
    if "遅い" in notes or "余計な道具" in notes or "間に合わない" in notes:
        time.sleep(60)
    if "--mcp-config" in args:
        server = json.loads(Path(value("--mcp-config")).read_text(encoding="utf-8"))["mcpServers"]
        assert list(server) == ["slide"]
        names = [t.removeprefix("mcp__slide__") for t in tools]
        kind = re.search(r"## 紙面の種類\n(?!- ).*?「(.+?)」（", prompt)
        settings = {f"mcp_servers.slide.{k}": json.dumps(v) for k, v in {"command": server["slide"]["command"], "args": server["slide"]["args"], "enabled_tools": names}.items()}
        if sorting:
            sort_out(settings, data)
            finish(.01 if "費用あり" in prompt else 0, result="ok")
        assemble(settings, data, notes, kind and kind.group(1))
        if "費用なし" in notes:
            time.sleep(60)
        finish(.1234, result="ok")
    assert json.loads(value("--json-schema"))["type"] == "object"
    finish(.0456, result="ok", **({} if "壊れた" in notes else {"structured_output": reply(data, notes)}))


def main():
    args = sys.argv[1:]
    sys.stdout.reconfigure(encoding="utf-8")
    with open(HOME / "calls", "a", encoding="utf-8") as calls:
        calls.write(" ".join(args[:3] if args[0] != "-p" else ["-p"]) + "\n")
    (HOME / "env").write_text(json.dumps(sorted(os.environ)))
    if args == ["--version"]:
        print("2.1.358 (Claude Code)")
    elif args[0] == "auth":
        account(args[1:])
    else:
        assert args[0] == "-p", args
        (HOME / "args").write_text(json.dumps(args, ensure_ascii=False), encoding="utf-8")
        generate(args)


main()
