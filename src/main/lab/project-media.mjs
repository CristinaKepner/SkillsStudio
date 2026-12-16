import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { parseProbe } from './footage.mjs';

const exec = promisify(execFile);
export const mediaActions = ['list', 'info', 'cuts', 'audio', 'frame', 'sheet', 'cues'];

// Only the local executor receives this index. Public listings never serialize file paths.
export function projectMedia({ project, store, ffmpeg, references = [] }, final = project.assets.final) {
  const items = [];
  const add = (id, file, label, seconds) => {
    if (file) items.push({ id, file, label: String(label || '').slice(0, 100), seconds });
  };
  const abs = rel => rel && store.abs(rel);
  add('film', abs(final?.file), 'Current cut', final?.timeline?.total);
  add('original', abs(final?.soundtrack?.base), 'Before scoring');
  for (const [i, ref] of references.entries()) add(`ref:${i + 1}`, ref.file, ref.title);
  for (const shot of project.plan?.shots || []) {
    const clip = project.assets.clips[shot.n];
    if (!clip?.stale) {
      add(`shot:${shot.n}`, abs(clip?.file), shot.what, shot.seconds);
      add(`base:${shot.n}`, abs(clip?.base?.file), 'Before overlay', shot.seconds);
    }
    add(`key:${shot.n}`, abs(project.assets.keyframes?.[shot.n]), shot.what);
  }
  for (const f of project.footage || []) add(`footage:${f.id}`, f.path, f.desc?.summary || f.name, f.duration);
  return { items, ffmpeg, directory: path.join(store.dir(project.id), 'media-previews'), cues: abs(final?.soundtrack?.cues) };
}

function page(rows, offset) {
  if (!Number.isSafeInteger(offset) || offset < 0) throw Error('Invalid page offset');
  const items = rows.slice(offset, offset + 12);
  const next = offset + items.length;
  return { items, total: rows.length, next: next < rows.length ? next : null };
}

const checkTime = value => {
  if (!Number.isFinite(value) || value < 0) throw Error('Expected a non-negative time in seconds');
};

export async function inspectMedia(index, { action = 'list', media = 'film', start = 0, seconds = 10, offset = 0 }) {
  if (!mediaActions.includes(action)) throw Error('Unknown media action');
  if (action === 'list') return page(index.items.map(({ id, label, seconds }) => ({ id, label, seconds })), offset);
  const item = index.items.find(x => x.id === media);
  if (!item) throw Error('Unknown media ID. Use list to see available project media.');
  checkTime(start);
  if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 30) throw Error('Choose a window of at most 30 seconds');
  const end = start + seconds;
  if (action === 'cues') {
    if (media !== 'film' || !index.cues) throw Error('Frame cues require an analyzed film. Use cuts for other media.');
    const cues = JSON.parse(await fs.readFile(index.cues, 'utf8'));
    const inRange = row => row.ms >= start * 1000 && row.ms < end * 1000;
    return { media, ...page(cues.frames.filter(inRange), offset),
      cuts_ms: cues.cuts_ms.filter(ms => inRange({ ms })).slice(0, 24),
      text: cues.ocr_changes?.filter(inRange).slice(0, 4).map(x => ({ ms: x.ms, text: x.text.slice(0, 120) })) };
  }
  const { file } = item;
  const stat = await fs.stat(file).catch(() => null);
  if (!stat?.isFile() || !path.isAbsolute(file)) throw Error('Selected media file is unavailable');
  const still = media.startsWith('key:');
  if (still && action === 'frame' && /\.(png|jpe?g)$/i.test(file)) return { media, localFile: file };
  if (!index.ffmpeg) throw Error('FFmpeg is required for media analysis');
  const run = async args => {
    try {
      return (await exec(index.ffmpeg, ['-nostdin', '-hide_banner', '-nostats', '-protocol_whitelist', 'file,pipe', ...args],
        { timeout: 45000, windowsHide: true, maxBuffer: 2 << 20 })).stderr;
    } catch (err) {
      throw Error(`Local ${action} failed for ${media}${err.killed ? ' (timeout)' : ''}`);
    }
  };
  const input = ['-ss', String(start), '-t', String(seconds), '-i', file];
  if (action === 'info' || action === 'audio') {
    const info = parseProbe(await run(['-i', file, '-frames:v', '1', '-an', '-f', 'null', '-']));
    if (action === 'info') return { media, duration: info.duration, width: info.w, height: info.h, fps: info.fps, audio: info.audio };
    if (!info.audio) return { media, audio: false };
    const log = await run([...input, '-map', '0:a:0', '-af', 'silencedetect=n=-45dB:d=0.15,volumedetect', '-f', 'null', '-']);
    const silence = [...log.matchAll(/silence_(start|end): ([\d.]+)/g)].map(m => ({ edge: m[1], ms: Math.round((start + Number(m[2])) * 1000) }));
    const mean = log.match(/mean_volume: ([-\d.]+)/);
    const peak = log.match(/max_volume: ([-\d.]+)/);
    return { media, start, seconds, audio: true, mean_db: mean && Number(mean[1]), peak_db: peak && Number(peak[1]), silence: page(silence, offset) };
  }
  if (action === 'cuts') {
    const log = await run([...input, '-an', '-vf', "scale=192:-2,select='gt(scene,0.25)',showinfo", '-f', 'null', '-']);
    const cuts = [...log.matchAll(/pts_time:([\d.]+)/g)].map(m => Math.round((start + Number(m[1])) * 1000));
    return { media, start, seconds, unit: 'ms', ...page(cuts, offset) };
  }
  const key = createHash('sha256').update(JSON.stringify([file, stat.size, stat.mtimeMs, action, start, seconds])).digest('hex');
  const localFile = path.join(index.directory, key + '.jpg');
  await fs.mkdir(index.directory, { recursive: true });
  if (!(await fs.stat(localFile).catch(() => null))?.size) {
    const filter = action === 'sheet' ? `trim=duration=${seconds},fps=6/${seconds}:round=up,scale=240:160:force_original_aspect_ratio=decrease,pad=240:160:(ow-iw)/2:(oh-ih)/2,tile=3x2` : "scale='min(768,iw)':-2";
    const dir = await fs.mkdtemp(path.join(index.directory, 'incoming-'));
    try {
      const tmp = path.join(dir, 'frame.jpg');
      await run([...input, '-an', '-frames:v', '1', '-vf', filter, '-q:v', '4', tmp]);
      if (!(await fs.stat(tmp).catch(() => null))?.size) throw Error('No frame at the requested time');
      await fs.rename(tmp, localFile);
    } finally { await fs.rm(dir, { recursive: true, force: true }); }
  }
  return { media, at: start, ...(action === 'sheet' ? { seconds } : {}), localFile };
}
