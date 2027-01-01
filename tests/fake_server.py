"""The real editor server with the Codex CLI replaced by fake_codex.py."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import os
from unittest import mock

import ai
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


if __name__ == "__main__":
    ai.codex_command = command
    connections.LOGIN_TIMEOUT = float(os.environ.get("FAKE_LOGIN_TIMEOUT", connections.LOGIN_TIMEOUT))
    editor.main()
