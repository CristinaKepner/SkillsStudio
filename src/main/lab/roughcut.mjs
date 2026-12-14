// A film cut from the user's own footage, in three steps the user can check:
//   1. Pick: a model reads the transcript (sentence by sentence, each with an id) and what the
//      silent clips show, and returns a paper edit made only of those ids. It never writes a time.
//   2. Tighten: each kept sentence is cut at its own pauses (speech.mjs), so breaths, "嗯" and long
//      pauses go and nothing is cut mid-word.
//   3. Package: subtitles from the transcript, a title, chapter cards, music and loudness, from a
//      fixed template (package.mjs).
import { keepRanges } from './speech.mjs';

const r2 = (x) => Math.round(x * 100) / 100;
// Cut points on the output's 30 fps grid: picture and sound of every piece then last exactly as
// long as each other, so a film of a hundred jump cuts does not drift out of sync.
export const FPS = 30;
const qf = (x) => Math.round(x * FPS) / FPS;
const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

/** Moments in silent (or nearly silent) clips that can stand alone or cover talk, with ids. */
export function brollMoments(footage) {
  const out = [];
  for (const f of footage || []) {
    if (!f.duration || !f.desc) continue;
    const moments = (f.desc.moments || []).length ? f.desc.moments : [{ t: f.duration / 2, what: f.desc.summary, score: 3 }];
    for (const m of moments) out.push({ id: `${f.id}@${Math.round(m.t * 10) / 10}`, clip: f.id, t: m.t, what: m.what, score: m.score, len: f.duration });
  }
  return out;
}

/** What the picker reads: talk sentence by sentence, then pictures. */
export function pickText(footage) {
  const talk = [];
  const pics = [];
  for (const f of footage || []) {
    if (!f.duration) continue;
    const d = f.desc || {};
    const head = `${f.id} · ${f.name} · ${mmss(f.duration)} · ${f.h > f.w ? '竖' : '横'}${f.shotAt ? ` · ${String(f.shotAt).slice(0, 16).replace('T', ' ')}` : ''}${d.summary ? ` · ${d.summary}` : ''}`;
    if (f.lines?.length) {
      talk.push(`${head}\n${f.lines.map((l) => `[${l.id}] ${l.s.toFixed(1)}–${l.e.toFixed(1)}s（${(l.e - l.s).toFixed(1)}s）${l.text}`).join('\n')}`);
    }
    const ms = (d.moments || []).map((m) => `[${f.id}@${Math.round(m.t * 10) / 10}] ${m.what}（可用度 ${m.score}）`);
    if (ms.length) pics.push(`${head}${[d.place, d.time_of_day, d.mood].filter(Boolean).length ? `\n  ${[d.place, d.time_of_day, d.mood].filter(Boolean).join('｜')}` : ''}\n  ${ms.join('\n  ')}`);
  }
  return { talk: talk.join('\n\n'), pics: pics.join('\n') };
}

export const PICK_SYSTEM = '你是剪辑师，正在用用户自己拍的素材做粗剪。你只做取舍和排序：保留哪些句子、什么顺序、哪里盖空镜、哪里插空镜。时间点和剪切点由程序按声音算，你只写给定的 id。用中文。';

export const PICK_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'outline', 'cut', 'chapters', 'keywords', 'dropped'],
  properties: {
    title: { type: 'string', description: '片名，14 个字以内' },
    outline: { type: 'string', description: '一句话：这条片子的结构' },
    cut: {
      type: 'array',
      description: '按播放顺序。说话段写 line（可加 cover 盖空镜）；单独的空镜写 broll 和 seconds。',
      items: {
        type: 'object', additionalProperties: false, required: ['line', 'cover', 'broll', 'seconds'],
        properties: {
          line: { type: 'string', description: '保留的句子 id，如 f1.3；空镜段落留空' },
          cover: { type: 'string', description: '盖在这句话上的画面 id，如 f4@2.5；不盖留空' },
          broll: { type: 'string', description: '单独一段空镜的画面 id；说话段留空' },
          seconds: { type: 'number', description: '空镜段落的秒数（1.5–6）；说话段填 0' },
        },
      },
    },
    chapters: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['before', 'text'], properties: { before: { type: 'string', description: '在这一段（句子或空镜 id）之前出章节卡' }, text: { type: 'string', description: '章节标题，10 个字以内' } } } },
    keywords: { type: 'array', description: '字幕里要高亮的词', items: { type: 'object', additionalProperties: false, required: ['line', 'words'], properties: { line: { type: 'string' }, words: { type: 'array', items: { type: 'string' } } } } },
    dropped: { type: 'array', description: '没用的句子和原因（重说、口误、跑题、啰嗦）', items: { type: 'object', additionalProperties: false, required: ['line', 'why'], properties: { line: { type: 'string' }, why: { type: 'string' } } } },
  },
};

export function pickPrompt({ brief, duration, ratio, footage, persona = '' }) {
  const { talk, pics } = pickText(footage);
  const spoken = (footage || []).reduce((a, f) => a + (f.lines || []).reduce((b, l) => b + l.e - l.s, 0), 0);
  return `${persona ? `## 这位用户的偏好\n${persona}\n\n` : ''}## 需求
${brief}
目标时长约 ${duration} 秒（说话的句子按给的时长算，剪掉停顿后还会再短一点）· 画幅 ${ratio}

## 说话的素材（逐句，[句子 id] 起–止秒（时长）原话）
${talk || '（没有人说话）'}

## 画面（[画面 id] 这一刻是什么）
${pics || '（没有）'}

## 规则
- 只用上面出现过的 id，不要编 id，也不要写时间。
- 同一句话说了几遍（口误、重来、NG）只留最后完整的一遍，其余放进 dropped。
- 去掉跑题、重复、啰嗦和只有语气词的句子；留下的句子要能连起来读通。
- 一般按原来的顺序；开头可以挑一句最抓人的话当钩子。
- 说话总时长控制在目标附近（现有说话约 ${Math.round(spoken)} 秒），宁短勿长。
- 说到某个地方、东西、动作时，用对应画面 cover 盖住这句话（声音还是这句话）；一段口播很长时，每隔 8–15 秒盖一次，别让画面一直是同一个人脸。同一个画面 id 只用一次。
- 段落之间可以插 1.5–4 秒的空镜（broll）喘口气；开头和结尾也可以用空镜。
- 没有人说话的素材：整条片子用空镜按故事排（每段 2–5 秒，可用度高的优先），这时 cut 里只有 broll。
- chapters：内容分成几段时才写，2–5 个；keywords：每句最多 2 个要高亮的词，没有就空。`;
}

/**
 * Keep only what the model was allowed to say: known ids, each sentence and picture once,
 * picture lengths in range. Returns the cleaned paper edit.
 */
export function cleanPick(raw, footage) {
  const lines = new Map();
  for (const f of footage || []) for (const l of f.lines || []) lines.set(l.id, l);
  const moments = new Map(brollMoments(footage).map((m) => [m.id, m]));
  const near = (id) => {
    if (!id) return null;
    if (moments.has(id)) return moments.get(id);
    // "f3@2" for "f3@2.1": the closest moment of the same clip.
    const [clip, t] = String(id).split('@');
    const same = [...moments.values()].filter((m) => m.clip === clip);
    if (!same.length) return null;
    const tt = Number(t);
    return Number.isFinite(tt) ? same.sort((a, b) => Math.abs(a.t - tt) - Math.abs(b.t - tt))[0] : same[0];
  };
  const usedLine = new Set();
  const usedPic = new Set();
  const cut = [];
  for (const c of Array.isArray(raw?.cut) ? raw.cut : []) {
    if (c.line && lines.has(c.line)) {
      if (usedLine.has(c.line)) continue;
      usedLine.add(c.line);
      const m = near(c.cover);
      const cover = m && !usedPic.has(m.id) ? m.id : '';
      if (cover) usedPic.add(cover);
      cut.push({ line: c.line, cover });
    } else if (c.broll) {
      const m = near(c.broll);
      if (!m || usedPic.has(m.id)) continue;
      usedPic.add(m.id);
      cut.push({ broll: m.id, seconds: Math.max(1.5, Math.min(6, Number(c.seconds) || 3)) });
    }
  }
  const ids = new Set(cut.map((c) => c.line || c.broll));
  return {
    title: String(raw?.title || '').slice(0, 30),
    outline: String(raw?.outline || '').slice(0, 200),
    cut,
    chapters: (Array.isArray(raw?.chapters) ? raw.chapters : []).filter((c) => ids.has(c.before) && String(c.text || '').trim()).map((c) => ({ before: c.before, text: String(c.text).slice(0, 20) })).slice(0, 8),
    keywords: Object.fromEntries((Array.isArray(raw?.keywords) ? raw.keywords : []).filter((k) => usedLine.has(k.line)).map((k) => [k.line, (k.words || []).map(String).filter(Boolean).slice(0, 2)])),
    dropped: (Array.isArray(raw?.dropped) ? raw.dropped : []).filter((d) => lines.has(d.line) && !usedLine.has(d.line)).map((d) => ({ line: d.line, why: String(d.why || '').slice(0, 60) })),
  };
}

/** Without a model: every sentence in shooting order (only the pauses are cut). */
export function allTalk(footage) {
  const cut = [];
  for (const f of footage || []) for (const l of f.lines || []) cut.push({ line: l.id, cover: '' });
  if (!cut.length) {
    for (const m of brollMoments(footage).filter((x) => x.score >= 3)) cut.push({ broll: m.id, seconds: 3 });
  }
  return { title: '', outline: '', cut, chapters: [], keywords: {}, dropped: [] };
}

/**
 * The timeline: pieces of the source clips in order, with where each lands in the film.
 * Each item: {kind: 'talk'|'broll', clip, ranges: [{s, e}], dur, at, cover?: {clip, s, e}, line?}.
 * cues: subtitle lines with film times, from the islands' words; chapters at film times.
 */
export function buildTimeline(pick, footage, { tighten = 'tight' } = {}) {
  const clips = new Map((footage || []).map((f) => [f.id, f]));
  const lines = new Map();
  for (const f of footage || []) for (const l of f.lines || []) lines.set(l.id, l);
  const moments = new Map(brollMoments(footage).map((m) => [m.id, m]));
  const items = [];
  const cues = [];
  const chapters = [];
  const chapterAt = new Map((pick.chapters || []).map((c) => [c.before, c.text]));
  let at = 0;
  for (const c of pick.cut || []) {
    const key = c.line || c.broll;
    if (chapterAt.has(key)) chapters.push({ at: r2(at), text: chapterAt.get(key) });
    if (c.line) {
      const l = lines.get(c.line);
      const f = l && clips.get(l.clip);
      if (!f) continue;
      const isl = l.islands.map((i) => f.islands[i]).filter(Boolean);
      const ranges = keepRanges(isl, { from: l.s, to: l.e, clipLen: f.duration }, tighten).map((r) => ({ s: qf(r.s), e: qf(r.e) })).filter((r) => r.e - r.s >= 2 / FPS);
      if (!ranges.length) continue;
      const dur = ranges.reduce((a, r) => a + r.e - r.s, 0);
      // Subtitle cues: each island's words at the film time its sound plays.
      let off = at;
      for (const r of ranges) {
        for (const x of isl) {
          if (x.e <= r.s || x.s >= r.e || !x.text) continue;
          cues.push({ start: r2(off + Math.max(0, x.s - r.s)), end: r2(off + Math.min(r.e, x.e) - r.s), text: x.text, line: l.id });
        }
        off += r.e - r.s;
      }
      let cover = null;
      const m = c.cover && moments.get(c.cover);
      if (m) {
        const cf = clips.get(m.clip);
        const s = Math.max(0, Math.min(m.t - 0.5, cf.duration - Math.min(dur, cf.duration)));
        cover = { clip: m.clip, s: r2(s), e: r2(Math.min(cf.duration, s + dur)) };
      }
      items.push({ kind: 'talk', line: l.id, clip: f.id, ranges, dur: r2(dur), at: r2(at), cover });
      at += dur;
    } else if (c.broll) {
      const m = moments.get(c.broll);
      const f = m && clips.get(m.clip);
      if (!f) continue;
      const want = qf(Math.min(c.seconds || 3, f.duration - 1 / FPS));
      const s = qf(Math.max(0, Math.min(m.t - want / 2, f.duration - want)));
      const ranges = [{ s, e: qf(s + want) }];
      items.push({ kind: 'broll', moment: m.id, clip: f.id, ranges, dur: want, at: r2(at) });
      at += want;
    }
  }
  return { items, cues: mergeCues(cues), chapters, total: r2(at) };
}

/** Pieces of the same sentence closer than a beat join into one subtitle. */
function mergeCues(cues) {
  const out = [];
  for (const c of cues) {
    const last = out[out.length - 1];
    if (last && last.line === c.line && c.start - last.end < 0.25 && (last.text + c.text).length <= 40) { last.end = c.end; last.text += c.text; } else out.push({ ...c });
  }
  return out;
}
