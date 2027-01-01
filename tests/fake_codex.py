"""Stands in for the Codex CLI: same arguments, fixed answers chosen by the note text."""
import json, re, sys, time
from pathlib import Path


def block(**values):
    base = dict(type="text", x=48, y=48, w=690, h=60, text="", level="h3", bold=False,
                color="text", fill="none", shape="rect", asset=0, replaces=0)
    return {**base, **values}


# 本物と同じく、知らない機能名を渡されたら起動せずに止まる。image_generation のない版を模擬する。
FEATURES = ["apps", "browser_use", "browser_use_external", "code_mode_host", "computer_use", "goals", "hooks", "in_app_browser",
            "plugins", "shell_tool", "skill_mcp_dependency_install", "sleep_tool", "tool_suggest", "view_image"]


def main():
    if sys.argv[1:] == ["features", "list"]:
        print("\n".join(f"{name:<40} stable             true" for name in FEATURES))
        return
    for flag, name in zip(sys.argv, sys.argv[1:]):
        if flag == "--disable" and name not in FEATURES:
            sys.exit(f"Error: Unknown feature flag: {name}")
    prompt = sys.stdin.buffer.read().decode("utf-8")
    args = sys.argv[1:]
    data = json.loads(re.search(r"<page_data>\n(.*)\n</page_data>", prompt, re.S).group(1))
    notes = " ".join(n.get("text", "") for n in data["notes"])
    if "未ログイン" in notes:
        sys.exit("Error: Not logged in")
    if "上限" in notes:
        sys.exit("You have hit your usage limit")
    if "失敗" in notes:
        sys.exit("stream error at C:/private/path")
    if "遅い" in notes:
        time.sleep(60)
    out = Path(args[args.index("--output-last-message") + 1])
    if "壊れた" in notes:
        out.write_text("not json", encoding="utf-8")
        return
    if data.get("area"):
        targets = [b for b in data["blocks"] if b["target"]]
        # 範囲外への書き込みも混ぜ、アプリ側で防げることを確かめる。
        blocks = [block(**{k: b[k] for k in "xywh"}, text=f"直した文章{b['number']}", replaces=b["number"]) for b in targets]
        blocks.insert(0, block(type="shape", x=0, y=0, w=2000, h=2000, fill="surface", replaces=99))
        out.write_text(json.dumps({"blocks": [] if "消して" in notes else blocks}, ensure_ascii=False), encoding="utf-8")
        return
    blocks = [
        block(type="shape", x=0, y=0, w=data["width"], h=140, fill="accent"),
        block(y=40, h=70, text=f"生成した表題{data['page']}", level="h1"),
        block(y=180, h=20, text="日本語の本文です。漢字、ひらがな、カタカナ、全角記号「」を含み、枠の幅に合わせて折り返します。" * 2),
        block(y=200, h=20, text="5種類以外の大きさ", level="huge", fontSize=55),
        block(y=220, h=40, text="次の見出し", level="h2", color="accent"),
    ]
    blocks += [block(type="asset", asset=n + 1, y=500, w=200, h=100) for n in range(data["assetCount"])]
    if "空" in notes:
        blocks = []
    out.write_text(json.dumps({"blocks": blocks}, ensure_ascii=False), encoding="utf-8")


main()
