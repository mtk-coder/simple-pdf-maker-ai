"""Tools that let the signed-in Codex CLI assemble one page (docs/05-slide-types.md).

ai.py imports `context` to prepare the data. Codex starts this file as an MCP server over stdio with
one temporary folder; it only reads context.json (and the setting list shipped with the app) and writes
parts.json there. No network, no commands.
"""
import datetime, json, math, os, re, sys, unicodedata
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
ICON = 52  # 絵記号の大きさ。public/parts.js の ICON と同じ
CARD = {"gap": 16, "arrow": 34, "pad": 14, "least": 150}
PERIODS = {"日": "day", "週": "week", "月": "month", "四半期": "quarter", "年": "year"}
DIRECTIONS = {"横": "horizontal", "縦": "vertical"}
COMMA = "comma"  # 新しく作る表とカードの、桁区切りの既定
BUNDLE = "cards"  # 1つずつの入力項目（メリットとデメリットなど）を、まとめてカードにするときの data_ref
SCENES = ("flow", "timeline", "frame", "relation")  # 高さの範囲を見積もる図
FRAME = {"pad": 12, "gap": 10}  # 枠の図の区画。public/frames.js と同じ
FLOW = {"pad": 12, "gap": 36}  # 流れ図の箱。public/flows.js と同じ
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


def overlaps(a, b, slack=3):
    """2つの枠が重なるか。端が触れるくらいは数えない。"""
    return all(a[p] + a[s] > b[p] + slack and b[p] + b[s] > a[p] + slack for p, s in ("xw", "yh"))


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


def date_parts(value):
    """年、年月、年月日、年のない --04-01 を、(年, 月, 日) に分ける。ない日付や、ありえない日付は None。"""
    m = re.fullmatch(r"(\d{4}|-)(?:-(\d\d)(?:-(\d\d))?)?", value or "")
    if not m or (m[1] == "-" and not m[2]):
        return None
    year, month, day = (int(v) if v and v != "-" else None for v in m.groups())
    try:
        datetime.date(year or 2000, month or 1, day or 1)
    except ValueError:
        return None
    return year, month, day


def period_end(value):
    """その日付が指す期間の、終わりの順番。年月なら月の終わり。"""
    year, month, day = date_parts(value)
    return year or 0, month or 12, day or 31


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


def fold(text, size, width):
    """流れ図と時間軸の折り返し。public/flows.js の fold と同じ。"""
    lines = []
    for part in text.split("\n"):
        tokens = []
        for t in re.findall(r"[A-Za-z0-9][\w.,:%'’/+-]*|\s+|.", part, re.S | re.A):
            if tokens and (re.fullmatch(r"[、。，．,.）」』】〕）)\]！？!?ー…・ぁぃぅぇぉっゃゅょァィゥェォッャュョ%％々]", t) or re.fullmatch(r"[（「『【〔(［]", tokens[-1])):
                tokens[-1] += t
            else:
                tokens.append(t)
        line = ""
        for t in tokens:
            if line and char_width(line + t.rstrip(), size) > width:
                lines.append(line)
                line, t = "", t.lstrip()
            for c in t if char_width(t, size) > width else [t]:
                if line and char_width(line + c, size) > width and c != t:
                    lines.append(line)
                    line = ""
                line += c
        lines.append(line)
    return lines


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


def note_text(note):
    """指示の言葉。文章の指示の本文か、ペンの絵と図形の指示に付けた説明。"""
    return next((note[k] for k in ("text", "description") if isinstance(note.get(k), str)), None)


def check_edits(blocks, notes, edits, in_english=False):
    """範囲指定で、部品の中身の変更を確かめる。指示にない数値に変えるもの、指示なしに数値か行を消すものは使わない。"""
    texts = [t for t in map(note_text, notes) if t]
    told = [n for t in texts for n in numbers(t) + numbers(western(t))]
    erase = re.search(r"消|削|外し|外す|除|減ら|なく|無く|不要|省|カット|空に|空欄|delete|remove", " ".join(texts), re.I)
    targets = {b["number"]: {f["key"]: f for f in b["fields"]} for b in blocks if b.get("target") and isinstance(b.get("fields"), list)}
    good, bad = [], []
    for e in edits:
        fields, op, key = targets.get(e["target"]), e["op"], e["key"]
        if fields is None:
            continue
        # 足した行は、同じ欄の見出しと単位を、今ある行から読む。
        field = fields.get(key) or {"label": fields.get("r0." + key.partition(".")[2], {"label": key})["label"], "value": ""}
        reason = None
        if op == "remove" and not erase:
            reason = "消す指示がないため"
        elif op == "set":
            old, new = str(field["value"]), english(e["value"]) if in_english else e["value"]
            row = key.split(".")[0]
            first = next((str(f["value"]) for k, f in fields.items() if k.startswith(row + ".")), "")
            # カードの単位は、同じ返答で直していれば新しいほうを使う。
            renamed = next((x["value"] for x in edits if x["target"] == e["target"] and x["key"] == row + ".unit" and x["op"] == "set"), "")
            units = [u for u in (renamed, *(str(fields[k]["value"]) for k in ("head.unit", "head.lineUnit") if k in fields), str(fields.get(row + ".unit", {}).get("value", "")), label_unit(field["label"]), label_unit(first)) if u] or [""]
            value, before = cell_number(new), number_cells(western(old))
            if value is not None:
                lost = [] if any(near(value, r * s) for r, s in before) or any(has_number(value, told, u) for u in units) else [new]
            else:
                lost = unverified(western(new), told + numbers(western(old)), in_english)
            after = numbers(western(new))
            same = lambda n, group: any(near(n[0] * n[1], r * s) for r, s in group)
            gone = [n for n in before if not same(n, after) and not any(near(n[0], r) for r, _ in told)]
            added = [n for n in number_cells(western(new)) if not same(n, before)]
            if lost:
                reason = f"{'、'.join(lost[:3])} は指示にないため。計算が要る数値は、結果の数値を指示に書いてください"
            elif len(gone) > len(added) and not erase:
                reason = f"指示なしに数値（{gone[0][0]:g}）が消えるため"
        if reason:
            bad.append({"what": f"{field['label']}の{'削除' if op == 'remove' else '変更'}" + (f"（「{e['value'][:40]}」）" if op == "set" else ""), "reason": reason, "handling": "この変更は使わず、元のままにしました"})
        else:
            good.append(e)
    return good, bad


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
    typed = bool(request.get("slideType"))
    kind = find_type(definitions, request["slideType"]) if typed else definitions["untyped"]
    if not kind:
        raise ValueError("unknown slide type")
    # 種類を選ばないページには、フォームがない。
    group = next(g for g in definitions["groups"] if g["id"] == kind["group"]) if typed else {"label": "", "fields": []}
    given = request.get("input") if isinstance(request.get("input"), dict) else {}
    assets = [b for b in request["blocks"] if b.get("type") == "asset"]
    layers, form, empty = {}, {}, []
    theme = dict(request["design"].get("theme") or {})
    in_english = theme.get("writing", {}).get("language") == "英語"
    era = None if in_english else theme.get("notation", {}).get("era")
    for layer, label, fields in (("common", "共通", definitions["common"] if typed else []), ("group", group["label"] + "の設定", group["fields"]),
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
             **{f"n{i}": note_text(n) for i, n in enumerate(request["notes"], 1) if note_text(n) is not None},
             **{f"b{i}": b.get("text") or json.dumps(b["data"], ensure_ascii=False)
                for i, b in enumerate(request["blocks"], 1) if b.get("text") or b.get("data")}}
    design = request["design"]
    # ページごとの設定に値がある項目は、テーマより優先する。
    overridden = [f["theme"] for layer, fields in (("group", group["fields"]), ("content", fields_of(definitions, kind)))
                  for f in fields if "theme" in f and f["key"] in layers[layer] and f["theme"] in theme.get("writing", {})]
    if overridden:
        theme["overridden"] = overridden
    return {
        "type": kind["id"] if typed else None, "tools": kind.get("tools", {}), "width": request["width"], "height": request["height"],
        "sizes": {k: v["size"] for k, v in design["levels"].items()}, "lineHeight": design["lineHeight"],
        "form": form, "texts": texts, "theme": theme, "english": in_english, "era": era, "contentArea": design.get("contentArea"), "headingInset": design.get("headingInset", 0),
        "highlight": "highlight" in design.get("colors", {}), "common": [str(t) for t in [request.get("documentTitle", ""), *request["outline"]]],
        "assets": [{"ratio": b.get("ratio") or b["w"] / max(1, b["h"]), "kind": b.get("kind"), **({"form": b["form"]} if b.get("form") else {}),
                    **({"hand": {**{k: b[k] for k in "xywh"}, "keep": b.get("keep") is True, "over": b.get("over") is True}} if b.get("hand") is True else {})} for b in assets],
        "noteCount": len(request["notes"]), "arrows": any(n.get("description") for n in request["notes"]),
        "origins": {kind: [f"b{i}" for i, b in enumerate(request["blocks"], 1) if b.get("type") == kind] for kind in ("text", "shape")},
        "limits": definitions["partLimits"], "frames": definitions["frames"],
        # アプリに同梱した絵記号の番号と呼び名。使う種類だけに渡す。
        "icons": {o["id"]: o["label"] for f in kind["fields"] for c in f.get("columns", []) if c["key"] == "icon" for o in c["options"]} if kind.get("tools", {}).get("put_cards", {}).get("icons") else {},
        "answer": {"theme": {"template": design.get("template"), "levels": {k: v["size"] for k, v in design["levels"].items()},
                             "lineHeight": design["lineHeight"], **theme},
                   **({"common": layers["common"], "group": {"id": group["id"], "label": group["label"], "values": layers["group"]},
                       "content": {"id": kind["id"], "label": kind["label"], "values": layers["content"]}, "empty": empty} if typed else {})},
    }


# ---- ツール ----
def obj(properties, optional=()):
    return {"type": "object", "additionalProperties": False, "properties": properties,
            "required": [k for k in properties if k not in optional]}


def text_arg(limit, description=""):
    return {"type": "string", "maxLength": limit, **({"description": description} if description else {})}


def _settings():
    found = json.loads((Path(__file__).resolve().parent / "public" / "block-settings.json").read_text(encoding="utf-8"))
    fields = {f["key"]: f for f in found["settings"]}
    return {key: fields[key] for key in found["ai"]}


SETTINGS = _settings()  # AIが指示に応じて変えられる、ブロックごとの設定。一覧は public/block-settings.json にある


def style_arg(*kinds):
    """ブロックごとの設定を変える引数。その種類のブロックで使える項目だけを見せる。"""
    out = {}
    for key, f in SETTINGS.items():
        if not set(kinds) & set(f["types"]):
            continue
        if f["kind"] == "flag":
            out[key] = {"type": "boolean", "description": f["label"]}
        elif f["kind"] == "choice":
            names = "、".join(f"{k} は{v}" for k, v in f["options"].items())
            out[key] = {"type": "string", "enum": [*f["options"], *(["none"] if f["default"] is None else [])], "description": f"{f['label']}。{names}"}
        else:
            out[key] = {"type": "number", "description": f"{f['label']}。{f['min']} から {f['max']}"}
    return {**obj(out, tuple(out)), "description": "このブロックだけの見た目。notes に指示があるときだけ、変える項目だけを書く"}


def style_of(pairs):
    """範囲指定の返答の、設定の名前と値の組。読めないものは使わない。"""
    out = {}
    for pair in pairs if isinstance(pairs, list) else []:
        key, text = (pair.get("key"), pair.get("value")) if isinstance(pair, dict) else (None, None)
        f = SETTINGS.get(key) if isinstance(key, str) else None
        if not f or not isinstance(text, str):
            continue
        if f["kind"] == "flag":
            if text in ("true", "false"):
                out[key] = text == "true"
        elif f["kind"] == "choice":
            if text in f["options"] or text == "none":
                out[key] = text
        elif re.fullmatch(r"-?\d{1,4}(\.\d+)?", text):
            out[key] = float(text)
    return out


BOX = {k: {"type": "number"} for k in "xywh"}
# 矢印の図形。説明の付いた絵の指示があるときだけ使える。名前は public/shapes.js の arrows と同じ。
ARROWS = [f"arrow-{d}" for d in ("right", "left", "down", "up", "right-down", "right-up", "left-down", "left-up")]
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
        # 利用者が図形ペンで描いた完成物。指示なしに消えないようにする。
        self.drawn, self.removed, self.reminded = [i for i, a in enumerate(data["assets"], 1) if a["kind"] == "手描き"], [], False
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
        self.chart_refs = [r for r, f in self.form.items() if f["type"] == "numberTable" or self.mapped("put_chart", f) is not None] if "put_chart" in data["tools"] else []
        self.table_refs = [r for r, f in self.form.items() if f["type"] == "table" or self.mapped("put_table", f) is not None] if "put_table" in data["tools"] else []
        self.table_refs = [r for r in self.table_refs if self.form[r]["type"] != "rows" or all(len(c) <= self.limits["cell"] for row in self.table_of(r)["rows"] for c in row)]
        self.flow_refs = [r for r, f in self.form.items() if self.mapped("put_flow", f) is not None]
        self.time_refs = [r for r, f in self.form.items() if self.mapped("put_timeline", f) is not None and self.spans_of(r)[0]]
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
                "fill": {"type": "string", "enum": ["none", *fills]}, "style": style_arg("text"), **self.source_arg("text")}, ("bold", "color", "fill", "style", "replaces"))),
            ("put_shape", "背景の面や帯を1つ置く。先に置いたものが背面になる。" + "arrow- で始まる形は矢印で、枠の端から端まで引く。" * self.data["arrows"], obj({**BOX, "shape": {"type": "string", "enum": ["rect", "round", "ellipse", *ARROWS * self.data["arrows"]]},
                "fill": {"type": "string", "enum": fills}, "style": style_arg("shape"), **self.source_arg("shape")}, ("style", "replaces"))),
        ]
        if self.data["assets"]:
            tools.append(("put_asset", "今のページにある画像、手描き、表、グラフを番号で置く。fit は画像だけに使い、contain は全体を見せ、cover は枠いっぱいに切り抜く。",
                          obj({**BOX, "asset": {"type": "integer", "enum": list(range(1, len(self.data["assets"]) + 1))},
                               "fit": {"type": "string", "enum": ["contain", "cover"]}, "style": style_arg("image", "ink", "part")}, ("fit", "style"))))
        if self.drawn and self.data["noteCount"]:
            tools.append(("remove_asset", "利用者が描いた図形や線（kind が手描き）を、notes の指示で消すときだけ使う。note_ref は、消すように書いてある指示の番号。", obj({
                "asset": {"type": "integer", "enum": self.drawn}, "note_ref": {"type": "string", "enum": [f"n{i + 1}" for i in range(self.data["noteCount"])]}})))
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
        if "put_flow" in self.data["tools"]:
            tools.append(self.flow_tool())
        if "put_relation" in self.data["tools"]:
            tools.append(self.relation_tool())
        if "put_frame" in self.data["tools"]:
            tools.append(self.map_tool() if self.data["tools"]["put_frame"]["form"] == "map" else self.frame_tool())
        if "put_timeline" in self.data["tools"]:
            tools.append(self.timeline_tool(sourced))
        if "put_chart" in self.data["tools"]:
            rule = self.data["tools"]["put_chart"]
            points, flows = rule["kind"][0] in ("scatter", "bubble"), rule["kind"] == ["sankey"]
            style = {**BOX, "kind": {"type": "string", "enum": rule["kind"]}, "title": text_arg(lim["title"]),
                     **({"direction": {"type": "string", "enum": ["vertical", "horizontal"]}} if "bar" in rule["kind"] and "sort" not in rule else {}),
                     "emphasis": {"type": "array", "items": {"type": "string"}, "maxItems": lim["categories"], "description": "強調する流れの、元か先の名前" if flows else "強調する項目の名前"},
                     "unit": text_arg(lim["unit"], "入力にある単位"), "source": text_arg(lim["source"], "出典。入力にあるときだけ")}
            names = {"type": "array", "items": {"type": "string"}, "maxItems": lim["series"]}
            options = {key: schema for key, schema in {
                "stack": {"type": "string", "enum": ["value", "share"], "description": "value は実数、share は合計に対する割合。割合はアプリが計算する"} if rule.get("stack") == "bar" else
                         {"type": "boolean", "description": "true は積み上げ、false は重ねる。合計に意味があるときだけ積み上げる"},
                "from_zero": {"type": "boolean", "description": "縦軸を0から始めるか。省くと0から。false は、小さな変化を見せるときだけ"},
                "center": {"type": "string", "enum": ["total", "none"], "description": "中央に合計を出すか。合計はアプリが計算する"},
                "top": {"type": "integer", "description": "上位の何件を出すか。省くと全部。並べ替えはアプリがする"},
                "line_series": {**names, "description": "折れ線にする系列の名前。残りが棒になる"},
                "line_unit": text_arg(lim["unit"], "折れ線の単位。入力にあるときだけ。unit は棒の単位"),
                "max_value": {"type": "number", "description": "目盛りの最大の値（満点など）。入力にあるときだけ"},
                "bin_width": {"type": "number", "description": "区間の幅。入力にあるときだけ。省くとアプリが決める"},
                "threshold": {"type": "number", "description": "目安の線（%）。入力にあるときだけ"},
                "show_rate": {"type": "boolean", "description": "前の段に対する割合を出すか。省くと出す"},
                "totals": {"type": "array", "items": {"type": "string"}, "maxItems": lim["categories"], "description": "増減ではなく、そこまでの合計を出す項目の名前。先頭の項目なら始まりの値。値はアプリが計算する。なければ最後に合計を足す"}}.items() if key in rule.get("options", [])}
            if points:
                options.update({f"{a}_axis": text_arg(lim["label"], f"{n}の名前。単位も書く") for a, n in (("x", "横軸"), ("y", "縦軸"), *((("size", "円の量"),) if rule["kind"][0] == "bubble" else ()))})
            style.update(options)
            if "fields" in rule:
                tools.append(self.gauge_tool(rule, sourced, english_labels))
                style = None
            own = {"data_ref": {"type": "string", "enum": self.chart_refs}} if self.chart_refs else {
                "points": {"type": "array", "minItems": 1, "maxItems": lim["points"], "items": obj({"name": text_arg(lim["label"]), **{k: {"type": "number"} for k in ("x", "y", *(["size"] if rule["kind"][0] == "bubble" else []))}})}, **sourced} if points else {
                "values": {"type": "array", "minItems": 1, "maxItems": lim["values"], "items": {"type": "number"}, "description": "元の値。区間ごとの数ではない"}, **sourced} if rule["kind"] == ["histogram"] else {
                "groups": {"type": "array", "minItems": 1, "maxItems": lim["series"], "description": "グループごとの元の値。中央値などの計算はアプリがする", "items": obj({"name": text_arg(lim["label"]), "values": {
                    "type": "array", "items": {"type": "number"}, "minItems": 1, "maxItems": lim["values"]}})}, **sourced} if rule["kind"] == ["box"] else {
                "flows": {"type": "array", "minItems": 1, "maxItems": lim["flows"], "description": "流れ。元、先、量。途中の場所は、先と元に同じ名前を書く",
                          "items": obj({"from": text_arg(lim["label"]), "to": text_arg(lim["label"]), "value": {"type": "number"}})}, **sourced} if flows else {
                "categories": {"type": "array", "items": text_arg(lim["label"]), "minItems": 1, "maxItems": lim["categories"]},
                "series": {"type": "array", "minItems": 1, "maxItems": lim["series"], "items": obj({"name": text_arg(lim["label"]), "values": {
                    "type": "array", "items": {"type": ["number", "null"]}, "maxItems": lim["categories"]}})}, **sourced}
            if rule["kind"] == ["treemap"] and not self.chart_refs:
                options["groups"] = own["groups"] = {"type": "array", "items": {"type": "string", "maxLength": lim["label"]}, "maxItems": lim["categories"], "description": "項目ごとの分類の名前。categories と同じ順と数。分類が入力にあるときだけ"}
            if style:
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

    def source_arg(self, kind):
        refs = self.data.get("origins", {}).get(kind)
        return {"replaces": {"type": "string", "enum": refs, "description": "今のブロックを置き直すときの、元の ref。見た目の設定を引き継ぐ"}} if refs else {}

    def styled(self, args):
        """設定の変更と、元のブロックの番号。使ったときだけ部品に足す。"""
        return {**({"style": args["style"]} if args.get("style") else {}), **({"source": int(args["replaces"][1:])} if "replaces" in args else {})}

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
                "conflicts": self.conflicts, "unverified": self.unverified[:20], "unused": self.unused(), "removed": self.removed}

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
                elif any(self.mapped(tool, field) is not None for tool in ("put_flow", "put_timeline", "put_frame", "put_relation")):
                    lost = ref not in self.used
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
        left = [i for i in self.drawn if i not in self.placed and i not in self.removed] if self.parts else []
        if left and not self.reminded:
            self.reminded = True
            raise Refused(f"利用者が描いた図形か線（asset {'、'.join(map(str, left))}）が残っています。put_asset で置いてください。消すのは、notes で指示されたときだけです")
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

    def keep_clear(self, box):
        """地図と図面には、何も重ねさせない。書き加えたものが、元の図の一部に見えるため。"""
        if self.data["tools"].get("put_asset", {}).get("clear"):
            hit = next((p for p in self.parts if p["type"] == "asset" and not self.over(p) and overlaps(p, box)), None)
            if hit:
                raise Refused(f"x、y、w、h: 図（x {hit['x']}、y {hit['y']}、w {hit['w']}、h {hit['h']}）に重なっています。図の上には何も置けません。説明は、図の外に置いてください")
        return box

    def over(self, part):
        """図の上に重ねてよいもの。利用者が図形ペンで描いた矢印や囲み。"""
        return part["type"] == "asset" and "form" in self.data["assets"][part["asset"] - 1]

    def hands(self):
        """何も重ねない手描きの、番号と今の枠。まだ置いていなければ、元の枠を使う。紙面の多くを覆う絵は、避けようがないので数えない。"""
        placed = {p["asset"]: p for p in self.parts if p["type"] == "asset"}
        for i, asset in enumerate(self.data["assets"], 1):
            hand = asset.get("hand")
            if hand and not hand["over"] and i not in self.removed and hand["w"] * hand["h"] < self.data["width"] * self.data["height"] * .35:
                yield i, placed.get(i, hand), i in placed

    def avoid_hands(self, box):
        """手描きの上に、文字や図を重ねさせない。続けて断ると生成が止まるので、3回まで。残った重なりは画面で知らせる。"""
        hit = next(((i, h, done) for i, h, done in self.hands() if overlaps(h, box)), None)
        if hit and self.failures < 3:
            i, h, done = hit
            raise Refused(f"x、y、w、h: 利用者の手描き（asset {i}、x {h['x']}、y {h['y']}、w {h['w']}、h {h['h']}）に重なっています。その枠を避けて置いてください"
                          + "。どうしても場所が足りないときは、先に put_asset で手描きを空いた所へ置いてください" * (not done))
        return box

    def hand_box(self, box, hand):
        """手描きは、元の大きさか、元の縦横比のまま、枠の中央に置く。generation.js の handBox と同じ。"""
        if all(abs(box[k] - hand[k]) <= 1 for k in "xywh"):
            return {k: hand[k] for k in "xywh"}
        k = 1 if hand["keep"] else max(8 / hand["w"], 8 / hand["h"], min(box["w"] / hand["w"], box["h"] / hand["h"]))
        w, h = round(hand["w"] * k), round(hand["h"] * k)
        place = lambda at, size, own, room: 0 if own > room else max(0, min(room - own, round(at + (size - own) / 2)))
        return {"x": place(box["x"], box["w"], w, self.data["width"]), "y": place(box["y"], box["h"], h, self.data["height"]), "w": w, "h": h}

    def remove_asset(self, args):
        if args["asset"] in self.placed:
            raise Refused(f"asset: {args['asset']} はもう置いてあります")
        if args["asset"] not in self.removed:
            self.removed.append(args["asset"])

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
        box, size = self.avoid_hands(self.keep_clear(self.box(args))), self.data["sizes"][args["level"]]
        inset = self.data["headingInset"] if args["level"] in ("h1", "h2") and args.get("fill", "none") == "none" and not args.get("color", "text").startswith("on") else 0
        room = max(size, box["w"] - 10 - inset)
        lines = sum(max(1, math.ceil(char_width(line, size) / room)) for line in args["text"].split("\n"))
        need = math.ceil(lines * size * self.data["lineHeight"] + 8)
        if need > box["h"] + 2 and args["text"] not in self.tight:
            self.tight.add(args["text"])
            raise Refused(f"h: この文章は約{lines}行で、{need} 以上の高さが必要です。枠を広げるか、文章を短くしてください")
        self.watch(args["text"])
        self.parts.append({"type": "text", **box, "text": args["text"], "level": args["level"], "bold": args.get("bold", False),
                           "color": args.get("color", "text"), "fill": args.get("fill", "none"), **self.styled(args)})

    def put_shape(self, args):
        self.parts.append({"type": "shape", **self.keep_clear(self.box(args, free=True)), "shape": args["shape"], "fill": args["fill"], **self.styled(args)})

    def put_asset(self, args):
        box, asset = self.box(args, free=self.data["tools"].get("put_asset", {}).get("bleed", False)), self.data["assets"][args["asset"] - 1]
        if args["asset"] in self.placed:
            raise Refused(f"asset: {args['asset']} はもう置いてあります")
        if args["asset"] in self.removed:
            self.removed.remove(args["asset"])
        part = {"type": "asset", "asset": args["asset"]}
        if asset["kind"] == "画像":
            chosen = next((f["raw"] for f in self.form.values() if f["layer"] == "group" and f["key"] == "fit"), None)
            clear = self.data["tools"].get("put_asset", {}).get("clear")
            fit = chosen or ("contain" if clear else args.get("fit", "contain"))
            part["fit"] = fit
            if fit == "contain":  # 縦横比を保ち、枠の中央に収める
                w, h = min(box["w"], box["h"] * asset["ratio"]), min(box["h"], box["w"] / asset["ratio"])
                box = {"x": round(box["x"] + (box["w"] - w) / 2), "y": round(box["y"] + (box["h"] - h) / 2), "w": max(8, round(w)), "h": max(8, round(h))}
            if clear and any(p["type"] != "shape" and not self.over(p) and overlaps(p, box) for p in self.parts):
                raise Refused("x、y、w、h: 先に置いた文章やカードに重なっています。図に何も重ならない場所に置いてください")
        if asset.get("hand"):
            box = self.hand_box(box, asset["hand"])
            if not asset["hand"]["over"] and self.failures < 3 and any(p["type"] in ("text", "part") or p["type"] == "asset" and self.data["assets"][p["asset"] - 1]["kind"] != "手描き" for p in self.parts if overlaps(p, box)):
                raise Refused(f"x、y、w、h: 手描きの大きさは w {box['w']}、h {box['h']} で、先に置いた文章や図に重なります。空いた場所に置いてください")
        elif asset["kind"] != "手描き":
            self.avoid_hands(box)
        self.placed.add(args["asset"])
        self.parts.append({**part, **box, **self.styled(args)})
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
            raise Refused(f"表、グラフ、カード、図は、合わせて1ページに{self.limits['perPage']}個までです")
        box = self.avoid_hands(self.keep_clear(self.box(args)))
        if self.data["english"]:
            data = {**(data if kind in ("cards", *SCENES) else self.translate(kind, data, args.get("labels", []))), "lang": "en"}
        elif args.get("labels"):
            data = self.translate(kind, data, args["labels"])
        if kind in ("table", "cards") and not self.data["theme"].get("notation", {}).get("digits"):
            data = {**data, "digits": COMMA}  # テーマに設定がないとき。テーマであとから選んだ設定は、これより優先する
        if kind == "table":
            need = self.table_height(data, box["w"])
        elif kind in ("cards", *SCENES):
            need, most = {"cards": self.cards_height, "flow": self.flow_height, "timeline": self.timeline_height, "frame": self.frame_height, "relation": self.relation_height}[kind](data, box["w"])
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

    def box_height(self, step, width, numbered=False, wide=False):
        """流れ図の1つの段の、文字に必要な高さ。public/flows.js の stack と同じ。"""
        size, small = self.data["sizes"]["h4"], self.data["sizes"]["h5"]
        big, line = math.ceil(size * 1.4), math.ceil(small * 1.4)
        split = wide and step.get("head") and step.get("body")
        left = width * .34 if split else width
        side = [len(fold(step["head"], size, max(size, left - (big + 6) * numbered))) * big] if step.get("head") else [big] * numbered
        side += [len(fold(step["period"], small, left)) * line] if step.get("period") else []
        side += [len(fold("担当: " + step["owner"], small, left)) * line] if step.get("owner") else []
        body = len(fold(step["body"], size, width - left - 16 if split else width)) * big if step.get("body") else 0
        total = sum(side) + 3 * max(0, len(side) - 1)
        return max(total, body) if split else total + body + 3 * bool(side and body)

    def flow_height(self, data, width):
        """流れ図に必要な高さと、広げてよい高さ。数は public/flows.js に合わせる。"""
        size, pad, gap = self.data["sizes"]["h4"], FLOW["pad"], FLOW["gap"]
        steps, numbered, notes = data["steps"], data.get("numbered", False), self.notes_height(data)
        big = math.ceil(size * 1.4)
        if data["shape"] == "cycle":
            best = None
            for share in (.34, .29, .25, .21, .18):
                w = min(240, max(size * 4 + pad * 2, width * share))
                h, rx = max(self.box_height(s, w - pad * 2, numbered) for s in steps) + pad * 2, min((width - w) / 2, width * .4)
                if rx < w * .55:
                    continue
                angle = [2 * math.pi * i / len(steps) - math.pi / 2 for i in range(len(steps))]
                room = max(size * 4, min(rx * 2 - w - 50, 260))
                big3 = self.data["sizes"]["h3"]
                tall = len(fold(data["center"], big3, room)) * math.ceil(big3 * 1.4) if data.get("center") else 0
                wide = max(char_width(x, big3) for x in fold(data.get("center", ""), big3, room))
                ry = max(h * .5, 40)
                def clash(a, b, ry):
                    return abs(math.cos(a) - math.cos(b)) * rx < w + 26 and abs(math.sin(a) - math.sin(b)) * ry < h + 26
                def covers(a, ry):
                    return tall and abs(math.cos(a)) * rx < (w + wide) / 2 + 14 and abs(math.sin(a)) * ry < (h + tall) / 2 + 14
                while ry < 4000 and (any(clash(a, b, ry) for i, a in enumerate(angle) for b in angle[i + 1:]) or any(covers(a, ry) for a in angle) or tall and (tall / 2 + 12) >= ry):
                    ry += 6
                top, bottom = (max(ry, max(sign * math.sin(a) * ry for a in angle) + h / 2) for sign in (-1, 1))
                best = top + bottom + 4 if best is None or top + bottom + 4 < best - 20 else best
            need = math.ceil((best or 400) + notes) + 6
            return need, need * 1.5
        nodes = [*([{"head": data["start"]}] if "start" in data else []), *steps, *([{"head": data["goal"]}] if "goal" in data else [])]
        if data.get("direction") == "vertical":
            body = sum(self.box_height(s, width - pad * 2, numbered, width >= 420) + pad * 2 for s in nodes) + 26 * (len(nodes) - 1)
        elif data["shape"] == "chevron":
            columns = min(len(steps), max(1, int((width - 10) // (size * 5 + 40 - 10))))
            columns = math.ceil(len(steps) / math.ceil(len(steps) / columns))
            w = (width + (columns - 1) * 10) / columns
            heads = max(len(fold((f"{i}. " if numbered else "") + s.get("head", ""), size, w - 36)) for i, s in enumerate(steps, 1)) * big + 18
            under = [self.box_height({k: v for k, v in s.items() if k != "head"}, w - 30) for s in steps]
            rows = [max(under[i:i + columns]) for i in range(0, len(steps), columns)]
            body = sum(heads + (r + 10 if r else 0) for r in rows) + 20 * (len(rows) - 1)
        else:
            least = min(width, size * (8 if any(s.keys() - {"head"} for s in steps) else 5) + pad * 2 + big * numbered)
            columns = min(len(nodes), max(1, int((width + gap) // (least + gap))))
            columns = math.ceil(len(nodes) / math.ceil(len(nodes) / columns))
            w = (width - gap * (columns - 1)) / columns
            tall = [self.box_height(s, w - pad * 2, numbered) for s in nodes]
            rows = [max(tall[i:i + columns]) + pad * 2 for i in range(0, len(nodes), columns)]
            body = sum(rows) + gap * (len(rows) - 1)
        need = math.ceil(body + notes) + 6
        return need, need * 1.3 + 30

    def layers(self, inside, links, cap, zones):
        """箱を置く段。輪は途中の線を逆向きに数え、いちばん長い道から順に決める。public/relations.js の layering と同じ考え方。"""
        after, state = {i: [] for i in inside}, {}
        for link in links:
            after[link["from"]].append(link["to"])
        ahead = {i: [] for i in inside}
        for start in inside:
            stack = [(start, iter(after[start]))] if start not in state else []
            state.setdefault(start, 1)
            while stack:
                here, rest = stack[-1]
                to = next(rest, None)
                if to is None:
                    state[here] = 2
                    stack.pop()
                elif state.get(to) == 1:
                    ahead[to].append(here)
                else:
                    ahead[here].append(to)
                    if to not in state:
                        state[to] = 1
                        stack.append((to, iter(after[to])))
        before, far = {i: [] for i in inside}, {}
        for i, list_ in ahead.items():
            for to in list_:
                before[to].append(i)
        def depth(i):
            if i not in far:
                far[i] = 1 + max((depth(k) for k in ahead[i]), default=-1)
            return far[i]
        layer, used = {}, {}
        ready = [i for i in inside if not before[i]]
        while ready:
            ready.sort(key=lambda i: (-depth(i), i))
            i = ready.pop(0)
            at = max((layer[k] + 1 for k in before[i]), default=0)
            while used.get((at, zones[i]), 0) >= cap:
                at += 1
            layer[i], used[at, zones[i]] = at, used.get((at, zones[i]), 0) + 1
            ready += [k for k in dict.fromkeys(ahead[i]) if k not in layer and all(b in layer for b in before[k])]
        order = sorted(set(layer.values()))
        return {i: order.index(at) for i, at in layer.items()}

    def relation_height(self, data, width):
        """関係図に必要な高さの目安と、広げてよい高さ。線の通り道は public/relations.js が決めるので、ここでは段の数と箱の高さから見積もる。"""
        h4, h5, nodes, notes = self.data["sizes"]["h4"], self.data["sizes"]["h5"], data["nodes"], self.notes_height(data)
        line, form, links = math.ceil(h5 * 1.4), data["form"], data.get("links", [])
        rows = lambda text, size, w: sum(len(fold(t, size, max(size, w))) for t in text.split("\n") if t.strip()) if text else 0
        def box(n, w, big=h4):
            head, body = rows(n.get("head"), big, w - 20), rows(n.get("body"), h5, w - 20)
            return 20 + head * math.ceil(big * 1.4) + body * line + 2 * bool(head and body) + 50 * ("image" in n)
        plans = []
        if form == "pyramid":
            room = width - min(width * .46, 420) - 26
            each = max(34, *(rows(n.get("head"), h4, room) * math.ceil(h4 * 1.4) + rows(n.get("body"), h5, room) * line + 12 for n in nodes))
            return math.ceil(each * len(nodes) + notes) + 6, max(each, 72) * len(nodes) * 1.2 + notes
        if form == "venn":
            two, most = len(nodes) == 2, 430 + 60 * (len(nodes) == 3) + notes
            def circle(inside):
                for r in range(60, 211, 6):
                    tall = max(rows(n.get("head"), h4, r * (.98 if two else .92)) * math.ceil(h4 * 1.4) + rows(n.get("body"), h5, r * (.98 if two else .92)) * line * inside for n in nodes)
                    shared = any(rows(data.get("overlap"), h5, r * w) * line <= r * h for w, h in ([(.66, 1.05)] if two else [(.52, .36), (.4, .48), (.62, .23)]))
                    if tall <= r * (1.1 if two else .72) and shared and r * (3.3 if two else 3.4) <= width:
                        return r * (2 if two else 3.05) + 8
            inside, plain = circle(True), circle(False) or 400
            below = 10 + sum(rows((n.get("head") or "") + "：" + n["body"], h5, width) * line + 3 for n in nodes if n.get("body"))
            need = math.ceil(min(inside or 9999, max(plain / .7, plain + below)) + notes) + 6
            return need, max(most, need * 1.2)
        if form == "fishbone":
            kids, tops = {}, []
            for i, n in enumerate(nodes):
                kids.setdefault(n["parent"], []).append(n | {"at": i}) if "parent" in n else tops.append(i)
            plans = []
            for big in (h4, h5):
                core = min(width * .24, max(big * 6, 120))
                col = (width - core - 76) / math.ceil(len(tops) / 2)
                room, head = col - 38, min(col - 10, big * 9 + 16)
                if room < h5 * 6:
                    continue
                def deep(i, depth=0):
                    return sum(rows("・" + "：".join(filter(None, (k.get("head"), k.get("body", "").replace("\n", " ")))), h5, room - depth * h5) + deep(k["at"], depth + 1) for k in kids.get(i, []))
                tall = lambda i: 8 + sum((rows(k.get("head"), h5, room) + rows(k.get("body"), h5, room) + deep(k["at"])) * line + 13 for k in kids.get(i, []))
                top = lambda i: rows(nodes[i].get("head"), big, head - 16) * math.ceil(big * 1.4) + rows(nodes[i].get("body"), h5, head - 16) * line + 12
                half = (rows(data.get("center"), big, core - 16) * math.ceil(big * 1.4) + 20) / 2
                plans.append(sum(max(map(top, side)) + max(56, half, *map(tall, side)) if side else half for side in (tops[::2], tops[1::2])))
            if plans:
                return math.ceil(min(plans) + notes) + 6, max(plans) + 190 + notes
            form = "tree"
        if form == "network":
            side = max(1, math.ceil(len(nodes) / 2))
            each = max(box(n, min(width * .27, h4 * 11) + 20, h5 if len(nodes) > 16 else h4) - 10 for n in nodes)
            return math.ceil(max(146, side * each + 6) + (line + 4) * any(link.get("label") for link in links) + notes), max(side * each * 1.9, width * .6) + notes
        if form == "hub" and len(nodes) <= 8 and width >= h4 * 28:
            tall, n = max(box(n, 145) for n in nodes), len(nodes)
            need = {1: tall + 90, 2: tall * 2 + 110, 3: tall * 2 + 90, 4: tall * 2 + 110}.get(n, tall * 3 + 90)
            return math.ceil(need + notes), need * 1.6 + notes
        if form in ("tree", "mind", "hub"):
            kids, tops = {}, []
            for i, n in enumerate(nodes):
                kids.setdefault(n["parent"], []).append(i) if "parent" in n else tops.append(i)
            deep = lambda i: 1 + max((deep(k) for k in kids.get(i, [])), default=0)
            for big in (h4, h5):
                for w in (240, 200, 170, 140, 120, big * 5 + 20):
                    if form == "tree":
                        root = [-1] if data.get("center") else tops
                        of = lambda i: tops if i == -1 else kids.get(i, [])
                        high = lambda i: box({"head": data.get("center", "")} if i == -1 else nodes[i], w, big)
                        levels = max(deep(i) for i in tops) + bool(data.get("center"))
                        for stacked in (False, True):
                            pile = lambda i: stacked and len(of(i)) > 1 and not any(of(k) for k in of(i))
                            span = lambda i: w + 16 if pile(i) else max(w, sum(map(span, of(i))) + 14 * (len(of(i)) - 1)) if of(i) else w
                            if sum(map(span, root)) + 28 * (len(root) - 1) <= width:
                                layers, ends = {}, []
                                def walk(i, d):
                                    layers[d] = max(layers.get(d, 0), high(i))
                                    if pile(i):
                                        ends.append((d, high(i) + 14 + sum(high(k) + 8 for k in of(i)) - 8))
                                    else:
                                        for k in of(i):
                                            walk(k, d + 1)
                                for r in root:
                                    walk(r, 0)
                                start = lambda d: sum(layers[k] + 30 for k in range(d))
                                plans.append(max([start(len(layers)) - 30, *(start(d) + e for d, e in ends)]))
                        tall = lambda i: max(high(i), sum(map(tall, of(i))) + 10 * max(0, len(of(i)) - 1))
                        if w * levels + 24 * (levels - 1) <= width:
                            plans.append(sum(map(tall, root)) + 16 * (len(root) - 1))
                    else:
                        tall = lambda i: max(box(nodes[i], w, big), sum(map(tall, kids.get(i, []))) + 10 * max(0, len(kids.get(i, [])) - 1))
                        levels, core = max(deep(i) for i in tops), min(width * .3, max(big * 7, 170))
                        if (w + 20) * levels <= (width - core) / 2:
                            leaves = lambda i: sum(map(leaves, kids.get(i, []))) or 1
                            whole, sides, count = sum(map(leaves, tops)), ([], []), 0
                            for i in tops:
                                right = not sides[0] or count + leaves(i) / 2 <= whole / 2
                                sides[not right].append(i)
                                count += leaves(i) * right
                            plans.append(max(sum(map(tall, side)) + 16 * len(side) for side in sides))
                        elif w * (levels + 1) + 24 * levels <= width:
                            plans.append(sum(map(tall, tops)) + 16 * len(tops))
        else:
            joined = {k for link in links for k in (link["from"], link["to"])}
            zones = [n.get("group", "") for n in nodes]
            grouped, show = any(zones), data.get("showLabels") is not False
            inside, lanes = [i for i in range(len(nodes)) if grouped or i in joined], sorted(set(zones), key=lambda z: z == "")
            names = [fold(link["label"], h5, h5 * 9) if show and link.get("label") else [] for link in links]
            for big in (h4, h5):
                for w in (220, 180, 150, 125, big * 5 + 20):
                    if w > width:
                        continue
                    heights = [box(n, w, big) for n in nodes]
                    for cap in (1, 2) if grouped else sorted({max(1, int((width + 24) // (w + 24))), max(1, math.ceil(math.sqrt(len(inside) or 1)))}):
                        layer = self.layers(inside, links, cap, zones if grouped else [""] * len(nodes))
                        count = max(layer.values(), default=-1) + 1
                        tiers, cells = [[i for i in inside if layer[i] == at] for at in range(count)], {}
                        for i in inside:
                            cells.setdefault((layer[i], zones[i]), []).append(i)
                        ends = [tuple(sorted((layer[link["from"]], layer[link["to"]]))) for link in links]
                        passing = [[k for k, (top, low) in enumerate(ends) if top <= at < low] for at in range(count - 1)]
                        named = [[k for k in over if names[k] and ends[k][0] == at] for at, over in enumerate(passing)]
                        joint = [26 + 4 * grouped + 7 * max(0, len(over) - 1) ** .8 for over in passing]
                        if data.get("direction") != "right":
                            need = max(len([1 for (_, z) in cells if z == zone]) and max(len(v) for (_, z), v in cells.items() if z == zone) * (w + 24) + 8 for zone in lanes) * len(lanes) if grouped else max(map(len, tiers), default=0) * (w + 24) - 24
                            if need <= width:
                                title = max(len(fold(z, h5, max(h5 * 4, width / len(lanes) - 16))) for z in lanes) * line + 22 if grouped else 0
                                alone = [heights[i] for i in range(len(nodes)) if i not in inside]
                                per = max(1, int((width + 16) // (w + 16)))
                                plans.append(title + sum(max(heights[i] for i in row) for row in tiers) + sum(joint) + sum(max(len(names[k]) for k in some) * line + 20 for some in named if some)
                                             + sum(max(alone[k:k + per]) + 16 for k in range(0, len(alone), per)) + 8 * bool(alone and inside) - 16 * bool(alone))
                        if data.get("direction") != "down" and inside:
                            need = w * count + sum(joint) + sum(min(max(char_width(t, h5) for k in some for t in names[k]), h5 * 7) + 22 for some in named if some) + (min(110, h5 * 7) + 12) * grouped
                            if need <= width:
                                piles = {z: max(sum(heights[i] + 16 for i in v) for (_, x), v in cells.items() if x == z) + 10 for z in lanes} if grouped else {"": max(sum(heights[i] + 16 for i in row) for row in tiers)}
                                plans.append(sum(piles.values()) * 1.12 + 20 * any(names) + 14 * max((len(over) - len(tiers[at]) for at, over in enumerate(passing)), default=0) * (not grouped))
        plans = plans or [sum(box(n, h4 * 5 + 20) + 30 for n in nodes)]
        return math.ceil(min(plans) + notes) + 6, max(plans) * 1.4 + 40 + notes

    def frame_height(self, data, width):
        """枠の図に必要な高さと、広げてよい高さ。数は public/frames.js に合わせる。"""
        size, small, pad, notes = self.data["sizes"]["h4"], self.data["sizes"]["h5"], FRAME["pad"], self.notes_height(data)
        big, line = math.ceil(size * 1.4), math.ceil(small * 1.4)
        axes = sum(len(fold(f"↑ {data[k]}", small, width)) * line + 4 for k in ("xAxis", "yAxis") if data.get(k))
        if data["form"] == "map":
            need = math.ceil(220 + axes + notes + (line + 4) + (line * 2 + 6) * bool(data.get("ordinal"))) + 6
            return max(need, 300), max(need * 1.5, width * .6)
        frame = self.data["frames"][data["form"]]
        names = frame["en" if self.data["english"] else "heads"]
        def span(plan, c):
            each, cs = (width - plan.get("gap", FRAME["gap"]) * (plan["columns"] - 1)) / plan["columns"], c[2] if len(c) > 2 else 1
            return each * cs + plan.get("gap", FRAME["gap"]) * (cs - 1)
        look = lambda c: c[4] if len(c) > 4 else ""
        plan = frame
        if "narrow" in frame and min(span(frame, c) for c in frame["cells"] if look(c) != "row") < size * 7 + pad * 2:
            plan = frame["narrow"]
        gap, tall, over = plan.get("gap", FRAME["gap"]), {}, []
        for c, cell, name in zip(plan["cells"], data["cells"], names):
            inner = span(plan, c) - pad * 2 - 12 * (look(c) == "arrow")
            side = min(inner * .3, size * 9) if look(c) == "row" and cell.get("body") else 0
            items = [s for s in (re.sub(r"^\s*[・\-*•]\s*", "", t).strip() for t in cell.get("body", "").split("\n")) if s]
            room = (inner - side - 14 if side else inner) - size * (len(items) > 1)
            title = cell.get("head") or ("" if data["form"] == "matrix" else name)
            head, body = len(fold(title, size, max(size, side or inner))) if title else 0, sum(len(fold(s, size, max(size, room))) for s in items)
            need = pad * 2 + (max(head, body) * big if side else head * big + (4 * bool(head) + body * big if body else 0))
            rows = c[3] if len(c) > 3 else 1
            tall.setdefault(c[1], big + pad * 2)
            if rows == 1:
                tall[c[1]] = max(tall[c[1]], need)
            else:
                over.append((c[1], rows, need))
        for r, rows, need in over:
            lack = need - sum(tall.get(i, big + pad * 2) for i in range(r, r + rows)) - gap * (rows - 1)
            for i in range(r, r + rows):
                tall[i] = tall.get(i, big + pad * 2) + max(0, lack) / rows
        need = math.ceil(sum(tall.values()) + gap * (len(tall) - 1) + len(plan.get("captions", {})) * (line + 2) + axes + notes) + 6
        return need, need * 1.3 + 30

    def timeline_height(self, data, width):
        """時間軸に必要な高さと、広げてよい高さ。数は public/flows.js に合わせる。"""
        size, small = self.data["sizes"]["h4"], self.data["sizes"]["h5"]
        big, line, items = math.ceil(size * 1.4), math.ceil(small * 1.4), data["items"]
        count = lambda text, s, w: len(fold(text, s, max(s, w))) if text else 0
        if data["form"] == "list":
            if data.get("direction") != "vertical" and len(items) <= 8 and len(items) * max(110, size * 6.5) <= width:
                w = width / len(items) - 14
                body = 67 + max(line * count(date_text(i["date"]) if i["date"][0] != "-" else "12月31日", small, w) + big * (count(i.get("head"), size, w) + count(i.get("body"), size, w)) for i in items)
                return math.ceil(body + self.notes_height(data)) + 6, (body + self.notes_height(data)) * 1.5
            w = width - size * 7 - 40
            body = sum(max(1, count(i.get("head"), size, w) + count(i.get("body"), size, w)) * big + 12 for i in items)
        else:
            label = min(width * .34, 260)
            marks = data.get("milestones", [])
            body = line * 2 + 8 + (line + 4) * (len(marks) if sum(char_width(m.get("head", ""), small) + small * 8 for m in marks) > width * .5 else bool(marks)) + 4
            if data["form"] == "bars":
                body += sum(count(i.get("head"), size, label) * big + (1 if char_width("".join([i.get("lane", ""), "　", date_text(i["date"]) if i["date"][0] != "-" else "12月31日", "〜12月31日" if "end" in i else ""]), small) <= label else 2) * line + 10 for i in items)
            else:
                lanes = {}
                for i in items:
                    lanes.setdefault(i.get("lane", ""), []).append(count(i.get("head", "　"), small, small * 12) * line + 22)
                body += sum(max(sum(v), count(k, size, label) * big) + 8 for k, v in lanes.items())
        need = math.ceil(body + self.notes_height(data)) + 6
        return need, need * 1.4

    def chart_height(self, data, width):
        """グラフに必要な高さの目安。数は public/charts.js に合わせる。"""
        small, big = (self.data["sizes"][k] * 1.4 for k in ("h5", "h4"))
        count = min(len(data["categories"]), data.get("top", len(data["categories"])))
        lines = lambda text, size, w: line_count(text, size, max(size, w)) if text else 0
        h4, h5 = self.data["sizes"]["h4"], self.data["sizes"]["h5"]
        def sankey():
            # 段ごとの要素の数から、名前を書ける高さを見積もる。
            names = [*map(squeeze, data["categories"])], [*map(squeeze, data["targets"])]
            layer, text = {}, {squeeze(n): n for n in (*data["categories"], *data["targets"])}
            for _ in text:
                layer = {n: max((layer.get(a, 0) + 1 for a, b in zip(*names) if b == n), default=0) for n in text}
            # 入る量と出る量の違いを書く、下の説明。
            flow, uneven = [sum(v or 0 for e, v in zip(side, data["series"][0]["values"]) if e == n) for n in text for side in names], ""
            for i, n in enumerate(text):
                out, into = flow[i * 2:i * 2 + 2]
                uneven += f"{text[n]}（入{into:,g}、出{out:,g}）、" if out and into and not near(out, into) else ""
            return 100 + small * 2 * bool(uneven) + lines(uneven, h5, width) * small + max(sum((lines(text[n], h5, h5 * 9) + 1) * small + 10 for n in text if layer[n] == at) for at in set(layer.values()))
        def treemap():
            # 小さくて名前が入らない項目と、幅の狭い分類は、下の説明に書く。
            items = [(n, v) for n, v in zip(data["categories"], data["series"][0]["values"]) if v]
            total, body = sum(v for _, v in items), max(190, len(items) * 9000 / width)
            tiny = "、".join(f"{n} {v:,g}" for n, v in items if v / total * width * body < (char_width(n, h5) + 20) * 70)
            return body + small * (3 + 2 * min(2, len(set(data.get("groups", []))) // 2)) + lines(tiny, h5, width) * small
        own = {"box": lambda: 140 + small * (5 + line_count("説明" * 32, h5, width) + max(lines(s["name"], h5, width * .85 / len(data["series"]) - 8) for s in data["series"])),
               "treemap": treemap, "sankey": sankey,
               "scatter": lambda: 140 + small * (3 + 2 * sum(bool(s["name"]) for s in data["series"][:2])), "bubble": lambda: 160 + small * 7,
               "radar": lambda: 130 + small * 4 * max(lines(c, h5, width * .24) + 1 for c in data["categories"]), "histogram": lambda: 90 + small * 5, "waterfall": lambda: 90 + small * 6, "pareto": lambda: 100 + small * 6,
               "heatmap": lambda: count * max(small + 8, max(lines(c, h5, width * .28) for c in data["categories"]) * small + 6) + small * (max(lines(s["name"], h5, width * .7 / len(data["series"]) - 6) for s in data["series"]) + 1) + 22,
               "gauge": lambda: 90 + small * 4, "funnel": lambda: count * max(30, max(lines(c, h4, width * .28) for c in data["categories"]) * big + 10) + small * 3}.get(data["kind"])
        if own:
            return max(160, math.ceil(own() + self.notes_height(data) + (small + 4) * bool(data["unit"]) + (small + 6) * (data["kind"] == "radar" and len(data["series"]) > 1)))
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
            out += [line_count(f"目標 {card[k]}（目標の100.0%）", sizes["h5"], max(sizes["h5"], room)) * sizes["h5"] * 1.4 for k in ("target", "previous") if k in card]
            out += [line_count(card["body"], size, room) * size * self.data["lineHeight"]] if card.get("body") else []
            words = sum(out) + 4 * max(0, len(out) - 1) + (ICON + 8) * ("icon" in card)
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
        heads = [*(c["label"] for c in data["columns"]), data.get("computed", {}).get("unit", "")] if table else [*data["categories"], *(s["name"] for s in data["series"]), *data.get("groups", []), *data.get("targets", []), data["unit"], data.get("lineUnit", "")]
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
        return {**data, **{k: [to(v) for v in data[k]] for k in ("groups", "targets") if k in data}, "unit": to(data["unit"]), **({"lineUnit": to(data["lineUnit"])} if "lineUnit" in data else {}), "source": to(data["source"]), "categories": [to(c) for c in data["categories"]],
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
        lim, rule, count, icons = self.limits, self.data["tools"]["put_cards"], len(self.data["assets"]), self.data["icons"]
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
                **({"target": text_arg(lim["label"], "目標。数字だけ。入力にあるときだけ"), "previous": text_arg(lim["label"], "前回の値。数字だけ。入力にあるときだけ。比はアプリが計算する")} if rule.get("compare") else {}),
                **({"asset": {"type": "integer", "enum": list(range(1, count + 1)), "description": "載せる画像の番号"}} if count else {}),
                **({"icon": {"type": "string", "enum": list(icons), "description": "絵記号。" + "、".join(f"{k}={v}" for k, v in icons.items())}} if icons else {})}
        own = {"cards": {"type": "array", "minItems": 1, "maxItems": lim["cards"], "items": obj(card, tuple(card))}, **sourced}
        words = {"words": {"type": "array", "maxItems": lim["cards"], "description": "data_ref の文章の" + (
            "英訳。head、body、unit を英語で書く。数値と桁の単位は同じにする" if self.data["english"] else "言い換え。文体、情報量、言葉の決まりに合わせるときだけ使う。数値は変えず、省かない") + "。card は1から数えた番号",
            "items": obj({"card": {"type": "integer"}, **{k: card[k] for k in (("head", "body", "unit") if self.data["english"] else ("body",))}}, ("head", "body", "unit"))}} if self.card_refs and self.rewrites else {}
        bare = [str(i) for r in self.card_refs if icons for i, c in enumerate(self.cards_of(r), 1) if "icon" not in c]
        if bare:
            words["icons"] = {"type": "array", "maxItems": lim["cards"], "description": f"絵記号が選ばれていないカード（{'、'.join(bare)}番目）に付ける絵記号。card は1から数えた番号。" + card["icon"]["description"],
                              "items": obj({"card": {"type": "integer"}, "icon": {"type": "string", "enum": list(icons)}})}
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
            card = {"head": get("head"), "value": value, "unit": unit if value else "", "body": "\n".join(body), **{k: get(k) for k in ("target", "previous") if cell_number(get(k)) is not None}}
            if unit and not value:
                card["body"] = "\n".join(filter(None, [card["body"], unit]))
            sign = next((k for k, v in self.data["icons"].items() if v == row.get(rule.get("icon"))), None)
            card.update({"icon": sign} if sign else {})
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
            for i, pick in enumerate(args.get("icons", [])):
                if not 1 <= pick["card"] <= len(cards) or "icon" in cards[pick["card"] - 1]:
                    raise Refused(f"icons[{i}].card: 絵記号が選ばれていないカードの番号だけを書いてください。入力で選ばれた絵記号は変えられません")
                cards[pick["card"] - 1]["icon"] = pick["icon"]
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
            for key in ("target", "previous"):
                if card.get(key, "").strip():
                    if cell_number(card[key]) is None:
                        raise Refused(f"cards[{i}].{key}: 数字だけにしてください")
                    self.check_numbers([cell_number(card[key])], args, unit)
            self.watch(card.get("head", ""), card.get("body", ""))
            kept = {k: card[k].strip() for k in ("head", "value", "unit", "target", "previous", "body") if card.get(k, "").strip()}
            out.append({**kept, **({"image": card["asset"]} if "asset" in card else {}), **({"icon": card["icon"]} if "icon" in card else {})})
        if not all(out):
            raise Refused("cards: 中身のないカードがあります")
        photo = next((a for a in out if "image" in a and self.data["assets"][a["image"] - 1]["kind"] != "画像"), None)
        if photo:
            raise Refused("cards: カードに載せられるのは画像だけです。手描き、表、グラフは put_asset で置いてください")
        return out

    def reworded(self, cards, args, rule, keys=("head", "body", "unit")):
        """入力の文章の英訳か言い換え。数値は変えさせない。"""
        cards = [dict(c) for c in cards]
        for i, word in enumerate(args.get("words", [])):
            if not 1 <= word["card"] <= len(cards):
                raise Refused(f"words[{i}]: 番号は1から{len(cards)}までにしてください")
            card = cards[word["card"] - 1]
            if rule.get("verbatim") and not self.data["english"]:
                raise Refused("words: 利用者やお客様の言葉は、言い換えずにそのまま載せてください")
            for key in keys:
                if not word.get(key, "").strip():
                    continue
                if key not in card:
                    raise Refused(f"words[{i}].{key}: 元の入力にない項目です")
                if not (same_numbers if self.data["english"] else keeps_numbers)(card[key], word[key]):
                    raise Refused(f"words[{i}].{key}: 「{card[key][:60]}」と、数値か桁の単位が違います。同じ数値にし、省かないでください")
                self.watch(word[key])
                card[key] = word[key].strip()
        left = [str(i) for i, c in enumerate(cards, 1) if re.search(r"[ぁ-んァ-ヶ一-龠]", "".join(c.get(k, "") for k in keys))]
        if self.data["english"] and left and ("english", args["data_ref"]) not in self.tight:
            self.tight.add(("english", args["data_ref"]))
            raise Refused(f"words: {'、'.join(left)}番目が日本語のままです。words に英訳を書いてください。英語の表記がない固有名詞だけなら、そのままもう一度置いてください")
        return cards

    # 流れ図と時間軸
    def own_text(self, key, args, where=None):
        """フォームの短い文。英語の資料では、数値が同じ英訳に替えられる。フォームになければ、AIの文。"""
        given, text = self.content_value(key), args.get(where or key, "").strip()
        if given and not (self.data["english"] and text and same_numbers(given, text)):
            text = given.strip()
        if text and not given:
            self.watch(text)
        return text

    def words_arg(self, shape, limit):
        return {"words": {"type": "array", "maxItems": limit, "description": "data_ref の文章の" + ("英訳。数値は同じにする" if self.data["english"] else
                "言い換え。文体、情報量、言葉の決まりに合わせるときだけ使う。数値は変えず、省かない") + "。number は1から数えた番号", "items": obj({"number": {"type": "integer"}, **shape}, tuple(shape))}} if self.rewrites else {}

    def worded(self, rows, args, keys):
        """reworded を、段や項目にも使う。"""
        words = [{"card": w["number"], **{k: v for k, v in w.items() if k != "number"}} for w in args.get("words", [])]
        return self.reworded(rows, {**args, "words": words}, {}, keys)

    def flow_tool(self):
        lim, rule = self.limits, self.data["tools"]["put_flow"]
        style = {**BOX, "title": text_arg(lim["title"], "図の上の見出し。要らなければ空"), "source": text_arg(lim["source"], "出典。入力にあるときだけ")}
        if rule["shape"] != "cycle" and not self.group_value("direction"):
            style["direction"] = {"type": "string", "enum": ["horizontal", "vertical"], "description": "段が多いか、説明が長いときは vertical"}
        if "current" in rule:
            style["current"] = text_arg(lim["head"], "今の段の名前。入力にあるときだけ")
        for key, text in (("start", "最初の段の前に置く、始まりの言葉"), ("goal", "最後の段の後に置く、終わりの言葉"), ("center", "輪の中央の短い言葉")):
            if key in rule:
                style[key] = text_arg(lim["head"], text + "。要らなければ省く")
        if self.group_value("showNumbers") is None and not rule.get("numbered"):
            style["numbered"] = {"type": "boolean", "description": "段に番号を付ける"}
        words = {"head": text_arg(lim["head"]), "period": text_arg(lim["head"], "時期"), "body": text_arg(lim["body"]), "owner": text_arg(lim["head"], "担当")}
        limit = lim["cycle"] if rule["shape"] == "cycle" else lim["steps"]
        own = {"data_ref": {"type": "string", "enum": self.flow_refs}, **self.words_arg(words, lim["steps"])} if self.flow_refs else {
            "steps": {"type": "array", "minItems": 1, "maxItems": limit, "items": obj(words, ("period", "body", "owner"))}}
        return "put_flow", "流れ図を1つ置く。箱、矢印、番号、折り返しはアプリが描く。" + ("段は data_ref の入力から、アプリがそのまま写す。" if self.flow_refs else "段は起きる順に書く。入力にない段や担当を足さない。"), obj(
            {**style, **own}, tuple({**style, **own}.keys() - {*BOX, "title", "data_ref", "steps"}))

    def put_flow(self, args):
        rule, ref = self.data["tools"]["put_flow"], args.get("data_ref")
        owner = self.group_value("showOwner") != "いいえ"
        if ref:
            how = self.mapped("put_flow", self.form[ref])
            steps = [{k: row[c].strip() for k, c in how.items() if row.get(c)} for row in self.form[ref]["rows"]]
            heads = [s.get("head", "") for s in steps]
            steps = self.worded(steps, args, ("head", "period", "body", "owner"))
        else:
            steps = [{k: v.strip() for k, v in s.items() if v.strip()} for s in args["steps"]]
            heads = [s.get("head", "") for s in steps]
            if not all(heads):
                raise Refused("steps: 名前（head）のない段があります")
            self.watch(*(v for s in steps for v in s.values()))
        steps = [{k: v for k, v in s.items() if owner or k != "owner"} for s in steps]
        shape, options = rule["shape"], {}
        if shape == "cycle" and len(steps) > self.limits["cycle"]:
            self.note_missing("輪の形", f"段が{len(steps)}個あり、輪に並べられるのは{self.limits['cycle']}個までのため", "始まりから終わりへの流れ図にしました")
            shape = "arrow"
        direction = DIRECTIONS.get(self.group_value("direction")) or args.get("direction")
        if direction and shape != "cycle":
            options["direction"] = direction
        numbered = self.group_value("showNumbers")
        if numbered == "はい" or numbered is None and (rule.get("numbered") or args.get("numbered")):
            options["numbered"] = True
        options.update({k: text for k in ("start", "goal", "center") if k in rule and (k != "center" or shape == "cycle") and (text := self.own_text(rule[k], args, k))})
        if "current" in rule:
            given = self.content_value(rule["current"]) or args.get("current", "")
            found = next((i for i, h in enumerate(heads) if given and squeeze(h) == squeeze(given)), None)
            number = cell_number(re.sub(r"(番目|段目|段)$", "", plain(given).strip())) if given else None
            if found is None and isinstance(number, int) and 1 <= number <= len(steps):
                found = number - 1
            if found is not None:
                options["current"] = found
            elif self.content_value(rule["current"]):
                self.note_missing("今の段", f"「{given[:40]}」が全体の段にないため", "どの段も強調していません")
            elif given:
                raise Refused(f"current: 「{given[:40]}」がありません。{'、'.join(heads)} から選んでください")
        answer = self.add_part("flow", args, {"shape": shape, "title": args["title"], "source": self.quoted(args.get("source", ""), "source"), "steps": steps, **options})
        self.used |= {r for r, f in self.form.items() if f["layer"] == "content" and f["key"] in [rule.get(k) for k in ("current", "start", "goal", "center")]}
        return answer

    # 関係図
    def relation_refs(self):
        """要素の入力と、つながりの入力。"""
        links = self.data["tools"]["put_relation"].get("links")
        return (next((r for r, f in self.form.items() if self.mapped("put_relation", f) is not None), None),
                next((r for r, f in self.form.items() if links and f["layer"] == "content" and f["key"] == links), None))

    def relation_tool(self):
        lim, rule = self.limits, self.data["tools"]["put_relation"]
        form, (ref, tied), maps = rule["form"], self.relation_refs(), next(iter(rule["from"].values()))
        style = {**BOX, "title": text_arg(lim["title"], "図の上の見出し。要らなければ空"), "source": text_arg(lim["source"], "出典。入力にあるときだけ")}
        needs = []
        if form in ("tree", "graph", "lanes") and not self.group_value("direction"):
            style["direction"] = {"type": "string", "enum": ["down", "right"], "description": "上から下か、左から右。指示がなければ省く"}
        for key, text in (("center", "右端の箱に書く、結果の短い言葉。入力の言葉を使う" if form == "fishbone" else "中心（木では、いちばん上）に置く短い言葉。入力の言葉を使う"), ("overlap", "円の重なりに書く、共通することの短い言葉。入力になければ省く")):
            if key in rule and (self.data["english"] or not self.content_value(rule[key])):
                style[key] = text_arg(lim["head"], text)
                needs += [key] if key == "center" and not self.content_value(rule[key]) else []
        name = text_arg(lim["head"])
        words = {"head": name, "body": text_arg(lim["body"], "短い説明")}
        node, own = {"name": name, "body": words["body"]}, {}
        if "parent" in maps:
            node["parent"] = text_arg(lim["head"], "親の要素の名前。いちばん上なら省く")
        if "group" in maps:
            words["group"] = node["group"] = text_arg(lim["head"], "担当。入力にあるときだけ" if form == "lanes" else "まとめる区画の名前。入力にあるときだけ")
        if "answers" in rule:
            del node["body"]
            node.update({"question": text_arg(lim["body"], "条件。はい、いいえで答えられる文"), "yes": text_arg(lim["head"], "はいの先の名前"), "no": text_arg(lim["head"], "いいえの先の名前")})
        if "image" in maps and self.data["assets"] and not ref:
            node["asset"] = {"type": "integer", "enum": list(range(1, len(self.data["assets"]) + 1)), "description": "載せる画像の番号"}
        if ref or tied:
            own["data_ref"] = {"type": "string", "enum": [ref or tied]}
            own.update(self.words_arg(words, lim["nodes"]))
        if not ref and not tied:
            own["nodes"] = {"type": "array", "minItems": 1, "maxItems": lim["nodes"], "items": obj(node, tuple(node.keys() - {"name"}))}
        if "links" in rule and not tied:
            own["links"] = {"type": "array", "maxItems": lim["links"], "description": "つながり。要素の名前で指す。" + ("省くと、段の順につなぐ" if rule.get("chain") else "入力にあるものだけ"),
                            "items": obj({"from": name, "to": name, "label": text_arg(lim["label"], "線の短い名前")}, ("label",))}
        elif tied and self.rewrites:
            own["link_words"] = {"type": "array", "maxItems": lim["links"], "description": "線の名前の言い換えか英訳。number は1から数えた番号", "items": obj({"number": {"type": "integer"}, "label": text_arg(lim["label"])})}
        return "put_relation", "要素とつながりの図を1つ置く。箱の場所、線、矢印はアプリが計算する。" + ("要素とつながりは data_ref の入力から、アプリがそのまま写す。" if ref or tied else "入力にない要素とつながりを足さない。"), obj(
            {**style, **own}, tuple({**style, **own}.keys() - {*BOX, "title", "data_ref", "nodes", *needs}))

    def put_relation(self, args):
        rule, (ref, tied), maps = self.data["tools"]["put_relation"], self.relation_refs(), next(iter(self.data["tools"]["put_relation"]["from"].values()))
        form, answers = rule["form"], rule.get("answers", {})
        text = lambda row, key: (row.get(key) or "").strip() if isinstance(row.get(key) or "", str) else ""
        # 1. 要素
        if ref:
            rows = []
            for row in self.form[ref]["rows"]:
                body = [text(row, c) for c in maps["body"]] + ([f"{'Owner' if self.data['english'] else '担当'}: {text(row, maps['owner'])}"] if "owner" in maps and text(row, maps["owner"]) else [])
                rows.append({"head": text(row, maps["head"]), "body": "\n".join(filter(None, body)), "parent": text(row, maps.get("parent")), "group": text(row, maps.get("group")),
                             "asset": row[maps["image"]]["asset"] if isinstance(row.get(maps.get("image")), dict) else None, **{k: text(row, c) for k, c in answers.items()}})
        else:
            rows = [{"head": n["name"].strip(), "body": n.get("question" if answers else "body", "").strip(), "parent": n.get("parent", "").strip(), "group": n.get("group", "").strip(), "asset": n.get("asset"),
                     **{k: n.get(k, "").strip() for k in answers}} for n in args.get("nodes", [])]
            if not all(r["head"] for r in rows):
                raise Refused("nodes: 名前（name）のない要素があります")
            self.watch(*(r[k] for r in rows for k in ("head", "body")))
        blank, rows = [r for r in rows if not r["head"] and not r["body"]], [r for r in rows if r["head"] or r["body"]]
        known = {}
        for i, r in enumerate(rows):
            r["key"] = squeeze(r["head"])
            if r["key"] and r["key"] in known:
                self.note_missing(f"「{r['head'][:40]}」という名前", "同じ名前の要素が2つ以上あるため", "つながりは、先にある要素につなぎました")
            known.setdefault(r["key"] or f"#{i}", i)

        def find(name, where):
            """名前の指す要素。フォームにしかない名前は、利用者が書いたものなので要素に足す。"""
            if squeeze(name) not in known:
                if where:
                    raise Refused(f"{where}: 「{name[:40]}」という要素がありません。nodes の name をそのまま書いてください")
                known[squeeze(name)] = len(rows)
                rows.append({"head": name, "body": "", "parent": "", "group": "", "asset": None, "key": squeeze(name), "added": True})
            return known[squeeze(name)]
        # 2. つながり
        links, told = [], set()

        def tie(a, b, label):
            if a == b:
                self.note_missing(f"「{rows[a]['head'][:40]}」から自分へのつながり", "元と先が同じため", "線を引いていません")
            elif (a, b, label) not in told:
                told.add((a, b, label))
                links.append({"from": a, "to": b, **({"label": label} if label else {})})
        given = list(rows)
        for i, r in enumerate(given):
            for key, label in zip(("yes", "no"), ("Yes", "No") if self.data["english"] else ("はい", "いいえ")):
                if r.get(key):
                    tie(i, find(r[key], ""), label)
            if r["parent"] and "links" in rule:  # つながりの図では、親からの線にする
                tie(find(r["parent"], "" if ref else f"nodes[{i}].parent"), i, "")
        if tied:
            named = {w["number"]: w["label"].strip() for w in args.get("link_words", [])}
            for i, row in enumerate(self.form[tied]["rows"], 1):
                a, b, label = text(row, "from"), text(row, "to"), text(row, "label")
                if named.get(i) and label:
                    if not (same_numbers if self.data["english"] else keeps_numbers)(label, named[i]):
                        raise Refused(f"link_words: {i}番目の数値が「{label[:40]}」と違います")
                    label = named[i]
                if a and b:
                    tie(find(a, ""), find(b, ""), label)
                else:
                    self.note_missing(f"{i}番目のつながり", "元か先が空のため", "線を引いていません")
            left = [str(i) for i, row in enumerate(self.form[tied]["rows"], 1) if i not in named and re.search(r"[ぁ-んァ-ヶ一-龠]", text(row, "label"))]
            if self.data["english"] and left and ("english", tied) not in self.tight:
                self.tight.add(("english", tied))
                raise Refused(f"link_words: {'、'.join(left)}番目の線の名前が日本語のままです。英訳を書いてください")
            self.used.add(tied)
        for i, link in enumerate(args.get("links", [])):
            self.watch(link.get("label", ""))
            tie(find(link["from"], f"links[{i}].from"), find(link["to"], f"links[{i}].to"), link.get("label", "").strip())
        if rule.get("chain") and not links:
            links = [{"from": i, "to": i + 1} for i in range(len(rows) - 1)]
        # 3. 親。輪になったつながりは、そこで切る。
        parents = {}
        if "parent" in maps and "links" not in rule:
            for i, r in enumerate(given):
                if r["parent"]:
                    parents[i] = find(r["parent"], "" if ref else f"nodes[{i}].parent")
            for i in list(parents):
                seen, at = {i}, parents.get(i)
                while at is not None and at not in seen:
                    seen.add(at)
                    at = parents.get(at)
                if at == i:
                    del parents[i]
                    self.note_missing(f"「{rows[i]['head'][:40]}」の親", "親のつながりが輪になっているため", "いちばん上に置きました")
        if not rows:
            raise Refused("要素が1つもありません。report_missing で知らせてください")
        if len(rows) > self.limits["nodes"] or len(links) > self.limits["links"]:
            raise Refused(f"要素は{self.limits['nodes']}個、つながりは{self.limits['links']}本までです（今は{len(rows)}個と{len(links)}本）。report_missing で、ページを分けるよう知らせてください")
        if "group" in maps and form == "graph":
            # 区画の名前が要素にもあれば、上の区画をたどって「親 / 子」と書く。線のない区画の行は、箱にしない。
            held = {squeeze(r["group"]) for r in rows if r["group"]}
            ends = {k for link in links for k in (link["from"], link["to"])}
            drop = [i for i, r in enumerate(rows) if r["key"] in held and i not in ends]

            def path(r, depth=0):
                up = rows[known[squeeze(r["group"])]] if squeeze(r["group"]) in known else None
                return " / ".join(filter(None, [path(up, depth + 1) if up and depth < 4 else "", r["group"]]))
            zones = [path(r) for r in rows]
            for r, zone in zip(rows, zones):
                r["zone"] = zone[-self.limits["head"]:]
            for i, r in enumerate(rows):
                if r["key"] in held and i in ends:
                    r["zone"] = " / ".join(filter(None, [r["zone"], r["head"]]))[:self.limits["head"]]
            keep = [i for i in range(len(rows)) if i not in drop]
            if keep:
                for i in drop:
                    if rows[i]["body"]:
                        self.note_missing(f"「{rows[i]['head'][:40]}」の説明", "区画の名前として使ったため", "説明は載せていません")
                new = {old: n for n, old in enumerate(keep)}
                rows, links = [rows[i] for i in keep], [{**k, "from": new[k["from"]], "to": new[k["to"]]} for k in links]
            for r in rows:
                r["group"] = r["zone"]
        # 4. 言い換えと画像
        if ref or tied:
            plain_rows = [{k: r[k] for k in ("head", "body", "group") if r[k]} for r in rows]
            worded = self.worded(plain_rows, {**args, "data_ref": ref or tied}, ("head", "body", "group"))
        else:
            worded = [{k: r[k] for k in ("head", "body", "group") if r[k]} for r in rows]
        nodes = []
        for i, (r, w) in enumerate(zip(rows, worded)):
            node = {**w, **({"parent": parents[i]} if i in parents else {}), **({"ask": True} if answers and (r.get("yes") or r.get("no")) else {})}
            if form not in ("graph", "lanes"):
                node.pop("group", None)
            if r["asset"]:
                if r["asset"] in self.placed:
                    raise Refused(f"画像 {r['asset']} はもう置いてあります")
                node["image"] = r["asset"]
            nodes.append(node)
        if answers:
            lacks = [r["head"] or r["body"] for r in given if r["body"] and not (r.get("yes") and r.get("no"))]
            if lacks:
                self.note_missing("、".join(lacks)[:120] + " の分かれた先", "「はい」か「いいえ」の先が入力にないため", "ある線だけを引きました")
        options = {}
        direction = {"上から下": "down", "左から右": "right"}.get(self.group_value("direction")) or args.get("direction") or rule.get("direction")
        if direction and form in ("tree", "graph", "lanes"):
            options["direction"] = direction
        for key in ("center", "overlap"):
            if key in rule:
                value = self.own_text(rule[key], args, key)[:self.limits["head"]]
                options.update({key: value} if value else {})
        if form == "venn" and not 2 <= len(nodes) <= 3:
            if len(nodes) < 2:
                raise Refused("円が1つだけでは、重なりを示せません。report_missing で知らせてください")
            self.note_missing("ベン図", f"円が{len(nodes)}個あり、重なりを正しく描けるのは3個までのため", "中心と周りの図にしました")
            form = "hub"
            options = {"center": options.get("overlap") or ("In common" if self.data["english"] else "共通すること")}
        if form in ("graph", "lanes", "network"):
            options["links"] = links
            if self.group_value("showLabels") == "いいえ":
                options["showLabels"] = False
        if form in ("mind", "hub", "fishbone") and not options.get("center"):
            raise Refused("center: 結果の言葉を、入力から選んで書いてください" if form == "fishbone" else "center: 中心の言葉を、入力から選んで書いてください")
        answer = self.add_part("relation", args, {"form": form, "title": args["title"], "source": self.quoted(args.get("source", ""), "source"), **options, "nodes": nodes})
        self.placed |= {n["image"] for n in nodes if "image" in n}
        self.used |= {r for r, f in self.form.items() if f["layer"] == "content" and f["key"] in (rule.get("center"), rule.get("overlap"))} | ({ref} if ref else set())
        return answer

    # 枠の図
    def frame_ref(self):
        return next((r for r, f in self.form.items() if self.mapped("put_frame", f) is not None), None)

    def frame_style(self, axes):
        lim = self.limits
        return {**BOX, "title": text_arg(lim["title"], "図の上の見出し。要らなければ空"), "source": text_arg(lim["source"], "出典。入力にあるときだけ"),
                **({f"{a}_axis": text_arg(lim["label"], f"{n}の名前") for a, n in (("x", "横軸。右ほど大きい向き。単位も書く"), ("y", "縦軸。上ほど大きい向き。単位も書く")) if self.data["english"] or not self.content_value(f"{a}Axis")} if axes else {})}

    def frame_axes(self, args):
        """軸の名前。フォームにあれば、それを使う。"""
        out = {f"{a}Axis": self.own_text(f"{a}Axis", args, f"{a}_axis")[:self.limits["label"]] for a in "xy"}
        self.used |= {r for r, f in self.form.items() if f["layer"] == "content" and f["key"] in out}
        return {k: v for k, v in out.items() if v}

    def frame_tool(self):
        lim, form = self.limits, self.data["tools"]["put_frame"]["form"]
        names, ref = self.data["frames"][form]["heads"], self.frame_ref()
        cell = {"cell": {"type": "string", "enum": names}, "body": text_arg(lim["body"], "1行に1項目")}
        style = self.frame_style(form == "matrix")
        if form == "matrix":
            style["names"] = {"type": "array", "maxItems": len(names), "description": "区画に付ける短い名前。入力から言えるときだけ", "items": obj({"cell": cell["cell"], "name": text_arg(lim["head"])})}
        own = {"cells": {"type": "array", "minItems": 0 if ref else 1, "maxItems": len(names), "description": "フォームで空いている区画の、notes や blocks にある中身" if ref else "入力にある区画だけ", "items": obj(cell)}}
        if ref:
            own.update({"data_ref": {"type": "string", "enum": [ref]}, **self.words_arg({"body": text_arg(lim["body"])}, lim["rows"])})
        return "put_frame", "決まった並びの区画の図を1つ置く。区画の名前、並び、線はアプリが描く。" + ("フォームの中身は data_ref から、アプリがそのまま写す。" if ref else "入力にない中身を作らない。"), obj(
            {**style, **own}, tuple({**style, **own}.keys() - ({*BOX, "title", "data_ref"} | (set() if ref else {"cells"}))))

    def put_frame(self, args):
        form = self.data["tools"]["put_frame"]["form"]
        if form == "map":
            return self.put_map(args)
        names, ref = self.data["frames"][form]["heads"], args.get("data_ref")
        bodies, heads = {}, {}
        if ref:
            how, field = self.mapped("put_frame", self.form[ref]), self.form[ref]
            rows = self.worded([{"body": (r.get(how["body"]) or "").strip()} for r in field["rows"]], args, ("body",))
            for row, new in zip(field["rows"], rows):
                name = row.get(how["cell"], "")
                if name in names and new["body"]:
                    bodies[name] = "\n".join(filter(None, [bodies.get(name), new["body"]]))
                elif new["body"]:
                    self.note_missing(f"「{new['body'][:30]}」の区画", "区画が選ばれていないため", "図に載せていません")
        for cell in args.get("cells", []):
            if not cell["body"].strip():
                continue
            if cell["cell"] in bodies:
                raise Refused(f"cells: 「{cell['cell']}」は" + ("フォームにあります。書き写さずに data_ref を使ってください" if ref else "2回あります。1つにまとめてください"))
            self.watch(cell["body"])
            bodies[cell["cell"]] = cell["body"].strip()
        if not bodies:
            raise Refused("中身のある区画がありません。report_missing で知らせてください")
        for item in args.get("names", []):
            self.watch(item["name"])
            heads[item["cell"]] = item["name"].strip()
        empty = [n for n in names if n not in bodies]
        cells = [{k: v for k, v in (("head", heads.get(n)), ("body", bodies.get(n))) if v} for n in names]
        answer = self.add_part("frame", args, {"form": form, "title": args["title"], "source": self.group_value("source") or self.quoted(args.get("source", ""), "source"), **(self.frame_axes(args) if form == "matrix" else {}), "cells": cells})
        if empty:
            self.note_missing("、".join(empty), "入力にないため", "区画の名前だけを置き、中は空けました")
        return answer

    def map_tool(self):
        lim, ref = self.limits, self.frame_ref()
        order = lambda axis: {"type": "array", "items": {"type": "string"}, "maxItems": lim["points"], "description": f"{axis}へ並ぶ順の名前。数値がなく、入力に順番が書かれているときだけ、書かれた並びのまま"}
        own = {"data_ref": {"type": "string", "enum": [ref]}} if ref else {"points": {"type": "array", "minItems": 1, "maxItems": lim["points"], "items": obj({"name": text_arg(lim["label"]), "x": {"type": "number"}, "y": {"type": "number"}}, ("x", "y"))}}
        style = {**self.frame_style(True), "own": text_arg(lim["label"], "強調する、自社などの名前"), "x_order": order("左から右"), "y_order": order("下から上")}
        names = {"names": {"type": "array", "maxItems": lim["points"], "description": "点の名前の英訳", "items": obj({"from": text_arg(lim["label"]), "to": text_arg(lim["label"])})}} if self.data["english"] else {}
        return "put_frame", "2つの軸の図に点を置く。位置は、入力の数値か順番からアプリが計算する。座標を推測しない。" + ("数値は data_ref の入力から、アプリがそのまま写す。" if ref else ""), obj(
            {**style, **own, **names}, tuple({**style, **names}.keys() - {*BOX, "title", *(f"{a}_axis" for a in "xy" if not self.content_value(f"{a}Axis"))}))

    def check_order(self, names, where):
        """並び順が、入力のどこかにその順で書かれているか。名前を並べただけの文は、順番とみなさない。"""
        found = re.compile("|".join(sorted((re.escape(squeeze(n)) for n in names), key=len, reverse=True)))
        cue = re.compile(r"順|[<>＜＞→≦≧]|(高|低|安|大き|小さ|多|少な|新し|古|強|弱|近|遠|右|左|上|下|広|狭).{0,6}から")
        for text in self.data["texts"].values():
            for part in re.split(r"[\n。]|\\n", text):
                run = found.findall(squeeze(part))
                size = len(names)
                want = [squeeze(n) for n in names]
                if cue.search(part) and any(run[i:i + size] in (want, want[::-1]) for i in range(len(run) - size + 1)):
                    return
        raise Refused(f"{where}: 「{'、'.join(names)[:80]}」という並びは入力にありません。並び順を推測せず、数値も順番もなければ report_missing で知らせてください")

    def put_map(self, args):
        ref, lost = args.get("data_ref"), {}
        if ref:
            how = self.mapped("put_frame", self.form[ref])
            rows = [{"name": (r.get(how["name"]) or "").strip(), **{k: cell_number(r.get(how[k]) or "") for k in "xy"}} for r in self.form[ref]["rows"]]
        else:
            rows = [{"name": p["name"].strip(), "x": p.get("x"), "y": p.get("y")} for p in args["points"]]
            for k in "xy":
                self.check_numbers([p[k] for p in rows if p[k] is not None], {"sources": [r for r in self.sources if self.sources[r]] or list(self.sources)}, label_unit(args.get(f"{k}_axis", "")))
            self.watch(*(p["name"] for p in rows))
        ordinal = []
        for axis, label in (("x", "横"), ("y", "縦")):
            order = [n.strip() for n in args.get(f"{axis}_order", [])]
            if any(p[axis] is not None for p in rows):
                if order:
                    raise Refused(f"{axis}_order: 数値があるので、順番は使えません")
            elif order:
                unknown = [n for n in order if squeeze(n) not in {squeeze(p["name"]) for p in rows}]
                if unknown or len(set(map(squeeze, order))) < len(order) or len(order) < 2:
                    raise Refused(f"{axis}_order: {'「' + unknown[0] + '」がありません' if unknown else '同じ名前を2回書かず、2つ以上並べてください'}")
                self.check_order(order, f"{axis}_order")
                rank = {squeeze(n): i for i, n in enumerate(order, 1)}
                for p in rows:
                    p[axis] = rank.get(squeeze(p["name"]))
                ordinal.append(axis)
        good = [p for p in rows if p["x"] is not None and p["y"] is not None]
        if not good:
            raise Refused("位置の決まる点がありません。位置は推測できないので、縦と横のそれぞれに、数値か、入力に書かれた順番が要ります。report_missing で利用者に知らせ、図なしで構成してください")
        for i, p in enumerate(rows, 1):
            if p not in good:
                self.note_missing(f"「{p['name'] or f'{i}行目'}」の位置", "横か縦の数値も順番もないため", "図に載せていません")
        shown = {squeeze(n["from"]): n["to"].strip() for n in args.get("names", [])}
        points = [{"head": shown.get(squeeze(p["name"])) or p["name"], "x": p["x"], "y": p["y"]} for p in good]
        own = self.content_value("own") or args.get("own", "")
        at = next((i for i, p in enumerate(good) if own and squeeze(p["name"]) == squeeze(own)), None)
        if own and at is None:
            if not self.content_value("own"):
                raise Refused(f"own: 「{own[:40]}」がありません")
            self.note_missing(f"「{own[:40]}」の強調", "図の点に同じ名前がないため", "どの点も強調していません")
        answer = self.add_part("frame", args, {"form": "map", "title": args["title"], "source": self.group_value("source") or self.quoted(args.get("source", ""), "source"), **self.frame_axes(args),
                                               "points": points, **({"own": at} if at is not None else {}), **({"ordinal": ordinal} if ordinal else {})})
        self.used |= {r for r, f in self.form.items() if f["layer"] == "content" and f["key"] == "own"}
        return answer

    def spans_of(self, ref):
        """日付のある行と、使えない行の理由。"""
        field, how = self.form[ref], self.mapped("put_timeline", self.form[ref])
        labels = {c["key"]: c["label"] for c in field["columns"]}
        good, bad = [], []
        for i, row in enumerate((r for r in field["raw"] if isinstance(r, dict) and any(isinstance(v, str) and v.strip() for v in r.values())), 1):
            get = lambda key: (row.get(how.get(key)) or "").strip()
            name = get("head") or f"{i}行目"
            if not date_parts(get("date")):
                bad.append((name, f"{labels[how['date']]}が空のため"))
            elif get("end") and (date_parts(get("date"))[0], *(v or 1 for v in date_parts(get("date"))[1:])) > period_end(get("end")):
                bad.append((name, "終了が開始より前のため"))
            else:
                good.append({k: get(k) for k in how if get(k)})
        return good, bad

    def timeline_tool(self, sourced):
        lim, rule = self.limits, self.data["tools"]["put_timeline"]
        style = {**BOX, "title": text_arg(lim["title"], "図の上の見出し。要らなければ空"), "source": text_arg(lim["source"], "出典。入力にあるときだけ")}
        spans = rule["form"] != "list"
        if not spans and not self.group_value("direction"):
            style["direction"] = {"type": "string", "enum": ["horizontal", "vertical"], "description": "横は8件くらいまで。説明が長いときは vertical"}
        if spans and not self.group_value("periodUnit"):
            style["unit"] = {"type": "string", "enum": list(PERIODS.values()), "description": "目盛りの単位。省くと、期間の長さから決まる"}
        words = {"head": text_arg(lim["head"]), **({"lane": text_arg(lim["head"], "分野か担当")} if spans else {"body": text_arg(lim["body"])})}
        day = text_arg(10, "2027、2027-04、2027-04-01 のどれか。年が入力になければ --04-01 か --04")
        row = {"date": day, **({"end": day} if spans else {}), **words}
        marks = {"milestones": {"type": "array", "maxItems": lim["items"], "description": "節目の日", "items": obj({"date": day, "head": text_arg(lim["head"])})}} if "milestones" in rule else {}
        own = {"data_ref": {"type": "string", "enum": self.time_refs}, **self.words_arg(words, lim["items"])} if self.time_refs else {
            "items": {"type": "array", "minItems": 1, "maxItems": lim["items"], "items": obj(row, tuple(row.keys() - {"date", "head"}))}, **marks, **sourced}
        return "put_timeline", "時間軸を1つ置く。日付の順、目盛り、棒の長さはアプリが計算する。" + ("日付は data_ref の入力から、アプリがそのまま写す。" if self.time_refs else "入力にない日付は置けない。期間の終わりが分からなければ end を省く。"), obj(
            {**style, **own}, tuple({**style, **own}.keys() - {*BOX, "title", "data_ref", "items", "sources"}))

    def check_dates(self, rows, args, where):
        """指示にある日付だけを認める。年、月、日のそれぞれの数を照らし合わせる。"""
        texts = [self.data["texts"][r] for r in args["sources"]]
        known = [n for t in texts for n in numbers(t) + numbers(western(t))] + [(m, 1) for t in texts for m in spelled(t)]
        for i, row in enumerate(rows):
            for key in ("date", "end"):
                value = row.get(key, "")
                if not value:
                    continue
                parts = date_parts(value)
                if not parts:
                    raise Refused(f"{where}[{i}].{key}: 「{value}」は日付ではありません。2027-04-01、2027-04、2027、年がなければ --04-01 のように書いてください")
                lost = next((f"{n}{unit}" for n, unit in zip(parts, "年月日") if n is not None and not has_number(n, known)), None)
                if lost:
                    raise Refused(f"{where}[{i}].{key}: {lost} は {'、'.join(args['sources'])} にありません。入力にある日付だけを使い、なければ report_missing で知らせてください")

    def put_timeline(self, args):
        rule, ref = self.data["tools"]["put_timeline"], args.get("data_ref")
        owner = self.group_value("showOwner") != "いいえ" or rule["form"] == "lanes"
        keys = ("head", "lane", "body")
        if ref:
            items, bad = self.spans_of(ref)
            for name, reason in bad:
                self.note_missing(f"「{name}」の日付", reason, "時間軸に載せていません")
            items = self.worded(items, args, keys)
            marks = []
            for field in (f for f in self.form.values() if f["layer"] == "content" and f["key"] == rule.get("milestones")):
                rows = [(r.get("date") or "", (r.get("name") or "").strip()) for r in field["raw"]]
                marks = [{"date": d, **({"head": n} if n else {})} for d, n in rows if date_parts(d)]
                for name in [n for d, n in rows if n and not date_parts(d)]:
                    self.note_missing(f"節目「{name}」の日付", "日付が空のため", "時間軸に載せていません")
        else:
            clean = lambda rows: [{k: v.strip() for k, v in r.items() if v.strip()} for r in rows]
            items, marks = clean(args["items"]), clean(args.get("milestones", []))
            for rows, where in ((items, "items"), (marks, "milestones")):
                if not all(r.get("date") for r in rows):
                    raise Refused(f"{where}: 日付のない行があります")
                self.check_dates(rows, args, where)
            self.watch(*(r[k] for r in [*items, *marks] for k in keys if k in r))
        years = {date_parts(r[k])[0] is None for r in [*items, *marks] for k in ("date", "end") if k in r}
        if len(years) > 1:
            raise Refused("items: 日付は、全部に年を付けるか、全部を年なしにしてください")
        order = next((i for i, r in enumerate(items) if "end" in r and years == {False} and (date_parts(r["date"])[0], *(v or 1 for v in date_parts(r["date"])[1:])) > period_end(r["end"])), None)
        if order is not None:
            raise Refused(f"items[{order}]: 終了が開始より前です")
        items = [{k: v for k, v in r.items() if owner or k != "lane"} for r in items]
        direction = DIRECTIONS.get(self.group_value("direction")) or args.get("direction")
        unit = PERIODS.get(self.group_value("periodUnit")) or args.get("unit")
        answer = self.add_part("timeline", args, {"form": rule["form"], "title": args["title"], "source": self.quoted(args.get("source", ""), "source"), "items": items,
                                                  **({"milestones": marks} if marks else {}), **({"direction": direction} if direction and rule["form"] == "list" else {}), **({"unit": unit} if unit and rule["form"] != "list" else {})})
        self.used |= {r for r, f in self.form.items() if f["layer"] == "content" and f["key"] == rule.get("milestones")}
        return answer

    def gauge_tool(self, rule, sourced, labels):
        lim, given = self.limits, {f["key"] for f in self.content()}
        names = {"value": "示す値", "min": "下限。入力になければ省く（0になる）", "max": "上限。単位が % のほかは必要", "target": "目標。入力にあるときだけ"}
        own = {k: {"type": "number", "description": names[k]} for k in rule["fields"] if k not in given}
        style = {**BOX, "title": text_arg(lim["title"]), "label": text_arg(lim["label"], "値の短い名前"), "unit": text_arg(lim["unit"], "入力にある単位"), "source": text_arg(lim["source"], "出典。入力にあるときだけ")}
        return "put_chart", "値が範囲のどこにあるかを示すゲージを1つ置く。" + ("フォームにある値は、アプリがそのまま写す。" if given & set(rule["fields"]) else "") + "入力にない数値は置けない。", obj(
            {**style, **own, **(sourced if own else {}), **labels}, tuple(k for k in ("label", "unit", "source", "labels", "min", "max", "target", "sources") if k != "sources" or "value" in given))

    def put_gauge(self, args):
        rule = self.data["tools"]["put_chart"]["fields"]
        unit = self.group_value("unit") or self.quoted(args.get("unit", ""), "unit")
        form = {k: cell_number(v) for k in rule if (v := self.content_value(k))}
        more = {k: args[k] for k in rule if k in args}
        if more:
            self.check_numbers(more.values(), {"sources": args.get("sources") or list(self.sources)}, unit)
        data = {**more, **form}
        if "max" not in data and plain(unit).strip() == "%":
            data["max"] = 100
        instead = "。report_missing で利用者に知らせ、ゲージなしで構成してください"
        if "max" not in data:
            raise Refused(f"max: 上限が入力にありません{instead}")
        if data["max"] <= data.get("min", 0):
            raise Refused(f"上限が下限より大きくありません{instead}")
        value = data.pop("value")
        self.watch(args.get("label", ""))
        answer = self.add_part("chart", args, {"kind": "gauge", "direction": "vertical", "title": args["title"], "unit": unit, "source": self.group_value("source") or self.quoted(args.get("source", ""), "source"), "showValues": True,
                                               "categories": [args.get("label", "").strip()], "series": [{"name": "", "values": [value]}], "emphasis": [], **data})
        self.used |= {r for r, f in self.form.items() if f["layer"] == "content" and f["key"] in rule}
        return answer

    def points_of(self, ref):
        """行の入力の点。横か縦の値がない行は、名前を返す。"""
        how, good, lost = self.mapped("put_chart", self.form[ref]), [], []
        for i, row in enumerate(self.form[ref]["rows"], 1):
            point = {k: cell_number(row.get(c) or "") if k != "name" else (row.get(c) or "").strip() for k, c in how.items()}
            (lost if None in point.values() else good).append(point if None not in point.values() else point["name"] or f"{i}行目")
        return good, lost

    def put_points(self, args):
        """散布図とバブル。1つ目の系列が横、2つ目が縦、3つ目が円の量。"""
        keys, unit = ["x", "y", *(["size"] if args["kind"] == "bubble" else [])], self.group_value("unit") or self.quoted(args.get("unit", ""), "unit")
        points, lost = self.points_of(args["data_ref"]) if "data_ref" in args else (args["points"], [])
        if "data_ref" not in args:
            for k in keys:
                self.check_numbers([p[k] for p in points], args, unit or label_unit(args.get(f"{k}_axis", "")))
            self.watch(*(p["name"] for p in points))
        for name in lost:
            self.note_missing(f"「{name}」の値", "横、縦、量のどれかがないため", "グラフに載せていません")
        if not points:
            raise Refused("点が1つもありません。report_missing で知らせてください")
        if "size" in keys and any(p["size"] < 0 for p in points):
            raise Refused("負の量は、円の大きさにできません。report_missing で利用者に知らせ、グラフなしで構成してください")
        names = [self.own_text({"x": "xAxis", "y": "yAxis", "size": "sizeLabel"}[k], args, f"{k}_axis") for k in keys]
        answer = self.add_part("chart", args, {"kind": args["kind"], "direction": "vertical", "title": args["title"], "unit": unit, "source": self.group_value("source") or self.quoted(args.get("source", ""), "source"),
                                               "showValues": self.shows_values(), "categories": [p["name"] for p in points], "series": [{"name": n[:self.limits["label"]], "values": [p[k] for p in points]} for n, k in zip(names, keys)],
                                               "emphasis": self.named(args.get("emphasis", []), [p["name"] for p in points], "emphasis")})
        self.used |= {r for r, f in self.form.items() if f["layer"] == "content" and f["key"] in ("xAxis", "yAxis", "sizeLabel")}
        return answer

    def shows_values(self):
        return next((f["raw"] for f in self.form.values() if f["layer"] == "group" and f["key"] == "showValues"), True)

    def put_flows(self, args):
        """サンキー図。項目が元、targets が先、系列が量。"""
        unit, most = self.group_value("unit") or self.quoted(args.get("unit", ""), "unit"), self.limits["label"]
        instead = "。report_missing で利用者に知らせ、グラフなしで構成してください"
        if "data_ref" in args:
            how, rows = self.mapped("put_chart", self.form[args["data_ref"]]), []
            for i, row in enumerate(self.form[args["data_ref"]]["rows"], 1):
                a, b, value = (row.get(how["from"]) or "").strip(), (row.get(how["to"]) or "").strip(), cell_number(row.get(how["value"]) or "")
                if not a or not b or value is None:
                    self.note_missing(f"{i}番目の流れ（{a or '元なし'} → {b or '先なし'}）"[:200], "元、先、量のどれかがないため", "図に載せていません")
                else:
                    rows.append((a, b, value))
        else:
            rows = [(f["from"].strip(), f["to"].strip(), f["value"]) for f in args["flows"]]
            self.check_numbers([r[2] for r in rows], args, unit)
            self.watch(*(t for r in rows for t in r[:2]))
        if any(r[2] < 0 for r in rows) or not any(r[2] > 0 for r in rows):
            raise Refused(f"量が1つもないか、負の量があり、流れの図にできません{instead}")
        if len(rows) > self.limits["flows"]:
            raise Refused(f"流れは{self.limits['flows']}本までです（今は{len(rows)}本）{instead}")
        if any(len(t) > most for r in rows for t in r[:2]):
            raise Refused(f"元と先の名前は{most}文字までです{instead}")
        # 先から元へ戻る流れは、左から右への図にできない。
        ends = [(squeeze(a), squeeze(b)) for a, b, v in rows if v]
        left = {n for pair in ends for n in pair}
        while left:
            start = {n for n in left if not any(b == n and a in left for a, b in ends)}
            if not start:
                names = "、".join(dict.fromkeys(t for r in rows for t in r[:2] if squeeze(t) in left))[:120]
                raise Refused(f"流れが元の場所に戻っています（{names}）。左から右への図にできません{instead}")
            left -= start
        names = list(dict.fromkeys(t for r in rows for t in r[:2]))
        marked = {names[i] for i in self.named(args.get("emphasis", []), names, "emphasis")}
        return self.add_part("chart", args, {"kind": "sankey", "direction": "vertical", "title": args["title"], "unit": unit, "source": self.group_value("source") or self.quoted(args.get("source", ""), "source"), "showValues": self.shows_values(),
                                             "categories": [r[0] for r in rows], "targets": [r[1] for r in rows], "series": [{"name": "", "values": [r[2] for r in rows]}], "emphasis": [i for i, r in enumerate(rows) if marked & set(r[:2])]})

    def put_chart(self, args):
        if "fields" in self.data["tools"]["put_chart"]:
            return self.put_gauge(args)
        if args["kind"] == "sankey":
            return self.put_flows(args)
        if args["kind"] in ("scatter", "bubble"):
            return self.put_points(args)
        unit = self.group_value("unit") or self.quoted(args.get("unit", ""), "unit")
        if "values" in args:
            categories, series = [""] * len(args["values"]), [{"name": "", "values": args["values"]}]
            self.check_numbers(args["values"], args, unit)
        elif args["kind"] == "box" and "groups" in args:
            count = max(len(g["values"]) for g in args["groups"])
            categories, series = [""] * count, [{"name": g["name"], "values": g["values"] + [None] * (count - len(g["values"]))} for g in args["groups"]]
            self.check_numbers([v for g in args["groups"] for v in g["values"]], args, unit)
            self.watch(*(g["name"] for g in args["groups"]))
        elif "data_ref" in args:
            shown = self.form[args["data_ref"]]["shown"]
            rows = [r for r in shown["rows"] if r[0].strip() or args["kind"] in ("histogram", "box")]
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
        show = self.shows_values()
        return self.add_part("chart", args, {"kind": args["kind"], "direction": options.pop("direction", None) or self.content_value("direction") or args.get("direction", "vertical"),
                                      "title": args["title"], "unit": unit, "source": self.group_value("source") or self.quoted(args.get("source", ""), "source"),
                                      "showValues": show, "categories": categories, "series": series,
                                      "emphasis": self.named(marked or args.get("emphasis", []), categories, "emphasis"), **options})

    def setting(self, args, out, key, name, label, good, reason):
        """グラフの数値の設定。フォームの値が使えないときは、理由を知らせて省く。"""
        given = self.content_value(key)
        value = cell_number(given) if given else args.get(name)
        if value is None:
            return
        if not good(value):
            if not given:
                raise Refused(f"{name}: {reason}、使えません")
            self.note_missing(label, reason, "この設定を使わず、アプリが決めました")
            self.used |= {r for r, f in self.form.items() if f["layer"] == "content" and f["key"] == key}
        elif not given and not has_number(value, self.all_numbers):
            raise Refused(f"{name}: {value:g} は入力にありません。省いてください")
        else:
            out[key] = value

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
        if kind in ("histogram", "waterfall", "pareto", "funnel", "treemap") and len(series) > 1:
            self.note_missing("、".join(s["name"] for s in series[1:]), "このグラフは1つの系列だけを描くため", f"「{series[0]['name']}」だけを使いました")
            series = series[:1]
            values = [v for v in series[0]["values"] if v is not None]
        if kind in ("pareto", "funnel", "radar", "treemap") and any(v < 0 for v in values) or kind in ("pareto", "funnel", "treemap") and not any(v > 0 for v in values):
            raise Refused(f"負の値か、0だけの数値は、このグラフにできません{instead}")
        if kind == "treemap":
            given = next(((r, f) for r, f in self.form.items() if f["layer"] == "content" and f["key"] == "groups"), None)
            groups = args.get("groups", [])
            if groups and len(groups) != len(categories):
                raise Refused(f"groups: 項目と同じ{len(categories)}個にしてください")
            if given:
                named = {squeeze(row["name"]): row["group"][:self.limits["label"]] for row in given[1]["rows"] if row.get("name") and row.get("group")}
                groups = [named.get(squeeze(c), "") for c in categories]
                lost = [row["name"] for row in given[1]["rows"] if row.get("name") and squeeze(row["name"]) not in map(squeeze, categories)]
                if lost:
                    self.note_missing("、".join(lost)[:150] + " の分類", "数値の表に、同じ名前の項目がないため", "分類に使っていません")
                self.used.add(given[0])
            out.update({"groups": groups} if any(g.strip() for g in groups) else {})
        if kind == "radar" and not 3 <= len(categories) <= self.limits["radar"]:
            raise Refused(f"レーダーの項目は3個から{self.limits['radar']}個までです（今は{len(categories)}個）{instead}")
        number = lambda key, name, label, good, reason: self.setting(args, out, key, name, label, good, reason)
        if "max_value" in allowed:
            number("maxValue", "max_value", "最大の値", lambda v: v > 0 and v >= max(values), "どれかの値より小さいため")
        if "bin_width" in allowed:
            number("binWidth", "bin_width", "区間の幅", lambda v: v > 0 and (max(values) - min(values)) / v < 58, "0以下か、区間が多くなりすぎるため")
        if "threshold" in allowed:
            number("threshold", "threshold", "目安の線", lambda v: 0 < v <= 100, "0より大きく100以下ではないため")
        if "show_rate" in allowed and (self.content_value("showRate") is False or self.content_value("showRate") is None and args.get("show_rate") is False):
            out["rate"] = False
        if "totals" in allowed:
            totals = self.named([n for n in self.content_value("totals") or [] if n in categories] or args.get("totals", []), categories, "totals")
            now = 0
            for i, v in enumerate(series[0]["values"]):
                if i in totals and i:
                    if v is not None and not near(round(v, 6), round(now, 6)):
                        self.conflicts.append({"field": f"「{categories[i]}」の合計", "detail": f"入力は {v:g}、増減を足した結果は {now:g} です。紙面では、足した結果を使いました"})
                elif v is None:
                    self.note_missing(f"「{categories[i]}」の増減", "値がないため", "増減なしとして扱い、「—」と書きました")
                else:
                    now = v if i in totals else now + v
            out.update({"totals": totals} if totals else {})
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
            "readOnlyHint": n in (READ, "read_settings"), "destructiveHint": False, "openWorldHint": False}} for n, d, s in page.definitions()]}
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


def serve(folder, make=Page):
    """make は、ツールの組。設定の変更では setting_tools.py の Settings を渡す。"""
    page = make(json.loads((folder / "context.json").read_text(encoding="utf-8")))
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
