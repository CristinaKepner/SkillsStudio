import test from 'node:test';
import assert from 'node:assert/strict';
import { matchTemplate, castPositions, importProblem, catalogLines } from '../src/main/lab/world3d.mjs';

const entries = [
  { id: 'blank_terrain', name: '空白地形', kind: 'landscape', description: '可绘制、塑形的空白地形。', importable: true },
  { id: 'city_american_small_town', name: '美国小镇 · 主街与郊区', kind: 'city', description: '钟楼广场与双街区主街', importable: true },
  { id: 'in_room_restaurant', name: '餐厅', kind: 'interior', description: '', importable: true },
  { id: 'in_room_cafe', name: '咖啡馆', kind: 'interior', description: '', importable: true },
  { id: 'desert_oasis', name: '沙漠绿洲', kind: 'landscape', description: '干旱沙漠区域中包含水源与植被的绿洲。', importable: true },
  { id: 'geothermal_valley', name: '地热谷', kind: 'landscape', description: '已补回 1201 处归档地表散布。火山脚下的一片地热谷：泉华台、彩环热泉', importable: true },
  { id: 'scifi_moon_base', name: '月球基地', kind: 'landscape', description: '坑洼月面上的小型基地', importable: false },
];

test('a place finds its closest ready-made set by the words people use, then by shared characters', () => {
  assert.equal(matchTemplate({ name: '小镇街道' }, entries).entry.id, 'city_american_small_town');
  assert.equal(matchTemplate({ name: '酒馆' }, entries).entry.id, 'in_room_restaurant');
  assert.equal(matchTemplate({ name: '街角咖啡店' }, entries).entry.id, 'in_room_cafe');
  assert.equal(matchTemplate({ name: '绿洲营地', look: '沙漠里' }, entries).entry.id, 'desert_oasis');
  assert.equal(matchTemplate({ name: '热泉边' }, entries).entry.id, 'geothermal_valley');
  // Not importable here, and nothing close: no match (the build asks a model, then uses blank terrain).
  assert.equal(matchTemplate({ name: '月球' }, entries), null);
  assert.equal(matchTemplate({ name: '外婆的回忆' }, entries), null);
  assert.doesNotMatch(catalogLines(entries), /已补回|scifi_moon_base/);
});

test('the cast stands side by side across the camera view, around what it looks at', () => {
  const scene = { cameras: [{ position: [0, 2, 10], target: [0, 0, 0] }] };
  // Left to right as the camera sees them.
  assert.deepEqual(castPositions(scene, 3), [[-1.2, 0, 0], [0, 0, 0], [1.2, 0, 0]]);
  assert.deepEqual(castPositions({ cameras: [] }, 2), [[-0.6, 0, 0], [0.6, 0, 0]]);
  const side = castPositions({ cameras: [{ position: [10, 2, 0], target: [0, 1, 0] }] }, 2);
  assert.deepEqual(side.map((p) => p[2] !== 0 && p[0] === 0 && p[1] === 1), [true, true]);
});

test('a library that cannot be read says how to fix it', () => {
  assert.match(importProblem('请配置云资产库的 OSS 只读凭据 / Configure the DirectorX OSS read credentials.'), /预览地址/);
  assert.equal(importProblem('fetch failed'), '下载布景时网络不通，稍后再试');
  assert.match(importProblem('云资产库暂时连不上，请检查网络后重试 / The stage asset library is unreachable (HTTP 403)'), /网络不通/);
});

test('a placed person is lifted out of the ground, moved out of walls, or kept', async () => {
  const { settleMove, fallbackSpots, isFloorObject } = await import('../src/main/lab/world3d.mjs');
  const floors = new Set(['terrain']);
  assert.deepEqual(settleMove([], floors), { ok: true });
  assert.deepEqual(settleMove([{ objectId: 'terrain', peakDepthM: 0.5 }, { objectId: 'terrain', peakDepthM: 0.2 }], floors), { lift: 0.53 });
  assert.deepEqual(settleMove([{ objectId: 'terrain', peakDepthM: 0.5 }, { objectId: 'wall', peakDepthM: 0.1 }], floors), { move: true });
  assert.deepEqual(settleMove([{ kind: 'actor-self', objectId: 'me', peakDepthM: 0.1 }], floors), { ok: true });
  const spots = fallbackSpots([1, 0, 1]);
  assert.equal(spots.length, 25);
  assert.deepEqual(spots[0], [1, 0, 1]);
  assert.deepEqual(spots[1], [3, 0, 1]);
  assert.ok(isFloorObject({ kind: 'box', name: '地形 1', size: [64, 0.001, 64], assetId: 'terrain-edit-ground-1-1-0' }));
  assert.ok(!isFloorObject({ kind: 'box', name: '桌子', size: [1.2, 0.75, 0.8] }));
});

test('the cast goes to the nearest open ground, not inside the building the camera looks at', async () => {
  const { openSpot, castPositions } = await import('../src/main/lab/world3d.mjs');
  const scene = { cameras: [{ position: [0, 50, 50], target: [0, 0, 0] }], objects: [
    { id: 't', kind: 'box', name: '地形', size: [200, 0.001, 200], transform: { position: [0, 0, 0] } },
    { id: 'tower', kind: 'box', name: '钟楼', size: [1, 1, 1], transform: { position: [0, 0, 0] } },
    { id: 'house', kind: 'box', name: '房子', size: [1, 1, 1], transform: { position: [3, 0, 0] } },
  ] };
  // A 10 m house over the target: the spot is outside its walls with 1.5 m to spare, and near.
  scene.objects.push({ id: 'big', kind: 'box', name: '独栋住宅', size: [10, 6, 10], transform: { position: [0, 0, 0] } });
  const spot = openSpot(scene, [0, 0, 0]);
  const d = Math.hypot(spot[0], spot[2]);
  assert.ok(d >= 6.5 && d <= 10.01 && Math.hypot(spot[0] - 3, spot[2]) - 0.5 >= 1.5, String(spot));
  assert.deepEqual(openSpot({ objects: [] }, [1, 2, 3]), [1, 2, 3]);
  const two = castPositions(scene, 2, { open: true });
  assert.ok(two.every((p) => Math.hypot(p[0], p[2]) >= 3));
});
