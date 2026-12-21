import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findTools } from '../src/main/media/tools.mjs';
import { reconstructVideo, reconstructObservations, validateProgram } from '../src/main/reconstruction/agent.mjs';

const pose = { position: [3, 2, 4], target: [1, 2, 0], fov: 38 };
const program = {
  version: 1, title: 'Track', duration: 3, width: 640, height: 360, fps: 25,
  scenes: [{ id: 'A', name: 'Room', shots: [
    { id: 'B', name: 'One', start: 0, end: 2, camera: [{ t: 0, ...pose }] },
    { id: 'C', name: 'Two', start: 2, end: 3, camera: [{ t: 2.3, ...pose, up: [1, 0, 0] }] },
  ], objects: [{ id: 'D', name: 'Prop', kind: 'sphere', position: [0, 1, 0], size: [2, 2, 2],
    keys: [{ t: 1, position: [0, 2, 0] }, { t: 2, position: [1, 2, 0], visible: false }] }] }],
};

test('v1 shots, transforms, absolute times and object visibility survive JSON import', () => {
  const input = structuredClone(program);
  const result = reconstructObservations(input);
  assert.deepEqual(input, program);
  assert.deepEqual(result.scenes[0].shots, program.scenes[0].shots);
  assert.deepEqual(result.scenes[0].objects[0].keys, program.scenes[0].objects[0].keys);
  assert.equal(validateProgram(JSON.parse(JSON.stringify(result))).ok, true);
  assert.equal(result.provenance.repairs.length, 0);
});

test('DirectorX microseconds and explicit foot pivots are converted once', () => {
  const result = reconstructObservations({ source: { durationUs: 3000000, fps: 30, width: 1024, height: 576 }, shots: [
    { startUs: 0, endUs: 2000000, people: [] },
    { startUs: 2000000, endUs: 3000000, cameraKeys: [{ timeUs: 2500000, ...pose }],
      actors: [{ name: 'Observed', whiteModel: { samples: [
        { timeUs: 2100000, root: { position: [1, 0, 0] } },
        { timeUs: 2700000, root: { position: [2, 0, 0] } },
      ] } }] },
  ] });
  assert.deepEqual(result.scenes[0].shots[1].camera, [{ t: 2.5, ...pose }]);
  const people = result.scenes[0].objects.filter(o => o.kind === 'person');
  assert.equal(people.length, 1);
  const actor = people[0];
  assert.equal(actor.keys[0].visible, false);
  assert.deepEqual(actor.keys[1].position, [1, actor.size[1] / 2, 0]);
  assert.deepEqual(actor.keys[2].position, [2, actor.size[1] / 2, 0]);
});

test('one-based inclusive frame ranges become contiguous half-open seconds', () => {
  const result = reconstructObservations({ fps: 24, shots: [
    { local_in_1based: 1, local_out_1based: 18, camera: 'Wide' },
    { local_in_1based: 19, local_out_1based: 48, camera: 'Close' },
  ] });
  assert.deepEqual(result.scenes[0].shots.map(s => [s.start, s.end, s.name]), [[0, .75, 'Wide'], [.75, 2, 'Close']]);
});

test('malformed JSON values return validation issues and cannot pass as a program', () => {
  for (const value of [null, 1, [], 'data', {}, { scenes: [null] }, { scenes: {} },
    { ...program, scenes: [{ shots: [null], objects: [1, false, {}] }] }]) {
    assert.equal(validateProgram(value).ok, false);
  }
  for (const edit of [
    s => { s.shots = {}; }, s => { s.objects = 2; }, s => { s.shots[1].start = 1; },
    s => { s.shots[0].camera[0].target = pose.position; }, s => { s.objects[0].size[0] = 0; },
    s => { s.shots[1].camera[0].t = 1; }, s => { s.objects[0].id = s.id; },
    s => { s.objects[0].keys = false; }, s => { s.shots[0].camera = [null]; },
    s => { s.objects[0].position[0] = Infinity; }, s => { s.objects[0].color = { toString: 0 }; },
  ]) {
    const bad = structuredClone(program);
    edit(bad.scenes[0]);
    assert.equal(validateProgram(bad).ok, false);
  }
});

test('repairs have before/after evidence and invalid geometry is rejected', () => {
  const bad = structuredClone(program);
  bad.scenes[0].objects[0].rotation = [0, 0, 0, 2];
  bad.scenes[0].shots[0].camera[0].fov = 190;
  const out = reconstructObservations(bad);
  assert.deepEqual(out.provenance.repairs.map(r => r.field), ['rotation', 'fov']);
  assert.deepEqual(out.provenance.repairs[0].after, [0, 0, 0, 1]);
  assert.equal(validateProgram(out).ok, true);
  bad.scenes[0].objects[0].size[0] = -1;
  assert.throws(() => reconstructObservations(bad), /invalid size/);
  assert.throws(() => reconstructObservations({ shots: [{ start: 1, end: 2 }] }), /Discontinuous/);
});

function scratch(t) {
  const dir = mkdtempSync(join(tmpdir(), 'reconstruction-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('CLI imports storyboard JSON and writes a separate report', t => {
  const dir = scratch(t), input = join(dir, 'shots.json'), output = join(dir, 'program.json'), report = join(dir, 'trace.json');
  const cli = fileURLToPath(new URL('../scripts/reconstruct.mjs', import.meta.url));
  writeFileSync(input, JSON.stringify({ caption_v3: { shots: [{ start_time: 0, end_time: 1, description: 'A' }] } }));
  execFileSync(process.execPath, [cli, input, '-o', output, '--report', report]);
  const result = JSON.parse(readFileSync(output));
  assert.equal(result.scenes[0].shots[0].description, 'A');
  assert.deepEqual(result.provenance, JSON.parse(readFileSync(report)));
});

const ffmpeg = findTools().ffmpeg;

// Lossless test clip: texture moves right, then a bright rectangle crosses a
// dark background, then a hard cut to uniform white. No external fixtures.
function synthetic(t) {
  const file = join(scratch(t), 'motion.mkv');
  const frames = Buffer.alloc(128 * 80 * 48);
  for (let i = 0; i < 48; i++) for (let y = 0; y < 80; y++) for (let x = 0; x < 128; x++) {
    const u = x - i * 2;
    const value = i < 12 ? 125 + 28 * Math.sin(u * .3 + y * .2) + 30 * Math.sin(y * .8 - u * .15)
      : i < 36 ? (x >= i * 3 - 28 && x < i * 3 - 8 && y >= 22 && y < 58 ? 215 : 12) : 240;
    frames[(i * 80 + y) * 128 + x] = value;
  }
  execFileSync(ffmpeg, ['-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', '128x80',
    '-r', '12', '-i', 'pipe:0', '-filter_threads', '1', '-c:v', 'ffv1', '-threads', '1', file], { input: frames });
  return file;
}

test('measured cuts, global flow, independent foreground and missing evidence', { skip: !ffmpeg }, async t => {
  const progress = [];
  const out = await reconstructVideo(synthetic(t), { ffmpeg, onProgress: p => progress.push(p) });
  const shots = out.scenes.flatMap(s => s.shots);
  assert.deepEqual(shots.map(s => s.start), [0, 1, 3]);
  assert.ok(out.scenes.length >= 2);
  assert.equal(out.duration, 4);
  assert.ok(shots[0].camera.at(-1).position[0] < -.4);
  const [a, , c] = out.provenance.trace;
  assert.ok(a.flowError.matches > 0 && a.flowError.fittedPx < a.flowError.fixedViewPx);
  assert.ok(a.heldOut.count > 0 && a.heldOut.programPx < a.heldOut.fixedViewPx);
  assert.equal(c.flowError.fittedPx, null);
  assert.equal(c.heldOut.programPx, null);
  const objects = out.scenes.flatMap(s => s.objects);
  assert.equal(objects.some(o => o.kind === 'person'), false);
  assert.ok(objects.some(o => o.source === 'motion-residual' && o.imageTrack.at(-1).x - o.imageTrack[0].x > .2));
  assert.ok(objects.filter(o => o.source === 'motion-residual').every(o =>
    o.keys.every(k => k.position[1] >= k.size[1] / 2)));
  assert.ok(progress.every((p, i) => !i || p.progress >= progress[i - 1].progress));
  assert.deepEqual(progress.at(-1), { stage: 'done', progress: 1 });
  assert.equal(validateProgram(out).ok, true);
});

test('video respects supplied boundaries and camera keys, supports cancellation', { skip: !ffmpeg }, async t => {
  const file = synthetic(t);
  const camera = [{ t: .5, ...pose }, { t: 1.8, ...pose, fov: 51 }];
  const result = await reconstructVideo(file, { ffmpeg, observations: { shots: [
    { start: 0, end: 2, camera }, { start: 2, end: 4 },
  ] } });
  assert.deepEqual(result.scenes[0].shots[0].camera, camera);
  assert.equal(result.scenes[0].shots[1].start, 2);
  assert.equal(result.provenance.trace[0].camera, 'provided');
  const ctrl = new AbortController();
  await assert.rejects(reconstructVideo(file, { ffmpeg, signal: ctrl.signal,
    onProgress: p => { if (p.stage === 'analyze') ctrl.abort(); } }), { name: 'AbortError' });
});
