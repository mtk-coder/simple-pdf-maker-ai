"""The real editor server with both AI programs replaced: fake_codex.py and fake_claude.py."""
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import os
from unittest import mock

import ai
import claude
import connections
import editor

FAKE = [sys.executable, str(Path(__file__).with_name("fake_codex.py"))]
find = ai.codex_command


def command():
    """FAKE_CODEX_HOME に missing があれば、Codexを入れていないPCと同じにする。"""
    home = os.environ.get("FAKE_CODEX_HOME")
    if home and (Path(home) / "missing").exists():
        with mock.patch.object(ai.shutil, "which", return_value=None):
            return find()
    return FAKE


def missing(real):
    with mock.patch.object(claude.shutil, "which", return_value=None):
        return real()


if __name__ == "__main__":
    ai.codex_command = command
    # 本物のClaude Codeと、このPCの設定には触らない。
    with tempfile.TemporaryDirectory(prefix="fake-home-", ignore_cleanup_errors=True) as spare:
        os.environ.setdefault("SIMPLE_PDF_MAKER_HOME", spare)
        real = claude.command
        claude.command = lambda: missing(real) if (claude.data_home() / "missing").exists() else [sys.executable, str(Path(__file__).with_name("fake_claude.py"))]
        connections.LOGIN_TIMEOUT = float(os.environ.get("FAKE_LOGIN_TIMEOUT", connections.LOGIN_TIMEOUT))
        editor.main()
