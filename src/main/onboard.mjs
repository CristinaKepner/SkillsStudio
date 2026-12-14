// First run: the user pastes one or more model-gateway keys. Each key is checked against the
// gateway's /models list; from what the keys can reach we fill in the whole setup (director
// model, image, video and listening models) and say plainly what is missing.

export const CHAT_PREF = ['claude-opus-5-5', 'gpt-6.1-sol', 'gemini-3.1-pro-preview', 'claude-sonnet-5-5', 'claude-fable-5-2'];
const IMAGE_PREF = ['gpt-image-2.5-sunburst'];
const VIDEO_PREF = ['doubao-seedance-2-5-260628'];
const LISTEN_PREF = ['gemini-3.8-flash'];

export const MEDIA_DEFAULTS = {
  imageModel: IMAGE_PREF[0],
  videoModel: VIDEO_PREF[0],
  videoResolution: '1080p',
  listenModel: LISTEN_PREF[0],
};

const isImage = (m) => /image|seedream|dall-e|imagen/i.test(m);
const isVideo = (m) => /seedance|video|kling|veo|wan2|hailuo/i.test(m);
const isChat = (m) => /claude|gpt-|gemini|deepseek|qwen|glm|kimi/i.test(m) && !isImage(m) && !isVideo(m) && !/embed|tts|whisper|audio-only/i.test(m);
const isListen = (m) => /gemini-[\d.]+-flash/i.test(m);

/** Split pasted text into keys (one per line, or separated by spaces/commas). */
export function parseKeys(text) {
  return [...new Set(String(text || '').split(/[\s,;，；]+/).map((k) => k.trim()).filter((k) => k.length >= 8))];
}

/** Normalise a gateway address to its /v1 base. */
export function gatewayBase(url) {
  let u = String(url || '').trim().replace(/\/+$/, '');
  if (!u) return '';
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  u = u.replace(/\/(chat\/completions|models|messages)$/i, '');
  if (!/\/v\d+$/.test(u)) u += '/v1';
  return u;
}

/** Check each key: {ok, models[], status, error}. Never returns or logs the key itself. */
export async function probeKeys({ base, keys, fetchImpl = fetch, timeoutMs = 20000 }) {
  return Promise.all(keys.map(async (key, i) => {
    try {
      const r = await fetchImpl(`${base}/models`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(timeoutMs) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return { i, ok: false, status: r.status, models: [], error: r.status === 401 || r.status === 403 ? 'Key 不对或已失效' : `HTTP ${r.status}` };
      const models = (d.data || d.models || []).map((m) => (typeof m === 'string' ? m : m.id || m.name)).filter(Boolean);
      return { i, ok: true, status: r.status, models };
    } catch (e) {
      return { i, ok: false, status: 0, models: [], error: /timeout|abort/i.test(String(e?.name) + e?.message) ? '连不上这个地址' : String(e?.message || e).slice(0, 120) };
    }
  }));
}

const first = (pref, all, test) => pref.find((m) => all.includes(m)) || all.find(test) || '';

/**
 * From the probe results: what each capability can use, the chat models to offer (best first),
 * the chosen setup, and which key carries the director model.
 */
export function planSetup(results, keys, current = {}) {
  const all = [...new Set(results.flatMap((r) => r.models))];
  const chat = [...CHAT_PREF.filter((m) => all.includes(m)), ...all.filter((m) => isChat(m) && !CHAT_PREF.includes(m)).sort()];
  const pick = chat.includes(current.model) && current.keep ? current.model : chat[0] || '';
  const image = first([current.imageModel, ...IMAGE_PREF].filter(Boolean), all, isImage);
  const video = first([current.videoModel, ...VIDEO_PREF].filter(Boolean), all, isVideo);
  const listen = first([current.listenModel, ...LISTEN_PREF].filter(Boolean), all, isListen);
  const carrier = results.find((r) => r.ok && r.models.includes(pick)) || results.find((r) => r.ok);
  return {
    ok: results.some((r) => r.ok),
    caps: { chat: chat.slice(0, 3), image: image ? [image] : [], video: video ? [video] : [], listen: listen ? [listen] : [] },
    chat: chat.slice(0, 8),
    model: pick, imageModel: image, videoModel: video, listenModel: listen,
    mainKey: carrier ? keys[carrier.i] : '',
    goodKeys: results.filter((r) => r.ok).map((r) => keys[r.i]),
    keys: results.map((r) => ({ n: r.i + 1, ok: r.ok, models: r.models.length, error: r.error || '' })),
  };
}
