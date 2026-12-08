import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';

import { downloadAsset, safeName } from '../src/main/update/download.mjs';
import { installMode, bundlePath, stageMac, verifyMacApp, launchMacSwap, launchNsis, nsisArgs, settle, markStarted, cleanOld } from '../src/main/update/install.mjs';
import { compareVersions } from '../src/main/update/feed.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sslab-upd-'));
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function serve(body) {
  const srv = http.createServer((q, r) => {
    if (q.url === '/slow') {
      r.write(body.subarray(0, 10));
      return; // never finishes
    }
    r.setHeader('content-length', body.length);
    r.end(body);
  }).listen(0, '127.0.0.1');
  await new Promise((ok) => srv.on('listening', ok));
  return { srv, base: `http://127.0.0.1:${srv.address().port}` };
}

test('download: verified, reused, refused when it does not match, cancellable', async () => {
  const body = crypto.randomBytes(300 * 1024);
  const { srv, base } = await serve(body);
  const dir = tmp();
  try {
    const asset = { name: 'SkillsLab-Studio-1.0.0-arm64.dmg', url: `${base}/a.dmg`, size: body.length, sha256: sha(body) };
    const seen = [];
    const file = await downloadAsset({ asset, dir, onProgress: (p) => seen.push(p) });
    assert.equal(path.basename(file), asset.name);
    assert.deepEqual(fs.readFileSync(file), body);
    assert.equal(seen.at(-1).got, body.length);
    assert.ok(!fs.existsSync(`${file}.part`));
    // Already there and intact: not fetched again.
    srv.removeAllListeners('request');
    srv.on('request', () => assert.fail('fetched again'));
    assert.equal(await downloadAsset({ asset, dir }), file);
    srv.removeAllListeners('request');
    srv.on('request', (q, r) => (q.url === '/slow' ? r.write(body.subarray(0, 10)) : r.end(body)));
    // Wrong checksum: thrown away.
    const d2 = tmp();
    await assert.rejects(downloadAsset({ asset: { ...asset, sha256: sha(Buffer.from('x')) }, dir: d2 }), /sha256/);
    assert.deepEqual(fs.readdirSync(d2), []);
    // Wrong size.
    await assert.rejects(downloadAsset({ asset: { ...asset, size: body.length + 1 }, dir: d2 }), /incomplete/);
    await assert.rejects(downloadAsset({ asset: { ...asset, size: 100 }, dir: d2 }), /larger/);
    // No checksum in the feed: refused before downloading.
    await assert.rejects(downloadAsset({ asset: { ...asset, sha256: '' }, dir: d2 }), /checksum/);
    // Cancel.
    const ac = new AbortController();
    const p = downloadAsset({ asset: { ...asset, url: `${base}/slow` }, dir: d2, signal: ac.signal });
    setTimeout(() => ac.abort(), 200);
    await assert.rejects(p, (e) => e.cancelled === true);
    assert.deepEqual(fs.readdirSync(d2), []);
  } finally {
    srv.closeAllConnections?.();
    srv.close();
  }
  assert.equal(safeName('../../etc/passwd'), 'passwd');
  assert.equal(safeName('a b.exe'), 'a_b.exe');
});

test('install mode per platform and location', () => {
  const yes = () => true;
  const no = () => false;
  assert.equal(bundlePath('/Applications/SkillsLab Studio.app/Contents/MacOS/SkillsLab Studio'), '/Applications/SkillsLab Studio.app');
  assert.equal(bundlePath('/usr/bin/electron'), null);
  assert.equal(installMode({ platform: 'win32' }), 'nsis');
  assert.equal(installMode({ platform: 'win32', portable: true }), 'browser');
  assert.equal(installMode({ platform: 'linux', execPath: '/opt/x' }), 'browser');
  const mac = '/Applications/SkillsLab Studio.app/Contents/MacOS/SkillsLab Studio';
  assert.equal(installMode({ platform: 'darwin', execPath: mac, writable: yes }), 'bundle');
  assert.equal(installMode({ platform: 'darwin', execPath: mac, writable: no }), 'open');
  assert.equal(installMode({ platform: 'darwin', execPath: '/private/var/folders/x/AppTranslocation/ABC/d/SkillsLab Studio.app/Contents/MacOS/SkillsLab Studio', writable: yes }), 'open');
  assert.deepEqual(nsisArgs(true), ['--updated', '/S', '--force-run']);
  assert.deepEqual(nsisArgs(false), ['--updated', '/S']);
});

// A stand-in for the macOS tools: hdiutil "mounts" by copying a fake app into the mount point.
function fakeMacTools({ id = 'studio.skillslab.app', version = '1.1.0', badSignature = false } = {}) {
  const calls = [];
  const run = async (cmd, args) => {
    calls.push([path.basename(cmd), ...args]);
    const tool = path.basename(cmd);
    if (tool === 'hdiutil' && args[0] === 'attach') {
      const mnt = args[args.indexOf('-mountpoint') + 1];
      const app = path.join(mnt, 'SkillsLab Studio.app', 'Contents');
      fs.mkdirSync(path.join(app, 'Resources'), { recursive: true });
      fs.writeFileSync(path.join(app, 'Info.plist'), JSON.stringify({ CFBundleIdentifier: id, CFBundleShortVersionString: version }));
      fs.symlinkSync('/Applications', path.join(mnt, 'Applications'));
    } else if (tool === 'hdiutil' && args[0] === 'detach') {
      fs.rmSync(args[1], { recursive: true, force: true });
      fs.mkdirSync(args[1]);
    } else if (tool === 'ditto') {
      fs.cpSync(args[0], args[1], { recursive: true });
    } else if (tool === 'PlistBuddy') {
      const key = args[1].replace('Print :', '');
      return { stdout: JSON.parse(fs.readFileSync(args[2], 'utf8'))[key] + '\n' };
    } else if (tool === 'codesign' && badSignature) throw new Error('codesign: invalid signature');
    return { stdout: '' };
  };
  return { run, calls };
}

test('macOS staging: copied out of the dmg and checked', async () => {
  const dir = tmp();
  const { run, calls } = fakeMacTools();
  const staged = await stageMac({ dmg: '/x.dmg', version: '1.1.0', id: 'studio.skillslab.app', dir, run });
  assert.equal(staged, path.join(dir, 'staged', 'SkillsLab Studio.app'));
  assert.ok(fs.existsSync(path.join(staged, 'Contents', 'Info.plist')));
  assert.deepEqual(calls.map((c) => c[0] + (c[1] && !path.isAbsolute(c[1]) ? ' ' + c[1] : '')), ['hdiutil attach', 'ditto', 'hdiutil detach', 'PlistBuddy -c', 'PlistBuddy -c', 'codesign --verify', 'xattr -dr']);
  assert.ok(!fs.readdirSync(dir).some((n) => n.startsWith('mnt-')), 'mount point removed');
  // Wrong app, wrong version, broken signature: refused.
  await assert.rejects(stageMac({ dmg: '/x.dmg', version: '1.1.0', id: 'studio.skillslab.app', dir: tmp(), run: fakeMacTools({ id: 'com.evil' }).run }), /not studio\.skillslab\.app/);
  await assert.rejects(stageMac({ dmg: '/x.dmg', version: '1.1.0', id: 'studio.skillslab.app', dir: tmp(), run: fakeMacTools({ version: '1.0.9' }).run }), /expected 1\.1\.0/);
  await assert.rejects(stageMac({ dmg: '/x.dmg', version: '1.1.0', id: 'studio.skillslab.app', dir: tmp(), run: fakeMacTools({ badSignature: true }).run }), /signature/);
  // The version inside app.asar wins over the plist.
  const app = path.join(dir, 'staged', 'SkillsLab Studio.app');
  const readFile = (p, e) => (p.endsWith(path.join('app.asar', 'package.json')) ? JSON.stringify({ version: '1.1.0-beta.2' }) : fs.readFileSync(p, e));
  await verifyMacApp({ app, version: '1.1.0-beta.2', id: 'studio.skillslab.app', run, readFile });
});

test('Windows: the installer is started silently and the result read on the next start', () => {
  const dir = tmp();
  const spawned = [];
  launchNsis({ updatesDir: dir, installer: 'C:\\u\\setup.exe', version: '1.1.0', from: '1.0.0', relaunch: true, spawn: (cmd, args, o) => (spawned.push({ cmd, args, o }), { unref() {} }) });
  assert.deepEqual(spawned[0].args, ['--updated', '/S', '--force-run']);
  assert.equal(spawned[0].o.detached, true);
  // Installed: the new version starts.
  const ok = settle({ updatesDir: dir, current: '1.1.0' });
  assert.equal(ok.outcome, 'installed');
  markStarted({ updatesDir: dir, version: '1.1.0', pending: ok });
  assert.equal(settle({ updatesDir: dir, current: '1.1.0' }), null);
  // Not installed: the old version starts again; the failure is reported once.
  launchNsis({ updatesDir: dir, installer: 'C:\\u\\setup.exe', version: '1.2.0', from: '1.1.0', relaunch: true, spawn: () => ({}) });
  const bad = settle({ updatesDir: dir, current: '1.1.0' });
  assert.equal(bad.outcome, 'failed');
  assert.equal(bad.installer, 'C:\\u\\setup.exe');
  assert.equal(settle({ updatesDir: dir, current: '1.1.0' }), null);
});

test('old downloads are cleaned up', () => {
  const dir = tmp();
  for (const n of ['0.9.0', '1.0.0', '1.1.0', 'previous', 'started-0.9.0', 'started-1.0.0', 'install.log']) fs.mkdirSync(path.join(dir, n), { recursive: true });
  cleanOld({ updatesDir: dir, current: '1.0.0', compare: compareVersions });
  assert.deepEqual(fs.readdirSync(dir).sort(), ['1.1.0', 'install.log', 'previous', 'started-1.0.0']);
});

// ---------- the real swap script, under /bin/sh ----------

function macWorld() {
  const root = tmp();
  const apps = path.join(root, 'Applications');
  const target = path.join(apps, 'SkillsLab Studio.app');
  fs.mkdirSync(path.join(target, 'Contents', 'MacOS'), { recursive: true });
  fs.writeFileSync(path.join(target, 'Contents', 'version'), 'old');
  const updatesDir = path.join(root, 'userData', 'updates');
  const staged = path.join(updatesDir, '1.1.0', 'staged', 'SkillsLab Studio.app');
  fs.mkdirSync(path.join(staged, 'Contents', 'MacOS'), { recursive: true });
  fs.writeFileSync(path.join(staged, 'Contents', 'version'), 'new');
  return { root, target, updatesDir, staged };
}

// `open` stand-in: records what it opened; "starts" the new version by writing the started marker.
function fakeOpen(root, { starts }) {
  const opener = path.join(root, 'open.sh');
  const opened = path.join(root, 'opened.txt');
  fs.writeFileSync(opener, `#!/bin/sh\necho "$1:$(cat "$1/Contents/version")" >> "${opened}"\n${starts ? `[ "$(cat "$1/Contents/version")" = new ] && date > "${starts}"` : ''}\n`, { mode: 0o755 });
  return { opener, opened };
}

async function waitFor(file, ms = 15000) {
  const t0 = Date.now();
  while (!fs.existsSync(file)) {
    if (Date.now() - t0 > ms) throw new Error(`timed out waiting for ${file}`);
    await sleep(100);
  }
  await sleep(150);
}

const hasSh = (() => {
  try {
    execFileSync('/bin/sh', ['-c', 'command -v pkill >/dev/null && sleep 0.01']);
    return true;
  } catch {
    return false;
  }
})();

test('swap script: replaces the app after it quits and opens the new one', { skip: !hasSh }, async () => {
  const w = macWorld();
  const started = path.join(w.updatesDir, 'started-1.1.0');
  const { opener, opened } = fakeOpen(w.root, { starts: started });
  const old = spawn('sleep', ['1']); // the running app
  const { backup } = launchMacSwap({ updatesDir: w.updatesDir, pid: old.pid, target: w.target, staged: w.staged, version: '1.1.0', from: '1.0.0', relaunch: true, spawn, env: { ...process.env, SSLAB_UPDATE_OPEN: opener } });
  // Nothing moves while the old app runs.
  await sleep(300);
  assert.equal(fs.readFileSync(path.join(w.target, 'Contents', 'version'), 'utf8'), 'old');
  await waitFor(path.join(w.updatesDir, 'result.json'));
  await sleep(500);
  const r = JSON.parse(fs.readFileSync(path.join(w.updatesDir, 'result.json'), 'utf8'));
  assert.equal(r.status, 'installed');
  assert.equal(fs.readFileSync(path.join(w.target, 'Contents', 'version'), 'utf8'), 'new');
  assert.ok(!fs.existsSync(w.staged));
  assert.ok(!fs.existsSync(backup), 'old bundle removed once the new one started');
  assert.match(fs.readFileSync(opened, 'utf8'), /:new/);
  // The new version, on start, finds the install done.
  const s = settle({ updatesDir: w.updatesDir, current: '1.1.0' });
  assert.equal(s.outcome, 'installed');
});

test('swap script: puts the old app back if the new one does not start', { skip: !hasSh }, async () => {
  const w = macWorld();
  const { opener, opened } = fakeOpen(w.root, { starts: null });
  const old = spawn('sleep', ['0.3']);
  launchMacSwap({ updatesDir: w.updatesDir, pid: old.pid, target: w.target, staged: w.staged, version: '1.1.0', from: '1.0.0', relaunch: true, spawn, env: { ...process.env, SSLAB_UPDATE_OPEN: opener, SSLAB_UPDATE_WAIT_START: '8' } });
  await waitFor(path.join(w.updatesDir, 'result.json'), 20000);
  await sleep(500);
  const r = JSON.parse(fs.readFileSync(path.join(w.updatesDir, 'result.json'), 'utf8'));
  assert.equal(r.status, 'rolled-back');
  assert.equal(fs.readFileSync(path.join(w.target, 'Contents', 'version'), 'utf8'), 'old');
  assert.deepEqual(fs.readFileSync(opened, 'utf8').trim().split('\n').map((l) => l.split(':').pop()), ['new', 'old']);
  // The old version starts again and is told.
  const s = settle({ updatesDir: w.updatesDir, current: '1.0.0' });
  assert.equal(s.outcome, 'rolled-back');
  assert.match(s.note, /did not start/);
});

test('swap script: install on quit swaps without opening anything', { skip: !hasSh }, async () => {
  const w = macWorld();
  const { opener, opened } = fakeOpen(w.root, { starts: null });
  const old = spawn('sleep', ['0.3']);
  const { backup } = launchMacSwap({ updatesDir: w.updatesDir, pid: old.pid, target: w.target, staged: w.staged, version: '1.1.0', from: '1.0.0', relaunch: false, spawn, env: { ...process.env, SSLAB_UPDATE_OPEN: opener } });
  await waitFor(path.join(w.updatesDir, 'result.json'));
  assert.equal(JSON.parse(fs.readFileSync(path.join(w.updatesDir, 'result.json'), 'utf8')).status, 'swapped');
  assert.equal(fs.readFileSync(path.join(w.target, 'Contents', 'version'), 'utf8'), 'new');
  assert.ok(!fs.existsSync(opened));
  assert.ok(fs.existsSync(backup), 'old bundle kept until the new one starts');
  // Next launch of the new version: marks started and drops the old bundle.
  const s = settle({ updatesDir: w.updatesDir, current: '1.1.0' });
  assert.equal(s.outcome, 'installed');
  markStarted({ updatesDir: w.updatesDir, version: '1.1.0', pending: s });
  assert.ok(!fs.existsSync(backup));
  assert.equal(settle({ updatesDir: w.updatesDir, current: '1.1.0' }), null);
});
