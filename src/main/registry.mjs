// Shared skill libraries: a catalog JSON plus one zip per skill, served over plain HTTPS
// (Aliyun OSS, a CDN, a GitHub raw path — anything that returns the files). Nothing in a
// downloaded package is executed: entries are size-checked, path-checked and extension-checked
// on extraction, and the zip's digest must match what the catalog promised.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';

const MAX_ZIP = 64 * 1024 * 1024;
const MAX_FILE = 8 * 1024 * 1024;
const MAX_ENTRIES = 400;
const ALLOWED = /\.(md|json|txt|ya?ml|csv|jsonl)$/i;

export function catalogUrlToBase(url) {
  return url.replace(/[^/]*$/, '');
}

/** Validate a catalog document from the network. Returns a normalised copy. */
export function normalizeCatalog(doc, url) {
  if (!doc || typeof doc !== 'object' || !Array.isArray(doc.skills)) throw new Error('Not a skill catalog.');
  const base = catalogUrlToBase(url);
  const skills = [];
  for (const s of doc.skills.slice(0, 500)) {
    if (!s || typeof s.name !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,60}$/i.test(s.name)) continue;
    let href = null;
    if (typeof s.zip === 'string') {
      try {
        const u = new URL(s.zip, base);
        if (u.protocol === 'https:') href = u.toString();
      } catch {}
    }
    skills.push({
      name: s.name,
      pack: String(s.pack || 'shared').slice(0, 60),
      description: String(s.description || '').slice(0, 2000),
      version: String(s.version || '').slice(0, 40),
      updated: String(s.updated || '').slice(0, 40),
      files: Number(s.files) || 0,
      size: Number(s.size) || 0,
      sha256: /^[a-f0-9]{64}$/i.test(String(s.sha256 || '')) ? String(s.sha256).toLowerCase() : null,
      zip: href,
    });
  }
  return {
    url,
    title: String(doc.title || 'Shared skills').slice(0, 120),
    built: String(doc.built || '').slice(0, 40),
    note: String(doc.note || '').slice(0, 2000),
    skills,
  };
}

/** Read a zip's central directory. Returns [{name, method, size, csize, offset}]. */
export function readZipIndex(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0 && i > buf.length - 70000; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Not a zip file.');
  const count = buf.readUInt16LE(eocd + 10);
  let off = buf.readUInt32LE(eocd + 16);
  if (count > MAX_ENTRIES) throw new Error(`Zip has ${count} entries, over the limit.`);
  const out = [];
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(off) !== 0x02014b50) throw new Error('Bad central directory.');
    const method = buf.readUInt16LE(off + 10);
    const csize = buf.readUInt32LE(off + 20);
    const size = buf.readUInt32LE(off + 24);
    const nameLen = buf.readUInt16LE(off + 28);
    const extraLen = buf.readUInt16LE(off + 30);
    const commentLen = buf.readUInt16LE(off + 32);
    const local = buf.readUInt32LE(off + 42);
    const name = buf.toString('utf8', off + 46, off + 46 + nameLen);
    out.push({ name, method, csize, size, offset: local });
    off += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

function entryData(buf, e) {
  if (buf.readUInt32LE(e.offset) !== 0x04034b50) throw new Error('Bad local header.');
  const nameLen = buf.readUInt16LE(e.offset + 26);
  const extraLen = buf.readUInt16LE(e.offset + 28);
  const start = e.offset + 30 + nameLen + extraLen;
  const raw = buf.subarray(start, start + e.csize);
  if (e.method === 0) return raw;
  if (e.method === 8) return zlib.inflateRawSync(raw, { maxOutputLength: MAX_FILE });
  throw new Error(`Unsupported compression method ${e.method}.`);
}

/** Safe member path inside a skill zip: "<skill>/relative/file.md" -> "relative/file.md". */
export function zipMemberPath(name, skillName) {
  const n = String(name).replace(/\\/g, '/');
  if (n.endsWith('/')) return null; // directory entry
  if (n.includes('..') || n.startsWith('/') || /[\x00-\x1f]/.test(n)) throw new Error(`Unsafe path in zip: ${n.slice(0, 80)}`);
  const parts = n.split('/').filter(Boolean);
  if (parts[0] === skillName) parts.shift();
  if (!parts.length || parts.length > 4) throw new Error(`Unexpected path in zip: ${n.slice(0, 80)}`);
  const rel = parts.join('/');
  if (!/^[A-Za-z0-9._\-/]+$/.test(rel) || !ALLOWED.test(rel)) throw new Error(`Only text skill files are allowed: ${rel.slice(0, 80)}`);
  return rel;
}

/**
 * Install a skill zip into `destRoot/<name>`. Returns {dir, files}.
 * The caller supplies the bytes; this function never touches the network.
 */
export function installZipBuffer({ buf, name, destRoot, expectSha256 }) {
  if (buf.length > MAX_ZIP) throw new Error('Package is too large.');
  if (expectSha256) {
    const got = crypto.createHash('sha256').update(buf).digest('hex');
    if (got !== expectSha256) throw new Error('Package digest does not match the catalog; not installing.');
  }
  const index = readZipIndex(buf);
  const files = [];
  let total = 0;
  for (const e of index) {
    const rel = zipMemberPath(e.name, name);
    if (!rel) continue;
    if (e.size > MAX_FILE) throw new Error(`${rel} is too large.`);
    total += e.size;
    if (total > MAX_ZIP) throw new Error('Package expands to too much data.');
    files.push({ rel, e });
  }
  if (!files.some((f) => f.rel === 'SKILL.md')) throw new Error('Package has no SKILL.md.');
  const dir = path.join(destRoot, name);
  const tmp = `${dir}.incoming-${process.pid}`;
  fs.rmSync(tmp, { recursive: true, force: true });
  try {
    for (const { rel, e } of files) {
      const p = path.join(tmp, rel);
      if (!path.resolve(p).startsWith(path.resolve(tmp) + path.sep)) throw new Error('Path escape blocked.');
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, entryData(buf, e));
    }
    if (fs.existsSync(dir)) fs.renameSync(dir, `${dir}.bak-${Date.now()}`);
    fs.renameSync(tmp, dir);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  return { dir, files: files.map((f) => f.rel) };
}

/** Fetch and validate a catalog. `fetchImpl` is Electron's net.fetch. */
export async function fetchCatalog(fetchImpl, url, { signal } = {}) {
  const u = new URL(url);
  if (u.protocol !== 'https:') throw new Error('Catalog URLs must be https.');
  const res = await fetchImpl(url, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  if (text.length > 4e6) throw new Error('Catalog is too large.');
  return normalizeCatalog(JSON.parse(text), url);
}

export async function fetchZip(fetchImpl, url, { signal } = {}) {
  const u = new URL(url);
  if (u.protocol !== 'https:') throw new Error('Package URLs must be https.');
  const res = await fetchImpl(url, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_ZIP) throw new Error('Package is too large.');
  return buf;
}
