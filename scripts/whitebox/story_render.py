"""Offline Studio v1 geometry audit and Workbench contact frames.

blender -b --factory-startup --disable-autoexec -t 4 --python-exit-code 1 \
    -P scripts/whitebox/story_render.py -- program.json NEW_DIRECTORY

Malformed/oversized input raises. A completed audit may still fail geometry.
Times in the manifest are the actual sampled Blender frame times in seconds.
"""

from bisect import bisect_right
from collections import Counter
import json
import math
from pathlib import Path
import re
import sys

import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import import_program as studio


def require(condition, message):
    if not condition:
        raise ValueError(message)


def number(x):
    return type(x) in (float, int) and abs(x) <= 1e6


def vector(v, n=3):
    require(isinstance(v, list) and len(v) == n and all(map(number, v)), 'Invalid vector')
    return Vector(v)


def check_pose(key, camera):
    pos = vector(key['position'])
    if camera:
        direction = vector(key['target']) - pos
        require(direction.length > 1e-7, 'Coincident position and target')
        if 'axis' in key:
            direction = vector(key['axis'])
        up = vector(key.get('up', [0, 1, 0]))
        require(direction.length > 1e-7 and direction.normalized().cross(up).length > 1e-7,
                'Degenerate camera axis or up')
        if 'originalPosition' in key:
            vector(key['originalPosition'])
        vector(key.get('gateOffset', [0, 0]), 2)
        require(number(key['fov']) and 1e-6 <= key['fov'] < 180, 'Invalid vertical FOV')
        if 'orthoHeight' in key:
            require(number(key['orthoHeight']) and key['orthoHeight'] > 0, 'Invalid orthographic height')
    else:
        if 'size' in key:
            require(min(vector(key['size'])) > 0, 'Expected positive object dimensions')
        if 'rotation' in key:
            require(abs(vector(key['rotation'], 4).length - 1) < 1e-5, 'Invalid quaternion')
        require(isinstance(key.get('visible', True), bool), 'Invalid visibility')


def validate(program):
    fps, duration = program['fps'], program['duration']
    require(type(program['version']) is int and program['version'] == 1 and
            isinstance(program['title'], str) and program['scenes'], 'Expected Studio v1')
    require(number(fps) and 1 <= fps <= 120 and number(duration) and 0 < duration <= 120,
            'Expected 1–120 fps and at most 120 seconds')
    w, h = program['width'], program['height']
    require(all(type(n) is int and 4 <= n <= 32768 for n in (w, h)) and
            max(w, h) <= 8 * min(w, h), 'Unsupported resolution or aspect')
    ids = set()
    shots = objects = keys = 0
    cursor = 0

    def identify(item):
        uid = item['id']
        require(isinstance(uid, str) and 0 < len(uid) <= 256 and uid not in ids and
                isinstance(item['name'], str) and '\0' not in uid + item['name'],
                'Missing or duplicate id, or invalid name')
        ids.add(uid)

    def track(items, start, end, camera):
        nonlocal keys
        require(isinstance(items, list) and items, 'Empty track')
        keys += len(items)
        require(keys <= 24000, 'Too many keys')
        last = -1
        for k in items:
            require(number(k['t']) and start <= k['t'] <= end and k['t'] > last,
                    'Key outside interval or out of order')
            last = k['t']
            check_pose(k, camera)
            if camera:
                require(('orthoHeight' in k) == ('orthoHeight' in items[0]), 'Projection switch')

    for group in program['scenes']:
        identify(group)
        start = cursor
        require(group['shots'] and isinstance(group['objects'], list), 'Invalid scene')
        shots += len(group['shots'])
        objects += len(group['objects'])
        require(shots <= 12 and objects <= 256, 'Limit 12 shots and 256 objects')
        for shot in group['shots']:
            identify(shot)
            end = shot['end']
            require(number(shot['start']) and shot['start'] == cursor and number(end)
                    and cursor < end <= duration and round(end*fps) > round(cursor*fps),
                    'Expected continuous shots with at least one frame each')
            track(shot['camera'], cursor, end, True)
            cursor = end
        for obj in group['objects']:
            identify(obj)
            require('size' in obj and obj['kind'] in ('box', 'plane', 'sphere', 'person', 'cylinder'),
                    'Invalid primitive')
            require(re.fullmatch('#[0-9a-fA-F]{6}', obj.get('color', '#cccccc')), 'Invalid color')
            check_pose(obj, False)
            # The shared importer consumes visibility from keys only.
            if 'keys' not in obj and obj.get('visible') is False:
                obj['keys'] = [dict(t=start, position=obj['position'], visible=False)]
            if 'keys' in obj:
                track(obj['keys'], start, cursor, False)
    require(cursor == duration, 'Shots do not cover duration')


def camera_matches(camera, key, scene):
    """Check the evaluated optical frame including roll, aspect and lens shift."""
    matrix = camera.matrix_world
    axis = (studio.xyz(key['axis']) if 'axis' in key else
            studio.xyz(key['target']) - studio.xyz(key['position'])).normalized()
    right = axis.cross(studio.xyz(key.get('up', (0, 1, 0)))).normalized()
    pos = studio.xyz(key.get('originalPosition', key['position']))
    gate = camera.data.view_frame(scene=scene)
    center = sum(gate, Vector()) / 4
    width, height = [max(p[i] for p in gate) - min(p[i] for p in gate) for i in (0, 1)]
    if not height > 0:
        return False
    if 'orthoHeight' in key:
        lens = camera.data.type == 'ORTHO' and math.isclose(height, key['orthoHeight'], rel_tol=1e-4)
    else:
        fov = math.degrees(2 * math.atan2(height/2, -center.z))
        lens = camera.data.type == 'PERSP' and abs(fov - key['fov']) < .001
    return (lens and (matrix.translation - pos).length < .0001
            and -matrix.col[2].xyz.dot(axis) > .99999 and matrix.col[0].xyz.dot(right) > .99999
            and abs(width/height - scene.render.resolution_x/scene.render.resolution_y) < .0001
            and (center.xy/height - Vector(key.get('gateOffset', (0, 0)))).length < .0001)


def mesh_matches(obj, spec, key):
    loc, rot, scale = obj.matrix_world.decompose()
    x, y, z = key.get('size', spec['size'])
    q = key.get('rotation', spec.get('rotation', (0, 0, 0, 1)))
    return ((loc - studio.xyz(key['position'])).length < .0001
            and abs(rot.dot(studio.rotation(q))) > .99999
            and (scale - Vector((x, z, y))).length < .0001)


def projected_bounds(obj, view, projection, camera):
    """Conservative frustum test. Transform all eight local corners, including rotation."""
    model_view = view @ obj.matrix_world
    points = [model_view @ Vector(corner) for corner in obj.bound_box]
    if all(-p.z < camera.clip_start for p in points) or all(-p.z > camera.clip_end for p in points):
        return False, None
    clip = [projection @ p.to_4d() for p in points]
    if not all(any(sign * p[i] <= p.w for p in clip) for i in (0, 1) for sign in (-1, 1)):
        return False, None
    # A large object may enter the image while its centre stays outside.
    center = model_view.translation
    p = projection @ center.to_4d()
    if camera.clip_start <= -center.z <= camera.clip_end and max(abs(p.x), abs(p.y)) <= p.w:
        return True, p.xy / (2 * p.w)
    return True, None


def jump(previous, current, fps):
    """Adjacent, visible frames in the same shot only. Quaternion sign is arbitrary."""
    a, qa, sa, shift_a = previous
    b, qb, sb, shift_b = current
    return ((a-b).length > max(.5, 15/fps) or abs(qa.dot(qb)) < math.cos(math.radians(45/2))
            or any(max(x, y) > 2 * min(x, y) for x, y in zip(sa, sb))
            or (shift_a-shift_b).length > .35)


def audit(scene, objects, group, shot, fps):
    def frame(t):
        return 1 + round(t * fps)

    first, stop = frame(shot['start']), frame(shot['end'])
    errors = Counter()
    examples = {}

    def issue(reason, f, uid=None):
        errors[reason] += 1
        examples.setdefault(reason, f'{shot["id"]} frame {f}: {reason}' + (f' ({uid})' if uid else ''))

    def index(keys, uid):
        result = {}
        for key in keys:
            f = frame(key['t'])
            if f in result and first <= f <= stop:
                issue('multiple keys rounded to one frame', f, uid)
            result[f] = key
        return result

    camera_keys = index(shot['camera'], shot['id'])
    tracks = {}
    for spec in group['objects']:
        keys = index(spec.get('keys', []), spec['id'])
        tracks[spec['id']] = spec, keys, list(keys)
    if stop-first < 3:
        issue('insufficient distinct frames', first)
    previous, prior_centers = {}, {}
    peak = pairs = 0
    max_step = 0.
    for f in range(first, stop + 1):
        # An end key belongs to this camera even when the next camera is active.
        if f == stop and f not in camera_keys:
            break
        scene.frame_set(f)
        deps = bpy.context.evaluated_depsgraph_get()
        cam = objects[shot['id']].evaluated_get(deps)
        if f in camera_keys and not camera_matches(cam, camera_keys[f], scene):
            issue('camera pose or gate mismatch', f)
        if f == stop:
            break
        if scene.camera != objects[shot['id']]:
            issue('incorrect active camera', f)
        data = cam.data
        zoom = data.ortho_scale if data.type == 'ORTHO' else data.lens
        current = {shot['id']: (cam.matrix_world.translation, cam.matrix_world.to_quaternion(),
                                (zoom,), Vector((data.shift_x, data.shift_y)))}
        view = cam.matrix_world.inverted()
        projection = cam.calc_matrix_camera(deps, x=scene.render.resolution_x, y=scene.render.resolution_y)
        count, centers = 0, {}
        for uid, original in objects.items():
            if original.type != 'MESH':
                continue
            obj = original.evaluated_get(deps)
            show = False
            if uid in tracks:
                spec, keys, times = tracks[uid]
                key = keys[times[max(0, bisect_right(times, f)-1)]] if times else spec
                show = key.get('visible', True)
            if obj.hide_render != (not show) or obj.hide_viewport != obj.hide_render:
                issue('visibility mismatch', f, uid)
            if obj.hide_render or not show:
                continue
            if (f in keys or not keys and f == first) and not mesh_matches(obj, spec, key):
                issue('mesh transform mismatch', f, uid)
            current[uid] = (*obj.matrix_world.decompose(), Vector((0, 0)))
            intersects, center = projected_bounds(obj, view, projection, data)
            count += intersects
            if center is not None:
                centers[uid] = center
                if uid in prior_centers:
                    pairs += 1
                    step = max(map(abs, center - prior_centers[uid]))
                    max_step = max(max_step, step)
                    if step > .5:
                        issue('projected center jump', f, uid)
        if not count:
            issue('empty frustum', f)
        peak = max(peak, count)
        for uid, pose in current.items():
            if uid in previous and jump(previous[uid], pose, fps):
                issue('camera jump' if uid == shot['id'] else 'object jump', f, uid)
        previous, prior_centers = current, centers
    return dict(shotId=shot['id'], firstFrame=first, lastFrame=stop-1, peakInFrustum=peak,
                screenMotionPairs=pairs, maxScreenStep=max_step if pairs else None,
                cameraKeysChecked=len(camera_keys), counts=dict(errors), issues=list(examples.values()))


def render(scene, folder, name):
    path = folder / name
    scene.render.filepath = str(path)
    result = bpy.ops.render.render(write_still=True)
    require('FINISHED' in result and path.is_file(), 'PNG render failed')
    # Check the saved RGB data. A uniform colored wall can also trigger this.
    image = bpy.data.images.load(str(path), check_existing=False)
    try:
        require(tuple(image.size) == (scene.render.resolution_x, scene.render.resolution_y),
                'Unexpected PNG size')
        image.scale(96, 96)
        pixels = image.pixels[:]
        return any(max(c) - min(c) > .002 for c in (pixels[i::4] for i in range(3)))
    finally:
        bpy.data.images.remove(image)


def run(program, folder):
    validate(program)
    folder.mkdir(parents=True, exist_ok=False)
    scene = studio.build(program)
    fps = program['fps']
    require(scene.frame_end == round(program['duration']*fps) and
            abs(scene.render.fps / scene.render.fps_base - fps) < 1e-4, 'Timeline mismatch')
    objects = {obj['studio_id']: obj for obj in scene.objects}
    scene.world = bpy.data.worlds.new('Backdrop')
    scene.world.color = (.13, .16, .20)
    scene.view_settings.exposure = .6
    scene.display.render_aa = '8'
    result = bpy.ops.wm.save_as_mainfile(filepath=str(folder/'editable.blend'), compress=True, copy=True)
    require('FINISHED' in result, 'Could not save editable.blend')
    shots = [audit(scene, objects, group, shot, fps)
             for group in program['scenes'] for shot in group['shots']]

    r = scene.render
    w, h = r.resolution_x, r.resolution_y
    ratio = 512 / max(w, h)
    r.resolution_x, r.resolution_y = round(w*ratio), round(h*ratio)
    correction = w * r.resolution_y / (h * r.resolution_x)
    r.pixel_aspect_x, r.pixel_aspect_y = max(1, correction), max(1, 1/correction)
    r.image_settings.file_format = 'PNG'
    r.image_settings.color_mode = 'RGB'
    r.dither_intensity = 0
    frames = []
    for i, row in enumerate(shots, 1):
        first, last = row['firstFrame'], row['lastFrame']
        for j, f in enumerate((first, (first+last+1)//2, last)):
            scene.frame_set(f)
            name = f'shot-{i:02d}-{j}.png'
            if not render(scene, folder, name):
                reason = 'uniform or low contrast PNG'
                if reason not in row['counts']:
                    row['issues'].append(f'{row["shotId"]} frame {f}: {reason}')
                row['counts'][reason] = row['counts'].get(reason, 0) + 1
            frames.append(dict(file=name, shotId=row['shotId'], t=(f-1)/fps))
    issues = [issue for row in shots for issue in row['issues']]
    geometry = dict(ok=not issues, score=sum(not row['issues'] for row in shots)/len(shots),
                    issues=issues, shots=shots, framesChecked=scene.frame_end, fps=fps,
                    limits=[
                        'Score is the fraction of shots passing all checks. Frame times round to nearest.',
                        'Every frame uses oriented bounds; occlusion, collisions and semantics are untested.',
                        'Only first/middle/last PNGs are checked for low contrast. Short shots repeat frames.',
                        'Visible mesh poses and camera gates are compared at keys. Interpolation follows Blender.',
                        'Screen motion requires object centers inside consecutive frames. Null means unmeasurable. '
                        'A step over half the image width or height is flagged.',
                        'Within-shot jump heuristics per frame: >0.5 m and >15 m/s, >45 degrees, '
                        '>2x scale or lens, or >0.35 gate heights of shift. Fast deliberate motion may fail.',
                    ])
    (folder/'report.json').write_text(json.dumps(dict(frames=frames, geometry=geometry),
                                                 allow_nan=False, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    require(bpy.app.background, 'Use background Blender')
    source, dest = map(Path, sys.argv[sys.argv.index('--')+1:])
    require(source.is_file() and source.stat().st_size <= 16*1024*1024, 'Expected JSON up to 16 MiB')
    run(json.loads(source.read_text(encoding='utf-8')), dest.absolute())
