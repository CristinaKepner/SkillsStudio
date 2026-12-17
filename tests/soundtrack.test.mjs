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

test('Director music revisions keep the locked picture and follow backend settings without a manual prompt', async t => {
  const { registerLab } = await import('../src/main/lab/ipc.mjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'director-music-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const store = new LabStore(root);
  const p = store.create({ brief: 'Orbit' });
  const shot = { n: 1, seconds: 4, what: 'Mars', dialogue: 'Mars', sfx: '', music_cue: 'hold' };
  p.plan = { director: { music: { brief: 'piano' } }, shots: [shot] };
  p.assets.clips[1] = { file: 'clip.mp4' };
  p.assets.final = { file: 'locked.mp4' };
  store.save(p);
  const next = { director: { music: { brief: 'strings', bpm: 96, arc: 'rise' } }, shots: [{ ...shot, music_cue: 'swell' }] };
  const api = {};
  const values = { workspace: root, model: 'test', musicBackend: 'code2anything' };
  registerLab({ handle: (key, fn) => { api[key] = fn; }, settings: { get: k => values[k] }, emit() {},
    resources: path.resolve('resources'), decide: async () => next });
  const result = await api['lab:plan'](p.id, { stage: 'sound', instruction: 'Replace the music only.' });
  assert.deepEqual(result.plan.director.music, next.director.music);
  assert.equal(result.plan.shots[0].music_cue, 'swell');
  assert.equal(result.assets.clips[1].file, 'clip.mp4');
  assert.equal(result.assets.final.file, 'locked.mp4');
  assert.equal(api['lab:estimate'](p.id, { what: 'bgm' }).soundtrack, true);
  assert.equal(store.get(p.id).musicMode, undefined);
  values.musicBackend = 'video';
  assert.equal(api['lab:estimate'](p.id, { what: 'bgm' }).videoSeconds, 8);
});

test('the selected music mode changes the full-film estimate but never bills a re-cut', () => {
  const p = { plan: { director: {}, shots: [{ n: 1, seconds: 6 }] }, assets: { clips: { 1: { file: 'one.mp4' } }, keyframes: {} } };
  assert.equal(estimate(p, 'all').videoSeconds, 8);
  p.musicMode = 'code2anything';
  const score = estimate(p, 'all');
  assert.equal(score.videoSeconds, 0);
  assert.equal(score.soundtrack, true);
  assert.equal(estimate(p, 'edit').soundtrack, undefined);
  assert.equal(estimate(p, 'clips').soundtrack, undefined);
  p.plan.director.forbidVideoModel = true;
  assert.equal(estimate(p, 'all').soundtrack, true);
  p.musicMode = 'video';
  assert.equal(estimate(p, 'all').videoSeconds, 0);
  assert.equal(estimate(p, 'all').soundtrack, undefined);
});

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

test('Make film switches from generated BGM to picture scoring without mixing both beds', { skip: !fs.existsSync(python) && 'Install the optional Remotion audio runtime' }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'music-choice-'));
  const oldEnv = process.env;
  process.env = { ...oldEnv, SKILLSSTUDIO_AUDIO_DOWNLOAD: '0', SKILLSSTUDIO_AUDIO_LIBRARY: path.join(root, 'library') };
  for (const name of ['AUDIO_REVIEW_URL', 'AUDIO_REVIEW_KEY', 'AUDIO_REVIEW_MODEL', 'AUDIO_OCR', 'ALLOW_SFX']) delete process.env[`SKILLSSTUDIO_${name}`];
  t.after(() => { process.env = oldEnv; fs.rmSync(root, { recursive: true, force: true }); });
  const store = new LabStore(root);
  const project = store.create({ ratio: '1:1' });
  project.plan = { director: { music: { brief: 'upright piano' } }, shots: [{ n: 1, seconds: 2, executor: 'video' }] };
  const file = store.rel(project.id, 'clip.mp4');
  ff('-f', 'lavfi', '-i', 'color=blue:s=180x180:r=30:d=2', '-c:v', 'libx264', store.abs(file));
  project.assets.keyframes[1] = 'existing.png';
  project.assets.clips[1] = { file, status: 'done' };
  store.save(project);
  const video = t.mock.fn(async opts => {
    assert.match(opts.prompt, /upright piano/);
    fs.mkdirSync(path.dirname(opts.file), { recursive: true });
    ff('-f', 'lavfi', '-i', 'color=black:s=32x32:d=8', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=8', '-c:a', 'aac', opts.file);
  });
  const author = t.mock.fn(async ({ cwd }, prompt, name) => {
    assert.match(prompt, /leave the logo silent/);
    assert.doesNotMatch(prompt, /stale manual direction|soundtrackPrompt/);
    assert.match(prompt, /"dialogue_proxy_lufs":null/);
    assert.match(prompt, /"existingBgm":false/);
    fs.writeFileSync(path.join(cwd, name), JSON.stringify({ tracks: [{ id: 'keys', instrument: 'fm', notes: [[30, 60, 500, 72]] }] }));
  });
  const ctx = { store, project, ffmpeg: 'ffmpeg', emit() {}, save: p => store.save(p), settings: { get() {} }, moss: { generateVideo: video }, authorScore: author };
  await produce(ctx, 'all');
  const bgm = project.assets.bgm.file;
  const original = project.assets.final.file;
  assert.equal(project.assets.final.timeline.bgmFile, bgm);
  assert.equal(author.mock.callCount(), 0);
  project.musicMode = 'code2anything';
  project.soundtrackPrompt = 'stale manual direction';
  project.plan.director.music.arc = 'leave the logo silent';
  store.save(project);
  await produce(ctx, 'all');
  const scored = store.get(project.id).assets.final;
  assert.ok(author.mock.callCount() > 0);
  assert.equal(video.mock.callCount(), 1);
  assert.equal(scored.timeline.bgmFile, null);
  assert.notEqual(scored.soundtrack.base, original);
  assert.equal(project.assets.bgm.file, bgm);
  const dry = ff('-i', store.abs(scored.soundtrack.base), '-map', '0:a:0', '-f', 's16le', '-');
  assert.ok(dry.length > 0 && dry.every(byte => byte === 0));
  const priorCalls = author.mock.callCount();
  project.musicMode = 'video';
  await produce(ctx, 'edit');
  assert.equal(project.assets.final.timeline.bgmFile, bgm);
  assert.equal(author.mock.callCount(), priorCalls);
  assert.equal(video.mock.callCount(), 1);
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
