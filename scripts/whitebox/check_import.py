"""Reopen an imported .blend and compare cut frames, camera gates and mesh keys."""

from collections import defaultdict
import json
import math
from pathlib import Path
import sys

import bpy
from mathutils import Quaternion, Vector


def studio(v):
    return Vector((v.x, v.z, -v.y))


def check(program, path):
    bpy.ops.wm.open_mainfile(filepath=str(path.resolve()), load_ui=False, use_scripts=False)
    scene = bpy.context.scene
    fps = program['fps']
    assert scene.frame_end == round(program['duration']*fps)
    assert abs(scene.render.fps/scene.render.fps_base - fps) < 1e-4
    assert (scene.render.resolution_x, scene.render.resolution_y) == (program['width'], program['height'])
    objects = {obj['studio_id']: obj for obj in scene.objects}
    assert len(objects) == len(scene.objects)
    assert len(scene.collection.children) == len(program['scenes'])
    cuts = {m.frame: m.camera['studio_id'] for m in scene.timeline_markers}
    mesh_keys, camera_keys = defaultdict(list), defaultdict(list)

    def frame(t):
        return 1 + round(t*fps)

    for group in program['scenes']:
        start, stop = frame(group['shots'][0]['start']), frame(group['shots'][-1]['end'])
        for shot in group['shots']:
            assert cuts[frame(shot['start'])] == shot['id']
            for k in shot['camera']:
                camera_keys[frame(k['t'])].append((objects[shot['id']], k))
        for spec in group['objects']:
            obj = objects[spec['id']]
            assert obj.type == 'MESH'
            for k in spec.get('keys') or [spec]:
                f = frame(k['t']) if 't' in k else start
                mesh_keys[f].append((obj, spec, k, start <= f < stop))
            if start > 1:
                mesh_keys[start-1].append((obj, spec, None, False))
            if stop <= scene.frame_end:
                mesh_keys[stop].append((obj, spec, None, False))

    for f in sorted(cuts.keys() | mesh_keys.keys() | camera_keys.keys()):
        scene.frame_set(f)
        if f in cuts:
            assert scene.camera['studio_id'] == cuts[f]
        for obj, k in camera_keys[f]:
            cam = obj.data
            position = Vector(k.get('originalPosition', k['position']))
            axis = Vector(k['axis']) if 'axis' in k else Vector(k['target']) - Vector(k['position'])
            assert (studio(obj.location) - position).length < .0001
            assert studio(-obj.matrix_world.col[2].xyz).dot(axis.normalized()) > .99999
            gate = cam.view_frame(scene=scene)
            height = max(v.y for v in gate) - min(v.y for v in gate)
            center = sum(gate, Vector()) / 4
            assert (center.xy / height - Vector(k.get('gateOffset', (0, 0)))).length < .0001
            if k.get('orthoHeight'):
                assert cam.type == 'ORTHO' and abs(height - k['orthoHeight']) < .0001
            else:
                assert cam.type == 'PERSP'
                assert abs(math.degrees(2*math.atan2(height/2, -center.z)) - k['fov']) < .001
        for obj, spec, k, active in mesh_keys[f]:
            hidden = not (active and k.get('visible', True))
            assert obj.hide_viewport == obj.hide_render == hidden, (f, obj.name, hidden)
            if k is None:
                continue
            assert (studio(obj.location) - Vector(k['position'])).length < .0001
            size = k.get('size', spec['size'])
            assert (Vector((obj.scale.x, obj.scale.z, obj.scale.y)) - Vector(size)).length < .0001
            x, y, z, w = k.get('rotation', spec.get('rotation', (0, 0, 0, 1)))
            q = Quaternion((w, x, -z, y)).normalized()
            assert abs(obj.rotation_quaternion.dot(q)) > .99999
    print(f'Passed {len(cuts)} cuts, {sum(map(len, camera_keys.values()))} camera keys, '
          f'{sum(map(len, mesh_keys.values()))} mesh checks')


if __name__ == '__main__':
    source, blend = sys.argv[sys.argv.index('--') + 1:]
    check(json.loads(Path(source).read_text(encoding='utf-8')), Path(blend))
