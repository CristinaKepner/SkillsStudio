import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { putFile, sizeOf } from '../scripts/oss-lib.mjs';

const config = { endpoint: 'https://example.invalid', bucket: 'test', accessKeyId: 'test', accessKeySecret: 'test' };
const start = () => new Response('<UploadId>example</UploadId>');
const chunk = 512 * 1024;
function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oss-upload-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'test.dmg');
  fs.writeFileSync(file, Buffer.alloc(chunk * 3 + 7, 42));
  return file;
}

test('OSS retries only the timed-out part and completes in part order', async (t) => {
  const file = fixture(t);
  const attempts = [0, 0, 0, 0];
  let active = 0, peak = 0, xml = '';
  t.mock.method(globalThis, 'fetch', async (url, { method, body }) => {
    if (url.endsWith('?uploads')) return start();
    if (method === 'POST') {
      xml = body;
      return new Response('<CompleteMultipartUploadResult/>');
    }
    const part = Number(new URL(url).searchParams.get('partNumber'));
    attempts[part - 1]++;
    peak = Math.max(peak, ++active);
    await new Promise((r) => setTimeout(r, 10));
    active--;
    assert.equal(body.length, part === 4 ? 7 : chunk);
    if (part === 2 && attempts[1] === 1) throw new DOMException('timed out', 'TimeoutError');
    return new Response(null, { headers: { ETag: '"part-' + part + '"' } });
  });
  await putFile(config, 'test.dmg', file, 'application/octet-stream');
  assert.deepEqual(attempts, [1, 2, 1, 1]);
  assert.ok(peak <= 3);
  assert.deepEqual(xml.match(/part-\d/g), ['part-1', 'part-2', 'part-3', 'part-4']);
});

test('OSS permission failures abort the multipart upload without completing it', async (t) => {
  const file = fixture(t);
  const methods = [];
  t.mock.method(globalThis, 'fetch', async (url, { method }) => {
    methods.push(method);
    if (url.endsWith('?uploads')) return start();
    if (method === 'DELETE') return new Response(null, { status: 204 });
    return new Response('<Code>AccessDenied</Code>', { status: 403 });
  });
  await assert.rejects(putFile(config, 'test.dmg', file, 'application/octet-stream', { concurrency: 1 }), /403 AccessDenied/);
  assert.deepEqual(methods, ['POST', 'PUT', 'DELETE']);
});

test('a rerun can tell an installer is already in the bucket', async (t) => {
  const seen = [];
  t.mock.method(globalThis, 'fetch', async (url, { method }) => {
    seen.push(method);
    if (String(url).endsWith('/there.dmg')) return new Response(null, { status: 200, headers: { 'content-length': '1234' } });
    if (String(url).endsWith('/broken.dmg')) throw new Error('network down');
    return new Response(null, { status: 404 });
  });
  assert.equal(await sizeOf(config, 'v/there.dmg'), 1234);
  assert.equal(await sizeOf(config, 'v/missing.dmg'), null);
  assert.equal(await sizeOf(config, 'v/broken.dmg'), null);
  assert.deepEqual(seen, ['HEAD', 'HEAD', 'HEAD']);
});
