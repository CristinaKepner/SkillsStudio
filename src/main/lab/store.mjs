// Lab projects on disk: <workspace>/lab/<id>/project.json plus its media. Plain JSON so a user
// can read, diff or delete any experiment by hand. A fork is a new project that points at its
// parent and reuses the parent's files by path until it regenerates them.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { upgradeOverlay } from './overlay.mjs';

export class LabStore {
  constructor(workspace) {
    this.workspace = workspace;
    this.root = path.join(workspace, 'lab');
    fs.mkdirSync(this.root, { recursive: true });
  }

  dir(id) {
    if (!/^[a-z0-9-]{6,64}$/.test(id)) throw new Error('bad project id');
    return path.join(this.root, id);
  }

  /** Workspace-relative path, used for every media file so forks can share them. */
  rel(id, ...parts) {
    return path.posix.join('lab', id, ...parts);
  }

  abs(rel) {
    const p = path.resolve(this.workspace, rel);
    if (!p.startsWith(path.resolve(this.workspace) + path.sep)) throw new Error('path outside workspace');
    return p;
  }

  list() {
    const out = [];
    for (const id of fs.readdirSync(this.root)) {
      try {
        const p = JSON.parse(fs.readFileSync(path.join(this.root, id, 'project.json'), 'utf8'));
        out.push({ id: p.id, title: p.plan?.director?.title || p.title, brief: p.brief, updated: p.updated, parent: p.parent || null, root: p.root || p.id, version: p.version || 1, final: p.assets?.final?.file || null, poster: firstPoster(p), usage: p.usage });
      } catch {}
    }
    return out.sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
  }

  get(id) {
    const project = JSON.parse(fs.readFileSync(path.join(this.dir(id), 'project.json'), 'utf8'));
    for (const shot of project.plan?.shots || []) {
      if (typeof shot.overlay === 'string') shot.overlay = upgradeOverlay(shot.overlay, shot.seconds);
      const layer = project.assets.clips[shot.n]?.overlay;
      if (layer && !layer.spec && typeof layer.brief === 'string') {
        layer.spec = upgradeOverlay(layer.brief, shot.seconds);
        delete layer.brief;
      }
    }
    return project;
  }

  save(p) {
    p.updated = new Date().toISOString();
    const d = this.dir(p.id);
    fs.mkdirSync(d, { recursive: true });
    const tmp = path.join(d, 'project.json.tmp');
    fs.writeFileSync(tmp, JSON.stringify(p, null, 1));
    fs.renameSync(tmp, path.join(d, 'project.json'));
    return p;
  }

  create({ brief = '', duration = 60, ratio = '16:9', ingredients = [], language = '中文' } = {}) {
    const id = `${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex')}`;
    const p = {
      schema: 'sslab.lab/1', id, root: id, parent: null, version: 1, title: '', created: new Date().toISOString(),
      brief, duration, ratio, language, ingredients, ledger: [], plan: null,
      stages: { director: 'empty', shots: 'empty', camera: 'empty', lighting: 'empty', sound: 'empty', generate: 'empty', edit: 'empty' },
      assets: { characters: {}, settings: {}, keyframes: {}, clips: {}, bgm: null, final: null },
      chat: [], usage: { images: 0, videoSeconds: 0, llmCalls: 0 }, note: '',
    };
    return this.save(p);
  }

  /** New experiment branched from p: same plan and files, its own id and history. */
  fork(id, note = '') {
    const p = this.get(id);
    const versions = this.list().filter((x) => x.root === (p.root || p.id)).map((x) => x.version || 1);
    const child = this.create({});
    Object.assign(child, structuredClone({ ...p, id: child.id, created: child.created }), { parent: p.id, root: p.root || p.id, version: Math.max(1, ...versions) + 1, note, chat: [] });
    child.usage = { images: 0, videoSeconds: 0, llmCalls: 0 };
    try {
      const source = path.join(this.dir(id), 'stage.dxproj');
      if (fs.existsSync(source)) copyDirectorStage(source, path.join(this.dir(child.id), 'stage.dxproj'));
      return this.save(child);
    } catch (error) {
      fs.rmSync(this.dir(child.id), {recursive: true, force: true});
      throw error;
    }
  }

  remove(id) {
    const lock = path.join(this.dir(id), 'stage.dxproj', '.writer.lock');
    if (fs.existsSync(lock)) {
      const {pid} = JSON.parse(fs.readFileSync(lock, 'utf8'));
      let active = true;
      if (Number.isSafeInteger(pid) && pid > 0) {
        try { process.kill(pid, 0); } catch (error) { active = error.code !== 'ESRCH'; }
      }
      if (active) throw new Error('请先关闭此实验的 3D 导演台。 / Close this experiment’s 3D director first.');
    }
    fs.rmSync(this.dir(id), { recursive: true, force: true });
  }
}

// Snapshot the committed event log, including WAL pages, even while its viewport is open.
// The log refers to immutable media by hash. Copy after the snapshot so every reference resolves.
function copyDirectorStage(from, to) {
  fs.mkdirSync(to);
  const db = new DatabaseSync(path.join(from, 'events.db'), {readOnly: true});
  try { db.prepare('VACUUM INTO ?').run(path.join(to, 'events.db')); }
  finally { db.close(); }
  fs.copyFileSync(path.join(from, 'project.json'), path.join(to, 'project.json'));
  for (const part of ['assets', 'exports']) {
    const source = path.join(from, part);
    const destination = path.join(to, part);
    if (fs.existsSync(source)) fs.cpSync(source, destination, {recursive: true, mode: fs.constants.COPYFILE_FICLONE});
    else fs.mkdirSync(destination);
  }
}

function firstPoster(p) {
  const k = p.assets?.keyframes || {};
  const first = Object.keys(k).sort((a, b) => a - b)[0];
  return first ? k[first] : null;
}
