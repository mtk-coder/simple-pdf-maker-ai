"""Tools that let the signed-in Codex CLI assemble one page (docs/05-slide-types.md).

ai.py imports `context` to prepare the data. Codex starts this file as an MCP server over stdio with
one temporary folder; it only reads context.json and writes parts.json there. No network, no commands.
"""
import json, math, os, re, sys, unicodedata
from decimal import Decimal
from pathlib import Path

CALLS = 40
FAILURES = 5
LEVELS = ["h1", "h2", "h3", "h4", "h5"]
READ, FINISH = "get_page_input", "finish_page"
DONE = "done"  # 作業が終わったことを ai.py に知らせる、空のファイル
SCALES = {"千": 1e3, "百万": 1e6, "万": 1e4, "億": 1e8, "兆": 1e12}
# 元号の始まり。public/theme.js の eras と同じ。
ERAS = [("令和", 2019, 5, 1), ("平成", 1989, 1, 8), ("昭和", 1926, 12, 25), ("大正", 1912, 7, 30), ("明治", 1868, 10, 23)]
MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split()
WORDS = {w: i for i, w in enumerate("one two three four five six seven eight nine ten eleven twelve".split(), 1)} | {
    "once": 1, "twice": 2, "first": 1, "second": 2, "third": 3, "fourth": 4}
LARGE = {"hundred": 100, "thousand": 1000, "million": 10 ** 6, "billion": 10 ** 9, "trillion": 10 ** 12}


class Refused(Exception):
    """AIに直してもらう、場所と理由。"""


# ---- 文章と数値の読み取り ----
def plain(text):
    return re.sub(r"[−▲△]", "-", unicodedata.normalize("NFKC", str(text)))


def squeeze(text):
    return re.sub(r"[\s,、。・「」()\-]", "", plain(text)).lower()


def kanji(text):
    """三百二十 のような漢数字を、算用数字に直す。"""
    digits = {c: i for i, c in enumerate("〇一二三四五六七八九")}
    small = {"十": 10, "百": 100, "千": 1000}

    def value(match):
        word, total, digit = match[0], 0, None
        if not any(c in small for c in word):
            return "".join(str(digits[c]) for c in word)
        for c in word:
            if c in digits:
                digit = digits[c]
            else:
                total += (1 if digit is None else digit) * small[c]
                digit = None
        return str(total + (digit or 0))
    return re.sub(r"[〇一二三四五六七八九十百千]*[〇一二三四五六七八九十][〇一二三四五六七八九十百千]*|[一二三四五六七八九][百千]", value, text)


def numbers(text):
    """文章にある数値と、その桁の単位。1億2000万 は、分けた数値と合わせた数値の両方を返す。"""
    text = re.sub(r"(?<=\d),(?=\d{3})", "", plain(text))
    found = []
    for source in {text, kanji(text)}:
        run, end = 0, None
        for m in re.finditer(r"(?<![\d.A-Za-z])(-?\d+(?:\.\d+)?)(百万|[千万億兆])?", source):
            raw, scale = float(m[1]), SCALES.get(m[2], 1)
            found.append((raw, scale))
            run = run + raw * scale if end == m.start() and scale_before > scale else raw * scale
            if run != raw * scale:
                found.append((run, 1))
            end, scale_before = m.end(), scale
    return found


def unit_scale(unit):
    m = re.match(r"\s*(百万|[千万億兆])", plain(unit))
    return SCALES[m[1]] if m else 1


def label_unit(label):
    m = re.search(r"(百万|[千万億兆])[円人件個台株ドル]", plain(label))
    if m:
        return m[0]
    scale = next((n for n in spelled(english(label)) if n >= 1000), None) if re.search(r"(yen|dollars?|people)\b", plain(label), re.I) else None
    number = re.search(r"(1000+)\s*(?:yen|dollars?|people)\b", english(label), re.I)
    scale = scale or (int(number[1]) if number else None)
    return next((w + "円" for w, n in SCALES.items() if n == scale), "")


def near(a, b):
    return math.isclose(a, b, rel_tol=1e-9, abs_tol=1e-9)


def has_number(value, sources, unit=""):
    scale = unit_scale(unit)
    for raw, own in sources:
        if own == 1 and (near(raw, value) or near(raw, value * scale)):
            return True
        if own != 1 and near(raw * own, value * scale):
            return True
    return False


def cell_number(text):
    text = plain(text).strip()
    if not re.fullmatch(r"[+-]?(\d+|\d{1,3}(,\d{3})+)(\.\d{1,6})?", text):
        return None
    value = float(text.replace(",", ""))
    return int(value) if value.is_integer() else value


def blank(text):
    return re.fullmatch(r"[\s\-–—ー―]*", text) is not None


def to_era(y, m=None, d=None):
    """和暦の年。改元の年で、どちらの元号か決まらないときは None。"""
    begin = next((e for e in ERAS if e[1] == y), None)
    if begin:
        if not m or (m == begin[2] and not d and begin[3] > 1):
            return None
        if (m, d or 1) >= begin[2:]:
            return begin[0] + "元"
    own = next((e for e in ERAS if e[1] < y), None)
    return f"{own[0]}{'元' if y == own[1] else y - own[1] + 1}" if own else None


def date_text(value, era=None):
    parts = [int(p) for p in value.split("-")]
    year = to_era(*parts) if era == "和暦" else None
    return "".join(str(p) + unit for p, unit in zip([year or parts[0], *parts[1:]], "年月日"))


def western(text):
    """令和9年 を 2027年 に直す。"""
    return re.sub(r"(令和|平成|昭和|大正|明治)\s*(元|\d{1,2})年", lambda m: str(next(e[1] for e in ERAS if e[0] == m[1]) + (
        1 if m[2] == "元" else int(m[2])) - 1) + "年", plain(text))


def era_years(found):
    """西暦の年を、和暦で書いたときの数。"""
    return [(y - e[1] + 1, 1) for y, scale in found if scale == 1 and 1868 <= y <= 2100 for e in ERAS if 0 <= y - e[1] < 64]


def english(text):
    """英語の 1.2 million や 10:00 を、比べられる数字に直す。"""
    text = re.sub(r"(?<=\d),(?=\d{3})", "", plain(text))

    def value(m):
        number = Decimal(m[1])
        for word in m[2].lower().split():
            number *= LARGE[word]
        number = format(number, "f")
        return number.rstrip("0").rstrip(".") if "." in number else number
    text = re.sub(r"(?<![\d.])(\d+(?:\.\d+)?)((?:\s+(?:hundred|thousand|million|billion|trillion)\b)+)", value, text, flags=re.I)
    text = re.sub(r"\b(Q|FY|No\.?)(?=\d)", r"\1 ", text)
    return re.sub(r"(?<!\d)(\d{1,2}):00\b", r"\1", text)


def spelled(text):
    """英語のつづりで書いた数と月。ten thousand は 10000、April は 4。"""
    out, run = [], None
    for word in re.findall(r"[a-z]+|[^a-z\s]+", plain(text).lower()):
        number = WORDS.get(word) or LARGE.get(word)
        if number:
            run = (run or 1) * number
            continue
        if run:
            out.append(run)
        run = None
        if word[:3] in MONTHS and re.fullmatch(r"(jan|febr)(uary)?|feb|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sept?(ember)?|oct(ober)?|(nov|dec)(ember)?", word):
            out.append(MONTHS.index(word[:3]) + 1)
    return out + ([run] if run else [])


def same_numbers(before, after):
    """日本語の短い文と英訳で、数と桁の単位が同じか。"""
    source = western(before)
    need = [raw * scale for raw, scale in number_cells(source)]
    need += [SCALES[w] for w in re.findall(r"(?<!\d)(百万|[千万億兆])(?=[円人件個台株ドル])", source)]
    extra = [raw * scale for raw, scale in numbers(source)]
    digits = [raw * scale for raw, scale in number_cells(english(after))]
    words = spelled(after)
    found = lambda value, group: any(near(value, v) for v in group)
    return all(found(v, need + extra) for v in digits) and all(v == 1 or found(v, digits + words) for v in need)


def unverified(text, sources, in_english=False):
    """入力に見当たらない数値。「3つのポイント」や項目の番号は数えない。"""
    text = re.sub(r"(?<=\d),(?=\d{3})", "", english(text) if in_english else plain(text))
    out = []
    for m in re.finditer(r"(?<![\d.A-Za-z])-?\d+(?:\.\d+)?(百万|[千万億兆])?", text):
        raw, scale = float(re.match(r"-?[\d.]+", m[0])[0]), SCALES.get(m[1], 1)
        before, after = text[:m.start()], text[m.end():]
        counting = raw <= 20 and raw.is_integer() and scale == 1 and (
            re.match(r"つ|点|章|番|項目|[.)]\s", after) or (not before.split("\n")[-1].strip() and re.match(r"[.)]?(\s|$)", after))
            or (in_english and (re.match(r"\s+(\w+\s+)?(points?|steps?|reasons?|items?|ways?|things|topics)\b", after, re.I) or re.search(r"\b(step|phase|chapter|part|point)\s*$", before, re.I))))
        # 表の 1,500 と単位の 万円 のように分かれて入力されたものは、数値だけで比べる。
        known = any(near(v * scale, r * s) or (s == 1 and near(v, r)) for r, s in sources for v in (raw, abs(raw)))
        if not counting and not known:
            out.append(m[0])
    return out


# ---- ai.py が使う、データの準備 ----
def find_type(definitions, type_id):
    return next((t for t in definitions["types"] if t["id"] == type_id and t.get("ready")), None)


def fields_of(definitions, kind):
    """種類の入力項目。共通の項目は sharedFields から呼び、種類ごとの名前と選択肢で上書きする。"""
    out = [{**definitions["sharedFields"][f["use"]], **f} if "use" in f else f for f in kind["fields"]]
    return [{**f, "columns": [{**c, "options": f["options"]} if c["type"] == "choice" and not c["options"] else c for c in f["columns"]]}
            if f["type"] == "rows" and "options" in f else f for f in out]


def _shown(field, value, assets, era=None):
    """フォームの値を、AIに見せる形にする。空欄や形の合わない値は None。"""
    kind = field["type"]
    if kind == "image":
        return {"asset": value} if isinstance(value, int) and not isinstance(value, bool) and 0 < value <= assets else None
    if kind == "boolean":
        return ("はい" if value else "いいえ") if isinstance(value, bool) else None
    if kind == "multi":
        return [v for v in value if isinstance(v, str)] or None if isinstance(value, list) else None
    if kind in ("table", "numberTable"):
        if not isinstance(value, dict) or not isinstance(value.get("columns"), list) or not isinstance(value.get("rows"), list):
            return None
        columns = [str(c) for c in value["columns"]]
        rows = [[str(c) for c in row] for row in value["rows"] if isinstance(row, list) and len(row) == len(columns)]
        rows = [row for row in rows if any(c.strip() for c in row)]
        return {"columns": columns, "rows": rows} if columns and rows else None
    if kind == "rows":
        out = []
        for row in value if isinstance(value, list) else []:
            shown = {c["label"]: _shown(c, row.get(c["key"]), assets, era) for c in field["columns"]} if isinstance(row, dict) else {}
            shown = {k: v for k, v in shown.items() if v is not None}
            if shown:
                out.append(shown)
        return out or None
    if not isinstance(value, str) or not value.strip():
        return None
    if kind == "choice":
        return next((o["label"] for o in field["options"] if o["id"] == value), None)
    if kind == "date" and re.fullmatch(r"\d{4}(-\d\d){0,2}", value):
        return date_text(value, era)
    return value.strip()


def _words(field, shown):
    """紙面にそのまま載るはずの、短い文、日付、数値。行では、1列目の短い文だけを見る。"""
    if field["type"] in ("text", "date", "number") and field.get("shown") is not False:
        return [shown]
    if field["type"] == "rows" and field["columns"][0]["type"] in ("text", "date"):
        return [row[field["columns"][0]["label"]] for row in shown if field["columns"][0]["label"] in row]
    return []


def context(request, definitions):
    """1ページの生成に使うデータ。サーバーは、これ以外を見ない。"""
    kind = find_type(definitions, request.get("slideType"))
    if not kind:
        raise ValueError("unknown slide type")
    group = next(g for g in definitions["groups"] if g["id"] == kind["group"])
    given = request.get("input") if isinstance(request.get("input"), dict) else {}
    assets = [b for b in request["blocks"] if b.get("type") == "asset"]
    layers, form, empty = {}, {}, []
    theme = dict(request["design"].get("theme") or {})
    in_english = theme.get("writing", {}).get("language") == "英語"
    era = None if in_english else theme.get("notation", {}).get("era")
    for layer, label, fields in (("common", "共通", definitions["common"]), ("group", group["label"] + "の設定", group["fields"]),
                                 ("content", "内容", fields_of(definitions, kind))):
        values = given.get(layer) if isinstance(given.get(layer), dict) else {}
        layers[layer] = {}
        for field in fields:
            shown = _shown(field, values.get(field["key"]), len(assets), era)
            if shown is None:
                empty.append(f"{label}: {field['label']}")
                continue
            ref = f"f{len(form) + 1}"
            layers[layer][field["key"]] = {"ref": ref, "label": field["label"],
                                           **(shown if isinstance(shown, dict) else {"value": shown})}
            form[ref] = {"layer": layer, "key": field["key"], "label": field["label"], "type": field["type"], "shown": shown,
                         "raw": values[field["key"]], "words": _words(field, shown), "from": field.get("from", {}).get("field")}
    texts = {**{r: json.dumps(f["shown"], ensure_ascii=False) for r, f in form.items()},
             **{f"n{i}": n["text"] for i, n in enumerate(request["notes"], 1) if isinstance(n.get("text"), str)},
             **{f"b{i}": b.get("text") or json.dumps(b["data"], ensure_ascii=False)
                for i, b in enumerate(request["blocks"], 1) if b.get("text") or b.get("data")}}
    design = request["design"]
    # ページごとの設定に値がある項目は、テーマより優先する。
    overridden = [f["theme"] for layer, fields in (("group", group["fields"]), ("content", fields_of(definitions, kind)))
                  for f in fields if "theme" in f and f["key"] in layers[layer] and f["theme"] in theme.get("writing", {})]
    if overridden:
        theme["overridden"] = overridden
    return {
        "type": kind["id"], "tools": kind.get("tools", {}), "width": request["width"], "height": request["height"],
        "sizes": {k: v["size"] for k, v in design["levels"].items()}, "lineHeight": design["lineHeight"],
        "form": form, "texts": texts, "theme": theme, "english": in_english, "era": era, "contentArea": design.get("contentArea"), "headingInset": design.get("headingInset", 0),
        "highlight": "highlight" in design.get("colors", {}), "common": [str(t) for t in [request.get("documentTitle", ""), *request["outline"]]],
        "assets": [{"ratio": b.get("ratio") or b["w"] / max(1, b["h"]), "kind": b.get("kind")} for b in assets],
        "limits": definitions["partLimits"],
        "answer": {"theme": {"template": design.get("template"), "levels": {k: v["size"] for k, v in design["levels"].items()},
                             "lineHeight": design["lineHeight"], **theme},
                   "common": layers["common"], "group": {"id": group["id"], "label": group["label"], "values": layers["group"]},
                   "content": {"id": kind["id"], "label": kind["label"], "values": layers["content"]}, "empty": empty},
    }


# ---- ツール ----
def obj(properties, optional=()):
    return {"type": "object", "additionalProperties": False, "properties": properties,
            "required": [k for k in properties if k not in optional]}


def text_arg(limit, description=""):
    return {"type": "string", "maxLength": limit, **({"description": description} if description else {})}


BOX = {k: {"type": "number"} for k in "xywh"}
TONES = ["text", "muted", "accent", "onAccent"]


def check(schema, value, where="引数"):
    """引数を、ツールの一覧で示した形と照らし合わせる。"""
    kinds = schema["type"] if isinstance(schema["type"], list) else [schema["type"]]
    matches = {"object": isinstance(value, dict), "array": isinstance(value, list), "string": isinstance(value, str),
               "boolean": isinstance(value, bool), "null": value is None,
               "number": isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value),
               "integer": isinstance(value, int) and not isinstance(value, bool)}
    if not any(matches[k] for k in kinds):
        raise Refused(f"{where}: {'か'.join(kinds)} で指定してください")
    if "enum" in schema and value not in schema["enum"]:
        raise Refused(f"{where}: {'、'.join(map(str, schema['enum']))} のどれかにしてください")
    if isinstance(value, str) and len(value) > schema.get("maxLength", len(value)):
        raise Refused(f"{where}: {schema['maxLength']}文字までです")
    if isinstance(value, list):
        if len(value) > schema.get("maxItems", len(value)) or len(value) < schema.get("minItems", 0):
            raise Refused(f"{where}: {schema.get('minItems', 0)}個から{schema.get('maxItems', '制限なし')}個までです（今は{len(value)}個）")
        for i, item in enumerate(value):
            check(schema["items"], item, f"{where}[{i}]")
    if isinstance(value, dict):
        for key in schema["required"]:
            if key not in value:
                raise Refused(f"{where}.{key}: 必要です")
        for key, item in value.items():
            if key not in schema["properties"]:
                raise Refused(f"{where}.{key}: 使えない項目です")
            check(schema["properties"][key], item, f"{where}.{key}")


class Page:
    def __init__(self, data):
        self.data, self.form, self.limits = data, data["form"], data["limits"]
        self.reads = bool(self.form or data["theme"])  # 読むものがあるときだけ、読み取り用のツールを見せる
        self.parts, self.missing, self.conflicts, self.unverified = [], [], [], []
        self.read = not self.reads
        self.calls = self.failures = 0
        self.finished = self.stopped = self.warned = False
        self.used, self.tight, self.placed, self.used_avoided = set(), set(), set(), set()
        self.sources = {ref: numbers(text) for ref, text in data["texts"].items()}
        self.all_numbers = [n for group in self.sources.values() for n in group] + [n for t in data["common"] for n in numbers(t)]
        self.avoid = [w.strip() for w in re.split(r"[、,，\n／/]", data["theme"].get("notation", {}).get("avoidWords", "")) if w.strip()]
        if data["era"] or data["english"]:
            self.all_numbers += [n for t in data["texts"].values() for n in numbers(western(t))]
        if data["era"]:
            self.all_numbers += era_years(self.all_numbers)
        if data["english"]:
            # 「1,500」と「万円」に分かれた入力を、15 million yen のように書ける。14時 は 2 p.m. と書ける。
            units = {SCALES[w] for t in data["texts"].values() for w in re.findall(r"(?<!\d)(百万|[千万億兆])(?=[円人件個台株ドル])", plain(t))}
            hours = {int(h) for t in data["texts"].values() for h in re.findall(r"(?<!\d)(1[3-9]|2[0-3])(?=[:時])", plain(t))}
            self.all_numbers += [(raw * u, 1) for u in units for raw, scale in self.all_numbers if scale == 1] + [(h - 12, 1) for h in hours]
        self.all_text = squeeze(" ".join([*data["texts"].values(), *data["common"]]))
        self.chart_refs = [r for r, f in self.form.items() if f["type"] == "numberTable"] if "put_chart" in data["tools"] else []
        self.table_refs = [r for r, f in self.form.items() if f["type"] == "table"] if "put_table" in data["tools"] else []

    def definitions(self):
        lim, refs = self.limits, sorted(self.data["texts"])
        number_note = "入力にない数値は置けない。合計や比率を自分で計算しない。"
        tools = [(READ, "このページのフォームの入力を、テーマ、グループの設定、内容の3層で返す。読み取りだけ。", obj({}))] if self.reads else []
        extra = ["highlight", "onHighlight"] if self.data["highlight"] else []
        fills = ["bg", "surface", "accent", *extra[:1]]
        tools += [
            ("put_text", "文章を1つ置く。x、y、w、h は枠（CSSピクセル）。", obj({**BOX, "text": text_arg(16000), "level": {"type": "string", "enum": LEVELS},
                "bold": {"type": "boolean"}, "color": {"type": "string", "enum": TONES + extra},
                "fill": {"type": "string", "enum": ["none", *fills]}}, ("bold", "color", "fill"))),
            ("put_shape", "背景の面や帯を1つ置く。先に置いたものが背面になる。", obj({**BOX, "shape": {"type": "string", "enum": ["rect", "round", "ellipse"]},
                "fill": {"type": "string", "enum": fills}})),
        ]
        if self.data["assets"]:
            tools.append(("put_asset", "今のページにある画像、手描き、表、グラフを番号で置く。fit は画像だけに使い、contain は全体を見せ、cover は枠いっぱいに切り抜く。",
                          obj({**BOX, "asset": {"type": "integer", "enum": list(range(1, len(self.data["assets"]) + 1))},
                               "fit": {"type": "string", "enum": ["contain", "cover"]}}, ("fit",))))
        english_labels = {"labels": {"type": "array", "maxItems": 200, "description": "英語の表記。from は data_ref の見出し、項目、セル、単位、出典の元の言葉、to はその英語。数値だけのセルは書かない。単位の桁も同じにする（万円は 10,000 yen）",
                                     "items": obj({"from": text_arg(lim["cell"]), "to": text_arg(lim["cell"])})}} if self.data["english"] else {}
        sourced = {"sources": {"type": "array", "items": {"type": "string", "enum": refs or ["なし"]}, "minItems": 1, "maxItems": 20,
                               "description": "数値の出どころの番号"}}
        if "put_table" in self.data["tools"]:
            style = {**BOX, "title": text_arg(lim["title"]), "emphasis": {"type": "array", "items": {"type": "string"}, "maxItems": lim["columns"],
                     "description": "強調する列の見出し"}, "source": text_arg(lim["source"], "出典。入力にあるときだけ")}
            own = {"data_ref": {"type": "string", "enum": self.table_refs}} if self.table_refs else {
                "columns": {"type": "array", "items": text_arg(lim["label"]), "minItems": 1, "maxItems": lim["columns"]},
                "rows": {"type": "array", "items": {"type": "array", "items": text_arg(lim["cell"]), "maxItems": lim["columns"]}, "minItems": 1, "maxItems": lim["rows"]},
                "total": {"type": "array", "items": {"type": "string"}, "maxItems": lim["columns"], "description": "合計の行を出す列の見出し。合計はアプリが計算する"}, **sourced}
            tools.append(("put_table", "表を1つ置く。" + ("中身は data_ref の入力から、アプリがそのまま写す。" if self.table_refs else number_note),
                          obj({**style, **own, **english_labels}, ("emphasis", "source", "total", "labels"))))
        if "put_chart" in self.data["tools"]:
            style = {**BOX, "kind": {"type": "string", "enum": self.data["tools"]["put_chart"]["kind"]}, "title": text_arg(lim["title"]),
                     "direction": {"type": "string", "enum": ["vertical", "horizontal"]},
                     "emphasis": {"type": "array", "items": {"type": "string"}, "maxItems": lim["categories"], "description": "強調する項目の名前"},
                     "unit": text_arg(lim["unit"], "入力にある単位"), "source": text_arg(lim["source"], "出典。入力にあるときだけ")}
            own = {"data_ref": {"type": "string", "enum": self.chart_refs}} if self.chart_refs else {
                "categories": {"type": "array", "items": text_arg(lim["label"]), "minItems": 1, "maxItems": lim["categories"]},
                "series": {"type": "array", "minItems": 1, "maxItems": lim["series"], "items": obj({"name": text_arg(lim["label"]), "values": {
                    "type": "array", "items": {"type": ["number", "null"]}, "maxItems": lim["categories"]}})}, **sourced}
            tools.append(("put_chart", "グラフを1つ置く。" + ("数値は data_ref の入力から、アプリがそのまま写す。" if self.chart_refs else number_note + "値がないところは null。"),
                          obj({**style, **own, **english_labels}, ("direction", "emphasis", "unit", "source", "labels"))))
        tools.append(("report_missing", "紙面に必要なのに入力にない情報を、利用者に知らせる。", obj({
            "what": text_arg(200, "足りないもの"), "reason": text_arg(300, "なぜ必要か"), "handling": text_arg(300, "紙面でどう扱ったか")})))
        notes = [r for r in refs if r.startswith("n")]
        if self.form and notes:
            tools.append(("report_conflict", "フォームの入力とページ上の指示の、事実や数値の食い違いを知らせる。紙面ではフォームの値を使う。", obj({
                "form_ref": {"type": "string", "enum": list(self.form)}, "note_ref": {"type": "string", "enum": notes},
                "detail": text_arg(300, "何が、どう食い違うか")})))
        tools.append((FINISH, "部品をすべて置き終えたことを知らせる。最後に1回だけ呼ぶ。", obj({})))
        return tools

    def call(self, name, args):
        if self.finished or self.stopped:
            raise Refused("このページの作業は終わっています。もう呼ばないでください")
        self.calls += 1
        try:
            if self.calls > CALLS:
                self.stopped = True
                raise Refused("呼び出しの回数が上限を超えました")
            schema = next((s for n, _, s in self.definitions() if n == name), None)
            if schema is None:
                raise Refused(f"{name}: 使えないツールです")
            check(schema, args)
            if name != READ and not self.read:
                raise Refused("先に get_page_input を呼んで、フォームの入力を読んでください")
            answer = getattr(self, name)(args) or {}
        except Refused:
            self.failures += 1
            self.stopped = self.stopped or self.failures >= FAILURES
            raise
        self.failures = 0
        return {"ok": True, **answer}

    def result(self):
        return {"finished": self.finished, "stopped": self.stopped, "blocks": self.parts, "missing": self.missing,
                "conflicts": self.conflicts, "unverified": self.unverified[:20], "unused": self.unused()}

    # 読み取りと進行
    def get_page_input(self, _):
        self.read = True
        return self.data["answer"]

    def report_missing(self, args):
        if len(self.missing) < 20:
            self.missing.append(args)

    def report_conflict(self, args):
        if len(self.conflicts) < 20:
            self.conflicts.append({"field": self.form[args["form_ref"]]["label"], "detail": args["detail"]})

    def unused(self):
        """紙面に見当たらない入力の名前。表と数値は、部品で使ったかを見る。"""
        page = squeeze(" ".join(json.dumps(p.get("data") or p.get("text", ""), ensure_ascii=False) for p in self.parts))
        out = []
        for ref, field in self.form.items():
            if field["type"] == "image":
                lost = field["shown"]["asset"] not in self.placed
            elif field["type"] in ("table", "numberTable"):
                lost = ref not in self.used
            else:
                lost = any(not self.on_page(field, w, page) for w in field["words"])
            if lost:
                out.append(field["label"])
        return out

    def on_page(self, field, word, page):
        if not self.data["english"] or not re.search(r"[ぁ-んァ-ヶ一-龠]", word):
            return squeeze(word) in page
        # 英語にした言葉は照らし合わせられない。日付は年だけを見る。
        return field["type"] != "date" or field["raw"][:4] in page

    def finish_page(self, _):
        if not any(p["type"] != "shape" for p in self.parts):
            if not self.missing:
                raise Refused("紙面に何もありません。部品を置くか、足りない情報を report_missing で知らせてください")
            self.parts = []
        lost = self.unused() if self.parts else []
        if lost and not self.warned:
            self.warned = True
            raise Refused(f"紙面に見当たらない入力があります: {'、'.join(lost)}。そのままの書き方で置いてください。載せない理由があれば、もう一度 finish_page を呼んでください")
        self.finished = True

    # 部品
    def box(self, args, free=False):
        x, y, w, h = (round(args[k]) for k in "xywh")
        if w < 8 or h < 8 or x < 0 or y < 0 or x + w > self.data["width"] + 1 or y + h > self.data["height"] + 1:
            raise Refused(f"x、y、w、h: 枠を {self.data['width']}×{self.data['height']} のページの中に収めてください")
        area = self.data["contentArea"]
        if area and not free and (y < area["clear"][0] or y + h > area["clear"][1] + 1):
            raise Refused(f"y、h: 上端と下端には、アプリがヘッダー、フッター、ロゴを描きます。縦は {area['top']} から {area['bottom']} までに収めてください")
        return {"x": x, "y": y, "w": w, "h": h}

    def quoted(self, value, name):
        """単位や出典のように、作ってはいけない短い文が入力にあるか。"""
        if value.strip() and squeeze(value) not in self.all_text:
            raise Refused(f"{name}: 「{value}」は入力にありません。分からないときは省き、必要なら report_missing で知らせてください")
        return value.strip()

    def watch(self, *texts):
        for text in texts:
            used = next((w for w in self.avoid if w in text), None)
            if used and text not in self.used_avoided:
                self.used_avoided.add(text)
                raise Refused(f"「{used}」は、利用者が避けたい言葉です。別の言い方にしてください。固有名詞や引用の一部なら、そのままもう一度置いてください")
        for text in texts:
            self.unverified += [n for n in unverified(text, self.all_numbers, self.data["english"]) if n not in self.unverified]

    def put_text(self, args):
        if not args["text"].strip():
            raise Refused("text: 文章がありません")
        box, size = self.box(args), self.data["sizes"][args["level"]]
        inset = self.data["headingInset"] if args["level"] in ("h1", "h2") and args.get("fill", "none") == "none" and not args.get("color", "text").startswith("on") else 0
        room = max(size, box["w"] - 10 - inset)
        width = lambda line: sum(.62 if ord(c) < 256 or 0xff61 <= ord(c) <= 0xff9f else 1 for c in line) * size
        lines = sum(max(1, math.ceil(width(line) / room)) for line in args["text"].split("\n"))
        need = math.ceil(lines * size * self.data["lineHeight"] + 8)
        if need > box["h"] + 2 and args["text"] not in self.tight:
            self.tight.add(args["text"])
            raise Refused(f"h: この文章は約{lines}行で、{need} 以上の高さが必要です。枠を広げるか、文章を短くしてください")
        self.watch(args["text"])
        self.parts.append({"type": "text", **box, "text": args["text"], "level": args["level"], "bold": args.get("bold", False),
                           "color": args.get("color", "text"), "fill": args.get("fill", "none")})

    def put_shape(self, args):
        self.parts.append({"type": "shape", **self.box(args, free=True), "shape": args["shape"], "fill": args["fill"]})

    def put_asset(self, args):
        box, asset = self.box(args), self.data["assets"][args["asset"] - 1]
        if args["asset"] in self.placed:
            raise Refused(f"asset: {args['asset']} はもう置いてあります")
        part = {"type": "asset", "asset": args["asset"]}
        if asset["kind"] == "画像":
            chosen = next((f["raw"] for f in self.form.values() if f["layer"] == "group" and f["key"] == "fit"), None)
            fit = chosen or args.get("fit", "contain")
            part["fit"] = fit
            if fit == "contain":  # 縦横比を保ち、枠の中央に収める
                w, h = min(box["w"], box["h"] * asset["ratio"]), min(box["h"], box["w"] / asset["ratio"])
                box = {"x": round(box["x"] + (box["w"] - w) / 2), "y": round(box["y"] + (box["h"] - h) / 2), "w": max(8, round(w)), "h": max(8, round(h))}
        self.placed.add(args["asset"])
        self.parts.append({**part, **box})
        return {"box": box}

    def group_value(self, key):
        return next((f["shown"] for f in self.form.values() if f["layer"] == "group" and f["key"] == key), None)

    def content_value(self, key):
        return next((f["raw"] for f in self.form.values() if f["layer"] == "content" and f["key"] == key), None)

    def named(self, names, options, where):
        unknown = [n for n in names if n not in options]
        if unknown:
            raise Refused(f"{where}: 「{unknown[0]}」がありません。{'、'.join(options)} から選んでください")
        return sorted({options.index(n) for n in names})

    def add_part(self, kind, args, data):
        if sum(p["type"] == "part" for p in self.parts) >= self.limits["perPage"]:
            raise Refused(f"表とグラフは、1ページに{self.limits['perPage']}個までです")
        box = self.box(args)
        if self.data["english"]:
            data = {**self.translate(kind, data, args.get("labels", [])), "lang": "en"}
        if kind == "table":
            size = self.data["sizes"]["h4"]
            rows = len(data["rows"]) + 1 + any(c.get("total") for c in data["columns"])
            need = math.ceil(rows * (size * self.data["lineHeight"] + 13) + (size * 1.4 + 6) * bool(data["title"]) + (self.data["sizes"]["h5"] * 1.4 + 6) * bool(data["source"]))
        else:
            need = 160
        key = json.dumps(data, ensure_ascii=False)
        if need > box["h"] and key not in self.tight:
            self.tight.add(key)
            raise Refused(f"h: {need} 以上の高さが必要です。枠を広げるか、ほかの部品の場所を空けてください")
        self.watch(args["title"])
        self.parts.append({"type": "part", "part": kind, **box, "data": data})
        if "data_ref" in args:
            self.used.add(args["data_ref"])

    def translate(self, kind, data, labels):
        """表とグラフの言葉だけを英語にする。数値は、アプリが写したまま変えない。"""
        table = kind == "table"
        heads = [c["label"] for c in data["columns"]] if table else [*data["categories"], *(s["name"] for s in data["series"]), data["unit"]]
        cells = [c for row in data["rows"] for c in row] if table else []
        words = {}
        for i, pair in enumerate(labels):
            before, after = pair["from"], pair["to"].strip()
            if before not in [*heads, *cells, data["source"]] or not before.strip():
                raise Refused(f"labels[{i}].from: 「{before}」がありません。元の言葉をそのまま書いてください")
            limit = self.limits["unit"] if not table and before == data["unit"] else self.limits["label"] if before in heads else self.limits["cell"]
            if not after or len(after) > limit:
                raise Refused(f"labels[{i}].to: 1文字から{limit}文字までにしてください")
            if cell_number(before) is not None or not same_numbers(before, after):
                raise Refused(f"labels[{i}]: 「{before}」と「{after}」で、数値か桁の単位が違います。同じ数値にしてください")
            words[before] = after
        to = lambda text: words.get(text, text)
        if table:
            return {**data, "source": to(data["source"]), "columns": [{**c, "label": to(c["label"])} for c in data["columns"]],
                    "rows": [[to(c) for c in row] for row in data["rows"]]}
        return {**data, "unit": to(data["unit"]), "source": to(data["source"]), "categories": [to(c) for c in data["categories"]],
                "series": [{**s, "name": to(s["name"])} for s in data["series"]]}

    def check_numbers(self, values, args, unit="", other=""):
        allowed = [n for ref in args["sources"] for n in self.sources.get(ref, [])]
        for value in values:
            if not has_number(value, allowed, unit) and not (other and has_number(value, allowed, other)):
                raise Refused(f"{value:g} は {'、'.join(args['sources'])} にありません。数値と単位（万、億など）を入力と同じにし、なければ report_missing で知らせてください")

    def put_table(self, args):
        if "data_ref" in args:
            shown = self.form[args["data_ref"]]["shown"]
            columns, rows, total = shown["columns"], shown["rows"], self.content_value("totalColumns") or []
            total = [t for t in total if t in columns]
        else:
            columns, rows, total = args["columns"], args["rows"], args.get("total", [])
            for i, row in enumerate(rows):
                if len(row) != len(columns):
                    raise Refused(f"rows[{i}]: 列と同じ{len(columns)}個にしてください")
            # 単位は、セルのほか「売上（万円）」のように列か行の見出しに書ける。
            for row in rows:
                for label, c in zip(columns, row):
                    self.check_numbers([raw * scale for raw, scale in number_cells(english(c) if self.data["english"] else c)], args, label_unit(label), label_unit(row[0]))
        marked = [c for c in self.content_value("emphasisColumns") or [] if c in columns]
        emphasis = self.named(marked or args.get("emphasis", []), columns, "emphasis")
        totals = self.named(total, columns, "total")
        for j in totals:
            bad = next((i for i, row in enumerate(rows) if not blank(row[j]) and cell_number(row[j]) is None), None)
            if bad is not None and "data_ref" not in args:
                raise Refused(f"total: 「{columns[j]}」の{bad + 1}行目が数値ではないので、合計できません")
            if bad is not None:
                totals = [t for t in totals if t != j]
                self.missing.append({"what": f"「{columns[j]}」の合計", "reason": f"{bad + 1}行目が数値ではないため", "handling": "合計の行を省きました"})
        self.add_part("table", args, {"title": args["title"], "source": self.group_value("source") or self.quoted(args.get("source", ""), "source"),
                                      "columns": [{"label": c, **({"total": True} if j in totals else {})} for j, c in enumerate(columns)],
                                      "rows": rows, "emphasis": emphasis})

    def put_chart(self, args):
        unit = self.group_value("unit") or self.quoted(args.get("unit", ""), "unit")
        if "data_ref" in args:
            shown = self.form[args["data_ref"]]["shown"]
            rows = [r for r in shown["rows"] if r[0].strip()]
            categories = [r[0] for r in rows]
            series = [{"name": name or (f"系列{j}" if len(shown["columns"]) > 2 else ""), "values": [cell_number(r[j]) for r in rows]}
                      for j, name in enumerate(shown["columns"]) if j]
            series = [s for s in series if any(v is not None for v in s["values"])]
            if not series:
                raise Refused("data_ref: 数値が1つもありません。report_missing で知らせてください")
        else:
            categories, series = args["categories"], args["series"]
            for i, s in enumerate(series):
                if len(s["values"]) != len(categories):
                    raise Refused(f"series[{i}].values: 項目と同じ{len(categories)}個にしてください")
                if len(series) > 1 and not s["name"].strip():
                    raise Refused(f"series[{i}].name: 系列の名前が必要です")
            if not all(c.strip() for c in categories):
                raise Refused("categories: 項目の名前が空です")
            values = [v for s in series for v in s["values"] if v is not None]
            if not values:
                raise Refused("series: 数値が1つもありません。report_missing で知らせてください")
            self.check_numbers(values, args, unit)
        marked = [c for c in self.content_value("emphasis") or [] if c in categories]
        show = next((f["raw"] for f in self.form.values() if f["layer"] == "group" and f["key"] == "showValues"), True)
        self.add_part("chart", args, {"kind": args["kind"], "direction": self.content_value("direction") or args.get("direction", "vertical"),
                                      "title": args["title"], "unit": unit, "source": self.group_value("source") or self.quoted(args.get("source", ""), "source"),
                                      "showValues": show, "categories": categories, "series": series,
                                      "emphasis": self.named(marked or args.get("emphasis", []), categories, "emphasis")})


def number_cells(text):
    """表のセルの数値。合わせた数値は重ねて数えない。"""
    text = re.sub(r"(?<=\d),(?=\d{3})", "", plain(text))
    return [(float(m[1]), SCALES.get(m[2], 1)) for m in re.finditer(r"(?<![\d.A-Za-z])(-?\d+(?:\.\d+)?)(百万|[千万億兆])?", text)]


# ---- MCPサーバー ----
def answer(page, folder, message):
    method, params = message.get("method"), message.get("params") or {}
    if method == "initialize":
        return {"protocolVersion": params.get("protocolVersion", "2025-06-18"), "capabilities": {"tools": {}},
                "serverInfo": {"name": "slide", "version": "1"}}
    if method == "ping":
        return {}
    if method == "tools/list":
        return {"tools": [{"name": n, "description": d, "inputSchema": s, "annotations": {
            "readOnlyHint": n == READ, "destructiveHint": False, "openWorldHint": False}} for n, d, s in page.definitions()]}
    if method == "tools/call":
        try:
            result, failed = page.call(params.get("name"), params.get("arguments") or {}), False
        except Refused as error:
            result, failed = {"ok": False, "error": str(error)}, True
        # 書きかけを読まれないよう、別の名前で書いてから置き換える。
        draft = folder / "parts.tmp"
        draft.write_text(json.dumps(page.result(), ensure_ascii=False), encoding="utf-8")
        os.replace(draft, folder / "parts.json")
        if page.finished or page.stopped:
            (folder / DONE).touch()
        return {"content": [{"type": "text", "text": json.dumps(result, ensure_ascii=False)}], "isError": failed}
    return None


def serve(folder):
    page = Page(json.loads((folder / "context.json").read_text(encoding="utf-8")))
    for line in sys.stdin.buffer:
        try:
            message = json.loads(line)
        except ValueError:
            continue
        if not isinstance(message, dict) or "id" not in message:
            continue
        result = answer(page, folder, message)
        reply = {"error": {"code": -32601, "message": "Method not found"}} if result is None else {"result": result}
        sys.stdout.buffer.write(json.dumps({"jsonrpc": "2.0", "id": message["id"], **reply}).encode() + b"\n")
        sys.stdout.buffer.flush()


if __name__ == "__main__":
    serve(Path(sys.argv[1]))
