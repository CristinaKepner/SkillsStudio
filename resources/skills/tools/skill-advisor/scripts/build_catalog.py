#!/usr/bin/env python3
"""Build skill-advisor/catalog.json: every installable video-creation skill with triggers, task cards, status, evidence.

Sources: skills/craft/_src/craft_catalog_part.json (7 craft skills), skills/craft/craft-kit, skills/travel-vlog,
skills/music-video, skills/drafts/* (genre drafts, reference only), skill_runs/craft/*/trace.json (test verdicts),
skills/craft/_src/camera_library.json (external camera templates, bundled inside craft-camera).
Absolute source paths are stored so an installed copy of skill-advisor still finds the skills.
"""
import glob, hashlib, json, os, re

HERE = os.path.dirname(os.path.abspath(__file__))
ADV = os.path.dirname(HERE)
SK = os.path.dirname(ADV)
H = os.path.dirname(SK)


def sha(p):
    return hashlib.sha256(open(p, 'rb').read()).hexdigest()[:16]


def front(p):
    t = open(p).read()
    m = re.match(r'---\n(.*?)\n---', t, re.S)
    out = {}
    if m:
        for line in m.group(1).splitlines():
            if ':' in line:
                k, v = line.split(':', 1)
                out[k.strip()] = v.strip()
    return out


def test_results():
    res = {}
    for tp in glob.glob(os.path.join(H, 'skill_runs', 'craft', '*', '*', 'trace.json')):
        t = json.load(open(tp))
        a = (t.get('verdict') or {}).get('auto') or {}
        res[t['task']] = {'auto_passed': a.get('passed'), 'auto_graded': a.get('graded'), 'cost': t.get('cost_total'),
                          'run': os.path.relpath(os.path.dirname(tp), H)}
    return res


GENRE_TRIG = {
    'travel-vlog': ['旅行', 'vlog', '打卡', '一日游', '探店', '城市漫游', '文旅'],
    'music-video': ['MV', '音乐', '致敬', '纪念短片', '歌曲', '配乐'],
    'brand-tvc': ['广告', 'TVC', '品牌', '产品', '电商'], 'emotional-art': ['情感', '文艺', '治愈', '诗意'],
    'comedy-sketch': ['喜剧', '搞笑', '段子'], 'scifi': ['科幻', '未来', '太空', '赛博'],
    'action-fight': ['动作', '打斗', '战斗', '武侠'], 'guofeng-history': ['国风', '历史', '古风', '唐朝', '宋'],
    'series-drama': ['短剧', '系列', '剧集', '第一集'], 'suspense-horror': ['悬疑', '恐怖', '惊悚'],
    'ip-mascot-promo': ['吉祥物', 'IP', '雪王', '宣传'], 'fantasy-adventure': ['奇幻', '冒险', '魔法'],
    'drama-short': ['剧情', '短片', '故事'], 'game-fanfic': ['游戏', '同人', '王者荣耀', '英雄'],
}


def main():
    tests = test_results()
    cat = []
    for c in json.load(open(os.path.join(SK, 'craft', '_src', 'craft_catalog_part.json'))):
        src = os.path.join(H, c['path'])
        ts = [{'id': x['id'], 'title': x['title'], 'when': x['when'], 'test': tests.get(x['id'])} for x in c['tasks']]
        cat.append({**c, 'kind': 'craft', 'status': 'executable', 'source': src, 'sha': sha(os.path.join(src, 'SKILL.md')),
                    'tasks': ts, 'cost_note': '执行需 Ark 密钥（Seedream / Seedance 2.0 Fast）；不执行时只读规则与范例，免费'})
    kit = os.path.join(SK, 'craft', 'craft-kit')
    cat.append({'id': 'craft-kit', 'kind': 'engine', 'status': 'executable', 'title': '工艺技能执行与验收引擎', 'dim': None,
                'summary': '按任务卡生成（Seedream / Seedance 2.0 Fast）并跑自动验收；每次运行写 craft_trace/v1 轨迹，供数据飞轮导出 SFT / 偏好数据。',
                'triggers': [], 'requires': [], 'version': '0.1.0', 'source': kit, 'sha': sha(os.path.join(kit, 'SKILL.md'))})
    for slug in ('travel-vlog', 'music-video'):
        p = os.path.join(SK, slug)
        f = front(os.path.join(p, 'SKILL.md'))
        cat.append({'id': slug, 'kind': 'genre', 'status': 'executable', 'title': f.get('name'), 'summary': f.get('description', '')[:300],
                    'triggers': GENRE_TRIG[slug], 'requires': [], 'version': '0.2.0', 'source': p, 'sha': sha(os.path.join(p, 'SKILL.md'))})
    for p in sorted(glob.glob(os.path.join(SK, 'drafts', '*'))):
        slug = os.path.basename(p)
        if slug in ('music-video',) or not os.path.exists(os.path.join(p, 'SKILL.md')):
            continue
        f = front(os.path.join(p, 'SKILL.md'))
        cat.append({'id': slug, 'kind': 'genre', 'status': 'draft', 'title': slug, 'summary': f.get('description', '')[:300],
                    'triggers': GENRE_TRIG.get(slug, []), 'requires': [], 'version': '0.1.0-draft', 'source': p,
                    'sha': sha(os.path.join(p, 'SKILL.md'))})
    lib = json.load(open(os.path.join(SK, 'craft', '_src', 'camera_library.json')))
    out = {'schema': 'skill_catalog/v1', 'built': __import__('time').strftime('%Y-%m-%d'), 'skills': cat,
           'external': [{'id': 'ext-camera-control-seedance', 'title': 'AI filmmaking camera control（Seedance + three.js 灰模）',
                         'source': lib['source'], 'license': lib['license'], 'n_templates': lib['n_templates'],
                         'bundled_in': 'craft-camera（camera_library.json + 任务卡 cam.previs-reference-video）'}]}
    json.dump(out, open(os.path.join(ADV, 'catalog.json'), 'w'), ensure_ascii=False, indent=1)
    print(len(cat), 'skills;', sum(1 for c in cat if c['status'] == 'executable'), 'executable')


if __name__ == '__main__':
    main()
