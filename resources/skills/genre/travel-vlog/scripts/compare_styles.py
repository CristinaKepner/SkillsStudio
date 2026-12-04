#!/usr/bin/env python3
"""Compare runs that share one plan but use different style presets.

1. Blind style identification: every shot-midpoint frame (and every keyframe image) is shown alone to the
   vision judge with the full list of preset labels; accuracy = style controllability.
2. Contact sheet: rows = styles, columns = character sheet + shot frames → <out>/style_grid.jpg
3. Writes <out>/compare.json (accuracy, confusion, per-run judge summaries if validate.json exists).
Usage: python3 compare_styles.py <out_dir> <run_dir> [<run_dir> ...]
"""
import collections, json, os, random, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
SKILL = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import ark  # noqa: E402

ASK = """下面这张图来自一支AI旅行vlog。请判断它的画风最接近哪一个选项（只能选一个）：
{opts}
只输出JSON：{{"choice": "选项编号字母", "why": "≤20字"}}"""


def main():
    out, runs = sys.argv[1], sys.argv[2:]
    os.makedirs(out, exist_ok=True)
    styles = json.load(open(os.path.join(SKILL, "templates", "styles.json")))["presets"]
    keys = list(styles)
    letters = "ABCDEFGH"
    opts = "\n".join(f"{letters[i]}. {styles[k]['label']}" for i, k in enumerate(keys))
    items = []
    rows = []
    for r in runs:
        wf = json.load(open(os.path.join(r, "workflow.json")))
        fr = sorted(f for f in os.listdir(os.path.join(r, "frames"))) if os.path.isdir(os.path.join(r, "frames")) else []
        frames = [os.path.join(r, "frames", f) for f in fr]
        keyimgs = [os.path.join(r, n["outputs"][0]["local"]) for n in wf["nodes"] if n["stage"] == "keyframe" and n["status"] == "done"]
        for p in frames: items.append((wf["style"], "video_frame", p))
        for p in keyimgs: items.append((wf["style"], "keyframe", p))
        char = os.path.join(r, "media", "N1_char.jpg")
        rows.append((wf["style"], [char] + frames))
    random.seed(0); random.shuffle(items)
    res = []
    for truth, kind, p in items:
        try:
            txt, _ = ark.vision(ASK.format(opts=opts), [p], max_tokens=200)
            j = ark.parse_json(txt)
            pred = keys[letters.index(j["choice"].strip()[0].upper())]
        except Exception as e:
            pred, j = None, {"error": str(e)[:120]}
        res.append(dict(truth=truth, kind=kind, pred=pred, file=os.path.relpath(p, out), why=j.get("why")))
    acc = {}
    for kind in ("video_frame", "keyframe"):
        rr = [x for x in res if x["kind"] == kind]
        acc[kind] = f"{sum(1 for x in rr if x['pred'] == x['truth'])}/{len(rr)}"
    conf = collections.defaultdict(collections.Counter)
    for x in res: conf[x["truth"]][x["pred"]] += 1
    # contact sheet
    tiles = []
    for style, ims in rows:
        args = []
        for p in ims: args += ["-i", p]
        n = len(ims)
        fc = "".join(f"[{i}]scale=-2:240,pad=432:240:(ow-iw)/2:0:white[v{i}];" for i in range(n)) + "".join(f"[v{i}]" for i in range(n)) + f"hstack={n}"
        t = os.path.join(out, f"row_{style}.jpg")
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error"] + args + ["-filter_complex", fc, t], check=True)
        tiles.append(t)
    if len(tiles) > 1:
        args = []
        for t in tiles: args += ["-i", t]
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error"] + args + ["-filter_complex", f"vstack={len(tiles)}", os.path.join(out, "style_grid.jpg")], check=True)
    summ = {}
    for r in runs:
        v = os.path.join(r, "validate.json")
        if os.path.exists(v):
            j = json.load(open(v))
            summ[j["style"]] = dict(judge=j.get("judge", {}).get("summary"), media=j.get("media", {}).get("probe"),
                                    cuts=j.get("media", {}).get("planned_cut_hits"), cost=j.get("media", {}).get("cost_cny"),
                                    nearest_workflow=j["structure"]["nearest_workflow"][0]["profile"],
                                    skill_profile_score=j["structure"]["skill_profile"]["score"])
    json.dump(dict(accuracy=acc, confusion={k: dict(v) for k, v in conf.items()}, items=res, runs=summ),
              open(os.path.join(out, "compare.json"), "w"), ensure_ascii=False, indent=1)
    print(json.dumps(dict(accuracy=acc, confusion={k: dict(v) for k, v in conf.items()}), ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
