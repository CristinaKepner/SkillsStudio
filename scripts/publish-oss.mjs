#!/usr/bin/env node
// Publish a shared skill library to Aliyun OSS: one zip per skill plus a catalog.json that the
// app's "Shared libraries" page reads. Signs requests with OSS V4 (no SDK, no dependency).
//
//   node scripts/publish-oss.mjs --from resources --prefix skillslab/library/
//   node scripts/publish-oss.mjs --from ~/Library/Application\ Support/SkillsLab\ Studio/workspace/skills
//
// Credentials come from a private file on this machine, never from the repo or a flag:
//   ~/.config/skillslab/oss.json
//   { "region": "oss-cn-shanghai", "bucket": "...", "accessKeyId": "...", "accessKeySecret": "...",
//     "securityToken": "optional STS token", "publicBase": "https://cdn.example.com/" }
// Permissions needed: list, put, get on the bucket prefix.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, arr) => (a.startsWith('--') ? [...acc, [a.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]] : acc), []),
);
const CONF = args.config || path.join(os.homedir(), '.config', 'skillslab', 'oss.json');
const FROM = path.resolve(args.from || 'resources');
const PREFIX = String(args.prefix || 'skillslab/library/').replace(/^\/+/, '');
const TITLE = args.title || 'SkillsLab shared skills';
const DRY = !!args['dry-run'];
// Days a presigned package URL stays valid. With --presign the catalog carries signed GET
// URLs, so a private bucket works without opening the prefix to the public.
const PRESIGN_DAYS = args.presign === true ? 180 : Number(args.presign) || 0;

function conf() {
  if (!fs.existsSync(CONF)) {
    console.error(`No credentials at ${CONF}. Create it (chmod 600) with region, bucket, accessKeyId, accessKeySecret.`);
    process.exit(2);
  }
  const c = JSON.parse(fs.readFileSync(CONF, 'utf8'));
  for (const k of ['region', 'bucket', 'accessKeyId', 'accessKeySecret']) if (!c[k]) throw new Error(`${CONF} is missing ${k}`);
  c.region = c.region.replace(/^oss-/, '');
  c.endpoint = c.endpoint || `https://${c.bucket}.oss-${c.region}.aliyuncs.com`;
  return c;
}

const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
const hmac = (key, msg) => crypto.createHmac('sha256', key).update(msg).digest();

/** OSS V4 signature (same scheme as AWS SigV4, with OSS4-HMAC-SHA256). */
function sign(c, { method, key, body, contentType }) {
  const now = new Date();
  const iso = now.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const day = iso.slice(0, 8);
  const host = new URL(c.endpoint).host;
  // OSS V4 accepts only UNSIGNED-PAYLOAD here; the body is still protected by TLS and by the
  // header signature. The catalog publishes each package's sha256 for the client to check.
  const payload = 'UNSIGNED-PAYLOAD';
  const headers = {
    host,
    'x-oss-content-sha256': payload,
    'x-oss-date': iso,
  };
  if (contentType) headers['content-type'] = contentType;
  if (c.securityToken) headers['x-oss-security-token'] = c.securityToken;
  // In OSS V4 the canonical headers are content-type, content-md5 and every x-oss-* header,
  // plus whatever is listed in AdditionalHeaders — which is where `host` belongs, not the
  // x-oss-* ones.
  const additional = ['host'];
  const canonicalNames = Object.keys(headers)
    .filter((h) => h.startsWith('x-oss-') || h === 'content-type' || h === 'content-md5' || additional.includes(h))
    .sort();
  const canonicalHeaders = canonicalNames.map((h) => `${h}:${String(headers[h]).trim()}\n`).join('');
  const canonicalRequest = [
    method,
    '/' + c.bucket + '/' + key.split('/').map(encodeURIComponent).join('/'),
    '',
    canonicalHeaders,
    additional.join(';'),
    payload,
  ].join('\n');
  const scope = `${day}/${c.region}/oss/aliyun_v4_request`;
  const stringToSign = ['OSS4-HMAC-SHA256', iso, scope, sha256(Buffer.from(canonicalRequest))].join('\n');
  let k = hmac(Buffer.from('aliyun_v4' + c.accessKeySecret), day);
  for (const part of [c.region, 'oss', 'aliyun_v4_request']) k = hmac(k, part);
  const signature = crypto.createHmac('sha256', k).update(stringToSign).digest('hex');
  headers.Authorization = `OSS4-HMAC-SHA256 Credential=${c.accessKeyId}/${scope},AdditionalHeaders=${additional.join(';')},Signature=${signature}`;
  return headers;
}

async function put(c, key, body, contentType) {
  if (DRY) {
    console.log(`DRY put ${key} (${body.length} B, ${contentType})`);
    return;
  }
  const headers = sign(c, { method: 'PUT', key, body, contentType });
  const res = await fetch(`${c.endpoint}/${key.split('/').map(encodeURIComponent).join('/')}`, { method: 'PUT', headers, body });
  if (!res.ok) throw new Error(`PUT ${key} -> ${res.status} ${(await res.text()).slice(0, 400)}`);
  console.log(`put ${key} (${body.length} B)`);
}

/**
 * A presigned GET URL (signature version 1: unlike V4 it has no 7-day ceiling, so a catalog
 * stays valid for as long as you choose). The AccessKeyId appears in the URL; the secret does
 * not. Anyone with the URL can download that object until it expires.
 */
function presign(c, key, days) {
  const expires = Math.floor(Date.now() / 1000) + Math.round(days * 86400);
  const resource = `/${c.bucket}/${key}`;
  const stringToSign = ['GET', '', '', String(expires), resource].join('\n');
  const sig = crypto.createHmac('sha1', c.accessKeySecret).update(stringToSign).digest('base64');
  const q = new URLSearchParams({ OSSAccessKeyId: c.accessKeyId, Expires: String(expires), Signature: sig });
  if (c.securityToken) q.set('security-token', c.securityToken);
  return `${c.endpoint}/${key.split('/').map(encodeURIComponent).join('/')}?${q}`;
}

// ---- zip writer (deflate), same shape the app's exporter produces ----
function listFiles(dir, base = '') {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === '.DS_Store') continue;
    const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...listFiles(path.join(dir, e.name), rel));
    else if (e.isFile() && /\.(md|json|txt|ya?ml|csv|jsonl)$/i.test(e.name)) out.push(rel);
  }
  return out.sort();
}

function zipDir(srcDir, prefixName) {
  const parts = [];
  const central = [];
  let offset = 0;
  let count = 0;
  for (const rel of listFiles(srcDir)) {
    const data = fs.readFileSync(path.join(srcDir, rel));
    const comp = zlib.deflateRawSync(data, { level: 9 });
    const name = Buffer.from(`${prefixName}/${rel}`, 'utf8');
    const crc = zlib.crc32 ? zlib.crc32(data) >>> 0 : crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    parts.push(local, name, comp);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0x0800, 8);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(comp.length, 20);
    cd.writeUInt32LE(data.length, 24);
    cd.writeUInt16LE(name.length, 28);
    cd.writeUInt32LE(offset, 42);
    central.push(cd, name);
    offset += local.length + name.length + comp.length;
    count++;
  }
  const cdir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(count, 8);
  end.writeUInt16LE(count, 10);
  end.writeUInt32LE(cdir.length, 12);
  end.writeUInt32LE(offset, 16);
  return { buf: Buffer.concat([...parts, cdir, end]), files: count };
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}

function frontmatter(md) {
  const m = md.match(/^---\n([\s\S]*?)\n---/);
  const fm = {};
  if (m) for (const line of m[1].split('\n')) {
    const k = line.match(/^([a-zA-Z_-]+):\s*(.*)$/);
    if (k) fm[k[1]] = k[2].replace(/^["']|["']$/g, '');
  }
  return fm;
}

/** Every folder under `root` that holds a SKILL.md, at any depth up to 3. */
function findSkills(root, depth = 0) {
  const out = [];
  if (fs.existsSync(path.join(root, 'SKILL.md'))) return [root];
  if (depth >= 3) return out;
  for (const e of fs.readdirSync(root, { withFileTypes: true })) {
    if (!e.isDirectory() || e.name.startsWith('.') || e.name === 'node_modules') continue;
    out.push(...findSkills(path.join(root, e.name), depth + 1));
  }
  return out;
}

async function main() {
  const c = conf();
  const dirs = findSkills(FROM);
  if (!dirs.length) {
    console.error(`No SKILL.md found under ${FROM}`);
    process.exit(1);
  }
  const skills = [];
  for (const dir of dirs) {
    const name = path.basename(dir);
    const md = fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8');
    const fm = frontmatter(md);
    const { buf, files } = zipDir(dir, name);
    const digest = sha256(buf);
    const key = `${PREFIX}packages/${name}.zip`;
    await put(c, key, buf, 'application/zip');
    let prov = null;
    try {
      prov = JSON.parse(fs.readFileSync(path.join(dir, 'provenance.json'), 'utf8'));
    } catch {}
    skills.push({
      name: fm.name || name,
      pack: path.relative(FROM, path.dirname(dir)).split(path.sep)[0] || 'shared',
      description: fm.description || '',
      version: prov ? `v${prov.version}` : '',
      updated: (prov && prov.distilled_at) || new Date().toISOString().slice(0, 10),
      files,
      size: buf.length,
      sha256: digest,
      zip: PRESIGN_DAYS ? presign(c, key, PRESIGN_DAYS) : `packages/${name}.zip`,
    });
  }
  const catalog = {
    schema: 'sslab.catalog.remote/1',
    title: TITLE,
    built: new Date().toISOString(),
    note: args.note || 'Published with scripts/publish-oss.mjs. Packages hold text skill files only.',
    skills,
  };
  const body = Buffer.from(JSON.stringify(catalog, null, 2));
  await put(c, `${PREFIX}catalog.json`, body, 'application/json; charset=utf-8');
  const base = c.publicBase ? c.publicBase.replace(/\/*$/, '/') : `${c.endpoint}/`;
  console.log(`\n${skills.length} skills published.\nCatalog URL for the app's Shared libraries page:\n  ${base}${PREFIX}catalog.json`);
  if (PRESIGN_DAYS) {
    const until = new Date(Date.now() + PRESIGN_DAYS * 86400e3).toISOString().slice(0, 10);
    console.log(`\nPrivate bucket? Use this presigned catalog URL instead — it needs no public read:\n  ${presign(c, `${PREFIX}catalog.json`, PRESIGN_DAYS)}`);
    console.log(`\nEverything presigned expires on ${until}; re-run this script before then.`);
  } else {
    console.log('If the bucket is private, make this prefix publicly readable or serve it through the CDN.');
  }
}

main().catch((e) => {
  console.error(String(e.message || e));
  process.exit(1);
});
