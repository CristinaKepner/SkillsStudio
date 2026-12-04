#!/usr/bin/env python3
"""travel-vlog skill runner: brief → plan → node workflow → (optional) generation → final video.

The node graph reproduces the LibTV travel-vlog cluster pipeline:
  N0 plan (LLM)                          libtv text            moss asset.text
  N1 character sheet   text2image        libtv image           moss gen.seedream
  N2 scene plates      text2image ×K     libtv image           moss gen.seedream
  N3 keyframes         image2image ×K    libtv image (char+scene refs)   moss gen.seedream(refs)
  N4 segments          mixed2video ×S    libtv video (char+keyframe refs, timecoded 15 s)   moss gen.t2v seedance-2.5
  N4s pick (takes>1)   judge             N candidates per segment, auto-selected (judge.py)   moss an.describe
  N5 compose           concat            libtv video-clip      moss edit.clip

Usage
  python3 run.py --brief ../examples/brief_hangzhou_cat.json --style plush_miniature            # plan + workflow only
  python3 run.py --brief ... --style plush_miniature --execute --max-cost 40                      # generate
  python3 run.py --brief ... --style plush_miniature --takes 3 --execute --max-cost 80            # 3 candidates per segment + auto-select
  python3 run.py --resume <run_dir> --takes 3 --execute                                           # continue a run / add candidates to it
"""
import argparse, concurrent.futures as cf, datetime, json, os, re, shutil, subprocess, sys, threading, time

HERE = os.path.dirname(os.path.abspath(__file__))
SKILL = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import ark  # noqa: E402
import judge  # noqa: E402

RUNS = os.environ.get("TRAVEL_VLOG_RUNS", os.path.join(os.path.dirname(os.path.dirname(SKILL)), "skill_runs", "travel-vlog"))
SEG_SECONDS = 15
lock = threading.Lock()


def jload(p): return json.load(open(p))


def jsave(p, d):
    tmp = p + ".tmp"
    json.dump(d, open(tmp, "w"), ensure_ascii=False, indent=1)
    os.replace(tmp, p)


# ───────────────────────── planning ─────────────────────────
PLAN_PROMPT = """你是旅行 vlog 导演。参考 LibTV 平台上同类作品（萌宠/IP 角色/真人去真实城市打卡的旅行 vlog）的做法，
为下面的需求写一个可直接生成的分镜计划。

需求：
{brief}

硬性要求：
1. 总时长 {duration} 秒，切成 {n_seg} 段，每段正好 15 秒（一次生成），每段 3–5 个镜头，时间码相接（如 0–3、3–7…15）。
2. 叙事线按旅行 vlog 的常见结构：出发/抵达 → 地标打卡 → 美食 → 互动或拍照 → 收尾告别；第一镜 3 秒内要有主角特写钩子。
3. 场景 scenes 用 {n_scene} 个真实地点（与目的地一致，写具体建筑/街景细节，不写主角）；每个镜头引用一个 scene。
4. 每个镜头：一个主动作、一个主运镜，动作在镜头时长内完成；景别写清楚（特写/近景/中景/全景/POV 自拍）。
5. 角色外观 identity 写成可逐字粘贴的锁定描述（颜色、花纹、体型、配饰），≤100字；台词短（每镜≤12字或无），只用角色音效/拟声也可以。
6. keyframe_pose 写主角在该场景里的站位与姿态，用于先出一张静帧关键帧。

只输出 JSON：
{{"title": "...", "logline": "≤40字",
 "character": {{"name": "...", "identity": "...", "scale": "体型/尺寸锁定，如 体长约40cm", "voice": "音色描述"}},
 "scenes": [{{"id": "S1", "place": "地点名", "desc": "建筑与环境细节，≤80字", "time": "清晨/白天/黄昏/夜晚", "keyframe_pose": "..."}}],
 "segments": [{{"id": "G1", "summary": "...", "shots": [{{"t0": 0, "t1": 3, "scene": "S1", "size": "景别/机位", "camera": "运镜", "action": "画面动作", "line": "台词或空字符串", "sfx": "音效"}}]}}]}}

同类作品中一条被采纳的视频提示词（只参考写法，不要照抄内容）：
{exemplar}"""


def plan(brief, style_id, styles):
    dur = int(brief.get("duration", 15))
    n_seg = max(1, round(dur / SEG_SECONDS))
    n_scene = int(brief.get("n_scenes", min(5, 2 + n_seg)))
    ex = ""
    exf = os.path.join(SKILL, "templates", "exemplars.json")
    if os.path.exists(exf):
        e = jload(exf).get("video", [])
        if e: ex = e[0]["prompt"][:1400]
    b = dict(brief)
    b["style"] = styles[style_id]["label"]
    msg = PLAN_PROMPT.format(brief=json.dumps(b, ensure_ascii=False, indent=1), duration=n_seg * SEG_SECONDS, n_seg=n_seg,
                             n_scene=n_scene, exemplar=ex or "(无)")
    last = None
    for attempt in range(3):  # planner output is occasionally malformed JSON or uses film-global timecodes
        try:
            txt, usage = ark.chat([{"role": "user", "content": msg}], max_tokens=4000, temperature=0.6, json_mode=True)
            p = ark.parse_json(txt)
            localize_timecodes(p, SEG_SECONDS)
            check_plan(p, n_seg)
            p["_usage"] = usage; p["_attempts"] = attempt + 1
            return p
        except (ValueError, AssertionError, KeyError) as e:
            last = e
            print(f"plan attempt {attempt + 1} rejected: {str(e)[:120]}", file=sys.stderr)
    raise last


def localize_timecodes(p, seg_seconds):
    """Segments must use segment-local timecodes (0–seg); shift a segment written in film-global time (e.g. 15–30)."""
    for g in p.get("segments", []):
        sh = g.get("shots") or []
        if not sh: continue
        off = float(sh[0]["t0"])
        if off > 0 and abs(float(sh[-1]["t1"]) - off - seg_seconds) < 0.6:
            for s in sh:
                s["t0"] = round(float(s["t0"]) - off, 2); s["t1"] = round(float(s["t1"]) - off, 2)


def check_plan(p, n_seg):
    assert p.get("character", {}).get("identity"), "plan: missing character identity"
    sc = {s["id"] for s in p["scenes"]}
    assert len(p["segments"]) == n_seg, f"plan: {len(p['segments'])} segments, expected {n_seg}"
    for g in p["segments"]:
        sh = g["shots"]
        assert 2 <= len(sh) <= 6, f"plan: {g['id']} has {len(sh)} shots"
        assert abs(float(sh[-1]["t1"]) - SEG_SECONDS) < 0.6 and float(sh[0]["t0"]) == 0, f"plan: {g['id']} timecodes do not span 0–15"
        for s in sh:
            assert s["scene"] in sc, f"plan: shot refers to unknown scene {s['scene']}"


# ───────────────────────── prompt composition ─────────────────────────
def faceless(brief):
    """Objects as protagonists (a jacket, a chip…) must never grow a face: the sheet's face close-up and 'cute character'
    rendering otherwise invent one, and the video follows the sheet."""
    pr = brief.get("protagonist", {})
    return bool(pr.get("faceless")) or bool(re.search(r"物件|物品|衣服|道具|object", str(pr.get("kind", ""))))


NOFACE = "它是物件本身：没有脸、没有眼睛鼻子嘴、没有五官，里面没有人、孩子或任何生物，空心处是黑暗的衣物内衬"


def p_character(c, st, brief):
    if faceless(brief):
        return (f"生成一张16:9纯白底物件设定图：左侧约三分之二单排放置同一物件的正面、标准侧面、背面三个完整视图，同基线、同缩放；"
                f"右侧三分之一为材质与金属拉链的局部细节特写。{NOFACE}。物件：{c['name']}，{c['identity']}。"
                f"背景纯白，无文字、无标注、无Logo、无水印。{st['image_suffix']}")
    return (f"生成一张16:9纯白底综合角色设定图：左侧约三分之二单排放置同一角色的正面、标准侧面、背面三个完整全身视图，"
            f"三者同基线、同相机高度、同缩放；右侧三分之一为同一角色的面部大特写。{st['character_render']}。"
            f"角色：{c['name']}，{c['identity']}。{c.get('scale', '')}。背景从中心到四边均为纯白，无投影、无文字、无标注、无边框、无Logo、无水印。"
            f"{st['image_suffix']}")


def p_scene(s, st, brief):
    return (f"场景资产图，画面中不出现主角。生成一张16:9{st['scene_render']}：{brief.get('destination', '')}·{s['place']}。{s['desc']}。"
            f"{s.get('time', '白天')}的光线；可以有少量自然活动的路人，远近错落、不看镜头。招牌如出现须为自然的简体中文。"
            f"{st['image_suffix']}无水印、无Logo。")


def p_keyframe(c, s, st, brief=None):
    return (f"图1是角色「{c['name']}」的设定图，只锁定其外观、花纹、比例与配饰，忽略白底、多视图排版与特写框；"
            f"图2是场景「{s['place']}」，锁定建筑、空间结构、光线与色调。生成一张16:9的单一画面："
            f"{c['name']}（{c['identity']}，{c.get('scale', '')}）在图2场景中，{s.get('keyframe_pose', '自然站立看向镜头')}。"
            f"只有一个{c['name']}，比例真实，与环境光影一致。{NOFACE + '。' if brief and faceless(brief) else ''}{st['image_suffix']}无文字、无水印。")


def p_segment(g, c, scenes_by_id, ref_map, st, brief):
    lines = ["【参考图对应】"]
    for i, (label, _) in enumerate(ref_map, 1):
        lines.append(f"图{i}：{label}")
    lines.append("参考图是设计参考，不是视频首帧；按镜头需要重新构图。")
    lines.append(f"\n【全局】{SEG_SECONDS}秒，{brief.get('ratio', '16:9')}，{st['video_global']}。")
    lines.append(f"全片只有一个主角「{c['name']}」：{c['identity']}；{c.get('scale', '')}，每个镜头外观、体型、配饰完全一致，参考图1。"
                 f"{c['name']}的声音：{c.get('voice', '')}。")
    lines.append("\n【分镜】（严格在下列时间点硬切）")
    for k, s in enumerate(g["shots"], 1):
        sc = scenes_by_id[s["scene"]]
        kf = next((i for i, (lab, sid) in enumerate(ref_map, 1) if sid == s["scene"]), None)
        where = f"{sc['place']}（参考图{kf}）" if kf else sc["place"]
        t = f"镜头{k:02d}｜{s['t0']}–{s['t1']}秒｜{s['size']}｜{s['camera']}｜场景：{where}｜画面：{s['action']}"
        if s.get("line"): t += f"｜台词：{c['name']}：“{s['line']}”"
        if s.get("sfx"): t += f"｜音效：{s['sfx']}"
        lines.append(t)
    lines.append("\n【声音】只有环境音、动作音效和角色台词/拟声，不要背景音乐。")
    if faceless(brief):
        lines.append(f"【物件主角】{NOFACE}；全片任何镜头都不能给它画上脸。")
    lines.append(f"【禁止】字幕、任何文字水印与Logo、出现第二个{c['name']}、角色突然出现或消失、肢体崩坏、多肢、穿模、闪烁跳变；{st['negatives']}。")
    return "\n".join(lines)


# ───────────────────────── workflow ─────────────────────────
def build_workflow(brief, p, style_id, styles):
    st = styles[style_id]
    c = p["character"]
    nodes, edges = [], []
    def add(n):
        n.setdefault("status", "planned"); n.setdefault("outputs", []); nodes.append(n); return n["id"]
    add(dict(id="N0_plan", stage="plan", libtv_type="text", libtv_mode=None, moss_node="asset.text", model=ark.CHAT_MODEL,
             prompt=None, params={}, inputs=[], status="done", outputs=[{"kind": "json", "local": "plan.json"}]))
    add(dict(id="N1_char", stage="character", libtv_type="image", libtv_mode="text2image", moss_node="gen.seedream",
             model=ark.IMAGE_MODEL, prompt=p_character(c, st, brief), params={"size": "2560x1440", "aspect": "16:9"}, inputs=[]))
    edges.append(["N0_plan", "N1_char"])
    sb = {s["id"]: s for s in p["scenes"]}
    for s in p["scenes"]:
        sid = f"N2_scene_{s['id']}"
        add(dict(id=sid, stage="scene", libtv_type="image", libtv_mode="text2image", moss_node="gen.seedream", model=ark.IMAGE_MODEL,
                 prompt=p_scene(s, st, brief), params={"size": "2560x1440", "aspect": "16:9"}, inputs=[], scene=s["id"]))
        edges.append(["N0_plan", sid])
        kid = f"N3_key_{s['id']}"
        add(dict(id=kid, stage="keyframe", libtv_type="image", libtv_mode="image2image", moss_node="gen.seedream", model=ark.IMAGE_MODEL,
                 prompt=p_keyframe(c, s, st, brief), params={"size": "2560x1440", "aspect": "16:9"}, inputs=["N1_char", sid], scene=s["id"]))
        edges += [["N1_char", kid], [sid, kid]]
    for g in p["segments"]:
        used = []
        for s in g["shots"]:
            if s["scene"] not in used: used.append(s["scene"])
        ref_map = [(f"角色「{c['name']}」设定图（只锁外观与比例）", None)]
        inputs = ["N1_char"]
        for sid in used[:5]:
            ref_map.append((f"{sb[sid]['place']} 关键帧（锁定场景、光线与主角站位）", sid))
            inputs.append(f"N3_key_{sid}")
        gid = f"N4_seg_{g['id']}"
        add(dict(id=gid, stage="segment", libtv_type="video", libtv_mode="mixed2video", moss_node="gen.t2v", model=ark.VIDEO_MODEL,
                 prompt=p_segment(g, c, sb, ref_map, st, brief),
                 params={"duration": SEG_SECONDS, "ratio": brief.get("ratio", "16:9"), "resolution": brief.get("resolution", "720p"),
                         "audio": True, "mode": "reference"},
                 inputs=inputs, shots=g["shots"]))
        for i in inputs: edges.append([i, gid])
    add(dict(id="N5_compose", stage="compose", libtv_type="video-clip", libtv_mode=None, moss_node="edit.clip", model="ffmpeg",
             prompt=None, params={}, inputs=[n["id"] for n in nodes if n["stage"] == "segment"]))
    for n in nodes:
        if n["stage"] == "segment": edges.append([n["id"], "N5_compose"])
    return dict(schema="travel-vlog.workflow/1", skill="travel-vlog", style=style_id, title=p.get("title"),
                created=datetime.datetime.now(datetime.timezone.utc).isoformat(), nodes=nodes, edges=edges)


def estimate(wf):
    cost = 0.0
    for n in wf["nodes"]:
        if n["libtv_type"] == "image": cost += 0.30 + 0.02 * max(0, len(n["inputs"]) - 1)
        if n["libtv_type"] == "video":
            w, h = ark.SEEDANCE_DIMS[n["params"]["resolution"]][n["params"]["ratio"]]
            cost += w * h * (24 * n["params"]["duration"] + 1) / 1024 * 70 / 1e6 * max(1, n["params"].get("takes", 1))
    return round(cost, 2)


def ensure_takes(wf, n_takes):
    """Give every segment n_takes candidates and a select node (N4s_pick_*) between it and the compose node.
    Also upgrades runs made before multi-take support: their one finished video becomes take 1."""
    if n_takes <= 1 and not any(n["stage"] == "select" for n in wf["nodes"]):
        return False
    changed = False
    comp = node_by(wf, "N5_compose")
    for seg in [n for n in wf["nodes"] if n["stage"] == "segment"]:
        if seg.get("takes") is None:
            t = []
            vid = next((o["local"] for o in seg.get("outputs", []) if o.get("kind") == "video"), None)
            if seg["status"] == "done" and vid:
                t.append(dict(k=1, task_id=seg.get("task_id"), status="done", local=vid, cost=seg.get("cost")))
            elif seg.get("task_id"):
                t.append(dict(k=1, task_id=seg["task_id"], status="submitted"))
            seg["takes"] = t
        want = max(n_takes, len(seg["takes"]), seg["params"].get("takes", 1))
        if seg["params"].get("takes") != want:
            seg["params"]["takes"] = want; changed = True
        if sum(1 for t in seg["takes"] if t.get("status") == "done") < want and seg["status"] == "done":
            seg["status"] = "planned"; changed = True
        pid = seg["id"].replace("N4_seg_", "N4s_pick_")
        if not any(n["id"] == pid for n in wf["nodes"]):
            i = wf["nodes"].index(seg)
            wf["nodes"].insert(i + 1, dict(id=pid, stage="select", libtv_type="judge", libtv_mode=None, moss_node="an.describe",
                                           model=ark.CHAT_MODEL, prompt=None, params={}, inputs=[seg["id"], "N1_char"],
                                           status="planned", outputs=[], shots=seg.get("shots")))
            wf["edges"] = [e for e in wf["edges"] if e != [seg["id"], "N5_compose"]] + [[seg["id"], pid], ["N1_char", pid], [pid, "N5_compose"]]
            comp["inputs"] = [pid if x == seg["id"] else x for x in comp["inputs"]]
            changed = True
        if seg["status"] != "done":
            node_by(wf, pid)["status"] = "planned"
    if changed:
        comp["status"] = "planned"
    return changed


# ───────────────────────── exports ─────────────────────────
def to_moss(wf):
    """skillslab.workflow/1 (MOSS r55 node types) for SkillsLab canvas preview and MOSS Core validation."""
    nodes, edges, col = [], [], {"plan": 0, "character": 1, "scene": 1, "keyframe": 2, "segment": 3, "select": 4, "compose": 5}
    rows = {}
    for n in wf["nodes"]:
        x = col[n["stage"]] * 340; y = rows.get(x, 0); rows[x] = y + 220
        if n["moss_node"] == "asset.text":
            params = {"text": (n.get("note") or wf.get("title") or "plan")[:4000]}
        elif n["moss_node"] == "gen.seedream":
            params = {"prompt": n["prompt"][:4000], "aspect": "16:9", "model": "seedream-5.0-pro", "size": "2k"}
        elif n["moss_node"] == "gen.t2v":
            params = {"prompt": n["prompt"][:4000], "model": "seedance-2.5", "resolution": n["params"]["resolution"],
                      "duration": n["params"]["duration"], "ratio": n["params"]["ratio"], "audio": True}
        elif n["moss_node"] == "an.describe":
            params = {"question": "从多个候选中按分镜动作完成度、角色一致性、瑕疵、画风选出最佳（travel-vlog judge.py）"}
        else:
            params = {}
        nodes.append({"id": n["id"], "type": n["moss_node"], "title": n["id"], "params": params, "position": {"x": x, "y": y}})
    ids = {n["id"]: n for n in wf["nodes"]}
    for s, t in wf["edges"]:
        a, b = ids[s], ids[t]
        if a["moss_node"] == "asset.text": continue  # the plan is a document; prompts are written into nodes
        if b["moss_node"] == "an.describe":
            if a["moss_node"] == "gen.t2v": edges.append({"source": s, "target": t, "targetPort": "video"})
            continue  # the review node reads the clip; the character sheet is passed by the script
        if a["moss_node"] == "an.describe":  # a MOSS gen node holds one result: the picked take feeds the timeline
            s = a["inputs"][0]
        if b["moss_node"] == "edit.clip":
            edges.append({"source": s, "target": t, "targetPort": "media"})
        else:
            edges.append({"source": s, "target": t, "targetPort": "refs"})
    # edit.clip takes one clip: one clip node per segment
    clips = [e for e in edges if e["targetPort"] == "media"]
    if len(clips) > 1:
        edges = [e for e in edges if e["targetPort"] != "media"]
        nodes = [n for n in nodes if n["id"] != "N5_compose"]
        for i, e in enumerate(clips):
            cid = f"N5_clip_{i + 1}"
            nodes.append({"id": cid, "type": "edit.clip", "title": cid, "params": {}, "position": {"x": 5 * 340, "y": i * 220}})
            edges.append({"source": e["source"], "target": cid, "targetPort": "media"})
    return {"schema": "skillslab.workflow/1", "id": "travel-vlog-" + wf["style"], "title": wf.get("title") or "travel vlog",
            "brief": "travel-vlog skill", "nodes": nodes, "edges": edges}


# ───────────────────────── execution ─────────────────────────
def node_by(wf, i): return next(n for n in wf["nodes"] if n["id"] == i)


def run_image(run, wf, n):
    refs = [os.path.join(run, node_by(wf, i)["outputs"][0]["local"]) for i in n["inputs"]]
    t0 = time.time()
    url, cost = ark.image(n["prompt"], refs=refs, size=n["params"]["size"])
    local = f"media/{n['id']}.jpg"
    ark.download(url, os.path.join(run, local))
    return dict(outputs=[{"kind": "image", "local": local}], cost=cost, seconds=round(time.time() - t0, 1))


def run_video(run, wf, n):
    refs = [(os.path.join(run, node_by(wf, i)["outputs"][0]["local"]), "reference_image") for i in n["inputs"]]
    t0 = time.time()
    want = max(1, n["params"].get("takes", 1))
    takes = n.setdefault("takes", [])
    if n.get("task_id") and not takes:  # runs from before multi-take support
        takes.append(dict(k=1, task_id=n["task_id"], status="submitted"))
    while len(takes) < want:
        takes.append(dict(k=len(takes) + 1, status="planned"))
    for t in takes:  # submit every missing take first, persisting each task id before any polling
        if not t.get("task_id") and t["status"] != "done":
            tid, est = ark.video_submit(n["prompt"], refs=refs, duration=n["params"]["duration"], ratio=n["params"]["ratio"],
                                        resolution=n["params"]["resolution"], audio=n["params"]["audio"])
            with lock:
                t.update(task_id=tid, status="submitted", cost_est=est)
                jsave(os.path.join(run, "workflow.json"), wf)  # --resume must never resubmit a paid task

    def fetch(t):
        if t["status"] == "done": return
        d = ark.video_poll(t["task_id"])
        if d.get("status") != "succeeded":
            t.update(status="failed", error=f"{d.get('status')}: {json.dumps(d.get('error'), ensure_ascii=False)[:300]}"); return
        content = d.get("content") or {}
        suffix = "" if want == 1 else f"_t{t['k']}"
        local = f"media/{n['id']}{suffix}.mp4"
        ark.download(content["video_url"], os.path.join(run, local))
        if content.get("last_frame_url"):
            ark.download(content["last_frame_url"], os.path.join(run, f"media/{n['id']}{suffix}_last.png"))
            t["last_frame"] = f"media/{n['id']}{suffix}_last.png"
        usage = d.get("usage") or {}
        t.update(status="done", local=local, seed=d.get("seed"),
                 cost=round((usage.get("completion_tokens") or 0) * 70 / 1e6, 2) or t.get("cost_est"))
    with cf.ThreadPoolExecutor(len(takes)) as ex:
        list(ex.map(fetch, takes))
    ok = [t for t in takes if t["status"] == "done"]
    if len(ok) < want:
        raise RuntimeError("takes failed: " + "; ".join(f"t{t['k']} {t.get('error', t['status'])}" for t in takes if t["status"] != "done"))
    out = [{"kind": "video", "local": ok[0]["local"]}] + [{"kind": "take", "local": t["local"]} for t in ok[1:]]
    return dict(outputs=out, cost=round(sum(t.get("cost") or 0 for t in takes), 2), seconds=round(time.time() - t0, 1))


def run_select(run, wf, n):
    """Auto-select the best take of a segment (judge.py); the picked take is this node's output."""
    seg = node_by(wf, n["inputs"][0])
    takes = [t for t in seg["takes"] if t["status"] == "done"]
    plan = jload(os.path.join(run, "plan.json"))
    style = wf.get("style_label") or jload(os.path.join(SKILL, "templates", "styles.json"))["presets"][wf["style"]]["label"]
    scenes = {s["id"]: s for s in plan["scenes"]}
    planned = [float(s["t0"]) for s in seg["shots"][1:]]
    char = os.path.join(run, node_by(wf, "N1_char")["outputs"][0]["local"])
    best, report = judge.select([os.path.join(run, t["local"]) for t in takes], char, seg["shots"], scenes,
                                plan["character"]["name"], style, planned, os.path.join(run, "takes_frames", seg["id"]))
    rp = f"media/{n['id']}.json"
    jsave(os.path.join(run, rp), report)
    n["selection"] = dict(picked=takes[best]["k"], scores={f"t{t['k']}": r["score"] for t, r in zip(takes, report["takes"])})
    return dict(outputs=[{"kind": "video", "local": takes[best]["local"]}, {"kind": "json", "local": rp}], cost=0.0)


def compose(run, wf, n):
    clips = [os.path.join(run, node_by(wf, i)["outputs"][0]["local"]) for i in n["inputs"]]
    lst = os.path.join(run, "media", "concat.txt")
    with open(lst, "w") as f:
        for c in clips: f.write(f"file '{c}'\n")
    out = os.path.join(run, "final.mp4")
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", lst,
           "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", out]
    if len(clips) == 1:
        shutil.copyfile(clips[0], out)
    else:
        subprocess.run(cmd, check=True)
    return dict(outputs=[{"kind": "video", "local": "final.mp4"}], cost=0.0)


def execute(run, wf, max_cost, threads=4, extra_fns=None):
    est = estimate(wf)
    spent = sum(n.get("cost") or 0 for n in wf["nodes"])
    if est - spent > max_cost:
        sys.exit(f"estimated remaining cost ¥{est - spent:.2f} exceeds --max-cost ¥{max_cost}")
    fn = {"image": run_image, "video": run_video, "judge": run_select, "video-clip": compose, **(extra_fns or {})}
    done = lambda i: node_by(wf, i)["status"] == "done"
    while True:
        # dependency waves: every node whose inputs are all done runs now (scenes start alongside the character sheet)
        todo = [n for n in wf["nodes"] if n["status"] != "done" and all(done(i) for i in n["inputs"])]
        if not todo: break
        stage = "+".join(sorted({n["stage"] for n in todo}))
        print(f"[{time.strftime('%H:%M:%S')}] wave {stage}: {len(todo)} node(s)", flush=True)
        def work(n):
            n["status"] = "running"; n["t_submit"] = time.time()
            try:
                r = fn[n["libtv_type"]](run, wf, n)
                with lock:
                    n.update(r); n["status"] = "done"; n["t_done"] = time.time()
            except Exception as e:
                with lock:
                    n["status"] = "failed"; n["error"] = str(e)[:500]
            with lock:
                jsave(os.path.join(run, "workflow.json"), wf)
            print(f"   {n['id']}: {n['status']} {n.get('error', '')[:200]}", flush=True)
        with cf.ThreadPoolExecutor(threads) as ex:
            list(ex.map(work, todo))
        if any(n["status"] != "done" for n in todo):
            sys.exit(f"stage {stage} has failures; fix and rerun with --resume {run} --execute")
    total = round(sum(n.get("cost") or 0 for n in wf["nodes"]), 2)
    wf["cost_cny"] = total
    jsave(os.path.join(run, "workflow.json"), wf)
    print(f"done: {os.path.join(run, 'final.mp4')}  cost≈¥{total}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--brief"); ap.add_argument("--style", default="realistic_travel")
    ap.add_argument("--run-id"); ap.add_argument("--resume")
    ap.add_argument("--execute", action="store_true"); ap.add_argument("--max-cost", type=float, default=30.0)
    ap.add_argument("--threads", type=int, default=4)
    ap.add_argument("--takes", type=int, default=1, help="candidates per 15 s segment; >1 adds an auto-select node (judge.py)")
    ap.add_argument("--plan", help="reuse an existing plan.json (e.g. to render one plan in several styles)")
    a = ap.parse_args()
    styles = jload(os.path.join(SKILL, "templates", "styles.json"))["presets"]
    if a.resume:
        run = os.path.abspath(a.resume); wf = jload(os.path.join(run, "workflow.json"))
        if ensure_takes(wf, a.takes):
            jsave(os.path.join(run, "workflow.json"), wf); jsave(os.path.join(run, "moss_workflow.json"), to_moss(wf))
            print(f"takes → {a.takes}; estimated total ¥{estimate(wf)}")
    else:
        brief = jload(a.brief)
        if a.style not in styles: sys.exit(f"unknown style {a.style}; choose from {list(styles)}")
        rid = a.run_id or time.strftime("%Y%m%d-%H%M%S") + "-" + a.style
        run = os.path.join(RUNS, rid); os.makedirs(os.path.join(run, "media"), exist_ok=True)
        jsave(os.path.join(run, "brief.json"), brief)
        p = jload(a.plan) if a.plan else plan(brief, a.style, styles)
        jsave(os.path.join(run, "plan.json"), p)
        wf = build_workflow(brief, p, a.style, styles)
        ensure_takes(wf, a.takes)
        jsave(os.path.join(run, "workflow.json"), wf)
        jsave(os.path.join(run, "moss_workflow.json"), to_moss(wf))
        print(f"run dir: {run}\nnodes: {len(wf['nodes'])}  edges: {len(wf['edges'])}  estimated cost ¥{estimate(wf)}")
    if a.execute:
        execute(run, wf, a.max_cost, a.threads)


if __name__ == "__main__":
    main()
