import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { LabStore } from '../src/main/lab/store.mjs';
import { produce } from '../src/main/lab/produce.mjs';
import { createMoss } from '../src/main/media/moss.mjs';

for (const ratio of ['16:9', '9:16', '1:1']) test(`Lab uses ${ratio} in image and video request bodies with and without a first frame`, async t => {
  const ws = await fs.mkdtemp(path.join(os.tmpdir(), 'lab-ratio-'));
  t.after(() => fs.rm(ws, { recursive: true, force: true }));
  const store = new LabStore(ws), project = store.create({ ratio });
  project.plan = { director: { characters: [], settings: [] }, shots: [{ n: 1, what: 'Landscape', seconds: 4 }] };
  const requests = [];
  const api = createMoss({ base: 'https://fixture.invalid', keys: ['fixture'], fetchImpl: async (url, opts) => {
    if (url.endsWith('/models')) return Response.json({ data: [] });
    requests.push(JSON.parse(opts.body));
    return Response.json(url.endsWith('/videos') ? { id: 'task' } : { data: [{ b64_json: 'cG5n' }] });
  } });
  const ctx = { project, store, settings: { get: () => undefined }, emit() {}, save() {}, moss: {
    generateImage: api.generateImage,
    generateVideo: async opts => ({ taskId: await api.submitVideo(opts) }),
  } };
  await produce(ctx, 'keyframes');
  await produce(ctx, 'clips');
  delete project.assets.keyframes[1];
  delete project.assets.clips[1];
  await produce(ctx, 'clips');
  const [image, framed, textOnly] = requests;
  const [w, h] = image.size.split('x').map(Number), [rw, rh] = ratio.split(':').map(Number);
  assert.equal(w * rh, h * rw, `wrong image size ${image.size}`);
  assert.equal(framed.assets[0].role, 'first_frame');
  assert.equal(framed.ratio, ratio);
  assert.equal(textOnly.assets, undefined);
  assert.equal(textOnly.ratio, ratio);
});
