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
  const res = await fetch(`${c.endpoint}/${key.split('/').map(encodeURIComponent).join('/')}`, { method: 'PUT', headers, body, signal: AbortSignal.timeout(120000) });
  if (!res.ok) throw httpError('PUT', key, res, await res.text());
  console.log(`put ${key} (${body.length} B)`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function httpError(method, key, res, text) {
  const code = text.match(/<Code>([\w.-]+)<\/Code>/)?.[1] || 'OSS error';
  return Object.assign(new Error(`${method} ${key} -> ${res.status} ${code}`), { status: res.status });
}
async function retry(what, fn, tries = 6) {
  for (let t = 1; ; t++) {
    try {
      return await fn();
    } catch (e) {
      if (t >= tries || (e.status >= 400 && e.status < 500 && ![408, 429].includes(e.status))) throw e;
      console.log(`  ${what}: ${e.cause?.code || e.message.split('\n')[0]}; retry ${t}`);
      await sleep(Math.min(16000, 1000 * 2 ** (t - 1)) + Math.floor(Math.random() * 750));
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
  const text = await res.text();
  if (!res.ok) throw httpError(method, key, res, text);
  return { res, text };
}

/** One object's bytes (V1 header signature). */
export async function getObject(c, key, { timeout = 120000 } = {}) {
  const url = `${c.endpoint}/${key.split('/').map(encodeURIComponent).join('/')}`;
  const res = await retry(`GET ${key}`, async () => {
    const r = await fetch(url, { headers: signV1(c, { method: 'GET', key }), signal: AbortSignal.timeout(timeout) });
    if (!r.ok) throw httpError('GET', key, r, await r.text());
    return r;
  });
  return Buffer.from(await res.arrayBuffer());
}

/** Every [key, bytes] under a prefix (ListObjects; prefix and marker are not signed sub-resources). */
export async function listKeys(c, prefix) {
  const out = [];
  for (let marker = ''; ;) {
    const q = new URLSearchParams({ prefix, 'max-keys': '1000', ...(marker ? { marker } : {}) });
    const text = await retry(`LIST ${prefix}`, async () => {
      const r = await fetch(`${c.endpoint}/?${q}`, { headers: signV1(c, { method: 'GET', key: '' }), signal: AbortSignal.timeout(60000) });
      const t = await r.text();
      if (!r.ok) throw httpError('LIST', prefix, r, t);
      return t;
    });
    for (const m of text.matchAll(/<Contents>[\s\S]*?<Key>([^<]+)<\/Key>[\s\S]*?<Size>(\d+)<\/Size>[\s\S]*?<\/Contents>/g)) out.push([m[1].replace(/&amp;/g, '&'), Number(m[2])]);
    if (!/<IsTruncated>true<\/IsTruncated>/.test(text)) return out;
    marker = text.match(/<NextMarker>([^<]+)<\/NextMarker>/)[1].replace(/&amp;/g, '&');
  }
}

/**
 * Upload a file of any size. Large files go up in parts, several at a time, each part retried on
 * its own: one request for a whole installer over a slow, far link (a CI runner abroad to a
 * bucket in China) is what times out.
 */
// Keep each request well below undici's header timeout, even on slow cross-region routes.
// OSS permits at most 10,000 parts. Only the last part may be smaller than 100 KiB.
export async function putFile(c, key, file, contentType, { partSize = 512 * 1024, concurrency = 3 } = {}) {
  const size = fs.statSync(file).size;
  if (!Number.isSafeInteger(partSize) || partSize < 1 || !Number.isSafeInteger(concurrency) || concurrency < 1) {
    throw new Error('Invalid multipart settings');
  }
  partSize = Math.max(partSize, 100 * 1024, Math.ceil(size / 10000));
  if (DRY) return console.log(`DRY put ${key} (${size} B, ${contentType}${size > partSize ? ', multipart' : ''})`);
  if (size <= partSize) return retry(key, () => put(c, key, fs.readFileSync(file), contentType));
  const t0 = Date.now();
  const count = Math.ceil(size / partSize);
  console.log(`Uploading ${key}: ${count} parts, ${partSize} B per part, ${concurrency} workers`);
  const { text } = await retry(`${key} start`, () => ossFetch(c, { method: 'POST', key, query: 'uploads', contentType, timeout: 60000 }));
  const uploadId = text.match(/<UploadId>([^<]+)<\/UploadId>/)?.[1];
  if (!uploadId) throw new Error(`no UploadId for ${key}`);
  const query = `uploadId=${uploadId}`;
  const etags = new Array(count);
  let next = 0, done = 0, failed = false;
  try {
    const fh = await fs.promises.open(file, 'r');
    try {
      const worker = async () => {
        try {
          while (!failed && next < count) {
            const i = next++;
            const len = Math.min(partSize, size - i * partSize);
            const buf = Buffer.alloc(len);
            const { bytesRead } = await fh.read(buf, 0, len, i * partSize);
            if (bytesRead !== len) throw new Error(`Short read: ${key} part ${i + 1}`);
            etags[i] = await retry(`${key} part ${i + 1}/${count}`, async () => {
              const { res } = await ossFetch(c, { method: 'PUT', key, query: `partNumber=${i + 1}&${query}`, body: buf, timeout: 60000 });
              const etag = res.headers.get('etag');
              if (!etag) throw new Error('Missing part ETag');
              return etag;
            });
            if (++done % 25 === 0 || done === count) console.log(`${key}: ${done}/${count} parts uploaded`);
          }
        } catch (error) {
          failed = true;
          throw error;
        }
      };
      // Let in-flight workers settle before closing their shared file or aborting the upload.
      const results = await Promise.allSettled(Array.from({ length: Math.min(concurrency, count) }, worker));
      const failure = results.find((r) => r.status === 'rejected');
      if (failure) throw failure.reason;
    } finally {
      await fh.close();
    }
    const xml = `<CompleteMultipartUpload>${etags.map((e, i) => `<Part><PartNumber>${i + 1}</PartNumber><ETag>${e}</ETag></Part>`).join('')}</CompleteMultipartUpload>`;
    const result = await retry(`${key} finish`, () => ossFetch(c, { method: 'POST', key, query, contentType: 'application/xml', body: xml, timeout: 120000 }));
    if (!result.text.includes('<CompleteMultipartUploadResult')) throw new Error(`OSS did not confirm completion for ${key}`);
  } catch (error) {
    await ossFetch(c, { method: 'DELETE', key, query, timeout: 15000 }).catch(() => console.warn(`Could not abort multipart upload for ${key}`));
    throw error;
  }
  console.log(`put ${key} (${size} B, ${count} parts, ${((Date.now() - t0) / 1000).toFixed(0)} s)`);
}

/** Size of an object already in the bucket, or null when it is not there (or cannot be asked). */
export async function sizeOf(c, key) {
  if (DRY) return null;
  try {
    const url = `${c.endpoint}/${key.split('/').map(encodeURIComponent).join('/')}`;
    const res = await fetch(url, { method: 'HEAD', headers: signV1(c, { method: 'HEAD', key }), signal: AbortSignal.timeout(15000) });
    const n = Number(res.headers.get('content-length'));
    return res.ok && Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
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

