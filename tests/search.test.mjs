import test from 'node:test';
import assert from 'node:assert/strict';
import { webSearch, searchModel, searchModels } from '../src/main/search.mjs';

const compat = (provider, reply, seen) => ({ __provider: provider, __sslabBase: 'https://gw/v1', __key: 'k', __fetch: async (url, init) => { seen.push({ url, body: JSON.parse(init.body) }); return new Response(JSON.stringify(reply.body), { status: reply.status || 200 }); } });

test('gateway / OpenAI: Responses API with web_search, text and cited sources come back', async () => {
  const seen = [];
  const c = compat('gateway', { body: { status: 'completed', output: [{ type: 'web_search_call' }, { type: 'message', content: [{ type: 'output_text', text: 'MOSS Live 是全双工实时交互系统。', annotations: [{ type: 'url_citation', title: 'MOSS-Live', url: 'https://www.example.com/moss-live' }, { type: 'url_citation', title: 'dup', url: 'https://www.example.com/moss-live' }] }] }] } }, seen);
  const r = await webSearch(c, { model: 'gpt-6.1-sol', query: 'MOSS Live' });
  assert.equal(seen[0].url, 'https://gw/v1/responses');
  assert.deepEqual(seen[0].body.tools, [{ type: 'web_search' }]);
  assert.match(r.summary, /全双工/);
  assert.deepEqual(r.sources, [{ title: 'MOSS-Live', url: 'https://www.example.com/moss-live' }]);
});

test('a refused search says why', async () => {
  const c = compat('gateway', { status: 402, body: { error: { code: 'insufficient_quota' } } }, []);
  await assert.rejects(webSearch(c, { model: 'gpt-6.1-sol', query: 'x' }), /402.*insufficient_quota/);
});

test('Gemini: grounded with Google Search', async () => {
  const seen = [];
  const c = compat('gemini', { body: { candidates: [{ content: { parts: [{ text: '答案' }] }, groundingMetadata: { groundingChunks: [{ web: { uri: 'https://a.example/x', title: 'A' } }] } }] } }, seen);
  const r = await webSearch(c, { model: 'gemini-3.1-pro-preview', query: 'q' });
  assert.match(seen[0].url, /:generateContent$/);
  assert.deepEqual(seen[0].body.tools, [{ google_search: {} }]);
  assert.deepEqual(r.sources, [{ title: 'A', url: 'https://a.example/x' }]);
});

test('Claude: server-side web search tool, citations and result blocks', async () => {
  let sent;
  const c = { messages: { create: async (p) => { sent = p; return { content: [{ type: 'web_search_tool_result', content: [{ title: 'R', url: 'https://r.example' }] }, { type: 'text', text: '找到了', citations: [{ title: 'C', url: 'https://c.example' }] }] }; } } };
  const r = await webSearch(c, { provider: 'anthropic', model: 'claude-opus-5-5', query: 'q' });
  assert.equal(sent.tools[0].type, 'web_search_20250305');
  assert.equal(r.summary, '找到了');
  assert.deepEqual(r.sources.map((s) => s.url), ['https://c.example', 'https://r.example']);
});

test('gateway + Claude: Anthropic-style /messages with server-side search', async () => {
  const seen = [];
  const c = compat('gateway', { body: { content: [{ type: 'server_tool_use', name: 'web_search' }, { type: 'web_search_tool_result', content: [{ type: 'web_search_result', title: 'MOSS-Live 是什么', url: 'https://news.example/moss' }] }, { type: 'text', text: '是全双工系统。', citations: [{ title: 'MOSS-Live 是什么', url: 'https://news.example/moss' }] }] } }, seen);
  const r = await webSearch(c, { model: 'claude-opus-5-5', query: 'MOSS Live' });
  assert.equal(seen[0].url, 'https://gw/v1/messages');
  assert.equal(seen[0].body.tools[0].type, 'web_search_20250305');
  assert.equal(r.summary, '是全双工系统。');
  assert.deepEqual(r.sources, [{ title: 'MOSS-Live 是什么', url: 'https://news.example/moss' }]);
});

test('search model: setting, else the chat model, else a GPT model on a gateway', () => {
  const s = (v) => ({ get: (k) => v[k] });
  assert.equal(searchModel(s({ searchModel: 'x', model: 'y' })), 'x');
  assert.equal(searchModel(s({ provider: 'gateway', model: 'gemini-3.1-pro-preview' })), 'gpt-6.1-sol');
  assert.equal(searchModel(s({ provider: 'anthropic', model: 'claude-opus-5-5' })), 'claude-opus-5-5');
});

test('search models on a gateway: the chat model when it can search, then GPT, then Claude', () => {
  const s = (v) => ({ get: (k) => v[k] });
  assert.deepEqual(searchModels(s({ provider: 'gateway', model: 'gemini-3.1-pro-preview' })), ['gpt-6.1-sol', 'claude-opus-5-5']);
  assert.deepEqual(searchModels(s({ provider: 'gateway', model: 'claude-opus-5-5' })), ['claude-opus-5-5', 'gpt-6.1-sol']);
  assert.deepEqual(searchModels(s({ provider: 'gateway', model: 'x', searchModel: 'm' })), ['m']);
});
