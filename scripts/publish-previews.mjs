#!/usr/bin/env node
// Upload the library's full previews (resources/previews: stills and clips) to Aliyun OSS, so
// the installers can carry thumbnails only and the app fetches the rest on demand.
//
//   node scripts/publish-previews.mjs [--prefix skillslab/previews-v1/] [--dirs previews,thumbs] [--presign [days]] [--only <file>] [--dry-run]
//
// Credentials: the same private ~/.config/skillslab/oss.json as publish-oss.mjs.
// Public prefix (public-read or a CDN): the preview address is the prefix URL.
// Private bucket: --presign writes manifest.json mapping each file to a presigned GET URL
// (default 3 years) and prints the presigned manifest URL as the preview address. No bucket
// setting changes; anyone holding that address can read these previews until it expires.
// Set the address as the SSLAB_PREVIEW_URL repository variable (or in Settings).
//
// --dirs may also name skills-data: the template-card folders of the template-engine skills
// (resources/skills/templates/<name>/templates), which the installers leave out; one zip per
// skill, fetched by the app when the skill is installed or copied.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { conf, getObject, put, presign, setOptions } from './oss-lib.mjs';
import { zipDir } from '../src/main/distill/distill.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const A = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => (a.startsWith('--') ? [...acc, [a.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]] : acc), []));
setOptions({ config: A.config, dry: !!A['dry-run'] });
const prefix = String(A.prefix || 'skillslab/previews-v1/').replace(/^\/+/, '').replace(/\/?$/, '/');
const TYPES = { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.mp4': 'video/mp4' };
// Full stills and clips (previews/) and the 400 px thumbnails the library grid shows (thumbs/).
const ALL_DIRS = ['previews', 'thumbs', 'skills-data'];
TYPES['.zip'] = 'application/zip';
// skills-data/<name>.zip: SKILL.md plus templates/**, zipped from the bundled skill folder.
const DATA_ROOT = path.join(REPO, 'resources', 'skills', 'templates');
const STAGE = fs.mkdtempSync(path.join(os.tmpdir(), 'sslab-data-'));
const dataZips = {};
for (const name of fs.existsSync(DATA_ROOT) ? fs.readdirSync(DATA_ROOT) : []) {
  const src = path.join(DATA_ROOT, name);
  if (!fs.existsSync(path.join(src, 'templates'))) continue;
  const st = path.join(STAGE, name);
  fs.mkdirSync(st, { recursive: true });
  fs.copyFileSync(path.join(src, 'SKILL.md'), path.join(st, 'SKILL.md'));
  fs.cpSync(path.join(src, 'templates'), path.join(st, 'templates'), { recursive: true });
  dataZips[`skills-data/${name}.zip`] = zipDir(st, path.join(STAGE, `${name}.zip`));
}
const listDir = (d) => {
  if (d === 'skills-data') return Object.keys(dataZips);
  try { return fs.readdirSync(path.join(REPO, 'resources', d)).filter((f) => TYPES[path.extname(f)]).sort().map((f) => `${d}/${f}`); } catch { return []; }
};
let files = String(A.dirs || ALL_DIRS.join(',')).split(',').flatMap(listDir);
if (A.only) files = files.filter((f) => f.endsWith(`/${A.only}`));

const c = conf();
const base = `${String(c.publicBase || c.endpoint).replace(/\/+$/, '')}/${prefix.replace(/\/$/, '')}`;
let bytes = 0;
let i = 0;
const queue = [...files];
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let f; (f = queue.shift()); ) {
    const body = fs.readFileSync(dataZips[f] || path.join(REPO, 'resources', f));
    for (let t = 0; ; t++) {
      try { await put(c, `${prefix}${f}`, body, TYPES[path.extname(f)]); break; } catch (e) { if (t >= 2) throw e; await new Promise((r) => setTimeout(r, 2000 * (t + 1))); }
    }
    bytes += body.length;
    if (++i % 50 === 0) console.log(`${i}/${files.length}`);
  }
}));
console.log(`${files.length} files, ${(bytes / 1048576).toFixed(1)} MB`);
const days = A.presign === true ? 1095 : Number(A.presign) || 0;
if (days) {
  if (c.securityToken) console.log('warning: an STS token is configured; presigned links end when it does');
  // The manifest always lists every file in both folders, whichever were uploaded this run.
  const all = ALL_DIRS.flatMap(listDir);
  // Entries published by other scripts (long-form tracks, the 3D stage's asset links) stay.
  let kept = {};
  try {
    const old = JSON.parse((await getObject(c, `${prefix}manifest.json`)).toString('utf8'));
    kept = Object.fromEntries(Object.entries(old.files || {}).filter(([f]) => !ALL_DIRS.includes(f.split('/')[0])));
  } catch (e) { if (e.status !== 404) throw e; }
  const manifest = { kind: 'sslab.previews/1', created: new Date().toISOString(), expires: new Date(Date.now() + days * 864e5).toISOString(), files: { ...kept, ...Object.fromEntries(all.map((f) => [f, presign(c, `${prefix}${f}`, days)])) } };
  await put(c, `${prefix}manifest.json`, Buffer.from(JSON.stringify(manifest)), 'application/json');
  console.log(`preview address (presigned manifest, ${days} days): ${presign(c, `${prefix}manifest.json`, days)}`);
} else console.log(`preview address: ${base}`);
