import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { startAgentBridge, clientSetup, maskToken, mergeDesktopConfig } from '../src/main/agent-bridge.mjs';
import { agentTools, relaxed } from '../src/main/agent-tools.mjs';
import { PLAN_SCHEMA } from '../src/main/lab/schema.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RELAY = path.join(HERE, '..', 'src', 'main', 'agent-bridge-stdio.cjs');
const TOKEN = 'test-token-0123456789';
const echo = { name: 'echo', title: 'Echo', description: 'says it back', inputSchema: { type: 'object', properties: { t: { type: 'string' } } }, run: async ({ t }) => `you said ${t}` };
const boom = { name: 'boom', description: 'fails', inputSchema: { type: 'object' }, run: async () => { throw new Error('nope'); } };

async function rpc(port, body, headers = {}) {
  const r = await fetch(`http://127.0.0.1:${port}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}`, ...headers }, body: JSON.stringify(body) });
  return { status: r.status, body: r.status === 202 ? null : await r.json() };
}

test('local agent connection: MCP over HTTP, token required, web pages refused', async (t) => {
  const b = await startAgentBridge({ port: 0, token: TOKEN, tools: [echo, boom], info: { name: 'skillslab', version: '9' }, instructions: 'hi' });
  t.after(() => b.close());
  const init = await rpc(b.port, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', clientInfo: { name: 'claude-ai', title: 'Claude', version: '1.2' }, capabilities: {} } });
  assert.equal(init.status, 200);
  assert.equal(init.body.result.serverInfo.name, 'skillslab');
  assert.deepEqual(init.body.result.capabilities, { tools: { listChanged: false } });
  assert.equal((await rpc(b.port, { jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
  const list = await rpc(b.port, { jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.deepEqual(list.body.result.tools.map((x) => x.name), ['echo', 'boom']);
  assert.equal(list.body.result.tools[0].run, undefined);
  const call = await rpc(b.port, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'echo', arguments: { t: '好' } } });
  assert.deepEqual(call.body.result, { content: [{ type: 'text', text: 'you said 好' }], isError: false });
  const bad = await rpc(b.port, { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'boom' } });
  assert.equal(bad.body.result.isError, true);
  assert.equal(bad.body.result.content[0].text, 'nope');
  assert.equal((await rpc(b.port, { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'nope' } })).body.error.code, -32602);
  assert.equal((await rpc(b.port, { jsonrpc: '2.0', id: 6, method: 'resources/list' })).body.error.code, -32601);
  const batch = await rpc(b.port, [{ jsonrpc: '2.0', id: 7, method: 'ping' }, { jsonrpc: '2.0', method: 'notifications/x' }]);
  assert.deepEqual(batch.body, [{ jsonrpc: '2.0', id: 7, result: {} }]);
  // Protection: no token, a wrong token, and a request from a web page.
  assert.equal((await rpc(b.port, { jsonrpc: '2.0', id: 8, method: 'ping' }, { authorization: '' })).status, 401);
  assert.equal((await rpc(b.port, { jsonrpc: '2.0', id: 9, method: 'ping' }, { authorization: 'Bearer wrong' })).status, 401);
  assert.equal((await rpc(b.port, { jsonrpc: '2.0', id: 10, method: 'ping' }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await rpc(b.port, { jsonrpc: '2.0', id: 11, method: 'ping' }, { origin: 'http://localhost:5173' })).status, 200);
  assert.equal((await fetch(`http://127.0.0.1:${b.port}/mcp`, { headers: { authorization: `Bearer ${TOKEN}` } })).status, 405);
  const st = b.status();
  assert.equal(st.clients[0].name, 'Claude');
  assert.equal(st.lastCall.tool, 'boom'); // an unknown tool is not a call
});

/** Run the stdio relay like Claude Desktop would, send lines, collect the replies. */
function relay(env, lines, want) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [RELAY], { env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'inherit'] });
    const got = [];
    let buf = '';
    child.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) { got.push(JSON.parse(buf.slice(0, i))); buf = buf.slice(i + 1); }
      if (got.length >= want) child.stdin.end();
    });
    child.on('exit', () => resolve(got));
    child.on('error', reject);
    for (const l of lines) child.stdin.write(`${JSON.stringify(l)}\n`);
    setTimeout(() => child.kill(), 8000);
  });
}

test('stdio relay: Claude Desktop and Codex reach the app through it; clear messages when they cannot', async (t) => {
  const b = await startAgentBridge({ port: 0, token: TOKEN, tools: [echo], info: { name: 'skillslab', version: '9' } });
  t.after(() => b.close());
  const ok = await relay({ SKILLSLAB_PORT: String(b.port), SKILLSLAB_TOKEN: TOKEN }, [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', clientInfo: { name: 'codex' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'echo', arguments: { t: 'x' } } },
  ], 2);
  assert.deepEqual(ok.map((m) => m.id), [1, 2]);
  assert.equal(ok[1].result.content[0].text, 'you said x');
  const wrong = await relay({ SKILLSLAB_PORT: String(b.port), SKILLSLAB_TOKEN: 'old' }, [{ jsonrpc: '2.0', id: 1, method: 'ping' }], 1);
  assert.match(wrong[0].error.message, /copy it again/);
  const closed = await relay({ SKILLSLAB_PORT: '1', SKILLSLAB_TOKEN: TOKEN }, [{ jsonrpc: '2.0', id: 1, method: 'ping' }], 1);
  assert.match(closed[0].error.message, /not open|connection failed/);
});

test('client setup: commands for Claude Code, Codex and Claude Desktop; the token is masked for display', () => {
  const a = { port: 47821, token: 'secret-tok', exe: '/Applications/SkillsLab Studio.app/Contents/MacOS/SkillsLab Studio', script: '/x/app.asar/src/main/agent-bridge-stdio.cjs' };
  const cc = clientSetup({ client: 'claude-code', ...a });
  assert.match(cc, /^claude mcp add skillslab --scope user -e ELECTRON_RUN_AS_NODE=1 -e SKILLSLAB_PORT=47821 -e SKILLSLAB_TOKEN=secret-tok -- "\/Applications\/SkillsLab Studio.app/);
  assert.match(clientSetup({ client: 'codex', ...a }), /^\[mcp_servers\.skillslab\]\ncommand = ".*SkillsLab Studio"\nargs = \[".*agent-bridge-stdio\.cjs"\]\nenv = \{ ELECTRON_RUN_AS_NODE = "1", SKILLSLAB_PORT = "47821", SKILLSLAB_TOKEN = "secret-tok" \}$/);
  const desk = JSON.parse(clientSetup({ client: 'claude-desktop', ...a }));
  assert.equal(desk.mcpServers.skillslab.env.SKILLSLAB_TOKEN, 'secret-tok');
  assert.ok(!maskToken(cc, a.token).includes('secret-tok'));
  const merged = mergeDesktopConfig({ mcpServers: { other: { command: 'x' } }, theme: 'dark' }, desk.mcpServers.skillslab);
  assert.deepEqual(Object.keys(merged.mcpServers), ['other', 'skillslab']);
  assert.equal(merged.theme, 'dark');
});

test('agent tools: write a plan, check it, and never generate without the user saying yes', async () => {
  const calls = [];
  const project = { id: 'p1', title: '雨夜', brief: '雨夜便利店', duration: 20, ratio: '9:16', version: 1, chat: [], plan: { director: { title: '雨夜' }, shots: [{ n: 1, what: '店员递伞', seconds: 4 }] }, assets: { keyframes: {}, clips: {}, final: null } };
  let answer = false;
  const deps = {
    call: async (name, ...args) => {
      calls.push([name, ...args]);
      if (name === 'lab:applyPlan' || name === 'lab:get' || name === 'lab:update') return project;
      if (name === 'lab:estimate') return { images: 2, videoSeconds: 8, cost: null };
      if (name === 'lab:continuity') return [];
      if (name === 'lab:insights') return { camera: { text: '都是固定机位' } };
      return null;
    },
    catalog: () => ({ skills: [{ id: 'push', title: '慢推到特写', blurb: '镜头慢推', labels: { stage: ['camera'] }, path: 'skills/craft/push' }, { id: 'neon', title: '雨夜霓虹', blurb: '湿地面反光', labels: { stage: ['lighting'] }, path: 'skills/x/neon' }] }),
    readSkill: (p) => `# ${p}`,
    confirm: async () => answer,
    abs: (r) => `/w/${r}`, ffmpeg: () => null, digest: () => 'summary', client: () => 'Claude', canGenerate: () => true, version: '0.4.0',
  };
  const tools = Object.fromEntries(agentTools(deps).map((x) => [x.name, x]));
  const plan = { director: { title: '雨夜', characters: [{ id: 'a', name: '小周', identity: '短发' }] }, shots: [{ what: '店员递伞', seconds: 4 }] };
  const w = await tools.lab_write_plan.run({ id: 'p1', plan });
  assert.deepEqual(calls.find((c) => c[0] === 'lab:applyPlan'), ['lab:applyPlan', 'p1', plan]);
  assert.match(w.content[0].text, /no issues/);
  assert.ok(calls.some((c) => c[0] === 'lab:say' && c[2].via === 'Claude'));
  // Paid generation: declined → nothing starts; approved → it starts.
  const no = await tools.lab_generate.run({ id: 'p1', what: 'clips' });
  assert.match(no.content[0].text, /declined/);
  assert.ok(!calls.some((c) => c[0] === 'lab:generate'));
  answer = true;
  await tools.lab_generate.run({ id: 'p1', what: 'clips' });
  assert.deepEqual(calls.find((c) => c[0] === 'lab:generate'), ['lab:generate', 'p1', { what: 'clips', shots: undefined }]);
  const found = JSON.parse((await tools.skills_search.run({ query: '慢推 特写' })).content[0].text);
  assert.equal(found[0].id, 'push');
  assert.equal((await tools.skill_read.run({ id: 'push' })).content[0].text, '# skills/craft/push/SKILL.md');
  await assert.rejects(tools.lab_update_shot.run({ id: 'p1', n: 1, fields: { evil: 1 } }), /No known fields/);
  // The plan schema, loosened: only director, shots, and each shot's what and seconds are required.
  const r = relaxed(PLAN_SCHEMA);
  assert.deepEqual(r.required, ['director', 'shots']);
  assert.deepEqual(r.properties.shots.items.required, ['what', 'seconds']);
  assert.equal(r.properties.director.required, undefined);
});

async function motionClient(t, { confirm, renderMotion, ffmpeg = null } = {}) {
  const { registerLab } = await import('../src/main/lab/ipc.mjs');
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-motion-'));
  const { libraryCatalog } = await import('../src/main/lab/mine.mjs');
  const resources = path.join(HERE, '..', 'resources');
  const catalog = libraryCatalog(JSON.parse(fs.readFileSync(path.join(resources, 'catalog.json'), 'utf8')), resources);
  const before = { SKILLSSTUDIO_MOTION: process.env.SKILLSSTUDIO_MOTION, SKILLSSTUDIO_MOTION_ENV_FILE: process.env.SKILLSSTUDIO_MOTION_ENV_FILE };
  t.after(() => {
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    fs.rmSync(ws, { recursive: true, force: true });
  });
  process.env.SKILLSSTUDIO_MOTION = '1';
  process.env.SKILLSSTUDIO_MOTION_ENV_FILE = path.join(ws, '.env');
  fs.writeFileSync(process.env.SKILLSSTUDIO_MOTION_ENV_FILE, 'ANTHROPIC_API_KEY=test-only-secret\n');
  const H = {};
  registerLab({
    handle: (name, fn) => { H[name] = fn; }, resources, emit() {}, client: () => null,
    settings: { get: k => k === 'workspace' ? ws : undefined, mediaKeys: () => [] }, tools: () => ({ ffmpeg }), renderMotion,
  });
  const tools = agentTools({
    call: async (name, ...args) => H[name](...args), client: () => 'Test', digest: () => '', catalog: () => catalog,
    canGenerate: () => false, confirm, ffmpeg: () => ffmpeg, abs: rel => path.resolve(ws, rel),
  });
  const bridge = await startAgentBridge({ port: 0, token: TOKEN, tools, info: { name: 'skillslab', version: 'test' } });
  t.after(() => bridge.close());
  async function call(name, args = {}) {
    const { body } = await rpc(bridge.port, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } });
    const first = body.result.content[0];
    if (body.result.isError) throw Error(first.text);
    if (first.type === 'image') return first;
    try { return JSON.parse(first.text); } catch { return first.text; }
  }
  return call;
}

test('MCP exposes animation readiness and the bundled Remotion skill without credentials', async (t) => {
  const call = await motionClient(t);
  const overview = await call('skillslab_overview');
  assert.equal(overview.remotion.runtime, true);
  assert.equal(overview.remotion.authorConfigured, true);
  assert.equal(typeof overview.remotion.codexInstalled, 'boolean');
  assert.doesNotMatch(JSON.stringify(overview), /test-only-secret/);
  const hits = await call('skills_search', { target: 'code2anything' });
  assert.deepEqual(hits, await call('skills_search', { target: 'remotion' }));
  const skill = hits.find(s => s.id === 'remotion-explainer');
  assert.equal(skill.target, 'remotion');
  assert.ok(hits.every(s => s.target === 'remotion'));
  const { id } = await call('lab_create', { brief: 'Orbit' });
  const recipe = await call('lab_add_skill', { id, skill: skill.id });
  assert.equal(recipe[0].target, 'remotion');
  process.env.SKILLSSTUDIO_MOTION = '0';
  fs.writeFileSync(process.env.SKILLSSTUDIO_MOTION_ENV_FILE, 'ANTHROPIC_API_KEY=\n');
  const unavailable = (await call('skillslab_overview')).remotion;
  assert.equal(unavailable.runtime, false);
  assert.equal(unavailable.authorConfigured, false);
});

test('MCP director selects Remotion for a shot or a whole plan without silent fallback', async (t) => {
  const call = await motionClient(t);
  const { id } = await call('lab_create', { brief: 'Orbit' });
  const plan = { director: {}, shots: [{ what: 'Orbit', executor: 'remotion', seconds: 2, motionId: 'client-supplied' }, { what: 'Sky', seconds: 4 }] };
  await call('lab_write_plan', { id, plan });
  const saved = (await call('lab_open', { id })).plan;
  assert.deepEqual(saved.shots.map(s => s.executor), ['remotion', 'video']);
  const { motionId } = saved.shots[0];
  assert.match(motionId, /^[a-f0-9-]{36}$/);
  const update = fields => call('lab_update_shot', { id, n: 1, fields });
  assert.equal((await update({ what: 'Orbit faster' })).motionId, motionId);
  const video = await update({ executor: 'video' });
  assert.equal(video.executor, 'video');
  assert.equal(video.motionId, undefined);
  const switched = await update({ executor: 'remotion' });
  assert.match(switched.motionId, /^[a-f0-9-]{36}$/);
  assert.notEqual(switched.motionId, motionId);
  await assert.rejects(update({ executor: 'typo' }), /executor/);
  const forced = { director: { forbidVideoModel: true }, shots: [{ what: 'Diagram', seconds: 3 }] };
  await call('lab_write_plan', { id, plan: forced });
  const forcedShot = (await call('lab_open', { id })).plan.shots[0];
  assert.equal(forcedShot.executor, 'remotion');
  assert.match(forcedShot.motionId, /^[a-f0-9-]{36}$/);
  process.env.SKILLSSTUDIO_MOTION = '0';
  await assert.rejects(call('lab_write_plan', { id, plan: { director: {}, shots: [{ what: 'oops', executor: 'typo' }] } }), /executor/);
  await assert.rejects(call('lab_write_plan', { id, plan }), /Remotion/);
  await assert.rejects(call('lab_write_plan', { id, plan: forced }), /Remotion/);
  await assert.rejects(update({ executor: 'remotion', what: 'Rejected' }), /Remotion/);
  assert.deepEqual((await call('lab_open', { id })).plan.shots[0], forcedShot);
});

async function waitForJob(call, id) {
  const deadline = Date.now() + 30000;
  let status = await call('lab_status', { id });
  while (status.running && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 100));
    status = await call('lab_status', { id });
  }
  assert.equal(status.running, false, 'generation timed out');
  return status;
}

test('MCP asks before rendering only the selected animation with its recipe skills', async (t) => {
  const renders = [];
  const approvals = [];
  let approve = false;
  const call = await motionClient(t, {
    confirm: async ({ detail }) => { approvals.push(detail); return approve; },
    renderMotion: async (ctx, shot) => {
      renders.push([shot.n, shot.motionId, ctx.code2AnythingSkills().names]);
      return { kind: 'remotion', status: 'done', file: 'fixture.mp4' };
    },
  });
  const { id } = await call('lab_create', { brief: 'Orbit' });
  await call('lab_add_skill', { id, skill: 'remotion-explainer' });
  await call('lab_write_plan', { id, plan: { director: {}, shots: [{ what: 'Orbit', executor: 'remotion', seconds: 2 }, { what: 'Sky', seconds: 4 }] } });
  const { motionId } = (await call('lab_open', { id })).plan.shots[0];
  assert.equal((await call('lab_check', { id })).cost.motionShots, 1);
  const clips = { id, what: 'clips', shots: [1] };
  assert.match(await call('lab_generate', clips), /declined/);
  assert.match(approvals[0], /1.*Remotion/);
  assert.deepEqual(renders, []);
  approve = true;
  const started = await call('lab_generate', clips);
  assert.deepEqual(started.estimate, { images: 0, videoSeconds: 0, cost: null, motionShots: 1 });
  const status = await waitForJob(call, id);
  assert.deepEqual(renders, [[1, motionId, ['remotion-explainer']]]);
  assert.deepEqual(status.shots.map(s => [s.executor, s.clip]), [['remotion', 'done'], ['video', 'none']]);
  await call('lab_update_shot', { id, n: 1, fields: { what: 'Orbit faster' } });
  assert.equal((await call('lab_status', { id })).shots[0].clip, 'stale');
  assert.equal((await call('lab_open', { id })).generated.clips[1], 'stale');
  await call('lab_update_shot', { id, n: 1, fields: { executor: 'video' } });
  assert.equal((await call('lab_status', { id })).shots[0].clip, 'none');
});

test('MCP previews a Remotion clip without a keyframe and cuts it into the film', async (t) => {
  const { findTools } = await import('../src/main/media/tools.mjs');
  const { execFileSync } = await import('node:child_process');
  const ffmpeg = findTools({ refresh: true }).ffmpeg;
  if (!ffmpeg) return t.skip('no ffmpeg on this machine');
  const call = await motionClient(t, {
    ffmpeg, confirm: async () => true,
    renderMotion: async ({ store, project }) => {
      const file = store.rel(project.id, 'fixture.mp4');
      execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'color=blue:s=320x180:r=24:d=2', store.abs(file)]);
      return { kind: 'remotion', status: 'done', file };
    },
  });
  const { id } = await call('lab_create', { brief: 'Blue' });
  await call('lab_write_plan', { id, plan: { director: {}, shots: [{ what: 'Blue', executor: 'remotion', seconds: 2 }] } });
  await call('lab_generate', { id, what: 'clips' });
  await waitForJob(call, id);
  const preview = await call('lab_look', { id, n: 1 });
  assert.equal('data' in preview, false, 'MCP must not inline JPEG data');
  assert.equal(fs.readFileSync(preview.localFile).readUInt16BE(0), 0xffd8);
  assert.equal((await call('lab_look', { id, n: 1, clip_at: 0.5 })).at, 0.5);
  const inventory = await call('lab_media', { id, action: 'list' });
  assert.ok(inventory.items.some(x => x.id === 'shot:1'));
  const info = await call('lab_media', { id, action: 'info', media: 'shot:1' });
  assert.equal(info.duration, 2);
  assert.equal(info.audio, false);
  await assert.rejects(call('lab_media', { id, action: 'frame', media: '../private.mp4' }), /Unknown media/);
  await call('lab_generate', { id, what: 'edit' });
  const status = await waitForJob(call, id);
  assert.match(status.film || '', /\.mp4$/, status.last.join('\n'));
  const frame = await call('lab_look', { id, film_at: 0.5 });
  assert.equal(frame.media, 'film');
  assert.ok(fs.existsSync(frame.localFile));
  assert.ok(JSON.stringify(frame).length < 1024);
  await call('lab_update_shot', { id, n: 1, fields: { what: 'Green' } });
  await assert.rejects(call('lab_look', { id, n: 1 }), /stale/);
});

test('lab:applyPlan normalises a hand-written plan and lab:say leaves a note', async () => {
  const { registerLab } = await import('../src/main/lab/ipc.mjs');
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-lab-'));
  const H = {};
  const vals = { workspace: ws, provider: 'gateway' };
  registerLab({ handle: (n, f) => { H[n] = f; }, settings: { get: (k) => vals[k], mediaKeys: () => [] }, net: { fetch }, emit: () => {}, client: () => null, tools: () => ({ ffmpeg: null }), resources: path.join(HERE, '..', 'resources'), candStore: () => null, dialog: {}, shell: {}, win: () => null, mineRoot: () => path.join(ws, 'skills') });
  const p = await H['lab:create']({ brief: 'x', duration: 10 });
  await assert.rejects(async () => H['lab:applyPlan'](p.id, { director: {}, shots: [{ seconds: 3 }] }), /needs "what"/);
  const q = await H['lab:applyPlan'](p.id, { director: { title: '标题' }, shots: [{ what: 'a', seconds: 40 }, { what: 'b' }] });
  assert.equal(q.title, '标题');
  assert.deepEqual(q.plan.shots.map((s) => [s.n, s.seconds, s.executor]), [[1, 15, 'video'], [2, 5, 'video']]);
  assert.deepEqual(q.plan.director.characters, []);
  assert.equal(q.stages.shots, 'done');
  const r = await H['lab:say'](p.id, { text: '规划好了', via: 'Claude' });
  assert.deepEqual([r.chat.at(-1).text, r.chat.at(-1).via], ['规划好了', 'Claude']);
});
