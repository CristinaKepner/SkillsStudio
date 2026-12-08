// The asset library: characters, settings and props kept across experiments, in
// <workspace>/assets/assets.json plus their images in <workspace>/assets/images/<id>/. Plain JSON and
// image files, so other tools can read them and a folder copy is a backup. A character has a fixed
// identity, one or more outfits, a voice and reference images (one is the main one, used when the
// character is cast in an experiment).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const KINDS = ['character', 'setting', 'prop'];
const IMG = /\.(png|jpe?g|webp)$/i;

export class AssetStore {
  constructor(workspace) {
    this.workspace = workspace;
    this.root = path.join(workspace, 'assets');
    this.file = path.join(this.root, 'assets.json');
  }

  load() {
    try { return JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { return { schema: 'sslab.assets/1', items: [] }; }
  }

  write(db) {
    fs.mkdirSync(this.root, { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(db, null, 1));
    fs.renameSync(tmp, this.file);
  }

  list(kind) {
    return this.load().items.filter((x) => !kind || x.kind === kind).sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
  }

  get(id) {
    const x = this.load().items.find((i) => i.id === id);
    if (!x) throw new Error('资产库里没有这一项');
    return x;
  }

  /** Create or update. Unknown fields are dropped; outfits keep exactly one default. */
  save(patch) {
    const db = this.load();
    const now = new Date().toISOString();
    let x = patch.id ? db.items.find((i) => i.id === patch.id) : null;
    if (!x) {
      const kind = KINDS.includes(patch.kind) ? patch.kind : 'character';
      x = { id: `${kind.slice(0, 4)}-${crypto.randomBytes(4).toString('hex')}`, kind, name: '', role: '', identity: '', outfits: [], voice: '', look: '', tags: [], refs: [], usedIn: [], created: now };
      db.items.push(x);
    }
    for (const k of ['name', 'role', 'identity', 'voice', 'look']) if (patch[k] !== undefined) x[k] = String(patch[k]).slice(0, 2000);
    if (Array.isArray(patch.tags)) x.tags = patch.tags.map(String).slice(0, 12);
    if (Array.isArray(patch.outfits)) {
      x.outfits = patch.outfits.filter((o) => o && (o.look || o.name)).slice(0, 12).map((o) => ({ name: String(o.name || '').slice(0, 40), look: String(o.look || '').slice(0, 600), default: !!o.default }));
      if (x.outfits.length && !x.outfits.some((o) => o.default)) x.outfits[0].default = true;
      let seen = false;
      for (const o of x.outfits) { if (o.default && seen) o.default = false; if (o.default) seen = true; }
    }
    if (Array.isArray(patch.usedIn)) x.usedIn = [...new Set(patch.usedIn.map(String))].slice(-50);
    x.updated = now;
    this.write(db);
    return x;
  }

  remove(id) {
    const db = this.load();
    db.items = db.items.filter((i) => i.id !== id);
    this.write(db);
    fs.rmSync(path.join(this.root, 'images', id.replace(/[^a-z0-9-]/gi, '')), { recursive: true, force: true });
    return true;
  }

  /** Copy an image file in as a reference; the first one, or `main`, becomes the main reference. */
  addRef(id, src, { main = false, from = '' } = {}) {
    if (!IMG.test(src)) throw new Error('只能放 PNG、JPG 或 WebP 图片');
    if (fs.statSync(src).size > 30 * 1024 * 1024) throw new Error('图片太大（超过 30 MB）');
    const db = this.load();
    const x = db.items.find((i) => i.id === id);
    if (!x) throw new Error('资产库里没有这一项');
    const dir = path.join(this.root, 'images', id.replace(/[^a-z0-9-]/gi, ''));
    fs.mkdirSync(dir, { recursive: true });
    const name = `${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}${path.extname(src).toLowerCase()}`;
    fs.copyFileSync(src, path.join(dir, name));
    const rel = path.posix.join('assets', 'images', path.basename(dir), name);
    if (main || !x.refs.length) for (const r of x.refs) r.main = false;
    x.refs.push({ file: rel, main: main || !x.refs.length, from: String(from).slice(0, 200) });
    x.refs = x.refs.slice(-12);
    if (!x.refs.some((r) => r.main)) x.refs[0].main = true;
    x.updated = new Date().toISOString();
    this.write(db);
    return x;
  }

  setMain(id, file) {
    const db = this.load();
    const x = db.items.find((i) => i.id === id);
    if (!x || !x.refs.some((r) => r.file === file)) throw new Error('没有这张图');
    for (const r of x.refs) r.main = r.file === file;
    this.write(db);
    return x;
  }

  removeRef(id, file) {
    const db = this.load();
    const x = db.items.find((i) => i.id === id);
    if (!x) throw new Error('资产库里没有这一项');
    x.refs = x.refs.filter((r) => r.file !== file);
    if (x.refs.length && !x.refs.some((r) => r.main)) x.refs[0].main = true;
    try { fs.rmSync(path.join(this.workspace, file), { force: true }); } catch {}
    this.write(db);
    return x;
  }

  mainRef(x) {
    return (x.refs.find((r) => r.main) || x.refs[0])?.file || null;
  }
}

/** A character as the Lab plans with it: identity, the default outfit, voice. */
export function asCharacter(a, id) {
  const outfit = a.outfits?.find((o) => o.default) || a.outfits?.[0];
  return { id, name: a.name, role: a.role || '', identity: a.identity || '', wardrobe: outfit?.look || '', voice: a.voice || '', look: [a.identity, outfit?.look].filter(Boolean).join('；'), asset: a.id };
}
