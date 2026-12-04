#!/usr/bin/env python3
"""music-video skill runner: brief → MV plan → node workflow → generation (N takes + auto-select) → title cards → final.

Distilled from the LibTV Batch4 MV cluster (63 canvases; competition percentile 0.66, highest of all genres):
character sheet + scene plates → keyframes → long multi-reference video with an explicit 素材职责 (asset-role) block
and shot timecodes on the beat. Execution engine (Ark Seedream / Seedance, takes, judge, compose, MOSS export) is
shared with travel-vlog (../../travel-vlog/scripts/run.py).

Differences from travel-vlog:
- one continuous music bed: the MV is generated in segments of up to 30 s (Seedance 2.5 max), default one 30 s segment,
  so the score generated with the picture has no seam;
- subject guardrails for real people (brief.real_person=true): silhouettes / back views / hands only, no face, no real
  names, logos or trademarks inside generation prompts; names appear only in post-production title cards (ffmpeg);
- post node N6_titles burns brief.title_cards onto the composed film.

Usage
  python3 run.py --brief ../examples/brief_jensen_tribute.json --style cinematic_tribute                 # plan only
  python3 run.py --brief ... --style cinematic_tribute --takes 2 --execute --max-cost 100
"""
import argparse, json, os, re, shutil, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
SKILL = os.path.dirname(HERE)
ENGINE = os.path.join(os.path.dirname(SKILL), "travel-vlog", "scripts")
sys.path.insert(0, ENGINE)
import ark  # noqa: E402
import run as E  # noqa: E402  (travel-vlog engine)

RUNS = os.environ.get("MV_RUNS", os.path.join(os.path.dirname(os.path.dirname(SKILL)), "skill_runs", "music-video"))
FONT = "/usr/share/fonts/opentype/noto/NotoSerifCJK-Regular.ttc"

PLAN_PROMPT = """你是 MV 导演。参考 LibTV 平台上高分 MV 作品的做法（人物设定图 + 场景图锁定，长镜头多参考生成，镜头切点卡在音乐节拍上，
提示词里写清“素材职责”），为下面的需求写一个可直接生成的 MV 分镜计划。

需求：
{brief}

硬性要求：
1. 总时长 {duration} 秒，切成 {n_seg} 段，每段 {seg} 秒（一次生成，配乐与画面同时生成），每段 {shots_min}–{shots_max} 个镜头，时间码相接、覆盖整段。
2. 音乐结构：前奏（安静）→ 主歌（推进）→ 副歌（高潮）→ 尾声（回落），镜头节奏随音乐由慢到快再到慢；在 music 字段写清配器、速度、情绪曲线和每段落的秒数。
3. scenes 写 {n_scene} 个场景（不写人物），每个镜头引用一个 scene；画面要有一条可见的“从小到大、从过去到现在”的视觉线索。
{guard}
5. 每个镜头只有一个主动作、一个主运镜，写可见的画面，不写抽象情绪词。

只输出 JSON：
{{"title": "...", "logline": "≤40字",
 "character": {{"name": "画面里的称呼（不用真名）", "identity": "外观锁定描述，≤100字", "scale": "", "voice": "无"}},
 "music": "配器/速度/情绪曲线/段落秒数，≤120字",
 "scenes": [{{"id": "S1", "place": "场景名", "desc": "环境细节，≤80字", "time": "年代/时间/光线", "keyframe_pose": "人物在此场景中的姿态（剪影/背影/手部）"}}],
 "segments": [{{"id": "G1", "summary": "...", "shots": [{{"t0": 0, "t1": 3, "scene": "S1", "size": "景别/机位", "camera": "运镜", "action": "画面动作", "line": "", "sfx": "该镜对应的音乐段落"}}]}}]}}"""

GUARD_REAL = """4. 主角以真实人物为原型：画面中绝不出现清晰正脸——只用剪影、背影、逆光轮廓、肩部以下或手部特写；identity 里只写服装与体态（例如黑色皮夹克），
   不写真名；任何画面都不出现真实公司 Logo、商标或可读文字；不涉及私生活、丑闻、官司或任何负面事件，只表现他做成的事和告别。"""
GUARD_NONE = "4. 角色外观逐镜一致；画面中不出现可读文字。"


def plan(brief, style):
    seg = int(brief.get("segment_seconds", 30))
    dur = int(brief.get("duration", seg))
    n_seg = max(1, round(dur / seg))
    n_scene = int(brief.get("n_scenes", 4))
    shots_min, shots_max = (6, 10) if seg >= 25 else (3, 5)
    b = dict(brief); b["style"] = style["label"]
    msg = PLAN_PROMPT.format(brief=json.dumps(b, ensure_ascii=False, indent=1), duration=n_seg * seg, n_seg=n_seg, seg=seg, n_scene=n_scene,
                             shots_min=shots_min, shots_max=shots_max, guard=GUARD_REAL if brief.get("real_person") else GUARD_NONE)
    last = None
    for attempt in range(3):
        try:
            txt, usage = ark.chat([{"role": "user", "content": msg}], max_tokens=4500, temperature=0.6, json_mode=True)
            p = ark.parse_json(txt)
            E.localize_timecodes(p, seg)
            sc = {s["id"] for s in p["scenes"]}
            assert len(p["segments"]) == n_seg, f"plan: {len(p['segments'])} segments, expected {n_seg}"
            for g in p["segments"]:
                assert abs(float(g["shots"][-1]["t1"]) - seg) < 0.6 and float(g["shots"][0]["t0"]) == 0, "plan: timecodes must span the segment"
                for s in g["shots"]: assert s["scene"] in sc, f"unknown scene {s['scene']}"
            break
        except (ValueError, AssertionError, KeyError) as e:
            last = e; p = None
            print(f"plan attempt {attempt + 1} rejected: {str(e)[:120]}", file=sys.stderr)
    if p is None: raise last
    p["_usage"] = usage
    p["_segment_seconds"] = seg
    return p


def p_character(c, st, real, noun="人物"):
    face = ("角色以剪影与背影呈现：正面视图为逆光剪影，看不清五官；侧面与背面为全身轮廓；右侧特写改为肩部与手部的服装细节特写，不画脸。" if real
            else "右侧三分之一为面部大特写。")
    if noun != "人物":
        face = f"右侧三分之一为{noun}的局部细节特写。"
    return (f"生成一张16:9纯白底设定图：左侧单排放置同一{noun}的正面、侧面、背面三个完整视图（同基线、同缩放）。{face}"
            f"{st['character_render'] if noun == '人物' else ''}。{noun}：{c['identity']}。无文字、无标注、无Logo、无水印。{st['image_suffix']}")


def p_scene(s, st):
    return (f"场景图，画面中不出现人物。生成一张16:9{st['scene_render']}：{s['place']}。{s['desc']}。{s.get('time', '')}。"
            f"画面中不出现任何可读文字、Logo 或商标。{st['image_suffix']}")


def p_keyframe(c, s, st, real, noun="人物"):
    face = "人物只以剪影、背影或手部出现，看不清五官。" if real else ""
    return (f"图1是{noun}设定图，只锁定外观、材质与比例，忽略白底和排版；图2是场景「{s['place']}」，锁定空间、光线与色调。"
            f"生成一张16:9单一画面：该{noun}（{c['identity']}）在图2场景中，{s.get('keyframe_pose', '')}。{face}"
            f"无文字、无Logo、无水印。{st['image_suffix']}")


def _notext(t):
    """Title cards are burned in post; keep any mention of titles/subtitles out of generation prompts."""
    parts = re.split(r"([；;。])", t or "")
    keep = "".join(x for i, x in enumerate(parts) if not re.search(r"标题|字幕|字卡|片名|文字", x)
                   and not (x in "；;。" and i > 0 and re.search(r"标题|字幕|字卡|片名|文字", parts[i - 1])))
    return keep.strip("；;。 ")


def p_segment(g, p, ref_map, st, seg, brief):
    c, real = p["character"], brief.get("real_person")
    L = ["【素材职责】"]
    for i, (label, _) in enumerate(ref_map, 1):
        L.append(f"图{i}：{label}")
    L.append("参考图是设计参考，不是视频首帧。")
    L.append(f"\n【全局】{seg}秒，{brief.get('ratio', '16:9')}，MV，{st['video_global']}。")
    noun = brief.get("subject_noun", "人物")
    L.append(f"{noun}：{c['identity']}；全片同一{noun}，外观逐镜一致，参考图1。" +
             ("人物绝不露出清晰正脸：只用剪影、背影、逆光轮廓、肩部以下或手部特写。" if real else ""))
    L.append("\n【分镜】（镜头切点卡在音乐节拍上，严格按时间点硬切）")
    sb = {s["id"]: s for s in p["scenes"]}
    for k, s in enumerate(g["shots"], 1):
        kf = next((i for i, (lab, sid) in enumerate(ref_map, 1) if sid == s["scene"]), None)
        where = f"{sb[s['scene']]['place']}（参考图{kf}）" if kf else sb[s["scene"]]["place"]
        L.append(f"镜头{k:02d}｜{s['t0']}–{s['t1']}秒｜{s['size']}｜{s['camera']}｜场景：{where}｜画面：{_notext(s['action'])}｜音乐：{_notext(s.get('sfx', ''))}")
    L.append(f"\n【声音】只有配乐，不要人声、不要台词、不要歌词：{p.get('music', '')}。配乐从第0秒开始、贯穿全段，结尾自然收住。")
    L.append(f"【禁止】字幕、任何可读文字、Logo、商标、水印；{'清晰正脸、' if real else ''}第二个主角、肢体崩坏、闪烁跳变；{st['negatives']}。")
    return "\n".join(L)


def build_workflow(brief, p, style_id, style):
    real = bool(brief.get("real_person"))
    seg = p.get("_segment_seconds", 30)
    c = p["character"]
    nodes, edges = [], []
    def add(n):
        n.setdefault("status", "planned"); n.setdefault("outputs", []); nodes.append(n)
    add(dict(id="N0_plan", stage="plan", libtv_type="text", libtv_mode=None, moss_node="asset.text", model=ark.CHAT_MODEL, prompt=None,
             params={}, inputs=[], status="done", outputs=[{"kind": "json", "local": "plan.json"}]))
    add(dict(id="N1_char", stage="character", libtv_type="image", libtv_mode="text2image", moss_node="gen.seedream", model=ark.IMAGE_MODEL,
             prompt=p_character(c, style, real, brief.get("subject_noun", "人物")), params={"size": "2560x1440", "aspect": "16:9"}, inputs=[]))
    edges.append(["N0_plan", "N1_char"])
    for s in p["scenes"]:
        sid, kid = f"N2_scene_{s['id']}", f"N3_key_{s['id']}"
        add(dict(id=sid, stage="scene", libtv_type="image", libtv_mode="text2image", moss_node="gen.seedream", model=ark.IMAGE_MODEL,
                 prompt=p_scene(s, style), params={"size": "2560x1440", "aspect": "16:9"}, inputs=[], scene=s["id"]))
        add(dict(id=kid, stage="keyframe", libtv_type="image", libtv_mode="image2image", moss_node="gen.seedream", model=ark.IMAGE_MODEL,
                 prompt=p_keyframe(c, s, style, real, brief.get("subject_noun", "人物")), params={"size": "2560x1440", "aspect": "16:9"}, inputs=["N1_char", sid], scene=s["id"]))
        edges += [["N0_plan", sid], ["N1_char", kid], [sid, kid]]
    sb = {s["id"]: s for s in p["scenes"]}
    for g in p["segments"]:
        used = []
        for s in g["shots"]:
            if s["scene"] not in used: used.append(s["scene"])
        ref_map = [(f"{brief.get('subject_noun', '人物')}设定图（只锁外观与比例）", None)] + [(f"{sb[x]['place']} 关键帧（锁定场景、光线与人物站位）", x) for x in used[:8]]
        inputs = ["N1_char"] + [f"N3_key_{x}" for x in used[:8]]
        gid = f"N4_seg_{g['id']}"
        add(dict(id=gid, stage="segment", libtv_type="video", libtv_mode="mixed2video", moss_node="gen.t2v", model=ark.VIDEO_MODEL,
                 prompt=p_segment(g, p, ref_map, style, seg, brief),
                 params={"duration": seg, "ratio": brief.get("ratio", "16:9"), "resolution": brief.get("resolution", "720p"), "audio": True,
                         "mode": "reference"}, inputs=inputs, shots=g["shots"]))
        edges += [[i, gid] for i in inputs]
    add(dict(id="N5_compose", stage="compose", libtv_type="video-clip", libtv_mode=None, moss_node="edit.clip", model="ffmpeg", prompt=None,
             params={}, inputs=[n["id"] for n in nodes if n["stage"] == "segment"]))
    edges += [[n["id"], "N5_compose"] for n in nodes if n["stage"] == "segment"]
    if brief.get("title_cards"):
        add(dict(id="N6_titles", stage="compose", libtv_type="post", libtv_mode=None, moss_node="edit.clip", model="ffmpeg drawtext",
                 prompt=None, params={"cards": brief["title_cards"]}, inputs=["N5_compose"]))
        edges.append(["N5_compose", "N6_titles"])
    return dict(schema="travel-vlog.workflow/1", skill="music-video", style=style_id, style_label=style["label"], title=p.get("title"),
                nodes=nodes, edges=edges)


def _esc(t):
    return t.replace("\\", "\\\\").replace(":", "\\:").replace("'", "’").replace("%", "\\%")


def titles(run, wf, n):
    """Burn title cards (fade in/out) onto the composed film; the clean cut is kept as media/final_clean.mp4."""
    src = os.path.join(run, "media", "final_clean.mp4")
    shutil.copyfile(os.path.join(run, "final.mp4"), src)
    filters = []
    for c in n["params"]["cards"]:
        t0, t1 = float(c["t0"]), float(c["t1"])
        fade = f"if(lt(t,{t0}+0.6),(t-{t0})/0.6,if(gt(t,{t1}-0.6),({t1}-t)/0.6,1))"
        filters.append(f"drawtext=fontfile='{FONT}':text='{_esc(c['text'])}':fontcolor=white:fontsize={c.get('size', 54)}:"
                       f"x=(w-text_w)/2:y={c.get('y', '(h-text_h)/2')}:alpha='{fade}':shadowcolor=black@0.6:shadowx=2:shadowy=2:"
                       f"enable='between(t,{t0},{t1})'")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", src, "-vf", ",".join(filters), "-c:v", "libx264", "-crf", "18",
                    "-preset", "medium", "-pix_fmt", "yuv420p", "-c:a", "copy", os.path.join(run, "final.mp4")], check=True)
    return dict(outputs=[{"kind": "video", "local": "final.mp4"}, {"kind": "video_clean", "local": "media/final_clean.mp4"}], cost=0.0)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--brief"); ap.add_argument("--style", default="cinematic_tribute")
    ap.add_argument("--run-id"); ap.add_argument("--resume"); ap.add_argument("--plan")
    ap.add_argument("--execute", action="store_true"); ap.add_argument("--max-cost", type=float, default=60.0)
    ap.add_argument("--takes", type=int, default=1); ap.add_argument("--threads", type=int, default=4)
    a = ap.parse_args()
    styles = json.load(open(os.path.join(SKILL, "templates", "styles.json")))["presets"]
    if a.resume:
        run = os.path.abspath(a.resume); wf = E.jload(os.path.join(run, "workflow.json"))
        if E.ensure_takes(wf, a.takes): E.jsave(os.path.join(run, "workflow.json"), wf)
    else:
        brief = E.jload(a.brief); style = styles[a.style]
        rid = a.run_id or time.strftime("%Y%m%d-%H%M%S") + "-" + a.style
        run = os.path.join(RUNS, rid); os.makedirs(os.path.join(run, "media"), exist_ok=True)
        E.jsave(os.path.join(run, "brief.json"), brief)
        p = E.jload(a.plan) if a.plan else plan(brief, style)
        E.jsave(os.path.join(run, "plan.json"), p)
        wf = build_workflow(brief, p, a.style, style)
        E.ensure_takes(wf, a.takes)
        # the select node must sit before titles: ensure_takes rewires segment → pick → N5_compose
        E.jsave(os.path.join(run, "workflow.json"), wf)
        E.jsave(os.path.join(run, "moss_workflow.json"), E.to_moss({**wf, "nodes": [x for x in wf["nodes"] if x["id"] != "N6_titles"],
                                                                     "edges": [e for e in wf["edges"] if "N6_titles" not in e]}))
        print(f"run dir: {run}\nnodes: {len(wf['nodes'])}  edges: {len(wf['edges'])}  estimated cost ¥{E.estimate(wf)}")
    if a.execute:
        E.execute(run, wf, a.max_cost, a.threads, extra_fns={"post": titles})


if __name__ == "__main__":
    main()
