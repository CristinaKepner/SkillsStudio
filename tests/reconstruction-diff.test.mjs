import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { findTools } from '../src/main/media/tools.mjs';
import { render_and_diff } from '../src/main/reconstruction/diff.mjs';

const ffmpeg = findTools().ffmpeg;
const camera = { position: [0,0,5], target: [0,0,0], fov: 90, orthoHeight: 4 };
function fixture() {
  return {
    version: 1, title: 'Edges', fps: 12, duration: 2, width: 320, height: 240,
    scenes: [{ id: 's', name: 'Test', shots: [0,1].map(start => ({
      id: 'cut-' + start, name: 'Shot', start, end: start+1, camera: [{ t: start, ...camera }],
    })), objects: [{
      id: 'b', name: 'Box', kind: 'box', size: [2,1,.2], position: [0,0,0],
      keys: [{ t: 0, position: [-1,0,0] }, { t: 1, position: [1,0,0] },
        { t: 1.5, position: [0,0,0], visible: false }],
    }] }],
  };
}

test('rejects invalid programs and out-of-range absolute seconds before decoding', async () => {
  await assert.rejects(render_and_diff({}, { t: 0 }), /Invalid v1/);
  for (const t of [-1, 2, NaN]) await assert.rejects(render_and_diff(fixture(), { t }), /Time outside/);
});

test('offline diagnostic of a known rectangular silhouette', { skip: !ffmpeg }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'reconstruction-diff-'));
  t.after(() => rm(dir, { force: true, recursive: true }));
  const file = join(dir, 'clip.mp4'), output = join(dir, 'comparison.png');
  execFileSync(ffmpeg, ['-nostdin','-v','error','-f','lavfi','-i',
    'color=black:s=320x240:r=12:d=2,drawbox=x=100:y=90:w=120:h=60:color=white:t=fill',
    '-threads','1','-c:v','mpeg4',file]);
  const diff = (program, time) => render_and_diff(program, { ffmpeg, file, t: time, output });
  const p = fixture();
  const before = structuredClone(p);
  const aligned = await diff(p,.5);
  assert.deepEqual(p,before);
  assert.equal(aligned.shotId,'cut-0');
  assert.ok(aligned.metrics.modelEdges > 600);
  assert.ok(aligned.metrics.modelUnmatchedFraction < .01);
  assert.ok(aligned.metrics.sourceUnmatchedFraction < .01);
  const png = await readFile(output);
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16),1284);
  assert.ok([964,1028].includes(png.readUInt32BE(20)));

  // The cut is half-open. At t=1 the object has moved right by one metre.
  const moved = await diff(p,1);
  assert.equal(moved.shotId,'cut-1');
  assert.ok(moved.metrics.modelUnmatchedFraction > .5);
  p.scenes[0].shots[1].camera[0].gateOffset = [.25,0];
  assert.ok((await diff(p,1)).metrics.modelUnmatchedFraction < .01);
  const hidden = await diff(p,1.999);
  assert.equal(hidden.visibleObjects,0);
  assert.equal(hidden.metrics.modelUnmatchedFraction,null);
  assert.equal(hidden.metrics.sourceUnmatchedFraction,1);

  // Rotate 90 degrees about the view axis halfway through a 180 degree turn.
  const obj = p.scenes[0].objects[0];
  obj.keys[1].rotation = [0,0,1,0];
  assert.ok((await diff(p,.5)).metrics.modelUnmatchedFraction > .8);
  obj.keys = undefined;
  const lens = p.scenes[0].shots[0].camera[0];
  delete lens.orthoHeight;
  lens.position = [0,0,2.1]; // front face exactly 2 m away, vertical span 4 m
  const perspective = await diff(p,.5);
  assert.ok(perspective.metrics.modelUnmatchedFraction < .01);
  p.scenes[0].objects.push({ id: 'back', name: 'Occluded sphere', kind: 'sphere', position: [0,0,-2], size: [1,1,1] });
  assert.deepEqual((await diff(p,.5)).metrics,perspective.metrics);
  p.scenes[0].objects.pop();
  lens.gateOffset = [0,.25];
  obj.position = [0,1,0];
  assert.ok((await diff(p,.5)).metrics.modelUnmatchedFraction < .01);
  obj.position = [0,0,3];
  assert.equal((await diff(p,.5)).metrics.modelEdges,0);
  await assert.rejects(render_and_diff(p, { ffmpeg,file,t: 0,output: file }), /distinct/);
});
