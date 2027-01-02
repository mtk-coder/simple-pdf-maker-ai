"""Claudeでの生成とログイン。本物のClaude Code、ログイン、通信は使わない。"""
import json
import os
import subprocess
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

import ai
import claude
import connections
from tests.test_ai import request
from tests.test_connections import FAKE_CLAUDE, Base, Serve, alive

DESIGN = {"template": "ビジネス", "lineHeight": 1.5, "margin": 64, "levels": {k: {"use": k, "size": 20} for k in ai.LEVELS}}
AREA = {"x": 0, "y": 0, "w": 400, "h": 400}
HOSTILE = {"ANTHROPIC_API_KEY": "sk-ant-private", "ANTHROPIC_AUTH_TOKEN": "x", "CLAUDE_CODE_OAUTH_TOKEN": "x", "CLAUDE_CODE_USE_BEDROCK": "1", "CLAUDE_CODE_USE_VERTEX": "1",
           "CLAUDE_CODE_USE_FOUNDRY": "1", "ANTHROPIC_BASE_URL": "http://x", "ANTHROPIC_PROFILE": "x", "ANTHROPIC_FEDERATION_RULE_ID": "x", "ANTHROPIC_MODEL": "x",
           "ANTHROPIC_CUSTOM_HEADERS": "x", "AWS_PROFILE": "x", "AWS_BEARER_TOKEN_BEDROCK": "x", "GOOGLE_APPLICATION_CREDENTIALS": "x", "CLAUDE_CONFIG_DIR": "everyday",
           "ANTHROPIC_CONFIG_DIR": "everyday", "CLAUDE_FUTURE_SETTING": "x", "NODE_OPTIONS": "x", "CI": "1"}


def tools(note, **more):
    return request(note, method="tools", design=DESIGN, **more)


class ClaudeBase(Base):
    def setUp(self):
        super().setUp()
        self.claude = connections.Connection(connections.Claude())
        patch = mock.patch.dict(connections.CONNECTIONS, claude=self.claude)
        patch.start()
        self.addCleanup(patch.stop)
        self.addCleanup(self.claude.cancel_login)
        self.place = self.home / "app" / "claude"
        self.place.mkdir(parents=True)

    def set(self, name, text):
        (self.place / name).write_text(text)

    def get(self, name):
        path = self.place / name
        return path.read_text(encoding="utf-8") if path.exists() else ""

    def count(self, name):
        return self.get("calls").splitlines().count(name)

    def fails(self, asked, **more):
        with self.assertRaises(ai.AIError) as caught:
            ai.generate(asked, engine=claude.Run(), **more)
        self.assertNotIn("private", str(caught.exception))
        return caught.exception


class AuthTest(ClaudeBase):
    def test_only_console_logins_may_generate(self):
        for method, auth in (("", "none"), ("console", "console"), ("profile", "console"), ("subscription", "subscription"), ("both", "subscription"),
                             ("envkey", "other"), ("token", "other"), ("helper", "other"), ("bedrock", "other")):
            with self.subTest(method):
                self.set("login", method)
                view = self.claude.view()
                self.assertEqual((True, "2.1.358", auth), (view["found"], view["version"], view["auth"]))
                self.assertNotIn("private", json.dumps(view))
                (self.place / "args").unlink(missing_ok=True)
                if auth == "console":
                    self.assertTrue(ai.generate(tools("表紙"), engine=claude.Run())["blocks"])
                else:
                    self.assertEqual("login", self.fails(tools("表紙")).code)
                    self.assertEqual("", self.get("args"), "生成を始めていない")

    def test_unreadable_status_or_another_folder_never_generates(self):
        self.set("login", "console")
        for plan in ("broken", "elsewhere"):
            self.set("plan", plan)
            self.assertEqual("unknown", self.claude.view()["auth"])
            self.assertEqual("login", self.fails(tools("表紙")).code)
        with mock.patch.object(claude, "run", side_effect=subprocess.TimeoutExpired("x", 1)) as run:
            # 応答がないのは、ログインの問題ではない。確認は1回だけやり直し、生成は始めない。
            error = self.fails(tools("表紙"))
            self.assertEqual(("busy", 2), (error.code, run.call_count))
            self.assertIn("Claude Codeの応答に時間がかかっています", str(error))
            self.assertIn("応答", self.claude.view()["problem"])
        self.assertEqual("", self.get("args"))

    def test_environment_is_closed_and_separate(self):
        self.set("login", "console")
        with mock.patch.dict(os.environ, HOSTILE):
            ai.generate(tools("表紙"), engine=claude.Run())
            env = claude.environment()
        passed = set(json.loads(self.get("env")))
        self.assertEqual(set(), passed & (set(HOSTILE) - {"CLAUDE_CONFIG_DIR", "ANTHROPIC_CONFIG_DIR"}))
        for name in ("CLAUDE_CONFIG_DIR", "ANTHROPIC_CONFIG_DIR"):
            self.assertTrue(Path(env[name]).is_relative_to(self.home / "app"))
        self.assertEqual("1", env["DISABLE_AUTOUPDATER"])

    def test_missing_and_npm_installs(self):
        with mock.patch.object(claude, "command", claude_command), mock.patch.object(claude.shutil, "which", return_value=None):
            view = self.claude.view()
            self.assertEqual((False, "unknown"), (view["found"], view["auth"]))
            self.assertEqual("unavailable", self.fails(tools("表紙")).code)
        batch, real = self.home / "claude.cmd", self.home / "node_modules/@anthropic-ai/claude-code/bin/claude.exe"
        with mock.patch.object(claude.shutil, "which", return_value=str(batch)):
            with self.assertRaises(ai.AIError):
                claude_command()
            real.parent.mkdir(parents=True)
            real.touch()
            self.assertEqual([str(real)], claude_command())


claude_command = claude.command


class LoginTest(ClaudeBase):
    def waiting(self):
        self.until(lambda: self.get("pid"))
        return int(self.get("pid"))

    def done(self):
        self.until(lambda: not self.claude.changing)
        return self.claude.view()

    def test_console_login_succeeds_and_codex_is_untouched(self):
        self.claude.login()
        self.waiting()
        self.assertEqual("login", self.claude.view()["changing"])
        self.set("plan", "finish")
        view = self.done()
        self.assertEqual(("console", "done"), (view["auth"], view["result"]))
        self.assertEqual(1, self.count("auth login --console"))
        self.assertFalse((self.home / "calls").exists())

    def test_cancel_failure_and_a_subscription_login(self):
        self.claude.login()
        pid = self.waiting()
        self.claude.cancel_login()
        self.assertEqual("cancelled", self.claude.view()["result"])
        self.assertFalse(alive(pid))
        self.set("plan", "deny")
        self.claude.login()
        self.assertEqual(("none", "failed"), tuple(self.done()[k] for k in ("auth", "result")))
        self.set("plan", "subscribe")
        self.claude.login()
        view = self.done()
        self.assertEqual("subscription", view["auth"])
        self.assertIn("生成には使いません", view["problem"])
        with self.assertRaises(connections.Refused):
            self.claude.login()

    def test_logout_is_checked(self):
        self.set("login", "console")
        self.set("plan", "stuck")
        with self.assertRaises(connections.Refused):
            self.claude.logout()
        self.set("plan", "")
        self.claude.logout()
        self.assertEqual("none", self.claude.view()["auth"])
        self.assertFalse((self.home / "calls").exists(), "Codexには触らない")


class GenerateTest(ClaudeBase):
    def setUp(self):
        super().setUp()
        self.set("login", "console")

    def test_all_three_ways(self):
        made = ai.generate(tools("来客 4月=1200 5月=1500", snapshot="data:image/png;base64,YWJj"), engine=claude.Run())
        self.assertEqual((["chart", "table"], .1234, "1"), ([b["part"] for b in made["blocks"] if b["type"] == "part"], made["cost"], self.get("images")))
        self.assertNotIn("--json-schema", self.get("args"))
        made = ai.generate(request("表紙"), engine=claude.Run())
        self.assertEqual(("生成した表題1", .0456, "0"), (made["blocks"][1]["text"], made["cost"], self.get("images")))
        part = {"number": 1, "type": "asset", "asset": 1, "kind": "表", "target": True, "x": 64, "y": 80, "w": 600, "h": 200, "text": "", "fields": [{"key": "r0.c1", "label": "数量", "value": "1"}]}
        made = ai.generate(request("数量を3に r0.c1=3", mode="range", area=AREA, blocks=[part], assetCount=1), engine=claude.Run())
        self.assertEqual([("r0.c1", "3")], [(e["key"], e["value"]) for e in made["edits"]])
        self.assertEqual([], ai.generate(request("消して", mode="range", area=AREA), engine=claude.Run())["blocks"])

    def test_arguments_allow_only_the_page_tools(self):
        for asked in (tools("秘密の指示"), request("秘密の指示")):
            ai.generate(asked, engine=claude.Run())
            args = json.loads(self.get("args"))
            after = lambda flag: args[args.index(flag) + 1]
            self.assertEqual(("", "", "dontAsk", claude.MODEL), (after("--tools"), after("--setting-sources"), after("--permission-mode"), after("--model")))
            self.assertEqual(claude.BUDGET_USD, float(after("--max-budget-usd")))
            self.assertGreater(int(after("--max-turns")), 1)
            for flag in ("--restricted", "--strict-mcp-config", "--no-session-persistence", "--disable-slash-commands", "--no-chrome"):
                self.assertIn(flag, args)
            self.assertFalse([a for a in args if "dangerously" in a or "bypass" in a or "fallback" in a or "秘密" in a])
            if "--allowedTools" in args:
                self.assertTrue(all(t.startswith("mcp__slide__") for t in after("--allowedTools").split(",")))

    def test_failures_are_named_with_their_cost(self):
        for note, code, cost in (("残高不足", "limit", 0), ("途中で尽きる", "limit", .034), ("期限切れ", "login", 0), ("上限", "limit", 0), ("混雑", "failed", 0), ("失敗", "failed", 0),
                                 ("高額", "budget", .52), ("長引く", "turns", .2), ("壊れた", "invalid", .0456)):
            with self.subTest(note):
                error = self.fails(request(note))
                self.assertEqual((code, cost), (error.code, error.cost))
        self.assertIn("残高", str(self.fails(tools("残高不足"))))
        self.assertEqual(("invalid", .1234), (lambda e: (e.code, e.cost))(self.fails(tools("壊れた"))))

    def test_extra_tools_stop_the_run(self):
        started = time.monotonic()
        self.assertEqual("unavailable", self.fails(tools("余計な道具")).code)
        self.assertLess(time.monotonic() - started, 20)

    def test_tools_that_are_not_ready_are_not_called_an_old_version(self):
        error = self.fails(tools("道具が間に合わない"))
        self.assertEqual("busy", error.code)
        self.assertIn("間に合わなかった", str(error))

    def test_timeout_cancel_and_missing_cost(self):
        real, started = ai.subprocess.Popen, []

        def spawn(*args, **kwargs):
            process = real(*args, **kwargs)
            if "-p" in args[0]:
                started.append(process)
            return process
        with mock.patch.object(ai.subprocess, "Popen", spawn):
            self.assertEqual("timeout", self.fails(tools("遅い"), timeout=1).code)
            with self.assertRaises(ai.Cancelled):
                ai.generate(tools("遅い"), cancelled=lambda: len(started) > 1, engine=claude.Run())
            # 紙面ができていれば、費用の知らせを待ちきれなくても使う。
            with mock.patch.object(claude.Run, "grace", 1):
                made = ai.generate(tools("表紙 費用なし"), engine=claude.Run())
        self.assertTrue(made["blocks"])
        self.assertNotIn("cost", made)
        self.assertEqual(3, len(started))
        self.assertTrue(all(p.poll() is not None for p in started))


class ChoiceTest(ClaudeBase):
    def test_choice_is_kept_on_this_pc_and_needs_consent(self):
        self.assertEqual("codex", connections.choice())
        self.assertIn("料金", connections.act("choose", {"provider": "claude"})["error"])
        self.assertEqual("codex", connections.choice())
        self.assertEqual("claude", connections.act("choose", {"provider": "claude", "agreed": True})["chosen"])
        self.assertEqual({"provider": "claude"}, json.loads((self.home / "app" / "settings.json").read_text()))
        self.assertEqual("codex", connections.act("choose", {"provider": "codex"})["chosen"])
        for broken in ("{", "[]", '{"provider":"other"}', '{"provider":["claude"]}'):
            (self.home / "app" / "settings.json").write_text(broken)
            self.assertEqual("codex", connections.choice())

    def test_generation_uses_the_chosen_ai_and_never_switches(self):
        self.put("auth", "chatgpt")
        self.set("login", "")
        quiet = lambda: False
        self.assertNotIn("cost", connections.generate(request(), quiet))
        self.assertEqual("", self.get("args"))
        with self.assertRaises(ai.AIError) as caught:
            connections.generate(request(), quiet, "claude")
        self.assertEqual("changed", caught.exception.code)
        connections.choose("claude", True)
        before = (self.home / "calls").read_text() if (self.home / "calls").exists() else ""
        for expected, code in (("codex", "changed"), ("claude", "login")):
            with self.assertRaises(ai.AIError) as caught:
                connections.generate(request(), quiet, expected)
            self.assertEqual(code, caught.exception.code)
        self.assertEqual(before, (self.home / "calls").read_text() if (self.home / "calls").exists() else "", "失敗してもCodexに替えない")

    def test_login_changes_wait_for_generation(self):
        self.set("login", "console")
        connections.choose("claude", True)
        stop = threading.Event()

        def work():
            try:
                connections.generate(tools("遅い"), stop.is_set, "claude")
            except ai.Cancelled:
                pass
        thread = threading.Thread(target=work)
        thread.start()
        self.until(lambda: self.get("args"))
        with self.assertRaises(connections.Refused):
            self.claude.logout()
        stop.set()
        thread.join()
        self.assertEqual(0, self.count("auth logout"))


class ClaudeEndpointTest(ClaudeBase):
    def setUp(self):
        super().setUp()
        Serve.serve(self)

    send = Serve.send

    def test_other_sites_cannot_choose_or_log_in(self):
        for action in connections.ACTIONS:
            for headers in ({"Origin": "https://example.com"}, {"Origin": None}, {"Host": "example.com"}, {"Content-Type": "text/plain"}):
                with self.subTest(action, **headers):
                    self.assertEqual(403, self.send(action, b'{"provider":"claude","agreed":true}', **headers)[0].status)
        self.assertEqual(("codex", ""), (connections.choice(), self.get("calls")))

    def test_choice_starts_no_program_and_flow_leaks_nothing(self):
        answer = json.loads(self.send("choice")[1])
        self.assertEqual(("codex", claude.BUDGET_USD, ""), (answer["chosen"], answer["limit"], self.get("calls")))
        self.set("login", "subscription")
        bodies = self.send("status")[1] + self.send("choose", b'{"provider":"claude","agreed":true}')[1] + self.send("logout", b'{"provider":"claude"}')[1]
        for word in (b"private", b"https://", b"sk-"):
            self.assertNotIn(word, bodies)
        self.assertEqual("none", self.claude.view()["auth"])


class CodexStaysTheSameTest(unittest.TestCase):
    def test_codex_gets_the_same_prompt_and_no_claude_settings(self):
        """AIごとに指示文を変えない。Codexの引数と環境変数には、Claudeのための項目が入らない。"""
        seen = []

        class Peek(ai.CodexRun):
            def start(self, folder, prompt, image, names, schema):
                with mock.patch.object(ai, "codex_command", lambda: ["codex"]), mock.patch.object(ai, "disabled_features", lambda *_: []):
                    command, entry, env = super().start(folder, prompt, image, names, schema)
                seen.append((prompt, entry.read_bytes().decode(), command, env, sorted(p.name for p in folder.iterdir())))
                raise ai.Cancelled()
        for asked in (request(), tools("表紙"), request(mode="range", area=AREA)):
            with self.assertRaises(ai.Cancelled):
                ai.generate(asked, engine=Peek())
        for (prompt, sent, command, env, files), asked in zip(seen, (request(), None, request(mode="range", area=AREA))):
            self.assertEqual((prompt, None, "exec"), (sent, env, command[1]))
            # アプリを置いたフォルダーの名前は数えない。引数の中では、区切りの「\\」が二重になっている。
            words, place = " ".join(command).lower(), str(Path(ai.__file__).parent).lower()
            self.assertNotIn("claude", words.replace(json.dumps(place)[1:-1], "").replace(place, ""))
            self.assertEqual(["prompt.txt", "schema.json"] if asked else ["context.json", "prompt.txt"], files)
            if asked:
                self.assertEqual(ai.build_prompt(asked), prompt)


if __name__ == "__main__":
    unittest.main()
