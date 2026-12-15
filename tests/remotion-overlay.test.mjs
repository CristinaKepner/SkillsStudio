import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { findTools } from '../src/main/media/tools.mjs';
const ffmpeg = findTools({ refresh: true }).ffmpeg;
import { LabStore } from '../src/main/lab/store.mjs';
import { registerLab } from '../src/main/lab/ipc.mjs';
import { produce, estimate } from '../src/main/lab/produce.mjs';
import { compositeMotionOverlay } from '../src/main/lab/remotion.mjs';
import { agentTools } from '../src/main/agent-tools.mjs';
import { parseOverlay, overlayPending, OVERLAY_PLACEMENTS } from '../src/main/lab/overlay.mjs';

const spec = (brief = 'red square in the upper left') => ({ brief, text: '', placement: 'top-left', start: 0, end: 1, style: '', animation: '' });

const ff = args => execFileSync(ffmpeg, ['-v', 'error', ...args], { stdio: ['pipe', 'pipe', 'pipe'] });
const pixel = (file, x, y) => [...ff(['-i', file, '-vf', `format=rgb24,crop=1:1:${x}:${y}`, '-frames:v', '1', '-f', 'rawvideo', '-'])];
const blue = rgb => assert.ok(rgb[2] > 220 && rgb[0] < 25 && rgb[1] < 25, `expected blue, got ${rgb}`);
const red = rgb => assert.ok(rgb[0] > 220 && rgb[1] < 25 && rgb[2] < 25, `expected red, got ${rgb}`);

async function fixture(t) {
  const ws = await fs.mkdtemp(path.join(os.tmpdir(), 'motion-overlay-'));
  t.after(() => fs.rm(ws, { recursive: true, force: true }));
  const store = new LabStore(ws);
  const project = store.create();
  project.plan = { director: { characters: [] }, shots: [{ n: 1, executor: 'video', seconds: 1, overlay: spec(), overlayId: 'c019859a-7166-4bad-a228-5375cb543049' }, { n: 2, executor: 'video', seconds: 1 }] };
  const baseFile = store.rel(project.id, 'base.mp4');
  ff(['-f', 'lavfi', '-i', 'color=blue:s=160x96:r=24:d=1', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-c:v', 'libx264', '-c:a', 'aac', '-shortest', store.abs(baseFile)]);
  const layerFile = store.rel(project.id, 'layer.mov');
  ff(['-f', 'lavfi', '-i', 'color=black@0:s=160x96:r=24:d=1,format=rgba,drawbox=x=0:y=0:w=40:h=40:color=red@1:t=fill:replace=1', '-c:v', 'qtrle', '-pix_fmt', 'argb', store.abs(layerFile)]);
  project.assets.clips[1] = { status: 'done', file: baseFile, task: 'original-paid-task' };
  project.assets.clips[2] = { status: 'done', file: baseFile };
  project.assets.keyframes[1] = 'poster.jpg';
  store.save(project);
  const requests = [];
  const ctx = { project, store, ffmpeg, save: p => store.save(p), emit() {}, get moss() { throw Error('must not regenerate paid video'); }, renderMotion: async (_, shot, layer) => {
    requests.push({ n: shot.n, layer });
    return { status: 'done', file: layerFile, source: 'source.tar' };
  } };
  return { ws, store, project, ctx, requests, baseFile, layerFile };
}

test('selected existing shot gets an alpha overlay without replacing its base or audio', { skip: !ffmpeg }, async t => {
  const { project, ctx, requests, store, baseFile } = await fixture(t);
  assert.deepEqual(estimate(project, 'clips', [1]), { images: 0, videoSeconds: 0, cost: null, motionShots: 1 });
  const untouched = project.assets.clips[2];
  await produce(ctx, 'clips', [1]);
  const clip = project.assets.clips[1];
  assert.deepEqual(requests, [{ n: 1, layer: { width: 160, height: 96 } }]);
  assert.equal(clip.base.file, baseFile);
  assert.equal(clip.task, 'original-paid-task');
  assert.equal(project.assets.clips[2], untouched);
  red(pixel(store.abs(clip.file), 20, 20));
  blue(pixel(store.abs(clip.file), 100, 70));
  blue(pixel(store.abs(baseFile), 20, 20));
  const audio = file => ff(['-i', store.abs(file), '-map', '0:a:0', '-c', 'copy', '-f', 'adts', '-']);
  assert.deepEqual(audio(clip.file), audio(baseFile));
  await produce(ctx, 'clips', [1]);
  assert.equal(requests.length, 1);
  assert.deepEqual(estimate(project, 'clips', [1]), { images: 0, videoSeconds: 0, cost: null });
});

test('overlay revisions reuse the clean base and removal restores it through Lab IPC', { skip: !ffmpeg }, async t => {
  const { ws, project, store, ctx, baseFile } = await fixture(t);
  const handlers = new Map();
  registerLab({ handle: (name, fn) => handlers.set(name, fn), settings: { get: key => key === 'workspace' ? ws : undefined } });
  const update = brief => handlers.get('lab:update')(project.id, { shot: { n: 1, fields: { overlay: brief } } });
  await produce(ctx, 'clips', [1]);
  project.assets.final = { file: 'old-final.mp4' };
  store.save(project);
  const changed = await update({ ...spec('new title at the bottom'), placement: 'bottom-left', text: 'New title' });
  assert.equal(changed.assets.clips[1].file, baseFile);
  assert.equal(changed.assets.clips[1].base, undefined);
  assert.equal(changed.assets.keyframes[1], 'poster.jpg');
  assert.equal(changed.assets.final, null);
  ctx.project = changed;
  await produce(ctx, 'clips', [1]);
  assert.equal(changed.assets.clips[1].base.file, baseFile);
  assert.equal(changed.assets.clips[1].base.base, undefined);
  const removed = await update(null);
  assert.equal(removed.assets.clips[1].file, baseFile);
  assert.equal(removed.assets.clips[1].overlay, undefined);
  assert.equal(removed.assets.keyframes[1], 'poster.jpg');
  await assert.rejects(update('unstructured request'), /结构化/);
  await assert.rejects(update({ ...spec(), end: 2 }), /分镜时长/);
});

test('failed and obsolete overlays leave the base intact and cannot silently export', { skip: !ffmpeg }, async t => {
  const { ctx, project } = await fixture(t);
  const base = project.assets.clips[1];
  const failed = Object.assign(Object.create(ctx), { renderMotion: async () => { throw Error('alpha render failed'); } });
  await assert.rejects(produce(failed, 'clips', [1]), /alpha render failed/);
  assert.equal(project.assets.clips[1], base);
  await assert.rejects(produce(ctx, 'edit'), /叠加动画尚未完成/);
  await assert.rejects(produce(Object.assign(Object.create(ctx), { motionIsCurrent: () => false }), 'clips', [1]), /分镜已修改/);
  assert.equal(project.assets.clips[1], base);
});

test('an overlay on a Remotion base renders the base once and retains its independent source', { skip: !ffmpeg }, async t => {
  const { ctx, project, baseFile, layerFile, store } = await fixture(t);
  const shot = project.plan.shots[0];
  shot.executor = 'remotion';
  shot.motionId = 'e3908e72-ef77-4ab3-bfae-cab42ad20f6d';
  delete project.assets.clips[1];
  const calls = [];
  ctx.renderMotion = async (_, s, layer) => {
    calls.push(layer ? s.overlayId : s.motionId);
    return { status: 'done', kind: 'remotion', file: layer ? layerFile : baseFile, source: layer ? 'overlay-source.tar' : 'base-source.tar' };
  };
  await produce(ctx, 'clips', [1]);
  assert.deepEqual(calls, [shot.motionId, shot.overlayId]);
  assert.equal(project.assets.clips[1].base.source, 'base-source.tar');
  assert.equal(project.assets.clips[1].overlay.source, 'overlay-source.tar');
  red(pixel(store.abs(project.assets.clips[1].file), 20, 20));
  await produce(ctx, 'clips', [1]);
  assert.equal(calls.length, 2);
});

test('footage remains the base route when a shot requests an overlay', { skip: !ffmpeg }, async t => {
  const { ctx, project, store, baseFile, requests } = await fixture(t);
  project.footage = [{ id: 'own', path: store.abs(baseFile), duration: 1 }];
  const shot = project.plan.shots[0];
  shot.executor = 'remotion';
  shot.source = { footage: 'own', start: 0, end: 1 };
  assert.deepEqual(estimate(project, 'clips', [1]), { images: 0, videoSeconds: 0, cost: null, motionShots: 1 });
  await produce(ctx, 'clips', [1]);
  assert.deepEqual(requests, [{ n: 1, layer: { width: 160, height: 96 } }]);
  assert.equal(project.assets.clips[1].base.file, baseFile);
});

test('MCP can attach and remove an overlay without replacing the saved video', { skip: !ffmpeg }, async t => {
  const { ws, project, store, baseFile } = await fixture(t);
  const handlers = {};
  registerLab({ handle: (name, fn) => { handlers[name] = fn; }, emit() {}, settings: { get: key => key === 'workspace' ? ws : undefined } });
  const tools = Object.fromEntries(agentTools({ call: async (name, ...args) => handlers[name](...args) }).map(tool => [tool.name, tool]));
  const changed = JSON.parse((await tools.lab_update_shot.run({ id: project.id, n: 1, fields: { overlay: { ...spec(), text: 'Test' } } })).content[0].text);
  assert.equal(changed.executor, 'video');
  assert.equal(changed.overlay.text, 'Test');
  assert.match(changed.overlayId, /^[a-f0-9-]{36}$/);
  assert.equal(store.get(project.id).assets.clips[1].file, baseFile);
  const est = await handlers['lab:estimate'](project.id, { what: 'clips', shots: [1] });
  assert.deepEqual(est, { images: 0, videoSeconds: 0, cost: null, motionShots: 1 });
  await tools.lab_update_shot.run({ id: project.id, n: 1, fields: { overlay: null } });
  assert.equal(store.get(project.id).plan.shots[0].overlay, null);
  assert.equal(store.get(project.id).assets.clips[1].file, baseFile);
});

test('overlay contracts validate director fields and detect every material revision', () => {
  const expected = spec();
  assert.deepEqual(parseOverlay(expected, 1), expected);
  assert.equal(parseOverlay(null, 1), null);
  for (const value of [{ ...expected, end: 0 }, { ...expected, start: -1 }, { ...expected, start: 0.001, end: 0.002 }, { ...expected, placement: 'somewhere' }, { ...expected, brief: '', text: '' }, { ...expected, surprise: true }]) assert.throws(() => parseOverlay(value, 1));
  for (const placement of OVERLAY_PLACEMENTS) assert.equal(parseOverlay({ ...expected, placement }, 1).placement, placement);
  const clip = { file: 'composite.mp4', overlay: { spec: expected } };
  assert.equal(overlayPending({ overlay: { animation: '', ...expected } }, clip), false);
  for (const patch of [{ text: 'New text' }, { start: 0.25 }, { end: 0.75 }, { placement: 'bottom-right' }, { style: 'gold' }, { animation: 'slide' }]) assert.equal(overlayPending({ overlay: { ...expected, ...patch } }, clip), true);
});

test('external plans keep overlay and base executors separate and reject unavailable animation', { skip: !ffmpeg }, async t => {
  const { ws, project, store } = await fixture(t);
  const handlers = {};
  const before = process.env.SKILLSSTUDIO_MOTION;
  t.after(() => { if (before === undefined) delete process.env.SKILLSSTUDIO_MOTION; else process.env.SKILLSSTUDIO_MOTION = before; });
  registerLab({ handle: (name, fn) => { handlers[name] = fn; }, emit() {}, settings: { get: key => key === 'workspace' ? ws : undefined } });
  const plan = { director: {}, shots: [{ what: 'Blue scene', executor: 'video', seconds: 1, overlay: spec(), overlayId: 'client-owned' }] };
  process.env.SKILLSSTUDIO_MOTION = '0';
  await assert.rejects(handlers['lab:applyPlan'](project.id, plan), /Remotion is unavailable/);
  assert.equal(store.get(project.id).assets.clips[1].file, project.assets.clips[1].file);
  process.env.SKILLSSTUDIO_MOTION = '1';
  const saved = await handlers['lab:applyPlan'](project.id, plan);
  const shot = saved.plan.shots[0];
  assert.equal(shot.executor, 'video');
  assert.equal(shot.motionId, undefined);
  assert.notEqual(shot.overlayId, 'client-owned');
  assert.match(shot.overlayId, /^[a-f0-9-]{36}$/);
  assert.deepEqual(shot.overlay, spec());
});

test('legacy saved requests upgrade at the project boundary without losing accepted media', { skip: !ffmpeg }, async t => {
  const { project, store } = await fixture(t);
  project.plan.shots[0].overlay = 'old request';
  project.assets.clips[1].overlay = { brief: 'old request', file: 'accepted-alpha.mov' };
  store.save(project);
  const read = store.get(project.id);
  assert.deepEqual(read.plan.shots[0].overlay, { ...spec('old request'), placement: 'auto' });
  assert.equal(read.assets.clips[1].overlay.file, 'accepted-alpha.mov');
  assert.equal(overlayPending(read.plan.shots[0], read.assets.clips[1]), false);
});

test('silent bases stay silent after composition', { skip: !ffmpeg }, async t => {
  const { ctx, project, store } = await fixture(t);
  const silent = store.rel(project.id, 'silent.mp4');
  ff(['-i', store.abs(project.assets.clips[1].file), '-an', '-c:v', 'copy', store.abs(silent)]);
  const clip = await compositeMotionOverlay(ctx, project.plan.shots[0], { status: 'done', file: silent });
  assert.throws(() => ff(['-i', store.abs(clip.file), '-map', '0:a:0', '-f', 'null', '-']), /matches no streams/);
  red(pixel(store.abs(clip.file), 20, 20));
});
