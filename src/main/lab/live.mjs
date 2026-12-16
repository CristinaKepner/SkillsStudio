// What the director is doing right now, while a model call streams: its latest thinking, what
// it has written so far (read out of the partial JSON), how much has arrived and how long since
// anything did. Emitted a few times a second, plus a heartbeat, so a slow call is never a silent
// one and a stalled one says so.

const STALL_MS = 90000;

/** The JSON string value of `key` in partial JSON text, even if not closed yet. */
export function partialString(text, key, { last = false } = {}) {
  const re = new RegExp(`"${key}"\\s*:\\s*"`, 'g');
  let m;
  let at = -1;
  while ((m = re.exec(text))) { at = m.index + m[0].length; if (!last) break; }
  if (at < 0) return null;
  let out = '';
  for (let i = at; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\\') {
      const nx = text[i + 1];
      if (nx === undefined) break;
      if (nx === 'u') { const hex = text.slice(i + 2, i + 6); if (hex.length < 4) break; out += String.fromCharCode(parseInt(hex, 16)); i += 5; continue; }
      out += nx === 'n' ? '\n' : nx === 't' ? '\t' : nx;
      i++;
      continue;
    }
    if (ch === '"') return out;
    out += ch;
  }
  return out;
}

/** What a plan has got to so far: title, how many shots, the shot being written. */
export function planSoFar(text) {
  const title = partialString(text, 'title');
  const shotsAt = text.search(/"shots"\s*:\s*\[/);
  if (shotsAt < 0) {
    const acts = (text.match(/"purpose"\s*:/g) || []).length;
    const mood = partialString(text, 'mood_curve');
    return { at: 'director', title, detail: [title && `《${title}》`, acts ? `${acts} 幕` : '', mood || ''].filter(Boolean).join(' · ') };
  }
  const body = text.slice(shotsAt);
  const n = (body.match(/"what"\s*:/g) || []).length;
  const what = partialString(body, 'what', { last: true }) || '';
  const cam = partialString(body, 'camera', { last: true }) || '';
  return { at: 'shots', title, shots: n, detail: n ? `写到第 ${n} 镜：${what.slice(0, 40)}${cam ? ` · ${cam.slice(0, 16)}` : ''}` : '开始分镜' };
}

/** Last readable sentence of the thinking text. */
export function lastThought(t) {
  const s = String(t || '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  const parts = s.split(/(?<=[。！？.!?])\s*/).filter((x) => x.trim().length > 3);
  const line = parts[parts.length - 1] || s;
  return line.length > 120 ? '…' + line.slice(-120) : line;
}

/**
 * Start watching one model call. kind: 'agent' | 'plan'. emit(e) receives
 * {stage: 'live', kind, step, thinking, text, chars, ms, waitMs, stalled}.
 * Returns {onProgress, end()}.
 */
export function watchCall(emit, { kind, step, plain = false }) {
  const t0 = Date.now();
  let last = t0;
  let think = '';
  let out = '';
  let sent = 0;
  let stalledSent = false;
  const snapshot = () => {
    const now = Date.now();
    const e = { stage: 'live', kind, step, ms: now - t0, waitMs: now - last, chars: think.length + out.length, thinking: lastThought(think.slice(-800)), stalled: now - last > STALL_MS };
    if (kind === 'agent') e.text = plain ? out : partialString(out, 'reply') || '';
    else if (kind === 'plan') Object.assign(e, planSoFar(out));
    return e;
  };
  const push = (force) => {
    const now = Date.now();
    if (!force && now - sent < 300) return;
    sent = now;
    emit(snapshot());
  };
  const beat = setInterval(() => {
    const e = snapshot();
    if (e.stalled && !stalledSent) stalledSent = true;
    emit(e);
  }, 3000);
  push(true);
  return {
    onProgress({ type, delta }) {
      last = Date.now();
      stalledSent = false;
      if (type === 'thinking') think = (think + delta).slice(-4000);
      else out += delta;
      push(false);
    },
    end() {
      clearInterval(beat);
      emit({ ...snapshot(), done: true });
    },
    get text() { return out; },
  };
}
