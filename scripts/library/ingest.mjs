#!/usr/bin/env node
// Stage 1 — ingest: turn every reference-video source into one manifest of items to reverse.
//
//   node scripts/library/ingest.mjs [--limit-films 40] [--limit-libtv 60] [--limit-youmind 80] [--download]
//
// Writes sources/<source>.jsonl (all candidates, ranked) and sources/reverse-manifest.jsonl (the
// ones not reversed yet, in the shape scripts/batch-reverse.mjs reads). Items keep a stable id
// "<source>-<key>", so re-running never reverses a video twice. --download fetches the
// open-source videos (AtlasCloud, YouMind) into media/<source>/.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DIRS, LIB, args, readJsonl, writeJsonl, readJson, pool } from './config.mjs';

const A = args();
const HF = process.env.SSLAB_HF_DIR || path.resolve(LIB, '..', 'higgsfield_replicate');
const LIBTV = process.env.SSLAB_LIBTV_DIR || path.resolve(LIB, '..', 'libtv_batch4_analysis');
// Optional: another runs folder whose ids count as done (the 2026-12-06 batch now lives in runs/).
const OLD_RUNS = process.env.SSLAB_OLD_RUNS || '';

const NOTES = {
  'higgsfield-presets': '这是一条爆款短视频，学它的结构、钩子和包装',
  'higgsfield-films': '这是一部 AI 叙事短片，学它最出彩段落的镜头语言和叙事手法',
  libtv: '这是一部 AI 视频赛事高分作品，学它的选题、视觉一致性、镜头调度和节奏',
  atlas: '这是一条 Seedance 官方/社区示例视频，学它能迁移到其他题材的生成技法（运镜、转场、结构、特效）',
  youmind: '这是一条社区精选的 Seedance 生成视频，学它能迁移到其他题材的生成技法（运镜、转场、结构、特效）',
};

function higgsfieldPresets() {
  const rows = readJsonl(path.join(HF, 'data/presets.jsonl'));
  return rows
    .map((p) => ({ id: `hf-preset-${p.slug}`, file: path.join(HF, 'media/presets', p.slug, 'source.mp4'), label: p.title, note: NOTES['higgsfield-presets'], text: p.description || '', meta: { dataset: 'higgsfield-presets', views: Number(p.views) || 0, category: p.category || null, license: 'public preset, analysis only' } }))
    .filter((x) => fs.existsSync(x.file))
    .sort((a, b) => b.meta.views - a.meta.views);
}

function higgsfieldFilms() {
  const rows = readJsonl(path.join(HF, 'data/films.jsonl'));
  const out = [];
  for (const f of rows) {
    const cands = [f.slug, String(f.id).slice(0, 8)].map((d) => path.join(HF, 'media/films', d, 'final.mp4'));
    const file = cands.find((c) => fs.existsSync(c));
    if (!file) continue;
    let info = f.info;
    if (typeof info === 'string') { try { info = JSON.parse(info.replace(/'/g, '"')); } catch { info = {}; } }
    out.push({ id: `hf-film-${f.slug}`, file, label: f.title, note: NOTES['higgsfield-films'], text: (f.description || '').slice(0, 600), meta: { dataset: 'higgsfield-films', generations: Number(info?.generations) || 0, license: 'public film, analysis only' } });
  }
  return out.sort((a, b) => b.meta.generations - a.meta.generations);
}

function libtv() {
  const idx = readJson(path.join(LIBTV, 'data/case_index.json'), []);
  const table = new Map(readJsonl(path.join(LIBTV, 'data/cases_table.jsonl')).map((r) => [r.id, r]));
  return idx
    .filter((c) => c.is_comp && c.final_dur >= 8 && c.final_dur <= 300 && table.get(c.id)?.final_path && fs.existsSync(table.get(c.id).final_path))
    .sort((a, b) => (b.star_pct || 0) - (a.star_pct || 0))
    .map((c) => ({ id: `libtv-${c.id}`, file: table.get(c.id).final_path, label: c.name || c.id, note: NOTES.libtv, text: (c.desc || '').slice(0, 400), meta: { dataset: 'libtv', star_pct: c.star_pct, event: c.event_f, license: 'competition entry, analysis only' } }));
}

function atlas() {
  const rows = readJson(path.join(DIRS.external, 'AtlasCloudAI_awesome-seedance-2.5-prompts-skills/data/prompts_by_locale/zh.json'), []);
  return rows.filter((r) => /\.mp4/.test(r.video_url || '')).map((r) => ({
    id: `atlas-${String(r.id).replace(/[^a-z0-9_-]/gi, '')}`,
    url: r.video_url,
    file: path.join(DIRS.media, 'atlas', `${String(r.id).replace(/[^a-z0-9_-]/gi, '')}.mp4`),
    label: r.title, note: NOTES.atlas, text: (r.description || '').slice(0, 400),
    meta: { dataset: 'atlas', category: r.category, license: 'CC BY 4.0 (AtlasCloudAI/awesome-seedance-2.5-prompts-skills)', attribution: r.source_platform === 'official' ? 'Volcengine Ark example' : 'community' },
  }));
}

function youmind(limit) {
  const urls = readJson(path.join(DIRS.external, 'YouMind-OpenLab_awesome-seedance-2-prompts/video-urls.json'), { prompts: {} }).prompts;
  // Deterministic spread over the whole id range, so the sample is not just the newest posts.
  const ids = Object.keys(urls).sort((a, b) => crypto.createHash('md5').update(a).digest('hex').localeCompare(crypto.createHash('md5').update(b).digest('hex')));
  return ids.slice(0, limit).map((id) => ({
    id: `youmind-${id}`, url: urls[id], file: path.join(DIRS.media, 'youmind', `${id}.mp4`),
    label: `YouMind #${id}`, note: NOTES.youmind, text: '',
    meta: { dataset: 'youmind', license: 'CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)' },
  }));
}

async function download(items) {
  const todo = items.filter((x) => x.url && !fs.existsSync(x.file));
  const res = await pool(todo, 6, async (x) => {
    fs.mkdirSync(path.dirname(x.file), { recursive: true });
    const r = await fetch(x.url, { signal: AbortSignal.timeout(300000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length < 50000) throw new Error('too small');
    fs.writeFileSync(x.file + '.part', buf);
    fs.renameSync(x.file + '.part', x.file);
  });
  const bad = res.filter((r) => !r.ok).length;
  console.log(`downloaded ${todo.length - bad}/${todo.length}${bad ? `, ${bad} failed` : ''}`);
}

const sources = {
  'higgsfield-presets': higgsfieldPresets(),
  'higgsfield-films': higgsfieldFilms().slice(0, Number(A['limit-films'] || 40)),
  libtv: libtv().slice(0, Number(A['limit-libtv'] || 60)),
  atlas: atlas(),
  youmind: youmind(Number(A['limit-youmind'] || 80)),
};
if (A.download) await download([...sources.atlas, ...sources.youmind]);

const done = new Set([...(OLD_RUNS && fs.existsSync(OLD_RUNS) ? fs.readdirSync(OLD_RUNS) : []), ...fs.readdirSync(DIRS.runs).filter((d) => fs.existsSync(path.join(DIRS.runs, d, 'card.json')))]);
const manifest = [];
for (const [name, items] of Object.entries(sources)) {
  writeJsonl(path.join(DIRS.sources, `${name}.jsonl`), items);
  const fresh = items.filter((x) => !done.has(x.id) && fs.existsSync(x.file));
  manifest.push(...fresh.map(({ url, ...x }) => x));
  console.log(`${name.padEnd(20)} ${String(items.length).padStart(4)} candidates, ${String(fresh.length).padStart(4)} to reverse`);
}
// Interleave sources so a partial run still covers every source.
const bySrc = {};
for (const m of manifest) (bySrc[m.meta.dataset] ||= []).push(m);
const mixed = [];
for (let i = 0; mixed.length < manifest.length; i++) for (const k of Object.keys(bySrc)) if (bySrc[k][i]) mixed.push(bySrc[k][i]);
writeJsonl(path.join(DIRS.sources, 'reverse-manifest.jsonl'), mixed);
console.log(`reverse-manifest.jsonl: ${mixed.length} items`);
