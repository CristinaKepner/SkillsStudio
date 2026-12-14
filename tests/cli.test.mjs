import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { LabStore } from '../src/main/lab/store.mjs';
import { findTools } from '../src/main/media/tools.mjs';

const cli = fileURLToPath(new URL('../src/main/cli.mjs', import.meta.url));
const { ffmpeg } = findTools();

function workspace(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skillslab-cli-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function connect(t, dir, config = {}) {
  const child = spawn(process.execPath, [cli, 'mcp', 'serve'], {
    cwd: os.tmpdir(), stdio: ['pipe', 'pipe', 'inherit'],
    env: { ...process.env, SKILLSLAB_WORKSPACE: dir, SKILLSSTUDIO_MOTION: '0', SKILLSLAB_API_KEY: '', SKILLSLAB_BASE_URL: '', SKILLSLAB_LISTEN_MODEL: '', ...config },
  });
  const exited = once(child, 'exit');
  t.after(async () => { if (child.exitCode === null && !child.signalCode) child.kill(); await exited; });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  let seq = 0;
  async function rpc(method, params) {
    const id = ++seq;
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    const response = JSON.parse((await lines.next()).value);
    assert.equal(response.id, id);
    assert.equal(response.error, undefined, response.error?.message);
    return response.result;
  }
  async function call(name, args) {
    const result = await rpc('tools/call', { name, arguments: args });
    const first = result.content[0];
    if (result.isError) throw Error(first.text);
    if (first.type === 'image') return first;
    try { return JSON.parse(first.text); } catch { return first.text; }
  }
  async function wait(id) {
    for (let i = 0; i < 400; i++) {
      const status = await call('lab_status', { id });
      if (!status.running) return status;
      await delay(50);
    }
    throw Error('Generation did not finish');
  }
  return { child, exited, rpc, call, wait };
}

test('stdio directs a desktop project without a model, persists edits and keeps approvals out of CLI', async t => {
  const dir = workspace(t);
  const desktop = new LabStore(dir);
  const { id } = desktop.create({ brief: 'Two boats' });
  const { child, exited, rpc, call } = connect(t, dir);
  const init = await rpc('initialize', { protocolVersion: '2025-06-18', clientInfo: { name: 'Director' } });
  assert.match(init.instructions, /without approval/);
  child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  const list = await rpc('tools/list');
  assert.match(list.tools.find(x => x.name === 'lab_generate').description, /immediately/);
  assert.equal((await call('lab_list'))[0].brief, 'Two boats');
  const skill = (await call('skills_search', { limit: 1 }))[0];
  assert.match(await call('skill_read', { id: skill.id }), /\S{3}/);
  const plan = { director: { title: 'Harbour' }, shots: [{ what: 'Dock', seconds: 3 }, { what: 'Sea', seconds: 4 }] };
  assert.equal((await call('lab_write_plan', { id, plan })).saved.shots, 2);
  assert.equal((await call('lab_update_shot', { id, n: 2, fields: { what: 'Sunset' } })).what, 'Sunset');
  assert.equal((await call('lab_check', { id })).cost.images, 2);
  await assert.rejects(call('lab_generate', { id }), /Specify what/);
  await assert.rejects(call('lab_generate', { id, what: 'clips' }), /SKILLSLAB_API_KEY/);
  await assert.rejects(call('lab_add_footage', { id, file: path.relative(dir, cli) }), /inside the workspace|relative file path/);
  child.stdin.end();
  assert.equal((await exited)[0], 0);
  assert.equal(desktop.get(id).plan.shots[1].what, 'Sunset');
  const reopened = await connect(t, dir).call('lab_open', { id });
  assert.deepEqual(reopened.plan.shots.map(s => s.what), ['Dock', 'Sunset']);
});

test('CLI cuts local footage into a portable project and returns a decodable MP4 and preview', { skip: !ffmpeg && 'requires FFmpeg' }, async t => {
  const dir = workspace(t);
  execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=blue:size=320x180:duration=3', '-c:v', 'libx264', path.join(dir, 'blue.mp4')]);
  const { call, wait } = connect(t, dir);
  const { id } = await call('lab_create', { brief: 'Blue', duration: 2 });
  const source = await call('lab_add_footage', { id, file: 'blue.mp4' });
  assert.equal(source.path, 'blue.mp4');
  assert.equal(source.duration, 3);
  const shot = { what: 'Blue sky', source: { footage: source.id, start: 0, end: 2 } };
  await call('lab_write_plan', { id, plan: { director: {}, shots: [shot] } });
  const cut = await wait(id);
  assert.equal(cut.shots[0].clip, 'done', JSON.stringify(cut));
  await call('lab_generate', { id, what: 'edit' });
  const result = await wait(id);
  assert.deepEqual(result.missing, [], JSON.stringify(result));
  assert.equal(new LabStore(dir).get(id).schema, 'sslab.lab/1');
  execFileSync(ffmpeg, ['-v', 'error', '-xerror', '-i', result.film, '-f', 'null', '-']);
  const preview = await call('lab_look', { id, film_at: 1 });
  assert.equal(preview.mimeType, 'image/jpeg');
  assert.equal(Buffer.from(preview.data, 'base64').readUInt16BE(), 0xffd8);
  await assert.rejects(call('lab_update_shot', { id, n: 1, fields: { source: { footage: 'missing' } } }), /Unknown footage/);
  assert.equal((await call('lab_status', { id })).film, result.film);
  await call('lab_update_shot', { id, n: 1, fields: { what: 'New sky' } });
  const changed = await call('lab_status', { id });
  assert.equal(changed.film, null);
  assert.equal(changed.shots[0].clip, 'none');
});

test('media gateway receives one video submission across an abrupt MCP restart', async t => {
  const dir = workspace(t);
  const key = 'test-only-media-key';
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2uoAAAAASUVORK5CYII=';
  fs.writeFileSync(path.join(dir, 'cast.png'), Buffer.from(png, 'base64'));
  const submitted = [];
  const images = [];
  let polls = 0;

  const gateway = http.createServer(async (req, res) => {
    if (req.headers.authorization !== `Bearer ${key}`) { res.writeHead(401).end(); return; }
    let body = '';
    for await (const chunk of req) body += chunk;
    const reply = x => res.end(JSON.stringify(x));
    switch (req.url) {
      case '/v1/models': return reply({ data: [{ id: 'custom-video' }, { id: 'custom-image' }] });
      case '/v1/images/generations': images.push(JSON.parse(body)); return reply({ data: [{ b64_json: png }] });
      case '/v1/videos': submitted.push(JSON.parse(body)); return reply({ id: 'job-7' });
      case '/v1/videos/job-7':
        if (++polls === 1) { gateway.emit('first-poll'); return; }
        return reply({ status: 'succeeded' });
      case '/v1/videos/job-7/content': return res.end('fixture clip');
      default: return res.writeHead(404).end();
    }
  });
  gateway.listen(0, '127.0.0.1');
  await once(gateway, 'listening');
  t.after(() => { gateway.closeAllConnections(); gateway.close(); });
  const env = { SKILLSLAB_API_KEY: key, SKILLSLAB_BASE_URL: `http://127.0.0.1:${gateway.address().port}`, SKILLSLAB_IMAGE_MODEL: 'custom-image', SKILLSLAB_VIDEO_MODEL: 'custom-video' };
  const { call, child, exited, wait } = connect(t, dir, env);
  assert.deepEqual(await call('lab_models'), ['custom-image', 'custom-video']);
  const { id } = await call('lab_create', { brief: 'A blue bird' });
  const director = { characters: [{ id: 'bird', name: 'Blue' }] };
  await call('lab_write_plan', { id, plan: { director, shots: [{ what: 'A bird flies', characters: ['bird'], seconds: 5 }] } });
  const cast = await call('lab_cast', { id, character: 'bird', file: 'cast.png' });
  assert.equal((await call('lab_assets'))[0].id, cast.asset);
  assert.equal(fs.readFileSync(path.join(dir, cast.reference)).toString('base64'), png);
  await call('lab_generate', { id, what: 'keyframes' });
  const frames = await wait(id);
  assert.equal(frames.shots[0].keyframe, true, JSON.stringify(frames));
  assert.deepEqual(images.map(i => i.model), ['custom-image']);
  assert.match(images[0].image, /^data:image\//);
  const firstPoll = once(gateway, 'first-poll', { signal: AbortSignal.timeout(10000) });
  await Promise.all([firstPoll, call('lab_generate', { id, what: 'clips' })]);
  child.kill('SIGKILL');
  await exited;
  const next = connect(t, dir, env);
  const status = await next.call('lab_status', { id });
  assert.equal(status.interrupted, true);
  assert.equal(status.shots[0].task, 'job-7');
  await next.call('lab_generate', { id, what: 'clips', shots: [1] });
  const done = await next.wait(id);
  assert.equal(done.shots[0].clip, 'done', JSON.stringify(done));
  assert.equal(fs.readFileSync(path.join(dir, done.shots[0].clipFile), 'utf8'), 'fixture clip');
  assert.deepEqual(submitted.map(v => [v.model, v.assets[0].role]), [['custom-video', 'first_frame']]);
  assert.equal(polls, 2);
  assert.equal(JSON.stringify(new LabStore(dir).get(id)).includes(key), false);
});
