"""紙面のツールの本物のサーバー。混んだPCの代わりに、仕事の後、一時フォルダーの中に2秒居残る。"""
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import slide_tools

slide_tools.serve(Path(sys.argv[1]))
time.sleep(2)
