"""AIとの接続。見つける、状態確認、ログイン、ログアウト、生成を、AIごとのクラスに分ける。

認証情報はAIの公式プログラムに任せる。ここでは読まず、保存もしない。公式プログラムの出力には、
鍵の一部やログイン用のURLが含まれることがあるため、種類を見分けるだけで、画面にもログにも出さない。
"""
import contextlib, os, re, subprocess, tempfile, threading, time

import ai

LOGIN_TIMEOUT = 600
CHECK_TIMEOUT = 15
NO_WINDOW = {"creationflags": subprocess.CREATE_NO_WINDOW} if os.name == "nt" else {}


class Refused(Exception):
    """今はできない操作。文言はそのまま画面に出す。"""


class Codex:
    id, label = "codex", "Codex"

    def find(self):
        return ai.codex_command()

    def run(self, *args, timeout=CHECK_TIMEOUT):
        # 利用者の資料のフォルダーにある設定を拾わないよう、関係のない場所で動かす。
        done = subprocess.run([*self.find(), *args], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                              cwd=tempfile.gettempdir(), timeout=timeout, **NO_WINDOW)
        return done.returncode, done.stdout.decode("utf-8", "replace")

    def status(self):
        """auth は none、chatgpt、apikey、other、unknown のどれか。"""
        out = {"found": False, "version": "", "auth": "unknown", "problem": ""}
        try:
            self.find()
        except ai.AIError:
            return {**out, "problem": "Codex CLIが見つかりません。公式の手順でインストールし、このアプリを起動し直してください。"}
        out["found"] = True
        try:
            code, text = self.run("--version")
            version = re.search(r"\b\d+\.\d+\.\d+[\w.-]*", text)
            out["version"] = version[0] if version and not code else ""
            code, text = self.run("login", "status")
        except subprocess.TimeoutExpired:
            return {**out, "problem": "Codex CLIから応答がありません。少し待ってから「状態を更新」を押してください。"}
        except OSError:
            return {**out, "problem": "Codex CLIを起動できませんでした。Codex CLIを入れ直してから「状態を更新」を押してください。"}
        text = text.lower()
        if "not logged in" in text:
            out["auth"] = "none"
        elif code:
            out["problem"] = "ログインの状態を確認できませんでした。Codex CLIを更新するか、PowerShellで「codex login status」を実行して、表示される内容を確かめてください。"
        else:
            out["auth"] = "chatgpt" if "using chatgpt" in text else "apikey" if "api key" in text else "other"
        return out

    def login(self):
        """公式のログインを始める。ブラウザーを開くのも、結果を受け取って保存するのもCodex。"""
        return subprocess.Popen([*self.find(), "login"], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                stderr=subprocess.DEVNULL, cwd=tempfile.gettempdir(), **NO_WINDOW)

    def stop_login(self, process):
        """ログインの待ち受けだけを止める。Codexが開いたブラウザーは、子のプロセスでも閉じない。"""
        if process.poll() is None:
            if os.name == "nt" and str(process.args[0]).lower().endswith((".cmd", ".bat")):
                # npmで入れたCodexは cmd → node → codex と起動するので、その3つだけを止める。
                script = ("$all=Get-CimInstance Win32_Process;$root=$all|Where-Object ProcessId -eq %d;"
                          "function Stop-Tree($p){$all|Where-Object{$_.ParentProcessId -eq $p.ProcessId -and $_.CreationDate -ge $p.CreationDate "
                          "-and $_.Name -in 'cmd.exe','node.exe','codex.exe'}|ForEach-Object{Stop-Tree $_};"
                          "Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue};if($root){Stop-Tree $root}") % process.pid
                with contextlib.suppress(OSError, subprocess.TimeoutExpired):
                    subprocess.run(["powershell", "-NoProfile", "-Command", script], stdin=subprocess.DEVNULL,
                                   capture_output=True, timeout=CHECK_TIMEOUT, **NO_WINDOW)
            with contextlib.suppress(OSError):
                process.terminate()
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait(timeout=5)

    def logout(self):
        return self.run("logout", timeout=30)[0] == 0

    def generate(self, *args):
        return ai.generate(*args)


class Connection:
    """1つのAIの接続の状態。ログインの変更と生成が重ならないようにする。"""
    def __init__(self, provider):
        self.provider, self.lock = provider, threading.Lock()
        self.generating, self.changing = 0, None  # changing は login か logout
        self.cancel, self.ended = threading.Event(), threading.Event()
        self.result = ""  # 前のログインの結果: done、failed、cancelled、timeout

    def view(self):
        with self.lock:
            changing = self.changing
        # 待っている間はCodexを何度も起動せず、ログインが終わってから確かめる。
        status = {"found": True, "version": "", "auth": "none", "problem": ""} if changing == "login" else self.provider.status()
        with self.lock:
            return {"id": self.provider.id, "label": self.provider.label, **status, "changing": changing or "",
                    "result": self.result, "generating": self.generating > 0}

    def reserve(self, kind):
        with self.lock:
            if self.generating:
                raise Refused("生成中は、ログインの状態を変えられません。生成が終わるか、中止してから試してください。")
            if self.changing:
                raise Refused("ログインかログアウトの途中です。終わってから試してください。")
            self.changing, self.result = kind, ""
            self.cancel.clear()
            self.ended.clear()

    def release(self, result=""):
        with self.lock:
            self.changing, self.result = None, result
        self.ended.set()

    def login(self):
        self.reserve("login")
        try:
            auth = self.provider.status()["auth"]
            if auth != "none":
                raise Refused("すでにログインしています。" if auth != "unknown" else "ログインの状態を確認できないため、始められません。「状態を更新」を押してください。")
            try:
                process = self.provider.login()
            except (OSError, ai.AIError):
                raise Refused("Codex CLIを起動できませんでした。インストールを確認してください。") from None
        except BaseException:
            self.release()
            raise
        threading.Thread(target=self.watch, args=(process, time.monotonic() + LOGIN_TIMEOUT), daemon=True).start()

    def watch(self, process, deadline):
        result = "failed"
        try:
            while process.poll() is None:
                if self.cancel.wait(.1):
                    result = "cancelled"
                    break
                if time.monotonic() > deadline:
                    result = "timeout"
                    break
            self.provider.stop_login(process)
            # 止める直前に終わっていたら、ログインは済んでいる。
            if process.returncode == 0:
                result = "done"
        finally:
            self.release(result)

    def cancel_login(self):
        with self.lock:
            if self.changing != "login":
                return
        self.cancel.set()
        self.ended.wait(30)

    def logout(self):
        self.reserve("logout")
        try:
            try:
                done = self.provider.logout()
            except (OSError, subprocess.TimeoutExpired, ai.AIError):
                done = False
            if not done:
                raise Refused("ログアウトできませんでした。「状態を更新」で今の状態を確かめてから、もう一度試してください。")
        finally:
            self.release()

    def generate(self, *args):
        with self.lock:
            if self.changing:
                raise ai.AIError("login", "AIのログインを変更している途中です。左側の「設定」タブの「AIの接続」で終わらせてから、もう一度試してください。")
            self.generating += 1
        try:
            return self.provider.generate(*args)
        finally:
            with self.lock:
                self.generating -= 1


CONNECTIONS = {provider.id: Connection(provider) for provider in (Codex(),)}
DEFAULT = "codex"
ACTIONS = {"status": None, "login": Connection.login, "cancel": Connection.cancel_login, "logout": Connection.logout}


def act(action, request):
    """画面からの操作。結果は、いつも今の状態と一緒に返す。"""
    connection = CONNECTIONS.get(request.get("provider", DEFAULT)) if isinstance(request, dict) and isinstance(request.get("provider", DEFAULT), str) else None
    if connection is None:
        raise ValueError("unknown provider")
    error = ""
    if ACTIONS[action]:
        try:
            ACTIONS[action](connection)
        except Refused as refused:
            error = str(refused)
    return {"connections": [c.view() for c in CONNECTIONS.values()], "error": error}


def generate(*args):
    return CONNECTIONS[DEFAULT].generate(*args)


def close():
    """アプリを終えるとき、ログインの待ち受けを残さない。"""
    for connection in CONNECTIONS.values():
        connection.cancel_login()
