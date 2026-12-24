import test from 'node:test';
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { createAnalysis, toRaster } from '../mobile/video-analysis.mjs';
import { W, H } from '../src/main/reconstruction/vision-core.mjs';
import { validateProgram } from '../src/main/reconstruction/validate.mjs';
import { reconstructVideo } from '../mobile/reconstruct.mjs';

function rgba(color) {
  const bytes = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const rgb = color(x, y);
    bytes.set(Array.isArray(rgb) ? [...rgb, 255] : [rgb, rgb, rgb, 255], 4 * (y * W + x));
  }
  return bytes;
}

function room(x, y) {
  return y > 60 ? 128 : x < 24 ? 35 : x < 50 ? 185 : x < 85 ? 75 : x < 110 ? 165 : 45;
}

const wide = rgba(room);
const close = rgba((x, y) => room(x * .7 + 22, y * .8 + 8));
const other = rgba(() => [3, 25, 235]);
const blank = rgba(() => 230);

function measure(frames, portrait = false) {
  const job = createAnalysis({ title: 'clip', duration: frames.length / 6, fps: 30,
    width: portrait ? 720 : 1280, height: portrait ? 1280 : 720 });
  frames.forEach((frame, i) => job.push(i / 6, toRaster(frame)));
  const result = job.finish();
  assert.ok(validateProgram(result).ok);
  return result;
}

test('cut to a closer view retains the same set, then a different palette starts a new scene', () => {
  const clip = [wide, close, other].flatMap(frame => Array(6).fill(frame));
  const result = measure(clip, true);
  assert.deepEqual(result.scenes.map(s => s.shots.map(k => k.start)), [[0, 1], [2]]);
  const [a, b, c] = result.provenance.trace;
  assert.equal(a.similarity, null);
  assert.ok(b.similarity >= .6);
  assert.ok(c.similarity < .6);
  assert.ok(a.layout.length > 2 && b.layout.length > 2);
  assert.notDeepEqual(a.layout, b.layout);
  assert.deepEqual(c.layout, []);
  assert.equal(c.camera, 'fixed-prior');
  assert.deepEqual(result.scenes.flatMap(s => s.shots).map(s => s.id), [a, b, c].map(s => s.shotId));
});

test('global texture translation is camera evidence, using display aspect and absolute times', () => {
  const frames = Array.from({ length: 12 }, (_, i) => rgba((x, y) => {
    const u = x - i * 3;
    return 125 + 28 * Math.sin(u * .3 + y * .2) + 30 * Math.sin(y * .8 - u * .15);
  }));
  const width = portrait => {
    const p = measure(frames, portrait);
    assert.equal(p.provenance.trace.length, 1);
    assert.equal(p.provenance.trace[0].camera, 'flow');
    const camera = p.scenes[0].shots[0].camera;
    assert.equal(camera.at(-1).t, 11 / 6);
    assert.ok(camera.at(-1).position[0] < -.3);
    return camera.at(-1).position[0];
  };
  assert.ok(Math.abs(width(false) / width(true) - (1280 / 720) ** 2) < .001);
});

test('suppress flashes, transient foreground and unsupported geometry', () => {
  const transient = rgba((x, y) => x > 45 && x < 65 ? 230 : room(x, y));
  const job = measure([transient, wide, wide, blank, wide, wide, wide, wide]);
  assert.equal(job.provenance.trace.length, 1);
  assert.deepEqual(job.provenance.trace[0].layout, measure([wide]).provenance.trace[0].layout);
  assert.deepEqual(measure([blank]).provenance.trace[0].layout, []);
  const texture = rgba((x, y) => (x + y) % 2 ? 30 : 250);
  assert.deepEqual(measure([texture]).provenance.trace[0].layout, []);
});

test('a fast pan along flat walls is continuous while isolated movement does not shift the set', () => {
  const pan = measure(Array.from({ length: 12 }, (_, i) =>
    rgba((x, y) => room((x + W - i * 8) % W, y))));
  assert.equal(pan.provenance.trace.length, 1);
  assert.equal(pan.provenance.trace[0].camera, 'flow');
  const moving = measure(Array.from({ length: 8 }, (_, i) =>
    rgba((x, y) => Math.abs(x - 55 - i * 2) < 10 && Math.abs(y - 40) < 12 ? 230 : 20)));
  assert.equal(moving.provenance.trace.length, 1);
  assert.equal(moving.provenance.trace[0].camera, 'fixed-prior');
});

function browser(t, { error, stall } = {}) {
  const state = { frames: 0, urls: 0 };
  const video = new class extends EventTarget {
    videoWidth = 540;
    videoHeight = 960;
    duration = 2;
    set src(value) {
      assert.equal(value, 'blob:local');
      queueMicrotask(() => this.dispatchEvent(new Event('loadedmetadata')));
    }
    set currentTime(value) {
      state.time = value;
      if (!stall) queueMicrotask(() => this.dispatchEvent(new Event(error ? 'error' : 'seeked')));
    }
    pause() { state.paused = true; }
    removeAttribute(key) { state.removed = key; }
    load() { state.released = true; }
  }();
  const canvas = { getContext: () => ({
    drawImage(v, x, y, w, h) {
      state.frames++;
      assert.equal(v, video);
      assert.deepEqual([x, y, w, h], [0, 0, W * 2, H * 2]);
    },
    getImageData() {
      const src = state.time < 1 ? wide : close;
      const data = new Uint8ClampedArray(16 * W * H);
      for (let i = 0; i < data.length; i++) {
        data[i] = src[(Math.floor(i / (16 * W)) * W + (i >> 3) % W) * 4 + i % 4];
      }
      return { data };
    },
  }) };
  t.mock.method(URL, 'createObjectURL', () => { state.urls++; return 'blob:local'; });
  t.mock.method(URL, 'revokeObjectURL', url => { assert.equal(url, 'blob:local'); state.urls--; });
  t.mock.method(globalThis, 'fetch', () => assert.fail('unexpected network request'));
  const original = globalThis.document;
  globalThis.document = { createElement: name => name === 'video' ? video : canvas };
  t.after(() => {
    if (original === undefined) delete globalThis.document;
    else globalThis.document = original;
  });
  return { state, cleaned() {
    assert.equal(state.urls, 0);
    assert.equal(state.removed, 'src');
    assert.ok(state.paused && state.released);
    assert.equal(canvas.width + canvas.height, 0);
    for (const event of ['error', 'loadedmetadata', 'seeked']) assert.equal(getEventListeners(video, event).length, 0);
  } };
}

const local = new File(['local test frames'], 'clip.mp4', { type: 'video/mp4' });

test('browser smoke returns a shared, serializable v1 and releases the decoder', async t => {
  const { state, cleaned } = browser(t);
  const steps = [];
  const result = await reconstructVideo(local, { onProgress: event => steps.push(event.progress) });
  assert.ok(validateProgram(JSON.parse(JSON.stringify(result))).ok);
  assert.deepEqual([result.width, result.height], [540, 960]);
  assert.equal(result.scenes.length, 1);
  assert.equal(result.scenes[0].shots.length, 2);
  assert.equal(result.provenance.trace.length, 2);
  assert.ok(result.scenes[0].objects.some(o => o.kind === 'box' && o.shared && !o.keys && o.sourceShots.length === 2));
  assert.ok(result.scenes[0].shots[1].camera[0].fov < result.scenes[0].shots[0].camera[0].fov);
  assert.ok(result.scenes[0].objects.every(o => o.kind !== 'person' && o.source !== 'motion-residual'));
  assert.equal(steps[0], 0);
  assert.equal(steps.at(-1), 1);
  assert.ok(steps.every((p, i) => !i || p >= steps[i - 1]));
  assert.equal(state.frames, 12);
  cleaned();
});

test('reject network playlists, paths, empty files and pre-cancelled jobs before opening media', async () => {
  await assert.rejects(reconstructVideo('https://invalid/clip.mp4'), /本机视频/);
  await assert.rejects(reconstructVideo(new Blob([])), /非空/);
  await assert.rejects(reconstructVideo(new Blob(['#EXTM3U\n'])), /播放列表/);
  await assert.rejects(reconstructVideo(local, { signal: AbortSignal.abort() }), { name: 'AbortError' });
});

test('abort pending seek detaches all event listeners and releases local URL', async t => {
  const controller = new AbortController();
  const { cleaned } = browser(t, { stall: true });
  const pending = reconstructVideo(local, { signal: controller.signal });
  setImmediate(() => controller.abort());
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
  cleaned();
});

test('decoder failure still releases the media element, canvas and URL', async t => {
  const { cleaned } = browser(t, { error: true });
  await assert.rejects(reconstructVideo(local), /无法解码/);
  cleaned();
});
