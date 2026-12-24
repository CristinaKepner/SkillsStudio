// Only the main process opens paths. A video chosen by the user gets an ephemeral
// media URL, never a file: URL, and an imported program is data only.
import { randomUUID } from 'node:crypto';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { brotliDecompress } from 'node:zlib';
import { serveFileRange } from './longform-media.mjs';
import { validateProgram } from './reconstruction/validate.mjs';
import { shareSceneSpace } from './reconstruction/shared-space.mjs';

const unpack = promisify(brotliDecompress);
const MAX_JSON = 96 * 1024 * 1024;
const videoTypes = ['mp4', 'm4v', 'mov', 'webm', 'mkv'];
// Apply renderer budgets as well as the same 4D contract used by the CLI.
export function checkProgram(p) {
  if (!(p?.fps <= 1000 && p.duration <= 86400 && p.width <= 32768 && p.height <= 32768
    && Array.isArray(p.scenes) && p.scenes.length <= 10000
    && p.scenes.every(s => s?.objects?.length <= 4096 && s.shots?.length <= 10000))) {
    throw new Error('4D 程序无效或过大 / Invalid or oversized 4D program');
  }
  const { ok, issues } = validateProgram(p);
  if (!ok) throw new Error('Invalid 4D program at ' + issues[0].path + ' · ' + issues[0].reason);
  return p;
}

async function readData(file, compressed = false) {
  const st = await stat(file);
  if (!st.isFile() || st.size > MAX_JSON) throw new Error('4D program exceeds 96 MiB');
  const bytes = await readFile(file);
  const data = compressed ? await unpack(bytes, { maxOutputLength: MAX_JSON }) : bytes;
  return JSON.parse(data.toString('utf8'));
}

export async function readProgram(file, compressed = false) {
  return checkProgram(await readData(file, compressed));
}

// PTS of the first frame of each selected 240-frame clip in the shared
// 60-clip montage. Audio padding accumulates, so index * 10 drifts.
const montageStarts = [410.267008, 350.230957, 500.319987, 300.201009, 100.080973,
  420.273031, 590.371989, 60.056966, 480.308024, 460.295980];

export async function libraryProgram(resources, name) {
  const m = typeof name === 'string' && /^wb-(case|flova)-(0[1-9]|10)$/.exec(name);
  if (!m) throw new Error('Unknown whitebox');
  const program = await readProgram(path.join(resources, 'whitebox', name + '.json.br'), true);
  const film = m[1] === 'case';
  const videoOffset = film ? montageStarts[Number(m[2]) - 1] : 0;
  const videoUrl = 'sslab://pv/longform/' + (film ? 'film-10min' : name) + '/full_original.mp4';
  return { program, videoUrl, videoOffset };
}

export function whiteboxFiles({ dialog, win, resources, needFfmpeg, reconstruct, fromMarks, enhance, emit, hasTrack }) {
  let job, source;
  function close() {
    job?.abort();
    source = undefined;
  }
  function media(rel, headers) {
    if (!source || source.key !== rel) return new Response(null, { status: 404 });
    return serveFileRange(source.file, headers, rel);
  }
  async function open(name, language) {
    if (job) throw new Error('Already reconstructing');
    const ac = job = new AbortController();
    const { signal } = ac;
    try {
      source = undefined;
      if (name) {
        const item = await libraryProgram(resources, name);
        // The film previews shipped in source checkouts are split-screen.
        // The Flova previews are from different sections of the full films.
        if (name.startsWith('wb-case-') && hasTrack && !hasTrack('longform/film-10min/full_original.mp4')
          && existsSync(path.join(resources, 'previews', name + '.mp4'))) {
          item.videoUrl = 'sslab://pv/previews/' + name + '.mp4';
          item.montageOffset = item.videoOffset;
          item.videoOffset = 0;
        }
        return item;
      }
      const { canceled, filePaths } = await dialog.showOpenDialog(win(), {
        title: '视频与可选机位文件 / Video + optional cameras, or a 4D program',
        properties: ['openFile', 'multiSelections'], filters: [{ name: 'Video / 4D JSON', extensions: [...videoTypes, 'json'] }],
      });
      if (canceled || !filePaths.length || signal.aborted) return null;
      const paths = filePaths.filter(f => path.extname(f).toLowerCase() === '.json');
      const videos = filePaths.filter(f => !paths.includes(f));
      if (paths.length > 1 || videos.length > 1) throw new Error('最多一个视频和一个 JSON / Choose one video and one JSON at most');
      const observations = paths.length ? await readData(paths[0]) : undefined;
      if (!videos.length) {
        const program = observations?.version === 1 ? observations : fromMarks(observations);
        return { program: checkProgram(program) };
      }
      const [file] = videos;
      const ext = path.extname(file).slice(1).toLowerCase();
      if (!videoTypes.includes(ext) || !(await stat(file)).isFile()) throw new Error('Unsupported video');
      if (observations?.version === 1 && Array.isArray(observations.scenes)) {
        const program = checkProgram(observations);
        source = { key: randomUUID() + '.' + ext, file };
        return { program, videoUrl: 'sslab://recon/' + source.key };
      }
      const ffmpeg = await needFfmpeg();
      signal.throwIfAborted();
      const onProgress = (progress) => emit({ type: 'reconstruction', progress });
      let program = checkProgram(await reconstruct(file, { ffmpeg, signal, onProgress, observations, deferSpace:true }));
      signal.throwIfAborted();
      program.provenance = { ...program.provenance, label: '本地视频 · 单目估算', labelEn: 'Local video · estimated' };
      if (observations) Object.assign(program.provenance, { label: '视频 + 参考机位或分镜', labelEn: 'Video + reference tracks' });
      if (enhance) program = checkProgram(await enhance(program, { file, ffmpeg, signal, onProgress, language }));
      signal.throwIfAborted();
      onProgress({ stage:'space' });
      program = checkProgram(shareSceneSpace(program));
      source = { key: randomUUID() + '.' + ext, file };
      return { program, videoUrl: 'sslab://recon/' + source.key };
    } catch (error) {
      if (signal.aborted) return null;
      throw error;
    } finally {
      job = undefined;
    }
  }
  async function save(kind, data) {
    if (kind === 'json') {
      if (typeof data !== 'string' || Buffer.byteLength(data) > MAX_JSON) throw new Error('Invalid 4D file size');
      checkProgram(JSON.parse(data));
    } else {
      if (!(data instanceof Uint8Array) || data.byteLength > 512 * 1024 * 1024) throw new Error('Invalid render size');
      const sig = Buffer.from(data.subarray(0, 4)).toString('hex');
      if (!(kind === 'png' && sig === '89504e47' || kind === 'webm' && sig === '1a45dfa3')) throw new Error('Invalid render');
    }
    const { canceled, filePath } = await dialog.showSaveDialog(win(), {
      defaultPath: 'whitebox.' + kind, filters: [{ name: kind.toUpperCase(), extensions: [kind] }],
    });
    if (canceled || !filePath) return false;
    const dest = path.extname(filePath).toLowerCase() === '.' + kind ? filePath : filePath + '.' + kind;
    await writeFile(dest, data, { flag: dest === filePath ? 'w' : 'wx' });
    return true;
  }
  return { open, save, media, close, busy: () => !!job };
}
