#!/usr/bin/env python3
"""reel-restyle: template card (reverse-engineered Higgsfield Shorts Studio preset) + topic + character → vertical short.

Node graph (same shape as LibTV/MOSS skills):
  N0 plan        doubao-seed-2.1-pro   template card + topic → script + time-coded shots per ≤15 s segment + caption style
  N1 character   given image (copied) or Seedream character portrait from a description
  N2 keyframes   Seedream (char ref) — one per setting, 9:16
  N3 segments    Seedance 2.5 reference mode (char + keyframes), time-coded shots, spoken lines, no burned-in text
  N4 compose     concat → qwen3.8-omni transcript timing → ASS captions in the template's style → final.mp4

Usage:
  python3 run.py --template <slug> --topic "..." --character img.png [--duration 30] [--execute --max-cost 60]
  python3 run.py --template <slug> --replicate [--duration 30] --execute     # topic/script/character = the preset's own
  python3 run.py --resume <run_dir> --execute
"""
import argparse, concurrent.futures as cf, json, math, os, re, shutil, subprocess, sys, threading, time

HERE = os.path.dirname(os.path.abspath(__file__))
SKILL = os.path.dirname(HERE)
PROJ = os.path.dirname(os.path.dirname(SKILL))  # higgsfield_replicate/
sys.path.insert(0, os.path.join(PROJ, "scripts"))
import ark, omni  # noqa: E402
sys.path.insert(0, HERE)
import overlays  # noqa: E402

RUNS = os.environ.get("REEL_RESTYLE_RUNS", os.path.join(PROJ, "skill_runs", "reel-restyle"))
SEG_MAX = 15
lock = threading.Lock()
ark.SEEDANCE_DIMS["720p"].setdefault("9:16", (720, 1280))


def jload(p): return json.load(open(p))


def jsave(p, d):
    tmp = p + ".tmp"; json.dump(d, open(tmp, "w"), ensure_ascii=False, indent=1); os.replace(tmp, p)


def template(slug):
    for p in (os.path.join(SKILL, "templates", slug + ".json"), os.path.join(PROJ, "data", "recipes", "presets", slug + ".json")):
        if os.path.exists(p): return jload(p)
    sys.exit(f"unknown template {slug}; see {os.path.join(SKILL, 'templates', 'index.json')}")


def preset_row(slug):
    for l in open(os.path.join(PROJ, "data", "presets.jsonl")):
        r = json.loads(l)
        if r["slug"] == slug: return r
    return None


def seg_lengths(total):
    n = math.ceil(total / SEG_MAX)
    base = total / n
    out = [max(5, min(SEG_MAX, round(base)))] * n
    out[-1] = max(5, min(SEG_MAX, total - sum(out[:-1])))
    return out


# ───────────────────────── planning ─────────────────────────
CARD_KEYS = ["format", "archetype", "structure_pattern", "beats", "script_rules", "words_per_minute", "editing", "camera",
             "character_usage", "settings", "lighting_palette", "medium", "captions", "graphics", "audio", "prompt_snippets"]

PLAN = """你是短视频导演。按下面的「模板卡」（从一个爆款短视频及 Higgsfield 的风格迁移成片里反推出来的）为新 topic 做一条竖屏短视频的完整计划。

模板卡：
{card}

新 topic：{topic}
主角：{character}
语言：{lang}
{script_block}
硬性要求：
1. 总时长 {total} 秒，分成 {n} 段，各段时长依次为 {segs} 秒（每段一次视频生成），段内镜头时间码从 0 开始、首尾相接、末尾等于该段时长。
2. 严格套用模板卡的 structure_pattern / beats 比例 / script_rules；脚本口语化，按 {wpm} 词/分钟估算长度，每个镜头的台词要在镜头时长内说完（英文约每秒 2.2 词）。
3. 镜头：景别、机位、运镜、场景、角色动作都按模板卡的 camera / character_usage / settings / editing（平均每镜约 {avg} 秒）来设计；同一段最多用 2 个场景。
4. 台词由主角本人说（口播）或旁白（若模板是 voiceover），写在 line 里；画面里不要生成任何文字。
5. 字幕在后期加，按模板卡 captions 写 caption_style；若有手绘/图形叠加，在镜头 graphic 字段描述（后期参考，可为空）。
6. 若目标语言与模板原视频语言不同：script_rules 里的口头禅、句式按目标语言地道改写，台词里不要夹带原语言词。
7. settings 只给 1–3 个，写成可直接出图的环境描述（英文），不写主角。

只输出 JSON：
{{"title":"...","character":{{"identity":"英文，可逐字粘贴的外观锁定描述（发型/脸/服装/配饰）","voice":"英文音色描述"}},
 "settings":[{{"id":"L1","desc":"英文环境描述","pose":"英文：主角在该场景的姿态（用于关键帧）"}}],
 "segments":[{{"id":"G1","dur":{seg0},"beat":"属于哪个 beat","shots":[{{"t0":0,"t1":4,"setting":"L1","size":"medium close-up","angle":"top-down","camera":"static","action":"英文动作/表情/手势","line":"台词原文"}}]}}],
 "caption_style":{{"font":"sans 或 serif","bold":true,"case":"as-is/upper/lower","color":"#FFFFFF","outline":"#000000","outline_px":0-6,"box":false,"box_color":"#000000","position":"top/upper/middle/lower/bottom","size":"s/m/l/xl","words_per_chunk":1-6,"emphasis_color":"#FF3B30 或空","emphasis_words":["要变色强调的关键词，原文小写"]}},
 "music":"英文：背景音乐描述或 none","sfx":"英文：音效或 none"}}"""


def describe_character(img):
    txt, _ = ark.vision("Describe this person/character for an identity lock in an image/video prompt: hair, face, age range, skin tone, "
                        "build, outfit, accessories. One English paragraph ≤ 70 words, no names. Output JSON {\"identity\":\"...\"}", [img],
                        max_tokens=400)
    return ark.parse_json(txt)["identity"]


def fit_script(script, total, wpm):
    """Keep whole sentences from the start until the spoken-word budget for `total` seconds is used."""
    budget = wpm * total / 60.0 * 0.92
    sents = re.findall(r"[^.!?。！？]+[.!?。！？]*", script.replace("\n", " "))
    out, n = [], 0
    for s in sents:
        w = len(s.split()) if " " in s.strip() else len(s.strip()) / 2.5
        if out and n + w > budget: break
        out.append(s.strip()); n += w
    return " ".join(out), round(n)


def plan(card, topic, char_desc, total, lang, script=None):
    segs = seg_lengths(total)
    sb = ""
    if script:
        script, nw = fit_script(script, total, card.get("words_per_minute") or 150)
        sb = (f"必须逐字使用下面这份脚本（已按时长截好，约 {nw} 词，全部用上，不要改写、不要增删）：\n" + script + "\n")
    msg = PLAN.format(card=json.dumps({k: card.get(k) for k in CARD_KEYS}, ensure_ascii=False, indent=1), topic=topic,
                      character=char_desc, lang=lang, script_block=sb, total=total, n=len(segs), segs="、".join(map(str, segs)),
                      wpm=card.get("words_per_minute") or 150, avg=(card.get("editing") or {}).get("avg_shot_s") or 3, seg0=segs[0])
    last = None
    for attempt in range(3):
        try:
            txt, usage = ark.chat([{"role": "user", "content": msg}], max_tokens=6000, temperature=0.5, json_mode=True)
            p = ark.parse_json(txt)
            assert len(p["segments"]) == len(segs), f"{len(p['segments'])} segments, want {len(segs)}"
            ids = {s["id"] for s in p["settings"]}
            for g, d in zip(p["segments"], segs):
                g["dur"] = d
                sh = g["shots"]
                assert sh and float(sh[0]["t0"]) == 0, "segment must start at 0"
                if abs(float(sh[-1]["t1"]) - d) > 0.6:  # rescale timecodes to the segment length
                    f = d / float(sh[-1]["t1"])
                    for s in sh: s["t0"] = round(float(s["t0"]) * f, 2); s["t1"] = round(float(s["t1"]) * f, 2)
                for s in sh: assert s["setting"] in ids, f"unknown setting {s['setting']}"
            p["_usage"] = usage; p["_attempts"] = attempt + 1
            return p
        except (ValueError, AssertionError, KeyError) as e:
            last = e; print(f"plan attempt {attempt + 1} rejected: {str(e)[:160]}", file=sys.stderr)
    raise last


# ───────────────────────── prompts ─────────────────────────
def p_character(identity, card):
    return (f"Character reference sheet, vertical 9:16, plain light-grey studio background: the same person shown as a front-facing "
            f"head-and-shoulders portrait (top 55%) and a full-body front view (bottom 45%). {identity}. "
            f"{card.get('medium') or 'photorealistic'} look, soft even light, no text, no watermark.")


def p_keyframe(identity, s, card):
    snip = ((card.get("prompt_snippets") or {}).get("keyframe") or "")
    snip = snip.replace("{character}", "the person from image 1").replace("{setting}", s["desc"]).replace("{action}", s.get("pose", ""))
    return (f"Image 1 is the character reference: lock face, hair, body and outfit exactly; ignore its background and layout. "
            f"Create ONE vertical 9:16 frame: the same person ({identity}) in {s['desc']}, {s.get('pose', '')}. "
            f"Lighting/palette: {card.get('lighting_palette', '')}. Style reference: {snip[:500]} "
            f"Only one person, natural proportions, no text, no captions, no watermark.")


def p_segment(g, p, card, ref_labels):
    c = p["character"]
    neg = (card.get("prompt_snippets") or {}).get("negative") or ""
    if ref_labels:
        L = ["[References]"] + [f"Image {i}: {lab}" for i, lab in enumerate(ref_labels, 1)]
        L.append("References are design references, not the first frame; recompose each shot as described.")
    else:
        L = ["[Text-only generation] No reference images: keep the person's look exactly as written below in every shot."]
    L.append(f"\n[Global] {g['dur']} s, vertical 9:16, {card.get('medium') or 'live action'}, {card.get('lighting_palette', '')}. "
             f"Format: {card.get('format', '')}.")
    L.append(f"Only one person on screen: {c['identity']} — identical face, hair and outfit in every shot{' (image 1)' if ref_labels else ''}. Voice: {c.get('voice', '')}.")
    L.append("\n[Shots] hard cut exactly at each timecode")
    sett = {s["id"]: s for s in p["settings"]}
    for k, s in enumerate(g["shots"], 1):
        kf = next((i for i, lab in enumerate(ref_labels, 1) if lab.startswith(s["setting"] + " ")), None)
        where = sett[s["setting"]]["desc"] + (f" (image {kf})" if kf else "")
        t = f"Shot {k:02d} | {s['t0']}–{s['t1']} s | {s.get('size', '')}, {s.get('angle', '')}, camera {s.get('camera', '')} | {where} | {s.get('action', '')}"
        if s.get("line"): t += f' | she/he says: "{s["line"]}"'
        L.append(t)
    au = card.get("audio") or {}
    L.append(f"\n[Sound] clear spoken lines with natural lip sync{' (voice-over style delivery)' if card.get('archetype') == 'voiceover_story' else ''}; "
             f"music: {p.get('music') or au.get('music') or 'none'}, low volume under the voice; sfx: {p.get('sfx') or au.get('sfx') or 'none'}.")
    L.append(f"[Avoid] any on-screen text, subtitles, captions, logos, watermarks; a second person; face or outfit changes; distorted hands; flicker. {neg}")
    L.append("【禁止】画面中不要出现任何字幕、台词文字、标题或水印（字幕由后期添加）。")
    return "\n".join(L)


# ───────────────────────── execution ─────────────────────────
def run_images(run, p, card, wf):
    media = os.path.join(run, "media"); os.makedirs(media, exist_ok=True)
    c = p["character"]
    char = os.path.join(media, "N1_char.jpg")
    if not os.path.exists(char):
        if wf.get("character_image"):
            shutil.copyfile(wf["character_image"], char) if wf["character_image"].lower().endswith((".jpg", ".jpeg")) else \
                subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", wf["character_image"], "-q:v", "2", char], check=True)
        else:
            url, cost = ark.image(p_character(c["identity"], card), size="1440x2560")
            ark.download(url, char); wf["cost"] += cost
    def key(s):
        out = os.path.join(media, f"N2_key_{s['id']}.jpg")
        if os.path.exists(out): return 0.0
        url, cost = ark.image(p_keyframe(c["identity"], s, card), refs=[char], size="1440x2560")
        ark.download(url, out); return cost
    with cf.ThreadPoolExecutor(4) as ex:
        wf["cost"] += sum(ex.map(key, p["settings"]))
    jsave(os.path.join(run, "workflow.json"), wf)


def run_segments(run, p, card, wf, resolution="720p"):
    media = os.path.join(run, "media")
    char = os.path.join(media, "N1_char.jpg")
    segs = wf.setdefault("segments", {})
    for g in p["segments"]:
        st = segs.setdefault(g["id"], {})
        if st.get("task_id") or st.get("status") == "done": continue
        used = []
        for s in g["shots"]:
            if s["setting"] not in used: used.append(s["setting"])
        labels = ["character reference (lock identity only)"] + [f"{sid} keyframe (setting, light, framing)" for sid in used]
        refs = [(char, "reference_image")] + [(os.path.join(media, f"N2_key_{sid}.jpg"), "reference_image") for sid in used]
        mode = "refs" if not wf.get("text_only") else "text-only"
        prompt = p_segment(g, p, card, labels if mode == "refs" else [])
        try:
            tid, est = ark.video_submit(prompt, refs=refs if mode == "refs" else [], duration=g["dur"], ratio="9:16",
                                        resolution=resolution, audio=True)
        except RuntimeError as e:
            # Seedance refuses photoreal human reference images (PrivacyInformation). Fall back to a text-only
            # identity lock for the whole run; do not try to disguise the images.
            if "SensitiveContentDetected" not in str(e) or mode != "refs": raise
            wf["text_only"] = True; wf["ref_refusal"] = str(e)[:300]; mode = "text-only"
            prompt = p_segment(g, p, card, [])
            tid, est = ark.video_submit(prompt, refs=[], duration=g["dur"], ratio="9:16", resolution=resolution, audio=True)
        with lock:
            st.update(task_id=tid, status="submitted", cost_est=est, prompt=prompt, ref_mode=mode)
            jsave(os.path.join(run, "workflow.json"), wf)  # never resubmit a paid task on resume
    def fetch(gid):
        st = segs[gid]
        if st.get("status") == "done": return
        d = ark.video_poll(st["task_id"])
        if d.get("status") != "succeeded":
            st.update(status="failed", error=f"{d.get('status')}: {json.dumps(d.get('error'), ensure_ascii=False)[:300]}"); return
        local = os.path.join(media, f"N3_seg_{gid}.mp4")
        ark.download(d["content"]["video_url"], local)
        usage = d.get("usage") or {}
        st.update(status="done", local=os.path.relpath(local, run), cost=round((usage.get("completion_tokens") or 0) * 70 / 1e6, 2) or st["cost_est"])
    with cf.ThreadPoolExecutor(len(segs)) as ex:
        list(ex.map(fetch, list(segs)))
    jsave(os.path.join(run, "workflow.json"), wf)
    bad = [k for k, v in segs.items() if v.get("status") != "done"]
    if bad: sys.exit(f"segments failed: {bad}; see workflow.json, rerun with --resume")


# ── captions ──
POS = {"top": (8, 180), "upper": (8, 420), "middle": (5, 0), "lower": (2, 520), "bottom": (2, 220)}
SIZE = {"s": 46, "m": 60, "l": 78, "xl": 100}


def ass_color(hexs, alpha=0):
    h = (hexs or "#FFFFFF").lstrip("#")
    if len(h) != 6: h = "FFFFFF"
    return f"&H{alpha:02X}{h[4:6]}{h[2:4]}{h[0:2]}"


def transcript_words(video, dur):
    """Sentence-level timestamps from qwen-omni, spread evenly over words (good enough for 1–4 word caption chunks)."""
    txt = omni.ask_audio("Transcribe this audio verbatim (original language). Prefix each sentence with [start-end] seconds, "
                         "e.g. [0.0-2.4] text. Be precise about when speech starts and stops. Output only the lines.",
                         omni.audio_b64(video), max_tokens=3000)
    words = []
    for l in txt.splitlines():
        m = re.match(r"\s*\[?\s*([\d.]+)\s*[-–]\s*([\d.]+)\s*\]?\s*(.+)", l)
        if not m: continue
        t0, t1, s = float(m.group(1)), min(float(m.group(2)), dur), m.group(3).strip()
        if re.search(r"[\u3000-\u9fff]", s):  # CJK: one caption unit per clause (split at punctuation, long clauses halved)
            ws = []
            for cl in re.split(r"[，。！？、；：,.!?;:…“”\"]+", s):
                cl = cl.strip()
                while len(cl) > 10:
                    cut = len(cl) // 2 if len(cl) <= 20 else 9
                    ws.append(cl[:cut]); cl = cl[cut:]
                if cl: ws.append(cl)
        else:
            ws = s.split()
        if not ws or t1 <= t0: continue
        weights = [len(w) + 2 for w in ws]; tot = sum(weights); t = t0
        for w, wt in zip(ws, weights):
            d = (t1 - t0) * wt / tot; words.append((round(t, 2), round(t + d, 2), w)); t += d
    return words


def build_ass(words, cs, out, W=720, H=1280, extra_style=None, extra_events=()):
    font = "Noto Serif CJK SC" if (cs.get("font") or "").lower().startswith("serif") else "Noto Sans CJK SC"
    al, mv = POS.get(cs.get("position") or "lower", POS["lower"])
    size = SIZE.get(cs.get("size") or "l", 78)
    box = bool(cs.get("box"))
    border_style, outline = (3, 8) if box else (1, int(cs.get("outline_px") or 0))
    oc = ass_color(cs.get("box_color") if box else cs.get("outline") or "#000000")
    head = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {W}
PlayResY: {H}
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,{font},{size},{ass_color(cs.get('color'))},&H000000FF,{oc},&H64000000,{-1 if cs.get('bold', True) else 0},0,0,0,100,100,0,0,{border_style},{outline},{0 if box else 2},{al},60,60,{mv},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    def ts(t): return f"{int(t // 3600)}:{int(t % 3600 // 60):02d}:{t % 60:05.2f}"
    n = max(1, int(cs.get("words_per_chunk") or 3))
    if words and sum(1 for *_, w in words if re.search(r"[\u3000-\u9fff]", w)) > len(words) / 2:
        n = 1  # CJK units are already clauses
    emph = cs.get("emphasis_color") or ""
    ev = []
    for i in range(0, len(words), n):
        ch = words[i:i + n]
        text = (" " if any(" " in "".join(w for *_, w in ch) or w.isascii() for *_, w in ch) else "").join(w for *_, w in ch)
        if (cs.get("case") or "") == "upper": text = text.upper()
        if (cs.get("case") or "") == "lower": text = text.lower()
        ew = [w.lower() for w in cs.get("emphasis_words") or []]
        if emph and (re.search(r"\d", text) or any(w and w in text.lower() for w in ew)):
            text = "{\\c" + ass_color(emph) + "}" + text
        ev.append(f"Dialogue: 0,{ts(ch[0][0])},{ts(ch[-1][1] + 0.05)},Cap,,0,0,0,,{text}")
    if extra_style:
        head = head.replace("\n\n[Events]", "\n" + extra_style + "\n\n[Events]")
    open(out, "w").write(head + "\n".join(list(extra_events) + ev) + "\n")


QA = """这是一段 AI 生成视频的 3 帧。画面里是否有「视频生成模型自己烧录的字幕/台词文字」（通常在下方居中、一行或两行、白字）？
场景里自然出现的招牌、书本、屏幕内容不算。只输出 JSON：{"burned_subtitles": true/false, "where": "≤15字"}"""


def qa_segments(run, p, wf):
    """Flag segments where the video model burned in its own subtitles (they would double our caption layer)."""
    media = os.path.join(run, "media"); bad = []
    for g in p["segments"]:
        st = wf["segments"][g["id"]]
        if st.get("qa") is not None: 
            if st["qa"].get("burned_subtitles"): bad.append(g["id"])
            continue
        v = os.path.join(run, st["local"]); d = probe_dur(v); fr = []
        for i, f in enumerate((0.2, 0.5, 0.8)):
            o = os.path.join(media, f"qa_{g['id']}_{i}.jpg")
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{d * f:.2f}", "-i", v, "-frames:v", "1", "-vf", "scale=480:-2", o], check=True)
            fr.append(o)
        try:
            txt, _ = ark.vision(QA, fr, max_tokens=100); st["qa"] = ark.parse_json(txt)
        except Exception as e:  # noqa: BLE001
            st["qa"] = {"error": str(e)[:200]}
        if st["qa"].get("burned_subtitles"): bad.append(g["id"])
    jsave(os.path.join(run, "workflow.json"), wf)
    return bad


def probe_dur(path):
    return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path],
                                capture_output=True, text=True).stdout)


def compose(run, p, wf, card):
    media = os.path.join(run, "media")
    clips = [os.path.join(run, wf["segments"][g["id"]]["local"]) for g in p["segments"]]
    raw = os.path.join(media, "N4_concat.mp4")
    if not os.path.exists(raw):
        if len(clips) == 1:
            shutil.copyfile(clips[0], raw)
        else:
            lst = os.path.join(media, "concat.txt")
            open(lst, "w").write("".join(f"file '{c}'\n" for c in clips))
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", lst, "-c:v", "libx264", "-crf", "18",
                            "-preset", "medium", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", raw], check=True)
    dur = probe_dur(raw)
    offs, t = [], 0.0
    for c in clips: offs.append(round(t, 2)); t += probe_dur(c)
    wp = os.path.join(media, "N4_words.json")
    words = [tuple(x) for x in jload(wp)] if os.path.exists(wp) else transcript_words(raw, dur)
    json.dump(words, open(wp, "w"), ensure_ascii=False)
    # N4b graphics layer (headline type / hand-drawn labels / word cards) designed from the template card
    op = os.path.join(media, "N4b_overlays.json")
    if wf.get("overlays", True):
        if not os.path.exists(op):
            try: jsave(op, {"events": overlays.design(card, p, words, offs)})
            except Exception as e: print("overlay design failed:", e, file=sys.stderr); jsave(op, {"events": [], "error": str(e)[:300]})  # noqa: E701
        events = jload(op)["events"]
    else:
        events = []
    final = os.path.join(run, "final.mp4")
    cs = p.get("caption_style") or {}
    w, h = map(int, subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                                    "-of", "csv=p=0", raw], capture_output=True, text=True).stdout.strip().split(","))
    ostyle, oev = overlays.render(events, w, h, seed=len(words))
    ass = os.path.join(media, "N4_captions.ass")
    build_ass(words if wf.get("card_captions", True) else [], cs, ass, w, h, ostyle, oev)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", raw, "-vf", f"ass={ass}:fontsdir={overlays.FONTS_DIR}", "-c:v", "libx264",
                    "-crf", "18", "-preset", "medium", "-pix_fmt", "yuv420p", "-c:a", "copy", final], check=True)
    seg_cost = sum(s.get("cost") or 0 for s in wf["segments"].values())
    if "cost_images" not in wf:  # older runs stored images+segments in `cost`
        wf["cost_images"] = round(wf["cost"] - (seg_cost if wf.get("status") == "done" else 0), 2)
    wf["cost"] = round(wf["cost_images"] + seg_cost, 2)
    wf["status"] = "done"; wf["final"] = "final.mp4"; wf["n_overlays"] = len(events)
    jsave(os.path.join(run, "workflow.json"), wf)
    print(f"done: {final}  overlays={len(events)}  cost≈¥{wf['cost']}")


def estimate(p, resolution="720p"):
    w, h = ark.SEEDANCE_DIMS[resolution]["9:16"]
    v = sum(w * h * (24 * g["dur"] + 1) / 1024 * 70 / 1e6 for g in p["segments"])
    return round(v + 0.32 * (len(p["settings"]) + 1), 2)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--template"); ap.add_argument("--topic"); ap.add_argument("--character", help="character image path")
    ap.add_argument("--character-desc", help="text description when no image is given")
    ap.add_argument("--script", help="text file with a fixed script"); ap.add_argument("--lang", default="English")
    ap.add_argument("--duration", type=int, default=0, help="seconds; default = template length capped at 30")
    ap.add_argument("--replicate", action="store_true", help="use the preset's own topic, script and character image")
    ap.add_argument("--style", help="override the template's medium, e.g. 'stylized 3D animated character, soft clay-like shading'")
    ap.add_argument("--run-id"); ap.add_argument("--resume"); ap.add_argument("--execute", action="store_true")
    ap.add_argument("--recompose", action="store_true", help="redo only post-production (captions + graphics) of a finished run")
    ap.add_argument("--redesign", action="store_true", help="with --recompose: redesign the graphics layer")
    ap.add_argument("--retry-subs", type=int, default=0, help="regenerate segments whose video has burned-in subtitles (paid) up to N times")
    ap.add_argument("--max-cost", type=float, default=60.0); ap.add_argument("--resolution", default="720p")
    a = ap.parse_args()
    if a.resume:
        run = os.path.abspath(a.resume); wf = jload(os.path.join(run, "workflow.json")); p = jload(os.path.join(run, "plan.json"))
        card = template(wf["template"])
        if wf.get("style"): card["medium"] = wf["style"]
    else:
        card = template(a.template)
        if a.style: card["medium"] = a.style
        topic, script, char_img, cdesc = a.topic, open(a.script).read() if a.script else None, a.character, a.character_desc
        if a.replicate:
            row = preset_row(a.template) or {}
            topic = topic or row.get("prompt") or row.get("title")
            script = script or row.get("script")
            cm = [f for f in os.listdir(os.path.join(PROJ, "media", "presets", a.template)) if f.startswith("character")]
            char_img = char_img or (os.path.join(PROJ, "media", "presets", a.template, cm[0]) if cm else None)
        if not topic: sys.exit("--topic is required (or --replicate)")
        total = a.duration or min(30, int(round(card.get("target_duration_s") or 30)))
        rid = a.run_id or time.strftime("%Y%m%d-%H%M%S") + "-" + a.template[:40] + ("-rep" if a.replicate else "")
        run = os.path.join(RUNS, rid); os.makedirs(os.path.join(run, "media"), exist_ok=True)
        if char_img:
            cdesc = describe_character(char_img)
        elif not cdesc:
            sys.exit("give --character <image> or --character-desc")
        p = plan(card, topic, cdesc, total, a.lang, script)
        if char_img: p["character"]["identity"] = cdesc  # the image description is the identity lock
        jsave(os.path.join(run, "plan.json"), p)
        wf = dict(schema="reel-restyle.workflow/1", template=a.template, topic=topic, replicate=a.replicate, duration=total,
                  character_image=os.path.abspath(char_img) if char_img else None, cost=0.0, resolution=a.resolution, style=a.style,
                  created=time.strftime("%Y-%m-%dT%H:%M:%S"), estimate=estimate(p, a.resolution))
        jsave(os.path.join(run, "workflow.json"), wf)
        print(f"run dir: {run}\n{len(p['segments'])} segments, {sum(len(g['shots']) for g in p['segments'])} shots, "
              f"{len(p['settings'])} settings, estimated ¥{wf['estimate']}")
    if a.recompose:
        a.execute = True
        for f in ("N4b_overlays.json",) if a.redesign else ():
            if os.path.exists(os.path.join(run, "media", f)): os.remove(os.path.join(run, "media", f))
    if not a.execute: return
    if wf["estimate"] - wf.get("cost", 0) > a.max_cost: sys.exit(f"estimate ¥{wf['estimate']} > --max-cost ¥{a.max_cost}")
    if not a.recompose:
        run_images(run, p, card, wf)
        run_segments(run, p, card, wf, wf.get("resolution", "720p"))
    bad = qa_segments(run, p, wf)
    for attempt in range(a.retry_subs):
        if not bad: break
        print(f"segments with burned-in subtitles: {bad} → regenerate (attempt {attempt + 1})")
        for gid in bad:
            old = wf["segments"][gid]
            wf.setdefault("discarded", []).append({**{k: v for k, v in old.items() if k != "prompt"}, "segment": gid})
            wf["cost_images"] = round(wf.get("cost_images", wf["cost"]) + (old.get("cost") or 0), 2)  # the discarded take was still paid
            wf["segments"][gid] = {}
        for f in ("N4_concat.mp4", "N4_words.json", "N4b_overlays.json"):
            if os.path.exists(os.path.join(run, "media", f)): os.remove(os.path.join(run, "media", f))
        run_segments(run, p, card, wf, wf.get("resolution", "720p"))
        bad = qa_segments(run, p, wf)
    if bad: print(f"WARNING: segments {bad} still contain generator subtitles", file=sys.stderr)
    compose(run, p, wf, card)


if __name__ == "__main__":
    main()
