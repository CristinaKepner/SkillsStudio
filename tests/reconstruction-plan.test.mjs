import test from 'node:test';
import assert from 'node:assert/strict';
import { runPlan } from '../src/main/reconstruction/plan.mjs';
import { checkProgram } from '../src/main/whitebox.mjs';
import { reconstructObservations } from '../src/main/reconstruction/agent.mjs';

const source = reconstructObservations({ scenes: [{ id: 'room', objects: [], shots: [
  { id:'close', start:0, end:2, camera:[{ t:0, position:[0,1,5], target:[0,1,0], fov:42,
    orthoHeight:3, gateOffset:[.1,-.05] }] },
] }] });

test('plan adds an asset and fits its image centre in a shifted orthographic camera', async () => {
  const { program } = await runPlan(source, [
    { tool:'search_asset', query:'chair' },
    { tool:'edit_scene', edits:[{ op:'add', sceneId:'room', objectId:'prop', assetId:'chair' }] },
    { tool:'optimize_params', maxStep:2, observations:[{ objectId:'prop', shotId:'close', t:1, x:.6, y:.5 }] },
  ]);
  const results = checkProgram(program).provenance.tools;
  assert.equal(source.scenes[0].objects.length, 0);
  assert.equal(results[0].result[0].id, 'chair');
  assert.equal(results[1].result.applied, 1);
  assert.ok(results[2].result.before > .05 && results[2].result.after < 1e-5);
  assert.equal(results.at(-1).result.ok, true);
  assert.equal(program.scenes[0].objects[0].keys.find(k => k.t === 1).position[2], 0);
});

test('plan cannot select local paths or executables and supports cancellation', async () => {
  for (const tool of ['render_and_diff','edit_scene','verify_4d','constructor']) {
    await assert.rejects(runPlan(source,[{ tool, output:'x', ffmpeg:'program' }]), /Unknown/);
  }
  await assert.rejects(runPlan(source,[{tool:'render_and_diff', t:1}]),/needs video/);
  await assert.rejects(runPlan(source,[{tool:'verify_4d'}],{signal:AbortSignal.abort()}),{name:'AbortError'});
  const invalid = structuredClone(source);
  const keys = invalid.scenes[0].shots[0].camera;
  keys.push({...keys[0],t:1,orthoHeight:undefined});
  assert.throws(() => checkProgram(invalid),/projection type changes/);
});
