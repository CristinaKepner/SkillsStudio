#!/usr/bin/env python3
"""Validate a travel-vlog run.

Checks (written to <run>/validate.json):
  structure  the run's node graph as LibTV kinds/motifs, cosine-compared with every workflow cluster, genre profile
             and the travel-vlog cluster profile (is the generated workflow like the cluster it was distilled from?)
  norms      run metrics placed in the travel cluster's distributions (refs per video, timecodes, prompt length)
  moss       the exported moss_workflow.json validated against the real MOSS r55 node registry (SkillsLab validator)
  media      ffprobe of final.mp4 (duration, size, audio), detected hard cuts vs planned cuts
  judge      doubao-seed vision judge: every image node (style, stage correctness, identity) and the video
             (frame at each planned shot midpoint: action/scene match, identity vs character sheet, style, text)
Usage: python3 validate.py <run_dir> [--no-judge]
"""
import argparse, json, math, os, re, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
SKILL = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import ark  # noqa: E402

KIND = {"character": "image:t2i", "scene": "image:t2i", "keyframe": "image:i2i", "segment": "video:ref2v", "compose": "agent:video-clip"}
SKILLSLAB = os.environ.get("SKILLSLAB_ROOT", "<local>")


def cos(a, b):
    ks = set(a) | set(b)
    n = sum(a.get(k, 0) * b.get(k, 0) for k in ks)
    da = math.sqrt(sum(v * v for v in a.values())); db = math.sqrt(sum(v * v for v in b.values()))
    return n / (da * db) if da and db else 0.0


def structure(wf, prof):
    gens = [n for n in wf["nodes"] if n["stage"] in ("character", "scene", "keyframe", "segment")]
    kc = {}
    for n in gens: kc[KIND[n["stage"]]] = kc.get(KIND[n["stage"]], 0) + 1 / len(gens)
    st = {n["id"]: n["stage"] for n in wf["nodes"]}
    src = {n["id"]: n["inputs"][0] for n in wf["nodes"] if n["stage"] == "select"}  # the select node is QC, not a LibTV node: see through it
    mo = {}
    es = [(st[src.get(s, s)], st[t]) for s, t in wf["edges"] if st[s] != "plan" and st[t] != "select"]
    for a, b in es:
        k = f"{KIND[a]}>{KIND[b]}"; mo[k] = mo.get(k, 0) + 1 / len(es)
    rows = []
    for name, p in prof["profiles"].items():
        rows.append(dict(profile=name, kind=p["kind"], n=p["n"], kinds_cos=round(cos(kc, p["kinds"]), 3),
                         motifs_cos=round(cos(mo, p["motifs"]), 3)))
    def collapse(m):  # LibTV users re-import generated stills as upload nodes; treat any still as image:*
        out = {}
        for k, v in m.items():
            a, b = k.split(">")
            a = "image:*" if a.startswith("image:") else a
            b = "image:*" if b.startswith("image:") else b
            out[f"{a}>{b}"] = out.get(f"{a}>{b}", 0) + v
        return out
    for r in rows:
        p = prof["profiles"][r["profile"]]
        r["motifs_cos_collapsed"] = round(cos(collapse(mo), collapse(p["motifs"])), 3)
        r["score"] = round((r["kinds_cos"] + r["motifs_cos"]) / 2, 3)
        r["score_collapsed"] = round((r["kinds_cos"] + r["motifs_cos_collapsed"]) / 2, 3)
    rows.sort(key=lambda r: -r["score_collapsed"])
    wf_rank = [r for r in rows if r["kind"] == "workflow"]
    genre_rank = [r for r in rows if r["kind"] == "genre"]
    return dict(run_kinds={k: round(v, 3) for k, v in kc.items()}, run_motifs={k: round(v, 3) for k, v in mo.items()},
                skill_profile=next(r for r in rows if r["kind"] == "skill"), nearest_workflow=wf_rank[:3],
                nearest_genre=genre_rank[:5],
                skill_vs_workflows=f"{1 + sum(1 for r in wf_rank if r['score_collapsed'] > next(x for x in rows if x['kind'] == 'skill')['score_collapsed'])}/{len(wf_rank) + 1}",
                n_genres=len(genre_rank))


def pct_of(v, q):
    if not q: return None
    for name, key in (("<p10", "p10"), ("p10–p25", "p25"), ("p25–p50", "median"), ("p50–p75", "p75"), ("p75–p90", "p90")):
        if v <= q[key]: return name
    return ">p90"


def norms(wf, prof):
    nq = prof["norms"]; out = {}
    segs = [n for n in wf["nodes"] if n["stage"] == "segment"]
    imgs = [n for n in wf["nodes"] if n["libtv_type"] == "image"]
    tc = re.compile(r"\d+(\.\d+)?\s*[-–~到至]\s*\d+(\.\d+)?\s*(秒|s)")
    vals = dict(video_refs=sum(len(n["inputs"]) for n in segs) / len(segs),
                video_prompt_len=sum(len(n["prompt"]) for n in segs) / len(segs),
                video_timecodes=sum(len(tc.findall(n["prompt"])) for n in segs) / len(segs),
                video_seconds=segs[0]["params"]["duration"],
                image_prompt_len=sum(len(n["prompt"]) for n in imgs) / len(imgs),
                image_refs=sum(len(n["inputs"]) for n in imgs) / len(imgs))
    for k, v in vals.items():
        out[k] = dict(run=round(v, 1), cluster=nq.get(k), band=pct_of(v, nq.get(k)))
    return out


def moss(run):
    try:
        r = subprocess.run(["node", os.path.join(HERE, "moss_check.mjs"), os.path.join(run, "moss_workflow.json")],
                           cwd=SKILLSLAB, capture_output=True, text=True, timeout=120)
        return json.loads(r.stdout.strip().splitlines()[-1])
    except Exception as e:
        return dict(valid=None, error=str(e)[:300])


def probe(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height,r_frame_rate",
                        "-of", "json", path], capture_output=True, text=True)
    d = json.loads(r.stdout)
    v = next((s for s in d["streams"] if s["codec_type"] == "video"), {})
    return dict(duration=round(float(d["format"]["duration"]), 2), width=v.get("width"), height=v.get("height"),
                fps=v.get("r_frame_rate"), audio=any(s["codec_type"] == "audio" for s in d["streams"]))


def cuts(path, thr=0.3):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-i", path, "-vf", f"select='gt(scene,{thr})',showinfo", "-an", "-f", "null", "-"],
                       capture_output=True, text=True)
    return [round(float(m), 2) for m in re.findall(r"pts_time:([\d.]+)", r.stderr)]


def frame(path, t, out):
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{t:.2f}", "-i", path, "-frames:v", "1", "-vf", "scale=960:-2", out], check=True)
    return out


IMG_JUDGE = """你是AI视频美术审片员。下面是旅行vlog技能生成的「{stage}」图。目标画风：{style}（{suffix}）。
{extra}
只输出JSON：{{"style_score": 1-5（与目标画风的吻合度）, "stage_ok": true/false, "identity_score": {idq}, "issues": ["≤3条具体问题"]}}"""

VID_JUDGE = """你是AI视频审片员。第1张图是主角「{name}」的角色设定图；后面每个镜头各有2张帧（镜头中点、镜头接近结尾），共{n}张，按镜头顺序排列，对应下列分镜（动作是否完成以两帧合起来判断）：
{shots}
目标画风：{style}。
逐镜判断画面与分镜是否吻合，并整体评分。只输出JSON：
{{"shots": [{{"k": 1, "action_match": "yes/partial/no", "scene_match": "yes/partial/no", "identity": 1-5}}],
 "style_score": 1-5, "identity_consistency": 1-5, "has_text_or_subtitle": true/false, "duplicate_character": true/false,
 "artifacts": ["≤3条"], "verdict": "≤40字"}}"""


def judge(run, wf, styles):
    st = styles[wf["style"]]
    by = {n["id"]: n for n in wf["nodes"]}
    plan = json.load(open(os.path.join(run, "plan.json")))
    scenes = {s["id"]: s for s in plan["scenes"]}
    char = os.path.join(run, by["N1_char"]["outputs"][0]["local"])
    res = {"images": {}, "segments": {}}
    for n in wf["nodes"]:
        if n["libtv_type"] != "image" or n["status"] != "done": continue
        img = os.path.join(run, n["outputs"][0]["local"])
        if n["stage"] == "character":
            extra, ims, idq = "判断 stage_ok：是否为白底、同一角色的正/侧/背多视图设定图，且只有这一个角色。", [img], "null"
        elif n["stage"] == "scene":
            s = scenes[n["scene"]]
            extra, ims, idq = f"判断 stage_ok：画面是否是「{s['place']}」，且没有出现主角「{plan['character']['name']}」（{plan['character']['identity']}）；普通路人允许出现，不算违规。", [img], "null"
        else:
            s = scenes[n["scene"]]
            extra = f"第1张是角色设定图，第2张是待审关键帧。判断 stage_ok：关键帧里是否只有一个该角色，且身处「{s['place']}」。identity_score 为关键帧角色与设定图的一致度。"
            ims, idq = [char, img], "1-5"
        try:
            txt, _ = ark.vision(IMG_JUDGE.format(stage=n["stage"], style=st["label"], suffix=st["image_suffix"], extra=extra, idq=idq), ims)
            res["images"][n["id"]] = ark.parse_json(txt)
        except Exception as e:
            res["images"][n["id"]] = {"error": str(e)[:200]}
    os.makedirs(os.path.join(run, "frames"), exist_ok=True); os.makedirs(os.path.join(run, "frames_late"), exist_ok=True)
    picked = {x["inputs"][0]: x["outputs"][0]["local"] for x in wf["nodes"] if x["stage"] == "select" and x["status"] == "done"}
    for n in wf["nodes"]:
        if n["stage"] != "segment" or n["status"] != "done": continue
        vid = os.path.join(run, picked.get(n["id"], n["outputs"][0]["local"]))
        frames, desc = [], []
        for k, s in enumerate(n["shots"], 1):
            t0, t1 = float(s["t0"]), float(s["t1"])
            frames.append(frame(vid, (t0 + t1) / 2, os.path.join(run, "frames", f"{n['id']}_shot{k:02d}.jpg")))  # midpoint (also used for the grid)
            frames.append(frame(vid, t0 + 0.85 * (t1 - t0), os.path.join(run, "frames_late", f"{n['id']}_shot{k:02d}.jpg")))
            desc.append(f"镜头{k}（{s['t0']}–{s['t1']}秒，{scenes[s['scene']]['place']}）：{s['size']}；{s['action']}")
        try:
            txt, _ = ark.vision(VID_JUDGE.format(name=plan["character"]["name"], n=len(frames), shots="\n".join(desc), style=st["label"]),
                                [char] + frames, max_tokens=2000)
            res["segments"][n["id"]] = ark.parse_json(txt)
        except Exception as e:
            res["segments"][n["id"]] = {"error": str(e)[:200]}
    # summary
    im = [v for v in res["images"].values() if "style_score" in v]
    sg = [v for v in res["segments"].values() if "style_score" in v]
    sh = [s for v in sg for s in v.get("shots", [])]
    res["summary"] = dict(
        image_style_mean=round(sum(v["style_score"] for v in im) / len(im), 2) if im else None,
        image_stage_ok=f"{sum(1 for v in im if v.get('stage_ok'))}/{len(im)}",
        keyframe_identity_mean=round(sum(v["identity_score"] for v in im if isinstance(v.get("identity_score"), (int, float))) /
                                     max(1, sum(1 for v in im if isinstance(v.get("identity_score"), (int, float)))), 2),
        video_style_mean=round(sum(v["style_score"] for v in sg) / len(sg), 2) if sg else None,
        video_identity_mean=round(sum(v["identity_consistency"] for v in sg) / len(sg), 2) if sg else None,
        shot_action_match=f"{sum(1 for s in sh if s.get('action_match') == 'yes')} yes / {sum(1 for s in sh if s.get('action_match') == 'partial')} partial / {len(sh)}",
        shot_scene_match=f"{sum(1 for s in sh if s.get('scene_match') == 'yes')} yes / {len(sh)}",
        text_or_subtitle=any(v.get("has_text_or_subtitle") for v in sg),
        duplicate_character=any(v.get("duplicate_character") for v in sg))
    return res


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("run"); ap.add_argument("--no-judge", action="store_true")
    a = ap.parse_args()
    run = os.path.abspath(a.run)
    wf = json.load(open(os.path.join(run, "workflow.json")))
    prof = json.load(open(os.path.join(SKILL, "templates", "cluster_profile.json")))
    styles = json.load(open(os.path.join(SKILL, "templates", "styles.json")))["presets"]
    out = dict(run=os.path.basename(run), style=wf["style"], structure=structure(wf, prof), norms=norms(wf, prof), moss=moss(run))
    fin = os.path.join(run, "final.mp4")
    if os.path.exists(fin):
        segs = [n for n in wf["nodes"] if n["stage"] == "segment"]
        planned = []
        off = 0.0
        for n in segs:
            planned += [off + float(s["t0"]) for s in n["shots"][1:]]
            off += n["params"]["duration"]
        if len(segs) > 1:
            planned += [n["params"]["duration"] * (i + 1) for i in range(len(segs) - 1)]
        det = cuts(fin)
        hit = sum(1 for p in planned if any(abs(p - d) <= 0.75 for d in det))
        out["media"] = dict(probe=probe(fin), planned_cuts=sorted(planned), detected_cuts=det,
                            planned_cut_hits=f"{hit}/{len(planned)}", cost_cny=wf.get("cost_cny"))
    if not a.no_judge and os.path.exists(fin):
        out["judge"] = judge(run, wf, styles)
    json.dump(out, open(os.path.join(run, "validate.json"), "w"), ensure_ascii=False, indent=1)
    s = out["structure"]
    print(json.dumps(dict(style=out["style"], skill_profile=s["skill_profile"], nearest_workflow=s["nearest_workflow"][0],
                          skill_rank_among_workflow_profiles=s["skill_vs_workflows"], moss=out["moss"].get("valid"),
                          media=out.get("media", {}).get("probe"), cuts=out.get("media", {}).get("planned_cut_hits"),
                          judge=out.get("judge", {}).get("summary")), ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
