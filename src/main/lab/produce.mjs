// Production stations of the Lab: reference images → keyframes → clips (with native sound) →
// BGM bed → edit. Every file is written under the project folder and recorded by its
// workspace-relative path, so a fork reuses what it did not change.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileP = promisify(execFile);
// ffmpeg's own explanation is at the end of stderr; the default message is just the command line.
async function run(cmd, args, opts) {
  try {
    return await execFileP(cmd, args, opts);
  } catch (e) {
    const why = String(e.stderr || '').trim().split('\n').filter(Boolean).slice(-4).join(' / ');
    throw Object.assign(new Error(`${path.basename(cmd)} failed: ${why || e.message}`), { stderr: e.stderr, cause: e });
  }
}

const SIZE = { '16:9': '1536x1024', '9:16': '1024x1536', '1:1': '1024x1024' };
const FRAME = { '16:9': [1920, 1080], '9:16': [1080, 1920], '1:1': [1080, 1080] };
const NO_TEXT = 'No subtitles, no captions, no on-screen text, no logos, no watermark.';

const byId = (list, id) => (list || []).find((x) => x.id === id);

export function keyframePrompt(plan, shot, ratio) {
  const d = plan.director;
  const chars = (shot.characters || []).map((id) => byId(d.characters, id)).filter(Boolean).map((c) => `${c.name}: ${c.look}`).join('; ');
  const set = byId(d.settings, shot.setting);
  return [
    `Opening frame of a film shot, ${ratio}. Style: ${d.style_anchor}.`,
    set ? `Setting: ${set.name} — ${set.look}.` : '',
    chars ? `Characters: ${chars}.` : '',
    `Shot: ${shot.shot_size}. ${shot.what}`,
    `Camera framing at the start of: ${shot.camera}.`,
    `Lighting: ${shot.lighting}.`,
    'Photographic, coherent anatomy, cinematic composition.',
    NO_TEXT,
  ].filter(Boolean).join('\n');
}

export function clipPrompt(plan, shot, language) {
  const d = plan.director;
  const sound = [
    shot.dialogue ? `Dialogue (${language === '中文' ? 'Mandarin Chinese' : language}, lip-synced, clearly audible): ${shot.dialogue}` : 'No dialogue.',
    shot.sfx ? `Sound effects and ambience: ${shot.sfx}.` : '',
    'No background music (music is added in the edit).',
  ].filter(Boolean).join(' ');
  return [
    `${shot.what}`,
    `Camera: ${shot.camera}. Shot size ${shot.shot_size}.`,
    `Lighting: ${shot.lighting}. Style: ${d.style_anchor}.`,
    `Sound: ${sound}`,
    'Natural motion, consistent character appearance, physically plausible.',
    NO_TEXT,
  ].join('\n');
}

export function bgmPrompt(plan, seconds, part, parts) {
  const m = plan.director.music || {};
  return [
    'Slow abstract drifting light and soft bokeh, no people, no objects, no text.',
    `Audio: instrumental background score only — ${m.brief || 'warm cinematic score'}, ${m.bpm || 90} BPM, clear steady beat.`,
    parts > 1 ? `This is part ${part} of ${parts} of one continuous piece; ${part === 1 ? 'open gently' : part === parts ? 'build to a resolved ending' : 'keep the same theme and tempo'}.` : `Arc: ${m.arc || 'gentle intro, lift in the middle, resolved ending'}.`,
    'No vocals, no singing, no sound effects, no voice-over.',
  ].join(' ');
}

/** What a generation request would make, for the confirmation line. */
export function estimate(project, what, shots, prices = {}) {
  const plan = project.plan;
  if (!plan) return { images: 0, videoSeconds: 0, cost: null };
  const list = plan.shots.filter((s) => !shots?.length || shots.includes(s.n));
  let images = 0;
  let videoSeconds = 0;
  const want = (k) => what === k || what === 'all';
  if (want('characters')) images += (plan.director.characters || []).filter((c) => !project.assets.characters[c.id]).length;
  if (want('keyframes')) images += list.filter((s) => !project.assets.keyframes[s.n]).length;
  if (want('clips')) videoSeconds += list.filter((s) => !project.assets.clips[s.n]?.file).reduce((a, s) => a + clipSeconds(s.seconds), 0);
  if (want('bgm') && !project.assets.bgm?.file) videoSeconds += bgmParts(totalSeconds(plan)).reduce((a, b) => a + b, 0);
  const cost = prices.priceImage || prices.priceVideoSecond ? Math.round((images * (prices.priceImage || 0) + videoSeconds * (prices.priceVideoSecond || 0)) * 100) / 100 : null;
  return { images, videoSeconds, cost };
}

export const clipSeconds = (s) => Math.max(4, Math.min(15, Math.ceil(Number(s) || 5)));
export const totalSeconds = (plan) => plan.shots.reduce((a, s) => a + Number(s.seconds || 0), 0);
export function bgmParts(total) {
  const parts = [];
  let left = Math.ceil(total) + 2; // a little tail for the fade-out
  while (left > 30) {
    parts.push(30);
    left -= 28; // the next part overlaps this one by a 2 s crossfade
  }
  parts.push(Math.max(8, left));
  return parts;
}

/**
 * Run a generation request. ctx: {moss, store, settings, project, save(p), emit(ev), signal}
 * what: characters | keyframes | clips | bgm | edit | all; shots: optional shot numbers.
 */
export async function produce(ctx, what, shots) {
  const { project: p } = ctx;
  if (!p.plan) throw new Error('先完成规划。');
  const list = p.plan.shots.filter((s) => !shots?.length || shots.includes(s.n));
  const want = (k) => what === k || what === 'all';
  const errors = [];
  const step = async (fn) => { try { await fn(); } catch (e) { if (ctx.signal?.aborted) throw e; errors.push(e); } };
  // Keyframes come with their references; a failed shot does not stop the rest of the film.
  if (want('characters') || want('keyframes')) await step(() => makeCharacters(ctx));
  if (want('keyframes')) await step(() => makeKeyframes(ctx, list));
  if (want('clips')) await step(() => makeClips(ctx, list));
  if (what === 'review') await step(() => pool(list.filter((s) => p.assets.clips[s.n]?.file && !p.assets.clips[s.n].qa?.score), 3, async (s) => {
    p.assets.clips[s.n].qa = await reviewClip(ctx, s, ctx.store.abs(p.assets.clips[s.n].file));
    ctx.save(p);
    ctx.emit({ stage: 'generate', item: `qa:${s.n}`, status: 'done' });
  }));
  if (want('bgm')) await step(() => makeBgm(ctx));
  if (want('edit')) await step(() => edit(ctx));
  if (errors.length) throw new Error(`${errors.length} 个步骤出错：${errors[0].message}`.slice(0, 400));
}

async function pool(items, conc, fn) {
  let i = 0;
  const errors = [];
  // Every item is attempted; the first error is reported after all of them finish.
  await Promise.all(Array.from({ length: Math.min(conc, items.length) }, async () => {
    while (i < items.length) {
      const it = items[i++];
      try { await fn(it); } catch (e) { errors.push(e); }
    }
  }));
  if (errors.length) throw errors[0];
}

async function makeCharacters(ctx) {
  const { project: p, store, settings } = ctx;
  const todo = [...(p.plan.director.characters || []).map((c) => ({ kind: 'characters', ...c })), ...(p.plan.director.settings || []).map((s) => ({ kind: 'settings', ...s }))]
    .filter((x) => !p.assets[x.kind][x.id]);
  await pool(todo, 4, async (x) => {
    const rel = store.rel(p.id, 'refs', `${x.kind === 'characters' ? 'char' : 'set'}-${x.id.replace(/[^a-z0-9_-]/gi, '')}.png`);
    ctx.emit({ stage: 'generate', item: `ref:${x.id}`, status: 'running' });
    const prompt = x.kind === 'characters'
      ? `Character reference sheet: ${x.name}. ${x.look}. Full body front view and a close-up portrait side by side, neutral light grey background, even soft light. Style: ${p.plan.director.style_anchor}. ${NO_TEXT}`
      : `Establishing reference of a location: ${x.name}. ${x.look}. Wide shot, no people. Style: ${p.plan.director.style_anchor}. ${NO_TEXT}`;
    await ctx.moss.generateImage({ prompt, model: settings.get('imageModel'), size: SIZE[p.ratio] || SIZE['16:9'], file: store.abs(rel), signal: ctx.signal });
    p.assets[x.kind][x.id] = rel;
    p.usage.images++;
    ctx.save(p);
    ctx.emit({ stage: 'generate', item: `ref:${x.id}`, status: 'done', file: rel });
  });
}

async function makeKeyframes(ctx, list) {
  const { project: p, store, settings } = ctx;
  await pool(list.filter((s) => !p.assets.keyframes[s.n]), 4, async (s) => {
    const rel = store.rel(p.id, 'keyframes', `${String(s.n).padStart(2, '0')}.png`);
    ctx.emit({ stage: 'generate', item: `kf:${s.n}`, status: 'running' });
    await ctx.moss.generateImage({ prompt: keyframePrompt(p.plan, s, p.ratio), model: settings.get('imageModel'), size: SIZE[p.ratio] || SIZE['16:9'], file: store.abs(rel), signal: ctx.signal });
    p.assets.keyframes[s.n] = rel;
    p.usage.images++;
    ctx.save(p);
    ctx.emit({ stage: 'generate', item: `kf:${s.n}`, status: 'done', file: rel });
  });
}

async function makeClips(ctx, list) {
  const { project: p, store, settings } = ctx;
  await pool(list.filter((s) => !p.assets.clips[s.n]?.file), 4, async (s) => {
    const rel = store.rel(p.id, 'clips', `${String(s.n).padStart(2, '0')}.mp4`);
    const kf = p.assets.keyframes[s.n];
    const assets = kf ? [{ role: 'first_frame', url: `data:image/png;base64,${fs.readFileSync(store.abs(kf)).toString('base64')}` }] : undefined;
    p.assets.clips[s.n] = { status: 'running', prompt: clipPrompt(p.plan, s, p.language) };
    ctx.save(p);
    ctx.emit({ stage: 'generate', item: `clip:${s.n}`, status: 'running' });
    const gen = (withFrame) => ctx.moss.generateVideo({
      prompt: p.assets.clips[s.n].prompt, model: settings.get('videoModel'), duration: clipSeconds(s.seconds), resolution: settings.get('videoResolution'), ratio: p.ratio,
      assets: withFrame ? assets : undefined, generateAudio: true, file: store.abs(rel), signal: ctx.signal,
      onTask: (id) => { p.assets.clips[s.n].task = id; ctx.save(p); },
      onStatus: (st) => ctx.emit({ stage: 'generate', item: `clip:${s.n}`, status: 'running', note: st }),
    });
    try {
      let r;
      try {
        r = await gen(!!assets);
      } catch (e) {
        // The video model may refuse a first frame (e.g. a photoreal face). Fall back to text only
        // and say so on the shot, instead of losing it.
        if (!assets || !/upstream_status":4\d\d|HTTP 400/.test(String(e.message))) throw e;
        ctx.emit({ stage: 'generate', item: `clip:${s.n}`, status: 'running', note: 'first frame refused, text only' });
        r = await gen(false);
        p.assets.clips[s.n].fallback = 'text_only';
      }
      p.assets.clips[s.n] = { ...p.assets.clips[s.n], status: 'done', file: rel, task: r.taskId };
      p.usage.videoSeconds += clipSeconds(s.seconds);
      ctx.save(p);
      try { p.assets.clips[s.n].qa = await reviewClip(ctx, s, store.abs(rel)); } catch (e) { p.assets.clips[s.n].qa = { error: String(e.message).slice(0, 200) }; }
      ctx.emit({ stage: 'generate', item: `clip:${s.n}`, status: 'done', file: rel });
    } catch (e) {
      p.assets.clips[s.n] = { ...p.assets.clips[s.n], status: 'failed', error: String(e.message).slice(0, 300) };
      ctx.emit({ stage: 'generate', item: `clip:${s.n}`, status: 'failed', error: e.message });
      throw e;
    } finally {
      ctx.save(p);
    }
  });
}

async function makeBgm(ctx) {
  const { project: p, store, settings } = ctx;
  if (p.assets.bgm?.file) return;
  const parts = bgmParts(totalSeconds(p.plan));
  ctx.emit({ stage: 'generate', item: 'bgm', status: 'running' });
  const files = [];
  await pool(parts.map((sec, i) => ({ sec, i })), 3, async ({ sec, i }) => {
    const rel = store.rel(p.id, 'bgm', `part${i + 1}.mp4`);
    if (!fs.existsSync(store.abs(rel))) {
      await ctx.moss.generateVideo({ prompt: bgmPrompt(p.plan, sec, i + 1, parts.length), model: settings.get('videoModel'), duration: sec, resolution: '480p', ratio: '16:9', generateAudio: true, file: store.abs(rel), signal: ctx.signal });
      p.usage.videoSeconds += sec;
    }
    files[i] = store.abs(rel);
  });
  const out = store.rel(p.id, 'bgm', 'bgm.m4a');
  const ff = ctx.ffmpeg;
  if (files.length === 1) await run(ff, ['-v', 'error', '-y', '-i', files[0], '-vn', '-c:a', 'aac', '-b:a', '192k', store.abs(out)]);
  else {
    const inputs = files.flatMap((f) => ['-i', f]);
    let chain = '[0:a]anull[a0]';
    for (let i = 1; i < files.length; i++) chain += `;[a${i - 1}][${i}:a]acrossfade=d=2:c1=tri:c2=tri[a${i}]`;
    await run(ff, ['-v', 'error', '-y', ...inputs, '-filter_complex', chain, '-map', `[a${files.length - 1}]`, '-c:a', 'aac', '-b:a', '192k', store.abs(out)]);
  }
  p.assets.bgm = { file: out, parts: parts.length, status: 'done' };
  ctx.save(p);
  ctx.emit({ stage: 'generate', item: 'bgm', status: 'done', file: out });
}

async function hasAudio(ffmpeg, file) {
  try {
    await run(ffmpeg, ['-v', 'error', '-i', file, '-map', '0:a:0', '-t', '0.1', '-f', 'null', '-']);
    return true;
  } catch { return false; }
}

/**
 * The edit: normalise every clip to the frame, trim to its planned length, join with the planned
 * transitions, then mix the clips' own sound (dialogue, SFX) over the BGM, ducking the BGM under
 * speech, and normalise loudness. Writes final.mp4 and timeline.json.
 */
export async function edit(ctx) {
  try {
    return await editInner(ctx);
  } catch (e) {
    ctx.emit({ stage: 'edit', status: 'failed', error: e.message });
    throw e;
  }
}

async function editInner(ctx) {
  const { project: p, store } = ctx;
  const ff = ctx.ffmpeg;
  const shots = p.plan.shots.filter((s) => p.assets.clips[s.n]?.file);
  if (!shots.length) throw new Error('还没有生成好的镜头。');
  ctx.emit({ stage: 'edit', status: 'running' });
  const [W, H] = FRAME[p.ratio] || FRAME['16:9'];
  const tmp = store.abs(store.rel(p.id, 'edit'));
  fs.mkdirSync(tmp, { recursive: true });
  const segs = [];
  for (const s of shots) {
    const src = store.abs(p.assets.clips[s.n].file);
    const dst = path.join(tmp, `seg${String(s.n).padStart(2, '0')}.mp4`);
    const dur = Number(s.seconds);
    const audio = await hasAudio(ff, src);
    const args = ['-v', 'error', '-y', '-i', src];
    if (!audio) args.push('-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo');
    args.push('-t', String(dur), '-vf', `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},fps=30,format=yuv420p`, '-map', '0:v:0', '-map', audio ? '0:a:0' : '1:a:0',
      '-af', 'aresample=48000,apad', '-ac', '2', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-c:a', 'aac', '-b:a', '192k', '-shortest', dst);
    await run(ff, args);
    segs.push({ file: dst, dur, shot: s });
  }
  // Join: cuts with concat, dissolves/fades with xfade + acrossfade (0.5 s). Every segment is put
  // on one time base first: concat outputs AV_TIME_BASE while an mp4 stream keeps its own, and
  // xfade refuses inputs whose time bases differ (a cut followed by a dissolve failed that way).
  const X = 0.5;
  const inputs = segs.flatMap((s) => ['-i', s.file]);
  let f = segs.map((_, i) => `[${i}:v]settb=AVTB,setpts=PTS-STARTPTS[sv${i}];[${i}:a]asetpts=PTS-STARTPTS[sa${i}];`).join('');
  let v = '[sv0]';
  let a = '[sa0]';
  let t = segs[0].dur;
  const spans = [{ n: segs[0].shot.n, start: 0, end: segs[0].dur }];
  for (let i = 1; i < segs.length; i++) {
    const tr = segs[i].shot.transition;
    const soft = tr === 'dissolve' || tr === 'fade';
    if (soft) {
      f += `${v}[sv${i}]xfade=transition=${tr === 'fade' ? 'fadeblack' : 'fade'}:duration=${X}:offset=${(t - X).toFixed(3)}[v${i}];${a}[sa${i}]acrossfade=d=${X}[a${i}];`;
      spans.push({ n: segs[i].shot.n, start: t - X, end: t - X + segs[i].dur });
      t += segs[i].dur - X;
    } else {
      f += `${v}${a}[sv${i}][sa${i}]concat=n=2:v=1:a=1[v${i}][a${i}];`;
      spans.push({ n: segs[i].shot.n, start: t, end: t + segs[i].dur });
      t += segs[i].dur;
    }
    v = `[v${i}]`;
    a = `[a${i}]`;
  }
  const total = t;
  const bgm = p.assets.bgm?.file && fs.existsSync(store.abs(p.assets.bgm.file)) ? store.abs(p.assets.bgm.file) : null;
  const n = segs.length;
  if (bgm) {
    // BGM: trimmed to the cut, faded in/out, ducked under the clips' own sound (speech, SFX).
    f += `[${n}:a]atrim=0:${total.toFixed(3)},asetpts=N/SR/TB,afade=t=in:d=1.5,afade=t=out:st=${Math.max(0, total - 2.5).toFixed(3)}:d=2.5,volume=0.55[bg];`;
    f += `${a}asplit=2[fx][key];[bg][key]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=400[duck];`;
    f += `[fx][duck]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11[mix]`;
  } else {
    f += `${a}loudnorm=I=-16:TP=-1.5:LRA=11[mix]`;
  }
  const finalRel = store.rel(p.id, `final-v${p.version || 1}.mp4`);
  await run(ff, ['-v', 'error', '-y', ...inputs, ...(bgm ? ['-i', bgm] : []), '-filter_complex', f.replace(/;$/, ''), '-map', v, '-map', '[mix]',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', store.abs(finalRel)], { maxBuffer: 1 << 24 });
  const timeline = {
    total,
    shots: spans,
    dialogue: spans.filter((s) => p.plan.shots.find((x) => x.n === s.n)?.dialogue).map((s) => ({ n: s.n, start: s.start, end: s.end })),
    sfx: spans.filter((s) => p.plan.shots.find((x) => x.n === s.n)?.sfx).map((s) => ({ n: s.n, start: s.start, end: s.end })),
    bgm: bgm ? [{ start: 0, end: total }] : [],
  };
  p.assets.final = { file: finalRel, timeline, at: new Date().toISOString(), missing: p.plan.shots.filter((s) => !p.assets.clips[s.n]?.file).map((s) => s.n) };
  ctx.save(p);
  ctx.emit({ stage: 'edit', status: 'done', file: finalRel });
}

/**
 * Check a generated clip against its plan by looking at a middle frame and listening to the
 * audio. Cheap (a flash model) and advisory: the result is shown on the shot and given to the
 * agent, which decides whether to propose a redo.
 */
export async function reviewClip(ctx, shot, file) {
  const model = ctx.settings.get('listenModel');
  if (!model) return null;
  const dir = path.dirname(file);
  const base = path.join(dir, `qa-${String(shot.n).padStart(2, '0')}`);
  const mid = Math.max(0.5, Number(shot.seconds || 4) / 2);
  await run(ctx.ffmpeg, ['-v', 'error', '-y', '-ss', String(mid), '-i', file, '-frames:v', '1', '-vf', 'scale=640:-2', `${base}.jpg`]);
  let audio = null;
  try {
    await run(ctx.ffmpeg, ['-v', 'error', '-y', '-i', file, '-vn', '-ac', '1', '-ar', '16000', '-t', '15', `${base}.wav`]);
    audio = fs.readFileSync(`${base}.wav`).toString('base64');
  } catch {}
  const plan = `画面：${shot.what}\n景别：${shot.shot_size}\n运镜：${shot.camera}\n光：${shot.lighting}\n对白：${shot.dialogue || '（无）'}\n音效：${shot.sfx || '（无）'}\n这一镜不应有背景音乐。`;
  const { json } = await ctx.moss.chatJSON({
    model,
    maxTokens: 3000,
    system: '你是视频生成的质检员。对照这一镜的规划，看画面中间帧、听音频，判断生成结果是否符合。只依据你看到和听到的。用中文。',
    user: `${plan}\n\n回复 JSON：{"score":1-5,"picture_ok":true/false,"dialogue_heard":"听到的台词原文，没有则空","dialogue_ok":true/false,"sfx_ok":true/false,"music_present":true/false,"issues":["最多三条具体问题"],"fix":"一句话改进建议，没有则空"}`,
    images: [fs.readFileSync(`${base}.jpg`).toString('base64')],
    audio,
    signal: ctx.signal,
  });
  return { score: Number(json.score) || null, picture_ok: !!json.picture_ok, dialogue_heard: String(json.dialogue_heard || ''), dialogue_ok: json.dialogue_ok !== false, sfx_ok: json.sfx_ok !== false, music_present: !!json.music_present, issues: (json.issues || []).slice(0, 3).map(String), fix: String(json.fix || ''), model };
}
