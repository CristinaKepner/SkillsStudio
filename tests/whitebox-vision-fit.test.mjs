import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decode } from '../src/main/reconstruction/vision-observations.mjs';
import { fit, backdrop, shiftCamera } from '../src/main/reconstruction/vision-fit.mjs';
import { lift } from '../src/main/reconstruction/geometry.mjs';

const camera = { t: 0, position: [0, 1.6, 5], target: [0, 1.6, 0], fov: 45 };
function frames(n, lens = camera, auto = true) {
  const shot = { start: 0, end: 3, camera: [lens] };
  return Array.from({ length: n }, (_, i) => ({ f: i + 1, t: i + .5, main: i === Math.floor(n / 2), index: 0, shot, auto }));
}
const row = (f, items) => ({ f, items });
const fixture = { id: 1, type: 'chair', box_2d: [120, 200, 950, 400], c: .95, layer: 'mid' };
const run = (rows, samples = frames(rows.length)) =>
  fit(decode(JSON.stringify({ frames: rows }), samples, new Map()), 16 / 9);
const point = (result, id) => result.tracks.get('0/' + id)[0];
const close = (a, b) => assert.ok(Math.abs(a - b) < .00001, a + ' != ' + b);

test('flow travel is calibrated at the foreground depth without altering supplied camera tracks', () => {
  for (const auto of [false, true]) {
    const samples = frames(2, camera, auto);
    const shot = samples[0].shot;
    shot.camera.push({ ...camera, t: 2, position: [1, 1.6, 5], target: [1, 1.6, 0] });
    const original = structuredClone(shot.camera);
    const result = run([row(1, [fixture]), row(2, [fixture])], samples);
    assert.deepEqual(shot.camera, original);
    if (!auto) {
      assert.equal(result.offsets.size, 0);
      continue;
    }
    const track = shot.camera.map(k => shiftCamera(k, result.offsets.get(shot)));
    const end = track[1];
    close(end.position[0], point(result, 1).depth / 5);
    close(end.position[0], end.target[0]);
    assert.equal(end.fov, camera.fov);
  }
});

test('filters people and proxies before type inference, reference reuse and geometry', () => {
  const box = [.3, .1, .7, .9];
  const rows = [row(1, [{ id: 1, box }, { id: 2, type: 'table', box, on: 1 }]),
    { f: 2, location: '7', items: [
      { id: 1, type: 'person', box }, { id: 3, type: 'prop', box },
      { id: 4, type: 'human', box }, { id: 5, type: 'actor', box },
      { id: 6, type: 'set', box, pose: 'sit' }, { id: 7, type: 'chair', crop: 'head', box },
      { id: 8, type: 'prop', name: 'private-name', box },
      { id: 9, type: 'phone', box: [.4, .4, .5, .5], on: 1 },
      { id: 10, type: 'face', box }, { id: 11, type: 'dog', box },
    ] }, { f: 3, location: 8, items: [{ id: 1, type: 'table', box }, { id: 3, box }] }];
  const result = decode(JSON.stringify(rows), frames(3), new Map([[1, 'chair'], [20, 'actor']]));
  assert.deepEqual([...result.known], [[2, 'table'], [9, 'phone']]);
  assert.deepEqual(result.observations.map(o => o.location), [undefined, 7, undefined]);
  assert.deepEqual(result.observations.map(o => o.items.map(i => i.id)), [[2], [9], []]);
  assert.doesNotMatch(JSON.stringify(result), /private-name|"on"|pose|crop|actor/);
});

test('normalizes Gemini ordering and optional types, strips unknown text, recovers completed rows', () => {
  const samples = frames(3);
  const prior = { id: '1', bbox: ['0.2', '.12', .4, .95], confidence: 90 };
  const reply = JSON.stringify({ frames: [row(1, [prior]), { ...row(2, [fixture,
    { ...fixture, id: 3 }, { ...fixture, id: 4, box_2d: [12, 1234, 69, 1000] }]), note: 'ignored' }, row(3, [fixture])] });
  const result = decode(reply.slice(0, -20), samples, new Map());
  assert.equal(result.observations.length, 2);
  assert.deepEqual(result.observations[1].items[0].box, [.2, .12, .4, .95]);
  assert.deepEqual(result.observations[0].items[0].box, result.observations[1].items[0].box);
  assert.equal(result.observations[1].items.length, 1);
  assert.equal(result.observations[0].items[0].confidence, .9);
  assert.equal(result.observations[0].items[0].type, 'chair');
  assert.doesNotMatch(JSON.stringify(result), /ignored/);
  assert.deepEqual(result.issues.map(i => i.code), ['invalid-box', 'missing-frame-or-excess-items']);
});

test('uses the actual shifted orthographic camera without adjusting it', () => {
  const lens = { ...camera, target: [-5, 1.6, 5], orthoHeight: 3, gateOffset: [.2, -.1] };
  const result = run([row(1, [{ ...fixture, type: 'phone', layer: undefined }])], frames(1, lens, false));
  const p = point(result, 1);
  assert.deepEqual(p.position, lift(lens, 16/9, .3, .535, 5));
  close(Math.abs(p.rotation[1]), Math.SQRT1_2);
  assert.equal(result.offsets.size, 0);
});

test('places supported props and orders furnishings in front of the background', () => {
  const result = run([row(1, [
    { id: 1, type: 'table', layer: 'mid', box_2d: [550, 0, 900, 700] },
    { id: 3, type: 'cup', on: 1, box_2d: [510, 200, 570, 230] },
    { id: 4, type: 'wall', layer: 'back', box_2d: [0, 0, 850, 980] },
    { id: 5, type: 'window', layer: 'back', box_2d: [300, 450, 400, 900] },
    { id: 7, type: 'rug', box_2d: [570, 50, 980, 930] },
  ])]);
  const table = point(result, 1), cup = point(result, 3);
  close(table.position[1], table.size[1] / 2);
  close(cup.position[1] - cup.size[1] / 2, table.size[1]);
  assert.ok(table.depth < point(result, 5).depth);
  assert.ok(point(result, 5).depth < point(result, 4).depth);
});

test('reconnects drift to the main frame while keeping two nearby chairs distinct', () => {
  const second = { ...fixture, id: 7, box_2d: [120, 260, 970, 490] };
  const result = run([row(1, [{ ...fixture, id: 3 }, second]), row(2, [fixture, second]),
    row(3, [{ ...fixture, id: 5 }, second])]);
  assert.equal(result.tracks.size, 2);
  assert.equal(result.tracks.get('0/1').length, 3);
});

test('a supported interior can gain a rear wall while exteriors and measured walls are untouched', () => {
  const shot = frames(1)[0].shot;
  const shelf = { role: 'shelf', size: [2, 2, .5], position: [1, 1, -2] };
  const wall = backdrop(shot, [shelf], 16/9, 'rear', 0);
  assert.equal(wall.inferred, true);
  assert.ok(wall.position[2] < -2.25);
  assert.equal(backdrop(shot, [shelf, wall], 16/9, 'dup', 0), undefined);
  assert.equal(backdrop(shot, [shelf, { role: 'tree' }], 16/9, 'outdoor', 0), undefined);
});

test('floor constraints on a repeated visible fixture alone do not cause a paid repair', () => {
  const bookcase = { id: 6, type: 'bookcase', layer: 'back', box_2d: [0, 100, 280, 400] };
  const result = run([row(1, [bookcase]), row(2, [bookcase]), row(3, [bookcase])]);
  assert.ok(result.meanError > .12);
  assert.deepEqual(result.issues, []);
});

test('overhead cabinets stay above the counter and match the observed image height', () => {
  const cabinet = { id: 6, type: 'cabinet', layer: 'back', box_2d: [0, 100, 280, 400] };
  const result = run([row(1, [cabinet]), row(2, [cabinet]), row(3, [cabinet])]);
  const item = point(result, 6);
  assert.ok(item.position[1] - item.size[1] / 2 > 1);
  assert.ok(result.meanError < .01);
  assert.deepEqual(result.issues, []);
});
