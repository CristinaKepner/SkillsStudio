// Locate ffmpeg and yt-dlp. GUI apps on macOS do not inherit the shell PATH, so look in the
// Homebrew and MacPorts locations too (and the winget/Scoop/Chocolatey ones on Windows, where
// names carry .exe). The bundled ffmpeg-static binary is the fallback.

import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const WIN = process.platform === 'win32';
const env = process.env;
// Where package managers put tools when the app is not started from a shell: Homebrew/MacPorts
// on macOS; winget, Scoop and Chocolatey on Windows.
const EXTRA_DIRS = WIN
  ? [env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links'), env.USERPROFILE && path.join(env.USERPROFILE, 'scoop', 'shims'), env.ProgramData && path.join(env.ProgramData, 'chocolatey', 'bin'), 'C:\\ffmpeg\\bin']
  : ['/opt/homebrew/bin', '/usr/local/bin', '/opt/local/bin', '/usr/bin', `${env.HOME || ''}/.local/bin`];

function which(name) {
  const dirs = [...(env.PATH || env.Path || '').split(path.delimiter), ...EXTRA_DIRS].filter(Boolean);
  const exts = WIN ? (env.PATHEXT || '.EXE;.CMD;.BAT').split(';').filter(Boolean).map((x) => x.toLowerCase()) : [''];
  for (const d of dirs) {
    for (const ext of exts) {
      const p = path.join(d, name + ext);
      try {
        fs.accessSync(p, fs.constants.X_OK);
        if (fs.statSync(p).isFile()) return p;
      } catch {}
    }
  }
  return null;
}

function bundledFfmpeg() {
  try {
    let p = require('ffmpeg-static');
    if (!p) return null;
    p = p.replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
    if (!fs.existsSync(p)) return null;
    // Packaging or an install without lifecycle scripts can drop the executable bit.
    try {
      fs.accessSync(p, fs.constants.X_OK);
    } catch {
      try {
        fs.chmodSync(p, 0o755);
        fs.accessSync(p, fs.constants.X_OK);
      } catch {
        return null;
      }
    }
    return p;
  } catch {
    return null;
  }
}

function runnable(p) {
  if (!p) return null;
  try {
    fs.accessSync(p, fs.constants.X_OK);
    return p;
  } catch {
    return null;
  }
}

let cache = null;
let downloadDir = null;
/** Where a downloaded ffmpeg is kept (the app's data folder); set once at startup. */
export function setToolsDir(dir) { downloadDir = dir; }
const ffName = () => (WIN ? 'ffmpeg.exe' : 'ffmpeg');
const downloaded = () => (downloadDir ? runnable(path.join(downloadDir, ffName())) : null);

export function findTools(overrides = {}) {
  if (cache && !overrides.refresh) return cache;
  cache = {
    ffmpeg: runnable(overrides.ffmpeg) || which('ffmpeg') || bundledFfmpeg() || downloaded(),
    ytdlp: overrides.ytdlp || which('yt-dlp'),
  };
  return cache;
}

// The installers do not carry ffmpeg (it is ~80 MB). The first time it is needed and none is on
// the machine, the same static build ffmpeg-static uses is fetched from its public GitHub release,
// checked by running it, and kept in the app's data folder.
export const FFMPEG_RELEASE = 'b6.1.1';
export const ffmpegUrl = (platform = process.platform, arch = process.arch) => `https://github.com/eugeneware/ffmpeg-static/releases/download/${FFMPEG_RELEASE}/ffmpeg-${platform}-${arch}.gz`;
let pending = null;

/** Fetch, unpack, sign (macOS) and test-run a static ffmpeg into dest. */
export async function downloadFfmpeg({ fetchImpl = fetch, onProgress, dest, url = ffmpegUrl() }) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const r = await fetchImpl(url, { redirect: 'follow' });
  if (!r.ok) throw new Error(`ffmpeg download failed: HTTP ${r.status}`);
  const total = Number(r.headers.get('content-length')) || 0;
  const chunks = [];
  let got = 0;
  const reader = r.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(Buffer.from(value));
    got += value.length;
    onProgress?.({ got, total });
  }
  const bin = zlib.gunzipSync(Buffer.concat(chunks));
  if (bin.length < 5e6) throw new Error('ffmpeg download looks truncated');
  const tmp = `${dest}.part`;
  fs.writeFileSync(tmp, bin, { mode: 0o755 });
  try {
    // Apple Silicon only runs signed code; an ad-hoc signature is enough for a local binary.
    if (process.platform === 'darwin') await run('/usr/bin/codesign', ['--force', '--sign', '-', tmp], { allowFail: true, timeoutMs: 60000 }).catch(() => {});
    await run(tmp, ['-hide_banner', '-version'], { timeoutMs: 60000 });
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw new Error(`downloaded ffmpeg does not run: ${e.message}`);
  }
  fs.renameSync(tmp, dest);
  return dest;
}
/**
 * Make sure an ffmpeg is available; download it if not. fetchImpl is Electron's net.fetch.
 * onProgress({got, total}) while downloading. Resolves to the ffmpeg path.
 */
export function ensureFfmpeg({ fetchImpl = fetch, onProgress, overrides = {} } = {}) {
  const have = findTools({ ...overrides, refresh: true }).ffmpeg;
  if (have) return Promise.resolve(have);
  if (!downloadDir) return Promise.reject(new Error('ffmpeg not found'));
  pending ||= (async () => {
    await downloadFfmpeg({ fetchImpl, onProgress, dest: path.join(downloadDir, ffName()) });
    return findTools({ ...overrides, refresh: true }).ffmpeg || path.join(downloadDir, ffName());
  })().finally(() => { pending = null; });
  return pending;
}

/** Run a command, collecting stdout/stderr. Rejects on non-zero exit unless allowFail. */
export function run(cmd, args, { signal, allowFail = false, onStderr, timeoutMs = 30 * 60 * 1000, env } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], env: env || process.env });
    let out = '';
    let err = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    const onAbort = () => child.kill('SIGKILL');
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
    child.stdout.on('data', (d) => {
      out += d;
      if (out.length > 20e6) out = out.slice(-10e6);
    });
    child.stderr.on('data', (d) => {
      const s = d.toString();
      err += s;
      if (err.length > 4e6) err = err.slice(-2e6);
      if (onStderr) onStderr(s);
    });
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
      if (code !== 0 && !allowFail) {
        const e = new Error(`${path.basename(cmd)} exited with ${code}: ${err.slice(-800)}`);
        e.code = code;
        e.stderr = err;
        return reject(e);
      }
      resolve({ code, stdout: out, stderr: err });
    });
  });
}
