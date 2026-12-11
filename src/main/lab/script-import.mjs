import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { parseOverlay } from './overlay.mjs';
import { probe, VIDEO_EXT } from './footage.mjs';

const columns = ['镜号', '时长', '场景', '画面与动作', '景别', '机位', '运镜', '人物', '对白与声音', '对白与旁白', '音效', '光线', '底片来源', '首帧画面', '首帧图片', '素材文件', '素材起点', 'Remotion图层', '角色参考图', '场景参考图'];
export const scriptTemplate = '﻿' + columns.join(',') + '\r\n1,5,登月舱,指针缓慢滑向红区,CU,平视,缓慢推近,指令长,,指令长：燃料还够。,低频蜂鸣,仪表背光,视频生成,指针停在红区外一格,,,,,,\r\n';
const aliases = new Map([['时长（秒）','时长'], ['时长(秒)','时长'], ['镜头时长','时长'], ['画面来源','底片来源'], ['台词／旁白原文','对白与旁白'], ['环境声／音效','音效']]);

function csvRows(text) {
  const rows = []; let row = [], cell = '', quoted = false, closed = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; } else { quoted = false; closed = true; }
    } else if (c === ',') { row.push(cell); cell = ''; closed = false; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); if (row.some(x => x.trim())) rows.push(row); row = []; cell = ''; closed = false;
    } else if (c === '"' && !cell && !closed) quoted = true;
    else if (closed || c === '"') throw Error('CSV 引号格式错误：含逗号或换行的内容请用双引号包围。');
    else cell += c;
  }
  if (quoted) throw Error('CSV 有未闭合的双引号。');
  row.push(cell); if (row.some(x => x.trim())) rows.push(row);
  return rows;
}

export function parseScript(text, title) {
  const [head = [], ...rows] = csvRows(text);
  const keys = head.map(x => aliases.get(x.trim()) || x.trim());
  if (!keys.includes('镜号') || !keys.includes('画面与动作')) throw Error('CSV 必须包含「镜号」和「画面与动作」。');
  if (new Set(keys).size !== keys.length) throw Error('CSV 存在重复列。');
  for (const k of keys) if (!columns.includes(k)) throw Error(`不支持的 CSV 列：${k}。请对照模板，以免遗漏剧本要求。`);
  if (!rows.length || rows.length > 300) throw Error('CSV 需要 1 至 300 个分镜。');
  const director = { title, premise: '', logline: title, base_style: '', motion_style: '', mood_curve: '', acts: [], characters: [], settings: [], setups: [], music: { brief: '', bpm: 90, arc: '' }, notes: '', forbidVideoModel: false };
  const files = new Set(), links = [];
  function asset(list, name, prefix) {
    let item = list.find(x => x.name === name);
    if (!item) { item = { id: prefix + (list.length + 1), name, look: '' }; list.push(item); }
    return item.id;
  }
  const references = new Map();
  const shots = rows.map((cells, i) => {
    const n = i + 1;
    if (cells.length !== keys.length) throw Error(`第 ${n} 条分镜的列数与表头不一致。`);
    const r = Object.fromEntries(keys.map((k, j) => [k, cells[j]]));
    if (!/^\d+$/.test(r['镜号'].trim()) || Number(r['镜号']) !== n) throw Error(`镜号须从 1 连续排列，第 ${n} 条记录是「${r['镜号']}」。`);
    const seconds = r['时长']?.trim() ? Number(r['时长']) : 5;
    if (!Number.isFinite(seconds) || seconds < 2 || seconds > 15 || !r['画面与动作'].trim()) throw Error(`第 ${n} 镜需要画面与动作，时长为 2 至 15 秒。`);
    const mode = r['底片来源']?.trim() || '视频生成';
    if (!['视频生成','AI 生成视频','整镜 Remotion','remotion','已有素材','已有视频素材'].includes(mode)) throw Error(`第 ${n} 镜底片来源无效：${mode}`);
    const motion = ['整镜 Remotion','remotion'].includes(mode), footage = mode.startsWith('已有');
    const frame = r['首帧图片']?.trim(), video = r['素材文件']?.trim();
    if (footage !== !!video || (video && !VIDEO_EXT.test(video)) || (frame && (!/\.png$/i.test(frame) || motion || footage))) throw Error(`第 ${n} 镜：视频生成可指定 PNG 首帧；已有素材须指定视频文件。`);
    const names = [...new Set((r['人物'] || '').split(/[、,，;]/).map(x => x.trim()).filter(Boolean))];
    const characters = names.map(name => asset(director.characters, name, 'c'));
    const setting = r['场景']?.trim() ? asset(director.settings, r['场景'].trim(), 's') : '';
    for (const [column, kind, id] of [['角色参考图','characters',characters.length === 1 && characters[0]], ['场景参考图','settings',setting]]) {
      const name = r[column]?.trim();
      if (!name) continue;
      if (!id || !/\.png$/i.test(name)) throw Error(`第 ${n} 镜${column}须对应一个明确的角色或场景，使用 PNG 文件名。`);
      const key = `${kind}/${id}`;
      if (references.has(key) && references.get(key) !== name) throw Error(`第 ${n} 镜${column}与已有映射冲突。`);
      references.set(key, name);
    }
    for (const file of [frame, video, r['角色参考图']?.trim(), r['场景参考图']?.trim()].filter(Boolean)) {
      if (/[\\/:\x00]/.test(file)) throw Error(`第 ${n} 镜请填写文件名，不要填写路径。`);
      files.add(file);
    }
    const start = Number(r['素材起点'] || 0);
    if (!Number.isFinite(start) || start < 0 || (!video && start)) throw Error(`第 ${n} 镜素材起点无效。`);
    links.push({ n, frame, video, start });
    let overlay = null;
    if (r['Remotion图层']?.trim()) { try { overlay = parseOverlay(JSON.parse(r['Remotion图层']), seconds); } catch (e) { throw Error(`第 ${n} 镜 Remotion 图层：${e.message}`); } }
    return { n, seconds, what: r['画面与动作'], first_frame: r['首帧画面'] || '', shot_size: r['景别'] || '', camera: [r['机位'], r['运镜']].filter(Boolean).join('；'), lighting: r['光线'] || '', sound_direction: r['对白与声音'] || '', dialogue: r['对白与旁白'] || '', sfx: r['音效'] || '', characters, setting, executor: motion ? 'remotion' : 'video', ...(motion ? { motionId: randomUUID() } : {}), overlay, ...(overlay ? { overlayId: randomUUID() } : {}), act: '', story: '', state: [], skills: [], music_cue: '', transition: 'cut', source: { footage: '', start: 0, end: 0 } };
  });
  return { plan: { director, shots }, files: [...files], links, references };
}

export async function importScript({ dialog, win, store, ffmpeg, ratio }) {
  if (!['16:9','9:16','1:1'].includes(ratio)) throw Error('请选择项目画幅。');
  const pick = await dialog.showOpenDialog(win, { title: '导入 UTF-8 分镜 CSV', properties: ['openFile'], filters: [{ name: 'CSV', extensions: ['csv'] }] });
  if (pick.canceled) return null;
  const csv = pick.filePaths[0], filename = path.basename(csv), title = path.parse(filename).name;
  if ((await fs.stat(csv)).size > 2 * 1024 * 1024) throw Error('CSV 不能超过 2 MiB。');
  const bytes = await fs.readFile(csv);
  const { plan, files, links, references } = parseScript(new TextDecoder('utf-8', { fatal: true }).decode(bytes), title);
  const selected = new Map(), footage = [];
  if (files.length) {
    const media = await dialog.showOpenDialog(win, { title: `选择 CSV 引用的文件：${files.join('、')}`, properties: ['openFile','multiSelections'] });
    if (media.canceled) return null;
    for (const file of media.filePaths) {
      const name = path.basename(file);
      if (selected.has(name)) throw Error(`同名附件：${name}`);
      selected.set(name, file);
    }
    for (const name of files) {
      const file = selected.get(name);
      if (!file) throw Error(`缺少 CSV 引用的附件：${name}`);
      if (VIDEO_EXT.test(name)) footage.push({ ...await probe(await ffmpeg(), file), id: `f${footage.length + 1}`, path: file, name, status: 'new' });
      else {
        const fh = await fs.open(file); try {
          const header = Buffer.alloc(8); await fh.read(header, 0, 8, 0);
          if (!header.equals(Buffer.from('89504e470d0a1a0a','hex'))) throw Error(`${name} 不是 PNG 图片。`);
        } finally { await fh.close(); }
      }
    }
  }
  for (const shot of plan.shots) {
    const { video, start } = links[shot.n - 1];
    if (!video) continue;
    const f = footage.find(x => x.name === video);
    if (start + shot.seconds > f.duration + 0.01) throw Error(`第 ${shot.n} 镜超出 ${video} 的时长。`);
    shot.source = { footage: f.id, start, end: start + shot.seconds };
  }
  const p = store.create({ brief: title, ratio, duration: plan.shots.reduce((v,s) => v + s.seconds, 0) });
  try {
    p.title = title; p.plan = plan; p.footage = footage; p.importedScript = { filename, original: store.rel(p.id, 'script.csv') };
    await fs.writeFile(path.join(store.dir(p.id), 'script.csv'), bytes);
    for (const { n, frame } of links) if (frame) {
      const rel = store.rel(p.id, 'imported', `frame-${n}.png`);
      await fs.mkdir(path.dirname(store.abs(rel)), { recursive: true });
      await fs.copyFile(selected.get(frame), store.abs(rel)); p.assets.keyframes[n] = rel;
    }
    for (const [key, name] of references) {
      const [kind, id] = key.split('/');
      const rel = store.rel(p.id, 'imported', `${kind}-${id}.png`);
      await fs.mkdir(path.dirname(store.abs(rel)), { recursive: true });
      await fs.copyFile(selected.get(name), store.abs(rel)); p.assets[kind][id] = rel;
      p.locks ||= {}; p.locks[kind] ||= {}; p.locks[kind][id] = true;
    }
    for (const stage of ['director','cast','shots','camera','lighting','sound']) p.stages[stage] = 'done';
    return store.save(p);
  } catch (err) { store.remove(p.id); throw err; }
}
