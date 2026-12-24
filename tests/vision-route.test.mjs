import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { findTools } from '../src/main/media/tools.mjs';
import { desktopVisionConfig, runVision, visionDialog } from '../src/main/vision-route.mjs';
import { reconstructObservations } from '../src/main/reconstruction/agent.mjs';
import { traceScope } from '../src/main/trace.mjs';

const run = promisify(execFile);
const cli = fileURLToPath(new URL('../scripts/reconstruct.mjs', import.meta.url));
const ffmpeg = findTools().ffmpeg;
const config = { provider: 'openai', model: 'multimodal-fixture', apiKey: 'fixture-only', baseURL: 'https://example.invalid/v1' };
const draft = () => reconstructObservations({ title: 'hidden-title', duration: 1, shots: [{ start: 0, end: 1 }] });
const observations = items => JSON.stringify({ frames: [1, 2, 3].map(f => ({ f, items })) });
const table = { id: 1, type: 'table', box: [.4, .2, .6, .8], confidence: .9 };

test('desktop selects only the configured account and asks for each clip with local as default', async () => {
  const values = { ...config, model: 'chat', visionModel: config.model, accountMode: 'apikey' };
  const settings = { get: k => values[k], apiKey: () => config.apiKey };
  assert.equal(desktopVisionConfig(settings).model, config.model);
  values.visionModel = '';
  assert.equal(desktopVisionConfig(settings).model, 'chat');
  values.accountMode = 'gateway';
  assert.equal(desktopVisionConfig(settings), null);
  values.accountMode = 'agent';
  assert.equal(desktopVisionConfig(settings), null);
  let dialogs = 0;
  const options = { config, send: assert.fail, authorize(info) {
    dialogs++;
    const box = visionDialog(info, true);
    assert.equal(box.defaultId, 0);
    assert.equal(box.cancelId, 0);
    assert.match(box.message, /multimodal-fixture/);
    assert.match(box.detail, /may contain people/);
    assert.match(visionDialog(info, false).detail, /可能包含人物/);
    assert.match(box.detail, /OpenAI-compatible.*example.invalid\n.*3 distinct.*80 images.*6 requests/);
    assert.doesNotMatch(JSON.stringify(info), /fixture-only|hidden-title/);
    return false;
  } };
  for (let i = 0; i < 2; i++) assert.equal((await runVision(draft(), options)).provenance.visionStatus.reason, 'declined');
  assert.equal(dialogs, 2);
  const ac = new AbortController();
  await assert.rejects(runVision(draft(), { ...options, signal: ac.signal, authorize() { ac.abort(); return true; } }), { name: 'AbortError' });
});

test('limits and missing or unsafe settings skip all requests and authorization', async () => {
  const options = { authorize: assert.fail, send: assert.fail, config };
  for (const p of [{ ...draft(), duration: 121 }, { scenes: [{ shots: Array(13) }] }]) {
    assert.equal((await runVision(p, options)).provenance.visionStatus.reason, 'limit');
  }
  for (const patch of [{ apiKey: '' }, { provider: 'unknown' }, { provider: 'gateway', baseURL: '' },
    { baseURL: 'https://user@example.invalid' }, { baseURL: 'https://example.invalid/?key=invalid' },
    { baseURL: 'http://example.invalid' }, { model: 'a\nb' }]) {
    const p = await runVision(draft(), { ...options, config: { ...config, ...patch } });
    assert.equal(p.provenance.visionStatus.reason, 'config');
  }
});

test('vision routes and CLI with synthetic local video', { skip: !ffmpeg }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'vision-route-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'hidden-clip.mp4');
  await run(ffmpeg, ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=green:s=160x120:r=12:d=1',
    '-threads', '1', '-c:v', 'mpeg4', file]);
  const options = { file, ffmpeg, config, authorize: () => true };

  for (const provider of ['openai', 'gateway', 'gemini', 'anthropic']) await t.test(provider, async () => {
    const calls = [], traces = [];
    const send = async (url, init) => {
      calls.push({ url, ...init });
      const content = observations([table]);
      if (provider === 'gemini') return Response.json({ candidates: [{ content: { parts: [{ text: content }] } }] });
      if (provider === 'anthropic') return Response.json({ content: [{ type: 'text', text: content }] });
      return Response.json({ choices: [{ message: { content } }] });
    };
    const p = await traceScope.run(e => traces.push(e), () => runVision(draft(), { ...options, send,
      config: { ...config, provider, baseURL: provider === 'gemini' ? 'https://example.invalid' : config.baseURL } }));
    assert.equal(calls.length, 1);
    const { url, body, headers, credentials, redirect } = calls[0];
    assert.equal(redirect, 'error');
    assert.equal(credentials, 'omit');
    assert.doesNotMatch(body, /hidden-clip|hidden-title|fixture-only|video\/mp4/);
    assert.equal((body.match(/image\/jpeg/g) || []).length, 3);
    if (provider === 'gemini') {
      assert.equal(url, 'https://example.invalid/v1beta/models/multimodal-fixture:generateContent');
      assert.ok(headers['x-goog-api-key'] && !headers.authorization);
    } else {
      assert.equal(JSON.parse(body).model, config.model);
      assert.equal(url, config.baseURL + (provider === 'anthropic' ? '/messages' : '/chat/completions'));
      if (provider === 'anthropic') assert.ok(headers['x-api-key'] && !headers.authorization);
      else assert.ok(headers.authorization && !headers['x-goog-api-key']);
    }
    assert.deepEqual(traces, []);
    assert.equal(p.provenance.visionStatus.status, 'enhanced');
    assert.equal(p.provenance.visionStatus.added, 1);
    assert.doesNotMatch(JSON.stringify(p), /fixture-only|example.invalid|base64/);
  });

  await t.test('location-only refinement splits a shot list while explicit scenes keep their boundaries', async () => {
    const shots = [{ start: 0, end: .5 }, { start: .5, end: 1 }];
    const send = async () => {
      const content = JSON.stringify({ frames: Array.from({ length: 6 }, (_, i) => ({
        f: i + 1, location: i < 3 ? 1 : 2, items: [],
      })) });
      return Response.json({ choices: [{ message: { content } }] });
    };
    const grouped = await runVision(reconstructObservations({ shots }), { ...options, send });
    assert.equal(grouped.provenance.visionStatus.added, 0);
    assert.equal(grouped.provenance.visionStatus.status, 'enhanced');
    assert.deepEqual(grouped.scenes.map(s => s.shots[0].location), [1, 2]);
    const explicit = reconstructObservations({ scenes: [{ name: 'custom', shots }] });
    const unchanged = await runVision(explicit, { ...options, send });
    assert.deepEqual(unchanged.scenes, explicit.scenes);
  });

  await t.test('a reply containing only people keeps the local draft', async () => {
    const input = draft();
    const person = { id: 1, type: 'actor', box: [.1, .1, .9, .9], pose: 'stand', name: 'private-label' };
    const result = await runVision(input, { ...options, send: async () =>
      Response.json({ choices: [{ message: { content: observations([person]) } }] }) });
    assert.deepEqual(result.provenance.visionStatus, { status: 'local', reason: 'empty' });
    assert.deepEqual(result.scenes, input.scenes);
    assert.doesNotMatch(JSON.stringify(result), /private-label/);
  });

  await t.test('empty observations cannot claim a previous vision track as a new result', async () => {
    const input = draft();
    input.scenes[0].objects.push({ id: 'existing', name: 'prop', source: 'vision', kind: 'box', size: [1, 1, 1], position: [0, 0, 0] });
    const result = await runVision(input, { ...options, send: async () =>
      Response.json({ choices: [{ message: { content: observations([]) } }] }) });
    assert.deepEqual(result.provenance.visionStatus, { status: 'local', reason: 'empty' });
    assert.deepEqual(result.scenes, input.scenes);
  });

  await t.test('CLI needs explicit consent, uses only the dedicated key and never follows redirects', async () => {
    let calls = 0;
    const server = createServer((req, res) => {
      calls++;
      req.resume();
      if (req.url === '/redirect/chat/completions') res.writeHead(307, { location: '/v1/chat/completions' }).end();
      else if (req.url === '/error/chat/completions') res.writeHead(429).end('private-error-detail');
      else if (req.headers.authorization === 'Bearer ' + config.apiKey) {
        res.end(JSON.stringify({ choices: [{ message: { content: observations([table]) } }] }));
      } else res.writeHead(401).end();
    });
    await new Promise(ok => server.listen(0, '127.0.0.1', ok));
    t.after(() => server.close());
    const root = 'http://127.0.0.1:' + server.address().port;
    const report = join(dir, 'report.json');
    const invoke = (flags, key = config.apiKey) => run(process.execPath, [cli, file, '--ffmpeg', ffmpeg, '--report', report, ...flags], {
      env: { PATH: process.env.PATH, TMPDIR: dir, SKILLSLAB_VISION_KEY: key, ANTHROPIC_API_KEY: 'unused-fixture' },
    });
    const flags = ['--vision-provider', 'openai', '--vision-model', config.model, '--vision-base-url', root + '/v1'];
    assert.equal(JSON.parse((await invoke([])).stdout).provenance.visionStatus, undefined);
    await assert.rejects(invoke(['--actors']), /Invalid arguments/);
    await assert.rejects(invoke(flags), /explicit --vision/);
    assert.match((await invoke(['--vision', ...flags], '')).stderr, /vision: local/);
    assert.equal(calls, 0);
    const { stdout, stderr } = await invoke(['--vision', ...flags]);
    assert.match(stderr, /vision: enhanced/);
    assert.equal(JSON.parse(stdout).provenance.visionStatus.added, 1);
    assert.equal(JSON.parse(await readFile(report)).visionStatus.status, 'enhanced');
    assert.equal(calls, 1);
    for (const path of ['/redirect', '/error']) {
      const result = await invoke(['--vision', '--vision-base-url', root + path]);
      assert.match(result.stderr, /vision: local/);
      if (path === '/error') assert.match(result.stderr, /HTTP 429/);
      assert.doesNotMatch(result.stdout + result.stderr, /fixture-only|private-error-detail/);
      assert.equal(JSON.parse(result.stdout).provenance.visionStatus.reason, 'failed');
    }
    assert.equal(calls, 3);
  });
});
