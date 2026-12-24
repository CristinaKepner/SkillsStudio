"""Offline integration tests. Set BLENDER to a headless Blender executable."""

import json
import math
import os
from pathlib import Path
import struct
import subprocess
import tempfile
import unittest

HERE = Path(__file__).resolve().parent


def group(i):
    start = i - 1
    camera = dict(t=start, position=[0, 0, 5], target=[0, 0, 0], fov=45)
    shot = dict(id=f's{i}', name='shot', start=start, end=i, camera=[camera])
    box = dict(id=f'b{i}', name='prop', kind='box', position=[0, 0, 0],
               size=[1, 2, 1], color='#dd7733')
    return dict(id=f'g{i}', name='scene', shots=[shot], objects=[box])


def program(n):
    return dict(version=1, title='test', width=360, height=640, duration=n,
                fps=24, scenes=[group(i+1) for i in range(n)])


@unittest.skipUnless(os.environ.get('BLENDER'), 'Set BLENDER for Workbench tests')
class StoryRenderTest(unittest.TestCase):
    def setUp(self):
        root = tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.folder = Path(root.name) / 'renders'

    def invoke(self, data, success=True):
        source = self.folder.parent / 'input.json'
        source.write_text(json.dumps(data), encoding='utf-8')
        process = subprocess.run([os.environ['BLENDER'], '-b', '--factory-startup', '--disable-autoexec',
                                  '-t', '4', '--python-exit-code', '1', '-P', HERE/'story_render.py',
                                  '--', source, self.folder], capture_output=True, text=True, timeout=90)
        if not success:
            self.assertEqual(process.returncode, 1, process.stdout + process.stderr)
            return
        self.assertEqual(process.returncode, 0, process.stdout + process.stderr)
        self.assertTrue((self.folder/'editable.blend').stat().st_size)
        report = json.loads((self.folder/'report.json').read_text())
        frames = report['frames']
        self.assertEqual(len({f['file'] for f in frames}), 3 * data['duration'])
        for frame in frames:
            self.assertEqual(set(frame), {'file', 'shotId', 't'})
            self.assertEqual(Path(frame['file']).name, frame['file'])
            png = (self.folder/frame['file']).read_bytes()
            self.assertTrue(png.startswith(b'\x89PNG\r\n\x1a\n'))
            self.assertEqual(struct.unpack('>IIBB', png[16:26]), (288, 512, 8, 2))
        return report

    def test_roll_shift_ortho_and_cuts(self):
        data = program(2)
        first, second = data['scenes']
        camera = first['shots'][0]['camera'][0]
        camera.update(gateOffset=[.1, -.1], up=[1, 0, 0], orthoHeight=5,
                      position=[0, 0, 105], originalPosition=[0, 0, 5], axis=[0, 0, -1])
        second['shots'][0]['camera'][0].update(gateOffset=[-.15, 0])
        box = second['objects'][0]
        q = math.sqrt(.5)
        box['keys'] = [dict(t=1, position=box['position'], rotation=[q, 0, 0, q]),
                       dict(t=1.5, position=[.1, 0, 0], rotation=[-q, 0, 0, -q])]
        result = self.invoke(data)
        self.assertTrue(result['geometry']['ok'], result)
        self.assertEqual(result['geometry']['score'], 1)
        self.assertEqual([f['t'] for f in result['frames']], [0, .5, 23/24, 1, 1.5, 47/24])
        before = (self.folder/'report.json').read_bytes()
        self.invoke(data, success=False)
        self.assertEqual((self.folder/'report.json').read_bytes(), before)

    def test_bad_frames_and_hidden_jump(self):
        data = program(5)
        a, b, c, d, e = data['scenes']
        a['objects'][0].update(position=[0, 0, 8])  # behind camera
        b['objects'][0].update(visible=False)
        c['objects'][0]['keys'] = [dict(t=2, position=[0, 0, 0]),
                                  dict(t=2.25, position=[0, 0, 0], visible=False),
                                  dict(t=2.375, position=[0, 0, 0])]
        keys = d['shots'][0]['camera']
        keys.append(dict(keys[0], t=3.25))
        keys.append(dict(keys[0], t=3.30, up=[1, 0, 0]))
        e['objects'][0]['keys'] = [dict(t=4, position=[0, 0, 0]),
                                  dict(t=4.04, position=[0, 0, 0], rotation=[0, 1, 0, 0])]
        geometry = self.invoke(data)['geometry']
        self.assertFalse(geometry['ok'])
        self.assertEqual(geometry['score'], 0)
        a, b, c, d, e = geometry['shots']
        for shot in (a, b):
            self.assertEqual(shot['counts']['empty frustum'], 24)
            self.assertIsNone(shot['maxScreenStep'])
            self.assertTrue(any('low contrast' in issue for issue in shot['issues']))
        self.assertEqual(c['counts'], {'empty frustum': 3})
        self.assertEqual(d['counts'], {'camera jump': 1})
        self.assertEqual(e['counts'], {'object jump': 1})

    def test_near_camera_motion_clamped_lens_and_colliding_keys(self):
        data = program(3)
        a, b, c = data['scenes']
        box = a['objects'][0]
        box['size'] = [.05, .1, .05]
        box['keys'] = [dict(t=0, position=[-.08, 0, 4.5]),
                       dict(t=.04, position=[.08, 0, 4.5])]
        # Blender's minimum focal length cannot reproduce this field of view.
        b['shots'][0]['camera'][0]['fov'] = 179
        keys = c['shots'][0]['camera']
        keys.append(dict(keys[0], t=2.01))
        a, b, c = self.invoke(data)['geometry']['shots']
        self.assertEqual(a['counts'], {'projected center jump': 1})
        self.assertGreater(a['maxScreenStep'], .5)
        self.assertIn('camera pose or gate mismatch', b['counts'])
        self.assertIn('multiple keys rounded to one frame', c['counts'])

    def test_reject_invalid_input_before_output(self):
        data = program(1)
        data['scenes'][0]['objects'][0]['rotation'] = [0] * 4
        for invalid in (data, program(13), dict(program(1), duration=121)):
            self.invoke(invalid, success=False)
            self.assertFalse(self.folder.exists())


if __name__ == '__main__':
    unittest.main()
