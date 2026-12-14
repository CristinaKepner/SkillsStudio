// Media generation over a MossHub-style gateway (OpenAI-shaped images, task-based videos).
// Shared by the app (Lab) and the maintainer pipeline (scripts/library). Verified 2026-12-06:
//   POST /images/generations → data[].url | data[].b64_json
//   POST /videos {model,prompt,duration,resolution,ratio,assets?,generate_audio?} → media.task
//   GET  /videos/{id} → status; GET /videos/{id}/content → 30x to a signed file URL
// Several keys may be given; each call goes to a key whose /models lists the model.
import fs from 'node:fs';
import path from 'node:path';
import { traceRecord, tracing, slim } from '../trace.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function firstJson(t) {
  if (!t) return null;
  const s = String(t).replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try { return JSON.parse(s); } catch {}
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(s.slice(a, b + 1)); } catch {} }
  return null;
}

/**
 * @param {{base:string, keys:string[], fetchImpl?:Function, session?:string}} cfg
 */
export function createMoss(cfg) {
  if (!cfg.base) throw new Error('Set the generation endpoint (Settings › Generation).');
  const base = String(cfg.base).replace(/\/+$/, '');
  const fetchImpl = cfg.fetchImpl || fetch;
  let keyModels = null;
  let loading = null;
  const rr = new Map();
  const taskKeys = new Map();
  // key → when it last answered 402. MossHub reserves balance per request, so a 402 can be momentary
  // (or cured by a top-up): the key sits out for a minute, not for the whole session.
  const broke = new Map();
  const BROKE_MS = cfg.brokeMs ?? 60000;
  const isBroke = (key) => Date.now() - (broke.get(key) ?? -Infinity) < BROKE_MS;
  const keyOfError = new WeakMap();

  function loadKeys() {
    if (keyModels) return Promise.resolve(keyModels);
    loading ||= (async () => {
      const out = [];
      for (const key of cfg.keys.filter(Boolean)) {
        try {
          const r = await fetchImpl(base + '/models', { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(30000) });
          const d = await r.json();
          out.push({ key, models: new Set((d.data || []).map((m) => m.id)) });
        } catch { out.push({ key, models: new Set() }); }
      }
      keyModels = out;
      return out;
    })();
    return loading;
  }

  /** A key that can use this model, preferring ones with balance; `avoid` holds keys already tried. */
  async function keyFor(model, avoid) {
    const ks = await loadKeys();
    if (!ks.length) throw new Error('No media key configured.');
    const listed = ks.filter((k) => !model || k.models.has(model));
    // A gateway that does not list models: any key may work.
    let pick = listed.length ? listed : ks.every((k) => !k.models.size) ? ks : [];
    if (!pick.length) throw new Error(`None of the media keys can use ${model}.`);
    if (avoid) pick = pick.filter((k) => !avoid.has(k.key));
    if (!pick.length) return null;
    const funded = pick.filter((k) => !isBroke(k.key));
    if (funded.length) pick = funded; // all sitting out: still try one, so the real error shows
    const i = (rr.get(model) || 0) % pick.length;
    rr.set(model, i + 1);
    return pick[i].key;
  }

  async function call(pathname, opts = {}) {
    const tried = new Set();
    let key = opts.key;
    for (;;) {
      try {
        return await callOnce(pathname, { ...opts, key });
      } catch (e) {
        if (!/HTTP 402/.test(String(e.message)) || opts.pinned) throw e;
        // Out of balance on this key: move on to another one that can use the same model.
        const used = key || keyOfError.get(e);
        broke.set(used, Date.now());
        tried.add(used);
        key = await keyFor(opts.body?.model, tried);
        if (!key) throw e;
      }
    }
  }

  async function callOnce(pathname, { body, method, timeout = 180000, retries = 3, key, signal } = {}) {
    let last;
    key = key || (await keyFor(body?.model));
    for (let i = 0; i <= retries; i++) {
      try {
        const r = await fetchImpl(base + pathname, {
          method: method || (body ? 'POST' : 'GET'),
          headers: { Authorization: `Bearer ${key}`, ...(cfg.session ? { 'X-MossHub-Session-Id': cfg.session } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
          body: body ? JSON.stringify(body) : undefined,
          signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeout)]) : AbortSignal.timeout(timeout),
        });
        const text = await r.text();
        let data;
        try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 500) }; }
        if (r.ok) return data;
        last = new Error(`HTTP ${r.status}: ${JSON.stringify(data).slice(0, 400)}`);
        keyOfError.set(last, key); // never on the error itself: errors get logged
        if (r.status < 500 && r.status !== 429) throw last;
      } catch (e) {
        last = e;
        if (signal?.aborted) throw e;
        if (/HTTP 4\d\d/.test(String(e.message)) && !/HTTP 429/.test(String(e.message))) throw e;
      }
      await sleep(2000 * (i + 1) ** 2);
    }
    throw last;
  }

  async function chatJSON({ model, system, user, images = [], audio, maxTokens = 16000, signal }) {
    const parts = [{ type: 'text', text: user }];
    for (const b64 of images) parts.push({ type: 'image_url', image_url: { url: b64.startsWith('data:') ? b64 : `data:image/jpeg;base64,${b64}` } });
    if (audio) parts.push({ type: 'input_audio', input_audio: { data: audio, format: 'wav' } });
    const messages = [...(system ? [{ role: 'system', content: system }] : []), { role: 'user', content: parts.length === 1 ? user : parts }];
    let jsonMode = true;
    for (let attempt = 0; attempt < 3; attempt++) {
      let d;
      try {
        d = await call('/chat/completions', { body: { model, messages, max_tokens: maxTokens, ...(jsonMode ? { response_format: { type: 'json_object' } } : {}) }, timeout: 600000, signal });
      } catch (e) {
        // Some model/protocol pairs reject response_format; the prompt already asks for JSON.
        if (jsonMode && /HTTP 400/.test(String(e.message))) { jsonMode = false; continue; }
        throw e;
      }
      const text = d.choices?.[0]?.message?.content || '';
      const obj = firstJson(text);
      if (tracing()) traceRecord({ type: 'call', api: 'chat.completions', model: d.model || model, request: slim({ messages, max_tokens: maxTokens }), response: { text, reasoning: d.choices?.[0]?.message?.reasoning_content || undefined, usage: d.usage }, attempt });
      if (obj) return { json: obj, usage: d.usage, model: d.model };
      messages.push({ role: 'assistant', content: text.slice(0, 4000) }, { role: 'user', content: 'Reply again with exactly one valid JSON object, no prose, no code fence.' });
    }
    throw new Error('No JSON object in reply');
  }

  /** images: optional reference images (data URIs) for models that accept them. */
  async function generateImage({ prompt, file, model = 'gpt-image-2.5-sunburst', size = '1536x1024', images, signal }) {
    const body = { model, prompt, size, n: 1, ...(images?.length ? { image: images.length === 1 ? images[0] : images } : {}) };
    const d = await call('/images/generations', { body, timeout: 300000, signal });
    const item = d.data?.[0];
    if (!item) throw new Error('No image in reply: ' + JSON.stringify(d).slice(0, 300));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (item.b64_json) fs.writeFileSync(file, Buffer.from(item.b64_json, 'base64'));
    else {
      const r = await fetchImpl(item.url, { signal: AbortSignal.timeout(120000) });
      if (!r.ok) throw new Error('Image download HTTP ' + r.status);
      fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
    }
    return { file, model };
  }

  /** assets: [{role: first_frame|last_frame|reference_image|reference_video|reference_audio, url}] */
  async function submitVideo({ prompt, model = 'doubao-seedance-2-5-260628', duration = 5, resolution = '1080p', ratio = '16:9', assets, generateAudio = true, watermark = false, signal }) {
    const frames = assets?.some((a) => /frame/.test(a.role));
    const body = { model, prompt, duration, resolution, ratio: frames ? 'adaptive' : ratio, watermark, ...(assets?.length ? { assets } : {}), ...(/seedance/.test(model) ? { generate_audio: !!generateAudio } : {}) };
    const tried = new Set();
    let key = await keyFor(model);
    let d;
    for (let i = 0; ; i++) {
      try { d = await call('/videos', { body, timeout: 120000, retries: 0, key, signal, pinned: true }); break; } catch (e) {
        const msg = String(e.message);
        // Safe to resubmit only when the gateway says the request never reached the provider.
        // …and not when the provider itself rejected it (upstream 4xx: content or parameter refusal).
        const rejected = /"upstream_status":4\d\d/.test(msg);
        const notSent = !rejected && (/"dispatch_state":"not_sent"/.test(msg) || /upstream_unavailable|HTTP 429/.test(msg));
        if (/HTTP 402/.test(msg)) {
          broke.set(key, Date.now());
          tried.add(key);
          const next = await keyFor(model, tried);
          if (!next) throw e;
          key = next;
          continue;
        }
        if (notSent && i < 4) { await sleep(15000 * (i + 1)); continue; }
        throw e;
      }
    }
    if (!d.id) throw new Error('No task id: ' + JSON.stringify(d).slice(0, 300));
    taskKeys.set(d.id, key);
    return d.id;
  }

  async function pollVideo(id, { every = 10000, maxWait = 40 * 60000, signal, onStatus } = {}) {
    const t0 = Date.now();
    while (Date.now() - t0 < maxWait) {
      if (signal?.aborted) throw new Error('aborted');
      const d = await call('/videos/' + encodeURIComponent(id), { timeout: 60000, pinned: true, key: taskKeys.get(id) || (await keyFor('doubao-seedance-2-5-260628')) });
      onStatus?.(d.status);
      if (d.status === 'succeeded' || d.result_available) return d;
      if (['failed', 'cancelled', 'canceled', 'expired'].includes(d.status)) {
        const error = new Error(`Video ${d.status}: ${d.failure_code || ''} ${JSON.stringify(d.error || '').slice(0, 200)}`);
        error.videoTerminal = true;
        throw error;
      }
      await sleep(every);
    }
    throw new Error('Video timed out');
  }

  async function downloadVideo(id, file) {
    const key = taskKeys.get(id) || (await keyFor('doubao-seedance-2-5-260628'));
    let r = await fetchImpl(base + '/videos/' + encodeURIComponent(id) + '/content', { headers: { Authorization: `Bearer ${key}` }, redirect: 'manual', signal: AbortSignal.timeout(600000) });
    if ([301, 302, 303, 307, 308].includes(r.status)) {
      const target = new URL(r.headers.get('location'), base);
      if (target.protocol !== 'https:') throw new Error('Non-HTTPS media redirect');
      r = await fetchImpl(target.toString(), { signal: AbortSignal.timeout(600000) }); // signed link: no credential
    }
    if (!r.ok) throw new Error('Video download HTTP ' + r.status);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file + '.part', Buffer.from(await r.arrayBuffer()));
    fs.renameSync(file + '.part', file);
    return file;
  }

  async function generateVideo(opts) {
    // Once the provider issued an ID, reconnecting must not buy the same clip again.
    const id = opts.taskId || await submitVideo(opts);
    if (opts.taskId && !taskKeys.has(id)) taskKeys.set(id, await keyFor(opts.model));
    opts.onTask?.(id);
    await pollVideo(id, { signal: opts.signal, onStatus: opts.onStatus });
    await downloadVideo(id, opts.file);
    return { file: opts.file, taskId: id, model: opts.model || 'doubao-seedance-2-5-260628' };
  }

  async function availableModels() {
    const ks = await loadKeys();
    return [...new Set(ks.flatMap((k) => [...k.models]))].sort();
  }

  return { call, keyFor, chatJSON, generateImage, submitVideo, pollVideo, downloadVideo, generateVideo, availableModels };
}
