"""AIの接続。Codexも Claude も必ず模擬に差し替える。本物のログインには触らない。"""
import contextlib
import http.client
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest import mock

import ai
import claude
import connections
from editor import Handler
from tests.test_ai import FAKE, request

FAKE_CLAUDE = [sys.executable, str(Path(__file__).with_name("fake_claude.py"))]


def alive(pid):
    if os.name == "nt":
        return str(pid) in subprocess.run(["tasklist", "/FI", f"PID eq {pid}", "/NH"], capture_output=True, text=True).stdout
    try:
        os.kill(pid, 0)
        return True
    except OSError:
        return False


class Base(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory(prefix="fake-codex-", ignore_cleanup_errors=True)
        self.addCleanup(folder.cleanup)
        self.home = Path(folder.name)
        self.connection = connections.Connection(connections.Codex())
        for patch in (mock.patch.object(ai, "codex_command", lambda: FAKE), mock.patch.dict(os.environ, FAKE_CODEX_HOME=folder.name, SIMPLE_PDF_MAKER_HOME=str(self.home / "app")), mock.patch.object(claude, "command", lambda: FAKE_CLAUDE),
                      mock.patch.dict(connections.CONNECTIONS, codex=self.connection)):
            patch.start()
            self.addCleanup(patch.stop)
        self.addCleanup(self.connection.cancel_login)

    def put(self, name, text):
        (self.home / name).write_text(text)

    def until(self, check, seconds=15):
        deadline = time.monotonic() + seconds
        while not check():
            self.assertLess(time.monotonic(), deadline, "待っても変わらない")
            time.sleep(.03)

    def started(self):
        """模擬のログインが待ち受けを始めるまで待ち、プロセスの番号を返す。"""
        self.until(lambda: (self.home / "pid").exists() and (self.home / "pid").read_text())
        return int((self.home / "pid").read_text())

    def calls(self, name):
        path = self.home / "calls"
        return path.read_text().splitlines().count(name) if path.exists() else 0

    def ended(self):
        self.until(lambda: not self.connection.changing)
        return self.connection.view()


class ConnectionTest(Base):
    def test_status_of_each_method(self):
        for method, auth in (("", "none"), ("chatgpt", "chatgpt"), ("apikey", "apikey"), ("another way", "other")):
            with self.subTest(method):
                self.put("auth", method)
                view = self.connection.view()
                self.assertEqual((True, "0.180.0", auth, ""), tuple(view[k] for k in ("found", "version", "auth", "problem")))
                self.assertNotIn("sk-", json.dumps(view))

    def test_missing_broken_and_silent_codex_are_explained(self):
        def missing():
            raise ai.AIError("unavailable", "x")
        with mock.patch.object(ai, "codex_command", missing):
            view = self.connection.view()
        self.assertEqual((False, "unknown"), (view["found"], view["auth"]))
        self.assertIn("見つかりません", view["problem"])
        self.put("plan", "broken")
        view = self.connection.view()
        self.assertEqual("unknown", view["auth"])
        self.assertIn("codex login status", view["problem"])
        self.assertNotIn("private", view["problem"])
        for command, word in (([sys.executable, "-c", "import time;time.sleep(20)"], "応答"), (["no-such-codex"], "起動")):
            with mock.patch.object(ai, "codex_command", lambda: command), mock.patch.object(connections.Codex.run, "__defaults__", None), \
                    mock.patch.object(connections.Codex.run, "__kwdefaults__", {"timeout": .5}):
                self.assertIn(word, self.connection.view()["problem"])

    def test_login_waits_then_succeeds(self):
        self.connection.login()
        self.started()
        view = self.connection.view()
        self.assertEqual(("login", "none"), (view["changing"], view["auth"]))
        self.put("plan", "finish")
        view = self.ended()
        self.assertEqual(("chatgpt", "done", ""), (view["auth"], view["result"], view["changing"]))

    def test_failed_login_can_be_retried(self):
        self.put("plan", "deny")
        self.connection.login()
        view = self.ended()
        self.assertEqual(("none", "failed"), (view["auth"], view["result"]))
        self.put("plan", "finish")
        self.connection.login()
        self.assertEqual("chatgpt", self.ended()["auth"])

    def test_cancel_and_timeout_stop_the_process(self):
        self.connection.login()
        pid = self.started()
        self.connection.cancel_login()
        view = self.connection.view()
        self.assertEqual(("none", "cancelled", ""), (view["auth"], view["result"], view["changing"]))
        self.assertFalse(alive(pid))
        (self.home / "pid").unlink()
        with mock.patch.object(connections, "LOGIN_TIMEOUT", 1.5):
            self.connection.login()
            pid = self.started()
            self.assertEqual("timeout", self.ended()["result"])
        self.assertFalse(alive(pid))

    def test_login_never_starts_twice_or_over_an_existing_login(self):
        refused, threads = [], []

        def start():
            try:
                self.connection.login()
            except connections.Refused:
                refused.append(1)
        for _ in range(5):
            threads.append(threading.Thread(target=start))
            threads[-1].start()
        for thread in threads:
            thread.join()
        self.started()
        self.assertEqual((4, 1), (len(refused), self.calls("login")))
        with self.assertRaises(connections.Refused):
            self.connection.logout()
        self.connection.cancel_login()
        for method in ("chatgpt", "apikey", "other"):
            self.put("auth", method)
            with self.assertRaises(connections.Refused):
                self.connection.login()
        self.assertEqual((1, None), (self.calls("login"), self.connection.changing))

    def test_logout(self):
        self.put("auth", "chatgpt")
        self.put("plan", "stuck")
        with self.assertRaises(connections.Refused) as caught:
            self.connection.logout()
        self.assertNotIn("private", str(caught.exception))
        self.assertEqual(("chatgpt", ""), (self.connection.view()["auth"], self.connection.view()["changing"]))
        self.put("plan", "")
        self.connection.logout()
        self.assertEqual("none", self.connection.view()["auth"])

    def test_generation_and_login_changes_exclude_each_other(self):
        self.put("auth", "chatgpt")
        entered, leave = threading.Event(), threading.Event()

        def slow(*_):
            entered.set()
            leave.wait(10)
            raise ai.Cancelled()

        def work():
            with contextlib.suppress(ai.Cancelled):
                self.connection.generate(request())
        with mock.patch.object(ai, "generate", slow):
            thread = threading.Thread(target=work)
            thread.start()
            self.assertTrue(entered.wait(5))
            for change in (self.connection.login, self.connection.logout):
                with self.assertRaises(connections.Refused):
                    change()
            self.assertTrue(self.connection.view()["generating"])
            leave.set()
            thread.join()
        self.assertEqual((0, 0), (self.calls("login"), self.calls("logout")))
        self.assertFalse(self.connection.view()["generating"])
        self.connection.logout()
        self.connection.login()
        self.started()
        with mock.patch.object(ai, "generate") as generate, self.assertRaises(ai.AIError) as caught:
            self.connection.generate(request())
        generate.assert_not_called()
        self.assertEqual("login", caught.exception.code)

    def test_generation_needs_no_extra_step_when_logged_in(self):
        self.put("auth", "chatgpt")
        self.assertTrue(self.connection.generate(request())["blocks"])
        self.assertEqual(0, self.calls("login status"))
        self.put("auth", "")
        (self.home / "auth").unlink()
        with self.assertRaises(ai.AIError) as caught:
            self.connection.generate(request())
        self.assertEqual("login", caught.exception.code)
        self.assertIn("AIの接続", str(caught.exception))

    @unittest.skipUnless(os.name == "nt" and shutil.which("node"), "Windowsのnpm版だけの確認")
    def test_npm_wrapper_is_stopped_but_other_programs_stay(self):
        """npm版は cmd → node の順に起動する。ブラウザーの代わりに開いたプログラムは止めない。"""
        script = self.home / "codex.js"
        script.write_text("const c=require('child_process').spawn(process.argv[2],['-c','import time;time.sleep(40)'],{stdio:'ignore',detached:true,windowsHide:true});"
                          "require('fs').writeFileSync(process.argv[3],process.pid+' '+c.pid);setInterval(()=>{},1000)")
        wrapper = self.home / "codex.cmd"
        wrapper.write_text(f'@node "{script}" "{sys.executable}" "{self.home / "pids"}"\n')
        with mock.patch.object(ai, "codex_command", lambda: [str(wrapper)]):
            process = connections.Codex().login()
        self.until(lambda: (self.home / "pids").exists() and len((self.home / "pids").read_text().split()) == 2)
        node, browser = map(int, (self.home / "pids").read_text().split())
        try:
            connections.Codex().stop_login(process)
            self.assertIsNotNone(process.poll())
            self.until(lambda: not alive(node))
            self.assertTrue(alive(browser))
        finally:
            subprocess.run(["taskkill", "/F", "/T", "/PID", str(browser)], capture_output=True)


class Serve:
    """テストの中で、本物の受付を動かす。"""
    def serve(self):
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        self.port = self.server.server_port

    def send(self, action, body=b"{}", method="POST", **headers):
        sent = {"Host": f"127.0.0.1:{self.port}", "Origin": f"http://127.0.0.1:{self.port}", "Content-Type": "application/json", **headers}
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=30)
        self.addCleanup(connection.close)
        connection.request(method, "/api/ai/connection/" + action, body, {k: v for k, v in sent.items() if v is not None})
        response = connection.getresponse()
        return response, response.read()


class ConnectionEndpointTest(Serve, Base):
    def setUp(self):
        super().setUp()
        self.serve()

    def test_other_sites_cannot_change_or_read_the_login(self):
        self.put("auth", "chatgpt")
        for action in connections.ACTIONS:
            for headers in ({"Origin": "https://example.com"}, {"Origin": None}, {"Origin": "null"}, {"Origin": f"http://localhost:{self.port}"},
                            {"Origin": "http://127.0.0.1:1"}, {"Host": "example.com"}, {"Host": f"localhost:{self.port}"}, {"Content-Type": "text/plain"},
                            {"Content-Type": "application/x-www-form-urlencoded"}, {"Content-Type": None}):
                with self.subTest(action, **headers):
                    response, _ = self.send(action, **headers)
                    self.assertEqual(403, response.status)
                    self.assertIsNone(response.getheader("Access-Control-Allow-Origin"))
            self.assertEqual(404, self.send(action, None, "GET")[0].status)
            self.assertEqual(501, self.send(action, None, "OPTIONS", Origin="https://example.com")[0].status)
        self.assertFalse((self.home / "calls").exists(), "Codexを1度も起動しない")

    def test_bad_bodies_do_nothing(self):
        self.put("auth", "chatgpt")
        for body in (b"", b"{", b"[]", b'{"provider":"other"}', b'{"provider":["codex"]}'):
            with self.subTest(body[:20]):
                self.assertEqual(400, self.send("logout", body)[0].status)
        self.assertEqual(400, self.send("logout", None, **{"Content-Length": "2000"})[0].status)
        self.assertEqual(403, self.send("erase")[0].status)
        self.assertFalse((self.home / "calls").exists())

    def test_whole_flow_leaks_neither_url_nor_credentials(self):
        log, answers = io.StringIO(), []

        def act(action):
            response, body = self.send(action)
            self.assertEqual(200, response.status)
            answers.append(body.decode())
            return json.loads(body)
        with contextlib.redirect_stderr(log), contextlib.redirect_stdout(log):
            self.assertEqual("login", act("login")["connections"][0]["changing"])
            self.started()
            self.assertIn("途中", act("login")["error"])
            self.put("plan", "finish")
            self.ended()
            self.assertEqual("chatgpt", act("status")["connections"][0]["auth"])
            self.assertEqual("none", act("logout")["connections"][0]["auth"])
            self.put("auth", "apikey")
            act("status")
        for word in ("private", "https://", "sk-"):
            self.assertNotIn(word, log.getvalue() + "".join(answers))


if __name__ == "__main__":
    unittest.main()
