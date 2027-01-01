"""Page generation through the locally installed Claude Code CLI, billed to the user's own Claude Console account.

利用者の普段のClaude Codeとは、設定、履歴、ログインの保存先を分ける。認証情報のファイルはここでは読まない。
根拠と確かめた結果は docs/07-claude.md に書く。
"""
import base64, json, os, shutil, subprocess, sys, tempfile
from pathlib import Path

import ai, setting_tools, slide_tools

MODEL = "claude-sonnet-5-6"
EFFORT = "low"
# 1ページの上限。金額はCLIの見積もりで数え、上限に達した回の返答の分だけ超えることがある。
BUDGET_USD = 0.5
# 生成の前に、設定の指示を読み分けるときの上限。使った分は、そのページの上限から引くので、合わせても BUDGET_USD を超えない。
SETTINGS_USD = 0.1
TURNS = {"tools": 45, "schema": 6}
# 終了の合図の後、費用の知らせを待つ秒数。過ぎたら、紙面だけを受け取って止める。
COST_WAIT = 20
CHECK_TIMEOUT = 30
SYSTEM = "あなたは日本語資料の編集デザイナーです。利用者の依頼にある1ページだけを作ります。渡されたツールのほかは使えません。"
SETTINGS_SYSTEM = "あなたは、資料を作るアプリの設定係です。利用者の指示を、渡されたツールで設定の変更案にします。渡されたツールのほかは使えません。"
# 渡す環境変数は、プログラムが動くのに要るものだけ。鍵、別の課金先、接続先、CLIの設定を変えるものを、名前を知らなくても通さない。
KEEP = {"PATH", "PATHEXT", "SYSTEMROOT", "SYSTEMDRIVE", "WINDIR", "COMSPEC", "TEMP", "TMP", "TMPDIR", "OS", "NUMBER_OF_PROCESSORS", "PROCESSOR_ARCHITECTURE",
        "USERPROFILE", "HOME", "HOMEDRIVE", "HOMEPATH", "USERNAME", "USER", "LOGNAME", "APPDATA", "LOCALAPPDATA", "PROGRAMDATA", "ALLUSERSPROFILE", "PUBLIC",
        "PROGRAMFILES", "PROGRAMFILES(X86)", "PROGRAMW6432", "COMMONPROGRAMFILES", "LANG", "LC_ALL", "LC_CTYPE", "TZ", "BROWSER", "DISPLAY", "WAYLAND_DISPLAY",
        "XDG_RUNTIME_DIR", "DBUS_SESSION_BUS_ADDRESS", "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "NODE_EXTRA_CA_CERTS", "SSL_CERT_FILE", "SSL_CERT_DIR"}


def data_home():
    """このアプリがこのPCに置く設定の場所。資料やリポジトリのフォルダーには置かない。"""
    given = os.environ.get("SIMPLE_PDF_MAKER_HOME")
    if given:
        return Path(given)
    base = os.environ.get("LOCALAPPDATA") if os.name == "nt" else os.environ.get("XDG_DATA_HOME")
    return Path(base or Path.home() / ".local" / "share") / "SimplePdfMaker"


def folders():
    """アプリ専用の保存先。鍵は前の場所に、鍵を作らないログインは後の場所に入る。両方を分けないと、普段のログインに触れる。"""
    return data_home() / "claude", data_home() / "anthropic"


def environment():
    config, profiles = folders()
    for folder in (config, profiles):
        folder.mkdir(parents=True, exist_ok=True)
    return {**{k: v for k, v in os.environ.items() if k.upper() in KEEP},
            "CLAUDE_CONFIG_DIR": str(config), "ANTHROPIC_CONFIG_DIR": str(profiles),
            # 利用者のCLIを勝手に更新しない。紙面に関係のない通信と、CLAUDE.md の読み込みも止める。
            "DISABLE_AUTOUPDATER": "1", "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1", "CLAUDE_CODE_DISABLE_CLAUDE_MDS": "1",
            "CLAUDE_CODE_DISABLE_AUTO_MEMORY": "1", "CLAUDE_CODE_DISABLE_ATTACHMENTS": "1", "ENABLE_TOOL_SEARCH": "false", "CLAUDE_CODE_MAX_RETRIES": "3",
            "MCP_CONNECTION_NONBLOCKING": "0"}


def command():
    path = shutil.which("claude")
    if path and path.lower().endswith((".cmd", ".bat", ".ps1")):
        # npm版の入口はバッチで、引用符を含む引数を正しく渡せない。中にある本体を直接使う。
        path = next((str(p) for p in [Path(path).parent / "node_modules" / "@anthropic-ai" / "claude-code" / "bin" / "claude.exe"] if p.is_file()), None)
    if not path:
        raise ai.AIError("unavailable", "Claude Codeが見つかりません。「設定」の「AIの接続」で、次にすることを確かめてください。")
    return [path]


def run(*args, timeout=CHECK_TIMEOUT):
    code, out = ai.ask([*command(), *args], timeout, cwd=tempfile.gettempdir(), env=environment())
    return code, out.decode("utf-8", "replace")


def auth():
    """今のログイン: none、console、subscription、other、unknown。生成してよいのは console だけ。

    鍵を作るログインは authMethod と apiKeySource で、作らないログインは文章の出力で見分ける。
    """
    _, text = run("auth", "status")
    try:
        found = json.loads(text)
        method, same = found["authMethod"], Path(found["configDirectory"]).resolve() == folders()[0].resolve()
    except (ValueError, KeyError, TypeError):
        return "unknown"
    if not same:  # 保存先の分離が効いていない。普段のログインを見ている恐れがある。
        return "unknown"
    if method == "none":
        return "none"
    if method == "claude.ai" or found.get("storedClaudeAiLogin"):
        return "subscription"
    if found.get("apiProvider") != "firstParty":
        return "other"
    if method == "api_key" and found.get("apiKeySource") == "/login managed key":
        return "console"
    if method == "oauth_token":
        first = run("auth", "status", "--text")[1].strip().split("\n")[0]
        return "console" if first.startswith("Profile: credentials-file") and "user_oauth" in first else "other"
    return "other"


def require_console():
    try:
        now = ai.twice(auth, "auth")
    except subprocess.TimeoutExpired as error:
        ai.note("auth", error)
        raise ai.slow("Claude Code") from None
    except OSError as error:
        raise ai.not_started("Claude Code", error) from None
    if now == "console":
        return
    place = "「設定」の「AIの接続」で"
    raise ai.AIError("login", {
        "none": f"ClaudeのConsoleにログインしていません。{place}ログインしてから、もう一度試してください。",
        "subscription": f"Claudeの契約（Pro、Maxなど）のログインでは生成しません。{place}ログアウトし、Consoleでログインし直してください。",
    }.get(now, f"ClaudeのログインがConsole（使った分だけ課金）かを確かめられないため、生成しませんでした。{place}状態を確かめてください。"))


def arguments(folder, names, schema, server=slide_tools.__file__, budget=None):
    kind = "schema" if names is None else "tools"
    args = ["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--no-session-persistence",
            "--model", MODEL, "--effort", EFFORT, "--max-turns", str(TURNS[kind]), "--max-budget-usd", str(budget or BUDGET_USD),
            "--system-prompt", SETTINGS_SYSTEM if server == setting_tools.__file__ else SYSTEM, "--restricted", "--setting-sources", "", "--tools", "", "--disable-slash-commands", "--no-chrome",
            "--permission-mode", "dontAsk", "--strict-mcp-config"]
    if names is None:
        return args + ["--json-schema", json.dumps(schema)]
    return args + ["--mcp-config", str(folder / "mcp.json"), "--allowedTools", ",".join(f"mcp__slide__{name}" for name in names)]


class Run:
    """1ページ分の起動と、結果の受け取り。"""
    label, grace = "Claude Code", COST_WAIT
    tools = None  # このページのツール。None なら、返答の形だけを決めて作らせる。
    seen = False
    server, spent = slide_tools.__file__, 0  # ai.CodexRun と同じ

    def budget(self):
        return SETTINGS_USD if self.server == setting_tools.__file__ else round(max(.05, BUDGET_USD - self.spent), 4)

    def start(self, folder, prompt, image, names, schema):
        """(起動する内容, 標準入力のファイル, 環境変数) を返す。料金がかかる前に、Consoleのログインかを確かめる。"""
        found = command()
        require_console()
        self.tools = names
        content = [{"type": "text", "text": prompt}]
        if image:
            content.append({"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": base64.b64encode(image).decode()}})
        message = {"type": "user", "message": {"role": "user", "content": content}, "parent_tool_use_id": None}
        (folder / "message.json").write_bytes(json.dumps(message).encode() + b"\n")
        if names is not None:
            server = {"type": "stdio", "command": sys.executable, "args": ["-I", str(Path(self.server).resolve()), str(folder)]}
            (folder / "mcp.json").write_text(json.dumps({"mcpServers": {"slide": server}}), encoding="utf-8")
        return found + arguments(folder, names, schema, self.server, self.budget()), folder / "message.json", environment()

    def events(self, folder):
        """出力の1行ずつのJSON。JSONでない行は、起動の失敗の知らせとして分ける。"""
        found, plain = [], []
        path = folder / "log.txt"
        for line in path.read_text(encoding="utf-8", errors="replace").splitlines() if path.exists() else []:
            try:
                event = json.loads(line)
            except ValueError:
                plain.append(line)
                continue
            if isinstance(event, dict):
                found.append(event)
        return found, "\n".join(plain)

    def read(self, folder):
        """最後の結果。ほかの出力は使わず、残さない。"""
        return next((e for e in reversed(self.events(folder)[0]) if e.get("type") == "result"), {})

    def watch(self, folder):
        """起動した直後の知らせで、使えるツールを確かめる。余計なツールが見えるときと、紙面のツールがないときは続けない。"""
        if self.seen:
            return
        first = next((e for e in self.events(folder)[0] if e.get("type") == "system" and e.get("subtype") == "init"), None)
        if first is None:
            return
        self.seen = True
        wanted = {"StructuredOutput"} if self.tools is None else {f"mcp__slide__{name}" for name in self.tools}
        got = set(first.get("tools") or [])
        if got < wanted:
            raise ai.AIError("busy", "紙面を組み立てるツールの準備が間に合わなかったため、止めました。PCの負荷が下がってから、もう一度試してください。続くときは、Claude Codeを更新するか、アプリを起動し直してください。")
        if got != wanted:
            raise ai.AIError("unavailable", "紙面を組み立てるツールだけを使う準備ができなかったため、止めました。Claude Codeを更新するか、アプリを起動し直してから、もう一度試してください。")

    def cost(self, folder):
        value = self.read(folder).get("total_cost_usd")
        return round(value, 4) if isinstance(value, (int, float)) and not isinstance(value, bool) and value >= 0 else None

    def finished(self, folder):
        return bool(self.read(folder))

    def check(self, folder, returncode):
        result = self.read(folder)
        if returncode or result.get("is_error") or result.get("subtype") != "success":
            raise explain(self.events(folder)[1], result, self.budget())

    def answer(self, folder):
        value = self.read(folder).get("structured_output")
        return json.dumps(value) if value is not None else ""


def explain(output, result, budget=BUDGET_USD):
    """CLIの出力は画面に出さず、種類だけを見分ける。見るのは、結果の文か、起動に失敗したときの文だけ。"""
    kind, text = result.get("subtype", ""), str(result.get("result", "") if result else output).lower()
    if kind == "error_max_budget_usd":
        return ai.AIError("budget", f"{'設定の読み分け' if budget == SETTINGS_USD else '1ページ'}の金額の上限（{budget:.2f}ドル）に達したため、止めました。指示や内容を減らすか、ページを分けてください。")
    if kind == "error_max_turns":
        return ai.AIError("turns", "やり取りの回数の上限に達したため、止めました。指示や内容を減らすか、ページを分けてください。")
    if kind == "error_max_structured_output_retries":
        return ai.AIError("invalid", "AIの返答を読み取れませんでした。もう一度試してください。")
    if "credit balance" in text:
        return ai.AIError("limit", "Claude Consoleの残高が足りません。公式のConsoleの画面で残高を確かめてから、もう一度試してください。")
    if any(word in text for word in ("not logged in", "invalid api key", "please run /login", "authentication", "expired", "revoked", "401")):
        return ai.AIError("login", "ClaudeのConsoleのログインが使えません（期限が切れたときも含みます）。「設定」の「AIの接続」でログインし直してから、もう一度試してください。")
    if "usage limit" in text or "spend limit" in text or "rate limit" in text or "429" in text:
        return ai.AIError("limit", "Claude Consoleの利用の上限に達しました。時間をおくか、公式のConsoleの画面で上限を確かめてください。")
    if "overloaded" in text or "529" in text:
        return ai.AIError("failed", "Claudeが混み合っています。時間をおいてから、もう一度試してください。")
    if any(word in text for word in ("unknown option", "unknown argument", "issue with the selected model")):
        return ai.AIError("unavailable", "Claude Codeが古いか、設定したモデルを使えません。Claude Codeを更新してから、もう一度試してください。")
    return ai.AIError("failed", "AIの処理に失敗しました。通信状態を確認して、もう一度試してください。")
