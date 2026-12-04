"""Shared media checks and the take-selection judge (used by run.py's select node and by validate.py).

Selection of one take among N candidates for a 15 s segment:
  hard     detected hard cuts vs planned shot boundaries, duration, audio present
  absolute per take: 2 frames per shot (mid, 85 %) + character sheet → doubao vision: action/scene match per shot,
           identity, style, text/subtitle, duplicate character
  compare  pairwise: for every pair of takes the judge sees both in both orders; a win counts only if the two
           orders agree, otherwise a tie (position-bias control) → (wins + 0.5·ties) / (N − 1)
  score    0.35·absolute + 0.40·comparative + 0.25·cut hits, minus 0.5 for text/subtitles or a duplicate character
"""
import json, os, re, subprocess

import ark

ACT = {"yes": 1.0, "partial": 0.5, "no": 0.0}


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


def cut_hits(planned, detected, tol=0.75):
    return sum(1 for p in planned if any(abs(p - d) <= tol for d in detected))


def frame(path, t, out):
    os.makedirs(os.path.dirname(out), exist_ok=True)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{t:.2f}", "-i", path, "-frames:v", "1", "-vf", "scale=960:-2", out], check=True)
    return out


ABS = """你是AI视频审片员。第1张图是主角「{name}」的角色设定图；后面每个镜头各有2张帧（镜头中点、接近结尾），共{n}张，按镜头顺序排列，对应下列分镜（动作是否完成以两帧合起来判断）：
{shots}
目标画风：{style}。
严格打分，不要因为整体好看就给满分；动作只做了一半记 partial。只输出JSON：
{{"shots": [{{"k": 1, "action_match": "yes/partial/no", "scene_match": "yes/partial/no", "identity": 1-5}}],
 "style_score": 1-5, "identity_consistency": 1-5, "has_text_or_subtitle": true/false（只算后期叠加的字幕、水印、标题字；场景里自然出现的招牌、店名、路牌不算）, "duplicate_character": true/false,
 "artifacts": ["≤3条"], "verdict": "≤40字"}}"""

PAIR = """你是AI视频审片员。第1张图是主角「{name}」的角色设定图。之后是同一段分镜的两个候选视频：
候选A = 第2–{a_end}张，候选B = 第{b_start}–{b_end}张（每个候选每个镜头中点各一张，按镜头顺序）。
分镜：
{shots}
比较标准（按重要性）：分镜动作是否演出完整、场景是否对 > 角色与设定图一致、无重复角色 > 画面瑕疵（崩坏、穿模、闪烁）> 画风统一。
只输出JSON：{{"better": "A 或 B 或 tie", "reason": "≤40字"}}"""


def shot_frames(video, shots, outdir, tag):
    mids, pairs = [], []
    for k, s in enumerate(shots, 1):
        t0, t1 = float(s["t0"]), float(s["t1"])
        a = frame(video, (t0 + t1) / 2, os.path.join(outdir, f"{tag}_shot{k:02d}_mid.jpg"))
        b = frame(video, t0 + 0.85 * (t1 - t0), os.path.join(outdir, f"{tag}_shot{k:02d}_late.jpg"))
        mids.append(a); pairs += [a, b]
    return mids, pairs


def shot_desc(shots, scenes):
    return "\n".join(f"镜头{k}（{s['t0']}–{s['t1']}秒，{scenes[s['scene']]['place']}）：{s['size']}；{s['action']}" for k, s in enumerate(shots, 1))


def absolute(char, pairs, shots, scenes, name, style):
    txt, _ = ark.vision(ABS.format(name=name, n=len(pairs), shots=shot_desc(shots, scenes), style=style), [char] + pairs, max_tokens=2000)
    j = ark.parse_json(txt)
    sh = j.get("shots", [])
    act = sum(ACT.get(x.get("action_match"), 0) for x in sh) / max(1, len(shots))
    scn = sum(ACT.get(x.get("scene_match"), 0) for x in sh) / max(1, len(shots))
    ident = (j.get("identity_consistency", 3) - 1) / 4
    sty = (j.get("style_score", 3) - 1) / 4
    j["abs_score"] = round(0.45 * act + 0.15 * scn + 0.25 * ident + 0.15 * sty, 3)
    return j


def compare(char, mids_by_take, shots, scenes, name):
    """Pairwise judging with both orders for every pair; a win counts only if both orders agree (position-bias control).
    Returns per-take score = (wins + 0.5·ties) / (n − 1)."""
    n = len(mids_by_take)
    pts, raw = [0.0] * n, []
    m = len(shots)
    for i in range(n):
        for k in range(i + 1, n):
            votes = []
            for first, second in ((i, k), (k, i)):
                ims = [char] + mids_by_take[first] + mids_by_take[second]
                txt, _ = ark.vision(PAIR.format(name=name, a_end=1 + m, b_start=2 + m, b_end=1 + 2 * m, shots=shot_desc(shots, scenes)),
                                    ims, max_tokens=200)
                j = ark.parse_json(txt)
                b = str(j.get("better", "tie")).strip().upper()[:1]
                win = first if b == "A" else second if b == "B" else None
                votes.append(win); raw.append(dict(pair=f"t{first + 1} vs t{second + 1}", better=j.get("better"), reason=j.get("reason")))
            if votes[0] is not None and votes[0] == votes[1]:
                pts[votes[0]] += 1.0
            else:
                pts[i] += 0.5; pts[k] += 0.5
    return [round(p / max(1, n - 1), 3) for p in pts], raw


def select(takes, char, shots, scenes, name, style, planned_cuts, outdir):
    """takes: list of local video paths. Returns (best_index, report)."""
    rep, mids_all = [], []
    for i, v in enumerate(takes):
        p = probe(v)
        det = cuts(v)
        hits = cut_hits(planned_cuts, det)
        mids, pairs = shot_frames(v, shots, outdir, f"take{i + 1}")
        mids_all.append(mids)
        try:
            a = absolute(char, pairs, shots, scenes, name, style)
        except Exception as e:
            a = {"abs_score": 0.0, "error": str(e)[:200]}
        rep.append(dict(take=i + 1, file=os.path.basename(v), probe=p, detected_cuts=det, cut_hits=f"{hits}/{len(planned_cuts)}",
                        cut_score=round(hits / max(1, len(planned_cuts)), 3), judge=a))
    if len(takes) > 1:
        try:
            cmp_scores, raw = compare(char, mids_all, shots, scenes, name)
        except Exception as e:
            cmp_scores, raw = [0.5] * len(takes), [{"error": str(e)[:200]}]
    else:
        cmp_scores, raw = [1.0], []
    for r, c in zip(rep, cmp_scores):
        pen = 0.5 if (r["judge"].get("has_text_or_subtitle") or r["judge"].get("duplicate_character")) else 0.0
        pen += 0.3 if not r["probe"]["audio"] else 0.0
        r["cmp_score"] = c
        r["score"] = round(0.35 * r["judge"].get("abs_score", 0) + 0.40 * c + 0.25 * r["cut_score"] - pen, 3)
    best = max(range(len(rep)), key=lambda i: rep[i]["score"])
    return best, dict(takes=rep, compare=raw, picked=best + 1,
                      weights="0.35·absolute + 0.40·pairwise (both orders, consistent wins only) + 0.25·cut hits − penalties")
