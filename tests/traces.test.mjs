import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { TraceLog } from '../src/main/lab/traces.mjs';
import { traceRecord, slim } from '../src/main/trace.mjs';
import { createMessage } from '../src/main/llm.mjs';
import { zipDir } from '../src/main/distill/distill.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'traces-'));
const lines = (file) => fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
// An Anthropic-shaped client whose stream replies with thinking and text.
const fakeClient = (reply) => {
  const api = { stream: () => { const handlers = {}; return { on(ev, fn) { handlers[ev] = fn; return this; }, finalMessage: async () => { handlers.thinking?.('想一想'); return reply; } }; } };
  return { __sslabBase: 'fake-trace', messages: api, beta: { messages: api } };
};
const reply = { model: 'claude-x', content: [{ type: 'thinking', thinking: '先看第 2 镜' }, { type: 'text', text: '{"reply":"好"}' }], stop_reason: 'end_turn', usage: { input_tokens: 120, output_tokens: 30 } };

test('traces are off by default: no files, the call runs as before', async () => {
  const ws = tmp();
  let on = false;
  const log = new TraceLog({ workspace: () => ws, enabled: () => on, version: 't' });
  const out = await log.run('261212-abcdef', { kind: 'chat', message: 'hi' }, () => createMessage(fakeClient(reply), { model: 'm', max_tokens: 10, messages: [{ role: 'user', content: 'hi' }] }));
  assert.equal(out.content[1].text, '{"reply":"好"}');
  assert.equal(fs.existsSync(path.join(ws, 'lab')), false);
  assert.deepEqual(log.stats(), { on: false, files: 0, bytes: 0, turns: 0, projects: 0 });
});

test('a turn keeps the whole exchange: request, raw reply with thinking, usage, the decision', async () => {
  const ws = tmp();
  const log = new TraceLog({ workspace: () => ws, enabled: () => true, version: '0.4.0' });
  const img = `data:image/jpeg;base64,${'A'.repeat(4000)}`;
  await log.run('261212-abcdef', { kind: 'chat', message: '第 2 镜换成慢推' }, async () => {
    await createMessage(fakeClient(reply), { model: 'claude-x', system: '你是导演', max_tokens: 100, messages: [{ role: 'user', content: [{ type: 'text', text: '项目现状…' }, { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'B'.repeat(5000) } }] }], api_key: 'sk-secret' }, { onProgress: () => {} });
    traceRecord({ type: 'decision', reply: '好', edits: [{ type: 'set_shot', n: 2 }] });
    traceRecord({ type: 'note', picture: img });
  });
  const [file] = fs.readdirSync(path.join(ws, 'lab', '261212-abcdef', 'traces'));
  const L = lines(path.join(ws, 'lab', '261212-abcdef', 'traces', file));
  assert.deepEqual(L.map((x) => x.type), ['turn', 'call', 'decision', 'note', 'turn_end']);
  assert.ok(L.every((x) => x.turn === L[0].turn));
  assert.equal(L[0].message, '第 2 镜换成慢推');
  assert.equal(L[0].app, '0.4.0');
  const call = L[1];
  assert.equal(call.request.system, '你是导演');
  assert.equal(call.request.messages[0].content[0].text, '项目现状…');
  assert.match(call.request.messages[0].content[1].source.data, /^<base64 \d+ KB>$/); // media by size only
  assert.equal(JSON.stringify(call).includes('sk-secret'), false);
  assert.deepEqual(call.response.content[0], { type: 'thinking', thinking: '先看第 2 镜' });
  assert.deepEqual(call.response.usage, { input_tokens: 120, output_tokens: 30 });
  assert.ok(call.ms >= 0);
  assert.deepEqual(L[2].edits, [{ type: 'set_shot', n: 2 }]);
  assert.match(L[3].picture, /^<image\/jpeg \d+ KB>$/);
  assert.equal(L[4].calls, 1);
  const st = log.stats();
  assert.deepEqual([st.files, st.turns, st.projects], [1, 1, 1]);
});

test('a failed turn and a failed call are kept with their error; bad ids are not traced', async () => {
  const ws = tmp();
  const log = new TraceLog({ workspace: () => ws, enabled: () => true });
  const broken = { __sslabBase: 'fake-broken', messages: { stream: () => ({ on() { return this; }, finalMessage: async () => { throw Object.assign(new Error('HTTP 402 insufficient_quota'), { status: 402 }); } }) } };
  await assert.rejects(log.run('261212-ffffff', { kind: 'plan' }, () => createMessage(broken, { model: 'm', max_tokens: 1, messages: [] })), /402/);
  const dir = path.join(ws, 'lab', '261212-ffffff', 'traces');
  const L = lines(path.join(dir, fs.readdirSync(dir)[0]));
  assert.deepEqual(L.map((x) => x.type), ['turn', 'call', 'turn_end']);
  assert.match(L[1].error, /402/);
  assert.match(L[2].error, /402/);
  assert.equal(await log.run('../escape', { kind: 'x' }, async () => 7), 7);
  assert.equal(fs.existsSync(path.join(ws, 'escape')), false);
});

test('the user\'s agent: tool calls land in the experiment they name, or in agent/traces', () => {
  const ws = tmp();
  const log = new TraceLog({ workspace: () => ws, enabled: () => true });
  log.record('261212-abcdef', { type: 'tool', client: 'Claude', tool: 'lab_write_plan', args: { id: '261212-abcdef' }, ms: 3 });
  log.record(undefined, { type: 'tool', client: 'Codex', tool: 'skills_search', args: { query: '慢推' }, ms: 1 });
  assert.equal(lines(path.join(ws, 'lab', '261212-abcdef', 'traces', fs.readdirSync(path.join(ws, 'lab', '261212-abcdef', 'traces'))[0]))[0].tool, 'lab_write_plan');
  assert.equal(lines(path.join(ws, 'agent', 'traces', fs.readdirSync(path.join(ws, 'agent', 'traces'))[0]))[0].client, 'Codex');
});

test('export collects traces, each experiment\'s project.json, scout logs and the persona into a zip; clear removes only traces', async () => {
  const ws = tmp();
  const log = new TraceLog({ workspace: () => ws, enabled: () => true, version: '0.4.0' });
  const id = '261212-abcdef';
  fs.mkdirSync(path.join(ws, 'lab', id), { recursive: true });
  fs.writeFileSync(path.join(ws, 'lab', id, 'project.json'), JSON.stringify({ id, chat: [{ role: 'user', text: 'hi' }] }));
  await log.run(id, { kind: 'chat', message: 'hi' }, async () => traceRecord({ type: 'decision', reply: 'ok' }));
  log.record(null, { type: 'tool', tool: 'lab_list' });
  fs.mkdirSync(path.join(ws, 'sessions'), { recursive: true });
  fs.writeFileSync(path.join(ws, 'sessions', '2026-12-12.json'), '{"brief":"找一镜到底"}');
  fs.mkdirSync(path.join(ws, 'agent'), { recursive: true });
  fs.writeFileSync(path.join(ws, 'agent', 'persona.json'), '{"taste":[]}');
  const dest = path.join(tmp(), 'skillslab-traces-x');
  fs.mkdirSync(dest);
  const m = log.collect(dest, { sessionsDir: path.join(ws, 'sessions'), personaFile: path.join(ws, 'agent', 'persona.json'), list: () => [{ id, title: '雨夜', brief: 'b' }] });
  assert.equal(m.format, 'skillslab.traces/1');
  assert.deepEqual(m.experiments, [{ id, title: '雨夜', brief: 'b' }]);
  assert.equal(m.scoutSessions, 1);
  for (const f of ['manifest.json', 'persona.json', `experiments/${id}/project.json`, 'scout-sessions/2026-12-12.json']) assert.ok(fs.existsSync(path.join(dest, f)), f);
  assert.equal(fs.readdirSync(path.join(dest, 'experiments', id, 'traces')).length, 1);
  assert.equal(fs.readdirSync(path.join(dest, 'agent', 'traces')).length, 1);
  const zip = path.join(path.dirname(dest), 'out.zip');
  zipDir(dest, zip);
  assert.equal(fs.readFileSync(zip).subarray(0, 2).toString(), 'PK');
  log.clear();
  assert.equal(log.stats().files, 0);
  assert.ok(fs.existsSync(path.join(ws, 'lab', id, 'project.json')));
  assert.ok(fs.existsSync(path.join(ws, 'sessions', '2026-12-12.json')));
});

test('slim keeps text, drops keys, and shrinks media', () => {
  const v = slim({ system: 'x'.repeat(5000), apiKey: 'k', authorization: 'Bearer y', images: [`data:image/png;base64,${'Q'.repeat(8000)}`], fn: () => 1 });
  assert.equal(v.system.length, 5000);
  assert.equal(v.apiKey, undefined);
  assert.equal(v.authorization, undefined);
  assert.match(v.images[0], /^<image\/png \d+ KB>$/);
  assert.equal('fn' in v, false);
});
