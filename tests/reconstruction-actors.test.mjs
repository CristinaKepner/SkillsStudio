import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addLocalActors } from '../src/main/reconstruction/actors.mjs';
import { reconstructObservations, validateProgram } from '../src/main/reconstruction/agent.mjs';
import { findTools } from '../src/main/media/tools.mjs';

const ffmpeg = findTools().ffmpeg;
const input = () => reconstructObservations({ width: 160, height: 90, fps: 12,
  shots: [{ start: 0, end: 1 }, { start: 1, end: 2 }, { start: 2, end: 3 }] });

// Exercise the real ffmpeg pipe and child protocol with deterministic normalized
// boxes. CI does not need the optional native ONNX distribution or any faces.
function fixture(t, seconds = 3) {
  const dir = mkdtempSync(join(tmpdir(), 'actors-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'clip.mkv'), worker = join(dir, 'worker.cjs');
  execFileSync(ffmpeg, ['-v', 'error', '-threads', '1', '-f', 'lavfi', '-i',
    'color=gray:s=160x90:r=12:d=' + seconds, '-filter_threads', '1', '-c:v', 'ffv1', '-threads', '1', file]);
  writeFileSync(worker, `
    const fs = require('node:fs');
    const {kind, paths} = JSON.parse(fs.readFileSync(0,'utf8'));
    if (kind !== 'faces' || !paths.every(p => fs.statSync(p).size > 0)) process.exit(1);
    fs.writeFileSync(__filename + '.paths', JSON.stringify(paths));
    const boxes = paths.map((_, i) => i >= 4 && i < 8 ? [] :
      [{x:.4 + (i % 4) * .025, y:.35, w:.1, h:.2}]);
    process.stdout.write(JSON.stringify(boxes));
  `);
  return { file, worker, ffmpeg };
}

function residual(id, t, x) {
  return { id, name: id, source: 'motion-residual', kind: 'box', position: [0, 1, 0],
    size: [.3, .5, .2], imageTrack: [{ t, x, y: .6, w: .1, h: .2 }] };
}

test('adds shot-local tracks, preserves an empty shot and removes only coincident generated boxes', { skip: !ffmpeg }, async t => {
  const p = input(), options = fixture(t);
  p.scenes[0].objects.push(residual('overlap', .5, .5), residual('separate', .5, .94), residual('empty', 1.5, .5));
  const before = structuredClone(p);
  const result = await addLocalActors(p, options);
  assert.deepEqual(p, before);
  assert.equal(validateProgram(result).ok, true);
  assert.deepEqual(result.provenance.actors.shots.map(s => s.tracks.length), [1, 0, 1]);
  assert.deepEqual(result.provenance.actors.shots[0].removed, ['overlap']);
  const objects = result.scenes[0].objects;
  assert.ok(objects.some(o => o.id === 'separate') && objects.some(o => o.id === 'empty'));
  const [a, b] = objects.filter(o => o.kind === 'person');
  assert.notEqual(a.id, b.id);
  assert.equal(a.keys.at(-1).t, 1);
  assert.equal(a.keys.at(-1).visible, false);
  assert.equal(b.keys[0].visible, false);
  assert.equal(b.keys.find(k => k.visible).t, 2);
  assert.ok(a.keys.at(-1).position[0] > a.keys[0].position[0]);
  // In the default level view the first estimated face must reproject to (.45,.45).
  const span = 2 * (5 - a.position[2]) * Math.tan(Math.PI / 8);
  assert.ok(Math.abs(.5 + a.position[0] / (span * 16 / 9) - .45) < 1e-5);
  assert.ok(Math.abs(.5 - (a.position[1] + .75 - 1.6) / span - .45) < 1e-5);
  assert.equal(await addLocalActors(result, options), result);
  const paths = JSON.parse(readFileSync(options.worker + '.paths'));
  assert.equal(paths.length, 12);
  assert.ok(paths.every(p => !existsSync(p)));
});

test('skips provided performers while processing other shots', { skip: !ffmpeg }, async t => {
  const p = input(), options = fixture(t);
  const position = [1, 1, 0];
  const actor = { id: 'given', name: 'Cast', kind: 'person', position, size: [.5, 2, .36],
    keys: [{ t: 0, position, visible: true }, { t: 1, position, visible: false }] };
  p.scenes[0].objects.push(actor);
  const result = await addLocalActors(p, options);
  assert.deepEqual(result.scenes[0].objects.find(o => o.id === actor.id), actor);
  assert.deepEqual(result.provenance.actors.shots.map(s => s.shotId), ['shot-2', 'shot-3']);
  assert.equal(result.provenance.actors.sampledFrames, 8);
});

test('no dependency, oversize clip or worker failure leaves the program untouched', async t => {
  const p = input();
  assert.equal(await addLocalActors(p), p);
  assert.equal(await addLocalActors(p, { file: 'clip', ffmpeg: 'ffmpeg', worker: join(tmpdir(), 'missing-worker.cjs') }), p);
  if (!ffmpeg) return;
  const options = fixture(t);
  const long = reconstructObservations({ shots: [{ start: 0, end: 121 }] });
  assert.equal(await addLocalActors(long, options), long);
  assert.equal(existsSync(options.worker + '.paths'), false);
  writeFileSync(options.worker, 'process.exit(2)');
  assert.equal(await addLocalActors(p, options), p);
});

test('explicit cancellation is propagated during the frame batch', { skip: !ffmpeg }, async t => {
  const p = input(), options = fixture(t);
  const controller = new AbortController();
  await assert.rejects(addLocalActors(p, { ...options, signal: controller.signal, onProgress: ({ progress }) => {
    if (progress > 0) controller.abort();
  } }), { name: 'AbortError' });
  assert.equal(existsSync(options.worker + '.paths'), false);
  await assert.rejects(addLocalActors(p, { signal: controller.signal }), { name: 'AbortError' });
});

test('120 seconds is inclusive and a single batch contains at most 100 images', { skip: !ffmpeg }, async t => {
  const options = fixture(t, 120);
  const p = reconstructObservations({ fps: 12, shots: [{ start: 0, end: 120 }] });
  const result = await addLocalActors(p, options);
  assert.equal(result.provenance.actors.sampledFrames, 100);
  assert.equal(validateProgram(result).ok, true);
});
