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
# はい・いいえと、対応の有無の書き方。キーは compare グループの「印の書き方」の表示名。
DONE_MARKS = {"○×": ("○", "×"), "✓": ("✓", "—"), "言葉": ("済み", "未"), None: ("☑", "☐")}
HAS_MARKS = {"○×": ("○", "×"), "✓": ("✓", "—"), "言葉": ("対応", "非対応")}
YES, NO = {"○", "〇", "◯", "✓", "✔", "☑", "はい", "あり", "有", "対応"}, {"×", "✕", "✗", "いいえ", "なし", "無", "非対応", "未対応"}
# カードの配置。public/parts.js の CARD と同じ。
CARD = {"gap": 16, "arrow": 34, "pad": 14, "least": 150}
COMMA = "comma"  # 新しく作る表とカードの、桁区切りの既定
BUNDLE = "cards"  # 1つずつの入力項目（メリットとデメリットなど）を、まとめてカードにするときの data_ref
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


def keeps_numbers(before, after):
    """日本語の言い換えで、数と桁の単位が同じか。"""
    pairs = ((western(before), western(after)), (western(after), western(before)))
    return all(any(near(raw * scale, r * s) for r, s in numbers(b)) for a, b in pairs for raw, scale in number_cells(a))


def char_width(text, size):
    return sum(.62 if ord(c) < 256 or 0xff61 <= ord(c) <= 0xff9f else 1 for c in text) * size


def line_count(text, size, width):
    """折り返した後の行数。"""
    count = 0
    for part in text.split("\n"):
        used, count = 0, count + 1
        for c in part:
            step = char_width(c, size)
            if used and used + step > width:
                used, count = 0, count + 1
            used += step
    return count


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


def _rows(field, value, assets, era):
    """行の入力を、列のキーで引ける形にする。空の行は除く。"""
    rows = [{c["key"]: _shown(c, row.get(c["key"]), assets, era) for c in field["columns"]} for row in value if isinstance(row, dict)]
    return [row for row in rows if any(v is not None for v in row.values())]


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
                         **({"columns": field["columns"], "rows": _rows(field, values[field["key"]], len(assets), era)} if field["type"] == "rows" else {}),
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
        self.table_refs = [r for r, f in self.form.items() if f["type"] == "table" or self.mapped("put_table", f) is not None] if "put_table" in data["tools"] else []
        self.table_refs = [r for r in self.table_refs if self.form[r]["type"] != "rows" or all(len(c) <= self.limits["cell"] for row in self.table_of(r)["rows"] for c in row)]
        self.card_refs = [r for r, f in self.form.items() if self.mapped("put_cards", f) is not None]
        if any(f["key"] in data["tools"].get("put_cards", {}).get("fields", []) for f in self.content()):
            self.card_refs.append(BUNDLE)
        self.card_refs = [r for r in self.card_refs if all(len(c.get("body", "")) <= self.limits["body"] for c in self.cards_of(r))]
        writing = {**data["theme"].get("writing", {}), **{f["key"]: 1 for f in self.form.values() if f["layer"] == "group" and f["key"] in ("tone", "amount")}}
        # 文体、情報量、言葉の決まりがあるときだけ、入力の文章をAIが言い換えられる。数値は変えられない。
        self.rewrites = data["english"] or bool({"tone", "amount", "formality"} & set(writing)) or bool({"useWords", "avoidWords"} & set(data["theme"].get("notation", {})))

    def content(self):
        return [f for f in self.form.values() if f["layer"] == "content"]

    def mapped(self, tool, field):
        """入力項目から部品への写し方。なければ None。"""
        return self.data["tools"].get(tool, {}).get("from", {}).get(field["key"]) if field["layer"] == "content" else None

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
        english_labels = {"labels": {"type": "array", "maxItems": 200, "description": "言い換え。文体、情報量、言葉の決まりに合わせるときだけ使う。from は data_ref のセルの元の言葉、to は言い換えた文。数値は変えない",
                                     "items": obj({"from": text_arg(lim["cell"]), "to": text_arg(lim["cell"])})}} if self.rewrites and not self.data["english"] and self.data["tools"].get("put_table", {}).get("from") else {"labels": {"type": "array", "maxItems": 200, "description": "英語の表記。from は data_ref の見出し、項目、セル、単位、出典の元の言葉、to はその英語。数値だけのセルは書かない。単位の桁も同じにする（万円は 10,000 yen）",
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
            kind = self.data["tools"]["put_table"].get("computed")
            if kind and not self.table_refs:
                own["calculate"] = {"type": "array", "items": {"type": "string"}, "maxItems": lim["columns"], "description": {
                    "product": "数量と単価の列の見出し。掛けた金額の列と合計を、アプリが計算して右端に足す", "sum": "点の列の見出し。行ごとの合計の列を、アプリが計算して右端に足す"}[kind]}
            if kind == "product" and not self.group_value("currency"):
                own["unit"] = text_arg(lim["unit"], "入力にある金額の単位")
            tools.append(("put_table", "表を1つ置く。" + ("中身は data_ref の入力から、アプリがそのまま写す。" if self.table_refs else number_note),
                          obj({**style, **own, **english_labels}, ("emphasis", "source", "total", "labels", "calculate", "unit"))))
        if "put_cards" in self.data["tools"]:
            tools.append(self.cards_tool(sourced))
        if "put_chart" in self.data["tools"]:
            rule = self.data["tools"]["put_chart"]
            style = {**BOX, "kind": {"type": "string", "enum": rule["kind"]}, "title": text_arg(lim["title"]),
                     **({"direction": {"type": "string", "enum": ["vertical", "horizontal"]}} if "bar" in rule["kind"] and "sort" not in rule else {}),
                     "emphasis": {"type": "array", "items": {"type": "string"}, "maxItems": lim["categories"], "description": "強調する項目の名前"},
                     "unit": text_arg(lim["unit"], "入力にある単位"), "source": text_arg(lim["source"], "出典。入力にあるときだけ")}
            names = {"type": "array", "items": {"type": "string"}, "maxItems": lim["series"]}
            options = {key: schema for key, schema in {
                "stack": {"type": "string", "enum": ["value", "share"], "description": "value は実数、share は合計に対する割合。割合はアプリが計算する"} if rule.get("stack") == "bar" else
                         {"type": "boolean", "description": "true は積み上げ、false は重ねる。合計に意味があるときだけ積み上げる"},
                "from_zero": {"type": "boolean", "description": "縦軸を0から始めるか。省くと0から。false は、小さな変化を見せるときだけ"},
                "center": {"type": "string", "enum": ["total", "none"], "description": "中央に合計を出すか。合計はアプリが計算する"},
                "top": {"type": "integer", "description": "上位の何件を出すか。省くと全部。並べ替えはアプリがする"},
                "line_series": {**names, "description": "折れ線にする系列の名前。残りが棒になる"},
                "line_unit": text_arg(lim["unit"], "折れ線の単位。入力にあるときだけ。unit は棒の単位")}.items() if key in rule.get("options", [])}
            style.update(options)
            own = {"data_ref": {"type": "string", "enum": self.chart_refs}} if self.chart_refs else {
                "categories": {"type": "array", "items": text_arg(lim["label"]), "minItems": 1, "maxItems": lim["categories"]},
                "series": {"type": "array", "minItems": 1, "maxItems": lim["series"], "items": obj({"name": text_arg(lim["label"]), "values": {
                    "type": "array", "items": {"type": ["number", "null"]}, "maxItems": lim["categories"]}})}, **sourced}
            tools.append(("put_chart", "グラフを1つ置く。" + ("数値は data_ref の入力から、アプリがそのまま写す。" if self.chart_refs else number_note + "値がないところは null。"),
                          obj({**style, **own, **english_labels}, ("direction", "emphasis", "unit", "source", "labels", *options))))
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
                lost = ref not in self.used and any(not self.on_page(field, w, page) for w in field["words"])
                if self.mapped("put_cards", field) and not field["words"]:
                    lost = ref not in self.used  # 数値が主役の行は、部品で使ったかを見る
                elif field["key"] in self.data["tools"].get("put_cards", {}).get("fields", []) and field["layer"] == "content" and BUNDLE not in self.used:
                    lost = not self.on_page(field, field["shown"], page)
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
        lines = sum(max(1, math.ceil(char_width(line, size) / room)) for line in args["text"].split("\n"))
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
        box, asset = self.box(args, free=self.data["tools"].get("put_asset", {}).get("bleed", False)), self.data["assets"][args["asset"] - 1]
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
            raise Refused(f"表、グラフ、カードは、合わせて1ページに{self.limits['perPage']}個までです")
        box = self.box(args)
        if self.data["english"]:
            data = {**(data if kind == "cards" else self.translate(kind, data, args.get("labels", []))), "lang": "en"}
        elif args.get("labels"):
            data = self.translate(kind, data, args["labels"])
        if kind != "chart" and not self.data["theme"].get("notation", {}).get("digits"):
            data = {**data, "digits": COMMA}  # テーマに設定がないとき。テーマであとから選んだ設定は、これより優先する
        if kind == "table":
            need = self.table_height(data, box["w"])
        elif kind == "cards":
            need, most = self.cards_height(data, box["w"])
            if box["h"] > most * 1.4 and box["h"] > most + 30 and ("wide", args["title"]) not in self.tight:
                self.tight.add(("wide", args["title"]))
                raise Refused(f"h: 中身に対して枠が高すぎ、大きな空白ができます。{need} から {math.ceil(most * 1.25)} くらいにし、余りはほかの部品に使うか、余白として残してください")
        else:
            need = self.chart_height(data, box["w"])
        key = json.dumps(data, ensure_ascii=False)
        if need > box["h"] and key not in self.tight:
            self.tight.add(key)
            more = "か、columns で列を増やす" if kind == "cards" and "columns" not in self.data["tools"]["put_cards"] else ""
            raise Refused(f"h: {need} 以上の高さが必要です。枠を広げる{more}か、ほかの部品の場所を空けてください")
        self.watch(args["title"])
        self.parts.append({"type": "part", "part": kind, **box, "data": data})
        if "data_ref" in args:
            self.used.add(args["data_ref"])
        return {"height": need}

    def notes_height(self, data):
        sizes = self.data["sizes"]
        return (sizes["h4"] * 1.4 + 6) * bool(data["title"]) + (sizes["h5"] * 1.4 + 6) * bool(data["source"])

    def table_height(self, data, width):
        """表に必要な高さの目安。列の幅は、public/parts.js の columnWidths と同じ考え方で決める。"""
        size, extra = self.data["sizes"]["h4"], 18
        columns = [[c["label"], *(r[j] for r in data["rows"])] for j, c in enumerate(data["columns"])]
        if data.get("computed"):
            columns.append(["合計（" + data["computed"]["unit"] + "）", *["1,000,000"] * len(data["rows"])])
        number = lambda cells: any(cell_number(c) is not None for c in cells[1:]) and all(blank(c) or cell_number(c) is not None for c in cells[1:])
        want = [max(size * 2, min(size * 24, max(char_width(t, size) for c in cells for t in c.split("\n")))) + extra for cells in columns]
        least = [w if number(cells) else min(w, size * 4 + extra) for w, cells in zip(want, columns)]
        if sum(want) <= width:
            widths = [w * width / sum(want) for w in want]
        elif sum(least) <= width:
            widths = [low + (width - sum(least)) * (w - low) / (sum(want) - sum(least)) for w, low in zip(want, least)]
        else:
            widths = [w * width / sum(least) for w in least]
        lines = [max(line_count(cells[i], size, w - extra + 1) for cells, w in zip(columns, widths)) for i in range(len(data["rows"]) + 1)]
        total = any(c.get("total") for c in data["columns"]) or data.get("computed", {}).get("total", False)
        line = size * self.data["lineHeight"]
        return math.ceil(sum(n * line + 13 for n in lines) + (line + 14) * total + self.notes_height(data))

    def chart_height(self, data, width):
        """グラフに必要な高さの目安。数は public/charts.js に合わせる。"""
        small, big = (self.data["sizes"][k] * 1.4 for k in ("h5", "h4"))
        count = min(len(data["categories"]), data.get("top", len(data["categories"])))
        if data["kind"] in ("pie", "donut"):
            rows = count * (big + 8)
            body = max(140, rows) if width >= 420 else 156 + rows
        elif data.get("sort") or data.get("stack") and data["direction"] == "horizontal":
            body = count * (small + 8) + small + 4
        elif data["kind"] == "bar" and not data.get("stack"):
            return 160
        else:
            body = 80 + small * 3
        return max(160, math.ceil(body + self.notes_height(data) + (small + 4) * bool(data["unit"]) + (small + 6) * (len(data["series"]) > 1)))

    def cards_height(self, data, width):
        """カードに必要な高さと、画像をいちばん大きくしたときの高さ。数は public/parts.js の cardLayout と photoHeight に合わせる。"""
        sizes, count = self.data["sizes"], len(data["cards"])
        gap = CARD["arrow"] if data.get("arrow") else CARD["gap"]
        each = lambda n: (width - gap * (n - 1)) / n
        columns = data.get("columns") or (count if count <= 3 else 2 if count == 4 else 3)
        while "columns" not in data and columns > 1 and each(columns) < CARD["least"]:
            columns -= 1
        columns = min(columns, count)
        inner, size = max(sizes["h4"], each(columns) - CARD["pad"] * 2), sizes["h4"]

        def height(card, photo):
            side = data.get("photo") == "side" and "image" in card
            small = min(120, inner * .35) if side else 0
            room = max(size, inner - (small + 14 if side else 0))
            marker = sizes["h5"] * 1.3 + 18 if data.get("numbered") else 0
            out = [line_count(card.get("head", ""), size, max(size, room - marker)) * size * 1.4] if card.get("head") or marker else []
            out += [line_count(card["value"] + card.get("unit", "")[:4], sizes["h1"], room) * sizes["h1"] * 1.2] if card.get("value") else []
            out += [line_count(card["body"], size, room) * size * self.data["lineHeight"]] if card.get("body") else []
            words = sum(out) + 4 * max(0, len(out) - 1)
            return CARD["pad"] * 2 + (max(words, small) if side else words + (photo + 8 if "image" in card else 0))

        def total(photo):
            heights = [height(c, photo) for c in data["cards"]]
            rows = math.ceil(count / columns)
            return math.ceil((max(heights) * rows if columns > 1 else sum(heights)) + gap * (rows - 1) + self.notes_height(data))
        return total(min(inner * .66, 190)), total(max(min(inner * .66, 190), inner * .9))

    def translate(self, kind, data, labels):
        """表とグラフの言葉だけを英語にする。数値は、アプリが写したまま変えない。"""
        table = kind == "table"
        same = same_numbers if self.data["english"] else keeps_numbers
        heads = [*(c["label"] for c in data["columns"]), data.get("computed", {}).get("unit", "")] if table else [*data["categories"], *(s["name"] for s in data["series"]), data["unit"], data.get("lineUnit", "")]
        cells = [c for row in data["rows"] for c in row] if table else []
        words = {}
        for i, pair in enumerate(labels):
            before, after = pair["from"], pair["to"].strip()
            if before not in [*heads, *cells, data["source"]] or not before.strip():
                raise Refused(f"labels[{i}].from: 「{before}」がありません。元の言葉をそのまま書いてください")
            limit = self.limits["unit"] if not table and before in (data["unit"], data.get("lineUnit")) else self.limits["label"] if before in heads else self.limits["cell"]
            if not after or len(after) > limit:
                raise Refused(f"labels[{i}].to: 1文字から{limit}文字までにしてください")
            if cell_number(before) is not None or not same(before, after):
                raise Refused(f"labels[{i}]: 「{before}」と「{after}」で、数値か桁の単位が違います。同じ数値にしてください")
            words[before] = after
        left = [h for h in dict.fromkeys(heads) if re.search(r"[ぁ-んァ-ヶ一-龠]", h) and h not in words] if table and self.data["english"] else []
        if left and ("labels", *left) not in self.tight:
            self.tight.add(("labels", *left))
            raise Refused(f"labels: {'、'.join(f'「{h}」' for h in left)} の英語がありません。from に元の言葉をそのまま、to に英語を書いてください。英語の表記がない固有名詞だけなら、そのままもう一度置いてください")
        to = lambda text: words.get(text, text)
        if table:
            return {**data, "source": to(data["source"]), "columns": [{**c, "label": to(c["label"])} for c in data["columns"]],
                    "rows": [[to(c) for c in row] for row in data["rows"]],
                    **({"computed": {**data["computed"], "unit": to(data["computed"]["unit"])}} if "computed" in data else {})}
        return {**data, "unit": to(data["unit"]), **({"lineUnit": to(data["lineUnit"])} if "lineUnit" in data else {}), "source": to(data["source"]), "categories": [to(c) for c in data["categories"]],
                "series": [{**s, "name": to(s["name"])} for s in data["series"]]}

    def check_numbers(self, values, args, unit="", other=""):
        allowed = [n for ref in args["sources"] for n in self.sources.get(ref, [])]
        for value in values:
            if not has_number(value, allowed, unit) and not (other and has_number(value, allowed, other)):
                raise Refused(f"{value:g} は {'、'.join(args['sources'])} にありません。数値と単位（万、億など）を入力と同じにし、なければ report_missing で知らせてください")

    def table_of(self, ref):
        """入力をそのまま写した表。calculate は、アプリが計算に使う列の見出し。"""
        field, rule = self.form[ref], self.mapped("put_table", self.form[ref]) or {}
        style = self.group_value("marks")
        if field["type"] != "rows":
            columns, rows = field["shown"]["columns"], field["shown"]["rows"]
            if self.data["tools"]["put_table"].get("marks") and style:
                yes, no = HAS_MARKS[style]
                rows = [[row[0], *(yes if c.strip() in YES else no if c.strip() in NO else c for c in row[1:])] for row in rows]
            return {"columns": columns, "rows": rows, "calculate": columns[1:] if rule.get("calculate") == "rest" else []}
        listed = {c["key"]: c for c in field["columns"]}
        keys = [k for k in rule.get("order", listed) if listed[k]["type"] == "boolean" or any(row[k] is not None for row in field["rows"])]
        money = "・".join(v for v in (self.group_value("currency"), self.group_value("tax")) if v)
        label = lambda k: listed[k]["label"] + (f"（{money}）" if money and k == "unitPrice" else "")
        yes, no = DONE_MARKS[style]
        cell = lambda row, k: ("" if row[k] is None and style else yes if row[k] == "はい" else no) if listed[k]["type"] == "boolean" else row[k] or ""
        return {"columns": [label(k) for k in keys], "rows": [[cell(row, k) for k in keys] for row in field["rows"]],
                "calculate": [label(k) for k in rule.get("calculate", []) if k in keys], "lacks": [listed[k]["label"] for k in rule.get("calculate", []) if k not in keys]}

    def computed(self, args, columns, rows, names, lacks):
        """アプリが計算する列の指定。計算できないときは、理由を利用者に知らせる。"""
        kind = self.data["tools"]["put_table"].get("computed")
        mapped = "data_ref" in args
        shows = self.content_value("showTotal") is not False
        if not kind or not names or (kind == "sum" and not shows):
            return {}
        what = "金額と合計" if kind == "product" else "行ごとの合計"
        used = self.named(names, columns, "calculate")
        bad = next((f"「{columns[j]}」の{i + 1}行目が数値ではないため" for j in used for i, r in enumerate(rows) if not blank(r[j]) and cell_number(r[j]) is None), None)
        if lacks or (kind == "product" and len(used) < 2):
            bad = f"{'、'.join(lacks) or '数量か単価'}の入力がないため"
        if bad and not mapped:
            raise Refused(f"calculate: {bad}、計算できません")
        if bad:
            self.note_missing(what, bad, "計算する列を省きました")
            return {}
        gaps = [i + 1 for i, r in enumerate(rows) if kind == "product" and any(blank(r[j]) for j in used)]
        if gaps:
            self.note_missing(f"{'、'.join(map(str, gaps))}行目の数量か単価", "金額を計算できないため", "金額を「—」にし、合計には入れていません")
        unit = re.search(r"[（(]([^（）()]*)[）)]\s*$", columns[used[-1]]) if kind == "product" else None
        unit = unit[1] if unit else self.quoted(args.get("unit", ""), "unit") if kind == "product" else ""
        return {"computed": {"type": kind, "columns": used, "total": kind == "product" and shows, "unit": unit}}

    def note_missing(self, what, reason, handling):
        note = {"what": what, "reason": reason, "handling": handling}
        if note not in self.missing:
            self.missing.append(note)

    def put_table(self, args):
        names, lacks = args.get("calculate", []), []
        if "data_ref" in args:
            table = self.table_of(args["data_ref"])
            columns, rows, names, lacks = table["columns"], table["rows"], table["calculate"], table.get("lacks", [])
            total = [t for t in self.content_value("totalColumns") or [] if t in columns]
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
        return self.add_part("table", args, {"title": args["title"], "source": self.group_value("source") or self.quoted(args.get("source", ""), "source"),
                                             "columns": [{"label": c, **({"total": True} if j in totals else {})} for j, c in enumerate(columns)],
                                             "rows": rows, "emphasis": emphasis, **self.computed(args, columns, rows, names, lacks)})

    def cards_tool(self, sourced):
        lim, rule, count = self.limits, self.data["tools"]["put_cards"], len(self.data["assets"])
        style = {**BOX, "title": text_arg(lim["title"], "カードの上の見出し。要らなければ空"),
                 "emphasis": {"type": "array", "items": {"type": "string"}, "maxItems": lim["cards"], "description": "強調するカードの見出し"},
                 "source": text_arg(lim["source"], "出典。入力にあるときだけ")}
        if "columns" not in rule:
            style["columns"] = {"type": "integer", "enum": [1, 2, 3, 4], "description": "列の数。省くと、枚数と幅から決まる"}
        for key, text in (("numbered", "番号を付ける"), ("arrow", "次のカードへの矢印を付ける")):
            if key not in rule:
                style[key] = {"type": "boolean", "description": text}
        refs = {"data_ref": {"type": "string", "enum": self.card_refs, "description": "。".join(
            f"{r} は{'、'.join(f['label'] for f in self.content() if f['key'] in rule['fields']) if r == BUNDLE else self.form[r]['label']}" for r in self.card_refs)}} if self.card_refs else {}
        card = {"head": text_arg(lim["head"]), "body": text_arg(lim["body"]), "value": text_arg(lim["label"], "大きく見せる数値。数字だけ"), "unit": text_arg(lim["label"]),
                **({"asset": {"type": "integer", "enum": list(range(1, count + 1)), "description": "載せる画像の番号"}} if count else {})}
        own = {"cards": {"type": "array", "minItems": 1, "maxItems": lim["cards"], "items": obj(card, tuple(card))}, **sourced}
        words = {"words": {"type": "array", "maxItems": lim["cards"], "description": "data_ref の文章の" + (
            "英訳。head、body、unit を英語で書く。数値と桁の単位は同じにする" if self.data["english"] else "言い換え。文体、情報量、言葉の決まりに合わせるときだけ使う。数値は変えず、省かない") + "。card は1から数えた番号",
            "items": obj({"card": {"type": "integer"}, **{k: card[k] for k in (("head", "body", "unit") if self.data["english"] else ("body",))}}, ("head", "body", "unit"))}} if self.card_refs and self.rewrites else {}
        text = "カードを並べて置く。格子、高さ、数字の大きさはアプリが決める。" + (
            "中身は data_ref の入力から、アプリがそのまま写す。入力にない内容を足すときだけ、data_ref の代わりに cards と sources を使う。" if refs else "")
        return "put_cards", text + "入力にない数値は置けない。", obj({**style, **refs, **own, **words}, tuple({**style, **refs, **own, **words}.keys() - {*BOX, "title", *(() if refs else own)}))

    def cards_of(self, ref):
        """入力をそのまま写したカード。"""
        photos = self.group_value("showPhotos") != "いいえ"
        if ref == BUNDLE:
            keys = self.data["tools"]["put_cards"]["fields"]
            return [{"head": f["label"], "body": f["shown"]} for k in keys for f in self.content() if f["key"] == k]
        field, rule = self.form[ref], self.mapped("put_cards", self.form[ref])
        labels = {c["key"]: c["label"] for c in field["columns"]}
        if "pivot" in rule:
            out = []
            for key, image in zip(rule["pivot"], rule["images"]):
                card = {"head": labels[key], "body": "\n".join(": ".join(filter(None, (row[rule["label"]], row[key] or "—"))) for row in field["rows"])}
                photo = next((f["shown"]["asset"] for f in self.content() if f["key"] == image), None)
                out.append({**card, **({"image": photo} if photo and photos else {})})
            return out
        out, money = [], self.group_value("unit") if rule.get("groupUnit") else ""
        for row in field["rows"]:
            get = lambda key: row.get(rule.get(key)) or ""
            value, unit = get("value"), "／".join(v for v in (money, get("unit")) if v)
            body = [(labels[k] + ": " if rule.get("labels") else "") + row[k] for k in rule.get("body", []) if row[k]]
            if value and (cell_number(value) is None or len(unit) > self.limits["label"]):  # 数値として描けないものは、文章として残す
                body, value, unit = [value + unit, *body], "", ""
            card = {"head": get("head"), "value": value, "unit": unit if value else "", "body": "\n".join(body)}
            if unit and not value:
                card["body"] = "\n".join(filter(None, [card["body"], unit]))
            photo = row.get(rule.get("image"))
            out.append({**{k: v for k, v in card.items() if v}, **({"image": photo["asset"]} if photo and photos else {})})
        return [c for c in out if c]

    def put_cards(self, args):
        rule, ref = self.data["tools"]["put_cards"], args.get("data_ref")
        if (ref is None) == ("cards" not in args):
            raise Refused("data_ref か cards の、どちらか1つを指定してください" if self.card_refs else "cards: 必要です")
        if ref is None:
            left = [r for r in self.card_refs if r not in self.used]
            if left and (left[0], "free") not in self.tight:
                self.tight.add((left[0], "free"))
                raise Refused(f"cards: フォームの入力は、書き写さずに data_ref で置いてください（{'、'.join(left)}）")
            if not args.get("sources"):
                raise Refused("sources: 中身の出どころの番号が必要です")
            cards = self.free_cards(args)
        else:
            cards = self.reworded(self.cards_of(ref), args, (self.mapped("put_cards", self.form[ref]) or {}) if ref != BUNDLE else {})
            if not cards:
                raise Refused("data_ref: カードにできる中身がありません。写真を出さない設定なら、ほかの入力で構成してください")
        used = [c["image"] for c in cards if "image" in c]
        for i, card in enumerate(cards):
            if card.get("image") in self.placed or card.get("image") in used[:sum("image" in c for c in cards[:i])]:
                card.pop("image", None)  # 同じ画像は1回だけ載せる
        cards = [c for c in cards if c]
        if not cards:
            raise Refused("画像はもう置いてあります")
        heads = [c.get("head", "") for c in (self.cards_of(ref) if ref else cards)]
        marked = self.content_value(rule["emphasis"]) if rule.get("emphasis") not in (None, "last") else None
        wanted = [h for h in heads if marked and h and squeeze(h) == squeeze(marked)]
        emphasis = [len(cards) - 1] if rule.get("emphasis") == "last" and ref else self.named(wanted or args.get("emphasis", []), heads, "emphasis")
        fixed = rule.get("columns")
        columns = int(self.content_value(fixed) or 0) if isinstance(fixed, str) else fixed or args.get("columns")
        place = {"下": "top", "上": "bottom", "横": "side"}.get(self.group_value("captionPosition"), rule.get("photo") or ("side" if len(cards) == 1 and cards[0].keys() > {"image", "body"} else None))
        source = self.group_value("source") or self.group_value("credit")
        if source and self.data["english"] and args.get("source") and same_numbers(source, args["source"]):
            source = args["source"].strip()
        data = {"title": args["title"], "source": source or self.quoted(args.get("source", ""), "source"), "cards": cards, "emphasis": [i for i in emphasis if i < len(cards)],
                **({"columns": columns} if columns else {}), **({"photo": place} if place else {}), **({"fit": "cover"} if self.group_value("fit") == "枠いっぱい" else {}),
                **{k: True for k in ("numbered", "arrow") if rule.get(k, args.get(k))}}
        answer = self.add_part("cards", args, data)
        self.placed |= {c["image"] for c in cards if "image" in c}
        return answer

    def free_cards(self, args):
        out = []
        for i, card in enumerate(args["cards"]):
            value, unit = card.get("value", "").strip(), card.get("unit", "").strip()
            number = cell_number(value)
            if value and (number is None or abs(number) > self.limits["value"]):
                raise Refused(f"cards[{i}].value: 数字だけにし、単位は unit に分けてください")
            if value and self.data["english"]:
                found = [raw * scale for raw, scale in number_cells(english(f"{value} {unit}"))]
                if not all(has_number(v, self.all_numbers) for v in found):
                    raise Refused(f"cards[{i}].value: {value} {unit} は入力にありません")
            elif value:
                self.check_numbers([number], args, unit)
                self.quoted(unit, f"cards[{i}].unit")
            self.watch(card.get("head", ""), card.get("body", ""))
            kept = {k: card[k].strip() for k in ("head", "value", "unit", "body") if card.get(k, "").strip()}
            out.append({**kept, **({"image": card["asset"]} if "asset" in card else {})})
        if not all(out):
            raise Refused("cards: 中身のないカードがあります")
        photo = next((a for a in out if "image" in a and self.data["assets"][a["image"] - 1]["kind"] != "画像"), None)
        if photo:
            raise Refused("cards: カードに載せられるのは画像だけです。手描き、表、グラフは put_asset で置いてください")
        return out

    def reworded(self, cards, args, rule):
        """入力の文章の英訳か言い換え。数値は変えさせない。"""
        cards = [dict(c) for c in cards]
        for i, word in enumerate(args.get("words", [])):
            if not 1 <= word["card"] <= len(cards):
                raise Refused(f"words[{i}].card: 1から{len(cards)}までにしてください")
            card = cards[word["card"] - 1]
            if rule.get("verbatim") and not self.data["english"]:
                raise Refused("words: 利用者やお客様の言葉は、言い換えずにそのまま載せてください")
            for key in ("head", "body", "unit"):
                if not word.get(key, "").strip():
                    continue
                if key not in card:
                    raise Refused(f"words[{i}].{key}: 元の入力にない項目です")
                if not (same_numbers if self.data["english"] else keeps_numbers)(card[key], word[key]):
                    raise Refused(f"words[{i}].{key}: 「{card[key][:60]}」と、数値か桁の単位が違います。同じ数値にし、省かないでください")
                self.watch(word[key])
                card[key] = word[key].strip()
        left = [str(i) for i, c in enumerate(cards, 1) if re.search(r"[ぁ-んァ-ヶ]", c.get("head", "") + c.get("body", "") + c.get("unit", ""))]
        if self.data["english"] and left and ("english", args["data_ref"]) not in self.tight:
            self.tight.add(("english", args["data_ref"]))
            raise Refused(f"words: {'、'.join(left)}枚目が日本語のままです。words に英訳を書いてください。英語の表記がない固有名詞だけなら、そのままもう一度置いてください")
        return cards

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
            self.check_numbers(values, args, unit, args.get("line_unit", ""))
        series, options = self.chart_options(args, categories, series)
        marked = [c for c in self.content_value("emphasis") or [] if c in categories]
        show = next((f["raw"] for f in self.form.values() if f["layer"] == "group" and f["key"] == "showValues"), True)
        return self.add_part("chart", args, {"kind": args["kind"], "direction": options.pop("direction", None) or self.content_value("direction") or args.get("direction", "vertical"),
                                      "title": args["title"], "unit": unit, "source": self.group_value("source") or self.quoted(args.get("source", ""), "source"),
                                      "showValues": show, "categories": categories, "series": series,
                                      "emphasis": self.named(marked or args.get("emphasis", []), categories, "emphasis"), **options})

    def chart_options(self, args, categories, series):
        """種類ごとの設定。フォームの値を先に使う。描けない数値は、理由を付けて断る。"""
        kind, allowed, out = args["kind"], self.data["tools"]["put_chart"].get("options", []), {}
        values = [v for s in series for v in s["values"] if v is not None]
        instead = "。report_missing で利用者に知らせ、グラフなしで構成してください"
        if kind in ("pie", "donut"):
            if len(series) > 1:
                self.note_missing("、".join(s["name"] for s in series[1:]), "円は1つの系列だけを描くため", f"「{series[0]['name']}」だけを使いました")
                series = series[:1]
                values = [v for v in series[0]["values"] if v is not None]
            if any(v < 0 for v in values) or not any(v > 0 for v in values):
                raise Refused(f"負の値か、0だけの数値は、円にできません{instead}")
        if "center" in allowed:
            out["center"] = self.content_value("center") or args.get("center", "total")
        if "from_zero" in allowed and (self.content_value("fromZero") is False or self.content_value("fromZero") is None and args.get("from_zero") is False):
            out["fromZero"] = False
        if "stack" in allowed:
            bar, mode = kind == "bar", self.content_value("mode")
            stack = mode or args.get("stack", "value") if bar else "value" if mode == "stack" or mode is None and args.get("stack") else None
            if stack and (stack == "share" or not bar) and any(v < 0 for v in values):
                raise Refused(f"負の値があるので、{'割合にできません' if bar else '面を積み上げられません'}" + (instead if mode else "。stack を変えてください"))
            out.update({"stack": stack} if stack else {})
        if "line_series" in allowed:
            names = [s["name"] for s in series]
            if len(series) < 2:
                raise Refused(f"棒と折れ線には、系列が2つ以上要ります{instead}")
            chosen = [n for n in self.content_value("lineSeries") or [] if n in names]
            lines = self.named(chosen or args.get("line_series", []), names, "line_series")
            if not lines or len(lines) == len(names):
                if len(chosen) == len(names):
                    raise Refused(f"すべての系列が折れ線に指定されています{instead}")
                raise Refused(f"line_series: 折れ線にする系列を、{'、'.join(names)} から選んでください。棒も1つ以上残します")
            out.update(lineSeries=lines, lineUnit=self.content_value("lineUnit") or self.quoted(args.get("line_unit", ""), "line_unit"))
        if "top" in allowed:
            top = self.content_value("top")
            top = cell_number(top) if top else args.get("top")
            if top is not None and (not float(top).is_integer() or top < 1):
                if self.content_value("top"):
                    self.note_missing("上から何件", "1以上の整数ではないため", "すべての項目を出しました")
                    top = None
                else:
                    raise Refused("top: 1以上の整数にしてください")
            out.update(sort="desc", direction="horizontal", **({"top": int(top)} if top and top < len(categories) else {}))
        return series, out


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
