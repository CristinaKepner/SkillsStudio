// Installing a downloaded update.
//
// Windows (installed copy): the NSIS installer runs silently with --updated once the app quits, into
// the folder it was installed in, and starts the app again with --force-run.
// macOS: the new app is copied out of the dmg next to the updates folder and checked (bundle id,
// version, code signature) while the old one still runs. A small shell script waits for the app to
// quit, moves the old bundle aside, moves the new one into its place and opens it. If the new
// version has not said it started within two minutes, the script puts the old one back. The old
// bundle is deleted only once the new one has started.
// Copies that cannot replace themselves (the Windows portable exe, a Mac app the user cannot write,
// or one macOS is running from a quarantine copy) download and verify the file, then hand it over.
//
// Commands go through injected `run` / `spawn`, so the logic runs under `node --test` anywhere.

import fs from 'node:fs';
import path from 'node:path';

/** /Applications/X.app from /Applications/X.app/Contents/MacOS/X, else null. */
export function bundlePath(execPath) {
  const m = String(execPath || '').match(/^(.*?\.app)\/Contents\/MacOS\/[^/]+$/);
  return m ? m[1] : null;
}

/**
 * Delete a folder that may hold an app bundle. Electron's fs treats .asar files as folders, which
 * breaks a recursive delete; process.noAsar turns that off for the moment (plain Node ignores it).
 */
export function rmrf(p) {
  const prev = process.noAsar;
  process.noAsar = true;
  try {
    fs.rmSync(p, { recursive: true, force: true });
  } finally {
    process.noAsar = prev;
  }
}

const canWrite = (p) => {
  try {
    fs.accessSync(p, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
};

/**
 * How this copy can take an update: 'nsis' (Windows installer, silent), 'bundle' (macOS, swap the
 * app), 'open' (macOS, download then open the dmg for the user), 'browser' (open the link).
 */
export function installMode({ platform, portable = false, execPath = '', writable = canWrite }) {
  if (platform === 'win32') return portable ? 'browser' : 'nsis';
  if (platform === 'darwin') {
    const app = bundlePath(execPath);
    if (!app) return 'browser';
    // Launched from Downloads without moving it: macOS runs a read-only copy somewhere random.
    if (app.includes('/AppTranslocation/')) return 'open';
    return writable(path.dirname(app)) && writable(app) ? 'bundle' : 'open';
  }
  return 'browser';
}

// ---------- macOS ----------

const plistGet = async (run, plist, key) => (await run('/usr/libexec/PlistBuddy', ['-c', `Print :${key}`, plist])).stdout.trim();

/** The bundle's version: its package.json (inside app.asar, readable from Electron) or Info.plist. */
async function appVersion({ app, run, readFile }) {
  try {
    const v = JSON.parse(readFile(path.join(app, 'Contents', 'Resources', 'app.asar', 'package.json'), 'utf8')).version;
    if (v) return String(v);
  } catch {}
  try {
    const v = JSON.parse(readFile(path.join(app, 'Contents', 'Resources', 'app', 'package.json'), 'utf8')).version;
    if (v) return String(v);
  } catch {}
  return plistGet(run, path.join(app, 'Contents', 'Info.plist'), 'CFBundleShortVersionString');
}

export async function bundleId({ app, run }) {
  return plistGet(run, path.join(app, 'Contents', 'Info.plist'), 'CFBundleIdentifier');
}

/** Refuse a bundle that is not this app, not the expected version, or not intact. */
export async function verifyMacApp({ app, version, id, run, readFile = fs.readFileSync }) {
  const got = await bundleId({ app, run });
  if (id && got !== id) throw new Error(`the downloaded app is ${got}, not ${id}`);
  const v = await appVersion({ app, run, readFile });
  if (v !== version) throw new Error(`the downloaded app is version ${v}, expected ${version}`);
  await run('codesign', ['--verify', '--deep', '--strict', app]);
}

/**
 * Copy the app out of the dmg into <dir>/staged/ and check it. Returns the staged bundle's path.
 */
export async function stageMac({ dmg, version, id, dir, run, readFile = fs.readFileSync }) {
  fs.mkdirSync(dir, { recursive: true });
  const mnt = fs.mkdtempSync(path.join(dir, 'mnt-'));
  const stagedDir = path.join(dir, 'staged');
  let staged = null;
  await run('hdiutil', ['attach', '-nobrowse', '-noautoopen', '-readonly', '-mountpoint', mnt, dmg]);
  try {
    const name = fs.readdirSync(mnt).find((n) => n.endsWith('.app') && !fs.lstatSync(path.join(mnt, n)).isSymbolicLink());
    if (!name) throw new Error('no app inside the downloaded dmg');
    rmrf(stagedDir);
    fs.mkdirSync(stagedDir, { recursive: true });
    staged = path.join(stagedDir, name);
    // ditto keeps symlinks, permissions, extended attributes and the code signature intact.
    await run('ditto', [path.join(mnt, name), staged]);
  } finally {
    await run('hdiutil', ['detach', mnt, '-quiet']).catch(() => run('hdiutil', ['detach', mnt, '-force', '-quiet'])).catch(() => {});
    rmrf(mnt);
  }
  await verifyMacApp({ app: staged, version, id, run, readFile });
  await run('xattr', ['-dr', 'com.apple.quarantine', staged]).catch(() => {});
  return staged;
}

/** The script that swaps the bundles after the app quits. POSIX sh; no bashisms. */
export const MAC_SWAP_SCRIPT = `#!/bin/sh
# Swap in a new SkillsLab Studio once the running one has quit, and put the old one back if the new
# one does not start. Written and started by the app (src/main/update/install.mjs).
PID="$1"; TARGET="$2"; STAGED="$3"; BACKUP="$4"; STARTED="$5"; RESULT="$6"; RELAUNCH="$7"; VERSION="$8"
OPEN="\${SSLAB_UPDATE_OPEN:-open}"
WAIT_START="\${SSLAB_UPDATE_WAIT_START:-480}"
exec >>"\${SSLAB_UPDATE_LOG:-/dev/null}" 2>&1
say() { echo "$(date '+%Y-%m-%d %H:%M:%S') $*"; }
result() { printf '{"status":"%s","version":"%s","note":"%s"}\\n' "$1" "$VERSION" "$2" > "$RESULT"; say "$1 $2"; }
relaunch() { [ "$RELAUNCH" = 1 ] && $OPEN "$TARGET"; }
say "update to $VERSION: waiting for $PID to quit"
i=0
while kill -0 "$PID" 2>/dev/null; do
  i=$((i+1)); if [ "$i" -gt 240 ]; then result failed "the app did not quit"; exit 1; fi
  sleep 0.25
done
rm -rf "$BACKUP"; mkdir -p "$(dirname "$BACKUP")"
if ! mv "$TARGET" "$BACKUP"; then result failed "could not move the old app aside"; relaunch; exit 1; fi
if ! mv "$STAGED" "$TARGET"; then
  mv "$BACKUP" "$TARGET"; result failed "could not move the new app into place"; relaunch; exit 1
fi
if [ "$RELAUNCH" != 1 ]; then result swapped ""; exit 0; fi
$OPEN "$TARGET"
i=0
while [ ! -f "$STARTED" ]; do
  i=$((i+1))
  if [ "$i" -gt "$WAIT_START" ]; then
    say "the new version did not start; putting the old one back"
    pkill -f "$TARGET/Contents/MacOS/" 2>/dev/null; sleep 2
    rm -rf "$BACKUP.failed"
    if mv "$TARGET" "$BACKUP.failed" && mv "$BACKUP" "$TARGET"; then result rolled-back "the new version did not start"; else result failed "the new version did not start and the old one could not be restored"; fi
    $OPEN "$TARGET"; exit 1
  fi
  sleep 0.25
done
result installed ""
rm -rf "$BACKUP" "$BACKUP.failed"
`;

const files = (dir) => ({
  pending: path.join(dir, 'pending.json'),
  result: path.join(dir, 'result.json'),
  started: (v) => path.join(dir, `started-${v}`),
  backup: (target) => path.join(dir, 'previous', path.basename(target)),
  script: path.join(dir, 'swap.sh'),
  log: path.join(dir, 'install.log'),
});

/**
 * Start the swap script and return; the caller quits the app right after. updatesDir: the updates
 * folder. relaunch: open the new version when done (false when installing on quit).
 */
export function launchMacSwap({ updatesDir, pid, target, staged, version, from, relaunch, spawn, env = process.env }) {
  const f = files(updatesDir);
  fs.mkdirSync(updatesDir, { recursive: true });
  fs.rmSync(f.started(version), { force: true });
  fs.rmSync(f.result, { force: true });
  const backup = f.backup(target);
  fs.writeFileSync(f.pending, JSON.stringify({ mode: 'bundle', version, from, relaunch: !!relaunch, target, backup, at: new Date().toISOString() }));
  fs.writeFileSync(f.script, MAC_SWAP_SCRIPT, { mode: 0o755 });
  const child = spawn('/bin/sh', [f.script, String(pid), target, staged, backup, f.started(version), f.result, relaunch ? '1' : '0', version], {
    detached: true,
    stdio: 'ignore',
    env: { ...env, SSLAB_UPDATE_LOG: f.log },
  });
  child.unref?.();
  return { backup, log: f.log };
}

// ---------- Windows ----------

export const nsisArgs = (relaunch) => ['--updated', '/S', ...(relaunch ? ['--force-run'] : [])];

/** Start the installer silently; the caller quits the app right after. */
export function launchNsis({ updatesDir, installer, version, from, relaunch, spawn }) {
  const f = files(updatesDir);
  fs.mkdirSync(updatesDir, { recursive: true });
  fs.rmSync(f.result, { force: true });
  fs.writeFileSync(f.pending, JSON.stringify({ mode: 'nsis', version, from, relaunch: !!relaunch, installer, at: new Date().toISOString() }));
  const child = spawn(installer, nsisArgs(relaunch), { detached: true, stdio: 'ignore' });
  child.unref?.();
}

// ---------- after the restart ----------

const readJson = (p) => {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
};

/**
 * What became of the last install, read once at startup:
 *   null (none pending) | { outcome: 'installed' | 'rolled-back' | 'failed', version, from, note, mode, installer }
 * A failed or rolled-back install is cleared here; an installed one is cleared by markStarted.
 */
export function settle({ updatesDir, current }) {
  const f = files(updatesDir);
  const p = readJson(f.pending);
  if (!p || !p.version) return null;
  const r = readJson(f.result) || {};
  if (current === p.version) return { outcome: 'installed', ...p, note: '' };
  fs.rmSync(f.pending, { force: true });
  return { outcome: r.status === 'rolled-back' ? 'rolled-back' : 'failed', ...p, note: r.note || '' };
}

/** The new version is up: tell the waiting script, and drop the old bundle if nobody else will. */
export function markStarted({ updatesDir, version, pending }) {
  const f = files(updatesDir);
  fs.mkdirSync(updatesDir, { recursive: true });
  fs.writeFileSync(f.started(version), new Date().toISOString());
  // With relaunch the script is waiting for this file and removes the backup itself.
  if (pending && !pending.relaunch && pending.backup) rmrf(pending.backup);
  fs.rmSync(f.pending, { force: true });
}

/** Remove downloads for versions at or below the running one. */
export function cleanOld({ updatesDir, current, compare }) {
  let names = [];
  try {
    names = fs.readdirSync(updatesDir);
  } catch {
    return;
  }
  for (const n of names) {
    try {
      if (compare(n, current) <= 0) rmrf(path.join(updatesDir, n));
    } catch {} // not a version folder
  }
  for (const n of names) if (/^started-/.test(n) && n !== `started-${current}`) rmrf(path.join(updatesDir, n));
}
