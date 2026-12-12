// Web search for the director agent, through whichever model service the user set up:
//   gateway / openai  — the Responses API with the built-in web_search tool (GPT models)
//   gateway + Claude  — the gateway's Anthropic-style /messages with Claude's server-side search
//   anthropic         — Claude's server-side web search tool
//   gemini            — generateContent grounded with Google Search
// Each returns {query, summary, sources: [{title, url}]}. The summary is the model's short answer
// written from what it found; sources are the pages it cited.

import { traceRecord } from './trace.mjs';

const MAX_SOURCES = 6;
const clip = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
const dedupe = (list) => {
  const seen = new Set();
  return list.filter((s) => s.url && /^https?:\/\//.test(s.url) && !seen.has(s.url) && seen.add(s.url)).slice(0, MAX_SOURCES).map((s) => ({ title: clip(s.title || s.url, 120), url: s.url }));
};
const ASK = (q) => `用中文简要回答（不超过 6 句），只写搜到的事实和具体例子，并标出处。搜索：${q}`;

async function viaResponses(client, { model, query, signal }) {
  const r = await client.__fetch(`${client.__sslabBase}/responses`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${client.__key}` },
    body: JSON.stringify({ model, tools: [{ type: 'web_search' }], input: ASK(query), max_output_tokens: 900 }),
    signal,
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`联网搜索失败：HTTP ${r.status} ${JSON.stringify(d.error || d).slice(0, 200)}`), { status: r.status });
  const msg = (d.output || []).filter((o) => o.type === 'message');
  const parts = msg.flatMap((m) => m.content || []);
  const text = parts.map((c) => c.text || '').join('') || d.output_text || '';
  const sources = parts.flatMap((c) => (c.annotations || []).filter((a) => a.type === 'url_citation' || a.url).map((a) => ({ title: a.title, url: a.url })));
  return { summary: text, sources };
}

const fromClaude = (blocks = []) => ({
  summary: blocks.filter((b) => b.type === 'text').map((b) => b.text).join(''),
  sources: [
    ...blocks.filter((b) => b.type === 'text').flatMap((b) => (b.citations || []).map((c) => ({ title: c.title, url: c.url }))),
    ...blocks.filter((b) => b.type === 'web_search_tool_result').flatMap((b) => (Array.isArray(b.content) ? b.content : []).map((x) => ({ title: x.title, url: x.url }))),
  ],
});
const CLAUDE_TOOL = { type: 'web_search_20250305', name: 'web_search', max_uses: 3 };

async function viaClaude(client, { model, query, signal }) {
  const m = await client.messages.create({ model, max_tokens: 1500, tools: [CLAUDE_TOOL], messages: [{ role: 'user', content: ASK(query) }] }, { signal });
  return fromClaude(m.content);
}

// The gateway speaks the Anthropic protocol at /messages for Claude models (its /responses refuses tools there).
async function viaGatewayClaude(client, { model, query, signal }) {
  const r = await client.__fetch(`${client.__sslabBase}/messages`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${client.__key}`, 'x-api-key': client.__key, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model, max_tokens: 1500, tools: [CLAUDE_TOOL], messages: [{ role: 'user', content: ASK(query) }] }),
    signal,
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`联网搜索失败：HTTP ${r.status} ${JSON.stringify(d.error || d).slice(0, 200)}`), { status: r.status });
  return fromClaude(d.content);
}

async function viaGemini(client, { model, query, signal }) {
  const r = await client.__fetch(`${client.__sslabBase}/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': client.__key },
    body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: ASK(query) }] }], tools: [{ google_search: {} }] }),
    signal,
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`联网搜索失败：HTTP ${r.status} ${JSON.stringify(d.error || d).slice(0, 200)}`), { status: r.status });
  const cand = d.candidates?.[0];
  const text = (cand?.content?.parts || []).map((p) => p.text || '').join('');
  const sources = (cand?.groundingMetadata?.groundingChunks || []).map((g) => ({ title: g.web?.title, url: g.web?.uri }));
  return { summary: text, sources };
}

/** One search. provider: the client's provider; model: a model that can search on that service. */
export async function webSearch(client, { provider, model, query, signal }) {
  const p = provider || client.__provider || 'anthropic';
  const sig = signal ? AbortSignal.any([signal, AbortSignal.timeout(120000)]) : AbortSignal.timeout(120000);
  const args = { model, query, signal: sig };
  const out = p === 'anthropic' ? await viaClaude(client, args)
    : p === 'gemini' ? await viaGemini(client, args)
    : p === 'gateway' && /^claude/i.test(model) ? await viaGatewayClaude(client, args)
    : await viaResponses(client, args);
  traceRecord({ type: 'call', api: 'web_search', provider: p, model, request: { query }, response: { summary: out.summary, sources: out.sources } });
  return { query: clip(query, 200), summary: clip(out.summary, 1500), sources: dedupe(out.sources) };
}

/** Models that can search, best first: a setting, else the chat model, and on a gateway the GPT and Claude
 *  models whose built-in search works there (the caller keeps the first one a key can reach). */
export function searchModels(settings) {
  const set = settings.get('searchModel');
  if (set) return [set];
  const model = settings.get('model');
  if (settings.get('provider') !== 'gateway') return [model];
  return [...new Set([...(/^(gpt-|claude)/i.test(model || '') ? [model] : []), 'gpt-6.1-sol', 'claude-opus-5-5'])];
}

/** The first of searchModels. */
export const searchModel = (settings) => searchModels(settings)[0];
