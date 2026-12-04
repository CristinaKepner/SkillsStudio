#!/usr/bin/env python3
"""Install / remove / list catalog skills in a Claude Code skills folder (user ~/.claude/skills or a project's .claude/skills).

  python3 install.py install craft-camera [--target DIR] [--link]   # also installs what it requires (craft-kit)
  python3 install.py remove craft-camera [--target DIR]
  python3 install.py list [--target DIR]
  python3 install.py decide craft-camera --decision declined --brief-sha <sha> [--note "..."]   # record a person's choice
Copy is the default (a stable snapshot; the lock records the SKILL.md hash); --link symlinks to the source for development.
Never overwrites a folder it did not install. Events go to <target>/.craft-skills/events.jsonl for the data flywheel.
"""
import argparse, json, os, shutil, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import suggest  # noqa: E402


def lock_path(t):
    return os.path.join(t, '.craft-skills', 'lock.json')


def read_lock(t):
    p = lock_path(t)
    return json.load(open(p)) if os.path.exists(p) else {'schema': 'craft_skills_lock/v1', 'skills': {}}


def write_lock(t, d):
    os.makedirs(os.path.dirname(lock_path(t)), exist_ok=True)
    json.dump(d, open(lock_path(t), 'w'), ensure_ascii=False, indent=1)


def resolve(cat, sid, seen=None):
    seen = seen if seen is not None else []
    s = next((x for x in cat['skills'] if x['id'] == sid), None)
    if not s:
        sys.exit(f'unknown skill {sid}')
    for r in s.get('requires', []):
        if r not in seen:
            resolve(cat, r, seen)
    if sid not in seen:
        seen.append(sid)
    return seen


def install(a):
    cat = suggest.load_catalog()
    lock = read_lock(a.target)
    os.makedirs(a.target, exist_ok=True)
    for sid in resolve(cat, a.id):
        s = next(x for x in cat['skills'] if x['id'] == sid)
        dst = os.path.join(a.target, sid)
        if sid in lock['skills'] and lock['skills'][sid].get('sha') == s['sha']:
            print(f'{sid}: already installed ({s["sha"]})'); continue
        if os.path.lexists(dst) and sid not in lock['skills']:
            sys.exit(f'{dst} exists and was not installed by this tool; leaving it alone')
        if os.path.lexists(dst):
            shutil.rmtree(dst) if os.path.isdir(dst) and not os.path.islink(dst) else os.remove(dst)
        if a.link:
            os.symlink(s['source'], dst)
        else:
            shutil.copytree(s['source'], dst, symlinks=False, ignore=shutil.ignore_patterns('__pycache__', '_src'))
        lock['skills'][sid] = {'version': s.get('version'), 'sha': s['sha'], 'source': s['source'], 'mode': 'link' if a.link else 'copy',
                               'status': s['status'], 'installed_at': time.strftime('%Y-%m-%dT%H:%M:%S%z')}
        print(f'{sid}: installed ({"link" if a.link else "copy"}) → {dst}')
        suggest.log_event(a.target, {'event': 'install', 'id': sid, 'sha': s['sha'], 'brief_sha': a.brief_sha,
                                     'requested': sid == a.id, 'at': time.strftime('%Y-%m-%dT%H:%M:%S%z')})
    write_lock(a.target, lock)
    print('新会话里生效（Claude Code 在会话开始时加载技能；DirectorX 每一轮都会新起一个会话）。')


def remove(a):
    lock = read_lock(a.target)
    if a.id not in lock['skills']:
        sys.exit(f'{a.id} was not installed by this tool')
    dst = os.path.join(a.target, a.id)
    if os.path.islink(dst):
        os.remove(dst)
    elif os.path.isdir(dst):
        shutil.rmtree(dst)
    del lock['skills'][a.id]
    write_lock(a.target, lock)
    suggest.log_event(a.target, {'event': 'remove', 'id': a.id, 'at': time.strftime('%Y-%m-%dT%H:%M:%S%z')})
    print(f'{a.id}: removed')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('cmd', choices=['install', 'remove', 'list', 'decide']); ap.add_argument('id', nargs='?')
    ap.add_argument('--target', default=os.path.expanduser('~/.claude/skills')); ap.add_argument('--link', action='store_true')
    ap.add_argument('--brief-sha'); ap.add_argument('--decision', choices=['accepted', 'declined', 'later']); ap.add_argument('--note')
    a = ap.parse_args()
    if a.cmd == 'install':
        install(a)
    elif a.cmd == 'remove':
        remove(a)
    elif a.cmd == 'decide':
        suggest.log_event(a.target, {'event': 'decision', 'id': a.id, 'decision': a.decision, 'brief_sha': a.brief_sha, 'note': a.note,
                                     'at': time.strftime('%Y-%m-%dT%H:%M:%S%z')})
        print('recorded')
    else:
        cat = {s['id']: s for s in suggest.load_catalog()['skills']}
        lock = read_lock(a.target)['skills']
        for sid, s in cat.items():
            l = lock.get(sid)
            state = ('已安装' + ('·有更新' if l['sha'] != s['sha'] else '')) if l else '未安装'
            print(f"{sid:26s} {s['status']:10s} {state}")


if __name__ == '__main__':
    main()
