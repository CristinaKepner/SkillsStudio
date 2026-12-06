#!/usr/bin/env node
// Stage 4 — classify: give every catalog entry a display title, a one-line blurb and taxonomy labels.
//
//   node scripts/library/classify.mjs [--model claude-opus-5-5] [--batch 20] [--force]
//
// Reads resources/catalog.json (run build-catalog first), writes labels/labels.json keyed by entry
// id. Incremental: entries already labelled are skipped unless --force. build-catalog merges the
// labels back into the catalog.
import fs from 'node:fs';
import path from 'node:path';
import { DIRS, REPO, args, pool, readJson, writeJson } from './config.mjs';
import { chatJSON } from './moss.mjs';
import { TAXONOMY, cleanLabels } from './taxonomy.mjs';

const A = args();
const MODEL = A.model || 'claude-opus-5-5';
const BATCH = Number(A.batch || 20);
process.env.SSLAB_MOSS_SESSION ||= 'sslab-library-classify';

const cat = readJson(path.join(REPO, 'resources/catalog.json'));
const out = path.join(DIRS.labels, 'labels.json');
const labels = readJson(out, {});
const todo = cat.skills.filter((s) => A.force || !labels[s.id]);
console.log(`${cat.skills.length} entries, ${todo.length} to label`);

const vocab = Object.entries(TAXONOMY).map(([k, t]) => `${k} (${t.zh}): ${t.values.join(' | ')}`).join('\n');
const SYSTEM = `You label skills in a video-generation skill library. Every skill helps an agent plan or generate AI video.
For each skill return:
- title: a short, specific Chinese display name (≤ 14 characters, no pack prefix, no quotes)
- blurb: one Chinese sentence (≤ 48 characters) saying what the viewer will SEE or HEAR when the skill is applied
- labels: arrays chosen ONLY from this vocabulary (0–3 values each; stage = the Lab pipeline stations the skill helps with):
${vocab}
- level: "入门" or "进阶"
Reply with JSON {"items":[{"id":"…","title":"…","blurb":"…","labels":{"use":[],"craft":[],"look":[],"pipe":[],"stage":[]},"level":"入门"}]}, same ids, same order.`;

function excerpt(s) {
  const f = path.join(REPO, 'resources', s.path, 'SKILL.md');
  let body = '';
  try { body = fs.readFileSync(f, 'utf8').replace(/^---[\s\S]*?---/, '').replace(/\s+/g, ' ').slice(0, 700); } catch {}
  return { id: s.id, pack: s.pack, name: s.name, description: String(s.description || '').slice(0, 500), body };
}

const batches = [];
for (let i = 0; i < todo.length; i += BATCH) batches.push(todo.slice(i, i + BATCH));
let done = 0;
const res = await pool(batches, Number(A.concurrency || 6), async (b) => {
  const { json } = await chatJSON({ model: MODEL, system: SYSTEM, user: JSON.stringify(b.map(excerpt)), maxTokens: 12000 });
  for (const it of json.items || []) {
    if (!b.find((s) => s.id === it.id)) continue;
    labels[it.id] = { title: String(it.title || '').slice(0, 24), blurb: String(it.blurb || '').slice(0, 80), labels: cleanLabels(it.labels), level: it.level === '进阶' ? '进阶' : '入门' };
  }
  done += b.length;
  writeJson(out, labels);
  console.log(`labelled ${done}/${todo.length}`);
});
const bad = res.filter((r) => !r.ok);
if (bad.length) console.log(`${bad.length} batches failed: ${bad[0].error}`);
writeJson(out, labels);
console.log(`labels.json: ${Object.keys(labels).length} entries`);
