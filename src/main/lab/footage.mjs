// The user's own footage: videos they shot, used as material in the film (a reference video, by
// contrast, only lends its style). Files stay where they are; the project keeps their paths, a few
// frames, and what a vision model saw in them, so the director can plan shots cut from them.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileP = promisify(execFile);
export const VIDEO_EXT = /\.(mp4|mov|m4v|webm|mkv|avi|mts|m2ts|3gp)$/i;
const FRAMES = 6;

/** Video files under a folder (a few levels deep, hidden files skipped), sorted by path. */
export function listVideos(dir, { max = 300, depth = 4 } = {}) {
  const out = [];
  const walk = (d, left) => {
    let names = [];
    try { names = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of names) {
      if (out.length >= max || e.name.startsWith('.')) continue;
      const f = path.join(d, e.name);
      if (e.isDirectory()) { if (left > 0) walk(f, left - 1); } else if (VIDEO_EXT.test(e.name)) out.push(f);
    }
  };
  walk(dir, depth);
  return out.sort();
}

/** Parse what `ffmpeg -i` says about a file: length, picture size as displayed, frame rate, sound, when it was shot. */
export function parseProbe(err) {
  const dm = err.match(/Duration:\s*(\d+):(\d+):([\d.]+)/);
  const duration = dm ? Number(dm[1]) * 3600 + Number(dm[2]) * 60 + Number(dm[3]) : 0;
  const vm = err.match(/Stream #\d+:\d+[^\n]*Video:[^\n]*?(\d{2,5})x(\d{2,5})/);
  let w = vm ? Number(vm[1]) : 0;
  let h = vm ? Number(vm[2]) : 0;
  // Phones store portrait video as landscape plus a rotation.
  const rot = err.match(/rotation of (-?[\d.]+) degrees/) || err.match(/\brotate\s*:\s*(-?\d+)/);
  if (rot && Math.abs(Math.round(Number(rot[1]))) % 180 === 90) [w, h] = [h, w];
  const fm = err.match(/([\d.]+) fps/);
  const cm = err.match(/creation_time\s*:\s*(\S+)/);
  return { duration, w, h, fps: fm ? Number(fm[1]) : 0, audio: /Stream #\d+:\d+[^\n]*Audio:/.test(err), shotAt: cm ? cm[1] : null };
}

export async function probe(ffmpeg, file) {
  let err = '';
  try { err = (await execFileP(ffmpeg, ['-hide_banner', '-i', file], { maxBuffer: 1 << 22 })).stderr; } catch (e) { err = String(e.stderr || ''); }
  const info = parseProbe(err);
  if (!info.duration || !info.w) throw new Error(`读不了这个视频：${path.basename(file)}`);
  return info;
}

/** Most common orientation among the clips, as a frame ratio. */
export function ratioFor(items) {
  let tall = 0;
  let wide = 0;
  for (const x of items) { if (x.h > x.w * 1.1) tall += x.duration || 1; else if (x.w > x.h * 1.1) wide += x.duration || 1; }
  return tall > wide ? '9:16' : wide ? '16:9' : '1:1';
}

/** Evenly spread sample times inside a clip. */
export const sampleTimes = (duration, k = FRAMES) => Array.from({ length: k }, (_, i) => Math.round(((i + 0.5) / k) * duration * 10) / 10);

/** Loudness of the sound track: whether there is sound worth keeping (speech, ambience) and how loud. */
async function loudness(ffmpeg, file) {
  try {
    const r = await execFileP(ffmpeg, ['-hide_banner', '-i', file, '-vn', '-t', '120', '-af', 'volumedetect', '-f', 'null', '-'], { maxBuffer: 1 << 22 });
    const m = r.stderr.match(/mean_volume:\s*(-?[\d.]+) dB/);
    return m ? Number(m[1]) : null;
  } catch { return null; }
}

/** Frames (and a short stretch of sound) written next to the project; returns their paths. */
export async function sample(ffmpeg, file, info, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const times = sampleTimes(info.duration, info.duration < 4 ? 3 : FRAMES);
  const frames = [];
  for (const [i, t] of times.entries()) {
    const out = path.join(dir, `f${i + 1}.jpg`);
    try {
      await execFileP(ffmpeg, ['-v', 'error', '-y', '-ss', String(t), '-i', file, '-frames:v', '1', '-vf', "scale='if(gt(iw,ih),512,-2)':'if(gt(iw,ih),-2,512)'", '-q:v', '4', out]);
      if (fs.existsSync(out)) frames.push({ t, file: out });
    } catch {}
  }
  let wav = null;
  if (info.audio) {
    const out = path.join(dir, 'sound.wav');
    const from = Math.max(0, info.duration / 2 - 10);
    try { await execFileP(ffmpeg, ['-v', 'error', '-y', '-ss', String(from), '-i', file, '-vn', '-ac', '1', '-ar', '16000', '-t', '20', out]); wav = out; } catch {}
  }
  return { frames, wav, meanDb: info.audio ? await loudness(ffmpeg, file) : null };
}

/** Vision models to try, best first: the listening model (it can also hear), then others a key has. */
export function visionModels(settings, available = []) {
  const want = [settings.get('listenModel'), 'gemini-3.8-flash', 'gemini-4-neon', 'gemini-4-hydrogen', 'gemini-4-carbon', 'gemini-3.1-pro-preview', 'claude-opus-5-5', 'claude-sonnet-5-5', 'gpt-6.1-sol'].filter(Boolean);
  const have = new Set(available);
  const list = [...new Set(want)].filter((m) => !have.size || have.has(m));
  return list.length ? list : [...new Set(want)];
}
const hears = (m) => /gemini|gpt-.*(audio|live)/i.test(m);

const SYSTEM = '你在帮用户整理他自己拍的视频素材，好让导演挑镜头剪片。只写看到和听到的，具体、可观察；不要猜人名。用中文。';

/**
 * Ask a vision model what is in the clip. Tries each model in turn when one is unavailable.
 * Returns {summary, place, time_of_day, people, mood, moments:[{t, what, score}], speech, speech_text, tags, model}.
 */
export async function describe({ moss, models, name, info, frames, wav, meanDb, signal }) {
  const imgs = frames.map((f) => fs.readFileSync(f.file).toString('base64'));
  const at = frames.map((f, i) => `第 ${i + 1} 张：${f.t}s`).join('；');
  let lastErr = null;
  for (const model of models) {
    const audio = wav && hears(model) ? fs.readFileSync(wav).toString('base64') : null;
    const sound = !info.audio ? '这段没有声音。' : audio ? `附了中间 20 秒的声音（平均音量 ${meanDb ?? '?'} dB）。` : `有声音，平均音量 ${meanDb ?? '?'} dB（听不到内容，只能按画面判断有没有人在说话）。`;
    const user = `素材「${name}」，${info.duration.toFixed(1)} 秒，${info.w}×${info.h}${info.shotAt ? `，拍摄于 ${info.shotAt}` : ''}。下面 ${imgs.length} 张图按时间排列（${at}）。${sound}

回复 JSON：{"summary":"一句话：拍了什么","place":"地点/场景（能认出的地标照写，如埃菲尔铁塔）","time_of_day":"清晨/白天/黄昏/夜晚/室内","people":"画面里的人：几个人、在做什么，没有则空","mood":"氛围","moments":[{"t":秒数,"what":"这一刻的画面","score":1-5（作为镜头的可用度：稳定、清楚、有看点）}],"speech":true/false（有人对着镜头或彼此说话）,"speech_text":"听到的话（听不到则空）","tags":["3-6 个关键词"]}
moments 用上面图片的时间点，挑最值得用的 2-5 个。`;
    try {
      const { json } = await moss.chatJSON({ model, system: SYSTEM, user, images: imgs, audio, maxTokens: 2000, signal });
      return {
        summary: String(json.summary || ''), place: String(json.place || ''), time_of_day: String(json.time_of_day || ''), people: String(json.people || ''), mood: String(json.mood || ''),
        moments: (Array.isArray(json.moments) ? json.moments : []).map((m) => ({ t: Math.max(0, Math.min(info.duration, Number(m.t) || 0)), what: String(m.what || ''), score: Math.max(1, Math.min(5, Number(m.score) || 3)) })).slice(0, 6),
        speech: !!json.speech, speech_text: String(json.speech_text || '').slice(0, 300), tags: (Array.isArray(json.tags) ? json.tags : []).map(String).slice(0, 6), model,
      };
    } catch (e) {
      if (signal?.aborted) throw e;
      lastErr = e;
    }
  }
  throw lastErr || new Error('没有能看图的模型');
}

const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

/** The footage as the planner reads it. */
export function footageText(footage) {
  const ok = (footage || []).filter((f) => f.duration);
  if (!ok.length) return '';
  const lines = ok.map((f) => {
    const d = f.desc;
    const head = `- [${f.id}] ${f.name} · ${f.duration.toFixed(1)}s · ${f.h > f.w ? '竖' : '横'}${f.shotAt ? ` · ${f.shotAt.slice(0, 16).replace('T', ' ')}` : ''}${f.audio ? (d?.speech ? ' · 有人说话' : ' · 有现场声') : ' · 无声'}`;
    if (!d) return `${head}\n  （还没看过内容）`;
    return `${head}\n  ${d.summary}｜${[d.place, d.time_of_day, d.people, d.mood].filter(Boolean).join('｜')}${d.speech_text ? `｜说：「${d.speech_text}」` : ''}\n  好用的时刻：${d.moments.map((m) => `${m.t}s ${m.what}（${m.score}）`).join('；') || '—'}`;
  });
  const total = ok.reduce((a, f) => a + f.duration, 0);
  return `共 ${ok.length} 段，${mmss(total)}。\n${lines.join('\n')}`;
}

export const FOOTAGE_RULES = `这是一条用用户自己拍的素材剪的片子：
- 以素材为主。每一镜尽量从素材里截一段：source.footage 写素材 id，source.start / source.end 写截取的起止秒（在素材时长之内，围绕上面「好用的时刻」取，长度 = seconds）。同一段素材可以截多次，但不要重复用同一段画面。
- 只在素材缺的地方才生成（开场氛围、段落之间的空镜、结尾），这时 source.footage 留空，按平常的生成镜头写；生成的镜头要和素材的地点、时间、色调接得上。
- 素材镜头的 what 写素材里真实的画面，不要编；characters 和 state 可以留空；dialogue 写素材里原本说的话（没有就空），sfx 写保留的现场声；运镜写素材里本来的运动。
- 顺序按故事走（常见：到达 → 探索 → 高潮 → 回味），也可以按拍摄时间；转场按节奏选。
- 目标时长按需求来；素材总长不够时就少截几镜，不要硬凑。`;

/** Cut one stretch of a source clip into a shot file (re-encoded, keeping its own sound). */
export async function cutShot(ffmpeg, src, start, dur, dst) {
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  const info = await probe(ffmpeg, src);
  const s = Math.max(0, Math.min(start, Math.max(0, info.duration - 0.5)));
  const d = Math.max(0.5, Math.min(dur, info.duration - s));
  const args = ['-v', 'error', '-y', '-ss', String(s), '-i', src];
  if (!info.audio) args.push('-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo');
  args.push('-t', String(d), '-map', '0:v:0', '-map', info.audio ? '0:a:0' : '1:a:0',
    '-vf', "scale='if(gt(iw,ih),min(1920,iw),-2)':'if(gt(iw,ih),-2,min(1920,ih))',setsar=1,format=yuv420p", '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-c:a', 'aac', '-b:a', '192k', '-ac', '2', '-ar', '48000', '-shortest', dst);
  await execFileP(ffmpeg, args, { maxBuffer: 1 << 22 });
  return { start: s, dur: d };
}

/** A still from the source at a time, as a shot's poster. */
export async function grabFrame(ffmpeg, src, t, dst) {
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  await execFileP(ffmpeg, ['-v', 'error', '-y', '-ss', String(Math.max(0, t)), '-i', src, '-frames:v', '1', '-vf', "scale='if(gt(iw,ih),1536,-2)':'if(gt(iw,ih),-2,1536)'", dst]);
  return dst;
}

/** Keep a planned source inside its clip; the shot's length follows the stretch. */
export function clampSource(shot, footage) {
  const f = (footage || []).find((x) => x.id === shot.source?.footage);
  if (!f) return { ...shot, source: { footage: '', start: 0, end: 0 } };
  let start = Math.max(0, Math.min(Number(shot.source.start) || 0, Math.max(0, f.duration - 1)));
  let end = Number(shot.source.end) || start + Number(shot.seconds || 4);
  end = Math.min(f.duration, Math.max(start + 1, end));
  if (end - start > 15) end = start + 15;
  start = Math.round(start * 10) / 10;
  end = Math.round(end * 10) / 10;
  return { ...shot, seconds: Math.max(1, Math.round((end - start) * 10) / 10), source: { footage: f.id, start, end } };
}

export const isFootageShot = (p, s) => !!(s?.source?.footage && (p.footage || []).some((f) => f.id === s.source.footage));
