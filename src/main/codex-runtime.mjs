// Desktop agents share a versioned private install. Reading status never starts I/O
// beyond local files, even when the planner checks animation availability.
import fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { extract } from 'tar';
import { codexBinary, codexEnvironment, codexPath, codexRuntimeRoot } from './codex-cli.mjs';

const exec = promisify(execFile);
const maxBytes = 512 * 1024 * 1024;

export function codexPackage(lock, platform = process.platform, arch = process.arch) {
  const name = `codex-${platform}-${arch}`;
  const pkg = lock.packages[`node_modules/@openai/${name}`];
  const version = lock.packages['node_modules/@openai/codex'].version;
  if (!pkg || pkg.version !== `${version}-${platform}-${arch}` || !/^sha512-[A-Za-z0-9+/]{86}==$/.test(pkg.integrity)
    || !pkg.resolved.startsWith('https://registry.npmjs.org/@openai/codex/-/')) {
    throw Error(`缺少可信的 Codex CLI 下载配置：${platform}-${arch}`);
  }
  return { name, version, url: pkg.resolved, integrity: pkg.integrity };
}

async function verify(bin, version, tmp, signal) {
  const { stdout } = await exec(bin, ['--version'], {
    cwd: tmp, env: codexEnvironment({ home: tmp, tmp }, '', bin), signal, timeout: 30000, windowsHide: true,
  });
  if (stdout.trim() !== `codex-cli ${version}`) throw Error('Codex CLI 版本不符。');
}

export function createCodexRuntime({ root, lock, fetchImpl = fetch, progress = () => {}, verifyBinary = verify }) {
  const pkg = codexPackage(lock);
  const dest = path.join(root, `${pkg.version}-${process.platform}-${process.arch}`);
  const bin = codexPath(dest);
  let pending;

  async function installed() {
    try {
      const marker = JSON.parse(await fs.readFile(path.join(dest, 'ready.json'), 'utf8'));
      const stat = await fs.lstat(bin);
      if (marker?.integrity !== pkg.integrity || !stat.isFile() || stat.size !== marker.size) return false;
      await fs.access(bin, fs.constants.X_OK);
      return true;
    } catch (err) {
      if (err instanceof SyntaxError || ['ENOENT', 'ENOTDIR', 'EACCES'].includes(err.code)) return false;
      throw err;
    }
  }

  async function install(signal) {
    if (await installed()) return bin;
    signal.throwIfAborted();
    await fs.mkdir(root, { recursive: true, mode: 0o700 });
    // A hard exit can leave an unfinished download. Only remove obsolete staging
    // directories, never the active install or a recently started second instance.
    for (const entry of await fs.readdir(root, { withFileTypes: true })) {
      if (!entry.isDirectory() || !/^\.install-[a-zA-Z0-9]{6}$/.test(entry.name)) continue;
      const dir = path.join(root, entry.name);
      const stat = await fs.stat(dir).catch(() => null);
      if (stat && Date.now() - stat.mtimeMs > 24 * 60 * 60_000) {
        await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
      }
    }
    const work = await fs.mkdtemp(path.join(root, '.install-'));
    try {
      progress({ status: 'downloading', got: 0 });
      const response = await fetchImpl(pkg.url, { signal, redirect: 'error', credentials: 'omit', cache: 'no-store' });
      if (!response.ok || !response.body) throw Error(`HTTP ${response.status}`);
      const total = Number(response.headers.get('content-length')) || 0;
      const archive = path.join(work, 'codex.tgz');
      const hash = createHash('sha512');
      let got = 0, last = 0;
      await pipeline(response.body, async function* (chunks) {
        for await (const chunk of chunks) {
          got += chunk.length;
          if (got > maxBytes) throw Error('下载包超出大小限制。');
          hash.update(chunk);
          if (Date.now() - last > 500) {
            last = Date.now();
            progress({ status: 'downloading', got, total });
          }
          yield chunk;
        }
      }, createWriteStream(archive, { flags: 'wx' }), { signal });
      if ('sha512-' + hash.digest('base64') !== pkg.integrity) throw Error('Codex CLI 下载包校验失败。');
      signal.throwIfAborted();
      progress({ status: 'installing' });
      const stage = path.join(work, 'stage');
      const target = path.join(stage, 'node_modules', '@openai', pkg.name);
      await fs.mkdir(target, { recursive: true });
      await extract({ file: archive, cwd: target, strict: true, strip: 1, preserveOwner: false,
        filter: (name, entry) => name.startsWith('package/vendor/') && ['Directory', 'File'].includes(entry.type) });
      signal.throwIfAborted();
      const stagedBin = codexPath(stage);
      const { size } = await fs.stat(stagedBin);
      await verifyBinary(stagedBin, pkg.version, work, signal);
      await fs.writeFile(path.join(stage, 'ready.json'), JSON.stringify({ integrity: pkg.integrity, size }));
      signal.throwIfAborted();
      // Publish only a complete install. Another window may have finished first.
      if (!(await installed())) {
        await fs.rename(dest, path.join(work, 'broken')).catch(err => { if (err.code !== 'ENOENT') throw err; });
        await fs.rename(stage, dest).catch(async err => { if (!(await installed())) throw err; });
      }
      progress({ status: 'ready' });
      return bin;
    } catch (err) {
      if (signal.aborted && signal.reason?.name !== 'TimeoutError') {
        progress({ status: 'cancelled' });
        throw signal.reason;
      }
      const error = new Error(`Codex CLI 安装失败，请重试。${err.message}`, { cause: err });
      progress({ status: 'failed', error: error.message });
      throw error;
    } finally {
      await fs.rm(work, { recursive: true, force: true, maxRetries: 5 });
    }
  }

  // Cancelling one agent must not cancel the other agent's download.
  async function ensure(signal) {
    signal?.throwIfAborted();
    if (!pending) {
      const controller = new AbortController();
      const job = { controller, users: 0 };
      job.promise = install(AbortSignal.any([controller.signal, AbortSignal.timeout(15 * 60_000)]))
        .finally(() => { if (pending === job) pending = null; });
      pending = job;
    }
    const job = pending;
    job.users++;
    let abort;
    try {
      if (!signal) return await job.promise;
      const cancelled = new Promise((_, reject) => {
        abort = () => reject(signal.reason);
        signal.addEventListener('abort', abort, { once: true });
      });
      return await Promise.race([job.promise, cancelled]);
    } finally {
      signal?.removeEventListener('abort', abort);
      if (--job.users === 0 && pending === job) {
        pending = null;
        job.controller.abort();
      }
    }
  }
  return { ensure, installed };
}

let runtime;
export function configureCodexRuntime(options) {
  // Load metadata lazily so an unsupported target does not prevent app startup.
  let manager;
  runtime = () => manager ??= (async () => {
    const lock = JSON.parse(await fs.readFile(path.join(codexRuntimeRoot(), 'package-lock.json'), 'utf8'));
    return createCodexRuntime({ ...options, lock });
  })();
}

// Standalone development scripts use the explicit npm install. Electron always
// uses its private userData cache, regardless of renderer or shell configuration.
export async function ensureCodex(signal) {
  signal?.throwIfAborted();
  return runtime ? (await runtime()).ensure(signal) : codexBinary();
}

export async function codexStatus() {
  if (!runtime) {
    await codexBinary();
    return { codexInstalled: true, codexDownloadable: false };
  }
  return { codexInstalled: await (await runtime()).installed(), codexDownloadable: true };
}
