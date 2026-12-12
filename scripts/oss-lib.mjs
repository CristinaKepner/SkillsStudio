// Aliyun OSS helpers shared by the publishing scripts: V4 header signing, PUT, presigned GET.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

export const DEFAULT_CONF = path.join(os.homedir(), '.config', 'skillslab', 'oss.json');
let CONF = DEFAULT_CONF;
let DRY = false;
export function setOptions({ config, dry } = {}) {
  if (config) CONF = config;
  DRY = !!dry;
}
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
const hmac = (key, msg) => crypto.createHmac('sha256', key).update(msg).digest();

export function conf() {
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


/** OSS V4 signature (same scheme as AWS SigV4, with OSS4-HMAC-SHA256). */
export function sign(c, { method, key, body, contentType }) {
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

export async function put(c, key, body, contentType) {
  if (DRY) {
    console.log(`DRY put ${key} (${body.length} B, ${contentType})`);
    return;
  }
  const headers = sign(c, { method: 'PUT', key, body, contentType });
  const res = await fetch(`${c.endpoint}/${key.split('/').map(encodeURIComponent).join('/')}`, { method: 'PUT', headers, body });
  if (!res.ok) throw new Error(`PUT ${key} -> ${res.status} ${(await res.text()).slice(0, 400)}`);
  console.log(`put ${key} (${body.length} B)`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function retry(what, fn, tries = 5) {
  for (let t = 1; ; t++) {
    try {
      return await fn();
    } catch (e) {
      if (t >= tries) throw e;
      console.log(`  ${what}: ${e.cause?.code || e.message.split('\n')[0]}; retry ${t}`);
      await sleep(3000 * t);
    }
  }
}

// V1 header signature: what the multipart requests use, since their sub-resources (uploads,
// partNumber, uploadId) go into the signed resource.
function signV1(c, { method, key, query = '', contentType = '' }) {
  const date = new Date().toUTCString();
  const xh = c.securityToken ? `x-oss-security-token:${c.securityToken}\n` : '';
  const sts = [method, '', contentType, date, `${xh}/${c.bucket}/${key}${query ? `?${query}` : ''}`].join('\n');
  const headers = { Date: date, Authorization: `OSS ${c.accessKeyId}:${crypto.createHmac('sha1', c.accessKeySecret).update(sts).digest('base64')}` };
  if (contentType) headers['Content-Type'] = contentType;
  if (c.securityToken) headers['x-oss-security-token'] = c.securityToken;
  return headers;
}
async function ossFetch(c, { method, key, query = '', contentType = '', body, timeout }) {
  const url = `${c.endpoint}/${key.split('/').map(encodeURIComponent).join('/')}${query ? `?${query}` : ''}`;
  const res = await fetch(url, { method, headers: signV1(c, { method, key, query, contentType }), body, signal: AbortSignal.timeout(timeout) });
  const text = method === 'PUT' ? '' : await res.text();
  if (!res.ok) throw new Error(`${method} ${key}${query ? `?${query.split('&')[0]}` : ''} -> ${res.status} ${(text || (await res.text())).slice(0, 300)}`);
  return { res, text };
}

/**
 * Upload a file of any size. Large files go up in parts, several at a time, each part retried on
 * its own: one request for a whole installer over a slow, far link (a CI runner abroad to a
 * bucket in China) is what times out.
 */
export async function putFile(c, key, file, contentType, { partSize = 8 << 20, concurrency = 6 } = {}) {
  const size = fs.statSync(file).size;
  if (DRY) return console.log(`DRY put ${key} (${size} B, ${contentType}${size > partSize ? ', multipart' : ''})`);
  if (size <= partSize) return retry(key, () => put(c, key, fs.readFileSync(file), contentType));
  const t0 = Date.now();
  const { text } = await retry(`${key} start`, () => ossFetch(c, { method: 'POST', key, query: 'uploads', contentType, timeout: 60000 }));
  const uploadId = (text.match(/<UploadId>([^<]+)<\/UploadId>/) || [])[1];
  if (!uploadId) throw new Error(`no UploadId for ${key}: ${text.slice(0, 200)}`);
  const count = Math.ceil(size / partSize);
  const etags = new Array(count);
  const fh = await fs.promises.open(file, 'r');
  try {
    let next = 0;
    const worker = async () => {
      while (next < count) {
        const i = next++;
        const len = Math.min(partSize, size - i * partSize);
        const buf = Buffer.alloc(len);
        await fh.read(buf, 0, len, i * partSize);
        const query = `partNumber=${i + 1}&uploadId=${uploadId}`;
        const { res } = await retry(`${key} part ${i + 1}/${count}`, () => ossFetch(c, { method: 'PUT', key, query, body: buf, timeout: 10 * 60000 }));
        etags[i] = res.headers.get('etag');
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, count) }, worker));
  } finally {
    await fh.close();
  }
  const xml = `<CompleteMultipartUpload>${etags.map((e, i) => `<Part><PartNumber>${i + 1}</PartNumber><ETag>${e}</ETag></Part>`).join('')}</CompleteMultipartUpload>`;
  await retry(`${key} finish`, () => ossFetch(c, { method: 'POST', key, query: `uploadId=${uploadId}`, contentType: 'application/xml', body: xml, timeout: 120000 }));
  console.log(`put ${key} (${size} B, ${count} parts, ${((Date.now() - t0) / 1000).toFixed(0)} s)`);
}

/**
 * A presigned GET URL (signature version 1: unlike V4 it has no 7-day ceiling, so a catalog
 * stays valid for as long as you choose). The AccessKeyId appears in the URL; the secret does
 * not. Anyone with the URL can download that object until it expires.
 */
export function presign(c, key, days) {
  const expires = Math.floor(Date.now() / 1000) + Math.round(days * 86400);
  const resource = `/${c.bucket}/${key}`;
  const stringToSign = ['GET', '', '', String(expires), resource].join('\n');
  const sig = crypto.createHmac('sha1', c.accessKeySecret).update(stringToSign).digest('base64');
  const q = new URLSearchParams({ OSSAccessKeyId: c.accessKeyId, Expires: String(expires), Signature: sig });
  if (c.securityToken) q.set('security-token', c.securityToken);
  return `${c.endpoint}/${key.split('/').map(encodeURIComponent).join('/')}?${q}`;
}

