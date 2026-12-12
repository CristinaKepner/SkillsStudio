// Full conversation traces, off unless the user turns them on (Settings → Data). Code that runs
// one user-visible step (a director turn, a replan, looking at footage, a generation job) runs it
// inside traceScope.run(sink, fn); every model call made anywhere below records itself through
// traceRecord(), with the complete request, the raw reply (thinking included), usage and time.
// Nothing here writes files or leaves the machine: the sink decides that (lab/traces.mjs).
import { AsyncLocalStorage } from 'node:async_hooks';

export const traceScope = new AsyncLocalStorage();

/** Record one entry in the current step's trace, if there is one. Never throws. */
export function traceRecord(entry) {
  const sink = traceScope.getStore();
  if (!sink) return;
  try { sink({ at: new Date().toISOString(), ...entry }); } catch {}
}

export const tracing = () => !!traceScope.getStore();

/**
 * A copy safe and small enough to keep: base64 media (images, audio) become a size note, and
 * any key-like field is dropped. Text (prompts, replies, thinking) is kept whole.
 */
export function slim(value) {
  return JSON.parse(JSON.stringify(value ?? null, (k, v) => {
    if (/^(api_?key|authorization|x-api-key|token|access_token|__key)$/i.test(k)) return undefined;
    if (typeof v === 'string' && v.length > 400) {
      if (/^data:[a-z]+\/[\w.+-]+;base64,/i.test(v)) return `<${v.slice(5, v.indexOf(';'))} ${Math.round(((v.length - v.indexOf(',')) * 3) / 4096)} KB>`;
      if ((k === 'data' || k === 'url' || k === 'b64_json') && /^[A-Za-z0-9+/=\s]+$/.test(v.slice(0, 400))) return `<base64 ${Math.round((v.length * 3) / 4096)} KB>`;
    }
    if (typeof v === 'function') return undefined;
    return v;
  }));
}
