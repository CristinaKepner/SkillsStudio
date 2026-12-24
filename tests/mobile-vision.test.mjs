import test from 'node:test';
import assert from 'node:assert/strict';
import { W, H } from '../src/main/reconstruction/vision-core.mjs';
import { validateProgram } from '../src/main/reconstruction/validate.mjs';
import { reconstructVideo } from '../mobile/reconstruct.mjs';

const clip = new File(['private video'], 'hidden.mp4', { type: 'video/mp4' });
const table = { id: 1, type: 'table', box: [.4, .2, .6, .8], confidence: .9 };
const reply = (n, items = () => [table]) => Response.json({ text: JSON.stringify({
  frames: Array.from({ length: n }, (_, i) => ({ f: i + 1, items: items(i) })),
}) });

function image(room) {
  const data = new Uint8ClampedArray(16 * W * H);
  for (let i = 0; i < data.length; i += 4) {
    const x = (i >> 3) % W, y = Math.floor(i / (16 * W));
    let color = y < 58 ? [222, 209, 183] : [88, 101, 112];
    if (x >= 24 && x < 40 && y > 12 && y < 27) color = [32, 84, 146];
    if (x >= 6 && x < 20 && y >= 23 && y < 65) color = [157, 86, 63];
    if (x >= 80 && x < 104 && y >= 29 && y < 62) color = [40, 87, 75];
    if (x >= 36 && x < 76 && y >= 56 && y < 62) color = [200, 130, 50];
    data.set(room ? color : [20, 45, 230], i);
  }
  return { data };
}
const images = [image(true), image(false)];

function browser(t, { duration = 1, cuts = false, width = 1080, height = 1920 } = {}) {
  const state = { encoded: [], calls: [], urls: 0, respond: () => reply(3) };
  const video = new class extends EventTarget {
    videoWidth = width;
    videoHeight = height;
    duration = duration;
    set src(url) {
      assert.equal(url, 'blob:local');
      queueMicrotask(() => this.dispatchEvent(new Event('loadedmetadata')));
    }
    set currentTime(time) {
      state.time = time;
      queueMicrotask(() => this.dispatchEvent(new Event('seeked')));
    }
    pause() {}
    removeAttribute() {}
    load() {}
  }();
  const canvas = {
    getContext: () => ({
      drawImage(...args) { state.draw = args; },
      getImageData: () => images[cuts ? Math.floor(state.time) % 2 : 0],
    }),
    toDataURL(type, quality) {
      state.encoded.push([state.time, type, ...state.draw.slice(3)]);
      if (state.large && quality > .8) return 'data:image/jpeg;base64,' + 'A'.repeat(500004);
      // Synthetic JPEG with removable APP1 and comment segments.
      return 'data:image/jpeg;base64,' + btoa('\xff\xd8\xff\xe1\x00\x08Exif\0\0\xff\xfe\x00\x04hi\xff\xda\xff\xd9');
    },
  };
  const previous = globalThis.document;
  globalThis.document = { createElement: tag => tag === 'video' ? video : canvas };
  t.mock.method(URL, 'createObjectURL', () => { state.urls++; return 'blob:local'; });
  t.mock.method(URL, 'revokeObjectURL', () => { state.urls--; });
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    state.calls.push({ url, body: init.body, urls: state.urls });
    return state.respond(init.signal);
  });
  t.after(() => {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
    assert.equal(state.urls, 0);
    assert.equal(canvas.width + canvas.height, 0);
  });
  return state;
}

test('only explicit per-clip approval enables JPEG extraction and same-origin requests', async t => {
  const state = browser(t);
  const local = await reconstructVideo(clip);
  assert.ok(local.scenes[0].objects.some(o => o.source === 'stable-region'));
  for (const choice of [false, 'true', 1]) {
    const p = await reconstructVideo(clip, { authorize: async () => choice });
    assert.equal(p.provenance.visionStatus.reason, 'declined');
    assert.deepEqual(p.scenes, local.scenes);
  }
  assert.equal(state.encoded.length + state.calls.length, 0);
  const steps = [], signal = new AbortController().signal;
  let info;
  const result = await reconstructVideo(clip, { signal, onProgress: e => steps.push(e),
    authorize: async value => { info = value; return true; } });
  assert.deepEqual(info, { shots: 1, frames: 3, duration: 1, signal });
  assert.deepEqual(state.encoded, [5, 15, 25].map(i => [i / 30, 'image/jpeg', 432, 768]));
  assert.equal(state.calls.length, 1);
  const [{ url, body, urls }] = state.calls;
  assert.equal(url, '/api/vision');
  assert.equal(urls, 0);
  assert.doesNotMatch(body, /private video|hidden\.mp4|video\/mp4|data:image/);
  const blocks = JSON.parse(body).content.filter(x => x.type === 'image');
  assert.equal(blocks.length, 3);
  assert.ok(blocks.every(x => atob(x.source.data) === '\xff\xd8\xff\xda\xff\xd9'));
  assert.deepEqual(result.provenance.visionStatus, { status: 'enhanced', shots: 1, enhancedShots: 1 });
  assert.equal(result.scenes[0].space.basis, 'vision');
  assert.ok(result.scenes[0].objects.some(o => o.role === 'table'));
  assert.ok(!result.scenes[0].objects.some(o => o.source === 'stable-region'));
  assert.ok(validateProgram(result).ok && result.provenance.validation.ok);
  assert.equal(steps[0].progress, 0);
  assert.ok(steps.some(e => e.stage === 'vision-track' && e.batch === 1 && e.batches === 1));
  assert.ok(steps.every((e, i) => !i || e.progress >= steps[i - 1].progress));
  assert.deepEqual(steps.filter(e => e.stage === 'done'), [{ stage: 'done', progress: 1 }]);
});

test('large mobile frames are compressed locally without increasing uploads or sample count', async t => {
  const state = browser(t);
  state.large = true;
  const p = await reconstructVideo(clip, { authorize: () => true });
  assert.equal(p.provenance.visionStatus.status, 'enhanced');
  assert.equal(state.calls.length, 1);
  assert.equal(state.encoded.length, 6);
  assert.equal(new Set(state.encoded.map(row => row[0])).size, 3);
  const images = JSON.parse(state.calls[0].body).content.filter(b => b.type === 'image');
  assert.equal(images.length, 3);
  assert.ok(images.every(b => atob(b.source.data) === '\xff\xd8\xff\xda\xff\xd9'));
});

for (const duration of [13, 120.01]) test('skip consent beyond limits for ' + duration + 's', async t => {
  const state = browser(t, { duration, cuts: duration === 13 });
  const authorize = t.mock.fn(() => true);
  const p = await reconstructVideo(clip, { authorize });
  assert.equal(p.provenance.visionStatus.reason, 'limit');
  assert.equal(p.provenance.visionStatus.shots, duration === 13 ? 13 : 1);
  assert.equal(authorize.mock.callCount() + state.encoded.length + state.calls.length, 0);
});

for (const [duration, cuts, shots, frames] of [[120, false, 1, 3], [12, true, 12, 36], [.04, false, 1, 2]]) {
  test('accurate consent count for ' + duration + 's and ' + shots + ' shots', async t => {
    const state = browser(t, { duration, cuts });
    const authorize = t.mock.fn(() => false);
    const p = await reconstructVideo(clip, { authorize });
    assert.deepEqual(authorize.mock.calls[0].arguments[0], { shots, frames, duration, signal: undefined });
    assert.equal(p.provenance.visionStatus.reason, 'declined');
    assert.equal(state.encoded.length + state.calls.length, 0);
  });
}

test('empty observations and gateway errors preserve the layered local result', async t => {
  const state = browser(t);
  const local = await reconstructVideo(clip);
  for (const reason of ['empty', 'offline', 'rate', 'auth', 'busy', 'config', 'timeout', 'failed']) {
    state.respond = () => {
      if (reason === 'empty') return reply(3, () => []);
      if (reason === 'offline') throw new TypeError('private details');
      return Response.json({ error: reason === 'failed' ? 'private details' : reason });
    };
    const result = await reconstructVideo(clip, { authorize: () => true });
    assert.deepEqual(result.provenance.visionStatus, { status: 'local', shots: 1, enhancedShots: 0, reason });
    assert.deepEqual(result.scenes, local.scenes);
    assert.doesNotMatch(JSON.stringify(result), /private details|base64/);
  }
});

test('partial results preserve timing and local geometry in uncovered scenes', async t => {
  const state = browser(t, { duration: 2, cuts: true, width: 640, height: 360 });
  state.respond = () => reply(6, i => i < 3 ? [] : [table]);
  const p = await reconstructVideo(clip, { authorize: () => true });
  assert.deepEqual(p.provenance.visionStatus, { status: 'enhanced', shots: 2, enhancedShots: 1, reason: 'partial' });
  assert.deepEqual(state.encoded[0].slice(2), [640, 360]);
  assert.deepEqual(p.scenes.map(s => s.shots.map(k => [k.start, k.end])), [[[0, 1]], [[1, 2]]]);
  assert.ok(p.scenes[0].objects.some(o => o.source === 'stable-region'));
  assert.equal(p.scenes[1].space.basis, 'vision');
});

test('location evidence can join raw shots before shared space is solved', async t => {
  const state = browser(t, { duration: 2, cuts: true });
  state.respond = () => Response.json({ text: JSON.stringify({
    frames: Array.from({ length: 6 }, (_, i) => ({ f: i + 1, location: 1, items: [table] })),
  }) });
  const p = await reconstructVideo(clip, { authorize: () => true });
  assert.equal(p.provenance.vision.regrouped, true);
  assert.equal(p.scenes.length, 1);
  assert.deepEqual(p.scenes[0].shots.map(k => [k.start, k.end]), [[0, 1], [1, 2]]);
  assert.equal(p.scenes[0].space.basis, 'vision');
  assert.ok(!p.scenes[0].objects.some(o => o.source === 'stable-region'));
});

test('a gateway failure after a good batch preserves its cause and stops requests', async t => {
  const state = browser(t, { duration: 9, cuts: true });
  state.respond = () => state.calls.length === 1 ? reply(12) : Response.json({ error: 'rate' });
  const p = await reconstructVideo(clip, { authorize: () => true });
  assert.equal(state.calls.length, 2);
  assert.deepEqual(p.provenance.visionStatus, { status: 'enhanced', shots: 9, enhancedShots: 4, reason: 'rate' });
  assert.ok(p.scenes.at(-1).objects.some(o => o.source === 'stable-region'));
  assert.equal(p.scenes.at(-1).shots.at(-1).end, 9);
});

test('cancellation at consent, extraction and request rejects without a fallback', async t => {
  const state = browser(t);
  for (const stage of ['consent', 'vision-frames', 'request']) {
    const controller = new AbortController();
    state.respond = () => { controller.abort(); return reply(3); };
    const steps = [];
    await assert.rejects(reconstructVideo(clip, { signal: controller.signal,
      authorize() {
        if (stage !== 'consent') return true;
        queueMicrotask(() => controller.abort());
        return new Promise(() => {});
      },
      onProgress(e) { steps.push(e.stage); if (e.stage === stage) controller.abort(); },
    }), { name: 'AbortError' });
    assert.ok(!steps.includes('done'));
    assert.equal(state.urls, 0);
    assert.equal(state.calls.length, stage === 'request' ? 1 : 0);
  }
});
