// Lab › 用 3D 拍: what a 3D experiment starts with, and how the Director is told.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { threeSpec, threeDigest, threeKickoff } from '../src/main/lab/three.mjs';
import { registerLab } from '../src/main/lab/ipc.mjs';
import { digest } from '../src/main/lab/agent.mjs';
import { findTools } from '../src/main/media/tools.mjs';

const RESOURCES = fileURLToPath(new URL('../resources', import.meta.url));
// The bundled ffmpeg-static binary, or one on PATH; CI installs without it (npm ci --ignore-scripts).
const FFMPEG = findTools({ refresh: true }).ffmpeg;

test('a 3D request is cleaned and bounded; unusable ones are refused', () => {
  assert.throws(() => threeSpec({ mode: 'replicate', caseId: '../etc' }), /3D 长视频案例/);
  assert.throws(() => threeSpec({ mode: 'world' }), /一句话/);
  const r = threeSpec({ mode: 'replicate', caseId: 'wb-case-02', story: '  火星  骑兵 ', roles: [{ from: '骑兵', to: '机甲骑手' }, { from: '', to: 'x' }], duration: 9.6, scene: { from: '黄土坡', to: '红色沙丘' } });
  assert.deepEqual(r, { mode: 'replicate', case: 'wb-case-02', story: '火星 骑兵', roles: [{ from: '骑兵', to: '机甲骑手' }], scene: { from: '黄土坡', to: '红色沙丘' }, style: '', duration: 10 });
  const w = threeSpec({ mode: 'world', places: Array.from({ length: 20 }, (_, i) => ({ name: `地点${i}` })), people: [{ name: '' }, { name: '阿晴', look: '撑伞' }], setting: ['雨', ''], ratio: '4:3' });
  assert.equal(w.places.length, 12);
  assert.deepEqual([w.people, w.setting, w.ratio], [[{ name: '阿晴', look: '撑伞' }], ['雨'], '16:9']);
  assert.ok(threeSpec({ mode: 'world', story: '雨夜小镇' }).places.length === 0);
});

test('the Director is told what to keep, what changes, and that nothing is generated', () => {
  const rep = { three: { mode: 'replicate', case: 'wb-case-02', title: '三国演义 · 骑兵越坡', reference: 'wb-case-02-whitebox.mp4', roles: [{ from: '骑兵前排', to: '机甲骑手' }], scene: { from: '黄土坡', to: '' }, style: '写实电影' } };
  assert.match(threeDigest(rep), /3D 复刻：案例 \[wb-case-02\].*reference\/wb-case-02-whitebox\.mp4.*人物动作和姿态.*骑兵前排 → 机甲骑手；场景：黄土坡 → （未定）；画风：写实电影/);
  const kick = threeKickoff(rep);
  for (const want of ['previs_reference_skill', 'previs_media_pick', 'reference/wb-case-02-whitebox.mp4', 'previs_collision_check', '不生成视频']) assert.ok(kick.includes(want), want);
  assert.match(threeKickoff({ three: { ...rep.three, reference: null, referenceError: 'offline' } }), /参考视频没准备好（offline）/);
  const world = { three: { mode: 'world', story: '雨夜小镇', places: [{ name: '石桥', look: '青石拱桥' }], people: [], setting: ['雨'], style: '' } };
  assert.match(threeDigest(world), /3D 世界：雨夜小镇。地点（每个地点一个场次）：石桥（青石拱桥）；人物（所有地点共用）：（还没加）；设定：雨。/);
  assert.match(threeKickoff(world), /地点：石桥（青石拱桥），每个地点建一个场次.*previs_cinemap_catalog.*不生成视频/);
  assert.match(threeKickoff({ three: { ...world.three, places: [] } }), /先按描述定下 2–4 个地点/);
  assert.equal(threeDigest({}), '');
});

function lab(t, extra = {}) {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'lab-3d-'));
  t.after(() => fs.rmSync(workspace, { recursive: true, force: true }));
  const handlers = new Map();
  registerLab({
    handle: (name, cb) => handlers.set(name, cb),
    settings: { get: (key) => ({ workspace, model: 'test-model' })[key] },
    resources: RESOURCES, client: () => null, emit: () => {},
    tools: () => ({ ffmpeg: FFMPEG }),
    ...extra,
  });
  return { workspace, call: (name, ...a) => handlers.get(name)(...a) };
}

test('replicating a case makes an experiment with the case, the choices and the white-model clip', async (t) => {
  if (!FFMPEG) return t.skip('no ffmpeg on this machine');
  const asked = [];
  const { workspace, call } = lab(t, { previewFile: async (rel) => { asked.push(rel); return path.join(RESOURCES, rel); } });
  const p = await call('lab:create3d', { mode: 'replicate', caseId: 'wb-case-02', story: '火星骑兵', roles: [{ from: '骑兵前排', to: '机甲骑手' }], scene: { from: '黄土坡', to: '红色沙丘' }, style: '写实电影', duration: 10 });
  assert.deepEqual(asked, ['previews/wb-case-02.mp4']);
  assert.deepEqual([p.brief, p.duration, p.ratio, p.ingredients.map((i) => i.id)], ['火星骑兵', 10, '16:9', ['wb-case-02']]);
  assert.equal(p.three.reference, 'wb-case-02-whitebox.mp4');
  const clip = path.join(workspace, 'lab', p.id, 'reference', 'wb-case-02-whitebox.mp4');
  assert.ok(fs.existsSync(clip));
  // The white-model half of the 1280×360 side-by-side preview.
  let info = '';
  try { execFileSync(FFMPEG, ['-hide_banner', '-i', clip], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { info = String(e.stderr); }
  assert.match(info, /640x360/);
  assert.match(p.kickoff, /reference\/wb-case-02-whitebox\.mp4/);
  const saved = await call('lab:get', p.id);
  assert.equal(saved.kickoff, undefined, 'the kickoff text is not stored');
  assert.match(digest(saved), /3D 复刻：案例 \[wb-case-02\]/);
});

test('a missing preview does not block the experiment; the Director asks for a file instead', async (t) => {
  const { call } = lab(t, { previewFile: async () => { throw new Error('No preview address is set'); } });
  const p = await call('lab:create3d', { mode: 'replicate', caseId: 'wb-flova-03' });
  assert.equal(p.three.reference, null);
  assert.match(p.three.referenceError, /No preview address/);
  assert.match(p.kickoff, /参考视频没准备好/);
  await assert.rejects(call('lab:create3d', { mode: 'replicate', caseId: 'not-a-case' }), /没有这条 3D 长视频案例/);
});

test('building a world records places, people and settings for the Director', async (t) => {
  const { call } = lab(t);
  const p = await call('lab:create3d', { mode: 'world', story: '民国江南小镇的雨夜', places: [{ name: '码头' }, { name: '石桥', look: '青石拱桥' }], people: [{ name: '阿晴' }], setting: ['雨', '民国'], style: '写实电影' });
  assert.deepEqual([p.brief, p.three.mode, p.three.places.map((x) => x.name), p.ingredients.length], ['民国江南小镇的雨夜', 'world', ['码头', '石桥'], 0]);
  assert.match(p.kickoff, /地点：码头；石桥（青石拱桥）/);
  assert.equal(p.kickoffShown, '在 3D 里搭世界：码头、石桥');
});

test('a case with a whole-film white model is replicated from that full clip, segment by segment', async (t) => {
  if (!FFMPEG) return t.skip('no ffmpeg on this machine');
  const asked = [];
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lab-3d-full-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const clip = path.join(tmp, 'full_L2.mp4');
  execFileSync(FFMPEG, ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=72x128:rate=24:duration=1', '-pix_fmt', 'yuv420p', clip]);
  const { workspace, call } = lab(t, { previewFile: async (rel) => { asked.push(rel); return clip; } });
  const p = await call('lab:create3d', { mode: 'replicate', caseId: 'wb-flova-08' });
  assert.deepEqual(asked, ['longform/wb-flova-08/full_L2.mp4']);
  assert.deepEqual([p.ratio, p.duration, p.three.full], ['9:16', 121, { seconds: 120.67, segments: 12, shots: 71 }]);
  assert.equal(p.three.reference, 'wb-flova-08-whitebox-full.mp4');
  assert.ok(fs.existsSync(path.join(workspace, 'lab', p.id, 'reference', 'wb-flova-08-whitebox-full.mp4')));
  assert.match(p.kickoff, /这是整片（120\.67 秒、12 段、71 镜）：先只重建第 1 段/);
  assert.equal(p.kickoffShown, '在 3D 里复刻「重生后我不撩太傅了，他却疯了」，先搭第 1 段');
  assert.match(threeDigest(p), /整片白模：120\.67s，12 段（每段约 10 秒），71 镜。/);
});
