import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { findTools } from '../src/main/media/tools.mjs';
import { verifyMotionClip } from '../src/main/lab/remotion.mjs';

import { LabStore } from '../src/main/lab/store.mjs';
import { estimate, produce } from '../src/main/lab/produce.mjs';

// The app's own lookup (a system ffmpeg, or the one it downloaded); CI installs no ffmpeg binary.
const ffmpeg = findTools({ refresh: true }).ffmpeg;

test('normal Make film exports code shots without a media provider or generated music', async t => {
  if (!ffmpeg) return t.skip('no ffmpeg on this machine');
  const ws = await fs.mkdtemp(path.join(os.tmpdir(), 'motion-film-'));
  t.after(() => fs.rm(ws, { recursive: true, force: true }));
  const store = new LabStore(ws);
  const project = store.create();
  project.plan = { director: { forbidVideoModel: true, characters: [{ id: 'earth' }] }, shots: ['remotion', 'video'].map((executor, i) => ({ n: i + 1, executor, seconds: 2, transition: 'cut' })) };
  assert.deepEqual(estimate(project, 'all'), { images: 0, videoSeconds: 0, cost: null, motionShots: 2 });
  const order = [];
  const ctx = { project, store, ffmpeg, save: p => store.save(p), emit() {}, get moss() { throw Error('unexpected media provider'); }, async renderMotion(_, shot) {
    order.push(shot.n);
    const file = store.rel(project.id, `fixture-${shot.n}.mp4`);
    execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'color=blue:s=320x180:r=24:d=2', store.abs(file)]);
    return { status: 'done', kind: 'remotion', file };
  } };
  await produce(ctx, 'all');
  assert.deepEqual(order, [1, 2]);
  assert.ok((await fs.stat(store.abs(project.assets.final.file))).size > 1000);
  await produce(ctx, 'clips');
  assert.deepEqual(order, [1, 2]);
  const previous = project.assets.clips[2];
  previous.stale = true;
  await assert.rejects(produce({ project, store, ffmpeg, emit() {}, renderMotion: async () => { throw Error('render failed'); } }, 'clips', [2]), /render failed/);
  assert.equal(project.assets.clips[2], previous);
  const oldFinal = project.assets.final;
  await assert.rejects(produce({ project, store, ffmpeg, emit() {}, motionIsCurrent: () => false, renderMotion: async () => ({ file: 'stale.mp4' }) }, 'all'), /分镜已修改/);
  assert.equal(project.assets.clips[2], previous);
  assert.equal(project.assets.final, oldFinal);
});

test('a two-second silent animation cuts to a playable film without music', async t => {
  if (!ffmpeg) return t.skip('no ffmpeg on this machine');
  const ws = await fs.mkdtemp(path.join(os.tmpdir(), 'motion-silent-'));
  t.after(() => fs.rm(ws, { recursive: true, force: true }));
  const store = new LabStore(ws);
  const project = store.create();
  project.plan = { director: {}, shots: [{ n: 1, executor: 'remotion', seconds: 2 }] };
  const file = store.rel(project.id, 'silent.mp4');
  execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'color=blue:s=320x180:r=24:d=2', store.abs(file)]);
  project.assets.clips[1] = { kind: 'remotion', file };
  await produce({ project, store, ffmpeg, save: p => store.save(p), emit() {} }, 'edit');
  const film = store.abs(project.assets.final.file);
  const audio = execFileSync(ffmpeg, ['-v', 'error', '-i', film, '-map', '0:a', '-t', '1', '-ar', '48000', '-ac', '2', '-f', 's16le', '-']);
  assert.deepEqual(audio, Buffer.alloc(48000 * 2 * 2));
});

test('accepts a decodable shot only at the contracted size, frame count and rate', async t => {
  if (!ffmpeg) return t.skip('no ffmpeg on this machine');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'motion-contract-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'clip.mp4');
  execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'color=blue:s=320x180:r=24', '-frames:v', '24', file]);
  await verifyMotionClip(ffmpeg, file, 320, 180, 24);
  await assert.rejects(verifyMotionClip(ffmpeg, file, 320, 180, 23));
  await assert.rejects(verifyMotionClip(ffmpeg, file, 180, 320, 24));
});

test('motion author credentials: a gateway token or an API key, never a Claude.ai subscription login', async () => {
  const { motionAuthorConfig } = await import('../src/main/lab/motion-gateway.mjs');
  const fsm = await import('node:fs');
  const osm = await import('node:os');
  const pathm = await import('node:path');
  const dir = fsm.mkdtempSync(pathm.join(osm.tmpdir(), 'motion-env-'));
  const file = (text) => { const f = pathm.join(dir, `${Math.random()}.env`); fsm.writeFileSync(f, text); return f; };
  await assert.rejects(motionAuthorConfig({}, file('CLAUDE_CODE_OAUTH_TOKEN=sub-token\n')), /ANTHROPIC_API_KEY/);
  const k = await motionAuthorConfig({}, file('ANTHROPIC_API_KEY=k1\n'));
  assert.deepEqual(Object.keys(k.env).filter((x) => x !== 'SKILLSSTUDIO_MOTION_SETTINGS'), ['ANTHROPIC_API_KEY']);
  const g = await motionAuthorConfig({}, file('ANTHROPIC_BASE_URL=https://gw.example.com\nANTHROPIC_AUTH_TOKEN=t1\nANTHROPIC_MODEL=m\nCLAUDE_CODE_OAUTH_TOKEN=sub-token\n'));
  assert.equal(g.env.ANTHROPIC_AUTH_TOKEN, 't1');
  assert.equal(g.env.CLAUDE_CODE_OAUTH_TOKEN, undefined);
  assert.equal(JSON.parse(g.env.SKILLSSTUDIO_MOTION_SETTINGS).env.ANTHROPIC_BASE_URL, 'https://gw.example.com');
});

test('existing footage takes precedence over animation and never inherits a client motion ID', async () => {
  const { normalizeShots } = await import('../src/main/lab/plan.mjs');
  const [shot] = normalizeShots([{ executor: 'remotion', motionId: 'external', source: { footage: 'f1', start: 2, end: 5 } }], [{ id: 'f1', duration: 10 }], true, true);
  assert.deepEqual(shot.source, { footage: 'f1', start: 2, end: 5 });
  assert.equal(shot.motionId, undefined);
});

test('without a local animation runtime the planner never routes a shot to Remotion', async () => {
  const { planAll, MOTION_RULE } = await import('../src/main/lab/plan.mjs');
  const shots = [{ n: 1, seconds: 4, what: '数据图', executor: 'remotion' }, { n: 2, seconds: 4, what: '街景', executor: 'video' }];
  const reply = { director: { title: 't', forbidVideoModel: false, acts: [], characters: [], settings: [] }, shots };
  let system = '';
  const answer = { content: [{ type: 'text', text: JSON.stringify(reply) }], stop_reason: 'end_turn', usage: {} };
  const api = { create: async (p) => { system = String(p.system); return answer; }, stream: (p) => { system = String(p.system); return { finalMessage: async () => answer, on() { return this; } }; } };
  const client = { __provider: 'anthropic', __sslabBase: 'fake', messages: api, beta: { messages: api } };
  const args = { client, model: 'm', project: { brief: 'x', duration: 8, ratio: '16:9', language: '中文', ingredients: [], ledger: [] }, catalog: { skills: [] }, resources: '/nowhere' };
  const off = await planAll(args);
  assert.ok(!system.includes(MOTION_RULE));
  assert.deepEqual(off.shots.map((s) => s.executor), ['video', 'video']);
  const on = await planAll({ ...args, motion: true });
  assert.ok(system.includes(MOTION_RULE));
  assert.deepEqual(on.shots.map((s) => s.executor), ['remotion', 'video']);
  assert.ok(on.shots[0].motionId);
});
