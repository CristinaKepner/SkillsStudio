// Where full conversation traces go when the user turns them on (Settings → Data), and how they
// come back out. One JSON object per line, per experiment and day:
//   <workspace>/lab/<id>/traces/<YYYY-MM-DD>.jsonl
// A step the user took (a director turn, a replan, looking at footage, a generation job) is a
// "turn": a `turn` line, then every model call and decision made during it, then `turn_end`.
// Calls from the user's own agent over the local connection land in the experiment they name, or
// in <workspace>/agent/traces/ when they name none. Everything stays on this machine until the
// user exports it.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { traceScope, slim } from '../trace.mjs';

const day = () => new Date().toISOString().slice(0, 10);
const ID = /^[a-z0-9-]{6,64}$/;

export class TraceLog {
  /** workspace(): the workspace folder; enabled(): whether traces are on; version: the app's. */
  constructor({ workspace, enabled, version = '' }) {
    this.workspace = workspace;
    this.enabled = enabled;
    this.version = version;
  }

  dir(projectId) {
    return projectId ? path.join(this.workspace(), 'lab', projectId, 'traces') : path.join(this.workspace(), 'agent', 'traces');
  }

  append(projectId, obj) {
    const d = this.dir(projectId);
    fs.mkdirSync(d, { recursive: true });
    fs.appendFileSync(path.join(d, `${day()}.jsonl`), `${JSON.stringify(obj)}\n`);
  }

  /** Run fn as one turn of an experiment's trace (just fn when traces are off or the id is odd). */
  async run(projectId, meta, fn) {
    if (!this.enabled() || !ID.test(String(projectId || ''))) return fn();
    const turn = `${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
    const t0 = Date.now();
    let calls = 0;
    const write = (o) => { try { this.append(projectId, { turn, ...o }); } catch {} };
    write({ type: 'turn', at: new Date().toISOString(), app: this.version, ...slim(meta) });
    try {
      // Every entry is slimmed here, whoever recorded it: no media blobs or keys reach the file.
      const out = await traceScope.run((e) => { if (e.type === 'call') calls++; write(slim(e)); }, fn);
      write({ type: 'turn_end', at: new Date().toISOString(), ms: Date.now() - t0, calls });
      return out;
    } catch (e) {
      write({ type: 'turn_end', at: new Date().toISOString(), ms: Date.now() - t0, calls, error: String(e?.message || e).slice(0, 2000) });
      throw e;
    }
  }

  /** One entry outside a turn (a tool call from the user's own agent). */
  record(projectId, entry) {
    if (!this.enabled()) return;
    try { this.append(ID.test(String(projectId || '')) ? projectId : null, { at: new Date().toISOString(), ...slim(entry) }); } catch {}
  }

  /** Every trace file: [{ project, file, bytes }]. */
  files() {
    const out = [];
    const add = (project, d) => { try { for (const f of fs.readdirSync(d)) if (f.endsWith('.jsonl')) out.push({ project, file: path.join(d, f), bytes: fs.statSync(path.join(d, f)).size }); } catch {} };
    const lab = path.join(this.workspace(), 'lab');
    try { for (const id of fs.readdirSync(lab)) if (ID.test(id)) add(id, path.join(lab, id, 'traces')); } catch {}
    add(null, this.dir(null));
    return out;
  }

  stats() {
    const files = this.files();
    let turns = 0;
    for (const f of files) { try { turns += (fs.readFileSync(f.file, 'utf8').match(/"type":"turn"/g) || []).length; } catch {} }
    return { on: !!this.enabled(), files: files.length, bytes: files.reduce((a, f) => a + f.bytes, 0), turns, projects: new Set(files.map((f) => f.project).filter(Boolean)).size };
  }

  clear() {
    for (const f of this.files()) fs.rmSync(f.file, { force: true });
    return this.stats();
  }

  /**
   * Put everything for an export in `dest` (a fresh folder): every trace, each experiment's
   * project.json (its chat, plan and ledger, for context), the scouting session logs and the
   * "My director" memory, with a manifest. The caller zips it.
   */
  collect(dest, { sessionsDir, personaFile, list = () => [] } = {}) {
    const files = this.files();
    const projects = {};
    for (const f of files) {
      const to = f.project ? path.join(dest, 'experiments', f.project, 'traces') : path.join(dest, 'agent', 'traces');
      fs.mkdirSync(to, { recursive: true });
      fs.copyFileSync(f.file, path.join(to, path.basename(f.file)));
      if (f.project && !projects[f.project]) {
        projects[f.project] = true;
        try { fs.copyFileSync(path.join(this.workspace(), 'lab', f.project, 'project.json'), path.join(dest, 'experiments', f.project, 'project.json')); } catch {}
      }
    }
    let sessions = 0;
    if (sessionsDir && fs.existsSync(sessionsDir)) {
      const to = path.join(dest, 'scout-sessions');
      for (const f of fs.readdirSync(sessionsDir).filter((x) => x.endsWith('.json'))) { fs.mkdirSync(to, { recursive: true }); fs.copyFileSync(path.join(sessionsDir, f), path.join(to, f)); sessions++; }
    }
    if (personaFile && fs.existsSync(personaFile)) fs.copyFileSync(personaFile, path.join(dest, 'persona.json'));
    const meta = new Map(list().map((x) => [x.id, x]));
    const manifest = {
      format: 'skillslab.traces/1',
      app: this.version,
      exported: new Date().toISOString(),
      note: 'One JSON object per line. A "turn" line starts a step the user took; "call" lines are model calls inside it (complete request, raw reply with thinking, usage, ms); "decision" lines are what the director decided; "turn_end" closes it. "tool" lines are calls from the user\'s own agent. Images and audio are replaced by a size note.',
      experiments: Object.keys(projects).map((id) => ({ id, title: meta.get(id)?.title || '', brief: meta.get(id)?.brief || '' })),
      scoutSessions: sessions,
      files: files.length,
      bytes: files.reduce((a, f) => a + f.bytes, 0),
    };
    fs.writeFileSync(path.join(dest, 'manifest.json'), JSON.stringify(manifest, null, 2));
    return manifest;
  }
}
