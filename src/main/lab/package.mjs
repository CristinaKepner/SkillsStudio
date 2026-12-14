// Packaging: the fixed look laid over a cut — subtitles, a title, chapter cards, a logo, a colour
// look, music and loudness. A package is plain data (packaging.json), so it gives the same result
// every time; the built-in ones live here, and a skill folder that carries a packaging.json (with
// its own logo, intro, outro, music or .cube look next to it) is a package too.
import fs from 'node:fs';
import path from 'node:path';

const BASE = {
  subtitle: { show: true, size: 0.052, color: '#FFFFFF', outline: '#000000', outlineWidth: 0.07, shadow: 0, bold: true, box: false, boxColor: '#000000', boxAlpha: 0.55, bottom: 0.09, maxChars: 16, highlight: '#FFD23F', punctuation: false },
  title: { show: true, seconds: 2.6, size: 0.085, color: '#FFFFFF', outline: '#000000', outlineWidth: 0.05, position: 'center', box: false },
  chapters: { show: true, seconds: 2.4, size: 0.045, color: '#FFFFFF', boxColor: '#000000', boxAlpha: 0.5, position: 'topleft' },
  logo: null, // { file, position: 'tr'|'tl'|'br'|'bl', scale: 0.08, opacity: 0.9 }
  intro: null,
  outro: null,
  lut: null,
  music: { volume: 0.32, duck: true }, // file: a track next to packaging.json; otherwise the project's BGM, if any
  loudness: -14,
  tighten: 'tight',
};

export const PACKAGES = [
  { id: 'talk', name: ['口播·白字黑边', 'Talk · white captions'], blurb: ['底部大字幕、开头片名，适合对着镜头讲', 'Big captions, a title up front; for talking to camera'], spec: {} },
  { id: 'vlog', name: ['Vlog·轻快', 'Vlog · light'], blurb: ['细字幕、居中大片名、章节小标签、配乐', 'Light captions, a big centred title, chapter tags, music'], spec: { subtitle: { size: 0.042, bold: false, outlineWidth: 0.04, shadow: 2, bottom: 0.07, maxChars: 18 }, title: { size: 0.1, seconds: 3, outlineWidth: 0.02 }, chapters: { position: 'bottomleft' }, music: { volume: 0.4 }, tighten: 'natural' } },
  { id: 'learn', name: ['知识·重点高亮', 'Explainer · highlights'], blurb: ['黑底白字、关键词黄色高亮、章节卡', 'Boxed captions, key words in yellow, chapter cards'], spec: { subtitle: { box: true, outlineWidth: 0, size: 0.048 }, title: { position: 'top', box: true }, chapters: { position: 'topleft', seconds: 3 }, tighten: 'tight' } },
  { id: 'none', name: ['只剪不包装', 'Cut only'], blurb: ['只剪气口、统一响度，不加字幕和片名', 'Pauses cut and loudness evened; no captions or title'], spec: { subtitle: { show: false }, title: { show: false }, chapters: { show: false } } },
];

const merge = (a, b) => {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return b === undefined ? a : b;
  const out = { ...(a || {}) };
  for (const [k, v] of Object.entries(b)) out[k] = v && typeof v === 'object' && !Array.isArray(v) && a?.[k] && typeof a[k] === 'object' ? merge(a[k], v) : v;
  return out;
};

/** A full spec: the defaults, a built-in or a skill's packaging.json, then per-project changes. */
export function resolveSpec(spec, overrides) {
  return merge(merge(BASE, spec || {}), overrides || {});
}

/** A package from a skill folder: packaging.json plus the files it names, which must sit inside the folder. */
export function readPackageDir(dir) {
  const file = path.join(dir, 'packaging.json');
  if (!fs.existsSync(file)) return null;
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const root = fs.realpathSync(dir);
  const inside = (rel) => {
    if (!rel || typeof rel !== 'string') return null;
    const abs = path.resolve(root, rel);
    if (!abs.startsWith(root + path.sep) || !fs.existsSync(abs) || !fs.statSync(abs).isFile()) return null;
    return abs;
  };
  const spec = { ...raw };
  delete spec.name;
  delete spec.blurb;
  if (raw.logo) spec.logo = inside(raw.logo.file) ? { ...raw.logo, file: inside(raw.logo.file) } : null;
  for (const k of ['intro', 'outro', 'lut']) spec[k] = inside(raw[k]);
  if (raw.music) spec.music = { ...raw.music, file: inside(raw.music.file) || undefined };
  return { name: raw.name || path.basename(dir), blurb: raw.blurb || '', spec };
}

// ---------- subtitles as ASS ----------
/** '#RRGGBB' (+ alpha 0–1 transparent) → ASS &HAABBGGRR. */
export function assColor(hex, transparent = 0) {
  const m = String(hex || '#FFFFFF').replace('#', '').padEnd(6, 'F');
  const a = Math.round(Math.max(0, Math.min(1, transparent)) * 255).toString(16).padStart(2, '0').toUpperCase();
  return `&H${a}${m.slice(4, 6)}${m.slice(2, 4)}${m.slice(0, 2)}`.toUpperCase();
}
const assTime = (t) => {
  const cs = Math.max(0, Math.round(t * 100));
  return `${Math.floor(cs / 360000)}:${String(Math.floor(cs / 6000) % 60).padStart(2, '0')}:${String(Math.floor(cs / 100) % 60).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`;
};
const escapeAss = (s) => String(s).replace(/\\/g, '＼').replace(/\{/g, '｛').replace(/\}/g, '｝').replace(/\r?\n/g, ' ');

/** The font libass should ask the system for. */
export function defaultFont(platform = process.platform) {
  return platform === 'darwin' ? 'PingFang SC' : platform === 'win32' ? 'Microsoft YaHei' : 'Noto Sans CJK SC';
}

const visibleLen = (s) => [...s].reduce((a, ch) => a + (/[\x00-\xff]/.test(ch) ? 0.55 : 1), 0);

/**
 * Split a cue whose text is too long for one line into several, timed by length. Breaks at
 * punctuation when it can; Chinese subtitles drop the punctuation at line ends.
 */
export function splitCue(cue, maxChars = 16, keepPunct = false) {
  const text = String(cue.text || '').trim();
  if (!text) return [];
  const parts = [];
  let cur = '';
  for (const piece of text.split(/(?<=[，。！？；、,.!?;])/)) {
    if (cur && visibleLen(cur + piece) > maxChars) { parts.push(cur); cur = ''; }
    if (visibleLen(piece) > maxChars) {
      let buf = cur;
      for (const ch of piece) {
        if (visibleLen(buf + ch) > maxChars) { parts.push(buf); buf = ''; }
        buf += ch;
      }
      cur = buf;
    } else cur += piece;
  }
  if (cur) parts.push(cur);
  const clean = parts.map((p) => (keepPunct ? p.trim() : p.replace(/[，。；、,.;]+$/g, '').replace(/[，、]/g, ' ').trim())).filter(Boolean);
  const total = clean.reduce((a, p) => a + visibleLen(p), 0) || 1;
  let t = cue.start;
  const span = cue.end - cue.start;
  return clean.map((p, i) => {
    const d = (span * visibleLen(p)) / total;
    const out = { start: Math.round(t * 100) / 100, end: i === clean.length - 1 ? cue.end : Math.round((t + d) * 100) / 100, text: p, line: cue.line };
    t += d;
    return out;
  });
}

/**
 * The whole overlay as one ASS script: subtitles from the cues (key words coloured), the title at
 * the start, chapter cards at their times. offset: seconds of intro before the cut starts.
 */
export function toAss({ W, H, cues = [], title = '', chapters = [], keywords = {}, spec, font = defaultFont(), offset = 0 }) {
  const u = Math.min(W, H);
  const sub = spec.subtitle;
  const tt = spec.title;
  const ch = spec.chapters;
  const px = (k) => Math.max(8, Math.round(k * u));
  const subStyle = [
    'Sub', font, px(sub.size), assColor(sub.color), assColor(sub.highlight || sub.color), sub.box ? assColor(sub.boxColor, 1 - sub.boxAlpha) : assColor(sub.outline), sub.box ? assColor(sub.boxColor, 1 - sub.boxAlpha) : assColor('#000000', 0.5),
    sub.bold ? -1 : 0, 0, 0, 0, 100, 100, 0, 0, sub.box ? 3 : 1, sub.box ? Math.max(2, Math.round(px(sub.size) * 0.22)) : Math.round(px(sub.size) * (sub.outlineWidth || 0) * 10) / 10, sub.shadow || 0, 2, Math.round(W * 0.06), Math.round(W * 0.06), Math.round(H * sub.bottom), 1,
  ];
  const titleAlign = tt.position === 'top' ? 8 : tt.position === 'bottom' ? 2 : 5;
  const titleStyle = [
    'Title', font, px(tt.size), assColor(tt.color), assColor(tt.color), tt.box ? assColor('#000000', 0.45) : assColor(tt.outline || '#000000'), assColor('#000000', 0.6),
    -1, 0, 0, 0, 100, 100, 2, 0, tt.box ? 3 : 1, tt.box ? Math.round(px(tt.size) * 0.25) : Math.round(px(tt.size) * (tt.outlineWidth || 0) * 10) / 10, 0, titleAlign, Math.round(W * 0.08), Math.round(W * 0.08), Math.round(H * 0.12), 1,
  ];
  const chAlign = { topleft: 7, topright: 9, bottomleft: 1, bottomright: 3 }[ch.position] || 7;
  const chStyle = [
    'Chapter', font, px(ch.size), assColor(ch.color), assColor(ch.color), assColor(ch.boxColor, 1 - ch.boxAlpha), assColor(ch.boxColor, 1 - ch.boxAlpha),
    -1, 0, 0, 0, 100, 100, 1, 0, 3, Math.round(px(ch.size) * 0.35), 0, chAlign, Math.round(W * 0.05), Math.round(W * 0.05), Math.round(H * (chAlign <= 3 ? 0.2 : 0.06)), 1,
  ];
  const lines = [
    '[Script Info]', 'ScriptType: v4.00+', `PlayResX: ${W}`, `PlayResY: ${H}`, 'WrapStyle: 2', 'ScaledBorderAndShadow: yes', 'YCbCr Matrix: TV.709', '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: ${subStyle.join(',')}`, `Style: ${titleStyle.join(',')}`, `Style: ${chStyle.join(',')}`, '',
    '[Events]', 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];
  const ev = (layer, s, e, style, text) => lines.push(`Dialogue: ${layer},${assTime(s + offset)},${assTime(e + offset)},${style},,0,0,0,,${text}`);
  if (tt.show && title) ev(2, 0, Math.min(tt.seconds, 6), 'Title', `{\\fad(300,400)}${escapeAss(title)}`);
  if (ch.show) for (const c of chapters) if (!(tt.show && title && c.at < tt.seconds)) ev(1, c.at, c.at + ch.seconds, 'Chapter', `{\\fad(200,300)}${escapeAss(c.text)}`);
  if (sub.show) {
    // Inline colour overrides take &HBBGGRR& (no alpha).
    const hl = `${assColor(sub.highlight || '#FFD23F').replace('&H00', '&H')}&`;
    const base = `${assColor(sub.color).replace('&H00', '&H')}&`;
    for (const c of cues.flatMap((x) => splitCue(x, sub.maxChars, sub.punctuation))) {
      let text = escapeAss(c.text);
      for (const w of keywords[c.line] || []) {
        const ew = escapeAss(w);
        if (ew && text.includes(ew)) text = text.split(ew).join(`{\\c${hl}}${ew}{\\c${base}}`);
      }
      ev(0, c.start, Math.max(c.start + 0.3, c.end), 'Sub', text);
    }
  }
  return lines.join('\n') + '\n';
}

/** The same subtitles as SRT, for editors and platforms that take a subtitle file. */
export function toSrt(cues, { maxChars = 16, offset = 0 } = {}) {
  const t = (x) => {
    const ms = Math.max(0, Math.round((x + offset) * 1000));
    return `${String(Math.floor(ms / 3600000)).padStart(2, '0')}:${String(Math.floor(ms / 60000) % 60).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`;
  };
  return cues.flatMap((c) => splitCue(c, maxChars)).map((c, i) => `${i + 1}\n${t(c.start)} --> ${t(c.end)}\n${c.text}\n`).join('\n');
}
