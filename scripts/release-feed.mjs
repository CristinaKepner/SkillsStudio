#!/usr/bin/env node
// Write the signed update feeds for a release, and optionally upload them with the installers.
//
//   UPDATE_SIGNING_KEY="$(cat key.pem)" node scripts/release-feed.mjs --dir out --version 0.4.0-beta.11 \
//     --repo owner/name --out feed [--base https://cdn.example.com/skillslab/releases] \
//     [--oss-prefix skillslab/releases/ --oss-config oss.json] [--notes docs/notes/0.4.0-beta.11.md] \
//     [--minimum-version 0.4.0-beta.5] [--force] [--link-days 3650]
//
// --dir      folder holding the release files (dmg, setup/portable exe, AppImage) and, from the mac
//            build, minos-darwin.txt (the app's LSMinimumSystemVersion).
// --out      folder to write beta.json (always) and stable.json (releases without a pre-release tag)
//            into. A feed already there with a newer version is left alone unless --force.
// --base     public address the files are served from as <base>/<version>/<file>, and the feeds as
//            <base>/<channel>.json. Without it the files are linked on the GitHub release.
// --oss-prefix / --oss-config  upload the files and feeds to OSS under that prefix (the prefix must
//            be what --base serves). Without --base the bucket is taken to be private: the feed
//            links each file with a presigned address good for --link-days (default 3650), and the
//            app finds the feeds through the presigned links scripts/build-defaults.mjs wrote.
// --notes    what changed, a line each, under "## zh" and "## en" headings (bullets optional).
//            Defaults to docs/notes/<version>.md when it exists.
// The private key comes from UPDATE_SIGNING_KEY (PEM) or --key <file>. With neither, nothing is
// written and the script says so; the release itself still goes out.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { signFeed, assetKeyForFile, compareVersions, isPrerelease, parseVersion } from '../src/main/update/feed.mjs';

const args = process.argv.slice(2);
const opt = (name, d = '') => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : d;
};
const flag = (name) => args.includes(`--${name}`);
const fail = (msg) => {
  console.error(msg);
  process.exit(1);
};

const dir = opt('dir');
const out = opt('out');
const version = opt('version').replace(/^v/, '');
const repo = opt('repo', process.env.GITHUB_REPOSITORY || '');
const base = opt('base').replace(/\/+$/, '');
const tag = `v${version}`;
if (!dir || !out || !version) fail('usage: release-feed.mjs --dir <files> --out <feed dir> --version <x.y.z> [--repo owner/name] [--base https://…]');
if (!parseVersion(version)) fail(`not a version: ${version}`);
if (base && !/^https:\/\//.test(base)) fail('--base must be an https address');
const prefix = opt('oss-prefix');
if (!base && !repo && !prefix) fail('give --base, --repo or --oss-prefix');

const keyPem = process.env.UPDATE_SIGNING_KEY || (opt('key') ? fs.readFileSync(opt('key'), 'utf8') : '');
if (!keyPem.trim()) {
  console.log('::warning::No UPDATE_SIGNING_KEY: update feeds not written, installed copies will not hear about this release.');
  process.exit(0);
}
const key = crypto.createPrivateKey(keyPem);

// ---------- the files ----------
const files = fs.readdirSync(dir).filter((f) => assetKeyForFile(f) && f.includes(version));
if (!files.length) fail(`no release files for ${version} in ${dir}`);
// OSS: the credentials, and the prefix as "a/b/" (no leading slash, one trailing).
let oss = null;
if (prefix) {
  const lib = await import('./oss-lib.mjs');
  lib.setOptions({ config: opt('oss-config') || undefined, dry: flag('dry-run') });
  oss = { ...lib, c: lib.conf(), p: prefix.replace(/^\/+/, '').replace(/\/?$/, '/') };
}
const linkDays = Number(opt('link-days', 3650));
const fileUrl = (f) =>
  base ? `${base}/${version}/${encodeURIComponent(f)}`
  : oss ? oss.presign(oss.c, `${oss.p}${version}/${f}`, linkDays)
  : `https://github.com/${repo}/releases/download/${tag}/${encodeURIComponent(f)}`;
const assets = {};
for (const f of files.sort()) {
  const buf = fs.readFileSync(path.join(dir, f));
  assets[assetKeyForFile(f)] = { name: f, url: fileUrl(f), size: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex') };
}

// ---------- what changed ----------
function readNotes(file) {
  const notes = { zh: [], en: [] };
  if (!file || !fs.existsSync(file)) return notes;
  let lang = null;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const h = line.match(/^#+\s*(zh|en)\b/i);
    if (h) lang = h[1].toLowerCase();
    else if (lang && line.trim()) notes[lang].push(line.trim().replace(/^[-*•]\s*/, ''));
  }
  return notes;
}
const notes = readNotes(opt('notes', path.join('docs', 'notes', `${version}.md`)));

// ---------- minimum systems ----------
const minimumSystemVersion = { win32: '10.0.0' };
const minosFile = path.join(dir, 'minos-darwin.txt');
if (fs.existsSync(minosFile)) {
  const v = fs.readFileSync(minosFile, 'utf8').trim();
  if (/^\d+(\.\d+){0,2}$/.test(v)) minimumSystemVersion.darwin = v;
}

const minimumVersion = opt('minimum-version');
if (minimumVersion && !parseVersion(minimumVersion)) fail(`not a version: ${minimumVersion}`);
const channels = isPrerelease(version) ? ['beta'] : ['stable', 'beta'];
fs.mkdirSync(out, { recursive: true });
const written = [];
for (const channel of channels) {
  const target = path.join(out, `${channel}.json`);
  if (fs.existsSync(target) && !flag('force')) {
    try {
      const prev = JSON.parse(JSON.parse(fs.readFileSync(target, 'utf8')).payload).version;
      if (compareVersions(prev, version) > 0) {
        console.log(`${channel}.json already offers ${prev}, newer than ${version}: left alone (--force to replace)`);
        continue;
      }
    } catch {}
  }
  const feed = {
    version,
    pubDate: new Date().toISOString(),
    channel,
    page: repo ? `https://github.com/${repo}/releases/tag/${tag}` : undefined,
    notes,
    ...(minimumVersion ? { minimumVersion } : {}),
    minimumSystemVersion,
    assets,
  };
  fs.writeFileSync(target, JSON.stringify(signFeed(feed, key), null, 2) + '\n');
  written.push(target);
  console.log(`${channel}.json → ${version} (${Object.keys(assets).join(', ')}; notes zh ${notes.zh.length} / en ${notes.en.length})`);
}

// ---------- upload ----------
if (oss && written.length) {
  const { c, p, putFile, sizeOf } = oss;
  const type = (f) => (f.endsWith('.dmg') ? 'application/x-apple-diskimage' : f.endsWith('.json') ? 'application/json' : 'application/octet-stream');
  // A rerun after a slow upload timed out sends only what is not there yet (same name, same size).
  for (const f of files) {
    const key = `${p}${version}/${f}`;
    const size = fs.statSync(path.join(dir, f)).size;
    if ((await sizeOf(c, key)) === size) { console.log(`already there: ${key} (${size} B)`); continue; }
    await putFile(c, key, path.join(dir, f), type(f));
  }
  // Feeds last, so nobody is pointed at a file that is not there yet.
  for (const t of written) await putFile(c, `${p}${path.basename(t)}`, t, type(t));
}
