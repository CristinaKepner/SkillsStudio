// Update feed: what the newest release is, which file fits this machine, and whether to offer it.
//
// A feed is published per channel (beta.json, stable.json) as a signed envelope:
//   { "format": 1, "keyId": "…", "payload": "<the feed as a JSON string>", "signature": "<base64>" }
// The signature is Ed25519 over the payload string's UTF-8 bytes, so a copy fetched from any host
// (OSS, a CDN, GitHub) is trusted only if a key built into the app signed it. The payload:
//   { version, pubDate, channel, page, notes: { zh: [..], en: [..] }, minimumVersion,
//     minimumSystemVersion: { darwin: "12.0.0", win32: "10.0.0" },
//     assets: { "darwin-arm64": { name, url, size, sha256 }, … } }
// minimumVersion: installs below it must update (they cannot skip it). minimumSystemVersion: a
// machine on an older OS is told the update needs a newer system instead of being sent a download
// it cannot run.
// Everything here is pure, so it runs under `node --test` without Electron.

import crypto from 'node:crypto';

// ---------- versions ----------

/** "0.4.0-beta.10" → { core: [0,4,0], pre: ['beta', 10] }, or null if it is not a version. */
export function parseVersion(v) {
  const m = String(v || '').trim().replace(/^v/, '').match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/);
  if (!m) return null;
  return {
    core: [Number(m[1]), Number(m[2]), Number(m[3])],
    pre: m[4] ? m[4].split('.').map((p) => (/^\d+$/.test(p) ? Number(p) : p)) : [],
  };
}

/** Loose numeric compare for OS versions ("14.5.0", "10.0.22631"); missing parts count as 0. */
export function compareSystemVersions(a, b) {
  const x = String(a || '').split('.').map((n) => parseInt(n, 10) || 0);
  const y = String(b || '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0) ? -1 : 1;
  return 0;
}

/** Semver order: -1, 0 or 1. A release sorts after its pre-releases; beta.10 after beta.9. */
export function compareVersions(a, b) {
  const x = parseVersion(a);
  const y = parseVersion(b);
  if (!x || !y) throw new Error(`not a version: ${!x ? a : b}`);
  for (let i = 0; i < 3; i++) if (x.core[i] !== y.core[i]) return x.core[i] < y.core[i] ? -1 : 1;
  if (!x.pre.length || !y.pre.length) return x.pre.length === y.pre.length ? 0 : x.pre.length ? -1 : 1;
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i];
    const q = y.pre[i];
    if (p === undefined) return -1;
    if (q === undefined) return 1;
    if (p === q) continue;
    const pn = typeof p === 'number';
    const qn = typeof q === 'number';
    if (pn && qn) return p < q ? -1 : 1;
    if (pn !== qn) return pn ? -1 : 1; // numeric identifiers sort before words
    return p < q ? -1 : 1;
  }
  return 0;
}

export const isPrerelease = (v) => !!parseVersion(v)?.pre.length;

/** The channel a build follows when the user has not picked one: betas follow beta. */
export const defaultChannel = (version) => (isPrerelease(version) ? 'beta' : 'stable');

// ---------- signing ----------

// An Ed25519 public key is 32 raw bytes; Node wants it wrapped in this fixed SPKI header.
const SPKI_ED25519 = Buffer.from('302a300506032b6570032100', 'hex');

export function publicKeyFromRaw(b64) {
  const raw = Buffer.from(String(b64 || ''), 'base64');
  if (raw.length !== 32) throw new Error('an Ed25519 public key is 32 bytes');
  return crypto.createPublicKey({ key: Buffer.concat([SPKI_ED25519, raw]), format: 'der', type: 'spki' });
}

/** A short, stable name for a key, so a feed says which key signed it. */
export const keyIdOf = (rawB64) => crypto.createHash('sha256').update(Buffer.from(rawB64, 'base64')).digest('hex').slice(0, 16);

/** Wrap a feed object in a signed envelope. `privateKey` is a KeyObject or PEM string. */
export function signFeed(feed, privateKey) {
  const key = typeof privateKey === 'string' ? crypto.createPrivateKey(privateKey) : privateKey;
  const raw = crypto.createPublicKey(key).export({ type: 'spki', format: 'der' }).subarray(SPKI_ED25519.length).toString('base64');
  const payload = JSON.stringify(feed);
  const signature = crypto.sign(null, Buffer.from(payload, 'utf8'), key).toString('base64');
  return { format: 1, keyId: keyIdOf(raw), payload, signature };
}

/**
 * Check an envelope (object or JSON text) against the built-in public keys (raw base64) and
 * return the feed inside. Throws if no key signed it or the feed is malformed.
 */
export function openFeed(envelope, publicKeys) {
  const env = typeof envelope === 'string' ? JSON.parse(envelope) : envelope;
  if (!env || env.format !== 1 || typeof env.payload !== 'string' || typeof env.signature !== 'string') throw new Error('not an update feed');
  const keys = (publicKeys || []).filter(Boolean);
  if (!keys.length) throw new Error('this build has no update key');
  const sig = Buffer.from(env.signature, 'base64');
  const data = Buffer.from(env.payload, 'utf8');
  const ok = keys.some((k) => {
    try { return crypto.verify(null, data, publicKeyFromRaw(k), sig); } catch { return false; }
  });
  if (!ok) throw new Error('the update feed signature does not match');
  const feed = JSON.parse(env.payload);
  if (!parseVersion(feed.version)) throw new Error('the update feed has no valid version');
  if (feed.minimumVersion && !parseVersion(feed.minimumVersion)) throw new Error('the update feed has an invalid minimumVersion');
  if (!feed.assets || typeof feed.assets !== 'object') throw new Error('the update feed lists no files');
  return feed;
}

// ---------- which file, and whether to offer it ----------

/**
 * The asset key for this machine: darwin-arm64, darwin-x64, win32-x64, win32-x64-portable,
 * linux-x64. An Intel build running under Rosetta on Apple silicon is offered the arm64 one.
 */
export function assetKey({ platform, arch, portable = false, translated = false }) {
  const a = platform === 'darwin' && translated ? 'arm64' : arch;
  return `${platform}-${a}${portable ? '-portable' : ''}`;
}

/** Map a release file name to its asset key, or null for files the feed does not list. */
export function assetKeyForFile(name) {
  const n = String(name);
  let m;
  if ((m = n.match(/-(arm64|x64)\.dmg$/))) return `darwin-${m[1]}`;
  if ((m = n.match(/-setup-(x64|arm64)\.exe$/))) return `win32-${m[1]}`;
  if ((m = n.match(/-portable-(x64|arm64)\.exe$/))) return `win32-${m[1]}-portable`;
  if ((m = n.match(/-(x86_64|x64|arm64|aarch64)\.AppImage$/))) return `linux-${{ x86_64: 'x64', aarch64: 'arm64' }[m[1]] || m[1]}`;
  return null;
}

const httpsOnly = (u) => (/^https:\/\//.test(String(u || '')) ? String(u) : null);

/**
 * Decide what to tell the user. Returns
 *   { status: 'available' | 'none', latest, notes, asset, page, required, skipped, needsSystem }
 * `required` is true when this version is below the feed's minimumVersion; a required update is
 * offered even if the user skipped it. `needsSystem` is the OS version the update needs when this
 * machine's (`system`) is older; there is then no asset to download. `allowHttp` is for a local
 * test feed only.
 */
export function decide({ feed, current, key, skippedVersion = '', lang = 'zh', system = '', allowHttp = false }) {
  const latest = feed.version;
  const newer = compareVersions(latest, current) > 0;
  const required = !!(feed.minimumVersion && compareVersions(current, feed.minimumVersion) < 0);
  const minOS = feed.minimumSystemVersion?.[String(key).split('-')[0]];
  const needsSystem = minOS && system && compareSystemVersions(system, minOS) < 0 ? String(minOS) : '';
  const a = needsSystem ? null : feed.assets[key] || null;
  const asset = a && (httpsOnly(a.url) || (allowHttp && /^http:\/\//.test(String(a.url || '')))) ? { name: String(a.name || ''), url: a.url, size: Number(a.size) || 0, sha256: String(a.sha256 || '') } : null;
  const notesOf = (l) => (Array.isArray(feed.notes?.[l]) ? feed.notes[l] : []).map((s) => String(s).trim()).filter(Boolean).slice(0, 20);
  const notes = notesOf(lang).length ? notesOf(lang) : notesOf(lang === 'zh' ? 'en' : 'zh');
  const skipped = !required && !!skippedVersion && skippedVersion === latest;
  return { status: newer ? 'available' : 'none', latest, notes, asset, page: httpsOnly(feed.page), required: newer && required && !needsSystem, skipped: newer && skipped, needsSystem: newer ? needsSystem : '' };
}
