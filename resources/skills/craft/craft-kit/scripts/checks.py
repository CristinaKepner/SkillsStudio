"""Automatic acceptance checks for craft task cards (needs numpy + opencv-python-headless; VLM checks via Ark).

Each check returns {"check", "pass": bool|None, "value", "threshold", "note"}; pass=None means it could not run.
Measured checks (no model): probe/duration, no_cut, cut_hits, flow_move, structure_keep, light_shift, frame_match,
motion_energy, seam. Model checks: judge (task checklist), subject_cell (subject box → 3×3 cell).
Thresholds are first guesses calibrated on the 2026-11-19 runs; a failed check is a flag for a person, not a verdict.
"""
import json, os, re, subprocess

import numpy as np
import cv2

import ark


def _py(x):
    if isinstance(x, dict): return {k: _py(v) for k, v in x.items()}
    if isinstance(x, (list, tuple)): return [_py(v) for v in x]
    if isinstance(x, np.generic): return x.item()
    return x


def R(check, ok, value=None, threshold=None, note=''):
    return {'check': check, 'pass': None if ok is None else bool(ok), 'value': _py(value), 'threshold': threshold, 'note': note}


# ── media helpers ──
def probe(path):
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height,r_frame_rate',
                        '-of', 'json', path], capture_output=True, text=True)
    d = json.loads(r.stdout)
    v = next((s for s in d['streams'] if s['codec_type'] == 'video'), {})
    return dict(duration=round(float(d['format']['duration']), 2), width=v.get('width'), height=v.get('height'),
                audio=any(s['codec_type'] == 'audio' for s in d['streams']))


def cuts(path, thr=0.3):
    r = subprocess.run(['ffmpeg', '-hide_banner', '-i', path, '-vf', f"select='gt(scene,{thr})',showinfo", '-an', '-f', 'null', '-'],
                       capture_output=True, text=True)
    return [round(float(m), 2) for m in re.findall(r'pts_time:([\d.]+)', r.stderr)]


def read_frames(path, every=0.25, width=480):
    cap = cv2.VideoCapture(path)
    fps = cap.get(cv2.CAP_PROP_FPS) or 24
    step = max(1, int(round(fps * every)))
    out, i = [], 0
    while True:
        ok, f = cap.read()
        if not ok:
            break
        if i % step == 0:
            h, w = f.shape[:2]
            out.append((i / fps, cv2.resize(f, (width, int(h * width / w)))))
        i += 1
    cap.release()
    return out


def first_last(path):
    cap = cv2.VideoCapture(path)
    n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    ok, a = cap.read()
    cap.set(cv2.CAP_PROP_POS_FRAMES, max(0, n - 2))
    ok2, b = cap.read()
    cap.release()
    return a, b


def save_frames(path, out_dir, n=5):
    os.makedirs(out_dir, exist_ok=True)
    d = probe(path)['duration']
    outs = []
    for k in range(n):
        t = d * (k + 0.5) / n
        o = os.path.join(out_dir, f'f{k}.jpg')
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-ss', f'{t:.2f}', '-i', path, '-frames:v', '1', '-vf', 'scale=960:-2', o], check=True)
        outs.append(o)
    return outs


def ssim(a, b, size=256):
    a = cv2.cvtColor(cv2.resize(a, (size, size)), cv2.COLOR_BGR2GRAY).astype(np.float64)
    b = cv2.cvtColor(cv2.resize(b, (size, size)), cv2.COLOR_BGR2GRAY).astype(np.float64)
    C1, C2 = (0.01 * 255) ** 2, (0.03 * 255) ** 2
    mu_a, mu_b = cv2.GaussianBlur(a, (11, 11), 1.5), cv2.GaussianBlur(b, (11, 11), 1.5)
    sa = cv2.GaussianBlur(a * a, (11, 11), 1.5) - mu_a ** 2
    sb = cv2.GaussianBlur(b * b, (11, 11), 1.5) - mu_b ** 2
    sab = cv2.GaussianBlur(a * b, (11, 11), 1.5) - mu_a * mu_b
    m = ((2 * mu_a * mu_b + C1) * (2 * sab + C2)) / ((mu_a ** 2 + mu_b ** 2 + C1) * (sa + sb + C2))
    return float(m.mean())


# ── measured checks ──
def check_duration(video, want, tol=0.5):
    d = probe(video)['duration']
    return R('duration', abs(d - want) <= tol, d, f'{want}±{tol}s')


def check_no_cut(video):
    c = cuts(video)
    return R('no_cut', len(c) == 0, c, '0 cuts')


def check_cut_hits(video, planned, tol=0.5, need=2 / 3):
    c = cuts(video)
    hits = sum(1 for p in planned if any(abs(p - x) <= tol for x in c))
    return R('cut_hits', hits >= need * len(planned), {'planned': planned, 'detected': c, 'hits': hits}, f'≥{need:.0%} within ±{tol}s')


def global_motion(video, every=0.25):
    """Similarity transform between consecutive sampled frames → cumulative log-scale, tx, ty (fraction of width), rotation."""
    fr = read_frames(video, every)
    acc = dict(log_scale=0.0, tx=0.0, ty=0.0, rot=0.0)
    series = []
    for (t0, a), (t1, b) in zip(fr, fr[1:]):
        ga, gb = cv2.cvtColor(a, cv2.COLOR_BGR2GRAY), cv2.cvtColor(b, cv2.COLOR_BGR2GRAY)
        p0 = cv2.goodFeaturesToTrack(ga, 400, 0.01, 8)
        if p0 is None or len(p0) < 12:
            series.append((t1, 0, 0, 0)); continue
        p1, st, _ = cv2.calcOpticalFlowPyrLK(ga, gb, p0, None)
        good0, good1 = p0[st == 1], p1[st == 1]
        if len(good0) < 12:
            series.append((t1, 0, 0, 0)); continue
        M, _ = cv2.estimateAffinePartial2D(good0, good1, method=cv2.RANSAC, ransacReprojThreshold=2.0)
        if M is None:
            series.append((t1, 0, 0, 0)); continue
        s = float(np.hypot(M[0, 0], M[1, 0]))
        w = a.shape[1]
        acc['log_scale'] += np.log(max(s, 1e-3)); acc['tx'] += M[0, 2] / w; acc['ty'] += M[1, 2] / w
        acc['rot'] += float(np.degrees(np.arctan2(M[1, 0], M[0, 0])))
        mag = float(np.median(np.linalg.norm(good1 - good0, axis=1))) / w
        series.append((t1, round(mag, 4), round(float(np.log(max(s, 1e-3))), 4), round(float(M[0, 2] / w), 4)))
    return {k: round(float(v), 3) for k, v in acc.items()}, series


def classify_move(acc):
    """Dominant image-space motion: zoom-like growth = push, shrink = pull, sideways = pan / truck / orbit, vertical = tilt / crane.
    Each component is normalised by its threshold; the largest one decides. Below every threshold = static."""
    comp = {'scale': abs(acc['log_scale']) / 0.08, 'x': abs(acc['tx']) / 0.10, 'y': abs(acc['ty']) / 0.08}
    k, v = max(comp.items(), key=lambda kv: kv[1])
    if v < 1:
        return ['static'], comp
    if k == 'scale':
        return (['push'] if acc['log_scale'] > 0 else ['pull']), comp
    return (['pan', 'truck', 'orbit'] if k == 'x' else ['tilt', 'crane']), comp


def check_flow_move(video, expect):
    acc, _ = global_motion(video)
    kinds, comp = classify_move(acc)
    return R('flow_move', expect in kinds, {'acc': acc, 'dominant': kinds, 'normalised': {k: round(v, 2) for k, v in comp.items()}},
             f'dominant motion reads as {expect}')


def edges(img, w=512):
    g = cv2.cvtColor(cv2.resize(img, (w, int(img.shape[0] * w / img.shape[1]))), cv2.COLOR_BGR2GRAY)
    e = cv2.Canny(cv2.GaussianBlur(g, (5, 5), 1.2), 60, 160)
    return e > 0


def check_structure_keep(base_path, new_path, thr=0.45):
    a, b = cv2.imread(base_path), cv2.imread(new_path)
    b = cv2.resize(b, (a.shape[1], a.shape[0]))
    ea, eb = edges(a), edges(b)
    k = np.ones((7, 7), np.uint8)
    da, db = cv2.dilate(ea.astype(np.uint8), k) > 0, cv2.dilate(eb.astype(np.uint8), k) > 0
    prec = (eb & da).sum() / max(eb.sum(), 1)
    rec = (ea & db).sum() / max(ea.sum(), 1)
    f1 = 2 * prec * rec / max(prec + rec, 1e-6)
    return R('structure_keep', f1 >= thr, round(float(f1), 3), f'edge F1 ≥ {thr}')


def check_light_shift(base_path, new_path, expect):
    """expect: {'warmth': 'cooler'|'warmer', 'brightness': 'brighter'|'darker'} — LAB L and b* (yellow-blue) means."""
    a, b = cv2.imread(base_path), cv2.imread(new_path)
    la, lb = cv2.cvtColor(a, cv2.COLOR_BGR2LAB).astype(float), cv2.cvtColor(b, cv2.COLOR_BGR2LAB).astype(float)
    dL = float(lb[..., 0].mean() - la[..., 0].mean()) / 2.55
    dB = float(lb[..., 2].mean() - la[..., 2].mean())
    ok = True
    if expect.get('brightness') == 'brighter': ok &= dL > 3
    if expect.get('brightness') == 'darker': ok &= dL < -3
    if expect.get('warmth') == 'cooler': ok &= dB < -2
    if expect.get('warmth') == 'warmer': ok &= dB > 2
    return R('light_shift', bool(ok), {'dL_percent': round(dL, 1), 'd_bstar': round(dB, 1)}, json.dumps(expect, ensure_ascii=False))


def check_frame_match(video, first_img=None, last_img=None, margin=0.15):
    """First frame must look more like first_img than like last_img (and the last frame the reverse) by ≥ margin SSIM.
    Absolute SSIM is not used as the gate: codec + resize keep even an exact match near 0.5 (2026-11-19 run: 0.49 vs 0.14)."""
    a, b = first_last(video)
    A = cv2.imread(first_img) if first_img else None
    B = cv2.imread(last_img) if last_img else None
    v, ok = {}, True
    if A is not None:
        v['first~A'] = round(ssim(a, A), 3)
        if B is not None:
            v['first~B'] = round(ssim(a, B), 3); ok &= v['first~A'] - v['first~B'] >= margin
    if B is not None:
        v['last~B'] = round(ssim(b, B), 3)
        if A is not None:
            v['last~A'] = round(ssim(b, A), 3); ok &= v['last~B'] - v['last~A'] >= margin
    return R('frame_match', ok, v, f'own frame beats the other by ≥ {margin} SSIM')


def check_camera_follow(video, reference, thr=0.5):
    """Does the result move like the reference clip? Per-step horizontal / vertical image motion, resampled to the same
    length, Pearson r of the concatenated series (sign and timing both count)."""
    _, a = global_motion(reference)
    _, b = global_motion(video)
    if len(a) < 4 or len(b) < 4:
        return R('camera_follow', None, note='too few frames')
    n = min(len(a), len(b))
    ra = np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(a)), [x[3] for x in a])
    rb = np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(b)), [x[3] for x in b])
    sa = np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(a)), [x[2] for x in a])
    sb = np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(b)), [x[2] for x in b])
    va, vb = np.concatenate([ra, sa * 3]), np.concatenate([rb, sb * 3])
    r = float(np.corrcoef(va, vb)[0, 1]) if va.std() > 0 and vb.std() > 0 else 0.0
    return R('camera_follow', r >= thr, {'r': round(r, 3), 'ref_tx_sum': round(float(ra.sum()), 3), 'out_tx_sum': round(float(rb.sum()), 3)},
             f'r ≥ {thr}')


def check_motion_energy(video):
    _, series = global_motion(video, every=0.2)
    mags = [m for _, m, _, _ in series]
    if len(mags) < 5:
        return R('motion_energy', None, None, note='too few frames')
    ipk = int(np.argmax(mags))
    pre = min(mags[:ipk]) if ipk > 0 else mags[0]
    ratio = mags[ipk] / max(pre, 1e-4)
    return R('motion_energy', ratio >= 2.0 and 0 < ipk < len(mags) - 1,
             {'peak_t': series[ipk][0], 'peak_over_trough': round(ratio, 2), 'curve': mags}, 'peak ≥ 2× earlier trough, peak not at an end')


def check_seam(prev_video, next_video, thr=0.6):
    _, a = first_last(prev_video)
    b, _ = first_last(next_video)
    s = ssim(a, b)
    return R('seam', s >= thr, round(s, 3), f'SSIM ≥ {thr}')


# ── model checks ──
JUDGE = """你是严格的AI影像审片员，按任务卡验收。任务：{title}。
目标效果：
{targets}
{extra}
{media_note}
对照提示词里的具体要求，逐条判断上面每一条目标效果是否达到（yes / partial / no）。items 必须恰好 {n} 条，k 与目标编号一一对应；有多张输出图时，一条目标要综合所有输出来判。提示词要求的改动（例如改时段、换材质）不算越界。不要因为整体好看就放宽。只输出JSON：
{{"items": [{{"k": 1, "result": "yes/partial/no", "why": "≤30字"}}], "defects": ["≤3条：崩坏、穿模、多余主体、文字水印等"], "score": 1-5, "verdict": "≤40字"}}"""


def judge(card, images, media_note, extra=''):
    targets = '\n'.join(f'{i + 1}. {t}' for i, t in enumerate(card['target']))
    txt, _ = ark.vision(JUDGE.format(title=card['title'], targets=targets, extra=extra, media_note=media_note, n=len(card['target'])), images, max_tokens=900)
    v = ark.parse_json(txt)
    pts = {'yes': 1.0, 'partial': 0.5, 'no': 0.0}
    rate = sum(pts.get(str(x.get('result')).lower(), 0) for x in v.get('items', [])) / max(len(card['target']), 1)
    return R('judge', rate >= 0.67, {'rate': round(rate, 2), **v}, '≥ 0.67 of targets (yes=1, partial=0.5)')


CELL = """图中的主体是「{subject}」。给出它在画面中的外接框，坐标为相对画面宽高的0–1小数。只输出JSON：{{"box": [x0, y0, x1, y1]}}"""


def check_subject_cell(image, subject, target_cell):
    txt, _ = ark.vision(CELL.format(subject=subject), [image], max_tokens=200)
    x0, y0, x1, y1 = ark.parse_json(txt)['box']
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    cell = [min(2, int(cy * 3)), min(2, int(cx * 3))]  # [row, col]
    return R('subject_cell', cell == list(target_cell), {'box': [x0, y0, x1, y1], 'center': [round(cx, 2), round(cy, 2)], 'cell_rc': cell},
             f'cell (row, col) = {tuple(target_cell)}')
