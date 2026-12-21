"""Build a new editable .blend from a Studio v1 program in background Blender."""

import argparse
import json
import math
import os
from pathlib import Path
import re
import sys
import tempfile

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector


def xyz(v):
    x, y, z = v
    return Vector((x, -z, y))


def rotation(q):
    x, y, z, w = q
    return Quaternion((w, x, -z, y)).normalized()


def aim(key):
    # Raw bakes store a fallback target through the center of the shifted gate.
    # Studio stores the true optical axis as target - position.
    forward = (xyz(key['axis']) if 'axis' in key else
               xyz(key['target']) - xyz(key['position'])).normalized()
    if not forward.length:
        raise ValueError('Camera has no viewing direction')
    right = forward.cross(xyz(key.get('up', [0, 1, 0])))
    if right.length < 1e-7:
        right = forward.orthogonal()
    right.normalize()
    return Matrix((right, right.cross(forward), -forward)).transposed().to_quaternion()


def pose(obj, location, orientation, frame):
    obj.location = location
    if obj.rotation_quaternion.dot(orientation) < 0:
        orientation.negate()
    obj.rotation_quaternion = orientation
    if frame is not None:
        for field in ('location', 'rotation_quaternion'):
            obj.keyframe_insert(data_path=field, frame=frame)


def create_camera(collection, shot, fps, number):
    name = f"{number:03d} {shot['name']}"
    data = bpy.data.cameras.new(name)
    data.sensor_fit = 'VERTICAL'
    data.sensor_height = 32
    data.clip_start, data.clip_end = .005, 100000
    obj = bpy.data.objects.new(name, data)
    obj['studio_id'] = shot['id']
    obj.rotation_mode = 'QUATERNION'
    collection.objects.link(obj)
    keys = shot['camera']
    if not keys:
        raise ValueError('Empty camera track')
    ortho = bool(keys[0].get('orthoHeight'))
    data.type = 'ORTHO' if ortho else 'PERSP'
    for k in keys:
        if bool(k.get('orthoHeight')) != ortho:
            raise ValueError('Split camera projection changes into separate shots')
        frame = 1 + round(k['t'] * fps)
        pose(obj, xyz(k.get('originalPosition', k['position'])), aim(k), frame)
        data.shift_x, data.shift_y = k.get('gateOffset', (0, 0))
        if ortho:
            data.ortho_scale = k['orthoHeight']
        else:
            data.lens = data.sensor_height * .5 / math.tan(math.radians(k['fov']) * .5)
        for field in ('shift_x', 'shift_y', 'ortho_scale' if ortho else 'lens'):
            data.keyframe_insert(data_path=field, frame=frame)
    return obj


def primitive(kind):
    """Centered unit meshes, with Blender Z corresponding to Studio height."""
    mesh = bpy.data.meshes.new(kind)
    bm = bmesh.new()

    def oval(pos, dims):
        matrix = Matrix.Translation(pos) @ Matrix.Diagonal((*dims, 1))
        bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=.5, matrix=matrix)

    if kind in ('box', 'plane'):
        bmesh.ops.create_cube(bm, size=1)
    elif kind == 'cylinder':
        bmesh.ops.create_cone(bm, cap_ends=True, segments=24, radius1=.5, radius2=.5, depth=1)
    elif kind == 'sphere':
        oval((0, 0, 0), (1, 1, 1))
    elif kind == 'person':
        oval((0, 0, .425), (.36, .66, .15))
        oval((0, 0, .16), (.66, 1, .42))
        oval((0, 0, -.015), (.58, .81, .16))
        for side in (-1, 1):
            oval((side*.405, 0, .125), (.19, .45, .42))
            oval((side*.16, 0, -.26), (.26, .62, .48))
            oval((side*.16, -.10, -.465), (.27, .8, .07))
    else:
        raise ValueError(f'Unknown primitive {kind!r}')
    if kind in ('sphere', 'person'):
        for face in bm.faces:
            face.smooth = True
    bm.to_mesh(mesh)
    bm.free()
    return mesh


def material(code):
    if not re.fullmatch('#[0-9a-fA-F]{6}', code):
        raise ValueError('Expected #rrggbb')
    mat = bpy.data.materials.new(code)
    srgb = [x/255 for x in bytes.fromhex(code[1:])]
    linear = [x/12.92 if x <= .04045 else ((x+.055)/1.055)**2.4 for x in srgb]
    mat.diffuse_color = (*linear, 1)
    return mat


def animate(obj, spec, fps, start, stop, last):
    obj.rotation_mode = 'QUATERNION'
    track = spec.get('keys') or []
    visible = {}
    for k in track or [spec]:
        frame = 1 + round(k['t'] * fps) if track else None
        q = k.get('rotation', spec.get('rotation', (0, 0, 0, 1)))
        pose(obj, xyz(k['position']), rotation(q), frame)
        width, height, depth = k.get('size', spec['size'])
        obj.scale = (width, depth, height)
        if frame is not None:
            obj.keyframe_insert(data_path='scale', frame=frame)
            visible[frame] = k.get('visible', True)

    # Clamp visibility to the scene's half-open interval. A missing flag is visible.
    changes = {start: next(iter(visible.values()), True)}
    changes.update({t: v for t, v in visible.items() if start <= t < stop})
    if start > 1:
        changes[1] = False
    if stop <= last or stop in visible:
        changes[stop] = False
    previous = None
    for frame, show in sorted(changes.items()):
        if previous == show:
            continue
        obj.hide_render = obj.hide_viewport = not show
        if len(changes) > 1:
            for field in ('hide_render', 'hide_viewport'):
                obj.keyframe_insert(data_path=field, frame=frame)
        previous = show


def build(program):
    if program.get('version') != 1 or not program.get('scenes'):
        raise ValueError('Expected a nonempty Studio v1 program')
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
    scene = bpy.context.scene
    scene.name = program['title']
    scene.unit_settings.system = 'METRIC'
    fps = program['fps']
    scene.render.fps = round(fps)
    scene.render.fps_base = round(fps) / fps
    scene.frame_start, scene.frame_end = 1, round(program['duration'] * fps)
    scene.render.resolution_x = program['width']
    scene.render.resolution_y = program['height']
    scene.render.resolution_percentage = 100
    scene.render.engine = 'BLENDER_WORKBENCH'
    scene.display.shading.color_type = 'MATERIAL'
    scene.display.shading.show_cavity = True
    scene.view_settings.view_transform = 'Standard'
    meshes, materials = {}, {}
    number = 0
    for index, group in enumerate(program['scenes'], 1):
        collection = bpy.data.collections.new(f"{index:03d} {group['name']}")
        collection['studio_id'] = group['id']
        scene.collection.children.link(collection)
        shots = group['shots']
        start = 1 + round(shots[0]['start'] * fps)
        stop = 1 + round(shots[-1]['end'] * fps)
        for shot in shots:
            number += 1
            camera = create_camera(collection, shot, fps, number)
            marker = scene.timeline_markers.new(camera.name, frame=1 + round(shot['start'] * fps))
            marker.camera = camera
            if number == 1:
                scene.camera = camera
        for spec in group['objects']:
            kind = spec['kind']
            code = spec.get('color', '#cccccc')
            if kind not in meshes:
                meshes[kind] = primitive(kind)
            if code not in materials:
                materials[code] = material(code)
            mesh = meshes[kind].copy()
            mesh.materials.append(materials[code])
            obj = bpy.data.objects.new(spec['name'], mesh)
            obj['studio_id'] = spec['id']
            obj['studio_kind'] = kind
            collection.objects.link(obj)
            animate(obj, spec, fps, start, stop, scene.frame_end)
    for template in meshes.values():
        bpy.data.meshes.remove(template)
    scene.frame_set(1)
    for area in bpy.context.screen.areas:
        if area.type == 'VIEW_3D':
            space = area.spaces.active
            space.region_3d.view_perspective = 'CAMERA'
            space.overlay.show_overlays = False
            space.shading.color_type = 'MATERIAL'
    return scene


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('program', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
    if not bpy.app.background:
        raise RuntimeError('Use a new background Blender process')
    dest = args.output.absolute()
    if dest.suffix.lower() != '.blend' or os.path.lexists(dest):
        raise ValueError('Choose a new, unused .blend path')
    program = json.loads(args.program.read_text(encoding='utf-8'))
    scene = build(program)
    dest.parent.mkdir(parents=True, exist_ok=True)
    # Publish only after a successful save. link() refuses an existing destination.
    with tempfile.TemporaryDirectory(dir=dest.parent) as folder:
        temp = Path(folder) / 'program.blend'
        result = bpy.ops.wm.save_as_mainfile(filepath=str(temp), compress=True, copy=True)
        if 'FINISHED' not in result:
            raise RuntimeError('Blender could not save the program')
        os.link(temp, dest)
    print(f'Saved {dest.name}, {len(scene.timeline_markers)} shots, {len(scene.objects)} objects')


if __name__ == '__main__':
    main()
