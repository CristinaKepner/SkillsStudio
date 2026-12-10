// Build-time defaults: a presigned feed link per channel when the feeds sit on a private bucket.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const script = path.join(import.meta.dirname, '..', 'scripts', 'build-defaults.mjs');
function build(env) {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'defaults-test-')), 'defaults.json');
  execFileSync(process.execPath, [script, '--out', out], { env: { PATH: process.env.PATH, ...env }, stdio: 'pipe' });
  return JSON.parse(fs.readFileSync(out, 'utf8'));
}
const OSS = JSON.stringify({ region: 'oss-cn-shanghai', bucket: 'b', accessKeyId: 'AKID', accessKeySecret: 'not-a-real-secret' });

test('presigned feed links on a private bucket, without the secret', () => {
  const d = build({ GW: 'https://gw.example', OSS_CONFIG: OSS, OSS_PREFIX: '/sk/updates/' });
  assert.equal(d.gatewayURL, 'https://gw.example');
  assert.equal(d.updateURL, undefined);
  for (const ch of ['beta', 'stable']) {
    const u = new URL(d.updateFeeds[ch]);
    assert.equal(`${u.origin}${u.pathname}`, `https://b.oss-cn-shanghai.aliyuncs.com/sk/updates/${ch}.json`);
    assert.equal(u.searchParams.get('OSSAccessKeyId'), 'AKID');
    assert.ok(Number(u.searchParams.get('Expires')) > Date.now() / 1000 + 9 * 365 * 86400);
  }
  assert.ok(!JSON.stringify(d).includes('not-a-real-secret'));
});

test('a public update address wins over OSS links', () => {
  const d = build({ UP: 'https://cdn.example/sk', OSS_CONFIG: OSS, OSS_PREFIX: 'sk/' });
  assert.deepEqual(d, { updateURL: 'https://cdn.example/sk' });
  assert.deepEqual(build({}), {});
});
