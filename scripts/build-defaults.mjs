#!/usr/bin/env node
// Write resources/defaults.json, the build-time defaults, from repository variables (so the
// source carries no private address):
//   GW  → gatewayURL     PV → previewURL     UP → updateURL (public https base of the feeds)
// With OSS_CONFIG (the oss.json contents) and OSS_PREFIX but no UP, the feeds stay on a private
// bucket: each channel gets a presigned link to <prefix><channel>.json instead (updateFeeds). The
// link names the object, not its contents, so it keeps working as each release replaces the feed.
// Only the AccessKeyId and the signature end up in the package, never the secret.
//
//   node scripts/build-defaults.mjs [--out resources/defaults.json] [--days 3650]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (name, d) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};
const out = opt('out', 'resources/defaults.json');
const days = Number(opt('days', process.env.FEED_LINK_DAYS || 3650));
const env = process.env;

const d = {};
if (env.GW) d.gatewayURL = env.GW;
if (env.PV) d.previewURL = env.PV;
if (env.UP) d.updateURL = env.UP;
else if (env.OSS_CONFIG && env.OSS_PREFIX) {
  const { setOptions, conf, presign } = await import('./oss-lib.mjs');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'defaults-'));
  const file = path.join(tmp, 'oss.json');
  fs.writeFileSync(file, env.OSS_CONFIG, { mode: 0o600 });
  try {
    setOptions({ config: file });
    const c = conf();
    const p = env.OSS_PREFIX.replace(/^\/+/, '').replace(/\/?$/, '/');
    d.updateFeeds = Object.fromEntries(['beta', 'stable'].map((ch) => [ch, presign(c, `${p}${ch}.json`, days)]));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(d));
console.log('defaults:', Object.keys(d).join(', ') || 'none');
