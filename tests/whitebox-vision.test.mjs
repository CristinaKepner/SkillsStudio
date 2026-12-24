import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeClient } from '../src/main/llm.mjs';
import { findTools } from '../src/main/media/tools.mjs';
import { validateProgram } from '../src/main/reconstruction/validate.mjs';
import { traceScope } from '../src/main/trace.mjs';
import { refineWhitebox } from '../src/main/whitebox-vision.mjs';

const ffmpeg = findTools().ffmpeg;
const model = 'mock-model';
const camera = t => ({ t, position: [0, 1, 5], target: [0, 1, 0], fov: 90 });
function draft(n = 1, length = 1) {
  const shots = Array.from({ length: n }, (_, i) => ({
    id: 'shot-' + i, name: 'cut', start: i * length, end: (i + 1) * length, camera: [camera(i * length)],
  }));
  return {
    version: 1, title: 'private-title', width: 160, height: 120, duration: n * length, fps: 12,
    scenes: [{ id: 'scene', name: 'set', shots, objects: [
      { id: 'vision-1-1', name: 'keep', kind: 'plane', position: [0, 0, 0], size: [10, .1, 12] },
    ] }], provenance: { mode: 'video' },
  };
}

const bottle = x => ({ id: 1, type: 'bottle', box: [x - .1, .25, x + .1, .75], confidence: .8 });
const reply = (start, count, items) => JSON.stringify({
  frames: Array.from({ length: count }, (_, i) => ({ f: start + i, items: items(i) })),
});
const mock = complete => ({ messages: { create: async (params, opts) => ({
  content: [{ type: 'text', text: await complete(params.messages[0].content, opts) }],
}) } });

test('vision requires an explicit client, a local file and a short valid timeline', async () => {
  const client = mock(() => assert.fail('unexpected request'));
  await assert.rejects(refineWhitebox(draft(), { model }), /Configure/);
  await assert.rejects(refineWhitebox(draft(), { client, model, file: 'relative' }), /local video/);
  await assert.rejects(refineWhitebox(draft(13), { client, model }), /12 shots/);
  await assert.rejects(refineWhitebox(draft(1, 121), { client, model }), /120 seconds/);
  await assert.rejects(refineWhitebox(draft(), { client, model, signal: AbortSignal.abort() }), { name: 'AbortError' });
});

test('opt-in reconstruction with generated footage and offline model stubs', { skip: !ffmpeg }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'vision-test-'));
  t.after(() => rm(dir, { force: true, recursive: true }));
  const file = join(dir, 'private-clip.mp4');
  execFileSync(ffmpeg, ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=160x120:r=12:d=12',
    '-threads', '1', '-c:v', 'mpeg4', file]);
  const opts = { ffmpeg, model, file };

  function splitDraft(count, sizes) {
    const p = draft(count);
    const shots = p.scenes[0].shots;
    p.scenes = sizes.map((n, i) => ({
      id: 's' + i, name: 'scene ' + i, shots: shots.splice(0, n),
      objects: [{ id: 'edge' + i, name: 'proxy', kind: 'box', position: [0, 1, -3], size: [1, 2, 1], source: 'edge-layout' }],
    }));
    p.provenance.sceneGrouping = 'automatic';
    return p;
  }
  const table = { id: 10, type: 'table', box: [.1, .5, .8, .9] };
  const window = { id: 11, type: 'window', box: [.2, .1, .8, .5] };
  function spaces(locations, items = () => [table], inspect = () => {}) {
    return mock(content => {
      const text = content.filter(c => c.type === 'text').map(c => JSON.parse(c.text));
      const targets = text.filter(t => t.target);
      inspect(text, targets[0].shot);
      return JSON.stringify({ frames: targets.map(({ target: f, shot, mode }) => ({
        f, location: mode === 'MAIN' ? locations[shot - 1] : 555,
        items: mode === 'MAIN' ? items(shot) : [],
      })) });
    });
  }

  await t.test('joins adjacent reverse angles across batches, splits spaces, preserves chronological returns', async () => {
    const p = splitDraft(6, [1, 3, 2]);
    const locations = [1, 1, 2, 2, 2, 1];
    const client = spaces(locations, () => [table, window], (text, shot) => {
      if (shot === 5) {
        assert.equal(text[0].known[10], 'table');
        assert.equal(text[1].reference, 11);
        assert.equal(text[1].location, 2);
        assert.equal(text[1].items[0].id, 10);
      }
    });
    const out = await refineWhitebox(p, { ...opts, client });
    assert.deepEqual(out.scenes.map(s => s.shots.map(x => x.location)), [[1, 1], [2, 2, 2], [1]]);
    assert.deepEqual(out.scenes.flatMap(s => s.shots).map(({ location, ...x }) => x), p.scenes.flatMap(s => s.shots));
    assert.equal(out.provenance.vision.regrouped, true);
    // Keep one track per shot until the shared-space pass.
    for (const scene of out.scenes) {
      const tables = scene.objects.filter(o => o.trackId === 10);
      assert.equal(tables.length, scene.shots.length);
      assert.ok(tables.every(o => o.keys[0].t === scene.shots[0].start));
      assert.equal(scene.objects.filter(o => o.source === 'assumed').length, 1);
    }
    assert.ok(validateProgram(out).ok);
  });

  await t.test('without valid locations, one repeated table cannot override a cut but two fixtures can', async () => {
    const p = splitDraft(3, [1, 1, 1]);
    const client = spaces([0, 'secret', 10000], shot => shot === 1 ? [table] : [table, window]);
    const out = await refineWhitebox(p, { ...opts, client });
    assert.deepEqual(out.scenes.map(s => s.shots.length), [1, 2]);
    assert.ok(out.scenes.flatMap(s => s.shots).every(shot => !Object.hasOwn(shot, 'location')));
    assert.doesNotMatch(JSON.stringify(out), /secret/);
  });

  await t.test('keeps explicit boundaries, manual people and legacy tracks without sending them', async () => {
    const p = splitDraft(3, [2, 1]);
    p.provenance.sceneGrouping = 'provided';
    const people = ['provided', 'actor-mark', 'vision', 'yunet'].map((source, i) => ({
      id: 'manual-' + i, name: 'private-name', source, kind: 'person',
      position: [1, 1, 1], size: [.5, 2, .5], keys: [{ t: 0, position: [1, 1, 1] }, { t: 1, position: [1, 1, 1], visible: false }],
    }));
    p.scenes[0].objects.push(...people);
    const client = spaces([1, 2, 2], () => [table], text => assert.doesNotMatch(JSON.stringify(text), /private-name|manual-/));
    const out = await refineWhitebox(p, { ...opts, client });
    assert.deepEqual(out.scenes.map(s => s.shots), p.scenes.map(s => s.shots));
    assert.deepEqual(out.scenes[0].objects.filter(o => o.kind === 'person'), people);
    assert.equal(out.provenance.vision.regrouped, false);
    assert.deepEqual(out.provenance.vision.batches[0].frames.filter(f => f.location).map(f => f.location), [1, 2, 2]);
  });

  await t.test('an imported complete v1 program keeps existing camera, tracks and scene boundaries', async () => {
    const p = splitDraft(2, [2]);
    const scene = p.scenes[0];
    scene.objects.push({ id: 'old', name: 'saved edit', kind: 'box', source: 'vision',
      position: [1, 1, 1], size: [1, 2, 1], keys: [{ t: 0, position: [1, 1, 1] }, { t: 1, position: [1, 1, 1], visible: false }] });
    const out = await refineWhitebox(p, { ...opts, preserveProgram: true, client: spaces([1, 2]) });
    assert.equal(out.scenes.length, 1);
    assert.deepEqual(out.scenes[0].shots, scene.shots);
    assert.deepEqual(out.scenes[0].objects.slice(0, 2), scene.objects);
    assert.equal(out.scenes[0].objects.length, 4);
  });

  await t.test('repair and reference prompts never echo rejected IDs, labels or support links', async () => {
    let calls = 0;
    const client = mock(content => {
      const context = content.filter(c => c.type === 'text').map(c => JSON.parse(c.text));
      const targets = context.filter(c => c.target);
      calls++;
      if (calls > 1) {
        assert.doesNotMatch(JSON.stringify(context), /private-label|4567|actor|pose|"on"/);
        if (calls === 2) assert.ok(context[0].correction.prior);
        if (calls === 3) assert.ok(context[1].reference);
      }
      return JSON.stringify({ frames: targets.map(({ target: f }) => ({
        f, location: 1, items: [
          { id: 4567, type: 'actor', name: 'private-label', box: [0, 0, .2, .8], pose: 'sit' },
          { ...table, on: 4567 }, ...(calls === 1 ? [table] : []),
        ],
      })) });
    });
    const out = await refineWhitebox(splitDraft(5, [5]), { ...opts, client });
    assert.equal(calls, 3);
    assert.doesNotMatch(JSON.stringify(out), /private-label|4567|actor|pose|"on"/);
    assert.equal(out.scenes[0].objects.filter(o => o.role === 'table').length, 5);
  });

  await t.test('preserves uncovered background, timing and cameras after partial resegmentation', async () => {
    const p = splitDraft(6, [3, 3]);
    const client = spaces([1, 2, 2, 2], () => [window], (_, shot) => {
      if (shot === 5) throw new Error('provider error');
    });
    const out = await refineWhitebox(p, { ...opts, client });
    assert.equal(out.provenance.vision.enhancedShots, 4);
    assert.equal(out.provenance.vision.batches[1].failed, true);
    assert.deepEqual(out.scenes.map(s => s.shots.length), [1, 5]);
    assert.deepEqual(out.scenes[1].shots.slice(-2), p.scenes[1].shots.slice(-2));
    const proxies = out.scenes[1].objects.filter(o => o.source === 'edge-layout');
    assert.equal(proxies.length, 1);
    assert.deepEqual(proxies[0].keys.map(k => k.visible), [false, false, false, true, true]);
    assert.ok(validateProgram(out).ok);
  });

  await t.test('a location-only result can split a room even with no usable props', async () => {
    const p = splitDraft(2, [2]);
    const out = await refineWhitebox(p, { ...opts, client: spaces([1, 2], () => []) });
    assert.equal(out.scenes.length, 2);
    assert.equal(out.provenance.vision.enhancedShots, 2);
    assert.ok(validateProgram(out).ok);
  });

  await t.test('uses the configured adapter, camera interpolation and absolute keys without disclosing text', async () => {
    const p = draft(2);
    p.scenes[0].shots[0].camera.push({ ...camera(1), position: [1, 1, 5], target: [1, 1, 0] });
    const before = structuredClone(p);
    const requests = [], traces = [], progress = [];
    const client = makeClient({ provider: 'openai', fetchImpl: async (_, { body }) => {
      requests.push(body);
      const content = reply(1, 6, i => i === 1 ? [] : [
        bottle(.5), { id: 91, type: 'actor', raw: 'discard-me', box: [0, 0, .2, .8] }, { id: 2, type: 'ball', confidence: .6, box: [.2, .4, .3, .5] },
      ]);
      return Response.json({ choices: [{ message: { content } }] });
    } });
    const out = await traceScope.run(e => traces.push(e), () =>
      refineWhitebox(p, { ...opts, client, onProgress: e => progress.push(e.progress) }));
    assert.deepEqual(p, before);
    assert.deepEqual(out.scenes[0].shots, before.scenes[0].shots);
    assert.ok(validateProgram(out).ok);
    assert.equal(out.provenance.mode, 'video');
    assert.equal(requests.length, 1);
    assert.doesNotMatch(requests[0], /private-clip|private-title/);
    const images = JSON.parse(requests[0]).messages[1].content.filter(x => x.type === 'image_url');
    assert.equal(images.length, 6);
    assert.ok(images.every(x => x.image_url.url.startsWith('data:image/jpeg;base64,/9j/')));
    assert.deepEqual(traces, []);
    assert.doesNotMatch(JSON.stringify(out), /discard-me|private-clip|base64|mock-model/);
    assert.equal(progress.at(-1), 1);
    const [floor, a, ball, b] = out.scenes[0].objects;
    assert.equal(floor.name, 'keep');
    assert.equal(ball.kind, 'sphere');
    assert.equal(a.kind, 'cylinder');
    assert.equal(a.trackId, b.trackId);
    assert.notEqual(a.id, b.id);
    assert.ok(out.scenes[0].objects.every(o => o.kind !== 'person'));
    assert.deepEqual(a.position, [.166667, 1, 4.68]);
    assert.equal(a.keys.at(-1).t, 1);
    assert.ok(a.keys.some(k => !k.visible && k.t < .5));
    assert.equal(b.keys[0].visible, false);
    assert.equal(b.keys[1].t, 1);
  });

  await t.test('checks static reprojection, supplies numerical feedback and prefers the corrected track', async () => {
    const calls = [];
    const client = mock(content => {
      calls.push(JSON.parse(content[0].text));
      return reply(1, 3, i => [{ ...bottle(calls.length === 1 && i === 1 ? .8 : .3), type: 'door' }]);
    });
    const out = await refineWhitebox(draft(), { ...opts, client });
    assert.equal(calls.length, 2);
    assert.equal(calls[1].correction.issues[0].code, 'projection-error');
    assert.ok(calls[1].correction.issues[0].fractionOfHeight > .6);
    const batch = out.provenance.vision.batches[0];
    assert.equal(batch.selected, 1);
    assert.equal(batch.attempts[1].meanError, 0);
    assert.equal(out.scenes[0].objects[1].role, 'door');
  });

  await t.test('keeps a valid first fit if correction is malformed, rejects two invalid replies', async () => {
    let calls = 0;
    const client = mock(() => ++calls === 1 ? reply(1, 3, i => [{ ...bottle(i === 1 ? .9 : .1), type: 'door' }])
      : 'not JSON');
    const out = await refineWhitebox(draft(1, .25), { ...opts, client });
    assert.equal(calls, 2);
    assert.equal(out.provenance.vision.batches[0].selected, 0);
    const bad = mock(() => {
      calls++;
      return reply(1, 3, () => [{ ...bottle(.5), confidence: -1 }]);
    });
    await assert.rejects(refineWhitebox(draft(), { ...opts, client: bad }), /Invalid vision observations/);
    assert.equal(calls, 4);
  });

  await t.test('falls back on failed repair, but never swallows cancellation during repair', async () => {
    for (const cancel of [false, true]) {
      const ac = new AbortController();
      let calls = 0;
      const client = mock(() => {
        if (++calls === 1) return reply(1, 3, i => [{ ...bottle(i === 1 ? .9 : .1), type: 'door' }]);
        if (cancel) ac.abort();
        throw new Error('private-error');
      });
      const job = refineWhitebox(draft(1, .25), { ...opts, client, signal: ac.signal });
      if (cancel) await assert.rejects(job, { name: 'AbortError' });
      else {
        const out = await job;
        const batch = out.provenance.vision.batches[0];
        assert.equal(batch.selected, 0);
        assert.equal(batch.attempts[1].issues[0].code, 'correction-request-failed');
        assert.doesNotMatch(JSON.stringify(out), /private-error/);
      }
      assert.equal(calls, 2);
    }
  });

  await t.test('bounds all batches, reused reference images and retries across scene cuts', async () => {
    const p = draft(12);
    p.scenes.push({ id: 'next', name: 'next', objects: [], shots: p.scenes[0].shots.splice(4) });
    let calls = 0, images = 0;
    const contexts = [];
    const client = mock(content => {
      contexts.push(JSON.parse(content[0].text));
      images += content.filter(b => b.type === 'image').length;
      const batch = Math.floor(calls++ / 2);
      return reply(batch * 12 + 1, 12, i => {
        const item = { ...bottle(.5), id: 1 + (i % 2) };
        return calls % 2 === 1 ? [item, item] : [item];
      });
    });
    const out = await refineWhitebox(p, { ...opts, client });
    assert.equal(images, 80);
    assert.equal(calls, 6);
    assert.equal(out.provenance.vision.frames, 36);
    assert.equal(out.provenance.vision.requests, calls);
    assert.equal(out.provenance.vision.imagesSent, images);
    assert.equal(contexts[2].known[1], 'bottle');
    assert.equal(contexts[5].correction.issues[0].code, 'invalid-or-duplicate-id');
    assert.equal(out.scenes[1].objects[0].trackId, 1);
    assert.ok(validateProgram(out).ok);
  });

  await t.test('persists dense MAIN scenery within its cut and masks only replaced automatic proxies', async () => {
    const p = draft(2);
    const scene = p.scenes[0];
    const obj = { kind: 'box', name: 'mass', position: [1, 1, 0], size: [1, 2, 1] };
    const manual = { ...obj, id: 'manual', source: 'provided' };
    scene.objects.push(manual, { ...obj, id: 'bg', source: 'edge-layout' });
    for (const shot of scene.shots) scene.objects.push({
      ...obj, id: shot.id + '-motion', source: 'motion-residual', keys: [
        { t: shot.start, position: obj.position, visible: true },
        { t: shot.end, position: obj.position, visible: false },
      ],
    });
    const types = ['shelf', 'cabinet', 'monitor', 'lamp', 'rug', 'stairs', 'plant', 'table', 'chair'];
    const client = mock(content => {
      const targets = content.filter(x => x.type === 'text').slice(1).map(x => JSON.parse(x.text));
      assert.deepEqual(targets.map(x => x.mode), ['TRACK', 'MAIN', 'TRACK', 'TRACK', 'MAIN', 'TRACK']);
      return reply(1, 6, i => i >= 3 ? [] : [
        bottle(.3), { ...bottle(.7), id: 2 }, ...(i !== 1 ? [] : types.map((type, j) => ({
          id: j + 3, type, box_2d: [300, j * 100, 900, j * 100 + 95], c: .8, layer: 'far',
        }))),
      ]);
    });
    const out = await refineWhitebox(p, { ...opts, client });
    const objects = out.scenes[0].objects;
    assert.deepEqual(out.scenes[0].shots, scene.shots);
    assert.deepEqual(objects.find(o => o.id === manual.id), manual);
    assert.deepEqual(objects.find(o => o.id === 'bg').keys.map(k => k.visible), [false, true]);
    assert.deepEqual(objects.filter(o => o.source === 'motion-residual').map(o => o.id), ['shot-1-motion']);
    assert.equal(objects.filter(o => o.role === 'bottle').length, 2);
    for (const role of types) {
      const o = objects.find(o => o.role === role);
      assert.deepEqual(o.keys.map(k => [k.t, k.visible]), [[0, true], [1, false]]);
      assert.equal(o.observations.length, 1);
    }
    assert.ok(validateProgram(out).ok);
  });

  await t.test('keeps previous batches and unprocessed proxies on a later provider failure', async () => {
    const p = draft(5);
    let calls = 0;
    const client = mock(() => {
      if (++calls > 1) throw new Error('private-error');
      return reply(1, 12, () => [bottle(.5)]);
    });
    const out = await refineWhitebox(p, { ...opts, client });
    assert.equal(out.scenes[0].objects.filter(o => o.source === 'vision').length, 4);
    assert.equal(out.provenance.vision.batches[1].failed, true);
    assert.doesNotMatch(JSON.stringify(out), /private-error/);
    assert.equal(calls, 2);
  });

  await t.test('handles cancellation, decode failure and provider errors without automatic HTTP retries', async () => {
    const ac = new AbortController();
    const client = mock((_, opts) => {
      ac.abort();
      opts.signal.throwIfAborted();
    });
    await assert.rejects(refineWhitebox(draft(), { ...opts, client, signal: ac.signal }), { name: 'AbortError' });
    await assert.rejects(refineWhitebox(draft(), { ...opts, client, ffmpeg: join(dir, 'missing') }), /extract video frame/);
    let calls = 0;
    const broken = makeClient({ provider: 'openai', fetchImpl: async () => {
      calls++;
      return new Response('private-error', { status: 503 });
    } });
    await assert.rejects(refineWhitebox(draft(), { ...opts, client: broken }), err =>
      /Vision request failed/.test(err.message) && !err.message.includes('private-error'));
    assert.equal(calls, 1);
  });
});
