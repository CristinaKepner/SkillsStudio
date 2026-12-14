import test from 'node:test';
import assert from 'node:assert/strict';
import { planFromAnalysis, buildFirstSegment, castFromFrames } from '../src/main/lab/build3d.mjs';
import { stageStepLabel, isBuildTool } from '../src/main/lab/stage-steps.mjs';

const ok = (data) => ({ structuredContent: { data } });
const analysis = {
  state: 'succeeded', width: 1280, height: 720, fps: 24, durationUs: 10_000_000,
  shots: [
    { startUs: 0, endUs: 3_875_000, keyframeUs: 1_900_000, people: [], framing: 'close', motion: 'push', thumbnail: 'x' },
    { startUs: 3_875_000, endUs: 8_083_330, keyframeUs: 6_000_000, people: [{ x: 1.3, y: 0.5, height: 0.8, label: '' }], peopleSource: 'faces',
      cameraKeys: [{ timeUs: 0, position: [0, 1.6, 5], target: [0, 1, 0], fov: 200, extra: 1 }, { timeUs: 1, position: [0, 'x', 5], target: [0, 1, 0] }] },
    { startUs: 8_083_330, endUs: 10_000_000, keyframeUs: 9_000_000, people: [], setting: 'interior', motion: 'pan' },
  ],
  dialogue: { lines: [{ startUs: 100_000, endUs: 900_000, text: ' 黄昏已至 ' }, { startUs: 9_900_000, endUs: 12_000_000, text: 'late' }], source: 'ocr' },
};

test('a local analysis becomes a reference plan the stage accepts', () => {
  const plan = planFromAnalysis(analysis, { assetHash: 'sha256:' + 'a'.repeat(64), name: 'seg01.mp4', title: 'Gift · 第 1 段' });
  assert.equal(plan.name, 'Gift · 第 1 段');
  assert.deepEqual(plan.source, { assetHash: 'sha256:' + 'a'.repeat(64), name: 'seg01.mp4', width: 1280, height: 720, fps: 24, durationUs: 10_000_000 });
  assert.deepEqual(plan.shots.map((s) => [s.name, s.framing, s.movement, s.setting]),
    [['镜头 01', 'close', 'push', 'unspecified'], ['镜头 02', 'wide', 'fixed', 'unspecified'], ['镜头 03', 'wide', 'panRight', 'interior']]);
  // Out-of-range numbers are clamped and malformed camera keys dropped; unknown fields never pass.
  assert.deepEqual(plan.shots[1].actors, [{ name: '镜头 2 · 角色 1', x: 1, y: 0.5, height: 0.8 }]);
  assert.deepEqual(plan.shots[1].cameraKeys, [{ timeUs: 0, position: [0, 1.6, 5], target: [0, 1, 0], fov: 150 }]);
  assert.deepEqual(plan.cues, [{ startUs: 100_000, endUs: 900_000, text: '黄昏已至' }]);
  assert.equal(planFromAnalysis(analysis, { assetHash: 'h', name: 'n', untilUs: 4_000_000 }).shots.length, 2);
  assert.throws(() => planFromAnalysis({ ...analysis, shots: [] }, { assetHash: 'h', name: 'n' }), /没有切出镜头/);
});

test('the first segment is imported, analysed and built as a new scene, with the stage shown before it lands', async () => {
  const at = { projectId: 'p', branchId: 'b', nodeId: 'n' };
  const seen = [], steps = [];
  let scenes = [{ sceneId: 's1' }], polls = 0;
  const call = async (name, args) => {
    seen.push(name);
    if (name === 'previs_read') return ok({ ...at, head: 'h' + seen.length, scene: { sceneId: 's1', revision: 3 } });
    if (name === 'previs_media_pick') { assert.equal(args.kind, 'video'); return ok({ cancelled: false, assetHash: 'sha256:' + 'b'.repeat(64), name: 'seg01.mp4', durationUs: 10_000_000 }); }
    if (name === 'previs_reference_analyze') { assert.equal(args.vision, false); return ok({ jobId: args.jobId, state: 'running' }); }
    if (name === 'previs_reference_status') return ok(++polls < 3 ? { state: 'running', progress: polls / 3 } : analysis);
    if (name === 'previs_list') return ok({ nodes: [{ nodeId: 'n', scenes }] });
    if (name === 'previs_reference_reconstruct') {
      assert.equal(steps.at(-1), 'shown');
      assert.equal(args.expectedSceneRevision, 3);
      assert.equal(args.plan.shots.length, 3);
      scenes = [...scenes, { sceneId: 's2', name: 'Gift · 第 1 段' }];
      return ok({ head: 'h9' });
    }
    throw new Error('unexpected ' + name);
  };
  const built = await buildFirstSegment(call, { title: 'Gift · 第 1 段', sleep: async () => {}, onStep: (s) => steps.push(s), show: async () => steps.push('shown') });
  assert.deepEqual(built, { sceneId: 's2', name: 'Gift · 第 1 段', shots: 3, seconds: 10, actors: 1, cast: false });
  assert.deepEqual([...new Set(steps)], ['import', 'analyze', 'build', 'shown']);
  assert.equal(seen.filter((n) => n === 'previs_reference_status').length, 3);
});

test('a failed analysis stops the build with the stage\'s reason', async () => {
  const call = async (name) => {
    if (name === 'previs_read') return ok({ projectId: 'p', branchId: 'b', nodeId: 'n', head: 'h', scene: { sceneId: 's1', revision: 0 } });
    if (name === 'previs_media_pick') return ok({ assetHash: 'sha256:' + 'c'.repeat(64), name: 'x.mp4' });
    if (name === 'previs_reference_analyze') return ok({ state: 'running' });
    if (name === 'previs_reference_status') return ok({ state: 'failed', error: { code: 'runtime.unavailable', details: { reason: 'ffmpeg-missing' } } });
    throw new Error('unexpected ' + name);
  };
  await assert.rejects(buildFirstSegment(call, { sleep: async () => {} }), /参考片分析失败（ffmpeg-missing）/);
  const picker = async (name) => (name === 'previs_read' ? ok({ projectId: 'p', branchId: 'b', nodeId: 'n', scene: { sceneId: 's', revision: 0 } })
    : { isError: true, structuredContent: { data: { error: { code: 'runtime.unavailable', details: { reason: 'desktop-picker-unavailable' } } } } });
  await assert.rejects(buildFirstSegment(picker, {}), /参考片导不进来（desktop-picker-unavailable）/);
});

test('3D steps read as words; tool lookups stay hidden; building tools bring the stage forward', () => {
  assert.equal(stageStepLabel('previs_media_pick'), '导入参考片');
  assert.equal(stageStepLabel('previs_reference_status'), '分析参考片');
  assert.equal(stageStepLabel('previs_some_new_tool'), '操作 3D');
  assert.equal(stageStepLabel('discover'), null);
  assert.ok(isBuildTool('previs_reference_reconstruct') && isBuildTool('previs_object_add'));
  assert.ok(!isBuildTool('previs_list') && !isBuildTool('previs_collision_check'));
});

test('who stands where comes from one frame per shot; names carry across shots and bad rows drop', async () => {
  let asked;
  const ask = async (q) => { asked = q; return { shots: [
    { shot: 1, actors: [{ name: '光头老人', x: 0.62, y: 0.5, height: 1.8, posture: 'standing' }, { name: '', x: 0.1 }] },
    { shot: 2, actors: [{ name: '光头老人', x: 0.5, y: 0.55, height: 0.9 }, { name: '左侧女子', x: -0.2, y: 2, posture: 'seated' }, { name: 'nobody', x: 'left' }] },
  ] }; };
  const cast = await castFromFrames(ask, ['f1', 'f2', 'f3']);
  assert.deepEqual(asked.images, ['f1', 'f2', 'f3']);
  assert.match(asked.user, /镜头 1 到镜头 3/);
  assert.deepEqual(cast, [
    [{ name: '光头老人', x: 0.62, y: 0.5, height: 1.8, posture: 'standing' }],
    [{ name: '光头老人', x: 0.5, y: 0.55, height: 0.9, posture: 'standing' }, { name: '左侧女子', x: 0, y: 1, posture: 'seated' }],
    [],
  ]);
  const plan = planFromAnalysis(analysis, { assetHash: 'h', name: 'n', cast });
  assert.deepEqual(plan.shots.map((s) => s.actors.map((a) => a.name)), [['光头老人'], ['光头老人', '左侧女子'], []]);
  assert.equal(await castFromFrames(async () => ({ nope: 1 }), ['f1']), null);
});

test('a stage selection goes with the message: a short chip for the person, exact ids for the Director', async () => {
  const { stagePointer, pointerLabel } = await import('../src/main/lab/stage-steps.mjs');
  const sel = { sceneId: 's-1', sceneName: 'Gift · 第 1 段', timeUs: 5_420_000,
    shot: { id: 'shot-2', name: '镜头 02', index: 2 }, object: { id: 'obj-9', name: '光头老人', kind: 'character' } };
  assert.equal(pointerLabel(sel), '光头老人 · 镜头 02');
  assert.equal(pointerLabel({ sceneId: 's-1', sceneName: '客厅', timeUs: 0 }), '客厅');
  assert.equal(pointerLabel({ sceneId: 's-1', sceneName: '客厅', camera: { id: 'c', name: 'A' } }), '机位 A');
  const note = stagePointer(sel);
  assert.match(note, /场次「Gift · 第 1 段」\(sceneId s-1\)，时间 5\.4s/);
  assert.match(note, /镜头「镜头 02」\(第 2 镜，shotId shot-2\)/);
  assert.match(note, /人物「光头老人」\(objectId obj-9\)/);
  // Nothing selected, or ids that are not ids, add nothing to the request.
  assert.equal(stagePointer(null), '');
  assert.equal(stagePointer({ sceneId: 'bad id\n' }), '');
  assert.doesNotMatch(stagePointer({ ...sel, object: { id: 'x y', name: 'n' } }), /objectId/);
});
