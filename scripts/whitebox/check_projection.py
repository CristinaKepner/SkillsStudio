"""Check a baked clip against Blender's actual marker changes and projections."""

import json
from math import radians, tan
from pathlib import Path
import sys

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector


def project(key, world, aspect):
    position = Vector(key['position'])
    forward = (Vector(key['target']) - position).normalized()
    right = forward.cross(Vector(key['up'])).normalized()
    up = right.cross(forward)
    offset = world - position
    height = 2 * tan(radians(key['fov']) / 2) * offset.dot(forward)
    return Vector((.5 + offset.dot(right)/(height*aspect), .5 + offset.dot(up)/height))


def check(clip, output):
    data = json.loads(output.read_text())
    captions = json.loads((clip/'solution/caption_v3.json').read_text())['caption_v3']['shots']
    bpy.ops.wm.open_mainfile(filepath=str(clip/'solution/scene.blend'),
                             load_ui=False, use_scripts=False)
    scene = bpy.context.scene
    markers = {m.frame: m.camera for m in scene.timeline_markers if m.camera}
    fps = data['fps']
    first = scene.frame_start
    expected = {first + round(c['start_time']*fps) for c in captions} | markers.keys()
    shots = [shot for s in data['scenes'] for shot in s['shots']]
    assert [first + round(s['start']*fps) for s in shots] == sorted(expected)
    assert shots[-1]['end'] == data['duration']
    worst, count = 0, 0
    for shot in shots:
        for k in shot['camera']:
            frame = first + round(k['t'] * fps)
            scene.frame_set(frame)
            if frame in markers:
                assert markers[frame] == scene.camera
            camera = scene.camera.evaluated_get(bpy.context.evaluated_depsgraph_get())
            if camera.data.type != 'PERSP' or camera.data.shift_x or camera.data.shift_y:
                continue
            for x, y in ((0, 0), (.2, .1), (-.1, -.3)):
                point = camera.matrix_world.normalized() @ Vector((x, y, -2))
                uv = world_to_camera_view(scene, camera, point).xy
                converted = Vector((point.x, point.z, -point.y)) * scene.unit_settings.scale_length
                actual = project(k, converted, data['width']/data['height'])
                worst = max(worst, (actual-uv).length)
                count += 1
    print(f'{len(shots)} shots, {count} points, max normalized error {worst:.7f}')
    assert count > 0 and worst < .001


if __name__ == '__main__':
    check(*(Path(arg).resolve() for arg in sys.argv[sys.argv.index('--')+1:]))
