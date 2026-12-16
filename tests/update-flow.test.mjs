// The updater's whole flow (check → download → install, and the report after a restart), with
// Electron replaced by tests/fixtures/electron-mock.mjs and a local feed and file server.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { register } from 'node:module';

const MOCK = new URL('./fixtures/electron-mock.mjs', import.meta.url).href;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(s, c, n) { return s === 'electron' ? { url: ${JSON.stringify(MOCK)}, shortCircuit: true } : n(s, c); }`)}`);

const { signFeed } = await import('../src/main/update/feed.mjs');
const { createUpdater } = await import('../src/main/update/updater.mjs');
await import('electron');
const m = globalThis.__electronMock;
process.getSystemVersion ||= () => '14.5.0';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sslab-flow-'));
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const body = crypto.randomBytes(64 * 1024);

async function world(version = '1.1.0') {
  const key = `${process.platform}-${process.arch}`;
  const srv = http.createServer((q, r) => {
    if (q.url.endsWith('.json')) return r.end(JSON.stringify(signFeed({ version, notes: { zh: ['更快'] }, assets: { [key]: { name: 'SkillsLab-Studio-1.1.0-setup-x64.exe', url: `http://127.0.0.1:${srv.address().port}/f.exe`, size: body.length, sha256: crypto.createHash('sha256').update(body).digest('hex') } } }, privateKey)));
    r.end(body);
  }).listen(0, '127.0.0.1');
  await new Promise((ok) => srv.on('listening', ok));
  return { srv, feed: `http://127.0.0.1:${srv.address().port}/{channel}.json` };
}

function fresh({ version = '1.0.0', userData = tmp() } = {}) {
  Object.assign(m, { version, userData, dialogs: [], answers: [], opened: [], paths: [], quits: 0, handlers: {} });
  const store = { autoCheckUpdates: true, updateChannel: '', skippedVersion: '', lastUpdateCheck: '' };
  return { store, settings: { get: (k) => store[k], set: (p) => Object.assign(store, p) }, userData };
}

// The built-in key is swapped for the test key by signing with a key the module trusts: the test
// passes its public key through the same list the app uses.
const pub = publicKey.export({ type: 'spki', format: 'der' }).subarray(12).toString('base64');
const { UPDATE_PUBLIC_KEYS } = await import('../src/main/update/pubkey.mjs');
UPDATE_PUBLIC_KEYS.push(pub);

async function until(fn, ms = 5000) {
  const t0 = Date.now();
  while (!fn()) {
    if (Date.now() - t0 > ms) throw new Error('timed out');
    await sleep(20);
  }
}

test('Windows installer: download, install on quit, the new version reports it', async () => {
  const w = await world();
  process.env.SKILLSLAB_UPDATE_FEED = w.feed;
  try {
    const { settings, userData } = fresh();
    const spawned = [];
    const u = createUpdater({ settings, defaults: () => ({}), emit: () => {}, win: () => null, testing: { mode: 'nsis', spawn: (cmd, args) => (spawned.push([cmd, ...args]), { unref() {} }) } });
    u.start();
    m.answers.push(0, 1); // "download and install", then "install on quit"
    await u.check({ dialogs: 'offer' });
    assert.equal(m.dialogs[0].buttons[0], '下载并安装');
    await until(() => u.state().installOnQuit);
    assert.equal(u.state().download.status, 'ready');
    assert.equal(m.dialogs[1].buttons.join('|'), '重启并安装|退出时安装');
    assert.equal(spawned.length, 0);
    m.handlers['before-quit'].forEach((f) => f());
    assert.equal(spawned.length, 1);
    assert.match(spawned[0][0], /SkillsLab-Studio-1\.1\.0-setup-x64\.exe$/);
    assert.deepEqual(spawned[0].slice(1), ['--updated', '/S']);
    // The installer ran; the new version starts.
    const next = fresh({ version: '1.1.0', userData });
    const states = [];
    const u2 = createUpdater({ settings: next.settings, defaults: () => ({}), emit: (e) => states.push(e.state), win: () => ({ isDestroyed: () => false, webContents: { isLoading: () => false, executeJavaScript: async () => 'zh' } }), testing: { mode: 'nsis', spawn: () => ({}) } });
    u2.start();
    await until(() => states.some((s) => s.lastInstall));
    assert.deepEqual(states.at(-1).lastInstall, { outcome: 'installed', version: '1.1.0', from: '1.0.0', note: '' });
    assert.ok(fs.existsSync(path.join(userData, 'updates', 'started-1.1.0')));
    assert.ok(!fs.existsSync(path.join(userData, 'updates', '1.1.0')), 'the used download is cleaned up');
    assert.equal(m.dialogs.length, 0, 'a good install shows no dialog');
  } finally {
    w.srv.close();
  }
});

test('macOS bundle: restart and install swaps through the script; busy asks first', async () => {
  const w = await world();
  process.env.SKILLSLAB_UPDATE_FEED = w.feed;
  try {
    const { settings } = fresh();
    const spawned = [];
    // macOS tools: the "dmg" mounts a valid 1.1.0 app.
    const run = async (cmd, args) => {
      const tool = path.basename(cmd);
      if (tool === 'hdiutil' && args[0] === 'attach') {
        const c = path.join(args[args.indexOf('-mountpoint') + 1], 'SkillsLab Studio.app', 'Contents');
        fs.mkdirSync(c, { recursive: true });
        fs.writeFileSync(path.join(c, 'Info.plist'), JSON.stringify({ CFBundleIdentifier: 'studio.skillslab.app', CFBundleShortVersionString: '1.1.0' }));
      } else if (tool === 'ditto') fs.cpSync(args[0], args[1], { recursive: true });
      else if (tool === 'PlistBuddy') {
        const k = args[1].replace('Print :', '');
        if (args[2] === path.join('/Applications/SkillsLab Studio.app', 'Contents', 'Info.plist')) return { stdout: 'studio.skillslab.app\n' }; // Never read a real installation.
        return { stdout: JSON.parse(fs.readFileSync(args[2], 'utf8'))[k] + '\n' };
      }
      return { stdout: '' };
    };
    let busy = true;
    const u = createUpdater({ settings, defaults: () => ({}), emit: () => {}, win: () => null, busy: () => busy, testing: { mode: 'bundle', execPath: '/Applications/SkillsLab Studio.app/Contents/MacOS/SkillsLab Studio', spawn: (cmd, args) => (spawned.push([cmd, ...args]), { unref() {} }), run } });
    u.start();
    m.answers.push(0, 1); // download; then "install on quit" (the ready dialog warns it is busy)
    await u.check({ dialogs: 'offer' });
    await until(() => u.state().download?.status === 'ready' && m.dialogs.length === 2);
    assert.match(m.dialogs[1].detail, /任务在运行/);
    // The settings button while busy: asked first; choosing "install on quit" spawns nothing.
    m.answers.push(1);
    await u.install();
    assert.equal(spawned.length, 0);
    assert.equal(m.quits, 0);
    // Not busy any more: restart and install.
    busy = false;
    await u.install();
    assert.equal(spawned.length, 1);
    assert.equal(spawned[0][0], '/bin/sh');
    assert.equal(spawned[0][3], '/Applications/SkillsLab Studio.app');
    assert.match(spawned[0][4], /1\.1\.0[/\\]staged[/\\]SkillsLab Studio\.app$/);
    assert.equal(spawned[0][8], '1'); // relaunch
    await sleep(10);
    assert.equal(m.quits, 1);
    // The quit that follows does not start a second install.
    m.handlers['before-quit'].forEach((f) => f());
    assert.equal(spawned.length, 1);
  } finally {
    w.srv.close();
  }
});

test('a rolled-back install is reported on the next start; a bad download is refused', async () => {
  const { settings, userData } = fresh({ version: '1.0.0' });
  const dir = path.join(userData, 'updates');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'pending.json'), JSON.stringify({ mode: 'bundle', version: '1.1.0', from: '1.0.0', relaunch: true }));
  fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify({ status: 'rolled-back', note: 'the new version did not start' }));
  const states = [];
  const u = createUpdater({ settings, defaults: () => ({}), emit: (e) => states.push(e.state), win: () => ({ isDestroyed: () => false, webContents: { isLoading: () => false, executeJavaScript: async () => 'zh' } }), testing: { mode: 'bundle' } });
  u.start();
  await until(() => m.dialogs.length === 1);
  assert.equal(m.dialogs[0].message, '更新没有装上');
  assert.match(m.dialogs[0].detail, /1\.1\.0 没能正常启动，已经换回 1\.0\.0/);
  assert.ok(!fs.existsSync(path.join(dir, 'pending.json')));

  // A file that does not match the feed.
  const srv = http.createServer((q, r) => {
    if (q.url.endsWith('.json')) return r.end(JSON.stringify(signFeed({ version: '1.2.0', assets: { [`${process.platform}-${process.arch}`]: { name: 'x.exe', url: `http://127.0.0.1:${srv.address().port}/x.exe`, size: body.length, sha256: '0'.repeat(64) } } }, privateKey)));
    r.end(body);
  }).listen(0, '127.0.0.1');
  await new Promise((ok) => srv.on('listening', ok));
  try {
    process.env.SKILLSLAB_UPDATE_FEED = `http://127.0.0.1:${srv.address().port}/{channel}.json`;
    const f = fresh();
    const u2 = createUpdater({ settings: f.settings, defaults: () => ({}), emit: () => {}, win: () => null, testing: { mode: 'nsis', spawn: () => assert.fail('must not install') } });
    m.answers.push(0);
    await u2.check({ dialogs: 'offer' });
    await until(() => u2.state().download?.status === 'error');
    assert.match(u2.state().download.error, /sha256/);
    await until(() => m.dialogs.length === 2);
    assert.equal(m.dialogs[1].message, '更新没能下载');
  } finally {
    srv.close();
  }
});
