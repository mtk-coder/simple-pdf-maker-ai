"""The real editor server with the Codex CLI replaced by fake_codex.py."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import ai
import editor

if __name__ == "__main__":
    ai.codex_command = lambda: [sys.executable, str(Path(__file__).with_name("fake_codex.py"))]
    editor.main()
