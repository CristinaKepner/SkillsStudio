"""Run with python3 -m unittest discover -s scripts/whitebox -p test_assemble.py."""

import unittest

from assemble import append_segment, validate


def sample(prefix, offset=0):
    shot = dict(id=prefix+'c', start=0, end=1, camera=[
        dict(t=0, fov=45, position=[0, 0, 1], target=[0, 0, 0])])
    obj = dict(id=prefix+'o', size=[1, 1, 1], keys=[
        dict(t=.5, position=[0, 0, 0], rotation=[0, 0, 0, 1])])
    return dict(fps=24, width=1280, height=720, duration=1,
                scenes=[dict(id=prefix, objects=[obj], shots=[shot])],
                provenance=dict(sourceStart=offset, frameCount=24, segments=1))


class AssemblyTest(unittest.TestCase):
    def test_absolute_time(self):
        movie = sample('a')
        append_segment(movie, sample('b', 1))
        validate(movie)
        scene = movie['scenes'][1]
        self.assertEqual(scene['shots'][0]['camera'][0]['t'], 1)
        self.assertEqual(scene['objects'][0]['keys'][0]['t'], 1.5)
        self.assertEqual(movie['duration'], 2)

    def test_duplicate_id(self):
        movie = sample('a')
        append_segment(movie, sample('a', 1))
        with self.assertRaisesRegex(ValueError, 'Duplicate ID'):
            validate(movie)

    def test_gap(self):
        with self.assertRaisesRegex(ValueError, 'Nonconsecutive'):
            append_segment(sample('a'), sample('b', 2))

    def test_exclusive_end(self):
        movie = sample('a')
        movie['scenes'][0]['objects'][0]['keys'][0]['t'] = 1
        with self.assertRaisesRegex(ValueError, 'Invalid object key time'):
            validate(movie)
