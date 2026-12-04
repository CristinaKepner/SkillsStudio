#!/usr/bin/env python3
"""Suggest skills for a video brief or a Director plan, with the reason, the task cards that apply and the install command.

  python3 suggest.py "雨夜书店里一只毛毡小狐狸，镜头环绕它，最后穿进书页转场到森林"
  python3 suggest.py --file plan.json --target ~/.claude/skills --json
Rule-based and free: trigger words from catalog.json plus the craft technique lexicon (the same regexes that labelled the
LibTV data). It never installs anything. Every call is appended to <target>/.craft-skills/events.jsonl (suggest event:
brief hash, ranked ids, scores) so later install / decline decisions can be joined to it for preference data.
"""
import argparse, hashlib, json, os, re, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
ADV = os.path.dirname(HERE)

# craft technique lexicon: shortened from libtv_batch4_analysis/scripts/craft_mine.py (LEX), dimension → regex
LEX = {
    'composition': r'构图|三分|对称|对角线|留白|前景|纵深|层次|景别|特写|全景|远景|俯拍|仰拍|鸟瞰|机位|站位|九宫格|正反打|定场',
    'camera': r'运镜|推镜|推近|拉远|摇镜|跟拍|环绕|绕着|升降|航拍|一镜到底|长镜头|手持|固定镜头|焦段|景深|甩镜|镜头(缓慢|快速)?(推|拉|摇|移|跟|绕|升|降)|dolly|orbit|crane',
    'lighting': r'光线|打光|布光|逆光|侧光|轮廓光|体积光|丁达尔|黄金时刻|夜景|夜晚|黄昏|清晨|改光|色温|冷暖|霓虹|烛光|火光|灯光|阴影|剪影',
    'material': r'材质|质感|毛绒|毛毡|黏土|粘土|陶瓷|玻璃|金属|黄铜|木质|皮革|丝绸|针织|定格动画|手办|纹理|换成.{0,6}(材质|毛绒|黏土|金属)',
    'motion': r'动作|打斗|跳|奔跑|转身|扑|挥|物理|重量|惯性|受力|慢动作|飘动|衣摆|发丝|尾巴|表演',
    'timing': r'分镜|时间码|\d+\s*个镜头|镜头\s*[1-9一二三四五]|多镜头|\d+\s*秒|节奏|卡点|续写|延长|接着|段落',
    'transition': r'转场|过渡|衔接|首尾帧|匹配剪辑|遮挡|变身|变形|穿进|穿入|穿越|无缝|叠化',
}


def load_catalog():
    return json.load(open(os.path.join(ADV, 'catalog.json')))


def installed(target):
    lock = os.path.join(target, '.craft-skills', 'lock.json')
    return json.load(open(lock)).get('skills', {}) if os.path.exists(lock) else {}


def text_of(args):
    if args.file:
        raw = open(args.file).read()
        try:
            return json.dumps(json.loads(raw), ensure_ascii=False)
        except ValueError:
            return raw
    return ' '.join(args.brief)


def score(cat, text):
    out = []
    low = text.lower()
    for s in cat['skills']:
        if s['kind'] == 'engine':
            continue
        hits = sorted({t for t in s.get('triggers', []) if t.lower() in low})
        lex = []
        if s.get('dim') in LEX:
            lex = sorted({m.group(0) for m in re.finditer(LEX[s['dim']], text, re.I)})
        sc = 1.0 * len(hits) + 0.6 * len(set(lex) - set(hits))
        if s['status'] == 'draft':
            sc *= 0.5
        if sc <= 0:
            continue
        tasks = []
        for t in s.get('tasks', []):
            words = re.findall(r'[一-鿿]{2,}', t['when'] + t['title'])
            tasks.append((sum(1 for w in words if w in text), t))
        tasks.sort(key=lambda x: -x[0])
        out.append({'id': s['id'], 'score': round(sc, 2), 'status': s['status'], 'kind': s['kind'], 'title': s.get('title'),
                    'matched': (hits + [x for x in lex if x not in hits])[:8],
                    'tasks': [t['id'] for _, t in tasks[:2]], 'requires': s.get('requires', []),
                    'finding': s.get('finding', '')[:120]})
    out.sort(key=lambda r: -r['score'])
    return out


def log_event(target, ev):
    d = os.path.join(target, '.craft-skills')
    os.makedirs(d, exist_ok=True)
    with open(os.path.join(d, 'events.jsonl'), 'a') as f:
        f.write(json.dumps(ev, ensure_ascii=False) + '\n')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('brief', nargs='*'); ap.add_argument('--file'); ap.add_argument('--top', type=int, default=5)
    ap.add_argument('--target', default=os.path.expanduser('~/.claude/skills')); ap.add_argument('--json', action='store_true')
    ap.add_argument('--min-score', type=float, default=1.0); ap.add_argument('--no-log', action='store_true')
    a = ap.parse_args()
    text = text_of(a)
    if not text.strip():
        sys.exit('give a brief or --file')
    cat = load_catalog()
    inst = installed(a.target)
    ranked = [r for r in score(cat, text) if r['score'] >= a.min_score][:a.top]
    for r in ranked:
        r['installed'] = r['id'] in inst
        r['install_cmd'] = f"python3 {os.path.join(HERE, 'install.py')} install {r['id']} --target {a.target}"
    bh = hashlib.sha256(text.encode()).hexdigest()[:16]
    if not a.no_log:
        log_event(a.target, {'event': 'suggest', 'at': time.strftime('%Y-%m-%dT%H:%M:%S%z'), 'brief_sha': bh, 'brief': text[:2000],
                             'ranked': [{'id': r['id'], 'score': r['score'], 'installed': r['installed']} for r in ranked]})
    if a.json:
        print(json.dumps({'brief_sha': bh, 'suggestions': ranked}, ensure_ascii=False, indent=1))
        return
    if not ranked:
        print('没有匹配的技能。')
        return
    for r in ranked:
        state = '已安装' if r['installed'] else ('草稿·仅参考' if r['status'] == 'draft' else '可安装')
        print(f"- {r['id']}（{state}，匹配分 {r['score']}）：命中「{'、'.join(r['matched'])}」；适用任务卡 {', '.join(r['tasks']) or '—'}")
        if not r['installed']:
            print(f"    安装：{r['install_cmd']}")


if __name__ == '__main__':
    main()
