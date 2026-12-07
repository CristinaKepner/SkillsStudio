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
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { conf, put, presign, setOptions } from './oss-lib.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const A = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => (a.startsWith('--') ? [...acc, [a.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]] : acc), []));
setOptions({ config: A.config, dry: !!A['dry-run'] });
const prefix = String(A.prefix || 'skillslab/previews-v1/').replace(/^\/+/, '').replace(/\/?$/, '/');
const TYPES = { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.mp4': 'video/mp4' };
// Full stills and clips (previews/) and the 400 px thumbnails the library grid shows (thumbs/).
const ALL_DIRS = ['previews', 'thumbs'];
const listDir = (d) => { try { return fs.readdirSync(path.join(REPO, 'resources', d)).filter((f) => TYPES[path.extname(f)]).sort().map((f) => `${d}/${f}`); } catch { return []; } };
let files = String(A.dirs || ALL_DIRS.join(',')).split(',').flatMap(listDir);
if (A.only) files = files.filter((f) => f.endsWith(`/${A.only}`));

const c = conf();
const base = `${String(c.publicBase || c.endpoint).replace(/\/+$/, '')}/${prefix.replace(/\/$/, '')}`;
let bytes = 0;
let i = 0;
const queue = [...files];
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let f; (f = queue.shift()); ) {
    const body = fs.readFileSync(path.join(REPO, 'resources', f));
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
  const manifest = { kind: 'sslab.previews/1', created: new Date().toISOString(), expires: new Date(Date.now() + days * 864e5).toISOString(), files: Object.fromEntries(all.map((f) => [f, presign(c, `${prefix}${f}`, days)])) };
  await put(c, `${prefix}manifest.json`, Buffer.from(JSON.stringify(manifest)), 'application/json');
  console.log(`preview address (presigned manifest, ${days} days): ${presign(c, `${prefix}manifest.json`, days)}`);
} else console.log(`preview address: ${base}`);
