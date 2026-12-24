import test from 'node:test';
import assert from 'node:assert/strict';
import { W, H } from '../src/main/reconstruction/vision-core.mjs';
import { shareSceneSpace } from '../src/main/reconstruction/shared-space.mjs';
import { validateProgram } from '../src/main/reconstruction/validate.mjs';
import { createAnalysis, toRaster } from '../mobile/video-analysis.mjs';

function render(color) {
  const image = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) image.set(color(x, y), 4 * (y * W + x));
  return toRaster(image);
}

const room = render((x, y) => {
  if (x >= 24 && x < 40 && y > 12 && y < 27) return [32, 84, 146];
  if (x >= 6 && x < 20 && y >= 23 && y < 65) return [157, 86, 63];
  if (x >= 80 && x < 104 && y >= 29 && y < 62) return [40, 87, 75];
  if (x >= 36 && x < 76 && y >= 56 && y < 62) return [200, 130, 50];
  if ((x >= 36 && x < 40 || x >= 72 && x < 76) && y >= 62 && y < 76) return [96, 58, 38];
  return y >= 58 ? [88, 101, 112] : [222, 209, 183];
});
const blank = render(() => [112, 112, 112]);

function run(frames) {
  const a = createAnalysis({ title: 'set', width: 720, height: 405, duration: frames.length / 6, fps: 30 });
  frames.forEach((frame, i) => a.push(i / 6, frame));
  const shared = shareSceneSpace(a.finish());
  const copy = structuredClone(shared);
  const result = a.refine(shared);
  assert.deepEqual(result.scenes[0].shots, copy.scenes[0].shots);
  assert.ok(validateProgram(result).ok);
  assert.deepEqual(a.refine(structuredClone(result)), result);
  return result.scenes[0];
}

test('registered stable colours produce a layered set with measured supports and thin planes', () => {
  const scene = run(Array(6).fill(room));
  const shapes = scene.objects.filter(o => o.source === 'stable-region');
  assert.ok(shapes.length >= 6);
  assert.ok(shapes.every(o => o.shared && !o.keys && o.sourceShots.includes(scene.shots[0].id)));
  assert.ok(new Set(shapes.map(o => o.color)).size >= 5);
  assert.equal(shapes.filter(o => o.name.startsWith('竖向支撑')).length, 2);
  const back = shapes.find(o => o.name.startsWith('背景面'));
  const top = shapes.find(o => o.name.startsWith('水平面'));
  assert.ok(top.position[2] > back.position[2] + 1);
  assert.ok(top.size[0] > top.size[1] * 5 && top.size[2] > top.size[1]);
  assert.ok(shapes.every(o => o.position[1] >= o.size[1] / 2));
});

test('blank and single-frame input cannot support a layered reconstruction', () => {
  assert.equal(run(Array(6).fill(blank)).objects.length, 1);
  assert.ok(!run([room]).objects.some(o => o.source === 'stable-region'));
});
