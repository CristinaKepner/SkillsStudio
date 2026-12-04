#!/usr/bin/env python3
"""narrative-film: story template card (reverse-engineered AI short film) → shot replication / new-story planning.

  replicate  pick shots k of the source film; rebuild each from the card + shot analysis only (no source frames as input):
             Seedream keyframe (2.33:1) → Seedance 2.5 (refs mode; photoreal people fall back to text-only) → compare
             with the source shot (doubao vision, fidelity per dimension).
  plan       a new logline in the same template: acts, motifs, shot list with keyframe/video prompts (no spend).

Usage:
  python3 run.py replicate --film where-letters-fall --shots 32,14,35 [--dur 5] --execute
  python3 run.py plan --film where-letters-fall --logline "..." [--minutes 2]
"""
import argparse, concurrent.futures as cf, json, os, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
SKILL = os.path.dirname(HERE)
PROJ = os.path.dirname(os.path.dirname(SKILL))
sys.path.insert(0, os.path.join(PROJ, "scripts"))
import ark  # noqa: E402

ark.SEEDANCE_DIMS["720p"].setdefault("21:9", (1680, 720))
RUNS = os.path.join(PROJ, "skill_runs", "narrative-film")


def jload(p): return json.load(open(p))


def jsave(p, d): json.dump(d, open(p, "w"), ensure_ascii=False, indent=1)


def load(film):
    card = jload(os.path.join(PROJ, "data", "recipes", "films", film + ".json"))
    an = jload(os.path.join(PROJ, "data", "analysis", "films", film, "final", "shots.json"))
    au = jload(os.path.join(PROJ, "data", "analysis", "films", film, "final", "audio.json"))
    return card, an, au


SHOTP = """你是电影摄影指导。根据「风格卡」和这一镜的拉片描述，写出重建该镜头的提示词（不能看原片，只能靠描述）。
风格卡：{style}
人物外观表：{chars}
本镜（第 {k} 镜，{t0:.1f}–{t1:.1f}s，时长 {dur:.1f}s）：{shot}
同时段旁白/对白：{lines}
只输出 JSON（英文提示词）：
{{"has_person": true/false, "keyframe": "单帧画面提示词：景别、机位、构图、主体外观（逐字用外观表）、动作瞬间、场景、光线、色调、镜头焦段与景深、胶片质感，2.33:1",
 "video": "视频提示词：同一画面如何运动（演员动作、环境运动、机位运动），节奏，声音（环境音/音效，不要音乐和人声），无字幕",
 "negative": "..."}}"""


def shot_prompt(card, an, au, k):
    s = an["shots"][k - 1]
    lines = " ".join(l["text"] for l in au.get("lines", []) if l["t1"] > s["t0"] and l["t0"] < s["t1"]) or "（无）"
    txt, _ = ark.chat([{"role": "user", "content": SHOTP.format(
        style=json.dumps(card.get("visual_style"), ensure_ascii=False), chars=json.dumps(card.get("characters"), ensure_ascii=False),
        k=k, t0=s["t0"], t1=s["t1"], dur=s["len"], lines=lines,
        shot=json.dumps({x: s.get(x) for x in ("shot_size", "angle", "camera_guess", "subject", "action", "setting", "lighting", "palette", "role")}, ensure_ascii=False))}],
        max_tokens=1500, temperature=0.3, json_mode=True)
    return ark.parse_json(txt)


def grab(video, t, out, w=1344):
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{t:.2f}", "-i", video, "-frames:v", "1", "-vf", f"scale={w}:-2", out], check=True)
    return out


FID = """第 1–2 张是原片某镜头的两帧（中点、80% 处），第 3–4 张是重建镜头的同位置两帧。重建时没有看过原片，只依据文字描述。
逐项打 1–5 分（5=几乎一致）：只输出 JSON
{{"composition":分,"subject_look":分,"action":分,"lighting":分,"palette":分,"setting":分,"overall":分,"quality":重建画面本身的质量1-5,"notes":"≤40字"}}"""


def replicate(a):
    card, an, au = load(a.film)
    src = os.path.join(PROJ, "media", "films", a.film, "final.mp4")
    run = os.path.join(RUNS, a.run_id or f"{a.film}-rep"); os.makedirs(os.path.join(run, "media"), exist_ok=True)
    shots = [int(x) for x in a.shots.split(",")]
    state_p = os.path.join(run, "state.json")
    st = jload(state_p) if os.path.exists(state_p) else {"film": a.film, "shots": {}, "cost": 0.0}

    def one(k):
        S = st["shots"].setdefault(str(k), {})
        s = an["shots"][k - 1]
        if "prompt" not in S: S["prompt"] = shot_prompt(card, an, au, k)
        P = S["prompt"]
        if not a.execute: return
        kf = os.path.join(run, "media", f"k{k:02d}_key.jpg")
        if not os.path.exists(kf):
            url, c = ark.image(P["keyframe"] + " No text, no watermark.", size="3136x1344"); ark.download(url, kf); st["cost"] += c
        vid = os.path.join(run, "media", f"k{k:02d}.mp4")
        if not os.path.exists(vid):
            prompt = f"[Reference] Image 1 is the keyframe: match its framing, subject, light and palette.\n{P['video']}\nAvoid: {P.get('negative', '')}, subtitles, text."
            mode = "refs"
            try:
                tid, est = ark.video_submit(prompt, refs=[(kf, "reference_image")], duration=a.dur, ratio="21:9", resolution="720p", audio=True)
            except RuntimeError as e:
                if "SensitiveContentDetected" not in str(e): raise
                mode = "text-only"
                tid, est = ark.video_submit(P["keyframe"] + "\n" + P["video"] + f"\nAvoid: {P.get('negative', '')}, subtitles, text.",
                                            refs=[], duration=a.dur, ratio="21:9", resolution="720p", audio=True)
            S.update(task_id=tid, mode=mode, est=est); jsave(state_p, st)
            d = ark.video_poll(tid)
            if d.get("status") != "succeeded": S["error"] = str(d.get("error"))[:300]; return
            ark.download(d["content"]["video_url"], vid)
            S["cost"] = round(((d.get("usage") or {}).get("completion_tokens") or 0) * 70 / 1e6, 2) or est
        o = [grab(src, s["t0"] + f * s["len"], os.path.join(run, "media", f"k{k:02d}_src_{i}.jpg")) for i, f in enumerate((0.5, 0.8))]
        r = [grab(vid, f * a.dur, os.path.join(run, "media", f"k{k:02d}_ours_{i}.jpg")) for i, f in enumerate((0.5, 0.8))]
        txt, _ = ark.vision(FID, o + r, max_tokens=400)
        S["fidelity"] = ark.parse_json(txt)

    with cf.ThreadPoolExecutor(len(shots)) as ex:
        for k, f in zip(shots, [ex.submit(one, k) for k in shots]):
            try: f.result()
            except Exception as e: st["shots"][str(k)]["error"] = str(e)[:300]; print("shot", k, "ERR", e)  # noqa: E701
    st["cost"] = round(st["cost"] + sum(v.get("cost") or 0 for v in st["shots"].values()), 2)
    jsave(state_p, st)
    for k in shots:
        S = st["shots"][str(k)]
        print(k, S.get("mode"), S.get("fidelity"), S.get("error", ""))
    print("run:", run, "cost≈¥", st["cost"])


PLAN = """用下面这部 AI 短片的「叙事模板卡」，为新故事写一份可直接生成的分镜计划。
模板卡：{card}
新故事 logline：{logline}
目标时长：{minutes} 分钟（平均每镜 {avg} 秒）
要求：沿用模板的结构比例、视角、母题使用方式（为新故事设计对应母题）、视觉风格与剪辑节奏；人物外观写成英文锁定描述；每镜给英文 keyframe/video 提示词。
只输出 JSON：{{"title":"","logline":"","acts":[{{"act":"","t0":0,"t1":0,"beat":""}}],"motifs":[""],"characters":[{{"id":"","look":""}}],
"shots":[{{"k":1,"t0":0,"t1":0,"act":"","size":"","camera":"","action":"","line":"旁白/对白","keyframe":"","video":""}}]}}"""


def plan(a):
    card, an, _ = load(a.film)
    keep = {k: card.get(k) for k in ("theme", "pov", "structure", "motifs", "visual_style", "editing", "sound", "craft_lessons", "prompt_snippets")}
    txt, _ = ark.chat([{"role": "user", "content": PLAN.format(card=json.dumps(keep, ensure_ascii=False), logline=a.logline, minutes=a.minutes,
                                                              avg=(card.get("editing") or {}).get("avg_shot_s", 6))}], max_tokens=8000, temperature=0.5, json_mode=True)
    p = ark.parse_json(txt)
    run = os.path.join(RUNS, a.run_id or time.strftime("%Y%m%d-%H%M%S") + "-plan"); os.makedirs(run, exist_ok=True)
    jsave(os.path.join(run, "plan.json"), p)
    print(run, len(p.get("shots", [])), "shots")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["replicate", "plan"]); ap.add_argument("--film", default="where-letters-fall")
    ap.add_argument("--shots", default="32,14,35"); ap.add_argument("--dur", type=int, default=5)
    ap.add_argument("--logline"); ap.add_argument("--minutes", type=float, default=2)
    ap.add_argument("--run-id"); ap.add_argument("--execute", action="store_true")
    a = ap.parse_args()
    (replicate if a.cmd == "replicate" else plan)(a)
