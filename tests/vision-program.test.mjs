import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { createAnalysis } from '../mobile/video-analysis.mjs';
import { W, H } from '../src/main/reconstruction/vision-core.mjs';
import { refineProgram } from '../src/main/reconstruction/vision-program.mjs';
import { validateProgram } from '../src/main/reconstruction/validate.mjs';

function mobileDraft() {
  const analysis = createAnalysis({ title: 'private.mp4', duration: 2, width: 720, height: 1280, fps: 30 });
  for (let i = 0; i < 12; i++) {
    const raster = new Uint8ClampedArray(W * H * 1.5).fill(128);
    raster.fill(i < 6 ? 25 : 225, 0, W * H);
    analysis.push(i / 6, raster);
  }
  return analysis.finish();
}

async function extract(frames) {
  for (const frame of frames) frame.data = btoa('jpeg-' + frame.f);
}

test('mobile analysis feeds a browser bundle before shared-space registration', async () => {
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL('../src/main/reconstruction/vision-program.mjs', import.meta.url))],
    bundle: true, platform: 'browser', format: 'esm', target: ['safari16', 'chrome107'], write: false,
  });
  const browser = await import('data:text/javascript,' + encodeURIComponent(outputFiles[0].text));
  const draft = mobileDraft(), original = structuredClone(draft);
  assert.equal(draft.scenes.length, 2);
  const progress = [], prompts = [];
  const out = await browser.refineProgram(draft, {
    extract, onProgress: event => progress.push(event.stage),
    async request(content) {
      prompts.push(content);
      if (prompts.length === 1) return 'incomplete';
      const targets = content.filter(b => b.type === 'text').slice(1).map(b => JSON.parse(b.text));
      const table = { id: 3, type: 'table', box_2d: [500, 100, 900, 800], c: .9 };
      return JSON.stringify({ frames: targets.map(({ target, mode }) => ({
        f: target, location: 1, items: mode === 'MAIN' ? [table] : [],
      })) });
    },
  });
  assert.deepEqual(draft, original);
  assert.deepEqual(progress, ['vision-track', 'vision-repair', 'done']);
  assert.equal(prompts.length, 2);
  assert.ok(JSON.parse(prompts[1][0].text).correction.issues.length);
  assert.deepEqual(prompts[1].slice(1), prompts[0].slice(1));
  assert.doesNotMatch(JSON.stringify(prompts), /private\.mp4/);
  for (let i = 0; i < 6; i++) {
    const { target, shot, seconds } = JSON.parse(prompts[0][2 * i + 1].text);
    assert.equal(target, i + 1);
    assert.equal(shot, i < 3 ? 1 : 2);
    assert.ok(seconds >= shot - 1 && seconds < shot);
    assert.deepEqual(prompts[0][2 * i + 2], { type: 'image',
      source: { type: 'base64', media_type: 'image/jpeg', data: btoa('jpeg-' + target) } });
  }
  assert.equal(out.scenes.length, 1);
  const [scene] = out.scenes;
  assert.equal(scene.space, undefined);
  assert.equal(scene.objects.filter(o => o.source === 'assumed').length, 1);
  assert.equal(scene.objects.filter(o => o.trackId === 3).length, 2);
  assert.equal(out.provenance.vision.regrouped, true);
  assert.equal(out.provenance.vision.enhancedShots, 2);
  assert.ok(validateProgram(out).ok);
  const serialized = JSON.stringify(out);
  assert.doesNotMatch(serialized, /base64|incomplete/);
  assert.ok(!serialized.includes(btoa('jpeg-1')));
});

test('rejects invalid mobile drafts before extraction and stops after one repair', async () => {
  const draft = mobileDraft();
  let calls = 0;
  const request = async () => { calls++; return 'invalid'; };
  await assert.rejects(refineProgram({ ...draft, fps: 0 }, { extract: assert.fail, request }), /Invalid whitebox draft/);
  assert.equal(calls, 0);
  await assert.rejects(refineProgram(draft, { extract, request }), /Invalid vision observations/);
  assert.equal(calls, 2);
});

test('cancellation during browser extraction prevents any request', async () => {
  const controller = new AbortController();
  await assert.rejects(refineProgram(mobileDraft(), {
    signal: controller.signal,
    async extract(frames) {
      await extract(frames);
      controller.abort();
    },
    request: assert.fail,
  }), { name: 'AbortError' });
});
