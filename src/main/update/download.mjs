// Download a release file into the updates folder and prove it is the file the signed feed names:
// the size and sha256 must both match, or the file is thrown away. Nothing here needs Electron.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/** A file name safe to write: the last path segment, no odd characters. */
export function safeName(name) {
  const n = path.basename(String(name || '')).replace(/[^A-Za-z0-9._-]/g, '_');
  if (!n || n === '.' || n === '..') throw new Error('bad file name');
  return n;
}

export async function sha256File(file) {
  const h = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) h.update(chunk);
  return h.digest('hex');
}

/**
 * asset: { name, url, size, sha256 } from the feed. dir: where to put it. fetchImpl: fetch or
 * Electron's net.fetch. onProgress({ got, total }) at most every 250 ms. signal: an AbortSignal.
 * Returns the file's path. A complete earlier download of the same file is reused.
 */
export async function downloadAsset({ asset, dir, fetchImpl = fetch, onProgress = () => {}, signal } = {}) {
  if (!asset || !/^https?:\/\//.test(asset.url || '')) throw new Error('no download for this computer');
  if (!/^[0-9a-f]{64}$/i.test(asset.sha256 || '')) throw new Error('the update feed gives no checksum for this file');
  const want = asset.sha256.toLowerCase();
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, safeName(asset.name || new URL(asset.url).pathname));
  if (fs.existsSync(file)) {
    if ((await sha256File(file)) === want) {
      const total = fs.statSync(file).size;
      onProgress({ got: total, total });
      return file;
    }
    fs.rmSync(file, { force: true });
  }
  const part = `${file}.part`;
  const res = await fetchImpl(asset.url, { signal, cache: 'no-store' });
  if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`);
  const total = Number(asset.size) || Number(res.headers.get('content-length')) || 0;
  const hash = crypto.createHash('sha256');
  const out = fs.createWriteStream(part);
  let got = 0;
  let last = 0;
  try {
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      hash.update(value);
      got += value.length;
      if (asset.size && got > asset.size) throw new Error('the download is larger than the update feed says');
      if (!out.write(value)) await new Promise((ok) => out.once('drain', ok));
      const now = Date.now();
      if (now - last > 250) {
        last = now;
        onProgress({ got, total });
      }
    }
    await new Promise((ok, bad) => out.end((e) => (e ? bad(e) : ok())));
  } catch (e) {
    out.destroy();
    fs.rmSync(part, { force: true });
    throw signal?.aborted ? Object.assign(new Error('download cancelled'), { cancelled: true }) : e;
  }
  if (asset.size && got !== Number(asset.size)) {
    fs.rmSync(part, { force: true });
    throw new Error(`the download is incomplete (${got} of ${asset.size} bytes)`);
  }
  if (hash.digest('hex') !== want) {
    fs.rmSync(part, { force: true });
    throw new Error('the downloaded file does not match the update feed (sha256)');
  }
  fs.renameSync(part, file);
  onProgress({ got, total: total || got });
  return file;
}
