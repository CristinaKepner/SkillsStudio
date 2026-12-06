// Shared paths and settings for the skill-library pipeline (maintainer side, not shipped).
//
// Everything large lives in the library workspace (SSLAB_LIBRARY_DIR); only the cleaned skills,
// labels and compressed previews are copied into resources/ by build-catalog.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO = path.resolve(HERE, '..', '..');
// Default: a skillslab_library folder next to this checkout.
export const LIB = process.env.SSLAB_LIBRARY_DIR || path.resolve(REPO, '..', 'skillslab_library');
export const DIRS = {
  external: path.join(LIB, 'external'), // cloned open-source repos (untrusted data)
  media: path.join(LIB, 'media'), // downloaded reference videos (untrusted data)
  sources: path.join(LIB, 'sources'), // one manifest per source
  runs: path.join(LIB, 'runs'), // reverse-engineering runs: analysis, frames, card.json
  oss: path.join(LIB, 'oss'), // technique skills extracted from open-source repos
  distilled: path.join(LIB, 'distilled'), // skills distilled from clusters of cards
  labels: path.join(LIB, 'labels'), // taxonomy labels for every catalog entry
  previews: path.join(LIB, 'previews'), // preview specs, images and videos
};
for (const d of Object.values(DIRS)) fs.mkdirSync(d, { recursive: true });

// The gateway's /v1 address (OpenAI-shaped images, task-based videos, chat).
export const MOSS_BASE = (process.env.SSLAB_MOSS_BASE || '').replace(/\/+$/, '');
// One or more key files (comma separated). Each key may unlock different models; moss.mjs
// routes every call to a key that lists the model, round-robin across keys that do.
export function mossKeys() {
  const list = (process.env.SSLAB_MOSS_KEY_FILES || process.env.SSLAB_MOSS_KEY_FILE || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!MOSS_BASE) throw new Error('Set SSLAB_MOSS_BASE to the gateway /v1 address.');
  if (!list.length) throw new Error('Set SSLAB_MOSS_KEY_FILES to files holding gateway keys (kept out of the repo).');
  return list.map((f) => fs.readFileSync(f, 'utf8').trim());
}

export const readJsonl = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
export const writeJsonl = (f, rows) => fs.writeFileSync(f, rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : ''));
export const readJson = (f, dflt = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return dflt; } };
export const writeJson = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v, null, 1)); };
export function args(argv = process.argv.slice(2)) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const k = argv[i].slice(2);
    out[k] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
  }
  return out;
}

/** Run async fn over items with a fixed concurrency; failures are collected, not thrown. */
export async function pool(items, conc, fn) {
  let next = 0;
  const results = [];
  await Promise.all(Array.from({ length: Math.min(conc, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      try { results[i] = { ok: true, value: await fn(items[i], i) }; } catch (e) { results[i] = { ok: false, error: String(e.message || e).slice(0, 400) }; }
    }
  }));
  return results;
}
