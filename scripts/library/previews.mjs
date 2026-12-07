#!/usr/bin/env node
// Stage 5 — previews: for every catalog entry, write a preview spec, render a still and (for
// motion skills) a short video with native sound, then compress both for the app.
//
//   node scripts/library/previews.mjs [--only <pack,pack>] [--images-only] [--video-limit 400]
//        [--concurrency 6] [--video-concurrency 6] [--ids a,b,c]
//
// Models (v1 uses the strongest available): spec claude-opus-5-5; still gpt-image-2.5-sunburst;
// video doubao-seedance-2-5 1080p with generate_audio, the still as first frame.
// Per entry: previews/<id>/{spec.json, still.png, raw.mp4, poster.jpg, preview.mp4, status.json}.
// Resumable: each step is skipped when its file exists.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DIRS, REPO, args, pool, readJson, writeJson } from './config.mjs';
import { chatJSON, generateImage, submitVideo, pollVideo, downloadVideo } from './moss.mjs';

const A = args();
process.env.SSLAB_MOSS_SESSION ||= 'sslab-library-previews';
const SPEC_MODEL = A['spec-model'] || 'claude-opus-5-5';
const IMAGE_MODEL = A['image-model'] || 'gpt-image-2.5-sunburst';
const VIDEO_RES = A.resolution || '1080p';
const FFMPEG = process.env.SSLAB_FFMPEG || 'ffmpeg';
// Packs whose skills are about motion, sound or structure get a video; rule packs get a still.
const VIDEO_PACKS = new Set(['references', 'distilled', 'oss', 'craft', 'genre', 'templates', 'genre-drafts']);

const cat = readJson(path.join(REPO, 'resources/catalog.json'));
const labels = readJson(path.join(DIRS.labels, 'labels.json'), {});
let entries = cat.skills.filter((s) => s.installable !== false);
if (A.only) entries = entries.filter((s) => A.only.split(',').includes(s.pack));
if (A.ids) entries = entries.filter((s) => A.ids.split(',').includes(s.id));
const dirOf = (s) => path.join(DIRS.previews, s.id);

function context(s) {
  const base = path.join(REPO, 'resources', s.path);
  let md = '';
  try { md = fs.readFileSync(path.join(base, 'SKILL.md'), 'utf8').replace(/^---[\s\S]*?---/, '').replace(/\n{2,}/g, '\n').slice(0, 1800); } catch {}
  const card = readJson(path.join(base, 'card.json'));
  const shots = card?.shots ? card.shots.slice(0, 8).map((x) => `${x.shot_size} ${x.camera_move}: ${x.subject_action}`).join(' / ').slice(0, 900) : '';
  return { id: s.id, pack: s.pack, title: labels[s.id]?.title || s.name, blurb: labels[s.id]?.blurb || '', aspect: card?.format?.aspect || '', skill: md, shots };
}

const SYSTEM = `You design the PREVIEW for each skill in a video-generation skill library: one still and one 5-second clip that let a viewer understand the technique at a glance, the way a thumbnail on a template gallery does.
Rules:
- Show the technique itself (the camera move, transition, lighting, structure beat, effect, sound idea) on a fresh, generic subject chosen to make it obvious. Never recreate the source video, a real person, a celebrity, a brand, a logo or a copyrighted character.
- No readable text, captions, watermarks or UI in the frame (say "no text, no logos" in both prompts).
- image_prompt (English, 60–120 words): the opening frame of the clip — subject, setting, composition, lens, light, palette, style.
- video_prompt (English, 60–140 words): what happens over 5 seconds starting from that frame — action, camera movement with timing, light changes, and a "Sound:" sentence (ambience, SFX, music or a short line of dialogue in Mandarin if the technique is about speech). Physically plausible, one continuous shot unless the technique is a transition.
- ratio: "16:9" or "9:16" (use 9:16 for vertical social formats), video: true if motion/sound matters for this skill, false for pure rules where a still is enough.
Reply JSON {"items":[{"id":"…","image_prompt":"…","video_prompt":"…","ratio":"16:9","video":true}]} with the same ids.`;

async function specs(list) {
  const need = list.filter((s) => !fs.existsSync(path.join(dirOf(s), 'spec.json')));
  const batches = [];
  for (let i = 0; i < need.length; i += 8) batches.push(need.slice(i, i + 8));
  let n = 0;
  const res = await pool(batches, Number(A.concurrency || 6), async (b) => {
    const { json } = await chatJSON({ model: SPEC_MODEL, system: SYSTEM, user: JSON.stringify(b.map(context)), maxTokens: 12000 });
    for (const it of json.items || []) {
      const s = b.find((x) => x.id === it.id);
      if (!s || !it.image_prompt) continue;
      writeJson(path.join(dirOf(s), 'spec.json'), { ...it, ratio: it.ratio === '9:16' ? '9:16' : '16:9', model: SPEC_MODEL });
    }
    n += b.length;
    console.log(`spec ${n}/${need.length}`);
  });
  const bad = res.filter((r) => !r.ok);
  if (bad.length) console.log(`${bad.length} spec batches failed: ${bad[0].error}`);
}

function sh(argv) {
  execFileSync(FFMPEG, ['-v', 'error', '-y', ...argv], { stdio: 'pipe' });
}

// Balance is reserved per request, so a 402 often clears once other requests settle: wait and try
// again. When several items in a row run out of retries the balance is really gone: stop.
let dry = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function withBalance(fn) {
  for (let i = 0; ; i++) {
    if (dry >= 4) throw new Error('stopped: the gateway balance is used up');
    try {
      const r = await fn();
      dry = 0;
      return r;
    } catch (e) {
      if (!/HTTP 402/.test(String(e.message))) throw e;
      if (i >= 3) { dry++; throw e; }
      await sleep(60000 * (i + 1));
    }
  }
}

/** Generate a clip; the task id is saved on submit, so an interrupted run resumes the paid task. */
async function makeClip(d, spec) {
  const raw = path.join(d, 'raw.mp4');
  const pending = path.join(d, 'pending.json');
  const run = async (assets) => {
    let task = readJson(pending)?.taskId;
    if (!task) {
      task = await withBalance(() => submitVideo({ prompt: spec.video_prompt, duration: 5, resolution: VIDEO_RES, ratio: spec.ratio, assets, generateAudio: true }));
      writeJson(pending, { taskId: task, textOnly: !assets });
    }
    try {
      await pollVideo(task);
    } catch (e) {
      if (/^Video (failed|cancel|expired)/.test(String(e.message))) fs.rmSync(pending, { force: true });
      throw e;
    }
    await downloadVideo(task, raw);
    const textOnly = !!readJson(pending)?.textOnly;
    fs.rmSync(pending, { force: true });
    writeJson(path.join(d, 'video.json'), { taskId: task, resolution: VIDEO_RES, textOnly, at: new Date().toISOString() });
  };
  const b64 = fs.readFileSync(path.join(d, 'still.png')).toString('base64');
  try {
    await run([{ role: 'first_frame', url: `data:image/png;base64,${b64}` }]);
  } catch (e) {
    // The video model refuses some first frames (photoreal faces): make it from the text alone.
    if (!/upstream_status":4\d\d|HTTP 400|^Error: Video failed|^Video failed/.test(String(e.message))) throw e;
    await run(undefined);
  }
}

async function still(s) {
  const d = dirOf(s);
  const spec = readJson(path.join(d, 'spec.json'));
  if (!spec) return 'no spec';
  const png = path.join(d, 'still.png');
  if (!fs.existsSync(png)) await withBalance(() => generateImage({ prompt: spec.image_prompt, model: IMAGE_MODEL, size: spec.ratio === '9:16' ? '1024x1536' : '1536x1024', file: png }));
  const poster = path.join(d, 'poster.jpg');
  if (!fs.existsSync(poster)) sh(['-i', png, '-vf', `scale=${spec.ratio === '9:16' ? '-2:800' : '800:-2'}`, '-q:v', '4', poster]);
  return 'ok';
}

async function video(s) {
  const d = dirOf(s);
  const spec = readJson(path.join(d, 'spec.json'));
  const out = path.join(d, 'preview.mp4');
  if (!spec || fs.existsSync(out)) return 'skip';
  const raw = path.join(d, 'raw.mp4');
  if (!fs.existsSync(raw)) await makeClip(d, spec);
  // H.264 for Chromium, small enough to ship: 540p, CRF 28, AAC 96k, fast start.
  sh(['-i', raw, '-vf', `scale=${spec.ratio === '9:16' ? '-2:720' : '-2:540'}`, '-c:v', 'libx264', '-preset', 'slow', '-crf', '28', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', out]);
  return 'ok';
}

await specs(entries);
const withSpec = entries.filter((s) => fs.existsSync(path.join(dirOf(s), 'spec.json')));
let si = 0;
const sres = await pool(withSpec, Number(A.concurrency || 6), async (s) => {
  const r = await still(s);
  if (++si % 20 === 0) console.log(`still ${si}/${withSpec.length}`);
  return r;
});
console.log(`stills: ${sres.filter((r) => r.ok).length} ok, ${sres.filter((r) => !r.ok).length} failed${sres.find((r) => !r.ok) ? ' — ' + sres.find((r) => !r.ok).error : ''}`);

if (!A['images-only']) {
  // Videos where motion and sound are the point; reverse examples are capped (they are many and
  // similar), open-source techniques only for kinds you have to see moving.
  const MOTION_KINDS = new Set(['camera', 'transition', 'vfx', 'lighting', 'sound', 'acting', 'structure']);
  const refCap = Number(A['ref-videos'] || 80);
  let refs = 0;
  const vids = withSpec
    .filter((s) => VIDEO_PACKS.has(s.pack) && readJson(path.join(dirOf(s), 'spec.json'))?.video !== false && fs.existsSync(path.join(dirOf(s), 'still.png')))
    .filter((s) => s.pack !== 'oss' || MOTION_KINDS.has(s.kind))
    .filter((s) => s.pack !== 'references' || fs.existsSync(path.join(dirOf(s), 'preview.mp4')) || refs++ < refCap)
    .slice(0, Number(A['video-limit'] || 400));
  const left = vids.filter((s) => !fs.existsSync(path.join(dirOf(s), 'preview.mp4')));
  console.log(`videos: ${vids.length} selected, ${left.length} to make (${left.length * 5} s at ${VIDEO_RES})`);
  let vi = 0;
  const vres = await pool(vids, Number(A['video-concurrency'] || 6), async (s) => {
    try {
      const r = await video(s);
      console.log(`video ${++vi}/${vids.length} ${s.id} ${r}`);
      return r;
    } catch (e) {
      console.log(`video ${++vi}/${vids.length} ${s.id} FAILED ${String(e.message).slice(0, 160)}`);
      throw e;
    }
  });
  const bad = vres.filter((r) => !r.ok);
  console.log(`videos: ${vres.length - bad.length} ok, ${bad.length} failed${bad[0] ? ' — ' + bad[0].error : ''}`);
}
