// Run by CI before packaging (never on the working copy): make the bundled resources smaller
// without losing anything the app reads.
//  - Every JSON file is minified (pretty-printing costs space and nothing else).
//  - A bundled reference card drops the fields its SKILL.md was rendered from (skill_draft,
//    reproduction_plan, tool_guess, uncertainties): the app shows and exports SKILL.md, and the
//    planner reads only the card's format, structure, shots, style, sound and techniques.
// Usage: node scripts/slim-resources.mjs [resources-dir]
import fs from 'node:fs';
import path from 'node:path';

export const CARD_DROP = ['skill_draft', 'reproduction_plan', 'tool_guess', 'uncertainties'];

/** The slimmed text of one JSON file, or null when it is not JSON. */
export function slimJson(file, text) {
  let v;
  try { v = JSON.parse(text); } catch { return null; }
  if (path.basename(file) === 'card.json' && fs.existsSync(path.join(path.dirname(file), 'SKILL.md')) && v && typeof v === 'object') {
    for (const k of CARD_DROP) delete v[k];
  }
  return JSON.stringify(v);
}

export function slimResources(dir) {
  let files = 0;
  let saved = 0;
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f);
      else if (f.endsWith('.json')) {
        const t = fs.readFileSync(f, 'utf8');
        const m = slimJson(f, t);
        if (m == null || m.length >= t.length) continue;
        fs.writeFileSync(f, m);
        files++;
        saved += Buffer.byteLength(t) - Buffer.byteLength(m);
      }
    }
  };
  walk(dir);
  return { files, saved };
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('slim-resources.mjs')) {
  const dir = process.argv[2] || 'resources';
  const r = slimResources(dir);
  console.log(`${r.files} files, ${(r.saved / 1048576).toFixed(1)} MB saved`);
}
