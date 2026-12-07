// Locate ffmpeg and yt-dlp. GUI apps on macOS do not inherit the shell PATH, so look in the
// Homebrew and MacPorts locations too (and the winget/Scoop/Chocolatey ones on Windows, where
// names carry .exe). The bundled ffmpeg-static binary is the fallback.

import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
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
export function findTools(overrides = {}) {
  if (cache && !overrides.refresh) return cache;
  cache = {
    ffmpeg: runnable(overrides.ffmpeg) || which('ffmpeg') || bundledFfmpeg(),
    ytdlp: overrides.ytdlp || which('yt-dlp'),
  };
  return cache;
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
