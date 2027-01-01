"""模擬のAI。どの種類でも、ツールの一覧とフォームの入力だけを見て1ページを組み立てる。本物のAIの代わりに、置けるものを上から順に置く。"""
import json
import re
from pathlib import Path

SAMPLES = json.loads(Path(__file__).with_name("type-samples.json").read_text(encoding="utf-8"))
NOTE = "4月=1200万円、5月=1600万円と書く"


def sample(kind, form=True, notes=False):
    """test_slide_tools.request に渡す、その種類の見本の入力。"""
    given = SAMPLES[kind]
    image = dict(type="asset", kind="画像", x=0, y=0, w=300, h=200, ratio=1.5)
    count = given["images"] if form else (1 if given["images"] else 0)
    return {"note": NOTE if notes else "", "blocks": [image] * count, **({k: given[k] for k in ("common", "group", "content")} if form else {})}


class Planner:
    def __init__(self, call, tools, notes, assets, kind, size=(794, 1123)):
        """call(名前, 引数) は、ツールの返答を辞書で返す。tools は、名前から引数の形を引く表。"""
        self.call, self.tools, self.notes, self.assets, self.kind, self.y = call, tools, notes, assets, kind, 48
        self.page, self.left_edge = size, round(size[0] * .08)
        self.width = size[0] - self.left_edge * 2
        self.left = list(range(1, assets + 1))

    def put(self, name, h, gap=16, pad=0, **args):
        """断られたら、示された高さに直してもう一度置く。"""
        for _ in range(4):
            reply = self.call(name, dict(x=self.left_edge - pad, y=self.y, w=self.width + pad * 2, h=h, **args))
            if reply["ok"]:
                self.y += h + gap
                return reply
            number = re.search(r"(\d+) (?:以上|から)", reply["error"])
            if not number:
                return reply
            h = int(number[1]) + 2
        return reply

    def text(self, text, level="h4", **args):
        if text:
            self.put("put_text", 30, pad=5, text=text, level=level, **args)

    def refs(self, name):
        return self.tools.get(name, {}).get("properties", {}).get("data_ref", {}).get("enum", [])

    def asset(self, number, h):
        if number in self.left:
            self.left.remove(number)
            if self.page[0] > self.page[1]:  # 横長のページでは、右に置いて左に文章を並べる
                side = round(self.width * .36)
                self.width -= side + 24
                self.call("put_asset", dict(x=self.left_edge + self.width + 24, y=self.y, w=side, h=round(self.page[1] * .55), asset=number))
            else:
                self.put("put_asset", h, asset=number)

    def run(self):
        form = self.call("get_page_input", {}) if "get_page_input" in self.tools else {}
        common, group = form.get("common", {}), form.get("group", {}).get("values", {})
        content = form.get("content", {}).get("values", {})
        if self.kind == "visual.full-photo":
            self.left.remove(1)
            width, height = self.page
            self.call("put_asset", dict(x=0, y=0, w=width, h=height, asset=1, fit="cover"))
            self.y = height - 200
            self.call("put_shape", dict(x=0, y=self.y - 24, w=width, h=170, shape="rect", fill="accent"))
            self.text(common.get("title", {}).get("value", "指示の表題"), "h1", bold=True, color="onAccent")
            self.text(content.get("text", {}).get("value", "4月は1200万円、5月は1600万円"), "h3", color="onAccent")
            self.conflict()
            return self.finish()
        self.text(common.get("title", {}).get("value", "指示の表題"), "h1", bold=True)
        self.text(common.get("message", {}).get("value", ""), "h3")
        parts = {ref: name for name in ("put_chart", "put_table", "put_cards", "put_flow", "put_timeline", "put_frame", "put_relation") for ref in self.refs(name)}
        for key, field in content.items():
            if "asset" in field and self.kind != "proposal.before-after":
                self.asset(field["asset"], 300)
        for key, field in content.items():
            if field["ref"] in parts:
                self.part(parts[field["ref"]], field["ref"], "")
                shown = json.dumps(content if self.kind == "proposal.before-after" else field)  # 部品に載った画像は、別に置かない
                self.left = [n for n in self.left if f'"asset": {n}' + "}" not in shown]
            elif "value" in field and isinstance(field["value"], str) and field["value"] not in ("はい", "いいえ") and key not in ("recommended", "columns", "side", "mode", "top", "lineUnit", "current", "start", "goal", "xAxis", "yAxis", "sizeLabel", "maxValue", "binWidth", "totals", "threshold", "own", "center", "overlap", "result", "subject", "value", "min", "max", "target") and not (key == "center" and self.kind in ("chart.donut", "flow.cycle")) and not self.bundled(key):
                self.text(field["value"] if len(field["value"]) > 12 else f"{field['label']}: {field['value']}", "h3" if len(field["value"]) < 40 else "h4")
            elif key in ("milestones", "links", "groups"):
                continue
            elif isinstance(field.get("value"), list) and isinstance(field["value"][0], dict):
                self.text("\n".join("・" + "　".join(str(v) for v in row.values()) for row in field["value"]), "h3")
        if "cards" in parts:
            self.part("put_cards", "cards", "")
        if self.kind == "chart.gauge" and "value" in content:
            self.put("put_chart", 200, title="達成の度合い", label="売上")
        if self.notes:
            self.free(content)
        for key, field in group.items():
            if isinstance(field.get("value"), str) and (key in ("organization", "subject") or key in ("source", "credit") and not parts and self.kind != "chart.gauge"):
                self.text(field["value"], "h5", color="muted")
        for number in list(self.left):
            self.asset(number, 200)
        return self.finish()

    def bundled(self, key):
        return "cards" in self.refs("put_cards") and key in ("pros", "cons", "issue", "action", "result", "goals", "troubles")

    def part(self, name, ref, title):
        axes = {k: n for k, n in (("x_axis", "横の軸"), ("y_axis", "縦の軸")) if k in self.tools.get("put_frame", {}).get("properties", {})} if name == "put_frame" else {}
        more = axes or {"columns": 4} if name == "put_cards" and self.kind == "company.dashboard" else {}
        reply = self.put(name, 300 if name == "put_chart" and self.page[1] > 800 else (200 if {"put_cards", "put_table"} & self.tools.keys() else 330) if name == "put_chart" else 340 if name == "put_frame" and "x_order" in self.tools[name]["properties"] else 20, title=title, data_ref=ref, **(self.chart() if name == "put_chart" else more))
        if not reply["ok"] and name == "put_cards" and "columns" in self.tools[name]["properties"]:  # 高さが足りないときは、列を増やす
            reply = self.put(name, 20, title=title, data_ref=ref, columns=4)
        assert reply["ok"], reply

    def chart(self):
        """グラフの種類と、フォームになければ決める必要のある設定。"""
        given = self.tools["put_chart"]["properties"]
        axes = {k: n for k, n in (("x_axis", "横の値"), ("y_axis", "縦の値"), ("size_axis", "量")) if k in given}
        return {"kind": given["kind"]["enum"][0], **axes, **({"line_series": ["客単価"]} if "line_series" in given and self.refs("put_chart") else {"line_series": ["目安"]} if "line_series" in given else {})}

    def free(self, content):
        """ページ上の指示だけにある内容。"""
        if "put_chart" in self.tools and not self.refs("put_chart"):
            more = [{"name": "目安", "values": [1200, 1600]}] if "line_series" in self.tools["put_chart"]["properties"] else []
            given = self.tools["put_chart"]["properties"]
            own = {k: v for k, v in (("points", [{"name": "4月", "x": 1200, "y": 4, "size": 5}, {"name": "5月", "x": 1600, "y": 5, "size": 4}]), ("values", [1200, 1600]),
                                      ("flows", [{"from": "売上", "to": "4月", "value": 1200}, {"from": "売上", "to": "5月", "value": 1600}]), ("groups", [{"name": "売上", "values": [1200, 1600]}])) if k in given and "categories" not in given}
            if own.get("points") and "size" not in given["points"]["items"]["properties"]:
                own["points"] = [{k: p[k] for k in ("name", "x", "y")} for p in own["points"]]
            if "kind" not in given and "value" not in given:
                pass
            elif "kind" not in given:
                self.put("put_chart", 200, title="5月の売上", label="5月", value=1200, max=1600, unit="万円", sources=["n1"])
            elif own:
                self.put("put_chart", 300, **self.chart(), title="売上", unit="万円", **own, sources=["n1"])
            elif given["kind"]["enum"] == ["radar"]:
                self.put("put_chart", 300, **self.chart(), title="売上", unit="万円", categories=["4月", "5月", "月の数"], series=[{"name": "", "values": [1200, 1600, 4]}], sources=["n1"])
            else:
                self.put("put_chart", 300, **self.chart(), title="売上", unit="万円", categories=["4月", "5月"], series=[{"name": "売上" if more else "", "values": [1200, 1600]}, *more], sources=["n1"])
        if "put_table" in self.tools and not self.refs("put_table"):
            more = {"calculate": ["4月（万円）", "5月（万円）"]} if "calculate" in self.tools["put_table"]["properties"] else {}
            self.put("put_table", 120, title="売上", columns=["分類", "4月（万円）", "5月（万円）"], rows=[["売上", "1200", "1600"]], sources=["n1"], **more)
        if "put_flow" in self.tools and not self.refs("put_flow"):
            self.put("put_flow", 40, title="", steps=[{"head": "4月の売上", "body": "1200万円"}, {"head": "5月の売上", "body": "1600万円"}, {"head": "見直し"}])
        if "put_relation" in self.tools and not self.refs("put_relation"):
            given = self.tools["put_relation"]["properties"]
            node = given["nodes"]["items"]["properties"]
            nodes = [{"name": "売上"}, {"name": "4月", **({"parent": "売上"} if "parent" in node and "links" not in given else {}), **({"body": "1200万円"} if "body" in node else {})}, {"name": "5月", **({"body": "1600万円"} if "body" in node else {})}]
            if "question" in node:
                nodes = [{"name": "売上", "question": "1200万円より多いか", "yes": "5月", "no": "4月"}]
            self.put("put_relation", 20, title="", nodes=nodes, **({"links": [{"from": "4月", "to": "5月", "label": "次の月"}]} if "links" in given and "question" not in node else {}), **({"center": "売上"} if "center" in given else {}))
        if "put_frame" in self.tools and not self.refs("put_frame"):
            given = self.tools["put_frame"]["properties"]
            own = {"points": [{"name": "4月", "x": 1200, "y": 4}, {"name": "5月", "x": 1600, "y": 5}]} if "points" in given else {"cells": [{"cell": c, "body": f"{i % 2 + 4}月の売上"} for i, c in enumerate(given["cells"]["items"]["properties"]["cell"]["enum"])]}
            self.put("put_frame", 340 if "points" in given else 20, title="", **({"x_axis": "売上（万円）", "y_axis": "月"} if "x_axis" in given else {}), **own)
        if "put_timeline" in self.tools and not self.refs("put_timeline"):
            self.put("put_timeline", 40, title="", sources=["n1"], items=[{"date": "--05", "head": "売上1600万円"}, {"date": "--04", "head": "売上1200万円"}])
        if "put_cards" in self.tools and not self.refs("put_cards"):
            photo = {"asset": self.left.pop()} if self.left else {}
            self.put("put_cards", 20, title="", sources=["n1"], cards=[{"head": "4月", "value": "1200", "unit": "万円", **photo}, {"head": "5月", "value": "1600", "unit": "万円"}])
        self.text("4月は1200万円、5月は1600万円", "h4")
        self.conflict()

    def conflict(self):
        if "report_conflict" in self.tools:
            self.call("report_conflict", dict(form_ref="f1", note_ref="n1", detail="指示にある数値が、フォームと違います"))

    def finish(self):
        reply = self.call("finish_page", {})
        return reply if reply["ok"] else {**self.call("finish_page", {}), "warned": reply["error"]}
