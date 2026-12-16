#!/usr/bin/env node
// Let every installed app read the 3D stage's asset library (objects, scene sets, terrain brushes)
// without OSS credentials. The library is a private, content-addressed release
// (cinemap/releases/<release>/); the stage checks every file against a pinned SHA-256, so a link
// can only ever deliver the exact bytes it expects.
//
// This lists the release, presigns each file (signature V1, default 3 years), writes the links to
// <preview prefix>directorx/cinemap-<release>.json and adds that file to the preview manifest the
// apps already carry (the preview address in resources/defaults.json or Settings). Nothing is
// re-uploaded and no bucket setting changes. Rerun it after publishing a new release, or before
// the links expire.
//
//   node scripts/directorx-assets/publish-links.mjs [--release 8cf146fc4a-v1] [--previews skillslab/previews-v1/] [--days 1095] [--config oss.json] [--dry-run]
import { conf, getObject, listKeys, presign, put, setOptions } from '../oss-lib.mjs';

const A = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => (a.startsWith('--') ? [...acc, [a.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]] : acc), []));
setOptions({ config: A.config, dry: !!A['dry-run'] });
const release = String(A.release || '8cf146fc4a-v1');
const previews = String(A.previews || 'skillslab/previews-v1/').replace(/^\/+/, '').replace(/\/?$/, '/');
const days = Number(A.days || 1095);
const c = conf();
if (c.securityToken) { console.error('An STS token is configured: its links would end with the session. Use a long-lived read key.'); process.exit(2); }

const root = `cinemap/releases/${release}/`;
const rows = (await listKeys(c, root)).filter(([k]) => !k.endsWith('/'));
if (!rows.some(([k]) => k === `${root}index.json`)) throw new Error(`${root}index.json not found`);
const expires = new Date(Date.now() + days * 864e5).toISOString();
const files = Object.fromEntries(rows.map(([k]) => [k.slice(root.length), presign(c, k, days)]));
const links = { kind: 'directorx.cinemap-links/1', release, created: new Date().toISOString(), expires, files };
const linksKey = `directorx/cinemap-${release}.json`;
await put(c, `${previews}${linksKey}`, Buffer.from(JSON.stringify(links)), 'application/json');

// Add the links file to the preview manifest, keeping every entry already there.
const manifestKey = `${previews}manifest.json`;
const manifest = JSON.parse((await getObject(c, manifestKey)).toString('utf8'));
if (manifest.kind !== 'sslab.previews/1' || !manifest.files) throw new Error('Unexpected preview manifest');
manifest.files[linksKey] = presign(c, `${previews}${linksKey}`, days);
await put(c, manifestKey, Buffer.from(JSON.stringify(manifest)), 'application/json');
const bytes = rows.reduce((n, [, b]) => n + b, 0);
console.log(`${rows.length} files (${(bytes / 1048576).toFixed(0)} MB) linked until ${expires.slice(0, 10)}; preview manifest now lists ${Object.keys(manifest.files).length} files`);
