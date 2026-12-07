// Claude client for the app. Requests go through Electron's network stack (net.fetch), so the
// macOS system proxy applies. Optional API features that a gateway may not support are
// dropped automatically after a 400 that names them, and remembered for the session.

import Anthropic from '@anthropic-ai/sdk';

const unsupported = new Map(); // baseURL -> Set(feature)

// Providers the app can talk to. Everything except the X scout (which needs Claude's browser
// tool) works with all of them: Anthropic-shaped requests are translated on the way out.
export const PROVIDERS = {
  // An OpenAI-compatible model gateway (e.g. MossHub): one key for chat and for image/video
  // generation. Its address is the user's "Generation endpoint" setting.
  gateway: { label: 'MossHub 等模型网关（一个 Key 同时用于对话与生成）', base: '', model: 'claude-opus-5-5' },
  anthropic: { label: 'Anthropic (Claude)', base: '', model: 'claude-opus-5-5' },
  openai: { label: 'OpenAI 兼容 (ChatGPT)', base: 'https://api.openai.com/v1', model: 'gpt-6.1-sol' },
  gemini: { label: 'Google Gemini', base: 'https://generativelanguage.googleapis.com', model: 'gemini-3.1-pro-preview' },
};

export const MODELS = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5 (default)' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5' },
  { id: 'claude-fable-5-2', label: 'Claude Fable 5.2' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5' },
];

/**
 * @param {object} cfg {apiKey, baseURL, authMode: 'x-api-key'|'bearer', fetchImpl}
 */
function compatBaseURL(value, provider) {
  const base = (value || '').trim();
  if (!base) {
    throw new Error(provider === 'gateway'
      ? 'Chat gateway URL is missing. In Settings, enter the chat base URL or Generation → Endpoint.'
      : 'Chat API base URL is missing. Enter it in Settings.');
  }
  let url;
  try { url = new URL(base); } catch {}
  if (!url || !['https:', 'http:'].includes(url.protocol) || !/^https?:\/\//i.test(base)
      || url.username || url.password || url.search || url.hash) {
    throw new Error('Invalid chat API base URL. In Settings, use a complete HTTP(S) base URL without credentials, query, or fragment.');
  }
  return url.href.replace(/\/+$/, '');
}

function compatHttpError(status, data) {
  const message = status === 503
    ? 'HTTP 503: The chat endpoint could not serve this model. Wait briefly, then use Settings → Test Connection with the same provider and model.'
    : `HTTP ${status}: ${JSON.stringify(data).slice(0, 300)}`;
  return Object.assign(new Error(message), { status });
}

export function makeClient(cfg) {
  const provider = cfg.provider || 'anthropic';
  if (provider !== 'anthropic') {
    const base = compatBaseURL(cfg.baseURL?.trim() || PROVIDERS[provider]?.base, provider);
    const c = { __provider: provider, __sslabBase: base, __key: cfg.apiKey, __fetch: cfg.fetchImpl || fetch };
    c.messages = { create: (p, o) => createMessage(c, p, o) };
    return c;
  }
  const opts = { maxRetries: 3, timeout: 10 * 60 * 1000 };
  if (cfg.baseURL) opts.baseURL = cfg.baseURL.replace(/\/+$/, '').replace(/\/v1$/, '');
  if (cfg.apiKey) {
    if (cfg.authMode === 'bearer') {
      opts.authToken = cfg.apiKey;
      opts.apiKey = null;
    } else {
      opts.apiKey = cfg.apiKey;
    }
  }
  if (cfg.fetchImpl) opts.fetch = cfg.fetchImpl;
  // With no key, the SDK resolves ANTHROPIC_API_KEY / `ant auth login` profiles itself.
  const client = new Anthropic(opts);
  client.__sslabBase = opts.baseURL || 'https://api.anthropic.com';
  return client;
}

// Each optional feature: how to remove it from a request, and words that identify it in a 400.
const FEATURES = {
  fallbacks: {
    words: /fallback/i,
    strip(p) {
      delete p.fallbacks;
      p.betas = (p.betas || []).filter((b) => !b.startsWith('server-side-fallback'));
    },
  },
  thinking_updates: {
    words: /display|thinking-display|updates/i,
    strip(p) {
      if (p.thinking) delete p.thinking.display;
      p.betas = (p.betas || []).filter((b) => !b.startsWith('thinking-display-updates'));
    },
  },
  effort: {
    words: /effort|output_config/i,
    strip(p) {
      if (p.output_config) {
        delete p.output_config.effort;
        if (!Object.keys(p.output_config).length) delete p.output_config;
      }
    },
  },
  structured: {
    words: /format|json_schema|output_config/i,
    strip(p) {
      if (p.output_config) {
        delete p.output_config.format;
        if (!Object.keys(p.output_config).length) delete p.output_config;
      }
      p.__structuredStripped = true;
    },
  },
  auto_cache: {
    words: /cache_control/i,
    strip(p) {
      delete p.cache_control;
    },
  },
  context_management: {
    words: /context.management|clear_tool_uses/i,
    strip(p) {
      delete p.context_management;
      p.betas = (p.betas || []).filter((b) => !b.startsWith('context-management'));
    },
  },
};

function present(p, f) {
  switch (f) {
    case 'fallbacks': return p.fallbacks !== undefined;
    case 'thinking_updates': return !!(p.thinking && p.thinking.display);
    case 'effort': return !!(p.output_config && p.output_config.effort);
    case 'structured': return !!(p.output_config && p.output_config.format);
    case 'context_management': return !!p.context_management;
    case 'auto_cache': return !!p.cache_control;
    default: return false;
  }
}

/**
 * Create a message, degrading gracefully. Returns the Message; if structured output had to be
 * stripped, `message.__structuredStripped` is true so the caller parses JSON from text.
 */
export async function createMessage(client, params, { signal } = {}) {
  if (client.__provider && client.__provider !== 'anthropic') return compatCreate(client, params, { signal });
  const base = client.__sslabBase;
  if (!unsupported.has(base)) unsupported.set(base, new Set());
  const bad = unsupported.get(base);
  const p = structuredClone(params);
  for (const f of bad) if (FEATURES[f] && present(p, f)) FEATURES[f].strip(p);

  for (let attempt = 0; attempt < 6; attempt++) {
    const stripped = !!p.__structuredStripped;
    const body = { ...p };
    delete body.__structuredStripped;
    // Some gateways accept output_config.format but do not enforce it, so the contract is
    // always stated in the system prompt as well.
    if (body.__jsonHint) {
      body.system = `${body.system || ''}\n\n${body.__jsonHint}`.trim();
    }
    delete body.__jsonHint;
    if (!body.betas || !body.betas.length) delete body.betas;
    try {
      const useBeta = !!body.betas;
      const api = useBeta ? client.beta.messages : client.messages;
      const stream = api.stream(body, { signal });
      const msg = await stream.finalMessage();
      if (stripped) msg.__structuredStripped = true;
      return msg;
    } catch (err) {
      const status = err && err.status;
      const text = `${err && err.message ? err.message : ''} ${JSON.stringify(err && err.error ? err.error : {})}`;
      if (status !== 400 && status !== 422) throw err;
      // Opt-in request dump for diagnosing a gateway that rejects a request without saying why.
      // It contains the conversation, so it is written only when the user sets the variable.
      if (process.env.SKILLSLAB_DEBUG_DIR) {
        try {
          const fsx = await import('node:fs');
          const p = `${process.env.SKILLSLAB_DEBUG_DIR}/rejected-${Date.now()}.json`;
          fsx.writeFileSync(p, JSON.stringify({ error: text, attempt, body: redactBody(body) }, null, 1));
        } catch {}
      }
      const culprit = Object.keys(FEATURES).find((f) => present(p, f) && FEATURES[f].words.test(text));
      // Unknown 400 with optional features still on: drop them one at a time, cheapest first.
      const fallbackOrder = ['fallbacks', 'thinking_updates', 'auto_cache', 'context_management', 'effort', 'structured'];
      const pick = culprit || fallbackOrder.find((f) => present(p, f));
      if (!pick) throw err;
      bad.add(pick);
      FEATURES[pick].strip(p);
    }
  }
  throw new Error('Request kept failing after removing optional features.');
}

/** Standard knobs for an agentic or analysis request on the chosen model. */
// Replace image payloads with a marker so a dump stays small and readable.
function redactBody(b) {
  return JSON.parse(
    JSON.stringify(b, (k, v) => (k === 'data' && typeof v === 'string' && v.length > 200 ? `<${v.length} b64 chars>` : v)),
  );
}

export function baseParams(model, { effort = 'medium', updates = false } = {}) {
  const p = {
    model,
    max_tokens: 32000,
    thinking: { type: 'adaptive' },
    output_config: { effort },
    betas: [],
  };
  if (/^claude-(opus-5-5|sonnet-5-5|fable-5-2|fable-5-1)/.test(model)) {
    p.betas.push('server-side-fallback-2026-07-01');
    p.fallbacks = 'default';
  }
  if (updates) {
    p.thinking.display = 'updates';
    p.betas.push('thinking-display-updates-2026-08-18');
  }
  return p;
}

export function textOf(message) {
  return (message.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
}

/** Parse a JSON object out of a model reply (structured output or fenced text). */
export function parseJsonReply(message) {
  const t = textOf(message);
  try {
    return JSON.parse(t);
  } catch {}
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) {
    try {
      return JSON.parse(fence[1]);
    } catch {}
  }
  const first = firstJsonObject(t);
  if (first) return JSON.parse(first);
  throw new Error('The model did not return JSON.');
}

/** The first balanced {...} in a text, aware of strings and escapes; null if none. */
export function firstJsonObject(t) {
  let start = t.indexOf('{');
  while (start >= 0) {
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = start; i < t.length; i++) {
      const ch = t[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') inStr = true;
      else if (ch === '{') depth++;
      else if (ch === '}' && --depth === 0) {
        const candidate = t.slice(start, i + 1);
        try {
          JSON.parse(candidate);
          return candidate;
        } catch {
          break;
        }
      }
    }
    start = t.indexOf('{', start + 1);
  }
  return null;
}

export function refusalText(message) {
  if (message.stop_reason !== 'refusal') return null;
  const d = message.stop_details || {};
  return `Claude declined this request${d.category ? ` (${d.category})` : ''}.${d.explanation ? ' ' + d.explanation : ''}`;
}

// ---------- non-Anthropic providers ----------
// Anthropic-shaped params (system, messages with text/image blocks, output_config.format) are
// translated to OpenAI chat/completions or Gemini generateContent. The reply comes back as an
// Anthropic-shaped message with text blocks, so callers (reverse, distill, Lab agent) need no change.
function systemText(p) {
  const sys = Array.isArray(p.system) ? p.system.map((b) => b.text || '').join('\n') : p.system || '';
  return [sys, p.__jsonHint || ''].filter(Boolean).join('\n\n');
}
const blocks = (content) => (typeof content === 'string' ? [{ type: 'text', text: content }] : content || []);

async function compatCreate(client, params, { signal } = {}) {
  const wantsJson = !!(params.output_config && params.output_config.format) || !!params.__jsonHint;
  const max = Math.min(params.max_tokens || 16000, 64000);
  const f = client.__fetch;
  const sig = signal ? AbortSignal.any([signal, AbortSignal.timeout(15 * 60000)]) : AbortSignal.timeout(15 * 60000);
  let text = '';
  let stop = 'end_turn';
  let usage = {};
  let model = params.model;
  if (client.__provider === 'gemini') {
    const contents = params.messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: blocks(m.content).map((b) => (b.type === 'image' ? { inline_data: { mime_type: b.source.media_type, data: b.source.data } } : { text: b.text || '' })).filter((x) => x.inline_data || x.text),
    }));
    const body = { contents, systemInstruction: { parts: [{ text: systemText(params) }] }, generationConfig: { maxOutputTokens: max, ...(wantsJson ? { responseMimeType: 'application/json' } : {}) } };
    const r = await f(`${client.__sslabBase}/v1beta/models/${encodeURIComponent(params.model)}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': client.__key }, body: JSON.stringify(body), signal: sig });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw compatHttpError(r.status, d);
    const cand = d.candidates?.[0];
    text = (cand?.content?.parts || []).filter((x) => !x.thought).map((x) => x.text || '').join('');
    stop = cand?.finishReason === 'MAX_TOKENS' ? 'max_tokens' : 'end_turn';
    usage = { input_tokens: d.usageMetadata?.promptTokenCount, output_tokens: d.usageMetadata?.candidatesTokenCount };
  } else {
    const messages = [{ role: 'system', content: systemText(params) }];
    for (const m of params.messages) {
      const bs = blocks(m.content);
      const hasImage = bs.some((b) => b.type === 'image');
      if (m.role === 'assistant' || !hasImage) messages.push({ role: m.role, content: bs.filter((b) => b.type === 'text').map((b) => b.text).join('\n') });
      else messages.push({ role: 'user', content: bs.map((b) => (b.type === 'image' ? { type: 'image_url', image_url: { url: `data:${b.source.media_type};base64,${b.source.data}` } } : { type: 'text', text: b.text || '' })) });
    }
    const body = { model: params.model, messages, max_tokens: max, ...(wantsJson ? { response_format: { type: 'json_object' } } : {}) };
    let last;
    for (let i = 0; i < 3; i++) {
      const r = await f(`${client.__sslabBase}/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${client.__key}` }, body: JSON.stringify(body), signal: sig });
      const d = await r.json().catch(() => ({}));
      if (r.ok) {
        const c = d.choices?.[0];
        text = c?.message?.content || '';
        stop = c?.finish_reason === 'length' ? 'max_tokens' : 'end_turn';
        usage = { input_tokens: d.usage?.prompt_tokens, output_tokens: d.usage?.completion_tokens };
        model = d.model || model;
        last = null;
        break;
      }
      last = compatHttpError(r.status, d);
      if (r.status === 400 && body.response_format) { delete body.response_format; continue; }
      if ((r.status < 500 && r.status !== 429) || i === 2) break;
      await new Promise((ok) => setTimeout(ok, 3000 * (i + 1)));
    }
    if (last) throw last;
  }
  return { role: 'assistant', model, content: [{ type: 'text', text }], stop_reason: stop, usage, __structuredStripped: wantsJson };
}
