import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { codexArgs, codexBinary } from '../src/main/codex-cli.mjs';
import { createDirector } from '../src/main/lab/director-codex.mjs';
import { directorProvider } from '../src/main/codex-provider.mjs';
import { agentTurn } from '../src/main/lab/agent.mjs';
import { registerLab } from '../src/main/lab/ipc.mjs';
import { AGENT_SCHEMA, PLAN_SCHEMA } from '../src/main/lab/schema.mjs';

const settings = values => ({ apiKey: () => 'app-test-secret', get: key => ({ model: 'director-model', ...values })[key] });
const answer = { reply: '确认后再生成', ask: null, ledger: [], edits: [], proposals: [], search: [] };
const request = { system: 'Director', messages: [{ role: 'user', content: 'Greeting' }], schema: AGENT_SCHEMA };
const chat = value => Response.json({ choices: [{ message: { content: JSON.stringify(value) } }] });
const skip = await codexBinary().then(() => false, err => {
  if (process.env.npm_lifecycle_event === 'director:check') throw err;
  return 'Run npm run codex:install for native CLI integration tests';
});

test('Director uses the app account and ephemeral read-only execution', () => {
  const provider = directorProvider(settings({ provider: 'gateway', mediaBaseURL: 'http://localhost/v1' }));
  assert.equal(provider.endpoint, 'http://localhost/v1/chat/completions');
  assert.equal(provider.headers.authorization, 'Bearer app-test-secret');
  assert.throws(() => directorProvider({ apiKey: () => '' }), /API Key/);
  const args = codexArgs({ outputSchema: '/test dir/decision.json', previous: 'motion-thread', model: provider.model });
  assert.equal(args[args.indexOf('--sandbox') + 1], 'read-only');
  assert.equal(args[args.indexOf('--output-schema') + 1], '/test dir/decision.json');
  assert.ok(args.includes('--ephemeral') && args.includes('shell_tool') && !args.includes('resume'));
});

// Populate every required field in the actual production schema.
function sample(schema) {
  if (schema.anyOf) return sample(schema.anyOf[0]);
  if (schema.enum) return schema.enum[0];
  if (schema.type === 'object') return Object.fromEntries(Object.entries(schema.properties).map(([k, s]) => [k, sample(s)]));
  return { string: '', integer: 1, number: 5, boolean: false, array: [], null: null }[schema.type];
}

test('one Director thread plans, retries, redoes a station and steers a later chat replan', { skip, timeout: 15000 }, async t => {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), '导演 test '));
  t.after(() => fs.rm(workspace, { recursive: true, force: true }));
  const plan = sample(PLAN_SCHEMA);
  plan.director.title = 'Moon';
  plan.shots = [{ ...sample(PLAN_SCHEMA.properties.shots.items), what: 'Moonrise', camera: 'wide' }];
  const invalid = structuredClone(plan);
  invalid.stage = 'director';
  delete invalid.director.forbidVideoModel;
  const tool = (name, args, id) => Response.json({ choices: [{ message: { tool_calls: [
    { id, type: 'function', function: { name, arguments: JSON.stringify(args) } },
  ] } }] });
  const decisions = [
    tool('lab_set_brief', { brief: 'Moon without narration' }, 'brief'),
    tool('lab_plan_context', {}, 'context'),
    tool('lab_submit_plan', { stage: 'director', plan: invalid }, 'invalid'),
    tool('lab_submit_plan', { stage: 'director', plan }, 'valid'),
    tool('proposals', { what: 'clips', label: '生成', shots: [1] }, 'proposal'),
    Response.json({ choices: [{ message: { content: answer.reply } }] }),
    tool('lab_plan_context', {}, 'context2'),
    tool('lab_submit_plan', { stage: 'director', plan }, 'wrong-stage'),
    tool('lab_submit_plan', { stage: 'camera', plan: { ...plan, shots: [{ ...plan.shots[0], camera: 'close', what: 'unrelated change' }] } }, 'camera'),
    Response.json({ choices: [{ message: { content: 'camera updated' } }] }),
  ];
  const turns = [];
  const ready = Promise.withResolvers(), release = Promise.withResolvers();
  const handlers = new Map(), calls = [];
  registerLab({
    handle: (name, fn) => handlers.set(name, fn),
    emit(e) { if (e.stage === 'steering' && e.turnId) turns.push(e.turnId); },
    settings: settings({ workspace, provider: 'gateway', mediaBaseURL: 'http://localhost/v1', webSearch: false }),
    resources: fileURLToPath(new URL('../resources', import.meta.url)),
    client: () => assert.fail('Director called the legacy SDK'),
    net: { async fetch(url, init) {
      calls.push({ url, ...init, body: JSON.parse(init.body) });
      if (decisions.length) return decisions.shift();
      const messages = calls.at(-1).body.messages;
      const last = messages.at(-1).content;
      if (calls.length === 11) return tool('lab_plan_context', {}, 'later');
      if (calls.length === 12) {
        ready.resolve();
        await release.promise;
        return Response.json({ choices: [{ message: { content: 'Reviewing the new brief' } }] });
      }
      if (last.includes('## 用户追加要求')) {
        const next = { ...plan, shots: [{ ...plan.shots[0], what: 'Sunset', dialogue: last.includes('全片不要旁白') ? '' : 'Narration' }] };
        return tool('lab_submit_plan', { stage: 'director', plan: next }, 'redraft');
      }
      return Response.json({ choices: [{ message: { content: 'Revised' } }] });
    } },
  });
  const created = handlers.get('lab:create')({ brief: 'Moonrise' });
  const result = await handlers.get('lab:chat')(created.id, { text: 'Plan a moonrise' });
  assert.equal(result.chat.at(-1).text, answer.reply);
  assert.equal(result.brief, 'Moon without narration');
  assert.equal(result.chat.at(-1).planned, true);
  assert.match(calls[2].body.messages.at(-1).content, /Moon without narration/);
  assert.match(calls[3].body.messages.at(-1).content, /remove "stage"/);
  assert.match(calls[3].body.messages.at(-1).content, /forbidVideoModel/);
  assert.match(calls[4].body.messages.at(-1).content, /"saved": true/);
  assert.equal(turns.length, 1);
  const thread = () => fs.readFile(path.join(workspace, 'lab', created.id, 'director', 'thread'), 'utf8');
  const firstThread = await thread();
  assert.equal(result.chat.at(-1).proposals[0].what, 'clips');
  assert.deepEqual(result.assets.clips, {});
  assert.equal(result.plan.shots[0].camera, 'wide');
  const revised = await handlers.get('lab:plan')(created.id, { stage: 'camera', instruction: 'go closer' });
  assert.equal(revised.plan.shots[0].camera, 'close');
  assert.equal(revised.plan.shots[0].what, 'Moonrise');
  assert.equal(revised.usage.llmCalls, 10);
  assert.equal(calls.length, 10);
  assert.equal(turns.length, 2);
  assert.equal(await thread(), firstThread);
  assert.match(calls[8].body.messages.at(-1).content, /allowed values/);
  assert.ok(calls[6].body.messages.some(m => m.role === 'assistant' && m.content === answer.reply));
  assert.ok(calls.every(c => c.body.tools.some(t => t.function.name === 'lab_submit_plan')));
  assert.ok(calls.every(c => !c.body.tools.some(t => t.function.name === 'lab_replan')));
  assert.ok(calls[0].body.tools.some(t => t.function.name === 'proposals'));
  assert.ok(!calls[6].body.tools.some(t => t.function.name === 'proposals'));
  const later = handlers.get('lab:chat')(created.id, { text: '改成日落，重新规划' });
  await Promise.race([ready.promise, later.then(r => assert.fail(r.chat.at(-1).text))]);
  try {
    assert.equal(await handlers.get('lab:steer')(created.id, { turnId: turns.at(-1), text: '全片不要旁白' }), true);
  } finally { release.resolve(); }
  const updated = await later;
  assert.equal(await thread(), firstThread);
  assert.equal(turns.length, 3);
  assert.match(calls[11].body.messages.at(-1).content, /"camera":"close"/);
  assert.match(calls[12].body.messages.at(-1).content, /全片不要旁白/);
  assert.match(calls[13].body.messages.at(-1).content, /"saved": true/);
  assert.equal(updated.plan.shots[0].what, 'Sunset');
  assert.equal(updated.plan.shots[0].dialogue, '');
  assert.equal(updated.chat.at(-1).text, 'Revised');
  assert.equal(updated.chat.at(-2).steered, true);
  for (const { url, headers, body } of calls) {
    assert.equal(url, 'http://localhost/v1/chat/completions');
    assert.equal(headers.authorization, 'Bearer app-test-secret');
    assert.equal(body.model, 'director-model');
    if (body.tools) {
      assert.ok(!body.tools.some(t => ['lab_generate', 'shell_command', 'apply_patch'].includes(t.function.name)));
    }
    assert.doesNotMatch(JSON.stringify(body), /app-test-secret|SKILLSLAB_TURN_TOKEN/);
  }
  assert.match(calls[0].body.messages.at(-1).content, /Plan a moonrise/);
  assert.match(calls[6].body.messages.at(-1).content, /go closer/);
});

test('real Codex sees only approved 3D frames and receives the stage receipt on the next step', { skip }, async () => {
  const stage = {
    listTools: async () => [{ name: 'previs_list', inputSchema: { type: 'object' } }],
    callTool: async () => ({ content: [{ type: 'image', mimeType: 'image/png', data: 'example-frame' }], structuredContent: { revision: 19 } }),
  };
  const project = { brief: 'Look', assets: { keyframes: {}, clips: {} } };
  for (const allowed of [false, true]) {
    const calls = [];
    const decide = createDirector(settings({ provider: 'anthropic' }), { async fetch(url, init) {
      calls.push(JSON.parse(init.body));
      const action = { action: 'call', name: 'previs_list', args: '{}', offset: 0 };
      return Response.json({ content: [{ type: 'text', text: JSON.stringify({ ...answer, stage: calls.length === 1 ? action : null }) }] });
    } });
    const turn = await agentTurn({ decide, project, catalog: { skills: [] }, message: 'Inspect', stage, confirmStageImages: async () => allowed });
    assert.equal(turn.calls, 2);
    assert.equal(turn.usedStage, true);
    const observation = calls[1].messages.at(-1).content;
    assert.match(JSON.stringify(observation), /revision/);
    if (allowed) assert.equal(observation[1].source.data, 'example-frame');
    else assert.doesNotMatch(JSON.stringify(calls), /example-frame/);
  }
});

test('real Codex rejects malformed decisions and aborts outstanding provider requests', { skip }, async () => {
  const app = settings({ provider: 'gateway', mediaBaseURL: 'http://localhost/v1' });
  const malformed = createDirector(app, { fetch: async () => chat({ edits: [{ type: 'remove_shot' }] }) });
  await assert.rejects(malformed(request), /数据格式/);
  const controller = new AbortController();
  let upstream;
  const cancel = createDirector(app, { fetch: async (_, init) => {
    upstream = init.signal;
    controller.abort();
    upstream.throwIfAborted();
  } });
  await assert.rejects(cancel({ ...request, signal: controller.signal }), { name: 'AbortError' });
  assert.ok(upstream.aborted);
});

test('native Responses preserves the CLI schema and streams visible answer text exactly once', { skip }, async () => {
  const progress = [];
  const json = JSON.stringify(answer);
  let sent;
  const decide = createDirector(settings({ provider: 'openai' }), { fetch: async (_, init) => {
    sent = JSON.parse(init.body);
    const events = [
      { type: 'response.created', response: { id: 'resp_fixture' } },
      { type: 'response.output_text.delta', delta: json.slice(0, 6) },
      { type: 'response.output_text.delta', delta: json.slice(6) },
      { type: 'response.output_item.done', item: { id: 'msg_fixture', type: 'message', role: 'assistant', content: [{ type: 'output_text', text: json }] } },
      { type: 'response.completed', response: { id: 'resp_fixture', status: 'completed' } },
    ];
    return new Response(events.map(e => `data: ${JSON.stringify(e)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } });
  } });
  assert.deepEqual(await decide({ ...request, onProgress: e => progress.push(e.delta) }), answer);
  assert.equal(sent.text.format.type, 'json_schema');
  assert.deepEqual(sent.text.format.schema, AGENT_SCHEMA);
  assert.equal(sent.instructions, request.system);
  assert.deepEqual(sent.tools, []);
  assert.equal(sent.tool_choice, 'none');
  assert.deepEqual(progress, [json.slice(0, 6), json.slice(6)]);
});

test('Director streams Messages and Chat Completions, rejecting truncated decisions', { skip }, async () => {
  const text = JSON.stringify(answer);
  for (const provider of ['gateway', 'anthropic']) {
    const progress = [];
    let truncated = false;
    const decide = createDirector(settings({ provider, baseURL: 'http://localhost/v1' }), { fetch: async () => {
      const events = provider === 'gateway' ? [
        { choices: [{ delta: { content: text } }] },
        { choices: [{ finish_reason: truncated ? 'length' : 'stop' }] },
      ] : [
        { type: 'content_block_delta', delta: { type: 'text_delta', text } },
        { type: 'message_delta', delta: { stop_reason: truncated ? 'max_tokens' : 'end_turn' } },
      ];
      return new Response(events.map(e => `data: ${JSON.stringify(e)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } });
    } });
    assert.deepEqual(await decide({ ...request, onProgress: e => progress.push(e.delta) }), answer);
    assert.deepEqual(progress, [text]);
    truncated = true;
    await assert.rejects(decide(request), /HTTP 422/);
  }
});

const stream = events => new Response(events.map(e => `data: ${JSON.stringify(e)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } });

test('Director resumes the same thread after reopening and isolates other projects and forks', { skip }, async t => {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'director-session '));
  t.after(() => fs.rm(workspace, { recursive: true, force: true }));
  const calls = [];
  function open() {
    const handlers = new Map();
    registerLab({
      handle: (name, fn) => handlers.set(name, fn), emit() {},
      settings: settings({ workspace, provider: 'gateway', mediaBaseURL: 'http://localhost/v1', webSearch: false }),
      resources: fileURLToPath(new URL('../resources', import.meta.url)),
      net: { async fetch(url, init) {
        calls.push(JSON.parse(init.body));
        if (calls.length === 3) return stream([
          { choices: [{ delta: { tool_calls: [{ index: 0, id: 'call_one', function: { name: 'lab_set_brief', arguments: '{"brief":' } }] } }] },
          { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '"winter"}' } }] }, finish_reason: 'tool_calls' }] },
        ]);
        return Response.json({ choices: [{ message: { content: 'plain response ' + calls.length } }] });
      } },
    });
    return Object.fromEntries(handlers);
  }
  const first = open();
  const a = first['lab:create']({ brief: 'Alpha' }), b = first['lab:create']({ brief: 'Beta' });
  const thread = p => fs.readFile(path.join(workspace, 'lab', p.id, 'director', 'thread'), 'utf8');
  const run = async (api, p, text) => {
    const result = await api['lab:chat'](p.id, { text });
    assert.match(result.chat.at(-1).text, /^plain response/);
    assert.equal(result.plan, null);
    return result;
  };
  await run(first, a, 'Alpha secret');
  const original = await thread(a);
  await run(first, b, 'Beta secret');
  assert.notEqual(await thread(b), original);
  assert.doesNotMatch(JSON.stringify(calls[1]), /Alpha secret/);
  const reopened = open();
  assert.equal((await run(reopened, a, 'change brief')).brief, 'winter');
  assert.equal(await thread(a), original);
  assert.doesNotMatch(JSON.stringify(calls[2]), /Beta secret|environment_context|SKILLSLAB_TURN_TOKEN/);
  assert.ok(calls[2].messages.some(m => m.role === 'assistant' && m.content === 'plain response 1'));
  const child = reopened['lab:fork'](a.id);
  await run(reopened, child, 'new version');
  assert.notEqual(await thread(child), original);
});

for (const provider of ['anthropic', 'openai']) test(`real Director MCP round trip using streamed ${provider} tools`, { skip }, async t => {
  const projectDir = await fs.mkdtemp(path.join(os.tmpdir(), 'director-tools '));
  t.after(() => fs.rm(projectDir, { recursive: true, force: true }));
  const calls = [];
  const net = { async fetch(url, init) {
    calls.push(JSON.parse(init.body));
    const first = calls.length === 1;
    if (provider === 'anthropic') return stream(first ? [
      { type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'tool_1', name: 'lab_open', input: {} } },
      { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '{}' } },
      { type: 'message_delta', delta: { stop_reason: 'tool_use' } },
    ] : [
      { type: 'content_block_delta', index: 0, delta: { text: 'Got it' } },
      { type: 'message_delta', delta: { stop_reason: 'end_turn' } },
    ]);
    const item = first ? { type: 'function_call', name: 'lab_open', arguments: '{}', call_id: 'call_one', id: 'fc_one' }
      : { type: 'message', role: 'assistant', id: 'msg_reply', content: [{ type: 'output_text', text: 'Got it' }] };
    const id = 'resp_' + calls.length;
    return stream([{ type: 'response.created', response: { id } }, { type: 'response.output_item.done', item },
      { type: 'response.completed', response: { id, status: 'completed' } }]);
  } };
  const project = { id: 'project', brief: 'Moon', assets: { keyframes: {}, clips: {} } };
  const events = [];
  const turn = await agentTurn({ project, catalog: { skills: [] }, message: 'Inspect', onProgress: e => events.push(e),
    mcp: { projectDir, settings: settings({ provider, model: 'gpt-5.5' }), net } });
  assert.equal(turn.reply, 'Got it');
  if (provider === 'anthropic') {
    assert.ok(events.filter(e => e.type === 'activity').length > calls.length);
    assert.equal(events.map(e => e.delta).join(''), 'Got it');
  }
  assert.ok(calls[0].tools.some(t => t.name === 'lab_open'));
  const receipt = (calls[1].input || calls[1].messages).at(-1);
  assert.match(JSON.stringify(receipt), /Moon/);
  assert.doesNotMatch(JSON.stringify(calls), /SKILLSLAB_TURN_TOKEN|app-test-secret|<environment_context>/);
});

test('MCP stage returns tool validation errors and withholds unapproved frames', { skip }, async t => {
  const projectDir = await fs.mkdtemp(path.join(os.tmpdir(), 'stage-mcp '));
  t.after(() => fs.rm(projectDir, { recursive: true, force: true }));
  const project = { brief: 'Stage', assets: { keyframes: {}, clips: {} } };
  let runs = 0;
  const stage = {
    listTools: async () => [{ name: 'previs_list', inputSchema: { type: 'object' } }],
    callTool: async () => {
      runs++;
      return { content: [{ type: 'image', mimeType: 'image/png', data: 'aW1hZ2U=' }], structuredContent: { revision: 21 } };
    },
  };
  const calls = [];
  const net = { async fetch(url, init) {
    calls.push(JSON.parse(init.body));
    const input = { action: 'call', name: 'previs_list', args: '{}', offset: 0 };
    return Response.json({ content: calls.length <= 2 ? [{ type: 'tool_use', id: 'tool_' + calls.length,
      name: 'stage', input: calls.length === 1 ? { ...input, id: 'other' } : input }] : [{ type: 'text', text: 'Inspected' }] });
  } };
  const turn = await agentTurn({ project, catalog: { skills: [] }, message: 'Inspect', stage,
    confirmStageImages: async () => false, mcp: { projectDir, settings: settings({ provider: 'anthropic' }), net } });
  assert.equal(turn.usedStage, true);
  assert.equal(runs, 1);
  assert.match(JSON.stringify(calls[1].messages.at(-1)), /additional properties/);
  assert.match(JSON.stringify(calls[2].messages.at(-1)), /imagesWithheld/);
  assert.doesNotMatch(JSON.stringify(calls), /aW1hZ2U=/);
});

test('App Server steers after MCP, interrupts and resumes the same Director thread', { skip, timeout: 15000 }, async t => {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'director-steer-'));
  t.after(() => fs.rm(workspace, { recursive: true, force: true, maxRetries: 4 }));
  const api = {}, calls = [], turns = [];
  const ready = Promise.withResolvers(), release = Promise.withResolvers(), stopping = Promise.withResolvers();
  let stop = false;
  registerLab({
    handle(name, fn) { api[name] = fn; },
    emit(e) { if (e.stage === 'steering' && e.turnId) turns.push(e.turnId); },
    settings: settings({ workspace, provider: 'gateway', mediaBaseURL: 'http://localhost/v1', webSearch: false }),
    resources: fileURLToPath(new URL('../resources', import.meta.url)),
    net: { async fetch(url, init) {
      calls.push(JSON.parse(init.body).messages);
      if (stop) {
        stopping.resolve();
        await new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)));
      }
      if (calls.length === 1) return Response.json({ choices: [{ message: { tool_calls: [
        { id: 'read', type: 'function', function: { name: 'lab_open', arguments: '{}' } },
      ] } }] });
      if (calls.length === 2) {
        ready.resolve();
        await release.promise;
      }
      return Response.json({ choices: [{ message: { content: 'answer ' + calls.length } }] });
    } },
  });
  const { id } = api['lab:create']({ brief: 'Moonrise' });
  const thread = () => fs.readFile(path.join(workspace, 'lab', id, 'director', 'thread'), 'utf8');
  const first = api['lab:chat'](id, { text: 'Inspect the moon' });
  await Promise.race([ready.promise, first.then(p => assert.fail(p.chat.at(-1).text))]);
  const original = await thread();
  try {
    assert.equal(await api['lab:steer'](id, { turnId: 'stale', text: 'Ignore this' }), false);
    assert.equal(await api['lab:steer'](id, { turnId: turns[0], text: 'Focus on shadows' }), true);
  } finally { release.resolve(); }
  const p = await first;
  assert.equal(turns.length, 1);
  assert.deepEqual(p.chat.map(x => x.text), ['Inspect the moon', 'Focus on shadows', 'answer 3']);
  assert.equal(calls[2].filter(x => x.role === 'tool').length, 1);
  assert.match(calls[2].at(-1).content, /Focus on shadows/);
  assert.doesNotMatch(JSON.stringify(calls), /Ignore this|environment_context|SKILLSLAB_TURN_TOKEN/);
  assert.equal(await api['lab:steer'](id, { turnId: turns[0], text: 'too late' }), false);
  stop = true;
  const second = api['lab:chat'](id, { text: 'Stop me' });
  await Promise.race([stopping.promise, second.then(r => assert.fail(r.chat.at(-1).text))]);
  api['lab:cancel'](id);
  assert.ok((await second).chat.at(-1).stopped);
  stop = false;
  const last = await api['lab:chat'](id, { text: 'Continue' });
  assert.equal(last.chat.at(-1).text, 'answer 5');
  assert.equal(await thread(), original);
  assert.equal(calls.at(-1).some(x => x.role === 'tool'), false);
});
