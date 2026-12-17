import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

import { parseProbe, ratioFor, clampSource, footageText, listVideos, sampleTimes, visionModels, describe, isFootageShot } from '../src/main/lab/footage.mjs';
import { estimate, produce } from '../src/main/lab/produce.mjs';
import { LabStore } from '../src/main/lab/store.mjs';
import { PLAN_SCHEMA } from '../src/main/lab/schema.mjs';

const PHONE = `Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'IMG_0412.MOV':
  Metadata:
    creation_time   : 2026-05-02T18:41:07.000000Z
  Duration: 00:00:42.37, start: 0.000000, bitrate: 15532 kb/s
  Stream #0:0[0x1](und): Video: hevc (Main) (hvc1 / 0x31637668), yuv420p(tv, bt709), 1920x1080, 15270 kb/s, 29.98 fps, 30 tbr, 600 tbn (default)
      Side data:
        displaymatrix: rotation of -90.00 degrees
  Stream #0:1[0x2](und): Audio: aac (LC) (mp4a / 0x6134706D), 44100 Hz, mono, fltp, 96 kb/s (default)`;

test('probe output: a phone clip shot upright reads as tall, with its length, sound and shooting time', () => {
  const r = parseProbe(PHONE);
  assert.equal(r.duration, 42.37);
  assert.deepEqual([r.w, r.h], [1080, 1920]);
  assert.equal(r.audio, true);
  assert.equal(r.fps, 29.98);
  assert.equal(r.shotAt, '2026-05-02T18:41:07.000000Z');
  const silent = parseProbe('  Duration: 00:01:02.50, start: 0\n  Stream #0:0: Video: h264, yuv420p, 3840x2160, 25 fps');
  assert.deepEqual([silent.duration, silent.w, silent.h, silent.audio], [62.5, 3840, 2160, false]);
});

test('frame ratio follows most of the footage, weighted by length', () => {
  assert.equal(ratioFor([{ w: 1080, h: 1920, duration: 30 }, { w: 1920, h: 1080, duration: 10 }]), '9:16');
  assert.equal(ratioFor([{ w: 1080, h: 1920, duration: 5 }, { w: 1920, h: 1080, duration: 60 }]), '16:9');
  assert.deepEqual(sampleTimes(60, 6), [5, 15, 25, 35, 45, 55]);
});

test('a planned stretch stays inside its clip and sets the shot length; an unknown clip makes it generated', () => {
  const ft = [{ id: 'f1', duration: 20 }];
  assert.deepEqual(clampSource({ n: 1, seconds: 4, source: { footage: 'f1', start: 18, end: 25 } }, ft).source, { footage: 'f1', start: 18, end: 20 });
  assert.equal(clampSource({ n: 1, seconds: 4, source: { footage: 'f1', start: 18, end: 25 } }, ft).seconds, 2);
  assert.equal(clampSource({ n: 1, seconds: 4, source: { footage: 'f1', start: 0, end: 40 } }, ft).source.end, 15); // one shot ≤ 15 s
  assert.deepEqual(clampSource({ n: 1, seconds: 4, source: { footage: 'f9', start: 1, end: 3 } }, ft).source, { footage: '', start: 0, end: 0 });
  assert.ok(PLAN_SCHEMA.properties.shots.items.required.includes('source'));
});

test('the planner reads each clip: id, length, what was seen, the best moments', () => {
  const txt = footageText([
    { id: 'f1', name: 'IMG_1.MOV', duration: 42.4, w: 1080, h: 1920, audio: true, shotAt: '2026-05-02T18:41:07Z', desc: { summary: '塞纳河边散步', place: '塞纳河', time_of_day: '黄昏', people: '一个人背影', mood: '松弛', speech: false, speech_text: '', moments: [{ t: 7, what: '夕阳照在桥上', score: 5 }] } },
    { id: 'f2', name: 'IMG_2.MOV', duration: 10, w: 1920, h: 1080, audio: false },
  ]);
  assert.match(txt, /共 2 段，0:52/);
  assert.match(txt, /\[f1\] IMG_1\.MOV · 42\.4s · 竖 · 2026-05-02 18:41 · 有现场声/);
  assert.match(txt, /7s 夕阳照在桥上（5）/);
  assert.match(txt, /\[f2\].*无声\n  （还没看过内容）/);
  assert.equal(footageText([]), '');
});

test('folders: videos found a few levels down, hidden files and other files skipped', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ft-'));
  fs.mkdirSync(path.join(d, 'day1', 'cam'), { recursive: true });
  for (const f of ['a.MOV', 'day1/b.mp4', 'day1/cam/c.mkv', '.hidden.mp4', 'notes.txt', 'day1/pic.jpg']) fs.writeFileSync(path.join(d, f), '');
  assert.deepEqual(listVideos(d).map((f) => path.relative(d, f)), ['a.MOV', path.join('day1', 'b.mp4'), path.join('day1', 'cam', 'c.mkv')]);
});

test('vision models: the listening model first, then others a key can reach; one that is down is skipped', async () => {
  const settings = { get: (k) => ({ listenModel: 'gemini-3.8-flash' })[k] };
  assert.deepEqual(visionModels(settings, ['claude-opus-5-5', 'gemini-4-neon']), ['gemini-4-neon', 'claude-opus-5-5']);
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ft-'));
  const img = path.join(d, 'f1.jpg');
  fs.writeFileSync(img, 'jpg');
  const tried = [];
  const moss = { chatJSON: async ({ model, audio, images }) => {
    tried.push([model, !!audio, images.length]);
    if (model === 'gemini-4-neon') throw new Error('HTTP 503 route_unavailable');
    return { json: { summary: '铁塔下的旋转木马', place: '埃菲尔铁塔', moments: [{ t: 99, what: '木马转起来', score: 9 }], speech: false, tags: ['夜景'] } };
  } };
  const wav = path.join(d, 'sound.wav');
  fs.writeFileSync(wav, 'wav');
  const r = await describe({ moss, models: ['gemini-4-neon', 'claude-opus-5-5'], name: 'x.mov', info: { duration: 12, w: 1920, h: 1080, audio: true }, frames: [{ t: 1, file: img }], wav, meanDb: -24 });
  assert.deepEqual(tried, [['gemini-4-neon', true, 1], ['claude-opus-5-5', false, 1]]); // Claude gets no sound
  assert.equal(r.place, '埃菲尔铁塔');
  assert.deepEqual(r.moments, [{ t: 12, what: '木马转起来', score: 5 }]); // clamped to the clip and the scale
  assert.equal(r.model, 'claude-opus-5-5');
});

test('shots cut from footage cost nothing in the estimate', () => {
  const p = { footage: [{ id: 'f1', duration: 30 }], assets: { characters: {}, settings: {}, keyframes: {}, clips: {}, bgm: null },
    plan: { director: { characters: [{ id: 'me' }], settings: [{ id: 'paris' }] }, shots: [
      { n: 1, seconds: 5, characters: [], source: { footage: 'f1', start: 0, end: 5 } },
      { n: 2, seconds: 5, characters: [], setting: 'paris', source: { footage: '', start: 0, end: 0 } },
    ] } };
  assert.ok(isFootageShot(p, p.plan.shots[0]));
  const e = estimate(p, 'all', []);
  assert.equal(e.videoSeconds, 5 + 12); // shot 2 and the BGM bed (10 s + 2 s tail), not shot 1
  assert.equal(e.images, 2); // shot 2's setting reference and keyframe; shot 1 is a local cut
});

test('footage shots are cut from the source with its sound, and given a poster frame', async (t) => {
  const { findTools } = await import('../src/main/media/tools.mjs');
  const ff = findTools({ refresh: true }).ffmpeg;
  if (!ff) return t.skip('no ffmpeg on this machine');
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'ft-'));
  const src = path.join(ws, 'trip.mp4');
  execFileSync(ff, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=d=8:s=360x640:r=30', '-f', 'lavfi', '-i', 'sine=f=440:d=8', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', src]);
  const st = new LabStore(ws);
  const p = st.create({ brief: 'vlog', duration: 6, ratio: '9:16' });
  p.footage = [{ id: 'f1', path: src, name: 'trip.mp4', duration: 8, w: 360, h: 640, audio: true }];
  p.plan = { director: { title: 't', characters: [], settings: [] }, shots: [
    { n: 1, seconds: 2.5, transition: 'cut', source: { footage: 'f1', start: 1, end: 3.5 } },
    { n: 2, seconds: 3, transition: 'cut', source: { footage: 'f1', start: 5, end: 8 } },
  ] };
  st.save(p);
  const events = [];
  await produce({ project: p, store: st, ffmpeg: ff, settings: { get: () => '' }, save: (x) => st.save(x), emit: (e) => events.push(e) }, 'footage');
  for (const n of [1, 2]) {
    assert.ok(fs.existsSync(st.abs(p.assets.keyframes[n])));
    const err = (() => { try { execFileSync(ff, ['-hide_banner', '-i', st.abs(p.assets.clips[n].file)], { stdio: 'pipe' }); } catch (e) { return String(e.stderr); } return ''; })();
    const r = parseProbe(err);
    assert.ok(Math.abs(r.duration - p.plan.shots[n - 1].seconds) < 0.15, `shot ${n} is ${r.duration}s`);
    assert.equal(r.audio, true);
  }
  assert.deepEqual(p.assets.clips[1].from, { footage: 'f1', start: 1, end: 3.5 });
  assert.equal(p.usage.videoSeconds, 0);
  assert.ok(events.some((e) => e.item === 'clip:2' && e.status === 'done'));
});
