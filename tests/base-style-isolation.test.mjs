import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { produce, estimate } from '../src/main/lab/produce.mjs';
import { LabStore } from '../src/main/lab/store.mjs';

for (const legacy of [true, false]) test(`base media requests isolate animation style (${legacy ? 'saved mixed plan' : 'split plan'})`, async t => {
  const ws = await fs.mkdtemp(path.join(os.tmpdir(), 'style-routing-'));
  t.after(() => fs.rm(ws, { recursive: true, force: true }));
  const store = new LabStore(ws);
  const p = store.create();
  const shot = { n: 1, seconds: 4, executor: 'video', what: 'Spacecraft approaching the moon', setting: 'moon', characters: ['pilot'] };
  p.plan = { director: { style_anchor: 'Film grain; BLUEPRINT labels and CAPTION blocks', ...(legacy ? {} : { base_style: 'Archival film grain', motion_style: 'BLUEPRINT with CAPTION typography' }), characters: [{ id: 'pilot', name: 'Pilot' }], settings: [{ id: 'moon', name: 'Moon' }] }, shots: [shot] };
  const old = store.rel(p.id, 'keyframes', '01.png');
  const oldRef = store.rel(p.id, 'refs', 'char-pilot.png');
  for (const rel of [old, oldRef]) { await fs.mkdir(path.dirname(store.abs(rel)), { recursive: true }); await fs.writeFile(store.abs(rel), 'OLD_CONTAMINATED_IMAGE'); }
  p.assets.keyframes[1] = old;
  p.assets.characters.pilot = oldRef;
  const images = [], videos = [];
  const ctx = { project: p, store, settings: { get: () => '' }, emit() {}, save() {}, moss: {
    async generateImage(req) { images.push(req); await fs.writeFile(req.file, 'CLEAN_IMAGE'); },
    async generateVideo(req) { videos.push(req); return { taskId: 'offline-test' }; },
  } };
  await produce(ctx, 'clips', [1]);
  assert.equal(videos[0].assets, undefined, 'a clips-only request must not reuse a legacy first frame');
  delete p.assets.clips[1];
  assert.equal(estimate(p, 'keyframes', [1]).images, 3);
  await produce(ctx, 'keyframes', [1]);
  await produce(ctx, 'clips', [1]);
  assert.equal(images.length, 3);
  for (const { prompt } of [...images, ...videos]) {
    assert.doesNotMatch(prompt, /BLUEPRINT|CAPTION/);
    assert.match(prompt, legacy ? /Natural cinematic photography/ : /Archival film grain/);
  }
  const clean = `data:image/png;base64,${Buffer.from('CLEAN_IMAGE').toString('base64')}`;
  assert.deepEqual(images[2].images, [clean, clean]);
  assert.deepEqual(videos[1].assets, [{ role: 'first_frame', url: clean }]);
  assert.equal(await fs.readFile(store.abs(old), 'utf8'), 'OLD_CONTAMINATED_IMAGE');
  assert.equal(await fs.readFile(store.abs(oldRef), 'utf8'), 'OLD_CONTAMINATED_IMAGE');
});
