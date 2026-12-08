#!/usr/bin/env node
// Stage 6 — cast: pull the characters out of the reverse-engineered reference cards, so the Lab's
// character station can offer looks that already worked in real videos ("从参考里选形象").
//
//   node scripts/library/extract-cast.mjs [--model gemini-3.1-pro-preview] [--batch 6] [--force]
//
// Reads resources/skills/references/*/card.json, writes <library>/cast/archetypes.json keyed by the
// reference's catalog id. Incremental unless --force. build-catalog copies it to resources/cast.json.
// Only what the card describes is kept: looks, wardrobe, acting; no names of real people or brands.
import fs from 'node:fs';
import path from 'node:path';
import { REPO, LIB, args, pool, readJson, writeJson } from './config.mjs';
import { chatJSON } from './moss.mjs';

const A = args();
const MODEL = A.model || 'gemini-3.1-pro-preview';
const BATCH = Number(A.batch || 6);
process.env.SSLAB_MOSS_SESSION ||= 'sslab-library-cast';

const dir = path.join(LIB, 'cast');
fs.mkdirSync(dir, { recursive: true });
const out = path.join(dir, 'archetypes.json');
const have = readJson(out, {});
const cat = readJson(path.join(REPO, 'resources/catalog.json'));
const refs = cat.skills.filter((s) => s.pack === 'references');
const todo = refs.filter((s) => A.force || !have[s.id]);
console.log(`${refs.length} references, ${todo.length} to read`);

function digest(s) {
  const c = readJson(path.join(REPO, 'resources', s.path, 'card.json'), null);
  if (!c) return null;
  return {
    id: s.id,
    title: c.title,
    one_line: c.one_line,
    style: c.style,
    shots: (c.shots || []).slice(0, 14).map((x) => x.subject_action).filter(Boolean),
  };
}

const SYSTEM = `You catalogue the characters seen in reverse-engineered AI videos, so a filmmaker can reuse a look.
For each video, list its on-screen characters (people, animals, creatures, mascots, objects with a face) — at most 3, the ones that matter. For each:
- archetype: a short reusable label in Chinese (≤ 12 characters), e.g. 便利店夜班店员, 毛绒吉祥物, 赛博女杀手
- identity: what never changes (apparent age, build, face, skin, hair, species/material), concrete, in Chinese
- wardrobe: outfit, colours, materials, props, in Chinese
- medium: 写实 / 3D 动画 / 2D 动画 / 黏土 / 毛绒 / 其他
- acting: how they move and emote in the video, one Chinese sentence
- genres: 1–3 of 广告, 短剧, 叙事短片, MV, Vlog, 社媒爆款, 教程解说, 游戏, 动画
Describe only what the card says. Never name real people, brands or copyrighted characters; describe them generically instead.
Reply with JSON {"videos":[{"id":"…","characters":[{"archetype":"","identity":"","wardrobe":"","medium":"","acting":"","genres":[]}]}]}, same ids.`;

const batches = [];
for (let i = 0; i < todo.length; i += BATCH) batches.push(todo.slice(i, i + BATCH));
let done = 0;
const res = await pool(batches, Number(A.concurrency || 4), async (b) => {
  const items = b.map(digest).filter(Boolean);
  if (!items.length) return;
  const { json } = await chatJSON({ model: MODEL, system: SYSTEM, user: JSON.stringify(items), maxTokens: 8000 });
  for (const v of json.videos || []) {
    if (!b.find((s) => s.id === v.id)) continue;
    have[v.id] = (v.characters || []).slice(0, 3).map((c) => ({
      archetype: String(c.archetype || '').slice(0, 24), identity: String(c.identity || '').slice(0, 300), wardrobe: String(c.wardrobe || '').slice(0, 300),
      medium: String(c.medium || '').slice(0, 12), acting: String(c.acting || '').slice(0, 200), genres: (c.genres || []).slice(0, 3).map(String),
    })).filter((c) => c.archetype && c.identity);
  }
  done += b.length;
  writeJson(out, have);
  console.log(`read ${done}/${todo.length}`);
});
const bad = res.filter((r) => !r.ok);
if (bad.length) console.log(`${bad.length} batches failed: ${bad[0].error}`);
writeJson(out, have);
const n = Object.values(have).reduce((a, x) => a + x.length, 0);
console.log(`archetypes.json: ${Object.keys(have).length} videos, ${n} characters`);
