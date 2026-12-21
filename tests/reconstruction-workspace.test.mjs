import test from 'node:test';
import assert from 'node:assert/strict';
import { edit_scene, optimize_params, search_asset, verify_4d } from '../src/main/reconstruction/workspace.mjs';

function input() {
  const shot = (id, start, end) => ({ id, name: id, start, end,
    camera: [{ t: start, position: [0, 0, 5], target: [0, 0, 0], fov: 90 }] });
  return { version: 1, title: 'Demo', fps: 24, width: 640, height: 320, duration: 4,
    scenes: [{ id: 's', name: 'Set', shots: [shot('a', 0, 2), shot('b', 2, 4)], objects: [
      { id: 'p', name: 'Ball', kind: 'sphere', position: [0, 0, 0], size: [.4, .4, .4], color: '#eeeeee' },
      { id: 'q', name: 'Wall', kind: 'box', position: [0, 0, -2], size: [4, 2, .1] },
    ] }] };
}

const mark = { shotId: 'a', objectId: 'p', t: 1, x: .55, y: .45 };

test('asset lookup filters on category, name and geometry without exposing mutable templates', () => {
  const [chair] = search_asset({ query: 'furniture 椅子' });
  assert.equal(chair.id, 'chair');
  chair.size[0] = 100;
  assert.ok(search_asset({ query: 'CHAIR' })[0].size[0] < 1);
  assert.ok(search_asset({ query: 'architecture box' }).some(a => a.id === 'wall'));
  assert.deepEqual(search_asset({ query: 'not-an-asset' }), []);
});

test('typed atomic updates create a prop and edit transform and camera tracks', () => {
  const p = input();
  const { program, report } = edit_scene(p, { edits: [
    { op: 'add', sceneId: 's', assetId: 'chair', objectId: 'seat' },
    { op: 'update', objectId: 'seat', patch: { color: '#113366' } },
    { op: 'key', objectId: 'seat', t: 2, patch: { position: [1, .45, 0] } },
    { op: 'key', objectId: 'seat', t: 1, patch: { position: [0, .45, 0] } },
    { op: 'camera', shotId: 'a', t: 1, patch: { fov: 40 } },
    { op: 'camera', shotId: 'a', t: 1, patch: { target: [0, 1, 0] } },
  ] });
  assert.equal(report.applied, 6);
  const seat = program.scenes[0].objects.at(-1);
  assert.equal(seat.color, '#113366');
  assert.deepEqual(seat.keys.map(k => k.t), [1, 2]);
  assert.deepEqual(program.scenes[0].shots[0].camera.map(k => k.fov), [90, 40]);
  assert.equal(verify_4d(program).ok, true);
  assert.deepEqual(p, input());
});

test('an invalid later operation rejects the batch, including prototype and code fields', () => {
  const p = input();
  const ok = { op: 'update', objectId: 'p', patch: { name: 'Changed' } };
  for (const patch of [JSON.parse('{"__proto__":{"polluted":true}}'), { constructor: {} }, { script: 'run()' },
    { url: 'file' }, { position: [0, 1, {}] }, { size: [1, -1, 2] }, { rotation: [0, 0, 0, 0] }]) {
    assert.throws(() => edit_scene(p, { edits: [ok, { ...ok, patch }] }));
  }
  assert.throws(() => edit_scene(p, { edits: [{ op: 'add', sceneId: 's', assetId: 'table', objectId: 'p' }] }));
  assert.throws(() => edit_scene(p, { edits: [{ op: 'camera', shotId: 'a', t: 3, patch: { fov: 45 } }] }));
  assert.deepEqual(p, input());
  assert.equal({}.polluted, undefined);
});

test('verification separates structural issues from within-shot jumps and ignores cuts', () => {
  const p = input();
  p.scenes[0].objects[0].keys = [
    { t: 1.8, position: [0, 1, 0] }, { t: 1.9, position: [4, 1, 0], size: [4, 4, 4] },
    { t: 2, position: [100, 1, 0] },
  ];
  const report = verify_4d(p);
  assert.equal(report.ok, true);
  assert.deepEqual(report.warnings.map(w => w.code), ['teleport', 'scale-jump']);
  p.scenes[0].shots[1].start = 2.1;
  assert.equal(verify_4d(p).ok, false);
  assert.ok(verify_4d(null).issues.length);
});

test('bounded fitting reduces actual centre error and leaves unrelated edits intact', () => {
  const p = input();
  p.scenes[0].objects[0].keys = [{ t: 0, position: [0, 0, 0] }, { t: 3, position: [0, 0, 0], visible: false }];
  const original = structuredClone(p);
  const opts = { observations: [mark], maxStep: .25 };
  const { program, report } = optimize_params(p, opts);
  assert.deepEqual(p, original);
  assert.deepEqual(program.scenes[0].objects[1], original.scenes[0].objects[1]);
  assert.deepEqual(program.scenes[0].shots, original.scenes[0].shots);
  const keys = program.scenes[0].objects[0].keys;
  assert.deepEqual(keys.at(-1), original.scenes[0].objects[0].keys.at(-1));
  const [x, y, z] = keys.find(k => k.t === mark.t).position;
  assert.equal(z, 0);
  assert.ok(Math.abs(Math.hypot(x, y) - .25) < 1e-6);
  assert.ok(report.after < report.before);
  assert.ok(Math.abs(Math.hypot(.5 + x / 20 - mark.x, .5 - y / 10 - mark.y) - report.after) < 1e-6);
  assert.deepEqual(optimize_params(p, opts), { program, report });
  assert.ok(optimize_params(p, { ...opts, maxStep: 2 }).report.after < 1e-6);
});

test('observations must be unique, in frame, in shot and in the same scene', () => {
  const p = input();
  for (const change of [{ x: -1 }, { y: 1.1 }, { t: 2 }, { shotId: 'b' }, { objectId: 'unknown' }, { exec: true }]) {
    assert.throws(() => optimize_params(p, { observations: [{ ...mark, ...change }] }));
  }
  assert.throws(() => optimize_params(p, { observations: [mark, mark] }));
  assert.throws(() => optimize_params(p, { observations: [mark], maxStep: 30 }));
});

test('an aligned observation is pinned even next to an edited key', () => {
  const aligned = { ...mark, t: .9, x: .5, y: .5 };
  const { program, report } = optimize_params(input(), { observations: [aligned, mark] });
  const keys = program.scenes[0].objects[0].keys;
  assert.deepEqual(keys.find(k => k.t === .9).position, [0, 0, 0]);
  assert.notDeepEqual(keys.find(k => k.t === 1).position, [0, 0, 0]);
  assert.ok(report.trace.every(r => r.history.every((v, i) => !i || v < r.history[i - 1])));
  assert.ok(report.after < report.before);
  assert.equal(verify_4d(program).ok, true);
});
