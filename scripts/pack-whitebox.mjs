// Compile the Studio catalogue from the offline Blender exporter. Only primitive
// transforms, timing, cameras and short scene labels ship. Source captions,
// absolute paths, media, dialogue, project metadata and Blender files stay out.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { brotliCompressSync, constants } from 'node:zlib';
import { checkProgram } from '../src/main/whitebox.mjs';

const labels = [
  '浅海', '山坡', '展厅', '花坛', '交易大厅', '公寓', '山谷', '阅览室', '客舱', '山路',
];
// Location cues hint at a change of set. A Blender segment is independently
// staged, so the editor also starts a new scene at a segment boundary.
const places = [
  ['病房', /病房|病床|输液架/], ['教室', /教室|课桌|黑板|讲台/],
  ['厨房', /厨房|灶台|橱柜/], ['卧室', /卧室|床榻|床头/],
  ['楼道', /楼道|走廊|楼梯/], ['街道', /街道|街巷|街头|马路/],
  ['树林', /树林|森林|林间/], ['山谷', /山谷|山峰|山峦/],
  ['水边', /河岸|水榭|江面|湖面/], ['船舱', /舱内|舱室|驾驶舱/],
  ['太空', /外太空|星球|星空|星云/], ['殿内', /宫殿|大殿|殿内/],
];
const mime = { source: 'Blender', label: '白模工程 · 几何简化', labelEn: 'Blender · simplified geometry' };
const load = async file => JSON.parse(await readFile(file, 'utf8'));

// Place independently staged shots in one editorial scene. Preserve their
// coordinates (some sets use large offsets) and scope visibility to the cut.
function groupShots(rows, name, index) {
  const start = rows[0].shot.start;
  const end = rows.at(-1).shot.end;
  const objects = [];
  for (const { shot, items } of rows) {
    for (const o of items) {
      if (rows.length > 1) {
        const keys = o.keys ??= [{ t: shot.start, position: o.position }];
        if (shot.start > start && keys[0].visible !== false)
          keys.unshift({ ...keys[0], t: start, visible: false });
        if (shot.end < end && keys.at(-1).visible !== false) {
          if (keys.at(-1).t === shot.end) keys.at(-1).visible = false;
          else keys.push({ ...keys.at(-1), t: shot.end, visible: false });
        }
      }
      objects.push(o);
    }
  }
  return { id: 'scene' + index, name: name || 'Scene ' + index, shots: rows.map(r => r.shot), objects };
}

async function compile(root, item) {
  const id = item.name;
  const film = id.startsWith('wb-case-');
  const scenes = [];
  let count = 0, frames = 0, first;
  const n = item.longform.segmentCount;
  for (let i = 1; i <= n; i++) {
    const seg = 'SEG_' + String(i).padStart(2, '0');
    const p = await load(film ? path.join(root, 'programs', id + '.json') : path.join(root, 'segments', id, seg + '.json'));
    first ??= p;
    if (p.fps !== first.fps || p.width !== first.width || p.height !== first.height) throw new Error(id + ' inconsistent source');
    const time = t => +((frames + Math.round(t * p.fps)) / p.fps).toFixed(7);
    let rows = [], title = film ? labels[Number(id.slice(-2)) - 1] : '';
    const flush = () => {
      if (rows.length) scenes.push(groupShots(rows, title, scenes.length + 1));
      rows = [];
    };
    for (const s of p.scenes) {
      if (s.shots.length !== 1) throw new Error('Expected one stage per cut');
      const src = s.shots[0];
      const place = film ? (id === 'wb-case-08' && count ? '食堂' : title)
        : places.find(([, re]) => re.test(src.description || ''))?.[0];
      const items = s.objects.slice(0, film ? 650 : 150);
      if ((title && place && place !== title) || rows.reduce((sum, r) => sum + r.items.length, items.length) > 1800) flush();
      title = place || title;
      const key = k => ({ t: time(k.t), position: k.position, rotation: k.rotation, size: k.size, visible: k.visible });
      const shot = {
        id: 'cut' + ++count, name: 'Shot ' + count, start: time(src.start), end: time(src.end),
        camera: src.camera.map(k => {
          // The Blender export includes a symmetric perspective fallback.
          // Use the optical axis and true camera origin for our own player.
          const position = k.originalPosition ?? k.position;
          const axis = k.axis ?? k.target.map((x, i) => x - k.position[i]);
          const target = k.axis || k.originalPosition ? position.map((x, i) => +(x + axis[i]).toFixed(7)) : k.target;
          return { t: time(k.t), position, target, up: k.up, fov: k.fov,
            gateOffset: k.gateOffset, orthoHeight: k.orthoHeight };
        }),
      };
      rows.push({ shot, items: items.map((o,j) => ({
        id: shot.id + '-' + j, name: o.kind + ' ' + (j + 1), kind: o.kind,
        position: o.position, size: o.size, color: o.color, rotation: o.rotation, keys: o.keys?.map(key),
      })) });
    }
    flush();
    frames += Math.round(p.duration * p.fps);
  }
  const { fps, width, height } = first;
  if (frames !== item.longform.stats.frames) throw new Error(id + ' frame coverage mismatch');
  return checkProgram({ version: 1, title: id, fps, width, height, duration: +(frames / fps).toFixed(7),
    scenes, provenance: { ...mime, segments: n, frames, grouping: film ? 'editorial' : 'segment-and-location-cues' } });
}

const [root, dest, filter] = process.argv.slice(2);
if (!root || !dest) throw new Error('Usage: node scripts/pack-whitebox.mjs <bake-dir> <output-dir> [case-id]');
await mkdir(dest, { recursive: true });
const catalog = await load(new URL('../resources/catalog.json', import.meta.url));
for (const item of catalog.skills.filter(x => x.pack === '3d-long-video' && (!filter || x.name === filter))) {
  const program = await compile(root, item);
  const json = JSON.stringify(program);
  if (/https?:|file:|[\\/]|@|\.py\b/i.test(json)) throw new Error('Unexpected source text in ' + item.name);
  const data = brotliCompressSync(json, { params: { [constants.BROTLI_PARAM_QUALITY]: 7 } });
  await writeFile(path.join(dest, item.name + '.json.br'), data);
  console.log(item.name, program.scenes.length, program.scenes.flatMap(s => s.shots).length, json.length, data.length);
}
