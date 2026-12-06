// Segment screening: fixed sliding windows over the video, a cheap coarse pass that scores every
// window, then a fine pass on the survivors that scores cinematic language, emotional and
// narrative role, whether the cut is complete, distinctiveness and reproducibility. The model
// watches the actual clip (a small MP4 sent inline), not stills, so camera moves and cuts count.
// It talks to any OpenAI-compatible endpoint; the default model is gemini-3.8-flash.

import fs from 'node:fs';
import path from 'node:path';
import { run } from './tools.mjs';

export const DIMENSIONS = [
  { id: 'cinematic', zh: '电影语言', en: 'Cinematic language', weight: 0.3, def: '景别、机位、运镜、构图、光线和剪辑节奏是否讲究、有明确意图' },
  { id: 'emotion_narrative', zh: '情绪与叙事作用', en: 'Emotion & narrative role', weight: 0.2, def: '这一段在整片里承担什么（钩子、铺垫、高潮、转折、收尾），情绪是否清楚' },
  { id: 'completeness', zh: '截取完整性', en: 'Clean cut', weight: 0.2, def: '开头和结尾是否落在自然的切点或动作边界上，有没有切在动作中间、话说到一半' },
  { id: 'distinctiveness', zh: '辨识度', en: 'Distinctiveness', weight: 0.2, def: '是否一眼能认出、让人记住，有标志性的画面或技法' },
  { id: 'reproducibility', zh: '可复刻性', en: 'Reproducibility', weight: 0.1, def: '用现有的 AI 视频工具能不能复刻这个技法' },
];

const r2 = (x) => Math.round(x * 100) / 100;

/** Fixed windows with a fixed stride. Short videos give one window covering everything. */
export function slidingWindows(duration, win = 8, stride = 4) {
  if (!(duration > 0)) return [];
  if (duration <= win * 1.5) return [{ start: 0, end: r2(duration) }];
  const out = [];
  for (let s = 0; s < duration; s += stride) {
    const e = Math.min(duration, s + win);
    if (e - s < win * 0.6 && out.length) {
      // Fold a short tail into a final full-length window ending at the video's end.
      const last = { start: r2(Math.max(0, duration - win)), end: r2(duration) };
      if (last.start > out[out.length - 1].start) out.push(last);
      break;
    }
    out.push({ start: r2(s), end: r2(e) });
    if (e >= duration) break;
  }
  return out;
}

/** Move a segment's edges onto nearby shot cuts so the clip starts and ends cleanly. */
export function snapToCuts(seg, cuts, duration, maxShift = 2, minLen = 2) {
  const near = (t) => {
    let best = t;
    let bestD = maxShift + 1e-9;
    for (const c of cuts) {
      const d = Math.abs(c - t);
      if (d <= bestD) {
        best = c;
        bestD = d;
      }
    }
    return best;
  };
  let start = seg.start <= 0.05 ? 0 : near(seg.start);
  let end = seg.end >= duration - 0.05 ? duration : near(seg.end);
  if (end - start < minLen) {
    start = seg.start;
    end = seg.end;
  }
  return { ...seg, start: r2(Math.max(0, start)), end: r2(Math.min(duration, end)) };
}

export function iou(a, b) {
  const inter = Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));
  const uni = Math.max(a.end, b.end) - Math.min(a.start, b.start);
  return uni > 0 ? inter / uni : 0;
}

/** Keep the best-scoring items whose time ranges do not overlap much with ones already kept. */
export function nms(items, key, maxIoU = 0.5) {
  const kept = [];
  for (const it of [...items].sort((a, b) => key(b) - key(a))) {
    if (kept.every((k) => iou(k, it) <= maxIoU)) kept.push(it);
  }
  return kept;
}

export function weighted(scores) {
  let sum = 0;
  let w = 0;
  for (const d of DIMENSIONS) {
    const v = Number(scores && scores[d.id]);
    if (Number.isFinite(v)) {
      sum += Math.max(0, Math.min(10, v)) * d.weight;
      w += d.weight;
    }
  }
  return w ? r2(sum / w) : 0;
}

/** Which windows survive the coarse pass. */
export function coarseKeep(windows, { minScore = 6, keepFrac = 0.4, maxKeep = 8, minKeep = 2 } = {}) {
  const scored = windows.filter((w) => w.coarse && Number.isFinite(w.coarse.score));
  // De-duplicate first, so a near-copy of a good window does not use up a slot.
  const distinct = nms(scored, (w) => w.coarse.score, 0.6);
  const quota = Math.min(maxKeep, Math.max(minKeep, Math.ceil(windows.length * keepFrac)));
  return distinct.filter((w, i) => i < quota && (w.coarse.score >= minScore || i < minKeep));
}

export function parseModelJson(text) {
  const t = String(text || '').trim();
  const tryParse = (s) => {
    try {
      return JSON.parse(s);
    } catch {
      return undefined;
    }
  };
  let v = tryParse(t);
  if (v !== undefined) return v;
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence && (v = tryParse(fence[1])) !== undefined) return v;
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a >= 0 && b > a && (v = tryParse(t.slice(a, b + 1))) !== undefined) return v;
  throw new Error('The screening model did not return JSON.');
}

async function cutClip(ffmpeg, file, seg, out, { width, fps, audio, signal }) {
  // Map only the first video (and audio) stream: some files carry extra streams ffmpeg cannot decode.
  const args = ['-hide_banner', '-loglevel', 'error', '-y', '-ss', String(seg.start), '-t', String(r2(seg.end - seg.start)), '-i', file, '-map', '0:v:0', ...(audio ? ['-map', '0:a:0?'] : []), '-vf', `scale=${width}:-2`, '-r', String(fps), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '30', '-pix_fmt', 'yuv420p'];
  if (audio) args.push('-c:a', 'aac', '-b:a', '48k', '-ac', '1');
  else args.push('-an');
  args.push('-movflags', '+faststart', out);
  try {
    await run(ffmpeg, args, { signal, timeoutMs: 120000 });
  } catch (e) {
    // An audio track ffmpeg cannot decode (e.g. ipcm in MP4): fall back to picture only.
    if (!audio || (signal && signal.aborted)) throw e;
    return cutClip(ffmpeg, file, seg, out, { width, fps, audio: false, signal });
  }
  return out;
}

/** One call to an OpenAI-compatible chat endpoint with an inline video clip. */
export async function askVideo({ cfg, fetchImpl, prompt, clipPath, effort, signal }) {
  const data = fs.readFileSync(clipPath).toString('base64');
  const body = {
    model: cfg.model,
    max_tokens: 4000,
    reasoning_effort: effort,
    messages: [{ role: 'user', content: [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: `data:video/mp4;base64,${data}` } }] }],
  };
  const url = cfg.baseURL.replace(/\/+$/, '') + '/chat/completions';
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetchImpl(url, { method: 'POST', headers: { authorization: `Bearer ${cfg.key}`, 'content-type': 'application/json' }, body: JSON.stringify(body), signal });
      const text = await res.text();
      if (!res.ok) {
        // A gateway that does not know reasoning_effort: drop it once and retry.
        if (res.status === 400 && body.reasoning_effort && /reasoning/i.test(text)) {
          delete body.reasoning_effort;
          continue;
        }
        const err = new Error(`Screening model HTTP ${res.status}: ${text.slice(0, 300)}`);
        if (res.status < 500 && res.status !== 429) throw err;
        lastErr = err;
      } else {
        const j = JSON.parse(text);
        const content = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
        return { json: parseModelJson(content), usage: j.usage || null };
      }
    } catch (e) {
      if (signal && signal.aborted) throw e;
      lastErr = e;
      if (/HTTP 4\d\d/.test(e.message) && !/HTTP 429/.test(e.message)) throw e;
    }
    await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
  }
  throw lastErr;
}

export function coarsePrompt(seg, language) {
  return `你在帮短视频创作者从一条参考视频里挑值得学的片段。这是其中 ${seg.start.toFixed(1)}–${seg.end.toFixed(1)} 秒的一段。
快速打三个 1–10 分，要拉开差距、别都给中间分：
- craft：镜头语言（运镜、构图、光线、剪辑、转场）有没有清楚、可学的技法
- story：有没有明显的情绪或叙事作用（钩子、高潮、转折、收尾）
- distinct：辨识度，看过能不能记住
分数锚点：1–3 = 空镜、黑场、字幕卡、片尾 logo、重复无变化的画面；4–5 = 普通、能看但没什么可学；6–7 = 有一处值得学的地方；8–9 = 明显出彩、值得专门拆解；10 = 极少见的范例。
只输出 JSON：{"craft": n, "story": n, "distinct": n, "why": "一句话，用${language}"}`;
}

/** Coarse score: the mean of the three quick sub-scores, or a single score if that is all we got. */
export function coarseScore(json) {
  const parts = ['craft', 'story', 'distinct'].map((k) => Number(json && json[k])).filter((v) => Number.isFinite(v) && v > 0);
  const v = parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : Number(json && json.score);
  return Number.isFinite(v) && v > 0 ? Math.round(Math.max(1, Math.min(10, v)) * 10) / 10 : null;
}

export function finePrompt(seg, language, context) {
  const dims = DIMENSIONS.map((d) => `- ${d.id}（${d.zh}）：${d.def}`).join('\n');
  return `你在帮短视频创作者从一条参考视频里挑值得学的片段。这是 ${seg.start.toFixed(2)}–${seg.end.toFixed(2)} 秒（整片 ${context.duration.toFixed(1)} 秒，共 ${context.shotCount} 个镜头）。认真看完这段（含声音），按下面五个维度各打 1–10 分：
${dims}

再给出：这段在整片里的作用 role（钩子 / 铺垫 / 高潮 / 转折 / 收尾 / 过渡 / 其他）；这段最值得学的技法 technique（一句话）；如果开头或结尾没落在自然边界上，建议的修剪 trim（start_offset、end_offset，单位秒，正数表示向后移，可为 0）；以及 why（两句话说明打分理由）。文字用${language}。
只输出 JSON：{"scores":{"cinematic":n,"emotion_narrative":n,"completeness":n,"distinctiveness":n,"reproducibility":n},"role":"...","technique":"...","trim":{"start_offset":0,"end_offset":0},"why":"..."}`;
}

async function pool(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k], k);
      }
    }),
  );
  return out;
}

/**
 * Screen one video. Writes screen.json in outDir and returns it.
 * @param {object} o
 * @param {{baseURL:string,key:string,model:string,window:number,stride:number,topK:number}} o.cfg
 */
export async function screenVideo({ ffmpeg, file, outDir, analysis, cfg, fetchImpl, language = '中文', signal, onProgress = () => {} }) {
  const duration = analysis.duration;
  const tmp = path.join(outDir, 'screen-tmp');
  fs.mkdirSync(tmp, { recursive: true });
  // Long films: widen the stride so the coarse pass stays within maxWindows calls.
  const maxWindows = cfg.maxWindows || 60;
  const stride = Math.max(cfg.stride, Math.ceil(Math.max(0, duration - cfg.window) / Math.max(1, maxWindows - 1)));
  const windows = slidingWindows(duration, cfg.window, stride);
  const result = { schema: 'sslab.screen/1', created: new Date().toISOString(), model: cfg.model, window: cfg.window, stride, duration, windows: [], fine: [], selected: [], usage: { prompt: 0, completion: 0, calls: 0 } };
  const addUsage = (u) => {
    if (!u) return;
    result.usage.prompt += u.prompt_tokens || 0;
    result.usage.completion += u.completion_tokens || 0;
    result.usage.calls += 1;
  };
  try {
    if (windows.length <= 1) {
      result.skipped = 'short';
      result.windows = windows;
      result.selected = [{ start: 0, end: r2(duration), final: null, reason: 'short video: used whole' }];
      fs.writeFileSync(path.join(outDir, 'screen.json'), JSON.stringify(result, null, 2));
      return result;
    }

    onProgress({ stage: 'coarse', done: 0, total: windows.length });
    let done = 0;
    result.windows = await pool(windows, 6, async (w, i) => {
      const clip = await cutClip(ffmpeg, file, w, path.join(tmp, `c${i}.mp4`), { width: 320, fps: 6, audio: false, signal });
      try {
        const { json, usage } = await askVideo({ cfg, fetchImpl, prompt: coarsePrompt(w, language), clipPath: clip, effort: 'low', signal });
        addUsage(usage);
        const score = coarseScore(json);
        if (score == null) throw new Error('no score in reply');
        return { ...w, idx: i, coarse: { score, parts: { craft: json.craft, story: json.story, distinct: json.distinct }, why: String(json.why || '').slice(0, 300) } };
      } catch (e) {
        return { ...w, idx: i, coarse: { score: null, error: e.message.slice(0, 300) } };
      } finally {
        fs.rmSync(clip, { force: true });
        onProgress({ stage: 'coarse', done: ++done, total: windows.length });
      }
    });
    if (result.windows.every((w) => w.coarse.score == null)) throw new Error(result.windows[0].coarse.error || 'Coarse screening failed.');

    const cuts = (analysis.shots || []).slice(1).map((s) => s.start);
    const keep = coarseKeep(result.windows).map((w) => ({ ...snapToCuts(w, cuts, duration), from: w.idx, coarseScore: w.coarse.score }));
    onProgress({ stage: 'fine', done: 0, total: keep.length });
    done = 0;
    const ctx = { duration, shotCount: (analysis.shots || []).length };
    result.fine = (
      await pool(keep, 4, async (seg, i) => {
        const clip = await cutClip(ffmpeg, file, seg, path.join(tmp, `f${i}.mp4`), { width: 540, fps: 12, audio: true, signal });
        try {
          const { json, usage } = await askVideo({ cfg, fetchImpl, prompt: finePrompt(seg, language, ctx), clipPath: clip, effort: 'medium', signal });
          addUsage(usage);
          const scores = {};
          for (const d of DIMENSIONS) scores[d.id] = Math.max(1, Math.min(10, Number(json.scores && json.scores[d.id]) || 0));
          const so = Math.max(-2, Math.min(2, Number(json.trim && json.trim.start_offset) || 0));
          const eo = Math.max(-2, Math.min(2, Number(json.trim && json.trim.end_offset) || 0));
          let start = r2(Math.max(0, seg.start + so));
          let end = r2(Math.min(duration, seg.end + eo));
          if (end - start < 2) {
            start = seg.start;
            end = seg.end;
          }
          return { ...seg, start, end, scanned: { start: seg.start, end: seg.end }, scores, final: weighted(scores), role: String(json.role || '').slice(0, 20), technique: String(json.technique || '').slice(0, 200), why: String(json.why || '').slice(0, 500) };
        } catch (e) {
          return { ...seg, error: e.message.slice(0, 300), final: null };
        } finally {
          fs.rmSync(clip, { force: true });
          onProgress({ stage: 'fine', done: ++done, total: keep.length });
        }
      })
    ).filter(Boolean);
    const ok = result.fine.filter((f) => f.final != null);
    if (!ok.length) throw new Error((result.fine[0] && result.fine[0].error) || 'Fine screening failed.');
    result.selected = nms(ok, (f) => f.final, 0.3).slice(0, Math.max(1, cfg.topK || 3)).sort((a, b) => a.start - b.start);
    fs.writeFileSync(path.join(outDir, 'screen.json'), JSON.stringify(result, null, 2));
    return result;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/** The shots of the analysis that fall inside the selected segments, clipped to them. */
export function mergeSegments(segments, gap = 0.3) {
  const sorted = [...segments].sort((a, b) => a.start - b.start);
  const out = [];
  for (const g of sorted) {
    const last = out[out.length - 1];
    if (last && g.start <= last.end + gap) last.end = Math.max(last.end, g.end);
    else out.push({ start: g.start, end: g.end });
  }
  return out;
}

export function shotsInSegments(shots, segments) {
  const out = [];
  const merged = mergeSegments(segments);
  for (const s of shots) {
    for (const g of merged) {
      const a = Math.max(s.start, g.start);
      const b = Math.min(s.end, g.end);
      if (b - a >= 0.4) out.push({ ...s, start: r2(a), end: r2(b), dur: r2(b - a) });
    }
  }
  return out;
}
