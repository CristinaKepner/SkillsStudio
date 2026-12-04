// Workspace on disk: candidates (one folder per source video), distilled skills, scout logs.
// Plain JSON files so users can inspect, back up or version them.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { canonicalXUrl } from './media/fetch.mjs';

export class Store {
  constructor(root) {
    this.root = root;
    for (const d of ['candidates', 'skills', 'sessions', 'exports']) fs.mkdirSync(path.join(root, d), { recursive: true });
  }

  candDir(id) {
    if (!/^[a-z]-[A-Za-z0-9_-]{4,64}$/.test(id)) throw new Error('bad candidate id');
    return path.join(this.root, 'candidates', id);
  }

  static idFor({ post_url, file, url }) {
    const x = post_url && canonicalXUrl(post_url);
    if (x) return 'x-' + x.split('/').pop();
    const h = crypto.createHash('sha1').update(String(post_url || url || file || Math.random())).digest('hex').slice(0, 16);
    return (file ? 'f-' : 'u-') + h;
  }

  read(id) {
    const p = path.join(this.candDir(id), 'candidate.json');
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  }

  write(c) {
    const dir = this.candDir(c.id);
    fs.mkdirSync(dir, { recursive: true });
    c.updated = new Date().toISOString();
    const tmp = path.join(dir, `.candidate.${process.pid}.tmp`);
    fs.writeFileSync(tmp, JSON.stringify(c, null, 2));
    fs.renameSync(tmp, path.join(dir, 'candidate.json'));
    return c;
  }

  update(id, fn) {
    const c = this.read(id);
    const r = fn(c) || c;
    return this.write(r);
  }

  /** Create or merge a candidate. Returns {candidate, created}. */
  upsert(source, extra = {}) {
    const id = Store.idFor(source);
    const dir = this.candDir(id);
    if (fs.existsSync(path.join(dir, 'candidate.json'))) {
      const c = this.read(id);
      c.source = { ...source, ...c.source, ...Object.fromEntries(Object.entries(source).filter(([, v]) => v !== '' && v != null)) };
      return { candidate: this.write(c), created: false };
    }
    const c = {
      schema: 'sslab.candidate/1',
      id,
      created: new Date().toISOString(),
      status: 'new',
      source: { ...source, post_url: (source.post_url && canonicalXUrl(source.post_url)) || source.post_url || null },
      media: null,
      cards: [],
      review: { rating: null, approved: false, notes: '' },
      ...extra,
    };
    return { candidate: this.write(c), created: true };
  }

  list() {
    const dir = path.join(this.root, 'candidates');
    const out = [];
    for (const id of fs.readdirSync(dir)) {
      try {
        out.push(this.read(id));
      } catch {}
    }
    return out.sort((a, b) => String(b.created).localeCompare(String(a.created)));
  }

  remove(id) {
    fs.rmSync(this.candDir(id), { recursive: true, force: true });
  }

  readJson(id, rel) {
    const p = path.join(this.candDir(id), rel);
    if (!p.startsWith(this.candDir(id) + path.sep)) throw new Error('bad path');
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  }

  writeText(id, rel, text) {
    const p = path.join(this.candDir(id), rel);
    if (!p.startsWith(this.candDir(id) + path.sep)) throw new Error('bad path');
    fs.writeFileSync(p, text);
    return p;
  }

  skillsRoot() {
    return path.join(this.root, 'skills');
  }

  listSkills() {
    const root = this.skillsRoot();
    const out = [];
    for (const name of fs.readdirSync(root)) {
      const md = path.join(root, name, 'SKILL.md');
      if (!fs.existsSync(md)) continue;
      let prov = null;
      try {
        prov = JSON.parse(fs.readFileSync(path.join(root, name, 'provenance.json'), 'utf8'));
      } catch {}
      out.push({ name, dir: path.join(root, name), skill_md: fs.readFileSync(md, 'utf8'), provenance: prov });
    }
    return out.sort((a, b) => String(b.provenance?.distilled_at || '').localeCompare(String(a.provenance?.distilled_at || '')));
  }

  logSession(obj) {
    const p = path.join(this.root, 'sessions', `${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    fs.writeFileSync(p, JSON.stringify(obj, null, 2));
    return p;
  }
}
