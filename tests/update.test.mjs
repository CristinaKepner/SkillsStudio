import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

import { compareVersions, compareSystemVersions, parseVersion, defaultChannel, signFeed, openFeed, assetKey, assetKeyForFile, decide, keyIdOf } from '../src/main/update/feed.mjs';
import { UPDATE_PUBLIC_KEYS } from '../src/main/update/pubkey.mjs';

const rawOf = (pub) => pub.export({ type: 'spki', format: 'der' }).subarray(12).toString('base64');

test('versions sort like semver', () => {
  const asc = ['0.3.9', '0.4.0-alpha', '0.4.0-beta', '0.4.0-beta.2', '0.4.0-beta.9', '0.4.0-beta.10', '0.4.0-rc.1', '0.4.0', '0.4.1', '0.10.0', '1.0.0'];
  for (let i = 0; i < asc.length - 1; i++) {
    assert.equal(compareVersions(asc[i], asc[i + 1]), -1, `${asc[i]} < ${asc[i + 1]}`);
    assert.equal(compareVersions(asc[i + 1], asc[i]), 1, `${asc[i + 1]} > ${asc[i]}`);
  }
  assert.equal(compareVersions('v0.4.0-beta.10', '0.4.0-beta.10'), 0);
  assert.equal(compareVersions('1.0.0+build.5', '1.0.0'), 0);
  assert.equal(parseVersion('0.4'), null);
  assert.throws(() => compareVersions('latest', '0.1.0'));
  assert.equal(defaultChannel('0.4.0-beta.10'), 'beta');
  assert.equal(defaultChannel('0.4.0'), 'stable');
});

test('feeds open only with a matching key', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const other = crypto.generateKeyPairSync('ed25519');
  const feed = { version: '0.4.0-beta.11', assets: { 'darwin-arm64': { url: 'https://x.test/a.dmg' } } };
  const env = signFeed(feed, privateKey.export({ type: 'pkcs8', format: 'pem' }));
  assert.equal(env.keyId, keyIdOf(rawOf(publicKey)));
  assert.deepEqual(openFeed(JSON.stringify(env), [rawOf(publicKey)]), feed);
  // Rotation: any listed key will do.
  assert.deepEqual(openFeed(env, [rawOf(other.publicKey), rawOf(publicKey)]), feed);
  assert.throws(() => openFeed(env, [rawOf(other.publicKey)]), /signature/);
  assert.throws(() => openFeed(env, []), /no update key/);
  // Any change to the payload breaks the signature.
  const tampered = { ...env, payload: env.payload.replace('beta.11', 'beta.99') };
  assert.throws(() => openFeed(tampered, [rawOf(publicKey)]), /signature/);
  assert.throws(() => openFeed({ format: 2, payload: '{}', signature: '' }, [rawOf(publicKey)]), /not an update feed/);
  const bad = signFeed({ version: 'soon', assets: {} }, privateKey);
  assert.throws(() => openFeed(bad, [rawOf(publicKey)]), /valid version/);
});

test('the built-in public key is well formed', () => {
  assert.ok(UPDATE_PUBLIC_KEYS.length >= 1);
  for (const k of UPDATE_PUBLIC_KEYS) assert.equal(Buffer.from(k, 'base64').length, 32);
});

test('asset keys', () => {
  assert.equal(assetKey({ platform: 'darwin', arch: 'arm64' }), 'darwin-arm64');
  assert.equal(assetKey({ platform: 'darwin', arch: 'x64', translated: true }), 'darwin-arm64');
  assert.equal(assetKey({ platform: 'win32', arch: 'x64', portable: true }), 'win32-x64-portable');
  assert.equal(assetKeyForFile('SkillsLab-Studio-0.4.0-beta.10-arm64.dmg'), 'darwin-arm64');
  assert.equal(assetKeyForFile('SkillsLab-Studio-0.4.0-beta.10-x64.dmg'), 'darwin-x64');
  assert.equal(assetKeyForFile('SkillsLab-Studio-0.4.0-beta.10-setup-x64.exe'), 'win32-x64');
  assert.equal(assetKeyForFile('SkillsLab-Studio-0.4.0-beta.10-portable-x64.exe'), 'win32-x64-portable');
  assert.equal(assetKeyForFile('SkillsLab-Studio-0.4.0-x86_64.AppImage'), 'linux-x64');
  assert.equal(assetKeyForFile('beta.json'), null);
});

test('what to offer', () => {
  const feed = {
    version: '0.4.0-beta.11',
    page: 'https://example.test/releases/v0.4.0-beta.11',
    notes: { zh: ['剪辑更快'], en: ['Faster edits'] },
    assets: { 'darwin-arm64': { name: 'a.dmg', url: 'https://example.test/a.dmg', size: 5, sha256: 'ab' }, 'win32-x64': { url: 'http://insecure.test/b.exe' } },
  };
  const d = decide({ feed, current: '0.4.0-beta.10', key: 'darwin-arm64' });
  assert.equal(d.status, 'available');
  assert.equal(d.asset.url, 'https://example.test/a.dmg');
  assert.deepEqual(d.notes, ['剪辑更快']);
  assert.deepEqual(decide({ feed, current: '0.4.0-beta.10', key: 'darwin-arm64', lang: 'en' }).notes, ['Faster edits']);
  assert.equal(decide({ feed, current: '0.4.0-beta.11', key: 'darwin-arm64' }).status, 'none');
  assert.equal(decide({ feed, current: '0.4.0', key: 'darwin-arm64' }).status, 'none'); // never a downgrade
  assert.equal(decide({ feed, current: '0.4.0-beta.10', key: 'win32-x64' }).asset, null); // http refused
  assert.equal(decide({ feed, current: '0.4.0-beta.10', key: 'linux-x64' }).page, feed.page);
  assert.equal(decide({ feed, current: '0.4.0-beta.10', key: 'darwin-arm64', skippedVersion: '0.4.0-beta.11' }).skipped, true);
  const req = decide({ feed: { ...feed, minimumVersion: '0.4.0-beta.11' }, current: '0.4.0-beta.10', key: 'darwin-arm64', skippedVersion: '0.4.0-beta.11' });
  assert.equal(req.required, true);
  assert.equal(req.skipped, false); // a required update cannot be skipped
  // An OS too old for the update: no download, and nothing is forced.
  const os = { ...feed, minimumVersion: '0.4.0-beta.11', minimumSystemVersion: { darwin: '12.0.0' } };
  const old = decide({ feed: os, current: '0.4.0-beta.10', key: 'darwin-arm64', system: '11.7.10' });
  assert.equal(old.status, 'available');
  assert.equal(old.needsSystem, '12.0.0');
  assert.equal(old.asset, null);
  assert.equal(old.required, false);
  assert.equal(decide({ feed: os, current: '0.4.0-beta.10', key: 'darwin-arm64', system: '14.5.0' }).asset.url, 'https://example.test/a.dmg');
  assert.equal(decide({ feed: os, current: '0.4.0-beta.10', key: 'darwin-arm64' }).needsSystem, ''); // unknown OS: offer it
});

test('system versions', () => {
  assert.equal(compareSystemVersions('11.7.10', '12.0.0'), -1);
  assert.equal(compareSystemVersions('12', '12.0.0'), 0);
  assert.equal(compareSystemVersions('10.0.22631', '10.0.19041'), 1);
});
