#!/usr/bin/env python3
"""Run a craft task card: build the canvas steps, generate (only with --execute), then run its acceptance checks.

  python3 run.py --list                                   # task cards found in the installed craft-* skills
  python3 run.py --task cam.single-move                   # dry run of the card's own test case: prompts, refs, price
  python3 run.py --task cam.single-move --execute --max-cost 10
  python3 run.py --task light.relight --case my_case.json --execute     # your own params (same keys as the card's test)
  python3 run.py --check-only --task cam.single-move      # re-run checks on what is already in the run folder

Run folder: $CRAFT_RUNS (default libtv_batch4_analysis/skill_runs/craft/<theme>) / <task id>/
  trace.json   craft_trace/v1: every node (prompt, refs, model, MOSS node, LibTV mode, task id, cost, timing), checks, verdicts
  media/       inputs and outputs; checks.json the acceptance results
Tasks that need another task's output (from_task) reuse it from the same run root; a shared character sheet lives in _assets/.
Money: every paid call is listed with its price in the dry run; --execute refuses when the estimate exceeds --max-cost.
"""
import argparse, glob, json, os, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import ark  # noqa: E402

SKILLS = os.path.abspath(os.path.join(HERE, '..', '..'))
DEFAULT_RUNS = os.environ.get('CRAFT_RUNS') or os.path.abspath(os.path.join(HERE, '..', '..', '..', '..', 'skill_runs', 'craft', 'fox-bookstore'))
IMG_PRICE = 0.30


def load_cards():
    cards, theme = {}, {}
    for p in sorted(glob.glob(os.path.join(SKILLS, 'craft-*', 'tasks.json'))):
        d = json.load(open(p))
        theme = d.get('theme', theme)
        for c in d['tasks']:
            c['_skill'] = d['skill']
            cards[c['id']] = c
    return cards, theme


class Fill(dict):
    def __missing__(self, k):
        return '{' + k + '}'


def fill(s, *maps):
    m = Fill()
    for x in maps:
        m.update(x or {})
    for _ in range(3):  # nested placeholders: params may contain {fox_look}
        s2 = s.format_map(m)
        if s2 == s:
            break
        s = s2
    return s


def jsave(p, d):
    tmp = p + '.tmp'
    json.dump(d, open(tmp, 'w'), ensure_ascii=False, indent=1)
    os.replace(tmp, p)


class Run:
    def __init__(self, card, theme, root, case, execute, max_cost):
        self.card, self.theme, self.root, self.case = card, theme, root, case
        self.execute, self.max_cost = execute, max_cost
        self.dir = os.path.join(root, card['id'])
        os.makedirs(os.path.join(self.dir, 'media'), exist_ok=True)
        tp = os.path.join(self.dir, 'trace.json')
        self.trace = json.load(open(tp)) if os.path.exists(tp) else {
            'schema': 'craft_trace/v1', 'task': card['id'], 'skill': card['_skill'], 'dim': card['dim'], 'case': case,
            'nodes': [], 'checks': [], 'verdict': {}, 'created': time.strftime('%Y-%m-%dT%H:%M:%S%z')}
        self.trace['case'] = case
        self.plan = []  # (node id, kind, est CNY)

    # ── node bookkeeping ──
    def node(self, nid):
        return next((n for n in self.trace['nodes'] if n['id'] == nid), None)

    def save(self):
        jsave(os.path.join(self.dir, 'trace.json'), self.trace)

    def image(self, nid, prompt, refs=(), size='2560x1440', moss='gen.seedream', libtv=None):
        n = self.node(nid)
        if n and n.get('status') == 'done':
            return os.path.join(self.dir, n['outputs'][0]) if not n['outputs'][0].startswith('/') else n['outputs'][0]
        est = round(IMG_PRICE + 0.02 * max(0, len(refs) - 1), 2)
        self.plan.append((nid, 'image', est))
        n = n or {'id': nid}
        n.update(kind='image', moss_node=moss, libtv_mode=libtv or ('image2image' if refs else 'text2image'), model=ark.IMAGE_MODEL,
                 prompt=prompt, inputs=[os.path.relpath(r, self.dir) if not r.startswith('http') else r for r in refs],
                 params={'size': size}, est_cost=est, status='planned', outputs=[])
        if n not in self.trace['nodes']:
            self.trace['nodes'].append(n)
        if not self.execute:
            return None
        t0 = time.time()
        url, cost = ark.image(prompt, refs=list(refs), size=size)
        out = os.path.join('media', f'{nid}.png')
        ark.download(url, os.path.join(self.dir, out))
        n.update(status='done', outputs=[out], cost=cost, secs=round(time.time() - t0, 1))
        self.save()
        return os.path.join(self.dir, out)

    def video(self, nid, prompt, refs, duration, ratio='16:9', moss='gen.i2v', libtv='image2video', ref_video_secs=0.0):
        n = self.node(nid)
        if n and n.get('status') == 'done':
            return os.path.join(self.dir, n['outputs'][0])
        est = ark.estimate(ark.VIDEO_FAST, duration, ratio, '720p', ref_video_secs)
        self.plan.append((nid, 'video', est))
        n = n or {'id': nid}
        if not n.get('task_id'):
            n.update(kind='video', moss_node=moss, libtv_mode=libtv, model=ark.VIDEO_FAST, prompt=prompt,
                     inputs=[{'ref': r if r.startswith('http') else os.path.relpath(r, self.dir), 'role': role} for r, role in refs],
                     params={'duration': duration, 'ratio': ratio, 'resolution': '720p', 'audio': True}, est_cost=est,
                     status='planned', outputs=[])
        if n not in self.trace['nodes']:
            self.trace['nodes'].append(n)
        if not self.execute:
            return None
        t0 = time.time()
        if not n.get('task_id'):
            tid, _ = ark.video_submit(prompt, refs=refs, duration=duration, ratio=ratio, model=ark.VIDEO_FAST,
                                      mode='reference' if libtv in ('mixed2video', 'reference_video') else 'first_frame',
                                      ref_video_secs=ref_video_secs)
            n.update(task_id=tid, status='submitted')
            self.save()  # never resubmit a paid task
        d = ark.video_poll(n['task_id'])
        if d.get('status') != 'succeeded':
            n.update(status='failed', error=f"{d.get('status')}: {json.dumps(d.get('error'), ensure_ascii=False)[:300]}")
            self.save()
            raise RuntimeError(f'{nid}: {n["error"]}')
        c = d.get('content') or {}
        out = os.path.join('media', f'{nid}.mp4')
        ark.download(c['video_url'], os.path.join(self.dir, out))
        outs = [out]
        if c.get('last_frame_url'):
            lf = os.path.join('media', f'{nid}_last.png')
            ark.download(c['last_frame_url'], os.path.join(self.dir, lf))
            outs.append(lf)
        n.update(status='done', outputs=outs, cost=ark.actual_cost(ark.VIDEO_FAST, d, bool(ref_video_secs)) or est,
                 seed=d.get('seed'), secs=round(time.time() - t0, 1))
        self.save()
        return os.path.join(self.dir, out)

    # ── shared inputs ──
    def dep(self, task_id):
        """Primary output of another task's run in the same root (its card's test must have been executed first)."""
        tp = os.path.join(self.root, task_id, 'trace.json')
        if not os.path.exists(tp):
            return None
        t = json.load(open(tp))
        p = t.get('primary')
        return os.path.join(self.root, task_id, p) if p else None

    def fox_sheet(self):
        """Shared character sheet for the theme (one picture, front view), kept in <root>/_assets/."""
        p = os.path.join(self.root, '_assets', 'fox_sheet.png')
        if os.path.exists(p):
            return p
        prompt = fill('{fox_look}。全身正面，站立，双爪自然垂下，居中，纯浅灰色背景，柔和棚拍光，微距摄影，单一视图，画面内无文字。', self.theme)
        self.plan.append(('_assets/fox_sheet', 'image', IMG_PRICE))
        if not self.execute:
            return None
        url, _ = ark.image(prompt, size='1728x2304')
        os.makedirs(os.path.dirname(p), exist_ok=True)
        ark.download(url, p)
        json.dump({'prompt': prompt, 'model': ark.IMAGE_MODEL, 'size': '1728x2304', 'cost': IMG_PRICE},
                  open(p.replace('.png', '.json'), 'w'), ensure_ascii=False, indent=1)
        return p

    def asset(self, name):
        if name == 'fox_sheet':
            return self.fox_sheet()
        return self.dep(name)

    # ── executors ──
    def go(self):
        c, t = self.card, self.case
        P = dict(self.theme)
        P.update(t.get('params', {}))
        ex = c['executor']
        if ex == 'image':
            refs = [x for x in (self.asset(r) for r in t.get('refs', [])) if x]
            prompt = fill(c['template'], P)
            self.trace['primary'] = rel(self.image('N1_frame', prompt, refs), self.dir)
        elif ex == 'image_edit':
            base = self.asset(t.get('base') or t.get('from_task'))
            self.trace['base'] = rel(base, self.dir)
            variants = t.get('variants') or [t.get('params', {})]
            outs = []
            for i, v in enumerate(variants, 1):
                prompt = fill(c['template'], self.theme, v)
                outs.append(self.image(f'N{i}_edit', prompt, [base] if base else ['<base>'], size='2560x1440' if t.get('from_task') else '1728x2304'))
            self.trace['primary'] = rel(outs[0], self.dir)
            self.trace['outputs'] = [rel(o, self.dir) for o in outs]
        elif ex == 'i2v':
            if t.get('from_task'):
                kf = self.dep(t['from_task'])
            else:
                kf = self.image('N1_keyframe', fill(t['keyframe']['prompt'], self.theme), [x for x in [self.fox_sheet()] if x])
            prompt = fill(c['template'], P)
            v = self.video('N2_shot', prompt, [(kf or '<keyframe>', 'first_frame')], t.get('duration', 5))
            self.trace['keyframe'] = rel(kf, self.dir)
            self.trace['primary'] = rel(v, self.dir)
        elif ex == 'ref_video':
            refs = [(x or f'<{r}>', 'reference_image') for r, x in ((r, self.asset(r)) for r in t.get('refs', []))]
            shots = '\n'.join(f'【镜头{i}｜{size}】【时间】{tc(a)}—{tc(b)}｜{b - a:.1f}秒。{size}，{cam}。{act}。' + (' 硬切到下一镜。' if i < len(t['shots']) else '')
                              for i, (a, b, size, cam, act) in enumerate(t['shots'], 1))
            prompt = fill(c['template'], P, {'dur': t['dur'], 'n': len(t['shots']), 'shots': shots})
            v = self.video('N1_segment', prompt, refs, t['dur'], moss='gen.t2v', libtv='mixed2video')
            self.trace['planned_cuts'] = [s[0] for s in t['shots'][1:]]
            self.trace['primary'] = rel(v, self.dir)
        elif ex == 'first_last':
            fa, fb = t['frame_a'], t['frame_b']
            base = self.dep(fa['from_task']) if fa.get('from_task') else None
            sheet = self.fox_sheet()
            a = self.image('N1_frame_a', fill(fa['prompt'], self.theme), [x for x in [base, sheet] if x])
            b = self.image('N2_frame_b', fill(fb['prompt'], self.theme), [x for x in [sheet] if x])
            prompt = fill(c['template'], P, {'carrier': t['carrier']})
            v = self.video('N3_transition', prompt, [(a or '<frame_a>', 'first_frame'), (b or '<frame_b>', 'last_frame')], 5,
                           libtv='frames2video')
            self.trace.update(frame_a=rel(a, self.dir), frame_b=rel(b, self.dir), primary=rel(v, self.dir))
        elif ex == 'pill_ref':
            refs = [(t['reference_video'], 'reference_video')] + [(x or f'<{r}>', 'reference_image') for r, x in ((r, self.asset(r)) for r in t.get('refs', []))]
            if t.get('prompt_file'):
                prompt = open(os.path.join(SKILLS, self.card['_skill'], 'prompts', t['prompt_file'])).read()
            else:
                prompt = fill(t['prompt'], self.theme)
            ref_local = os.path.join(self.dir, 'media', 'reference_video.mp4')
            if not os.path.exists(ref_local):
                ark.download(t['reference_video'], ref_local)  # free: the public pill clip, kept for the camera_follow check
            self.trace['reference_video'] = rel(ref_local, self.dir)
            if t.get('upscale_to'):  # Ark rejects reference videos below a minimum pixel count (gallery pill clips are 960x400)
                w, h = t['upscale_to']
                up = os.path.join(self.dir, 'media', f'reference_video_{w}x{h}.mp4')
                if not os.path.exists(up):
                    import subprocess
                    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', ref_local, '-vf', f'scale={w}:{h}:flags=lanczos', '-c:v', 'libx264',
                                    '-crf', '20', '-pix_fmt', 'yuv420p', '-an', up], check=True)
                refs[0] = (up, 'reference_video')
            v = self.video('N1_shot', prompt, refs, t['duration'], ratio=t.get('ratio', '16:9'), moss='gen.t2v', libtv='reference_video',
                           ref_video_secs=t['ref_secs'])
            self.trace['primary'] = rel(v, self.dir)
        else:
            raise SystemExit(f'unknown executor {ex}')
        self.save()


def rel(p, base):
    return os.path.relpath(p, base) if p else None


def tc(s):
    return f'{int(s // 60):02d}:{s % 60:04.1f}'


def run_checks(card, run_dir):
    import checks as C
    tr = json.load(open(os.path.join(run_dir, 'trace.json')))
    A = lambda k: os.path.join(run_dir, tr[k]) if tr.get(k) else None  # noqa: E731
    prim = A('primary')
    case = tr.get('case') or {}
    res = []
    kinds = [a[0] for a in card['auto']]
    is_video = prim and prim.endswith('.mp4')
    if is_video:
        res.append({'check': 'probe', 'pass': None, 'value': C.probe(prim)})
    for k in kinds:
        try:
            if k == 'no_cut': res.append(C.check_no_cut(prim))
            elif k == 'duration': res.append(C.check_duration(prim, case.get('dur') or case.get('duration', 5)))
            elif k == 'cut_hits': res.append(C.check_cut_hits(prim, tr.get('planned_cuts', [])))
            elif k == 'flow_move': res.append(C.check_flow_move(prim, case.get('expect_move')))
            elif k == 'structure_keep':
                thr = 0.45 if card['dim'] == 'lighting' else 0.40
                for o in tr.get('outputs') or [tr['primary']]:
                    r = C.check_structure_keep(A('base') or A('keyframe'), os.path.join(run_dir, o), thr); r['of'] = o; res.append(r)
            elif k == 'light_shift': res.append(C.check_light_shift(A('base'), prim, case.get('expect', {})))
            elif k == 'frame_match': res.append(C.check_frame_match(prim, A('frame_a'), A('frame_b')))
            elif k == 'camera_follow': res.append(C.check_camera_follow(prim, A('reference_video')))
            elif k == 'motion_energy': res.append(C.check_motion_energy(prim))
            elif k == 'subject_cell': res.append(C.check_subject_cell(prim, case['params'].get('subject', '主体'), case['target_cell']))
            elif k == 'judge':
                if is_video:
                    imgs = C.save_frames(prim, os.path.join(run_dir, 'frames'), 5)
                    note = f'下面 {len(imgs)} 张是视频按时间均匀抽取的帧（从早到晚）。'
                    if tr.get('reference_video'):
                        ref_imgs = C.save_frames(A('reference_video'), os.path.join(run_dir, 'frames_ref'), 3)
                        imgs = ref_imgs + imgs
                        note = '前 3 张是灰模参考视频（胶囊代表主体，灰色几何体只是占位）按时间抽的帧；之后 5 张是生成视频按时间均匀抽取的帧（从早到晚）。'
                    elif tr.get('frame_a'):
                        imgs = [A('frame_a'), A('frame_b')] + imgs
                        note = '第1张是要求的首帧，第2张是要求的尾帧；之后 5 张是生成视频按时间均匀抽取的帧（从早到晚）。'
                    elif tr.get('keyframe'):
                        imgs = [A('keyframe')] + imgs
                        note = '第1张是输入首帧；之后 5 张是生成视频按时间均匀抽取的帧（从早到晚）。'
                elif tr.get('outputs'):
                    imgs = [A('base')] + [os.path.join(run_dir, o) for o in tr['outputs']]
                    note = '第1张是底图，之后是按任务改写后的图（每种材质 / 光照一张）。'
                elif tr.get('base'):
                    imgs = [A('base'), prim]
                    note = '第1张是底图，第2张是改写后的图。'
                else:
                    imgs, note = [prim], '这是生成的图。'
                extra = '本次生成用到的提示词（即要求，按节点）：\n' + '\n'.join(f"[{n['id']}] {n['prompt'][:600]}" for n in tr['nodes'])[:2400]
                res.append(C.judge(card, imgs, note, extra))
        except Exception as e:  # a check that cannot run is reported, never silently passed
            res.append({'check': k, 'pass': None, 'note': f'{type(e).__name__}: {str(e)[:200]}'})
    tr['checks'] = res
    graded = [r for r in res if r.get('pass') is not None]
    tr['verdict']['auto'] = {'passed': sum(bool(r['pass']) for r in graded), 'graded': len(graded),
                             'all_pass': bool(graded) and all(r['pass'] for r in graded)}
    tr['cost_total'] = round(sum(n.get('cost', 0) or 0 for n in tr['nodes']), 2)
    jsave(os.path.join(run_dir, 'trace.json'), tr)
    jsave(os.path.join(run_dir, 'checks.json'), res)
    return res


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--task'); ap.add_argument('--case'); ap.add_argument('--root', default=DEFAULT_RUNS)
    ap.add_argument('--execute', action='store_true'); ap.add_argument('--max-cost', type=float, default=15.0)
    ap.add_argument('--check-only', action='store_true'); ap.add_argument('--list', action='store_true')
    a = ap.parse_args()
    cards, theme = load_cards()
    if a.list:
        for k, c in cards.items():
            print(f"{k:28s} {c['_skill']:18s} {c['title']}  {'[有实测用例]' if c.get('test') else ''}")
        return
    card = cards[a.task]
    case = json.load(open(a.case)) if a.case else card.get('test')
    if not case:
        raise SystemExit('this card has no built-in test case; pass --case')
    run_dir = os.path.join(a.root, card['id'])
    if a.check_only:
        print(json.dumps(run_checks(card, run_dir), ensure_ascii=False, indent=1))
        return
    dry = Run(card, theme, a.root, case, False, a.max_cost)
    dry.go()
    est = round(sum(x[2] for x in dry.plan), 2)
    print(f"[{card['id']}] {len(dry.plan)} paid step(s), estimate ¥{est}: " + ', '.join(f'{n}(¥{e})' for n, _, e in dry.plan))
    for n in dry.trace['nodes']:
        print(f"  · {n['id']} {n.get('moss_node')} / {n.get('libtv_mode')}\n    {n['prompt'][:600]}")
    dry.save()
    if not a.execute:
        print('dry run only; add --execute to generate')
        return
    if est > a.max_cost:
        raise SystemExit(f'estimate ¥{est} > --max-cost {a.max_cost}')
    Run(card, theme, a.root, case, True, a.max_cost).go()
    res = run_checks(card, run_dir)
    for r in res:
        print(f"  {r['check']:15s} {r.get('pass')}  {json.dumps(r.get('value'), ensure_ascii=False)[:220]}")


if __name__ == '__main__':
    main()
