// 3D long-form media: path rules and HTTP Range passthrough for sslab://pv/longform/…
// Pure helpers (no Electron imports) so they can be unit-tested with plain Node.
//
// Long-form tracks (full films, stitched white-model trajectories, side-by-side comparisons) run
// to hundreds of MB. They are never downloaded whole: the <video> element asks for byte ranges and
// each range request is forwarded to the preview address as-is, so the player can scrub anywhere.

import fs from 'node:fs';
import { Readable } from 'node:stream';

export const PREVIEW_RE = /^(previews|thumbs)\/[A-Za-z0-9._-]+\.(jpg|png|webp|mp4)$/;
export const LONGFORM_RE = /^longform\/[A-Za-z0-9._/-]+\.(mp4|jpg|png|webp|json|jsonl|md|py)$/;
export const LONGFORM_TEXT_RE = /^longform\/[A-Za-z0-9._/-]+\.(json|jsonl|md|py)$/;
export const MAX_LONGFORM_TEXT = 12 * 1024 * 1024;

/** Request headers worth forwarding to the origin for a ranged / conditional media read. */
export const FORWARD_HEADERS = ['range', 'if-range', 'if-none-match', 'if-modified-since'];
/** Response headers kept from the origin; everything else (cookies, CORS, server ids) is dropped. */
export const KEEP_HEADERS = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified', 'cache-control'];

/** No `..`, no `.` segments, no empty segments (`//`, trailing `/`), no backslashes, no leading `/`. */
function cleanSegments(rel) {
  if (typeof rel !== 'string' || !rel || rel.length > 512) return false;
  if (rel.startsWith('/') || rel.includes('\\') || rel.includes('//') || rel.includes('\0')) return false;
  return rel.split('/').every((s) => s && s !== '.' && s !== '..' && !s.startsWith('..'));
}

export function isPreviewPath(rel) {
  return typeof rel === 'string' && PREVIEW_RE.test(rel);
}

export function isLongformPath(rel) {
  return cleanSegments(rel) && LONGFORM_RE.test(rel);
}

/** Text files the renderer may read through lib:readLongform. */
export function isLongformText(rel) {
  return cleanSegments(rel) && LONGFORM_TEXT_RE.test(rel);
}

/** Long-form clips are streamed by range, never cached whole. */
export function isLongformStream(rel) {
  return isLongformPath(rel) && /\.mp4$/.test(rel);
}

/** Any path sslab://pv/ will serve. */
export function isServablePreview(rel) {
  return isPreviewPath(rel) || isLongformPath(rel);
}

function headerGet(headers, name) {
  if (!headers) return null;
  if (typeof headers.get === 'function') return headers.get(name);
  for (const [k, v] of Object.entries(headers)) if (k.toLowerCase() === name) return Array.isArray(v) ? v.join(', ') : v;
  return null;
}

/**
 * The subset of the renderer's request headers to send upstream, as a plain lower-case object.
 * A malformed Range header is dropped (the origin then answers 200 with the whole body, which the
 * player still streams), so nothing odd reaches the origin.
 */
export function rangeHeaders(headers) {
  const out = {};
  for (const k of FORWARD_HEADERS) {
    const v = headerGet(headers, k);
    if (v == null || v === '') continue;
    const s = String(v).trim();
    if (k === 'range' && !/^bytes=\d*-\d*(,\s*\d*-\d*)*$/.test(s)) continue;
    if (s.length > 256) continue;
    out[k] = s;
  }
  return out;
}

/** Parse a single `bytes=a-b` Range header → {start, end} (end may be null), or null. */
export function parseRange(value) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(value || '').trim());
  if (!m || (m[1] === '' && m[2] === '')) return null;
  return { start: m[1] === '' ? null : Number(m[1]), end: m[2] === '' ? null : Number(m[2]) };
}

/** Response headers to pass back to the renderer, from an upstream Headers object. */
export function streamHeaders(upstream, rel) {
  const out = {};
  for (const k of KEEP_HEADERS) {
    const v = headerGet(upstream, k);
    if (v != null && v !== '') out[k] = String(v);
  }
  // Some buckets serve objects as octet-stream; Chromium still needs to know it is a video.
  if (!out['content-type'] || /octet-stream/.test(out['content-type'])) out['content-type'] = contentTypeOf(rel);
  if (!out['accept-ranges']) out['accept-ranges'] = 'bytes';
  return out;
}

export function contentTypeOf(rel) {
  const ext = String(rel || '').split('.').pop().toLowerCase();
  return {
    mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mkv: 'video/x-matroska',
    jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
    json: 'application/json; charset=utf-8', jsonl: 'application/x-ndjson; charset=utf-8',
    md: 'text/markdown; charset=utf-8', py: 'text/x-python; charset=utf-8',
  }[ext] || 'application/octet-stream';
}

/** The upstream URL for a key: a plain prefix, or a presigned manifest's entry. */
export async function remoteUrlFor(base, key, manifest) {
  base = String(base || '').replace(/\/+$/, '');
  if (!/^https:\/\//.test(base)) return null;
  if (/\/manifest\.json(\?|$)/.test(base)) {
    const files = manifest ? await manifest(base) : null;
    return (files && files[key]) || null;
  }
  return `${base}/${key}`;
}

/** Default: a stream nobody has read from for this long gives its upstream connection back. */
export const IDLE_MS = 20000;

/**
 * Pass `body` through one chunk per read (no read-ahead), and let go of the upstream request when
 * the player is done with it: when the reader cancels, when `signal` aborts, or when nothing has
 * been read for `idleMs`. The player abandons a response on every seek; without this the
 * abandoned upstream requests stall on backpressure and hold connections to the preview host
 * until no new request (clip, still or text) can get one. Ending a stalled body early is safe:
 * the media loader asks again with a new Range when it needs more.
 */
export function guardedStream(body, { abort = () => {}, signal = null, idleMs = IDLE_MS, timers = { setTimeout, clearTimeout } } = {}) {
  const reader = body.getReader();
  let timer = null;
  let over = false;
  let ctl = null;
  const finish = (why, close) => {
    if (over) return;
    over = true;
    timers.clearTimeout(timer);
    try { abort(why); } catch {}
    reader.cancel(why).catch(() => {});
    if (close && ctl) { try { ctl.close(); } catch {} }
  };
  const arm = () => {
    timers.clearTimeout(timer);
    if (idleMs > 0) timer = timers.setTimeout(() => finish('idle', true), idleMs);
  };
  if (signal) {
    if (signal.aborted) finish('aborted', false);
    else signal.addEventListener('abort', () => finish('aborted', true), { once: true });
  }
  return new ReadableStream({
    start(c) { ctl = c; if (over) c.close(); else arm(); },
    async pull(c) {
      if (over) return;
      timers.clearTimeout(timer); // waiting on the origin is not the player being idle
      try {
        const { value, done } = await reader.read();
        if (over) return;
        if (done) { over = true; c.close(); return; }
        c.enqueue(value);
        arm();
      } catch (e) {
        if (!over) { finish(e, false); c.error(e); }
      }
    },
    cancel(why) { finish(why || 'cancelled', false); },
  }, { highWaterMark: 0 });
}

/**
 * Stream one long-form clip from `url`, forwarding the range/conditional request headers and
 * returning the upstream body as a stream (never read into memory). Status 200 / 206 / 304 / 416
 * pass through unchanged. `signal` is the renderer request's abort signal, when there is one.
 */
export async function streamRemote({ url, reqHeaders, rel, fetchImpl, signal = null, idleMs = IDLE_MS }) {
  const ac = new AbortController();
  const r = await fetchImpl(url, { headers: rangeHeaders(reqHeaders), signal: ac.signal });
  if (r.status === 304 || r.status === 416) { r.body?.cancel().catch(() => {}); return new Response(null, { status: r.status, headers: streamHeaders(r.headers, rel) }); }
  if (!r.ok) { r.body?.cancel().catch(() => {}); return new Response('not found', { status: r.status === 404 || r.status === 403 ? 404 : 502 }); }
  const body = r.body ? guardedStream(r.body, { abort: () => ac.abort(), signal, idleMs }) : null;
  return new Response(body, { status: r.status, headers: streamHeaders(r.headers, rel) });
}

/**
 * Resolve a Range header against a file of `size` bytes → {start, end} | 'unsatisfiable' | null
 * (null: serve the whole file). Multi-range requests are served whole.
 */
export function resolveRange(value, size) {
  const r = parseRange(value);
  if (!r) return null;
  let { start, end } = r;
  if (start == null) { start = Math.max(0, size - end); end = size - 1; }
  else end = end == null ? size - 1 : Math.min(end, size - 1);
  if (start >= size || start > end) return 'unsatisfiable';
  return { start, end };
}

/**
 * Serve a local long-form clip with byte ranges (file:// fetches do not honour Range, so a
 * 13-minute film could not be scrubbed past what was already buffered).
 */
export function serveFileRange(file, reqHeaders, rel, { idleMs = IDLE_MS } = {}) {
  let st;
  try { st = fs.statSync(file); } catch { return new Response('not found', { status: 404 }); }
  const size = st.size;
  const type = contentTypeOf(rel || file);
  const etag = `"${size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
  const base = { 'content-type': type, 'accept-ranges': 'bytes', etag, 'last-modified': st.mtime.toUTCString() };
  if (headerGet(reqHeaders, 'if-none-match') === etag) return new Response(null, { status: 304, headers: base });
  const ifRange = headerGet(reqHeaders, 'if-range');
  const want = ifRange && ifRange !== etag && ifRange !== base['last-modified'] ? null : resolveRange(headerGet(reqHeaders, 'range'), size);
  if (want === 'unsatisfiable') return new Response(null, { status: 416, headers: { ...base, 'content-range': `bytes */${size}` } });
  const { start, end } = want || { start: 0, end: size - 1 };
  const node = fs.createReadStream(file, size ? { start, end } : {});
  const body = guardedStream(Readable.toWeb(node), { abort: () => node.destroy(), idleMs });
  return new Response(body, {
    status: want ? 206 : 200,
    headers: { ...base, 'content-length': String(size ? end - start + 1 : 0), ...(want ? { 'content-range': `bytes ${start}-${end}/${size}` } : {}) },
  });
}
