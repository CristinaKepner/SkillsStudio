import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LabStore } from '../src/main/lab/store.mjs';
import { produce, estimate } from '../src/main/lab/produce.mjs';

const python = process.env.SKILLSSTUDIO_AUDIO_PYTHON || path.resolve('runtime/remotion/audio/.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const ff = (...args) => execFileSync('ffmpeg', ['-v', 'error', ...args]);
const videoHash = file => ff('-i', file, '-map', '0:v', '-c', 'copy', '-f', 'hash', '-').toString();

test('soundtrack requires a current cut and a separate billing estimate', async () => {
  const project = { plan: { director: { forbidVideoModel: true }, shots: [] }, assets: { clips: {} } };
  assert.equal(estimate(project, 'soundtrack').soundtrack, true);
  assert.equal(estimate(project, 'soundtrack').cost, null);
  await assert.rejects(produce({ project }, 'soundtrack'), /剪辑合成/);
  project.assets.final = { file: 'old.mp4', timeline: { segs: [{ n: 1, file: 'changed.mp4' }] } };
  await assert.rejects(produce({ project }, 'soundtrack'), /剪辑合成/);
});

test('a conflicting first-use pack stops before authoring and keeps the cut intact', { skip: !fs.existsSync(python) && 'Install the optional Remotion audio runtime' }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lab sound packs '));
  const oldEnv = process.env;
  process.env = { ...oldEnv, SKILLSSTUDIO_AUDIO_LIBRARY: root, SKILLSSTUDIO_AUDIO_DOWNLOAD: '1' };
  t.after(() => { process.env = oldEnv; fs.rmSync(root, { recursive: true, force: true }); });
  const store = new LabStore(root);
  const project = store.create();
  project.plan = { director: {}, shots: [] };
  project.assets.final = { file: store.rel(project.id, 'cut.mp4') };
  fs.writeFileSync(store.abs(project.assets.final.file), 'original');
  store.save(project);
  fs.mkdirSync(path.join(root, 'instruments'));
  const bank = path.join(root, 'instruments/GeneralUser-GS.sf2');
  fs.writeFileSync(bank, 'custom');
  const events = [];
  const authorScore = t.mock.fn();
  assert.equal(estimate(project, 'soundtrack').autoDownloadSounds, true);
  await assert.rejects(produce({ store, project, ffmpeg: 'ffmpeg', emit: e => events.push(e), authorScore }, 'soundtrack'), /Refusing to overwrite/);
  assert.equal(authorScore.mock.callCount(), 0);
  assert.equal(events.at(-1).status, 'failed');
  assert.equal(fs.readFileSync(bank, 'utf8'), 'custom');
  assert.equal(fs.readFileSync(store.abs(store.get(project.id).assets.final.file), 'utf8'), 'original');
});

test('score a locked cut, then revise from the original, without a video model', { skip: !fs.existsSync(python) && 'Install the optional Remotion audio runtime' }, async t => {
  for (const name of ['AUDIO_REVIEW_URL', 'AUDIO_REVIEW_KEY', 'AUDIO_REVIEW_MODEL', 'AUDIO_OCR', 'ALLOW_SFX']) delete process.env[`SKILLSSTUDIO_${name}`];
  process.env.SKILLSSTUDIO_AUDIO_DOWNLOAD = '0';
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lab score '));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const store = new LabStore(root);
  const project = store.create();
  project.plan = { director: { forbidVideoModel: true }, shots: [{ n: 1, seconds: 2, executor: 'remotion' }] };
  const base = store.rel(project.id, 'silent.mp4');
  ff('-f', 'lavfi', '-i', 'color=black:s=320x180:r=24:d=1', '-f', 'lavfi', '-i', 'color=white:s=320x180:r=24:d=1', '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0', '-c:v', 'libx264', store.abs(base));
  project.assets.final = { file: base, timeline: { total: 2, shots: [{ n: 1, start: 0, end: 2 }] } };
  store.save(project);
  const ctx = { store, project, ffmpeg: 'ffmpeg', emit() {}, save: p => store.save(p),
    async authorScore({ cwd }, prompt, name) {
      assert.match(prompt, /1000/);
      fs.writeFileSync(path.join(cwd, name), JSON.stringify({ tracks: [
        { id: 'bgm', instrument: 'sub', notes: [[0, 48, 1900, 50]], automation: { gain_db: [[0, -12], [1.8, -24]] } },
        { id: 'sfx', instrument: 'fm', notes: [[0, 80, 4, 110]], envelope_ms: [1, 5], peak_sec: 1 }
      ], silence: [[1.5, 1.7]], sidechain: [['sfx', 'bgm', -3]] }));
    } };
  assert.equal(estimate(project, 'soundtrack').videoSeconds, 0);
  for (let i = 0; i < 2; i++) {
    await produce(ctx, 'soundtrack');
    const final = store.get(project.id).assets.final;
    assert.equal(final.soundtrack.base, base);
    assert.equal(videoHash(store.abs(final.file)), videoHash(store.abs(base)));
    const pcm = ff('-i', store.abs(final.file), '-map', '0:a', '-ac', '1', '-ar', '48000', '-f', 'f32le', '-');
    const samples = Float32Array.from(new Float32Array(pcm.buffer, pcm.byteOffset, pcm.length / 4), Math.abs);
    assert.ok(Math.abs(samples.indexOf(samples.reduce((x, y) => Math.max(x, y))) - 48000) < 480);
    assert.ok(samples.slice(75000, 80000).every(x => x < 0.0001));
    const read = key => JSON.parse(fs.readFileSync(store.abs(final.soundtrack[key])));
    assert.deepEqual(read('cues').cuts_ms, [1000]);
    assert.equal(read('cues').frames.length, 48);
    const report = read('report');
    assert.equal(report.clipped_samples, 0);
    assert.ok(report.encoded.true_peak_db <= -1, JSON.stringify(report));
    const audioHash = file => ff('-i', store.abs(file), '-map', '0:a:0', '-c', 'copy', '-f', 'hash', '-').toString();
    assert.equal(audioHash(final.file), audioHash(final.soundtrack.preview));
    assert.ok(Math.abs(read('report').sync[0].error_ms) < 10);
    assert.notEqual(videoHash(store.abs(final.soundtrack.preview)), videoHash(store.abs(base)));
  }
});
