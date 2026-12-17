import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { code2AnythingProvider } from '../src/main/codex-provider.mjs';
import { withCodexProvider } from '../src/main/codex-proxy.mjs';

const settings = values => ({ get: k => values[k], apiKey: () => 'app-secret' });

test('Code2Anything uses the selected provider, API key, endpoint and model as a unit', async () => {
  const app = settings({ provider: 'gateway', mediaBaseURL: 'http://localhost:5000/v1/', model: 'selected-model' });
  assert.deepEqual(await code2AnythingProvider(app, { ANTHROPIC_BASE_URL: 'https://unrelated.invalid' }), {
    provider: 'gateway', model: 'selected-model', protocol: 'chat', endpoint: 'http://localhost:5000/v1/chat/completions', headers: { authorization: 'Bearer app-secret' },
  });
  const provider = await code2AnythingProvider(settings({ provider: 'openai', model: 'my-model' }));
  assert.equal(provider.endpoint, 'https://api.openai.com/v1/responses');
  assert.equal(provider.model, 'my-model');
  const anthropic = await code2AnythingProvider(settings({ provider: 'anthropic', model: 'my-model', baseURL: 'https://example.org/prefix/v1' }));
  assert.equal(anthropic.endpoint, 'https://example.org/prefix/v1/messages');
  assert.equal(anthropic.headers['x-api-key'], 'app-secret');
});

test('Code2Anything can choose its own model on the same account or follow the director', async () => {
  const values = { provider: 'gateway', baseURL: 'https://example.org/v1', model: 'director-model', code2AnythingModel: '  production-model  ' };
  const cfg = await code2AnythingProvider(settings(values), {});
  assert.equal(cfg.model, 'production-model');
  assert.equal(cfg.endpoint, 'https://example.org/v1/chat/completions');
  assert.equal(cfg.headers.authorization, 'Bearer app-secret');
  assert.equal((await code2AnythingProvider(settings({ ...values, code2AnythingModel: ' ' }), {})).model, 'director-model');
});

test('the existing private Code2Anything gateway keeps its host URL and cannot borrow another key', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'motion-api-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const file = path.join(root, '.env');
  const env = { SKILLSSTUDIO_MOTION_ENV_FILE: file, OPENAI_API_KEY: 'unrelated' };
  await fs.writeFile(file, 'ANTHROPIC_BASE_URL=http://127.0.0.1:3210\nANTHROPIC_AUTH_TOKEN=private\nANTHROPIC_MODEL=animation\n');
  const app = settings({ provider: 'gateway', model: 'other', baseURL: 'https://other.invalid' });
  const cfg = await code2AnythingProvider(app, env);
  assert.deepEqual(cfg, await code2AnythingProvider(null, {}, file));
  assert.equal(cfg.endpoint, 'http://127.0.0.1:3210/v1/messages');
  assert.equal(cfg.model, 'animation');
  assert.equal(cfg.headers.authorization, 'Bearer private');
  await fs.writeFile(file, 'ANTHROPIC_BASE_URL=https://other.invalid\n');
  await assert.rejects(code2AnythingProvider(app, env), /API Key/);
  await fs.writeFile(file, 'CLAUDE_CODE_OAUTH_TOKEN=not-api-auth\n');
  await assert.rejects(code2AnythingProvider(app, env), /API Key/);
  await fs.writeFile(file, 'OPENAI_API_KEY=codex-key\nOPENAI_BASE_URL=https://proxy.invalid/v1\nOPENAI_MODEL=custom\n');
  const direct = await code2AnythingProvider(app, env);
  assert.equal(direct.endpoint, 'https://proxy.invalid/v1/responses');
  assert.equal(direct.headers.authorization, 'Bearer codex-key');
});

test('a rejected tool turn reports the invalid field and request ID without exposing the request', async t => {
  let fingerprint;
  const server = http.createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    fingerprint = createHash('sha256').update(body).digest('hex').slice(0, 20);
    res.writeHead(400, { 'x-request-id': 'req-test-42', 'content-type': 'application/json' }).end(JSON.stringify({
      error: { type: 'invalid_request_error', param: 'messages[2].tool_calls', message: 'Invalid tool_calls: echoed app-secret and private-project-text' },
    }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const cfg = { model: 'author-model', protocol: 'chat', endpoint: `http://127.0.0.1:${server.address().port}/chat`, headers: { authorization: 'Bearer app-secret' } };
  const result = await withCodexProvider(cfg, async ({ token, url }) => {
    const response = await fetch(url + '/responses', { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({
      input: [{ type: 'message', role: 'user', content: 'private-project-text' },
        { type: 'message', role: 'assistant', content: 'Checking two cues' },
        ...['a', 'b'].map(call_id => ({ type: 'function_call', name: 'exec_command', call_id, arguments: '{}' })),
        ...['a', 'b'].map(call_id => ({ type: 'function_call_output', call_id, output: 'ok' }))],
    }) });
    assert.equal(response.status, 400);
    return response.text();
  });
  assert.match(result, /messages\[2\]\.tool_calls/);
  assert.match(result, /req-test-42/);
  assert.match(result, /author-model/);
  assert.doesNotMatch(result, /app-secret|private-project-text/);
  assert.ok(result.includes(`sha256=${fingerprint}`));
});

test('the per-turn adapter pins the upstream model and key and round-trips Codex tools', async t => {
  const calls = [];
  const server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    calls.push({ body: JSON.parse(raw), auth: req.headers.authorization });
    if (req.url === '/native') return res.writeHead(200).end('data: native-response\n\n');
    if (req.url === '/error') return res.writeHead(401).end('provider echoed app-secret');
    if (req.url === '/truncated' || !calls.at(-1).body.max_tokens) {
      return res.writeHead(200).end(JSON.stringify({ choices: [{ finish_reason: 'length', message: { tool_calls: [
        { id: 'call-2', function: { name: 'exec_command', arguments: '{}' } },
      ] } }], usage: { completion_tokens: 4096 } }));
    }
    res.writeHead(200).end(JSON.stringify({ choices: [{ message: { tool_calls: [
      { id: 'call-2', function: { name: 'exec_command', arguments: '{"cmd":"pwd"}' } },
    ] } }] }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const config = { model: 'active', headers: { authorization: 'Bearer app-secret' } };
  const request = {
    model: 'other', instructions: 'write animations', tools: [{ type: 'function', name: 'exec_command', parameters: { type: 'object' } }],
    input: [{ type: 'message', role: 'user', content: [{ type: 'input_text', text: 'write' }] },
      { type: 'function_call', call_id: 'call-1', name: 'exec_command', arguments: '{}' },
      { type: 'function_call_output', call_id: 'call-1', output: 'done' }],
  };
  async function run({ url, token }) {
    const endpoint = url + '/responses';
    assert.equal((await fetch(endpoint, { method: 'POST' })).status, 403);
    const result = await fetch(endpoint, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(request) });
    return result.text();
  }
  const response = await withCodexProvider({ ...config, protocol: 'chat', endpoint: base + '/chat' }, run);
  const item = response.split('\n').filter(s => s.startsWith('data: ')).map(s => JSON.parse(s.slice(6))).find(e => e.item).item;
  assert.deepEqual([item.type, item.call_id, item.name, JSON.parse(item.arguments)], ['function_call', 'call-2', 'exec_command', { cmd: 'pwd' }]);
  assert.equal(calls[0].auth, 'Bearer app-secret');
  assert.deepEqual(calls[0].body.messages.at(-1), { role: 'tool', tool_call_id: 'call-1', content: 'done' });
  assert.equal(calls[0].body.model, 'active');
  assert.equal(calls[0].body.max_tokens, 32000);
  assert.equal(await withCodexProvider({ ...config, protocol: 'responses', endpoint: base + '/native' }, run), 'data: native-response\n\n');
  assert.deepEqual(calls[1].body, { ...request, model: 'active' });
  assert.equal(await withCodexProvider({ ...config, protocol: 'responses', endpoint: base + '/error' }, run), 'Code2Anything provider HTTP 401');
  const truncated = await withCodexProvider({ ...config, protocol: 'chat', endpoint: base + '/truncated' }, run);
  assert.match(truncated, /truncated.*4096/);
  assert.doesNotMatch(truncated, /response.completed|function_call/);
  assert.equal(calls.length, 5);
  assert.deepEqual(calls[4].body.messages.slice(0, -1), calls[3].body.messages);
  assert.equal(calls[4].body.messages.at(-1).role, 'user');
  assert.match(calls[4].body.messages.at(-1).content, /previous response was truncated/);
});
