// Get a video onto disk for analysis. Order: X's own MP4 variants (read from the page's API
// responses in the logged-in scout session), then yt-dlp if installed, then HLS with ffmpeg,
// then a plain HTTP download. Downloaded media stays on this Mac; nothing is re-uploaded.

import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { run } from './tools.mjs';

const MAX_BYTES = 800 * 1024 * 1024;

export function isXPost(url) {
  return /^https?:\/\/(www\.|mobile\.)?(x|twitter)\.com\/[^/]+\/status(es)?\/\d+/i.test(url || '');
}

export function canonicalXUrl(url) {
  const m = String(url).match(/^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/([^/?#]+)\/status(?:es)?\/(\d+)/i);
  return m ? `https://x.com/${m[1]}/status/${m[2]}` : null;
}

/** Choose the best video variant and its audio rendition from an HLS master playlist. */
export function pickHlsVariant(masterText, masterUrl) {
  const lines = masterText.split(/\r?\n/);
  const audio = {};
  for (const l of lines) {
    if (l.startsWith('#EXT-X-MEDIA:') && /TYPE=AUDIO/.test(l)) {
      const g = l.match(/GROUP-ID="([^"]+)"/);
      const u = l.match(/URI="([^"]+)"/);
      if (g && u) audio[g[1]] = new URL(u[1], masterUrl).toString();
    }
  }
  let best = null;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l.startsWith('#EXT-X-STREAM-INF:')) continue;
    const bw = Number((l.match(/BANDWIDTH=(\d+)/) || [])[1] || 0);
    const res = (l.match(/RESOLUTION=(\d+x\d+)/) || [])[1] || '';
    const ag = (l.match(/AUDIO="([^"]+)"/) || [])[1];
    const uri = lines[i + 1] && !lines[i + 1].startsWith('#') ? lines[i + 1].trim() : null;
    if (!uri) continue;
    if (!best || bw > best.bandwidth) best = { bandwidth: bw, resolution: res, video: new URL(uri, masterUrl).toString(), audio: ag ? audio[ag] || null : null };
  }
  return best;
}

async function httpDownload(fetchImpl, url, outFile, { signal, onProgress } = {}) {
  const res = await fetchImpl(url, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${new URL(url).hostname}`);
  const len = Number(res.headers.get('content-length') || 0);
  if (len > MAX_BYTES) throw new Error(`File is ${(len / 1e6).toFixed(0)} MB, over the ${MAX_BYTES / 1e6} MB limit.`);
  let got = 0;
  const body = Readable.fromWeb(res.body);
  body.on('data', (c) => {
    got += c.length;
    if (got > MAX_BYTES) body.destroy(new Error('Download exceeded the size limit.'));
    if (onProgress && len) onProgress(got / len);
  });
  await pipeline(body, fs.createWriteStream(outFile));
  return outFile;
}

/**
 * @param {object} o
 * @param {string} o.url  post URL or direct media URL
 * @param {string} o.outDir
 * @param {{ffmpeg: string|null, ytdlp: string|null}} o.tools
 * @param {(url:string, init?:object)=>Promise<Response>} o.fetchImpl
 * @param {import('../scout/driver.mjs').ScoutBrowser} [o.browser]
 */
export async function fetchVideo({ url, outDir, tools, fetchImpl, browser, signal, onProgress, log = () => {} }) {
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, 'video.mp4');
  const tried = [];

  if (isXPost(url) && browser) {
    try {
      const v = await browser.resolveXVideo(canonicalXUrl(url));
      if (v.mp4.length) {
        log(`X MP4 variant ${v.mp4[0].bitrate || '?'} bps`);
        await httpDownload(fetchImpl, v.mp4[0].url, outFile, { signal, onProgress });
        return { file: outFile, method: 'x-variant', source_media: stripQuery(v.mp4[0].url) };
      }
      if (v.hls.length && tools.ffmpeg) {
        const r = await hlsDownload({ masterUrl: v.hls[0], outFile, tools, fetchImpl, signal });
        return { ...r, method: 'x-hls' };
      }
      tried.push('x: no video variants found on the post (is it a video post? are you logged in?)');
    } catch (e) {
      tried.push(`x: ${e.message}`);
    }
  }

  if (tools.ytdlp) {
    try {
      const args = ['--no-playlist', '--no-progress', '-f', 'bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/bv*+ba/b', '--merge-output-format', 'mp4', '--max-filesize', `${MAX_BYTES}`, '-o', path.join(outDir, 'video.%(ext)s')];
      if (tools.ffmpeg) args.push('--ffmpeg-location', tools.ffmpeg);
      args.push(url);
      await run(tools.ytdlp, args, { signal, timeoutMs: 30 * 60 * 1000 });
      const f = fs.readdirSync(outDir).find((n) => n.startsWith('video.'));
      if (f) {
        if (f !== 'video.mp4') fs.renameSync(path.join(outDir, f), outFile);
        return { file: outFile, method: 'yt-dlp' };
      }
      tried.push('yt-dlp: no output file');
    } catch (e) {
      tried.push(`yt-dlp: ${e.message.slice(0, 300)}`);
    }
  }

  if (/\.m3u8(\?|$)/i.test(url) && tools.ffmpeg) {
    return { ...(await hlsDownload({ masterUrl: url, outFile, tools, fetchImpl, signal })), method: 'hls' };
  }
  if (/\.(mp4|mov|webm|m4v)(\?|$)/i.test(url)) {
    await httpDownload(fetchImpl, url, outFile, { signal, onProgress });
    return { file: outFile, method: 'http' };
  }
  const hint = tools.ytdlp ? '' : ' Install yt-dlp (brew install yt-dlp) for YouTube, Bilibili and other sites, or drop a local video file instead.';
  throw new Error(`Could not download the video. ${tried.join(' | ')}${hint}`);
}

async function hlsDownload({ masterUrl, outFile, tools, fetchImpl, signal }) {
  const txt = await (await fetchImpl(masterUrl, { signal })).text();
  const best = txt.includes('#EXT-X-STREAM-INF') ? pickHlsVariant(txt, masterUrl) : { video: masterUrl, audio: null };
  if (!best) throw new Error('HLS playlist has no video variants.');
  const args = ['-hide_banner', '-loglevel', 'error', '-y', '-i', best.video];
  if (best.audio) args.push('-i', best.audio, '-map', '0:v:0', '-map', '1:a:0');
  args.push('-c', 'copy', '-movflags', '+faststart', outFile);
  await run(tools.ffmpeg, args, { signal, timeoutMs: 30 * 60 * 1000 });
  return { file: outFile, source_media: stripQuery(masterUrl) };
}

function stripQuery(u) {
  try {
    const x = new URL(u);
    return x.origin + x.pathname;
  } catch {
    return '';
  }
}

export async function importLocalFile(src, outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const ext = path.extname(src).toLowerCase() || '.mp4';
  const dst = path.join(outDir, `video${ext === '.mp4' ? '.mp4' : ext}`);
  await fs.promises.copyFile(src, dst);
  return { file: dst, method: 'local' };
}
