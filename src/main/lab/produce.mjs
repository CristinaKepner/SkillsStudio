// Production stations of the Lab: reference images → keyframes → clips (with native sound) →
// BGM bed → edit. Every file is written under the project folder and recorded by its
// workspace-relative path, so a fork reuses what it did not change.
import fs from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { renderRemotionShot, compositeMotionOverlay } from './remotion.mjs';
import { produceSoundtrack } from './soundtrack.mjs';
import { overlayPending } from './overlay.mjs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { planCuts, exposureFix, levelFix } from './cutplan.mjs';
import { beatsOf } from './beats.mjs';
import { isFootageShot, cutShot, grabFrame } from './footage.mjs';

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

/** A character's fixed description: identity (never changes) and default wardrobe. */
export function characterLine(c) {
  if (!c) return '';
  const parts = [c.identity, c.wardrobe].filter(Boolean);
  return `${c.name}: ${parts.length ? parts.join('; ') : c.look || ''}`;
}

/** Who is in the shot, as they must look in it: fixed identity plus this shot's state. */
export function castLines(plan, shot) {
  const d = plan.director;
  return (shot.characters || []).map((id) => {
    const c = byId(d.characters, id);
    if (!c) return '';
    const st = (shot.state || []).find((x) => x.id === id) || {};
    const now = [st.wardrobe && st.wardrobe !== c.wardrobe ? `wearing ${st.wardrobe}` : '', st.holding ? `holding ${st.holding}` : '', st.emotion ? `${st.emotion}` : '', st.action || ''].filter(Boolean).join(', ');
    return `${c.name} — ${[c.identity, st.wardrobe || c.wardrobe].filter(Boolean).join('; ') || c.look}${now ? ` (${now})` : ''}`;
  }).filter(Boolean);
}

const baseStyle = director => director.base_style || 'Natural cinematic photography';

export function keyframePrompt(plan, shot, ratio, refNames = []) {
  const d = plan.director;
  const chars = castLines(plan, shot);
  const set = byId(d.settings, shot.setting);
  return [
    `Opening frame of a film shot, ${ratio}. Style: ${baseStyle(d)}.`,
    refNames.length ? `Reference images, in order: ${refNames.join('; ')}. Every character must be the same person as in their reference image: same face, age, hair, build and wardrobe (unless this shot changes the wardrobe below). Keep the setting's look from its reference.` : '',
    set ? `Setting: ${set.name} — ${set.look}.` : '',
    chars.length ? `Characters in this shot: ${chars.join(' | ')}.` : '',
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
  const chars = castLines(plan, shot);
  // The place, spelled out: when the video model refuses the first frame, this is all that keeps the
  // room the same from shot to shot.
  const place = (d.settings || []).find((x) => x.id === shot.setting);
  return [
    `${shot.what}`,
    place?.look ? `Setting (the same place in every shot): ${place.name ? `${place.name} — ` : ''}${place.look}.` : '',
    chars.length ? `Characters (keep exactly as described, same people as in the first frame): ${chars.join(' | ')}.` : '',
    `Camera: ${shot.camera}. Shot size ${shot.shot_size}.`,
    `Lighting: ${shot.lighting}. Style: ${baseStyle(d)}.`,
    `Sound: ${sound}`,
    'Natural motion, consistent character appearance, physically plausible.',
    NO_TEXT,
  ].filter(Boolean).join('\n');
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

export function route(project, shot) {
  if (isFootageShot(project, shot)) return 'footage';
  return project.plan.director?.forbidVideoModel || shot.executor === 'remotion' ? 'remotion' : 'video';
}

// Older generated references and first frames may already contain the combined animation style.
function baseInput(file) {
  return file && !/(?:^|\/)(?:keyframes\/\d+\.png|refs\/(?:char|set)-[^/]+\.png)$/i.test(file) ? file : undefined;
}

export function musicJob(project, what) {
  if (what === 'soundtrack') return 'soundtrack';
  if (what !== 'all' && what !== 'bgm') return null;
  if (project.musicMode === 'code2anything') return 'soundtrack';
  if (project.plan.director?.forbidVideoModel) return null;
  if (what === 'bgm') return 'bgm';
  const routes = project.plan.shots.map(s => route(project, s));
  return !routes.includes('remotion') || routes.includes('video') ? 'bgm' : null;
}

export function estimate(project, what, shots, prices = {}) {
  const plan = project.plan;
  if (!plan) return { images: 0, videoSeconds: 0, cost: null };
  const music = musicJob(project, what);
  const score = music === 'soundtrack' ? { soundtrack: true,
    autoDownloadSounds: process.env.SKILLSSTUDIO_AUDIO_DOWNLOAD !== '0',
    uploadPreview: !!process.env.SKILLSSTUDIO_AUDIO_REVIEW_URL, textToSfx: process.env.SKILLSSTUDIO_ALLOW_SFX === '1' && !!process.env.ELEVENLABS_API_KEY } : {};
  if (score.soundtrack && what !== 'all') return { images: 0, videoSeconds: 0, cost: null, ...score };
  // Shots cut from the user's own footage cost nothing.
  const list = plan.shots.filter((s) => (!shots?.length || shots.includes(s.n)) && route(project, s) === 'video');
  let images = 0;
  let videoSeconds = 0;
  const want = (k) => what === k || what === 'all';
  if (want('characters') || want('keyframes')) images += needRefs(project).length;
  if (want('keyframes')) images += list.filter((s) => !baseInput(project.assets.keyframes[s.n])).length;
  if (want('clips')) videoSeconds += list.filter((s) => !project.assets.clips[s.n]?.file).reduce((a, s) => a + clipSeconds(s.seconds), 0);
  if (music === 'bgm' && !project.assets.bgm?.file) videoSeconds += bgmParts(totalSeconds(plan)).reduce((a, b) => a + b, 0);
  const cost = prices.priceImage || prices.priceVideoSecond ? Math.round((images * (prices.priceImage || 0) + videoSeconds * (prices.priceVideoSecond || 0)) * 100) / 100 : null;
  const motionShots = want('clips') ? plan.shots.filter(s => (!shots?.length || shots.includes(s.n)) && ((route(project, s) === 'remotion' && (!project.assets.clips[s.n]?.file || project.assets.clips[s.n].stale)) || overlayPending(s, project.assets.clips[s.n]))).length : 0;
  return { images, videoSeconds, cost, ...score, ...(motionShots ? { motionShots } : {}) };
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
  const music = musicJob(p, what);
  if (music === 'soundtrack' && what !== 'all') {
    if (p.musicMode === 'code2anything' && (p.assets.final?.timeline?.bgmFile || (what === 'bgm' && !p.assets.final?.file))) {
      return scoreNewCut(ctx);
    }
    return produceSoundtrack(ctx);
  }
  const list = p.plan.shots.filter((s) => !shots?.length || shots.includes(s.n));
  const want = (k) => what === k || what === 'all';
  const errors = [];
  const step = async (fn) => { try { await fn(); } catch (e) { if (ctx.signal?.aborted) throw e; errors.push(e); } };
  // Shots from the user's footage: cut and given a poster, locally, whatever was asked for.
  if (want('footage') || want('keyframes') || want('clips') || want('edit')) await step(() => makeFootageShots(ctx, what === 'footage' || what === 'edit' ? p.plan.shots : list));
  if (what === 'footage') { if (errors.length) throw new Error(`${errors.length} 个步骤出错：${errors[0].message}`.slice(0, 400)); return; }
  // Keyframes come with their references; a failed shot does not stop the rest of the film.
  if (want('characters') || want('keyframes')) await step(() => makeCharacters(ctx));
  const modelShots = list.filter(s => route(p, s) === 'video');
  if (want('keyframes')) await step(() => makeKeyframes(ctx, modelShots));
  if (want('clips')) {
    await step(() => makeClips(ctx, modelShots));
    for (const shot of list.filter(s => route(p, s) === 'remotion' && (!p.assets.clips[s.n]?.file || p.assets.clips[s.n].stale))) {
      await step(async () => {
        const event = { stage: 'generate', item: `clip:${shot.n}` };
        ctx.emit({ ...event, status: 'running', note: 'Remotion' });
        try {
          if (ctx.motionReady && !(await ctx.motionReady())) throw Error('本地动画环境不可用，请检查 Codex CLI、本机 Remotion 渲染器和 Chrome 或 Edge。');
          const clip = await (ctx.renderMotion || renderRemotionShot)(ctx, shot);
          ctx.signal?.throwIfAborted();
          if (ctx.motionIsCurrent && !ctx.motionIsCurrent(shot)) throw Error('分镜已修改，本次渲染不再使用。');
          p.assets.clips[shot.n] = clip;
          p.assets.final = null;
          ctx.save(p);
          ctx.emit({ ...event, status: 'done', file: p.assets.clips[shot.n].file });
        } catch (err) {
          ctx.emit({ ...event, status: 'failed', error: err.message });
          throw err;
        }
      });
    }
    for (const shot of list.filter(s => overlayPending(s, p.assets.clips[s.n]))) {
      await step(async () => {
        const event = { stage: 'generate', item: `clip:${shot.n}` };
        ctx.emit({ ...event, status: 'running', note: 'Remotion overlay + FFmpeg' });
        try {
          const base = p.assets.clips[shot.n];
          if (!base?.file || base.stale) throw Error(`第 ${shot.n} 镜需要先生成有效底片。`);
          if (ctx.motionReady && !(await ctx.motionReady())) throw Error('本地动画环境不可用，请检查 Codex CLI 和 Remotion 渲染器。');
          const clip = await compositeMotionOverlay(ctx, shot, base);
          ctx.signal?.throwIfAborted();
          if (ctx.motionIsCurrent && !ctx.motionIsCurrent(shot)) throw Error('分镜已修改，本次叠加不再使用。');
          p.assets.clips[shot.n] = clip;
          p.assets.final = null;
          ctx.save(p);
          ctx.emit({ ...event, status: 'done', file: clip.file });
        } catch (err) {
          if (p.assets.clips[shot.n]?.file && !ctx.signal?.aborted && (!ctx.motionIsCurrent || ctx.motionIsCurrent(shot))) {
            p.assets.clips[shot.n].overlayError = { spec: structuredClone(shot.overlay), message: err.message };
            ctx.save(p);
          }
          ctx.emit({ ...event, status: 'failed', error: err.message });
          throw err;
        }
      });
    }
  }
  if (what === 'review') await step(() => pool(list.filter((s) => p.assets.clips[s.n]?.file && !p.assets.clips[s.n].qa?.score && route(p, s) === 'video'), 3, async (s) => {
    p.assets.clips[s.n].qa = await reviewClip(ctx, s, ctx.store.abs(p.assets.clips[s.n].file));
    ctx.save(p);
    ctx.emit({ stage: 'generate', item: `qa:${s.n}`, status: 'done' });
  }));
  if (what === 'bgm' && p.plan.director?.forbidVideoModel) throw Error('项目已禁用视频模型，不能生成 BGM。');
  if (music === 'bgm') await step(() => makeBgm(ctx));
  if (music === 'soundtrack') {
    if (!errors.length) await step(() => scoreNewCut(ctx));
  } else if (want('edit') && !(errors.length && list.some(s => route(p, s) === 'remotion'))) await step(() => edit(ctx));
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

/** A reference image as a small JPEG data URI (cached next to it), for image models that take references. */
async function refUri(ctx, rel) {
  const src = ctx.store.abs(rel);
  const small = `${src}.ref.jpg`;
  try {
    if (!fs.existsSync(small) || fs.statSync(small).mtimeMs < fs.statSync(src).mtimeMs) await run(ctx.ffmpeg, ['-v', 'error', '-y', '-i', src, '-vf', "scale='min(1024,iw)':-2", '-q:v', '3', small]);
    return `data:image/jpeg;base64,${fs.readFileSync(small).toString('base64')}`;
  } catch {
    return `data:image/png;base64,${fs.readFileSync(src).toString('base64')}`;
  }
}

/** Reference sheets still to draw: characters and settings that appear in a generated shot. */
function needRefs(p) {
  const gen = p.plan.shots.filter(s => route(p, s) === 'video');
  const selective = (p.footage || []).length > 0 || gen.length < p.plan.shots.length;
  const usedC = new Set(gen.flatMap((s) => s.characters || []));
  const usedS = new Set(gen.map((s) => s.setting));
  return [...(p.plan.director.characters || []).map((c) => ({ kind: 'characters', ...c })), ...(p.plan.director.settings || []).map((s) => ({ kind: 'settings', ...s }))]
    .filter((x) => !baseInput(p.assets[x.kind]?.[x.id]) && !p.locks?.[x.kind]?.[x.id])
    .filter((x) => !selective || (x.kind === 'characters' ? usedC.has(x.id) : usedS.has(x.id)));
}

async function makeFootageShots(ctx, list) {
  const { project: p, store } = ctx;
  const todo = list.filter((s) => isFootageShot(p, s) && (!p.assets.clips[s.n]?.file || !p.assets.keyframes[s.n]));
  await pool(todo, 2, async (s) => {
    const f = p.footage.find((x) => x.id === s.source.footage);
    if (!fs.existsSync(f.path)) throw new Error(`找不到素材文件：${f.path}`);
    const nn = String(s.n).padStart(2, '0');
    ctx.emit({ stage: 'generate', item: `clip:${s.n}`, status: 'running', note: 'cut from footage' });
    if (!p.assets.keyframes[s.n]) {
      const kf = store.rel(p.id, 'keyframes', `${nn}.jpg`);
      await grabFrame(ctx.ffmpeg, f.path, s.source.start + 0.1, store.abs(kf));
      p.assets.keyframes[s.n] = kf;
    }
    if (!p.assets.clips[s.n]?.file) {
      const rel = store.rel(p.id, 'clips', `${nn}.mp4`);
      const r = await cutShot(ctx.ffmpeg, f.path, s.source.start, s.source.end - s.source.start, store.abs(rel));
      p.assets.clips[s.n] = { status: 'done', file: rel, from: { footage: f.id, start: r.start, end: r.start + r.dur } };
    }
    ctx.save(p);
    ctx.emit({ stage: 'generate', item: `clip:${s.n}`, status: 'done', file: p.assets.clips[s.n].file });
  });
}

async function makeCharacters(ctx) {
  const { project: p, store, settings } = ctx;
  const todo = needRefs(p);
  await pool(todo, 4, async (x) => {
    const rel = store.rel(p.id, 'refs', 'base-v2', `${x.kind === 'characters' ? 'char' : 'set'}-${x.id.replace(/[^a-z0-9_-]/gi, '')}.png`);
    ctx.emit({ stage: 'generate', item: `ref:${x.id}`, status: 'running' });
    const prompt = x.kind === 'characters'
      ? `Character reference sheet: ${x.name}. ${[x.identity, x.wardrobe].filter(Boolean).join('. ') || x.look}. Full body front view and a close-up portrait side by side, the same person in both, neutral expression, neutral light grey background, even soft light. Style: ${baseStyle(p.plan.director)}. ${NO_TEXT}`
      : `Establishing reference of a location: ${x.name}. ${x.look}. Wide shot, no people. Style: ${baseStyle(p.plan.director)}. ${NO_TEXT}`;
    fs.mkdirSync(path.dirname(store.abs(rel)), { recursive: true });
    await ctx.moss.generateImage({ prompt, model: settings.get('imageModel'), size: SIZE[p.ratio] || SIZE['16:9'], file: store.abs(rel), signal: ctx.signal });
    p.assets[x.kind][x.id] = rel;
    p.usage.images++;
    ctx.save(p);
    ctx.emit({ stage: 'generate', item: `ref:${x.id}`, status: 'done', file: rel });
  });
}

async function makeKeyframes(ctx, list) {
  const { project: p, store, settings } = ctx;
  await pool(list.filter((s) => !baseInput(p.assets.keyframes[s.n]) && !isFootageShot(p, s)), 4, async (s) => {
    const rel = store.rel(p.id, 'keyframes', `base-v2-${String(s.n).padStart(2, '0')}.png`);
    ctx.emit({ stage: 'generate', item: `kf:${s.n}`, status: 'running' });
    // The character sheets (and the setting) go in as reference images, so every shot draws the
    // same people. Without them each keyframe was drawn from text alone and faces drifted.
    const d = p.plan.director;
    const refs = [];
    for (const id of (s.characters || []).slice(0, 3)) if (baseInput(p.assets.characters?.[id])) refs.push([byId(d.characters, id)?.name || id, p.assets.characters[id]]);
    if (s.setting && baseInput(p.assets.settings?.[s.setting]) && refs.length < 4) refs.push([`setting ${byId(d.settings, s.setting)?.name || s.setting}`, p.assets.settings[s.setting]]);
    const images = [];
    for (const [, r] of refs) { try { images.push(await refUri(ctx, r)); } catch {} }
    const args = { model: settings.get('imageModel'), size: SIZE[p.ratio] || SIZE['16:9'], file: store.abs(rel), signal: ctx.signal };
    try {
      await ctx.moss.generateImage({ ...args, prompt: keyframePrompt(p.plan, s, p.ratio, images.length ? refs.map(([n]) => n) : []), images });
    } catch (e) {
      if (!images.length || ctx.signal?.aborted) throw e;
      await ctx.moss.generateImage({ ...args, prompt: keyframePrompt(p.plan, s, p.ratio) }); // a model that refuses references
    }
    p.assets.keyframes_refs = { ...(p.assets.keyframes_refs || {}), [s.n]: refs.map(([, r]) => r) };
    p.assets.keyframes[s.n] = rel;
    p.usage.images++;
    ctx.save(p);
    ctx.emit({ stage: 'generate', item: `kf:${s.n}`, status: 'done', file: rel });
  });
}

async function makeClips(ctx, list) {
  const { project: p, store, settings } = ctx;
  await pool(list.filter((s) => !p.assets.clips[s.n]?.file && !isFootageShot(p, s)), 4, async (s) => {
    const rel = store.rel(p.id, 'clips', `${String(s.n).padStart(2, '0')}.mp4`);
    const kf = baseInput(p.assets.keyframes[s.n]);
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
  const revision = createHash('sha256').update(JSON.stringify([p.plan.director.music, parts, settings.get('videoModel')])).digest('hex').slice(0, 16);
  ctx.emit({ stage: 'generate', item: 'bgm', status: 'running' });
  const files = [];
  await pool(parts.map((sec, i) => ({ sec, i })), 3, async ({ sec, i }) => {
    const rel = store.rel(p.id, 'bgm', revision, `part${i + 1}.mp4`);
    if (!fs.existsSync(store.abs(rel))) {
      await ctx.moss.generateVideo({ prompt: bgmPrompt(p.plan, sec, i + 1, parts.length), model: settings.get('videoModel'), duration: sec, resolution: '480p', ratio: '16:9', generateAudio: true, file: store.abs(rel), signal: ctx.signal });
      p.usage.videoSeconds += sec;
    }
    files[i] = store.abs(rel);
  });
  const out = store.rel(p.id, 'bgm', revision, 'bgm.m4a');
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

/** Length, mean luma (0..255), mean loudness (dB) and whether a clip has sound, from one ffmpeg pass. */
async function measureClip(ffmpeg, file) {
  let err = '';
  try {
    const r = await execFileP(ffmpeg, ['-hide_banner', '-i', file, '-vf', 'fps=2,scale=160:-2,signalstats,metadata=mode=print:key=lavfi.signalstats.YAVG', '-af', 'volumedetect', '-f', 'null', '-'], { maxBuffer: 1 << 24 });
    err = r.stderr;
  } catch (e) { err = String(e.stderr || ''); }
  const dm = err.match(/Duration:\s*(\d+):(\d+):([\d.]+)/);
  const duration = dm ? Number(dm[1]) * 3600 + Number(dm[2]) * 60 + Number(dm[3]) : 0;
  const ys = [...err.matchAll(/lavfi\.signalstats\.YAVG=([\d.]+)/g)].map((m) => Number(m[1]));
  const mv = err.match(/mean_volume:\s*(-?[\d.]+) dB/);
  const vm = err.match(/Stream #\d+:\d+[^\n]*Video:[^\n]*?(\d{2,5})x(\d{2,5})/);
  let [w, h] = vm ? [Number(vm[1]), Number(vm[2])] : [0, 0];
  const rot = err.match(/rotation of (-?[\d.]+) degrees/);
  if (rot && Math.abs(Math.round(Number(rot[1]))) % 180 === 90) [w, h] = [h, w];
  return { w, h, duration, luma: ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : 0, meanDb: mv ? Number(mv[1]) : null, audio: /Stream #\d+:\d+.*Audio/.test(err) };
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
  const final = await renderCut(ctx);
  ctx.project.assets.final = final;
  ctx.save(ctx.project);
  ctx.emit({ stage: 'edit', status: 'done', file: final.file });
}

async function scoreNewCut(ctx) {
  const { project: p } = ctx;
  if (p.plan.shots.some(s => !p.assets.clips[s.n]?.file || p.assets.clips[s.n].stale)) {
    throw Error('请先生成全部有效镜头，再按画面配乐。');
  }
  // Publish only the scored result. A cancelled author turn must not replace the previous film.
  const cut = await renderCut(ctx);
  ctx.emit({ stage: 'edit', status: 'done', file: cut.file });
  return produceSoundtrack(ctx, cut);
}

async function renderCut(ctx) {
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
  const pending = p.plan.shots.filter(s => overlayPending(s, p.assets.clips[s.n]));
  if (pending.length) throw Error(`第 ${pending.map(s => s.n).join('、')} 镜的叠加动画尚未完成，请先生成这些镜头。`);
  const shots = p.plan.shots.filter((s) => p.assets.clips[s.n]?.file);
  if (!shots.length) throw new Error('还没有生成好的镜头。');
  ctx.emit({ stage: 'edit', status: 'running' });
  const [W, H] = FRAME[p.ratio] || FRAME['16:9'];
  const tmp = store.abs(store.rel(p.id, 'edit'));
  fs.mkdirSync(tmp, { recursive: true });
  const prefs = { beats: true, exposure: true, trimHead: true, levels: true, ...(p.editPrefs || {}) };
  const byPicture = p.musicMode === 'code2anything';
  const bgm = !byPicture && p.assets.bgm?.file && fs.existsSync(store.abs(p.assets.bgm.file)) ? store.abs(p.assets.bgm.file) : null;
  // Measure first: each clip's length, brightness and loudness, and the music's beats.
  const info = {};
  for (const s of shots) info[s.n] = await measureClip(ff, store.abs(p.assets.clips[s.n].file));
  const music = bgm && prefs.beats ? await beatsOf(ff, bgm) : null;
  // Only a clear beat is worth cutting to (onset strength on the grid against the average:
  // click tracks 15–30; a drone, a pad, noise or soft piano 2.5–4.5).
  // Both must hold: onsets on the grid (tones ≈ 3, a codec's artefacts up to ≈ 6.5) and loudness that
  // rises on the beat (tones 1.0, soft piano 1.5, a drum loop 3).
  const synced = !!(music && music.confidence >= 6 && music.pump >= 1.8);
  const cut = planCuts({ shots, lens: Object.fromEntries(shots.map((s) => [s.n, info[s.n].duration])), music: synced ? music : null, prefs });
  const expo = prefs.exposure ? exposureFix(shots.map((s) => info[s.n].luma)) : shots.map(() => 0);
  const segs = [];
  for (const [i, s] of shots.entries()) {
    const c = cut.segs[i];
    const src = store.abs(p.assets.clips[s.n].file);
    const dst = path.join(tmp, `seg${String(s.n).padStart(2, '0')}.mp4`);
    const dur = c.dur;
    const audio = info[s.n].audio;
    const said = !!String(s.dialogue || '').trim() || !!(isFootageShot(p, s) && p.footage.find((f) => f.id === s.source.footage)?.desc?.speech);
    const gain = prefs.levels && audio ? levelFix(info[s.n].meanDb, { talk: said, music: !!bgm }) : 0;
    const args = ['-v', 'error', '-y', '-ss', String(c.start), '-i', src];
    if (!audio) args.push('-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo');
    // A clip much taller or wider than the frame (a phone clip in a 16:9 film) sits whole in the
    // middle over a blurred, filled copy of itself instead of losing most of the picture to the crop.
    const ar = info[s.n].w && info[s.n].h ? info[s.n].w / info[s.n].h : W / H;
    const pad = Math.max(ar / (W / H), (W / H) / ar) > 1.5;
    const vf = pad
      ? [`split[bg0][fg0];[bg0]scale=${Math.round(W / 4)}:${Math.round(H / 4)}:force_original_aspect_ratio=increase,crop=${Math.round(W / 4)}:${Math.round(H / 4)},boxblur=12:2,scale=${W}:${H}[bg];[fg0]scale=${W}:${H}:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2`, 'fps=30']
      : [`scale=${W}:${H}:force_original_aspect_ratio=increase`, `crop=${W}:${H}`, 'fps=30'];
    if (expo[i]) vf.push(`exposure=exposure=${expo[i]}`);
    // Square pixels everywhere: a rounding in the scale can leave 2559:2560, and concat refuses mixed ones.
    vf.push('setsar=1', 'format=yuv420p');
    // A few milliseconds of fade at both ends of every shot's sound: no clicks at the cuts.
    const af = ['aresample=48000', ...(gain ? [`volume=${gain}dB`] : []), 'afade=t=in:d=0.012', `afade=t=out:st=${Math.max(0, dur - 0.012).toFixed(3)}:d=0.012`, 'apad'];
    args.push('-t', String(dur), '-vf', vf.join(','), '-map', '0:v:0', '-map', audio ? '0:a:0' : '1:a:0',
      '-af', af.join(','), '-ac', '2', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-c:a', 'aac', '-b:a', '192k', '-shortest', dst);
    await run(ff, args);
    segs.push({ file: dst, dur, shot: s, start: c.start, exposure: expo[i], gain, clipLen: info[s.n].duration, fit: pad ? 'blur' : 'fill' });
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
  const n = segs.length;
  const ms = cut.musicStart || 0;
  if (bgm) {
    // BGM: from its first bar line, trimmed to the cut, faded in/out, ducked under the clips' own sound.
    f += `[${n}:a]atrim=${ms.toFixed(3)}:${(ms + total).toFixed(3)},asetpts=N/SR/TB,afade=t=in:d=1.5,afade=t=out:st=${Math.max(0, total - 2.5).toFixed(3)}:d=2.5,volume=0.55[bg];`;
    f += `${a}asplit=2[fx][key];[bg][key]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=400[duck];`;
    f += `[fx][duck]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11[mix]`;
  } else if (shots.some(s => info[s.n].audio)) {
    f += `${a}loudnorm=I=-16:TP=-1.5:LRA=11[mix]`;
  } else {
    // loudnorm can produce NaNs on short tracks made entirely from anullsrc.
    f += `${a}anull[mix]`;
  }
  const finalRel = byPicture ? store.rel(p.id, 'edit', `picture-${randomUUID()}.mp4`) : store.rel(p.id, `final-v${p.version || 1}.mp4`);
  await run(ff, ['-v', 'error', '-y', ...inputs, ...(bgm ? ['-i', bgm] : []), '-filter_complex', f.replace(/;$/, ''), '-map', v, '-map', '[mix]',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', store.abs(finalRel)], { maxBuffer: 1 << 24 });
  const timeline = {
    total,
    shots: spans,
    dialogue: spans.filter((s) => p.plan.shots.find((x) => x.n === s.n)?.dialogue).map((s) => ({ n: s.n, start: s.start, end: s.end })),
    sfx: spans.filter((s) => p.plan.shots.find((x) => x.n === s.n)?.sfx).map((s) => ({ n: s.n, start: s.start, end: s.end })),
    bgm: bgm ? [{ start: 0, end: total }] : [],
    // What the edit decided, for the Cut station and for exporting the project.
    music: music ? { bpm: music.bpm, synced, confidence: music.confidence, pump: music.pump, onBeat: cut.onBeat, cuts: n, start: ms, beats: music.beats.filter((b) => b >= ms && b <= ms + total).map((b) => Math.round((b - ms) * 1000) / 1000) } : null,
    segs: segs.map((x, i) => ({ n: x.shot.n, file: p.assets.clips[x.shot.n].file, start: x.start, dur: x.dur, at: spans[i].start, clipLen: x.clipLen, exposure: x.exposure, gain: x.gain, fit: x.fit, transition: x.shot.transition || 'cut' })),
    bgmFile: bgm ? p.assets.bgm.file : null,
    prefs,
  };
  return { file: finalRel, timeline, at: new Date().toISOString(), missing: p.plan.shots.filter((s) => !p.assets.clips[s.n]?.file).map((s) => s.n) };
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
  // Character sheets go in after the frame, so the checker can say whether they are the same people.
  const sheets = (shot.characters || []).filter((id) => ctx.project?.assets?.characters?.[id]).slice(0, 2);
  const sheetImgs = [];
  for (const id of sheets) { try { sheetImgs.push((await refUri(ctx, ctx.project.assets.characters[id])).replace(/^data:[^,]+,/, '')); } catch {} }
  const who = castLines(ctx.project.plan, shot);
  const plan = `画面：${shot.what}\n景别：${shot.shot_size}\n运镜：${shot.camera}\n光：${shot.lighting}\n对白：${shot.dialogue || '（无）'}\n音效：${shot.sfx || '（无）'}\n这一镜不应有背景音乐。${who.length ? `\n出场角色（必须与定妆照是同一个人、同样的服装，除非这里写明换装）：${who.join('；')}` : ''}${sheetImgs.length ? `\n第 1 张图是这一镜的中间帧，后面 ${sheetImgs.length} 张依次是 ${sheets.join('、')} 的定妆照。` : ''}`;
  const { json } = await ctx.moss.chatJSON({
    model,
    maxTokens: 3000,
    system: '你是视频生成的质检员。对照这一镜的规划，看画面中间帧、听音频，判断生成结果是否符合。只依据你看到和听到的。用中文。',
    user: `${plan}\n\n回复 JSON：{"score":1-5,"picture_ok":true/false,"identity_ok":true/false（人物与定妆照是否同一个人、服装是否对，没有定妆照填 true）,"dialogue_heard":"听到的台词原文，没有则空","dialogue_ok":true/false,"sfx_ok":true/false,"music_present":true/false,"issues":["最多三条具体问题"],"fix":"一句话改进建议，没有则空"}`,
    images: [fs.readFileSync(`${base}.jpg`).toString('base64'), ...sheetImgs],
    audio,
    signal: ctx.signal,
  });
  return { score: Number(json.score) || null, picture_ok: !!json.picture_ok, identity_ok: json.identity_ok !== false, dialogue_heard: String(json.dialogue_heard || ''), dialogue_ok: json.dialogue_ok !== false, sfx_ok: json.sfx_ok !== false, music_present: !!json.music_present, issues: (json.issues || []).slice(0, 3).map(String), fix: String(json.fix || ''), model };
}
