import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decode } from '../src/main/reconstruction/vision-observations.mjs';
import { fit, backdrop, shiftCamera } from '../src/main/reconstruction/vision-fit.mjs';
import { centerPortrait } from '../src/main/reconstruction/framing.mjs';
import { lift } from '../src/main/reconstruction/geometry.mjs';

const camera = { t: 0, position: [0, 1.6, 5], target: [0, 1.6, 0], fov: 45 };
function frames(n, lens = camera, auto = true) {
  const shot = { start: 0, end: 3, camera: [lens] };
  return Array.from({ length: n }, (_, i) => ({ f: i + 1, t: i + .5, main: i === Math.floor(n / 2), index: 0, shot, auto }));
}
const row = (f, items) => ({ f, items });
const person = { id: 1, type: 'actor', box_2d: [120, 200, 950, 400], c: .95, crop: 'full', layer: 'mid' };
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
    const actor = { ...person, action: 'sit', crop: 'waist', facing: 'left', box_2d: [120, 240, 1000, 650] };
    const result = run([row(1, [actor]), row(2, [actor])], samples);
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

test('a clipped seated profile is centred on the visible torso without moving the floor or the lens', () => {
  const subject = {
    pose: 'sit', item: { type: 'actor', box: [.25, .08, .75, 1] }, extent: { crop: 'waist' },
    position: [0, .625, 4.1], size: [.55, 1.25, .78], camera: { ...camera, position: [0, 1, 5], target: [0, 1, 0] },
    depth: .9, rotation: [0, -Math.SQRT1_2, 0, Math.SQRT1_2],
  };
  centerPortrait(subject, 16 / 9);
  assert.ok(subject.position[0] < -.05 && subject.position[0] >= -.4);
  assert.deepEqual(subject.position.slice(1), [.625, 4.1]);
  const mirrored = { ...subject, position: [0, .625, 4.1], rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2] };
  centerPortrait(mirrored, 16 / 9);
  assert.ok(Math.abs(mirrored.position[0] + subject.position[0]) < .02);
});

test('normalizes Gemini ordering and optional types, strips unknown text, recovers completed rows', () => {
  const samples = frames(3);
  const prior = { id: '1', bbox: ['0.2', '.12', .4, .95], confidence: 90 };
  const reply = JSON.stringify({ frames: [row(1, [prior]), row(2, [{ ...person, private: 'ignored' },
    { ...person, id: 3 }, { ...person, id: 4, box_2d: [12, 1234, 69, 1000] }]), row(3, [person])] });
  const result = decode(reply.slice(0, -20), samples, new Map());
  assert.equal(result.observations.length, 2);
  assert.deepEqual(result.observations[1].items[0].box, [.2, .12, .4, .95]);
  assert.deepEqual(result.observations[0].items[0].box, result.observations[1].items[0].box);
  assert.equal(result.observations[1].items.length, 1);
  assert.equal(result.observations[0].items[0].confidence, .9);
  assert.equal(result.observations[0].items[0].type, 'actor');
  assert.doesNotMatch(JSON.stringify(result), /ignored/);
  assert.deepEqual(result.issues.map(i => i.code), ['invalid-box', 'missing-frame-or-excess-items']);
});

test('a cropped head retains a body below the frame, with a grounded automatic camera', () => {
  const full = run([row(1, [person])]);
  const closeup = run([row(1, [{ ...person, crop: 'head' }])]);
  const a = point(closeup, 1), b = point(full, 1);
  assert.ok(a.depth < b.depth * .2);
  assert.ok(a.y > 1);
  close(a.position[1], a.size[1] / 2);
  close(b.position[1], b.size[1] / 2);
  close(a.error, 0);
  close(b.error, 0);
  assert.ok(a.camera.position[1] > b.camera.position[1]);
});

test('uses the actual shifted orthographic camera and maps local +Z to screen-right', () => {
  const lens = { ...camera, target: [-5, 1.6, 5], orthoHeight: 3, gateOffset: [.2, -.1] };
  const result = run([row(1, [{ ...person, facing: 'right', action: 'jump' }])], frames(1, lens, false));
  const p = point(result, 1);
  assert.deepEqual(p.position, lift(lens, 16/9, .3, .535, 5));
  close(Math.abs(p.rotation[1]), 1);
  assert.equal(result.offsets.size, 0);
});

test('resolves sitting, handheld support and occlusion order against the background', () => {
  const result = run([row(1, [
    { ...person, action: 'sit', on: 2, facing: 'left' },
    { id: 2, type: 'chair', layer: 'mid', box_2d: [600, 310, 900, 390] },
    { id: 3, type: 'phone', on: 1, box_2d: [510, 200, 570, 230] },
    { id: 4, type: 'wall', layer: 'back', box_2d: [0, 0, 850, 980] },
    { id: 5, type: 'window', layer: 'back', box_2d: [300, 450, 400, 900] },
    { id: 6, type: 'table', layer: 'near', box_2d: [550, 0, 1000, 700] },
    { id: 7, type: 'rug', box_2d: [570, 50, 980, 930] },
  ])]);
  const p = point(result, 1), chair = point(result, 2);
  assert.equal(p.pose, 'sit');
  assert.ok(p.size[1] < 1.4);
  assert.deepEqual(chair.rotation, p.rotation);
  close(chair.position[0], p.position[0] + .175);
  for (const id of [1, 2, 6, 7]) close(point(result, id).position[1], point(result, id).size[1] / 2);
  assert.ok(point(result, 3).depth < p.depth);
  assert.ok(point(result, 6).depth < p.depth);
  assert.ok(p.depth < chair.depth && chair.depth < point(result, 5).depth);
  assert.ok(point(result, 5).depth < point(result, 4).depth);
});

test('reconnects drift to the main frame, while keeping two nearby actors distinct', () => {
  const second = { ...person, id: 7, box_2d: [120, 260, 970, 490] };
  const result = run([row(1, [{ ...person, id: 3 }, second]), row(2, [{ ...person, action: 'sit' }, second]),
    row(3, [{ ...person, id: 5 }, second])]);
  assert.equal(result.tracks.size, 2);
  assert.equal(result.tracks.get('0/1').length, 3);
  assert.equal(point(result, 1).pose, 'sit');
});

test('uses full animal dimensions and sustains grounded side-facing pets', () => {
  const result = run([row(1, [
    { id: 1, type: 'dog', box_2d: [400, 200, 790, 550], action: 'sit', facing: 'left' },
    { id: 2, type: 'cat', box_2d: [570, 650, 800, 860], action: 'lie', facing: 'right' },
  ])]);
  assert.deepEqual(point(result, 1).size, [.32, .72, .7875]);
  assert.deepEqual(point(result, 2).size, [.2, .216, .68]);
  assert.ok(point(result, 1).rotation[1] < 0 && point(result, 2).rotation[1] > 0);
});

test('wide waist crops use shoulder scale and retain foot contact alongside distant vehicles', () => {
  const result = run([row(1, [
    { ...person, box_2d: [150, 0, 950, 480], crop: 'waist' },
    { id: 2, type: 'vehicle', layer: 'far', box_2d: [350, 620, 620, 980] },
  ])]);
  const actor = point(result, 1), vehicle = point(result, 2);
  assert.ok(actor.depth < 1 && vehicle.depth > actor.depth + 1);
  close(actor.position[1], actor.size[1] / 2);
  close(vehicle.position[1], vehicle.size[1] / 2);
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
