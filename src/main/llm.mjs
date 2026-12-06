// Claude client for the app. Requests go through Electron's network stack (net.fetch), so the
// macOS system proxy applies. Optional API features that a gateway may not support are
// dropped automatically after a 400 that names them, and remembered for the session.

import Anthropic from '@anthropic-ai/sdk';

const unsupported = new Map(); // baseURL -> Set(feature)

export const MODELS = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5 (default)' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5' },
  { id: 'claude-fable-5-2', label: 'Claude Fable 5.2' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5' },
];

/**
 * @param {object} cfg {apiKey, baseURL, authMode: 'x-api-key'|'bearer', fetchImpl}
 */
export function makeClient(cfg) {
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
