"""Blender-side extraction. Run via export.py with automatic scripts disabled."""

import gzip
import json
import math
from pathlib import Path
import sys
import traceback

sys.dont_write_bytecode = True

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from geometry import Geometry, UP, color


def vector(v, digits=5):
    return [round(x, digits) or 0 for x in v]


def camera_key(scene, camera, t):
    """Derive vertical FOV from the actual gate, including AUTO portrait fit."""
    data = camera.data
    unit = scene.unit_settings.scale_length
    gate = data.view_frame(scene=scene)
    mid = sum(gate, Vector()) / 4
    height = max(p.y for p in gate) - min(p.y for p in gate)
    matrix = camera.matrix_world
    pos = UP @ matrix.translation * unit
    axes = UP @ matrix.to_quaternion().to_matrix()
    up = axes.col[1]
    key = {'t': t}
    if data.type == 'ORTHO':
        # Perspective fallback with the same gate at the original camera plane.
        key.update(orthoHeight=round(height * unit, 7), originalPosition=vector(pos, 7))
        mid.z = -height * 20
        pos += axes.col[2] * (-mid.z * unit)
    elif data.type != 'PERSP':
        raise ValueError(f'Unsupported projection: {data.type}')
    if abs(mid.x) + abs(mid.y) > 1e-6:
        key['gateOffset'] = vector((mid.x / height, mid.y / height))
        key['axis'] = vector(-axes.col[2], 7)
    # Aim through the center of a shifted gate for symmetric-frustum players.
    forward = (axes @ mid).normalized()
    fov = math.degrees(2 * math.atan2(height * .5, -mid.z))
    key.update(position=vector(pos, 7), target=vector(pos + forward, 7),
               up=vector(up, 7), fov=round(fov, 6))
    return key, pos, axes, mid / height, (max(p.x for p in gate) - min(p.x for p in gate)) / height


def clip_score(camera, point, size):
    key, pos, axes, gate, aspect = camera
    x, y, z = (point - pos) @ axes
    radius = math.hypot(*size) * .5
    if z > radius:
        return 0
    h = max(z / gate.z, 1e-8)
    margin = radius * (1 + .5 / abs(gate.z))
    if abs(x - gate.x * h) > abs(aspect) * h * .55 + margin:
        return 0
    if abs(y - gate.y * h) > h * .55 + margin:
        return 0
    return min(2, math.sqrt(math.prod(sorted(size)[1:])) / h)


def intervals(scene, shots, fps):
    start, end = scene.frame_start, scene.frame_end + 1
    cuts = {start + round(float(s['start_time']) * fps): s for s in shots}
    if start not in cuts:
        raise ValueError('Caption does not start at the first frame')
    marks = {m.frame for m in scene.timeline_markers if m.camera and start <= m.frame < end}
    frames = sorted(set(cuts) | marks | {end})
    for a, b in zip(frames, frames[1:]):
        if a in cuts:
            caption = cuts[a]
        yield a, b, caption, a not in cuts


def source(master, a, b):
    if not master.render.use_sequencer or not master.sequence_editor:
        return master, 0
    # The editor camera may only show stand-ins. Follow the dominant render layer.
    middle = (a + b - 1) // 2
    master.frame_set(middle)
    strips = [s for s in master.sequence_editor.strips if s.type == 'SCENE'
              and not s.mute and s.frame_final_start <= middle < s.frame_final_end]
    if not strips:
        return master, 0
    strip = max(strips, key=lambda s: (s.blend_alpha >= .5, s.channel))
    return strip.scene, round(strip.scene.frame_start + strip.animation_offset_start - strip.frame_start)


def compress_keys(track, tolerance):
    """Remove interior keys if linear interpolation stays within tolerance."""
    if len(track) <= 2:
        return track
    keep = {0, len(track)-1}
    todo = [(0, len(track)-1)]
    while todo:
        lo, hi = todo.pop()
        a, b = track[lo], track[hi]
        worst, split = 1, None
        for i in range(lo + 1, hi):
            k = track[i]
            u = (k['t'] - a['t']) / (b['t'] - a['t'])
            for field, limit in tolerance.items():
                if field not in k:
                    continue
                for x, y, v in zip(a[field], b[field], k[field]):
                    error = abs((x + u*(y-x)) - v) / limit
                    if error > worst:
                        worst, split = error, i
        if split:
            keep.add(split)
            todo.extend(((lo, split), (split, hi)))
    return [track[i] for i in sorted(keep)]


def primitive(track, times, number, prefix, precision):
    index, kind, rgb, _, _, _ = track[0]
    item = dict(id=f'{prefix}o{number}', name=f'{kind} {number}', kind=kind, color=rgb)
    keys = []
    previous = None
    for i, _, _, p, q, size in track:
        if previous is not None and previous.dot(q) < 0:
            q.negate()
        previous = q
        keys.append(dict(t=times[i], position=vector(p, precision),
                         rotation=vector((q.x, q.y, q.z, q.w), 5),
                         size=[max(10**-precision, x) for x in vector(size, precision)]))
    for field in ('position', 'rotation', 'size'):
        item[field] = keys[0][field]
    if item['rotation'] == [0, 0, 0, 1]:
        del item['rotation']
    changing = {f for f in ('position', 'size', 'rotation')
                if any(k[f] != keys[0][f] for k in keys)}
    for field in ('rotation', 'size'):
        if field not in changing:
            for k in keys:
                del k[field]
    if changing or len(keys) != len(times):
        eps = max(10**-precision, max(item['size']) * .008)
        tolerance = dict(position=eps, size=eps, rotation=.006)
        result = []
        if index:
            result.append(dict(t=times[0], position=item['position'], visible=False))
        lo = 0
        for j, (i, *_) in enumerate(track):
            if j+1 < len(track) and track[j+1][0] == i+1:
                continue
            group = compress_keys(keys[lo:j+1], tolerance)
            if len(keys) < len(times):
                group[0]['visible'] = True
            result.extend(group)
            if i+1 < len(times):
                result.append(dict(group[-1], t=times[i+1], visible=False))
            lo = j + 1
        item['keys'] = result
    return item


def extract(scene, geom, a, b, offset, prefix, idx, caption, fps, start, step):
    bpy.context.window.scene = scene
    unit = scene.unit_settings.scale_length
    samples = sorted(set(range(a, b, step)) | {b-1})
    times = [round((i-start)/fps, 7) for i in samples]
    cameras, tracks, scores = [], {}, {}
    palette = {None: color(None)}
    for frame, t in zip(samples, times):
        scene.frame_set(frame + offset)
        deps = bpy.context.evaluated_depsgraph_get()
        camera = camera_key(scene, scene.camera.evaluated_get(deps), t)
        cameras.append(camera[0])
        for obj in deps.objects:
            for part, kind, material, p, q, size in geom.sample(obj, unit):
                ident = (obj.original.as_pointer(), part)
                if material not in palette:
                    palette[material] = color(material)
                record = (len(cameras)-1, kind, palette[material], p, q, size)
                tracks.setdefault(ident, []).append(record)
                score = clip_score(camera, p, size)
                if score:
                    scores[ident] = max(score, scores.get(ident, 0))
    if all({**k, 't': 0} == {**cameras[0], 't': 0} for k in cameras):
        cameras = cameras[:1]
    name = f'Shot {idx}'
    shot = dict(id=prefix+'c', name=name, start=times[0], end=round((b-start)/fps, 7),
                camera=cameras, description=caption.get('description', ''))
    # Preserve every shot even in a very dense sequence. Rank by apparent size.
    ranked = sorted(scores, key=scores.get, reverse=True)
    result = dict(id=prefix, name=name, shots=[shot], objects=[])
    precision = 6 if unit < .1 else 4
    for number, ident in enumerate(ranked[:1600], 1):
        item = primitive(tracks[ident], times, number, prefix, precision)
        result['objects'].append(item)
    return result, len(ranked)


def encode(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode()


def limit(program, budget):
    groups = [s['objects'] for s in program['scenes']]
    counts = list(map(len, groups))
    while True:
        raw = encode(program)
        size = len(gzip.compress(raw, compresslevel=5, mtime=0))
        if size <= budget or max(map(len, groups)) <= 5:
            return raw, size, sum(counts) - sum(map(len, groups))
        factor = min(.95, budget/size)
        for group in groups:
            del group[max(5, int(len(group)*factor)):]


def bake(job):
    folder = Path(job['folder'])
    meta = json.loads((folder / 'meta.json').read_text())
    shots = json.loads((folder / 'solution/caption_v3.json').read_text())['caption_v3']['shots']
    bpy.ops.wm.open_mainfile(filepath=str(folder / 'solution/scene.blend'),
                             load_ui=False, use_scripts=False)
    master = bpy.context.scene
    start = master.frame_start
    fps = master.render.fps / master.render.fps_base
    frames = master.frame_end - start + 1
    if frames != meta['frame_count'] or abs(fps-meta['fps']) > .001:
        raise ValueError('Scene and clip timing disagree')
    info = dict(source='Blender', frameCount=frames,
                sourceStart=meta.get('global_start_s', meta.get('start_s', 0)),
                sampleStep=job['step'], captionShots=len(shots), extraCuts=[], candidates=0)
    program = dict(version=1, title=meta['title'], width=meta['width'], height=meta['height'],
                   duration=round(frames/fps, 7), fps=fps, scenes=[], provenance=info)
    geom = Geometry()
    for idx, (a, b, caption, extra) in enumerate(intervals(master, shots, fps), 1):
        scene, offset = source(master, a, b)
        if scene != master:
            info['sceneStrips'] = True
        if extra:
            info['extraCuts'].append(a)
        result, count = extract(scene, geom, a, b, offset, f'{job["id"]}s{idx}', idx,
                                caption, fps, start, job['step'])
        info['candidates'] += count
        program['scenes'].append(result)
    raw, size, trimmed = limit(program, job['budget'])
    out = Path(job['out'])
    out.parent.mkdir(parents=True, exist_ok=True)
    temp = out.with_suffix('.tmp')
    temp.write_bytes(raw)
    temp.replace(out)
    print('OK', out.stem, size, trimmed, flush=True)


if __name__ == '__main__':
    if bpy.context.preferences.filepaths.use_scripts_auto_execute:
        raise RuntimeError('Run with --disable-autoexec')
    for job in json.loads(sys.argv[sys.argv.index('--') + 1]):
        try:
            bake(job)
        except Exception:
            traceback.print_exc()
            print('FAILED', job['id'], flush=True)
