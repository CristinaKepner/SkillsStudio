"""Verify timings and combine frame-aligned segments into continuous programs."""

from collections import defaultdict
import gzip
import json
from pathlib import Path


def encode(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode()


def validate(data):
    ids = set()
    end = 0
    for scene in data['scenes']:
        for item in [scene, *scene['objects'], *scene['shots']]:
            if item['id'] in ids:
                raise ValueError('Duplicate ID ' + item['id'])
            ids.add(item['id'])
        start = end
        for shot in scene['shots']:
            if shot['start'] != end or shot['end'] <= end or not shot['camera']:
                raise ValueError('Gap or empty shot ' + shot['id'])
            end = shot['end']
            previous = shot['start'] - 1
            for key in shot['camera']:
                if not shot['start'] <= key['t'] < end or key['t'] <= previous:
                    raise ValueError('Invalid camera key time')
                if not 0 < key['fov'] < 180 or key['position'] == key['target']:
                    raise ValueError('Degenerate camera')
                previous = key['t']
        for obj in scene['objects']:
            previous = start - 1
            for key in obj.get('keys', []):
                if not start <= key['t'] < end or key['t'] <= previous:
                    raise ValueError('Invalid object key time')
                previous = key['t']
            for pose in [obj, *obj.get('keys', [])]:
                if 'size' in pose and min(pose['size']) <= 0:
                    raise ValueError('Invalid size')
                if 'rotation' in pose and abs(sum(v*v for v in pose['rotation']) - 1) > .0001:
                    raise ValueError('Non-unit quaternion')
    if end != data['duration']:
        raise ValueError('Duration does not match last shot')


def append_segment(movie, data):
    if any(movie[k] != data[k] for k in ('width', 'height', 'fps')):
        raise ValueError('Segment format changed')
    fps = data['fps']
    info = movie['provenance']
    offset = info['frameCount']
    if round(data['provenance']['sourceStart']*fps) != offset:
        raise ValueError('Nonconsecutive source frames')

    def absolute(t):
        return round((offset + round(t*fps))/fps, 7)

    for scene in data['scenes']:
        for obj in scene['objects']:
            for key in obj.get('keys', []):
                key['t'] = absolute(key['t'])
        number = 1 + len(movie['scenes'])
        for shot in scene['shots']:
            scene['name'] = shot['name'] = f'Shot {number}'
            shot['start'], shot['end'] = absolute(shot['start']), absolute(shot['end'])
            for key in shot['camera']:
                key['t'] = absolute(key['t'])
        movie['scenes'].append(scene)
    info['frameCount'] += data['provenance']['frameCount']
    info['segments'] += 1
    movie['duration'] = round(info['frameCount']/fps, 7)


def summarize(root, path, data, raw):
    scenes = data['scenes']
    shots = [shot for scene in scenes for shot in scene['shots']]
    objects = [obj for scene in scenes for obj in scene['objects']]
    return dict(file=str(path.relative_to(root)), title=data['title'], duration=data['duration'],
                shots=len(shots), objects=len(objects), animated=sum('keys' in o for o in objects),
                emptyScenes=[s['id'] for s in scenes if not s['objects']],
                shifted=sum(any('axis' in k for k in s['camera']) for s in shots),
                orthographic=sum(any('orthoHeight' in k for k in s['camera']) for s in shots),
                bytes=len(raw), gzipBytes=len(gzip.compress(raw, compresslevel=6, mtime=0)),
                **data['provenance'])


def assemble(root, jobs):
    index = dict(programs=[], segments=[], full=[], longform=[], missing=[])
    groups = defaultdict(list)
    for job in jobs:
        path = Path(job['out'])
        if path.parent.name == 'programs':
            if not path.exists():
                index['missing'].append(job['id'])
                continue
            raw = path.read_bytes()
            data = json.loads(raw)
            validate(data)
            index['programs'].append(summarize(root, path, data, raw))
        else:
            groups[path.parent.name].append(path)
    for name, paths in sorted(groups.items()):
        missing = [str(path.relative_to(root)) for path in paths if not path.exists()]
        index['missing'].extend(missing)
        movie = None
        for path in sorted(paths, key=lambda p: int(p.stem.split('_')[-1])):
            if not path.exists():
                continue
            raw = path.read_bytes()
            data = json.loads(raw)
            validate(data)
            summary = summarize(root, path, data, raw)
            index['segments'].append(summary)
            if path.stem == 'SEG_01':
                dest = root/'full'/(name+'.json')
                dest.write_bytes(raw)
                index['full'].append(dict(summary, file=str(dest.relative_to(root))))
            if missing:
                continue
            if movie is None:
                movie = dict(data, scenes=[], provenance=dict(source='Blender', frameCount=0, segments=0))
            append_segment(movie, data)
        if movie:
            validate(movie)
            dest = root/'longform'/(name+'.json')
            raw = encode(movie)
            dest.write_bytes(raw)
            index['longform'].append(summarize(root, dest, movie, raw))
    (root/'index.json').write_bytes(encode(index))
    if index['missing']:
        raise SystemExit('Missing clips, inspect index.json and logs then use --resume')
