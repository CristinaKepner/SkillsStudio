import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

import {
  isPreviewPath, isLongformPath, isLongformText, isLongformStream, isServablePreview,
  rangeHeaders, parseRange, streamHeaders, contentTypeOf, remoteUrlFor, streamRemote, MAX_LONGFORM_TEXT,
  guardedStream, resolveRange, serveFileRange,
} from '../src/main/longform-media.mjs';
import os from 'node:os';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('longform paths: accepts clips, stills and text data', () => {
  for (const p of [
    'longform/wb-flova-01/full.mp4',
    'longform/wb-flova-01/compare.mp4',
    'longform/wb-flova-08/segments/SEG_03/whitebox.mp4',
    'longform/wb-case-01/sheet.jpg',
    'longform/wb-case-01/poster.webp',
    'longform/wb-flova-01/manifest.json',
    'longform/wb-flova-01/prompts.jsonl',
    'longform/wb-flova-01/dialogue.md',
    'longform/wb-flova-08/segments/SEG_12/solution.py',
  ]) assert.equal(isLongformPath(p), true, p);
});

test('longform paths: rejects traversal, absolute paths, odd separators and other types', () => {
  for (const p of [
    'longform/../catalog.json',
    'longform/wb-flova-01/../../defaults.json',
    'longform/./x.mp4',
    'longform/..x/a.mp4',
    '/longform/wb-flova-01/full.mp4',
    'longform//wb-flova-01/full.mp4',
    'longform/wb-flova-01\\full.mp4',
    'longform\\wb-flova-01\\full.mp4',
    'longform/wb-flova-01/full.mov',
    'longform/wb-flova-01/run.sh',
    'longform/wb-flova-01/full.mp4.exe',
    'longform/wb flova/full.mp4',
    'longform/wb-flova-01/%2e%2e/x.mp4',
    'longform/',
    'longform/.mp4x',
    'skills/3d-long-video/wb-flova-01/SKILL.md',
    'previews/../longform/a.mp4',
    '',
    null,
    undefined,
    42,
    `longform/${'a/'.repeat(300)}x.mp4`,
  ]) assert.equal(isLongformPath(p), false, String(p));
});

test('previews keep their old, flat rule', () => {
  assert.equal(isPreviewPath('previews/wb-flova-01.mp4'), true);
  assert.equal(isPreviewPath('thumbs/wb-flova-01.webp'), true);
  assert.equal(isPreviewPath('previews/a/b.mp4'), false);
  assert.equal(isPreviewPath('previews/x.json'), false);
  assert.equal(isServablePreview('previews/wb-case-01.jpg'), true);
  assert.equal(isServablePreview('longform/wb-case-01/sheet.jpg'), true);
  assert.equal(isServablePreview('skills-data/x.zip'), false);
});

test('only .mp4 is streamed; only text types are readable through lib:readLongform', () => {
  assert.equal(isLongformStream('longform/a/full.mp4'), true);
  assert.equal(isLongformStream('longform/a/sheet.jpg'), false);
  assert.equal(isLongformStream('longform/a/manifest.json'), false);
  for (const p of ['longform/a/manifest.json', 'longform/a/prompts.jsonl', 'longform/a/dialogue.md', 'longform/a/SEG_01/solution.py']) assert.equal(isLongformText(p), true, p);
  for (const p of ['longform/a/full.mp4', 'longform/a/sheet.jpg', 'longform/../a.json', 'longform//a.md', 'skills/a/SKILL.md']) assert.equal(isLongformText(p), false, p);
  assert.equal(MAX_LONGFORM_TEXT, 12 * 1024 * 1024);
});

test('rangeHeaders forwards range + conditionals only, from Headers or plain objects', () => {
  const hs = new Headers({ Range: 'bytes=1048576-', 'If-Range': '"etag-1"', 'If-None-Match': '"etag-1"', 'If-Modified-Since': 'Sat, 12 Dec 2026 10:00:00 GMT', Cookie: 'a=b', Authorization: 'x', 'User-Agent': 'y' });
  assert.deepEqual(rangeHeaders(hs), { range: 'bytes=1048576-', 'if-range': '"etag-1"', 'if-none-match': '"etag-1"', 'if-modified-since': 'Sat, 12 Dec 2026 10:00:00 GMT' });
  assert.deepEqual(rangeHeaders({ RANGE: 'bytes=0-1023', cookie: 'x' }), { range: 'bytes=0-1023' });
  assert.deepEqual(rangeHeaders({ range: 'bytes=0-99, 200-299' }), { range: 'bytes=0-99, 200-299' });
  assert.deepEqual(rangeHeaders({ range: 'bytes=-500' }), { range: 'bytes=-500' });
  // Malformed ranges are dropped rather than forwarded.
  assert.deepEqual(rangeHeaders({ range: 'items=0-5' }), {});
  assert.deepEqual(rangeHeaders({ range: 'bytes=0-1\r\nX-Evil: 1' }), {});
  assert.deepEqual(rangeHeaders(null), {});
  assert.deepEqual(rangeHeaders(new Headers()), {});
});

test('parseRange reads single byte ranges', () => {
  assert.deepEqual(parseRange('bytes=0-1023'), { start: 0, end: 1023 });
  assert.deepEqual(parseRange('bytes=500-'), { start: 500, end: null });
  assert.deepEqual(parseRange('bytes=-500'), { start: null, end: 500 });
  assert.equal(parseRange('bytes=-'), null);
  assert.equal(parseRange('bytes=a-b'), null);
  assert.equal(parseRange(undefined), null);
});

test('streamHeaders keeps media headers, drops the rest and fixes octet-stream', () => {
  const up = new Headers({ 'content-type': 'application/octet-stream', 'content-length': '1024', 'content-range': 'bytes 0-1023/41424658', etag: '"abc"', 'last-modified': 'Sat, 12 Dec 2026 10:00:00 GMT', 'set-cookie': 's=1', server: 'oss', 'access-control-allow-origin': '*' });
  assert.deepEqual(streamHeaders(up, 'longform/a/full.mp4'), {
    'content-type': 'video/mp4', 'content-length': '1024', 'content-range': 'bytes 0-1023/41424658', 'accept-ranges': 'bytes', etag: '"abc"', 'last-modified': 'Sat, 12 Dec 2026 10:00:00 GMT',
  });
  assert.equal(streamHeaders(new Headers({ 'content-type': 'video/mp4', 'accept-ranges': 'none' }), 'longform/a/full.mp4')['accept-ranges'], 'none');
  assert.equal(contentTypeOf('longform/a/prompts.jsonl'), 'application/x-ndjson; charset=utf-8');
  assert.equal(contentTypeOf('longform/a/x.py'), 'text/x-python; charset=utf-8');
});

test('remoteUrlFor: plain prefix, presigned manifest, or nothing', async () => {
  assert.equal(await remoteUrlFor('https://cdn.example.com/pv/', 'longform/a/full.mp4'), 'https://cdn.example.com/pv/longform/a/full.mp4');
  const manifest = async () => ({ 'longform/a/full.mp4': 'https://bucket.example.com/longform/a/full.mp4?sig=1' });
  assert.equal(await remoteUrlFor('https://bucket.example.com/manifest.json?sig=0', 'longform/a/full.mp4', manifest), 'https://bucket.example.com/longform/a/full.mp4?sig=1');
  assert.equal(await remoteUrlFor('https://bucket.example.com/manifest.json', 'longform/b/full.mp4', manifest), null);
  assert.equal(await remoteUrlFor('http://insecure.example.com', 'longform/a/full.mp4'), null);
  assert.equal(await remoteUrlFor('', 'longform/a/full.mp4'), null);
});

/** A fake origin that serves `size` bytes with real Range semantics, and records what it was asked. */
function origin(size, { type = 'video/mp4', status } = {}) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, headers: { ...(init && init.headers) } });
    if (status) return new Response('nope', { status });
    const r = parseRange(init?.headers?.range);
    const base = { 'content-type': type, 'accept-ranges': 'bytes', etag: '"v1"', 'set-cookie': 'track=1' };
    if (init?.headers?.['if-none-match'] === '"v1"') return new Response(null, { status: 304, headers: { etag: '"v1"' } });
    if (!r) return new Response(new Uint8Array(size), { status: 200, headers: { ...base, 'content-length': String(size) } });
    const start = r.start ?? Math.max(0, size - r.end);
    const end = r.start == null ? size - 1 : Math.min(size - 1, r.end ?? size - 1);
    if (start >= size) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
    const body = new Uint8Array(end - start + 1).map((_, i) => (start + i) % 251);
    return new Response(body, { status: 206, headers: { ...base, 'content-length': String(body.length), 'content-range': `bytes ${start}-${end}/${size}` } });
  };
  return { calls, fetchImpl };
}

test('streamRemote forwards Range and passes a 206 stream straight through', async () => {
  const o = origin(41424658);
  const req = new Headers({ range: 'bytes=20000000-20000999', cookie: 'secret=1', 'user-agent': 'x' });
  const res = await streamRemote({ url: 'https://cdn.example.com/longform/a/full.mp4', reqHeaders: req, rel: 'longform/a/full.mp4', fetchImpl: o.fetchImpl });
  assert.deepEqual(o.calls[0].headers, { range: 'bytes=20000000-20000999' }, 'only range headers go upstream');
  assert.equal(res.status, 206);
  assert.equal(res.headers.get('content-range'), 'bytes 20000000-20000999/41424658');
  assert.equal(res.headers.get('content-length'), '1000');
  assert.equal(res.headers.get('accept-ranges'), 'bytes');
  assert.equal(res.headers.get('content-type'), 'video/mp4');
  assert.equal(res.headers.get('set-cookie'), null);
  assert.ok(res.body && typeof res.body.getReader === 'function', 'body is a stream');
  const buf = new Uint8Array(await res.arrayBuffer());
  assert.equal(buf.length, 1000);
  assert.equal(buf[0], 20000000 % 251);
});

test('streamRemote: no Range → 200 stream; conditional → 304; past the end → 416; missing → 404', async () => {
  const o = origin(5000);
  const full = await streamRemote({ url: 'https://x/a.mp4', reqHeaders: {}, rel: 'longform/a/a.mp4', fetchImpl: o.fetchImpl });
  assert.equal(full.status, 200);
  assert.equal(full.headers.get('content-length'), '5000');
  assert.deepEqual(o.calls[0].headers, {});
  const notMod = await streamRemote({ url: 'https://x/a.mp4', reqHeaders: { 'if-none-match': '"v1"' }, rel: 'longform/a/a.mp4', fetchImpl: o.fetchImpl });
  assert.equal(notMod.status, 304);
  const past = await streamRemote({ url: 'https://x/a.mp4', reqHeaders: { range: 'bytes=9000-' }, rel: 'longform/a/a.mp4', fetchImpl: o.fetchImpl });
  assert.equal(past.status, 416);
  assert.equal(past.headers.get('content-range'), 'bytes */5000');
  const gone = await streamRemote({ url: 'https://x/a.mp4', reqHeaders: {}, rel: 'longform/a/a.mp4', fetchImpl: origin(1, { status: 404 }).fetchImpl });
  assert.equal(gone.status, 404);
  const denied = await streamRemote({ url: 'https://x/a.mp4', reqHeaders: {}, rel: 'longform/a/a.mp4', fetchImpl: origin(1, { status: 403 }).fetchImpl });
  assert.equal(denied.status, 404);
  const broken = await streamRemote({ url: 'https://x/a.mp4', reqHeaders: {}, rel: 'longform/a/a.mp4', fetchImpl: origin(1, { status: 500 }).fetchImpl });
  assert.equal(broken.status, 502);
});

/** An endless upstream body that counts how far it was read and whether it was cancelled. */
function endless() {
  const st = { pulled: 0, cancelled: false };
  const body = new ReadableStream({ pull(c) { st.pulled++; c.enqueue(new Uint8Array(1024)); }, cancel() { st.cancelled = true; } }, { highWaterMark: 0 });
  return { st, body };
}

test('guardedStream: reader cancel aborts the upstream request', async () => {
  const { st, body } = endless();
  let aborted = null;
  const s = guardedStream(body, { abort: (why) => { aborted = why; }, idleMs: 0 });
  const r = s.getReader();
  await r.read();
  await r.read();
  assert.ok(st.pulled <= 3, `no read-ahead (${st.pulled})`);
  await r.cancel('seek');
  assert.equal(aborted, 'seek');
  assert.equal(st.cancelled, true);
});

test('guardedStream: an idle reader gives the connection back; a request abort does too', async () => {
  const { st, body } = endless();
  let aborted = null;
  const s = guardedStream(body, { abort: (why) => { aborted = why; }, idleMs: 30 });
  const r = s.getReader();
  await r.read();
  await new Promise((res) => setTimeout(res, 80));
  assert.equal(aborted, 'idle');
  assert.equal(st.cancelled, true);
  assert.equal((await r.read()).done, true, 'the body ends cleanly');

  const two = endless();
  const ac = new AbortController();
  let why2 = null;
  const r2 = guardedStream(two.body, { abort: (w) => { why2 = w; }, signal: ac.signal, idleMs: 0 }).getReader();
  await r2.read();
  ac.abort();
  assert.equal(why2, 'aborted');
  assert.equal(two.st.cancelled, true);
  assert.equal((await r2.read()).done, true);
});

test('guardedStream passes a finite body through unchanged', async () => {
  const src = new Response(new Uint8Array(70000).map((_, i) => i % 256)).body;
  const out = new Uint8Array(await new Response(guardedStream(src, { idleMs: 1000 })).arrayBuffer());
  assert.equal(out.length, 70000);
  assert.equal(out[69999], 69999 % 256);
});

test('streamRemote hands the abort signal to the origin request', async () => {
  let seen = null;
  const fetchImpl = async (url, init) => { seen = init.signal; return new Response(endless().body, { status: 206, headers: { 'content-range': 'bytes 0-/9', 'content-type': 'video/mp4' } }); };
  const res = await streamRemote({ url: 'https://x/a.mp4', reqHeaders: { range: 'bytes=0-' }, rel: 'longform/a/a.mp4', fetchImpl, idleMs: 0 });
  const rd = res.body.getReader();
  await rd.read();
  assert.equal(seen.aborted, false);
  await rd.cancel();
  assert.equal(seen.aborted, true, 'cancelling the player response aborts the upstream fetch');
});

test('resolveRange', () => {
  assert.deepEqual(resolveRange('bytes=0-99', 1000), { start: 0, end: 99 });
  assert.deepEqual(resolveRange('bytes=900-', 1000), { start: 900, end: 999 });
  assert.deepEqual(resolveRange('bytes=900-5000', 1000), { start: 900, end: 999 });
  assert.deepEqual(resolveRange('bytes=-100', 1000), { start: 900, end: 999 });
  assert.equal(resolveRange('bytes=1000-', 1000), 'unsatisfiable');
  assert.equal(resolveRange('bytes=50-10', 1000), 'unsatisfiable');
  assert.equal(resolveRange(null, 1000), null);
  assert.equal(resolveRange('bytes=0-1,5-9', 1000), null);
});

test('serveFileRange serves local clips with real byte ranges', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lf-'));
  const file = path.join(dir, 'full.mp4');
  fs.writeFileSync(file, new Uint8Array(300000).map((_, i) => i % 251));
  try {
    const part = serveFileRange(file, new Headers({ range: 'bytes=200000-200999' }), 'longform/a/full.mp4');
    assert.equal(part.status, 206);
    assert.equal(part.headers.get('content-range'), 'bytes 200000-200999/300000');
    assert.equal(part.headers.get('content-length'), '1000');
    assert.equal(part.headers.get('content-type'), 'video/mp4');
    assert.equal(part.headers.get('accept-ranges'), 'bytes');
    const b = new Uint8Array(await part.arrayBuffer());
    assert.equal(b.length, 1000);
    assert.equal(b[0], 200000 % 251);
    const whole = serveFileRange(file, {}, 'longform/a/full.mp4');
    assert.equal(whole.status, 200);
    assert.equal((await whole.arrayBuffer()).byteLength, 300000);
    const tail = serveFileRange(file, { range: 'bytes=-10' }, 'longform/a/full.mp4');
    assert.equal(tail.headers.get('content-range'), 'bytes 299990-299999/300000');
    await tail.arrayBuffer();
    const past = serveFileRange(file, { range: 'bytes=400000-' }, 'longform/a/full.mp4');
    assert.equal(past.status, 416);
    const etag = whole.headers.get('etag');
    assert.equal(serveFileRange(file, { 'if-none-match': etag }, 'longform/a/full.mp4').status, 304);
    // A stale If-Range gets the whole (current) file, not a slice of it.
    const stale = serveFileRange(file, { range: 'bytes=0-9', 'if-range': '"old"' }, 'longform/a/full.mp4');
    assert.equal(stale.status, 200);
    await stale.body.cancel();
    assert.equal(serveFileRange(path.join(dir, 'missing.mp4'), {}, 'longform/a/missing.mp4').status, 404);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('servePreview streams long-form clips without buffering them', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/main/main.mjs'), 'utf8');
  const body = src.slice(src.indexOf('async function servePreview'), src.indexOf('const previewBase'));
  assert.match(body, /isServablePreview\(rel\)/);
  assert.match(body, /isLongformStream\(rel\)[\s\S]*streamRemote\(/);
  assert.match(body, /serveFileRange\(/);
  assert.doesNotMatch(body, /arrayBuffer/);
  assert.match(src, /handle\('lib:readLongform'/);
  assert.match(fs.readFileSync(path.join(ROOT, 'src/preload/preload.cjs'), 'utf8'), /'lib:readLongform'/);
});

// ---- renderer parsers (longform3d.js runs in a bare window for these) ----
function loadRenderer() {
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'src/renderer/longform3d.js'), 'utf8'), { window });
  return window.renderLongform3D;
}

test('dialogue parser splits Flova turns into user / assistant bubbles', () => {
  const R = loadRenderer();
  const md = '# 对话\n\n- **原片时长**：`10s`\n\n## Turn 1 · 用户\n\n你好\n\n## Turn 2 · 导演助手\n\n收到。\n\n---\n\n## Turn 3 · 用户\n\n9宫格\n';
  const d = R.parseDialogue(md);
  assert.match(d.head, /原片时长/);
  assert.deepEqual(JSON.parse(JSON.stringify(d.turns.map((t) => [t.n, t.user, t.body]))), [[1, true, '你好'], [2, false, '收到。'], [3, true, '9宫格']]);
});

test('bundled 3D long-form cases parse in the workspace', () => {
  const R = loadRenderer();
  const cat = JSON.parse(fs.readFileSync(path.join(ROOT, 'resources/catalog.json'), 'utf8'));
  const cases = cat.skills.filter((x) => x.pack === '3d-long-video');
  assert.ok(cases.length >= 20, `${cases.length} cases`);
  for (const x of cases) {
    const dir = path.join(ROOT, 'resources', x.path);
    const cap = JSON.parse(fs.readFileSync(path.join(dir, 'caption_v3.json'), 'utf8'));
    assert.ok(cap.caption_v3.shots.length > 0, `${x.name} has shots`);
    assert.ok(fs.existsSync(path.join(dir, 'solution.py')), `${x.name} has solution.py`);
    if (x.dataset !== 'flova-whitebox-l2') continue;
    const d = R.parseDialogue(fs.readFileSync(path.join(dir, 'flova_dialogue_excerpt.md'), 'utf8'));
    assert.ok(d.turns.length > 0 && d.turns.some((t) => t.user) && d.turns.some((t) => !t.user), `${x.name} dialogue`);
    const prompts = R.parsePrompts(fs.readFileSync(path.join(dir, 'flova_prompts_sample.json'), 'utf8'), false);
    assert.ok(prompts.length > 0 && prompts.every((p) => typeof p.prompt_text === 'string'), `${x.name} prompts`);
  }
  // Full corpora come as JSONL.
  assert.equal(R.parsePrompts('{"asset_type":"video","prompt_text":"a"}\n\nnot json\n{"asset_type":"image","prompt_text":"b"}\n', true).length, 2);
});
