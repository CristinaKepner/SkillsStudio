"""Graphics layer for reel-restyle: headline type, hand-drawn label boxes and full-screen word cards, rendered as ASS.

design(card, plan, words, offsets) asks the planner LLM for overlay events that follow the template card's `graphics`
and `captions` description; render(events, W, H) turns them into ASS lines (fonts in ../../../fonts, OFL licensed).
"""
import json, os, random, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
PROJ = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
sys.path.insert(0, os.path.join(PROJ, "scripts"))
import ark  # noqa: E402

FONTS_DIR = os.path.join(PROJ, "fonts")
FONT = {  # role → (latin, CJK)
    "display": ("Archivo Black", "ZCOOL KuaiLe"),
    "script": ("Pacifico", "Ma Shan Zheng"),
    "hand": ("Caveat", "ZCOOL KuaiLe"),
    "serif": ("Playfair Display", "Noto Serif CJK SC"),
    "sans": ("Noto Sans CJK SC", "Noto Sans CJK SC"),
}

DESIGN = """你是短视频后期包装设计师。按模板卡里描述的图形/花字风格，为这条成片设计叠加图形层（不含普通字幕，字幕另有一层）。
模板卡图形：{graphics}
模板卡字幕：{captions}
模板格式：{fmt}
成片镜头（全片时间）：
{shots}
台词时间轴（全片时间）：
{words}

规则：
1. 只在模板卡说有的地方加；模板卡 graphics.present=false 时最多加 1–2 个关键词卡或不加。
2. 类型：headline（大号标题花字，可带 sub 小副标题）、label（手绘线框/胶囊标签包住关键词，适合列点/支柱）、word_card（整屏纯色卡+大字，只在模板卡出现纯色文字卡时用）。
3. 文字取自台词里的关键词或清单项，原语言，≤4 个词/8 个汉字；时间要和对应台词同步（开始略早 0.1s），每个 0.8–3s。
4. 位置避开人脸：人物居中时用 top/upper，人物在下半屏时可用 upper/middle。
5. 字体 role：display（粗黑展示体）/script（花体）/hand（手写）/serif（衬线）/sans。颜色用模板卡描述的颜色。
只输出 JSON：{{"events":[{{"t0":秒,"t1":秒,"type":"headline|label|word_card","text":"...","sub":"","font":"display","color":"#FFFFFF","accent":"#FF3B30","bg":"#E6007E","position":"top|upper|middle|lower","box":"none|hand|pill"}}]}}"""


def design(card, plan, words, offsets):
    shots = []
    for g, off in zip(plan["segments"], offsets):
        for s in g["shots"]:
            shots.append(f"{off + float(s['t0']):.1f}-{off + float(s['t1']):.1f}s {s.get('size', '')} {s.get('action', '')[:60]} | 图形提示：{s.get('graphic', '')}")
    wl, line, t0 = [], [], None
    for a, b, w in words:
        if t0 is None: t0 = a
        line.append(w)
        if len(line) >= 6 or re.search(r"[.!?。！？,，]$", w):
            wl.append(f"[{t0:.1f}-{b:.1f}] {' '.join(line) if any(x.isascii() and len(x) > 1 for x in line) else ''.join(line)}"); line, t0 = [], None
    if line: wl.append(f"[{t0:.1f}-{words[-1][1]:.1f}] {' '.join(line)}")
    msg = DESIGN.format(graphics=json.dumps(card.get("graphics"), ensure_ascii=False), captions=json.dumps(card.get("captions"), ensure_ascii=False),
                        fmt=card.get("format", ""), shots="\n".join(shots), words="\n".join(wl)[:3500])
    txt, _ = ark.chat([{"role": "user", "content": msg}], max_tokens=2500, temperature=0.3, json_mode=True)
    return ark.parse_json(txt).get("events", [])


def _cjk(s): return bool(re.search(r"[　-鿿]", s))


def _col(h, a=0):
    h = (h or "#FFFFFF").lstrip("#")
    if not re.fullmatch(r"[0-9A-Fa-f]{6}", h): h = "FFFFFF"
    return f"&H{a:02X}{h[4:6]}{h[2:4]}{h[0:2]}&"


def _ts(t): return f"{int(t // 3600)}:{int(t % 3600 // 60):02d}:{t % 60:05.2f}"


def _esc(s): return s.replace("{", "(").replace("}", ")").replace("\\", "/")


def _hand_box(cx, cy, w, h, rng):
    """Jittered rectangle path (ASS drawing) centred at cx, cy."""
    j = lambda: rng.uniform(-6, 6)
    x0, y0, x1, y1 = cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2
    pts = [(x0 + j(), y0 + j()), (x1 + j(), y0 + j()), (x1 + j(), y1 + j()), (x0 + j(), y1 + j()), (x0 + 8 + j(), y0 - 4 + j())]
    return "m " + " l ".join(f"{int(x)} {int(y)}" for x, y in pts)


YPOS = {"top": 0.12, "upper": 0.24, "middle": 0.5, "lower": 0.68}


def render(events, W, H, seed=0):
    rng = random.Random(seed)
    out = []
    for e in events:
        try:
            t0, t1 = float(e["t0"]), float(e["t1"])
        except (KeyError, ValueError, TypeError):
            continue
        text = _esc(str(e.get("text", "")).strip())
        if not text or t1 <= t0: continue
        cjk = _cjk(text)
        fam = FONT.get(e.get("font") or "display", FONT["display"])[1 if cjk else 0]
        typ = e.get("type") or "headline"
        cx, cy = W / 2, H * YPOS.get(e.get("position") or "upper", 0.24)
        col, acc = _col(e.get("color")), _col(e.get("accent") or e.get("color"))
        if typ == "word_card":
            out.append(f"Dialogue: 5,{_ts(t0)},{_ts(t1)},Ovl,,0,0,0,,{{\\an7\\pos(0,0)\\bord0\\shad0\\1c{_col(e.get('bg') or '#E6007E')}\\p1}}m 0 0 l {W} 0 l {W} {H} l 0 {H}{{\\p0}}")
            size = int(W * (0.16 if cjk else 0.13))
            out.append(f"Dialogue: 6,{_ts(t0)},{_ts(t1)},Ovl,,0,0,0,,{{\\an5\\pos({W / 2:.0f},{H / 2:.0f})\\fn{fam}\\fs{size}\\1c{col}\\bord0\\shad0"
                       f"\\fscx70\\fscy70\\t(0,160,\\fscx100\\fscy100)}}{text}")
            continue
        n = max(1, len(text))
        size = int(W * (0.15 if typ == "headline" else 0.095) * (1.0 if n <= 8 else 8 / n if cjk else min(1.0, 12 / n)))
        size = max(size, int(W * 0.055))
        pop = "\\fscx80\\fscy80\\t(0,140,\\fscx100\\fscy100)\\fad(80,120)"
        bord = "\\bord6\\3c&H000000&\\shad0" if typ == "headline" and e.get("box") in (None, "none") else "\\bord0\\shad0"
        if e.get("box") == "pill":
            bord = f"\\bord14\\3c{acc}\\shad0"
        out.append(f"Dialogue: 7,{_ts(t0)},{_ts(t1)},Ovl,,0,0,0,,{{\\an5\\pos({cx:.0f},{cy:.0f})\\fn{fam}\\fs{size}\\1c{col}{bord}{pop}}}{text}")
        if e.get("sub"):
            sub = _esc(str(e["sub"]))
            sf = FONT["script"][1 if _cjk(sub) else 0]
            out.append(f"Dialogue: 7,{_ts(t0 + 0.15)},{_ts(t1)},Ovl,,0,0,0,,{{\\an5\\pos({cx + W * 0.05:.0f},{cy + size * 0.85:.0f})\\fn{sf}\\fs{int(size * 0.45)}\\1c{acc}\\bord2\\3c&H000000&\\shad0\\fad(120,120)}}{sub}")
        if e.get("box") == "hand" or typ == "label":
            bw = size * (n * (1.0 if cjk else 0.55)) + 40
            bh = size * 1.35
            out.append(f"Dialogue: 6,{_ts(t0)},{_ts(t1)},Ovl,,0,0,0,,{{\\an7\\pos(0,0)\\1a&HFF&\\bord4\\3c{acc if e.get('accent') else col}\\shad0\\fad(80,120)\\p1}}"
                       f"{_hand_box(cx, cy, bw, bh, rng)}{{\\p0}}")
    style = "Style: Ovl,Noto Sans CJK SC,80,&H00FFFFFF,&H000000FF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,0,0,5,0,0,0,1"
    return style, out
