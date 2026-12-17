#!/usr/bin/env node
// Batch reverse engineering without the app: analyse → screen (optional) → reverse → card + draft.
// Uses the same modules as the app. Resumable: items with a card are skipped.
//
//   node scripts/batch-reverse.mjs --manifest items.jsonl --out <dir> [--concurrency 6]
//
// manifest lines: {"id": "...", "file": "/abs/video.mp4", "label": "...", "note": "what to learn", "meta": {...}}
// env: SKILLSLAB_BASE_URL, SKILLSLAB_API_KEY_FILE (Claude), SKILLSLAB_SCREEN_BASE_URL, SKILLSLAB_SCREEN_KEY_FILE (optional)

import fs from 'node:fs';
import path from 'node:path';
import { makeClient } from '../src/main/llm.mjs';
import { findTools } from '../src/main/media/tools.mjs';
import { analyzeVideo, extractFrames, pickFrames } from '../src/main/media/analyze.mjs';
import { screenVideo, shotsInSegments } from '../src/main/media/screen.mjs';
import { reverseCandidate, renderSkillDraft } from '../src/main/reverse/reverse.mjs';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, arr) => (x.startsWith('--') ? [...a, [x.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]] : a), []));
if (args.library) {
  const { DIRS } = await import('./library/config.mjs');
  args.manifest ||= path.join(DIRS.sources, 'reverse-manifest.jsonl');
  args.out ||= DIRS.runs;
}
const OUT = path.resolve(args.out || 'batch-out');
const CONC = Number(args.concurrency || 6);
const MODEL = args.model || 'claude-opus-5-5';
const LANG = args.language || 'Chinese';
const items = fs.readFileSync(args.manifest, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const read = (f) => fs.readFileSync(f, 'utf8').trim();
const client = makeClient({ provider: process.env.SKILLSLAB_PROVIDER || 'anthropic', apiKey: process.env.SKILLSLAB_API_KEY_FILE ? read(process.env.SKILLSLAB_API_KEY_FILE) : undefined, baseURL: process.env.SKILLSLAB_BASE_URL || '' });
const screenCfg = process.env.SKILLSLAB_SCREEN_BASE_URL && process.env.SKILLSLAB_SCREEN_KEY_FILE
  ? { baseURL: process.env.SKILLSLAB_SCREEN_BASE_URL, key: read(process.env.SKILLSLAB_SCREEN_KEY_FILE), model: args['screen-model'] || 'gemini-3.8-flash', window: 8, stride: 4, topK: 3, maxWindows: Number(args['max-windows'] || 60) }
  : null;
const tools = findTools();
fs.mkdirSync(OUT, { recursive: true });
const log = (o) => fs.appendFileSync(path.join(OUT, 'progress.jsonl'), JSON.stringify({ t: new Date().toISOString(), ...o }) + '\n');

async function one(item) {
  const dir = path.join(OUT, item.id);
  if (fs.existsSync(path.join(dir, 'card.json'))) return { id: item.id, skipped: true };
  fs.mkdirSync(dir, { recursive: true });
  const t0 = Date.now();
  let analysis;
  const ap = path.join(dir, 'analysis.json');
  if (fs.existsSync(ap)) analysis = JSON.parse(fs.readFileSync(ap, 'utf8'));
  else analysis = await analyzeVideo({ ffmpeg: tools.ffmpeg, file: item.file, outDir: dir, maxFrames: 24 });
  let focus = null;
  if (screenCfg) {
    const sp = path.join(dir, 'screen.json');
    const sc = fs.existsSync(sp) ? JSON.parse(fs.readFileSync(sp, 'utf8')) : await screenVideo({ ffmpeg: tools.ffmpeg, file: item.file, outDir: dir, analysis, cfg: screenCfg, fetchImpl: fetch, language: LANG === 'English' ? 'English' : '中文' });
    if (!sc.skipped && sc.selected && sc.selected.length) focus = sc.selected;
  }
  let cardAnalysis = analysis;
  if (focus) {
    const shots = shotsInSegments(analysis.shots, focus).map((s, i) => ({ ...s, idx: i + 1, orig: s.idx }));
    if (shots.length) {
      fs.rmSync(path.join(dir, 'frames-sel'), { recursive: true, force: true });
      const frames = await extractFrames({ ffmpeg: tools.ffmpeg, file: item.file, outDir: dir, subdir: 'frames-sel', frames: pickFrames(shots, 24), landscape: analysis.width >= analysis.height });
      cardAnalysis = { ...analysis, shots, shot_count: shots.length, frames, focus };
    }
  }
  const { card, usage, model } = await reverseCandidate({ client, model: MODEL, dir, candidate: { source_label: item.label, user_note: item.note || '', post_text: item.text || '' }, analysis: cardAnalysis, language: LANG, effort: 'high', maxTokens: Number(args['max-tokens'] || 32000) });
  fs.writeFileSync(path.join(dir, 'card.json'), JSON.stringify(card, null, 2));
  fs.writeFileSync(path.join(dir, 'SKILL.draft.md'), renderSkillDraft(card, {}));
  fs.writeFileSync(path.join(dir, 'item.json'), JSON.stringify({ ...item, model, usage, focus, seconds: Math.round((Date.now() - t0) / 1000) }, null, 2));
  return { id: item.id, title: card.title, seconds: Math.round((Date.now() - t0) / 1000) };
}

let next = 0;
let ok = 0;
let failed = 0;
await Promise.all(Array.from({ length: Math.min(CONC, items.length) }, async () => {
  while (next < items.length) {
    const item = items[next++];
    try {
      const r = await one(item);
      ok++;
      log({ ok: true, ...r });
      console.log(`[${ok + failed}/${items.length}] ✓ ${item.id} ${r.title || (r.skipped ? '(done before)' : '')}`);
    } catch (e) {
      failed++;
      log({ ok: false, id: item.id, error: String(e.message || e).slice(0, 500) });
      console.log(`[${ok + failed}/${items.length}] ✕ ${item.id} ${String(e.message || e).slice(0, 200)}`);
    }
  }
}));
console.log(`done: ${ok} ok, ${failed} failed → ${OUT}`);
