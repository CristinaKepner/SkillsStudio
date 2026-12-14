// 预演检查 and 世界总览 over a fake stage: the same tool results the real DirectorX returns.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cameraSpeed, shotRules, overlapIssues, frameIssue, checkStage, openBlocks, worldOverview, toolData, previewFrame } from '../src/main/lab/check3d.mjs';
import { registerLab } from '../src/main/lab/ipc.mjs';
import { LabStore } from '../src/main/lab/store.mjs';

const json = (v) => ({ content: [{ type: 'text', text: JSON.stringify(v) }] });
const S = 1e6;

test('camera speed: fixed and followed cameras are still; dolly, orbit and keyframes are measured', () => {
  assert.deepEqual(cameraSpeed({ motion: { type: 'fixed', startUs: 0, endUs: S } }), { move: 0, turn: 0 });
  assert.deepEqual(cameraSpeed({ followObjectId: 'a', motion: { type: 'dolly', startUs: 0, endUs: S, from: [0, 0, 0], to: [50, 0, 0] } }), { move: 0, turn: 0 });
  assert.equal(cameraSpeed({ motion: { type: 'dolly', startUs: 0, endUs: 2 * S, from: [0, 0, 0], to: [0, 0, 10] } }).move, 5);
  assert.equal(Math.round(cameraSpeed({ motion: { type: 'orbit', startUs: 0, endUs: S, radius: 2, startAngle: 0, endAngle: Math.PI } }).turn), 180);
  const k = cameraSpeed({ motion: { type: 'keyframes', startUs: 0, endUs: 2 * S, keyframes: [
    { timeUs: 0, position: [0, 0, 0], target: [0, 0, -1] }, { timeUs: S, position: [1, 0, 0], target: [1, 0, -1] }, { timeUs: 2 * S, position: [1, 0, 0], target: [2, 0, 0] }] } });
  assert.equal(k.move, 1);
  assert.equal(Math.round(k.turn), 90);
});

test('shot rules flag lengths a video model cannot take and cameras it cannot follow', () => {
  const fixed = { motion: { type: 'fixed', startUs: 0, endUs: S } };
  assert.deepEqual(shotRules({ inUs: 0, outUs: 3 * S, speed: 1 }, fixed), []);
  assert.match(shotRules({ inUs: 0, outUs: 0.3 * S, speed: 1 }, fixed)[0].text, /只有 0\.3 秒/);
  assert.match(shotRules({ inUs: 0, outUs: 20 * S, speed: 1 }, fixed)[0].text, /20 秒，超过一次生成的 15 秒/);
  const fast = shotRules({ inUs: 0, outUs: S, speed: 1 }, { motion: { type: 'dolly', startUs: 0, endUs: S, from: [0, 0, 0], to: [0, 0, 10] } });
  assert.deepEqual(fast.map((x) => [x.kind, x.severity]), [['camera', 'warn']]);
  assert.match(fast[0].text, /10\.0 米\/秒/);
});

test('penetration events become one blocking issue per pair; minor and self contacts are left out', () => {
  const ev = (o) => ({ characterId: 'a', characterName: '船夫', objectId: 'b', objectName: '阿晴', kind: 'actor-actor', severity: 'major', startUs: 0, endUs: S, peakDepthM: 0.1, ...o });
  const out = overlapIssues([ev({}), ev({ characterId: 'b', objectId: 'a', startUs: 2 * S, endUs: 3 * S, peakDepthM: 0.25 }), ev({ severity: 'minor', objectId: 'c' }), ev({ kind: 'actor-self', objectId: 'a' })]);
  assert.equal(out.length, 1);
  assert.deepEqual([out[0].startUs, out[0].endUs, out[0].severity], [0, 3 * S, 'block']);
  assert.match(out[0].text, /船夫 和 阿晴 穿模（最深 25 厘米）/);
});

test('leaving the frame is an issue; never being in the shot is not', () => {
  assert.equal(frameIssue('甲', 'a', [{ timeUs: 0, inFrame: false }, { timeUs: S, inFrame: false }]), null);
  assert.equal(frameIssue('甲', 'a', [{ timeUs: 0, inFrame: true }, { timeUs: S, inFrame: true }]), null);
  const f = frameIssue('茶馆老板', 'c', [{ timeUs: 0, inFrame: true }, { timeUs: S, inFrame: false }, { timeUs: 1.9 * S, inFrame: false }]);
  assert.deepEqual([f.kind, f.severity, f.startUs, f.endUs], ['frame', 'block', S, 1.9 * S]);
  assert.match(f.text, /茶馆老板 在 1 秒出画/);
});

/** A stage with one scene, two characters that overlap and one who walks out of shot 1. */
function fakeStage({ refuse = [] } = {}) {
  const scene = {
    sceneId: 'sc1', name: '码头', revision: 3, exportSettings: { fps: 30 },
    objects: [{ id: 'a', name: '船夫', kind: 'character' }, { id: 'b', name: '阿晴', kind: 'character' }, { id: 'c', name: '茶馆老板', kind: 'character' }, { id: 'g', name: 'ground', kind: 'ground' }],
    cameras: [{ id: 'cam', name: 'Camera', motion: { type: 'fixed', startUs: 0, endUs: 3 * S } }],
    shots: [{ id: 's2', name: '镜 2', cameraId: 'cam', inUs: 2 * S, outUs: 2.2 * S, speed: 1 }, { id: 's1', name: '镜 1', cameraId: 'cam', inUs: 0, outUs: 2 * S, speed: 1 }],
  };
  const calls = [];
  const call = async (name, args) => {
    calls.push([name, args]);
    if (refuse.includes(name)) return { isError: true, content: [{ type: 'text', text: '{"ok":false}' }] };
    if (name === 'previs_read') return json({ nodeId: 'n', head: 'h', projectId: 'p', branchId: 'br', scene, document: { scenes: [scene, { sceneId: 'sc2', name: '空地', revision: 0, objects: [], cameras: [], shots: [] }] } });
    if (name === 'previs_collision_check') return json({ events: args.shotId === 's1' ? [{ characterId: 'a', characterName: '船夫', objectId: 'b', objectName: '阿晴', kind: 'actor-actor', severity: 'major', startUs: 0, endUs: 2 * S, peakDepthM: 0.25 }] : [] });
    if (name === 'previs_rig_inspect') {
      const out = args.objectId === 'c' && args.timeUs > 0;
      return json({ joints: [{ id: 'head', screen: { inFrame: !out } }, { id: 'pelvis', screen: { inFrame: !out } }] });
    }
    throw new Error('unexpected ' + name);
  };
  return { call, calls };
}

test('the check reads the stage once, checks shots in order, and reports blocks and warnings', async () => {
  const { call, calls } = fakeStage();
  const seen = [];
  const r = await checkStage(call, { onProgress: (x) => seen.push(x.done + '/' + x.total) });
  assert.deepEqual(seen, ['1/2', '2/2']);
  assert.deepEqual(r.scenes.map((x) => x.name), ['码头', '空地']);
  const [s1, s2] = r.scenes[0].shots;
  assert.deepEqual([s1.name, s2.name], ['镜 1', '镜 2']);
  assert.deepEqual(s1.issues.map((x) => x.kind).sort(), ['frame', 'overlap']);
  assert.deepEqual(s2.issues.map((x) => [x.kind, x.severity]), [['length', 'warn']]);
  assert.deepEqual(r.scenes[1].issues.map((x) => [x.kind, x.severity]), [['empty', 'block']]);
  assert.ok(calls.every(([n]) => !/apply|generate|export/.test(n)), 'the check never edits the stage');
  assert.equal(new Set([...r.scenes.flatMap((x) => x.issues), ...s1.issues, ...s2.issues].map((x) => x.id)).size, 4, 'issue ids are unique');
  assert.equal(openBlocks(r).length, 3);
  assert.equal(openBlocks({ ...r, accepted: Object.fromEntries(openBlocks(r).map((x) => [x.id, true])) }).length, 0);
});

test('a check the stage refuses is reported as unchecked, never as a pass', async () => {
  const { call } = fakeStage({ refuse: ['previs_collision_check', 'previs_rig_inspect'] });
  const r = await checkStage(call);
  const s1 = r.scenes[0].shots.find((x) => x.id === 's1');
  assert.deepEqual(s1.issues.map((x) => x.kind), ['unchecked']);
});

test('a frame preview retries once when its stage head moved, then polls the job for the PNG', async () => {
  const read = { projectId: 'p', branchId: 'b', nodeId: 'n', head: 'old' };
  const heads = [];
  let polls = 0;
  const call = async (name, args) => {
    if (name === 'previs_preview') {
      heads.push(args.expectedHead);
      return args.expectedHead === 'old' ? json({ ok: false, error: { details: { reason: 'head-moved', head: 'new' } } }) : json({ ok: true, head: 'newer', value: { jobId: 'j' } });
    }
    if (name === 'previs_job_status') return ++polls < 3 ? json({ status: 'rendering' }) : { content: [{ type: 'image', data: Buffer.from('png').toString('base64') }] };
    throw new Error(name);
  };
  const png = await previewFrame(call, { read, scene: { sceneId: 's', revision: 1 }, shot: { inUs: 0, outUs: S, cameraId: 'c' } }, { wait: async () => {} });
  assert.deepEqual(heads, ['old', 'new']);
  assert.equal(png.toString(), 'png');
  assert.equal(read.head, 'newer', 'the next request names the moved head');
});

test('the world overview lists each scene as a place with its people, things and first shot', () => {
  const w = worldOverview(toolData(json({ document: { scenes: [
    { sceneId: 'a', name: '码头', revision: 1, objects: [{ kind: 'character', name: '阿晴' }, { kind: 'box', name: '箱' }, { kind: 'ground' }], cameras: [{ id: 'c1' }], shots: [{ id: 's2', name: '二', cameraId: 'c1', inUs: 5, outUs: 9 }, { id: 's1', name: '一', cameraId: 'c1', inUs: 0, outUs: 5 }] },
    { sceneId: 'b', name: '石桥', revision: 0, objects: [], cameras: [{ id: 'c2' }], shots: [] },
    { sceneId: 'c', name: '空', revision: 0, objects: [], cameras: [], shots: [] }] } })));
  assert.deepEqual(w.map((x) => [x.name, x.people, x.things, x.shots.map((s) => s.name)]), [['码头', ['阿晴'], 1, ['一', '二']], ['石桥', [], 0, []], ['空', [], 0, []]]);
  assert.deepEqual(w.map((x) => x.view?.cameraId ?? null), ['c1', 'c2', null]);
});

test('a 3D experiment makes its film only after the check passes or its issues are accepted', async (t) => {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'lab-3d-gate-'));
  t.after(() => fs.rmSync(workspace, { recursive: true, force: true }));
  const handlers = new Map();
  registerLab({ handle: (n, f) => handlers.set(n, f), settings: { get: (k) => ({ workspace, model: 'm' })[k] }, resources: fileURLToPath(new URL('../resources', import.meta.url)), client: () => null, emit: () => {}, tools: () => ({}) });
  const call = (n, ...a) => handlers.get(n)(...a);
  const p = await call('lab:create3d', { mode: 'world', story: '雨夜小镇' });
  assert.throws(() => call('lab:generate', p.id, { what: 'all' }), /先做一次预演检查/);
  const store = new LabStore(workspace);
  const saved = store.get(p.id);
  saved.check = { scenes: [{ sceneId: 's', name: '码头', issues: [], shots: [{ id: 'x', name: '镜 1', issues: [{ id: 'x:overlap:0', kind: 'overlap', severity: 'block', text: '船夫 和 阿晴 穿模' }, { id: 'x:camera:1', kind: 'camera', severity: 'warn', text: '相机太快' }] }] }], accepted: {} };
  store.save(saved);
  assert.throws(() => call('lab:generate', p.id, { what: 'clips' }), /还有 1 个问题：船夫 和 阿晴 穿模/);
  assert.throws(() => call('lab:checkAccept', 'nope', 'x'));
  const c = await call('lab:checkAccept', p.id, 'x:overlap:0', true);
  assert.deepEqual(c.accepted, { 'x:overlap:0': true });
  // Pictures and references were never gated; with the issue accepted the film is no longer refused by the check.
  assert.doesNotThrow(() => { try { call('lab:generate', p.id, { what: 'all' }); } catch (e) { if (/预演检查/.test(e.message)) throw e; } });
  call('lab:stop', p.id);
});
