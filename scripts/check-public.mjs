#!/usr/bin/env node
// Pre-publication check: report anything in the tree that should not be in a public repository
// — credentials, internal hosts and paths, and internal product names. Reports, never edits.
//   node scripts/check-public.mjs [--verbose]

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const VERBOSE = process.argv.includes('--verbose');
const SKIP = new Set(['node_modules', '.git', 'dist', '.selftest', 'workspace', 'img']);

const RULES = [
  { id: 'credential', level: 'block', re: /\b(sk-ant-[A-Za-z0-9_-]{10,}|sk-[A-Za-z0-9]{24,}|AKIA[0-9A-Z]{12,}|LTAI[0-9A-Za-z]{8,}|ghp_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/ },
  // /home/node/ is the fixed user of the official Node image the Remotion runtime runs in, not anyone's machine.
  { id: 'local path', level: 'block', re: /\/inspire\/[A-Za-z0-9_./-]+|\/Users\/[a-z0-9._-]+\/|\/home\/(?!node\/)[a-z0-9._-]+\// },
  { id: 'internal host', level: 'block', re: /\b(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(:\d+)?\b|\bmosshub\b|\bfeishu\.cn\/(wiki|docx)\b/ },
  { id: 'creator attribution left in a bundled skill', level: 'warn', re: /"(author|author_handle|username|avatar_url|source_url|case_name)"\s*:/, only: /^resources\// },
  { id: 'internal product name', level: 'review', re: /\b(MOSS|mosscreate|DirectorX|Director 导出|LibTV|liblib)\b/i },
  { id: 'vendor model or API name', level: 'info', re: /\b(Ark|Seedance|Seedream|doubao|豆包|Kling|星流)\b/i },
];

const counts = new Map();
const samples = new Map();

function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') && e.name !== '.github') continue;
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (p === path.join(ROOT, 'vendor/directorx/apps/desktop/out')) continue;
    if (e.isDirectory()) {
      walk(p);
      continue;
    }
    if (!/\.(mjs|cjs|js|json|md|txt|py|ya?ml|html|css|jsonl)$/i.test(e.name)) continue;
    if (e.name === 'package-lock.json') continue;
    if (fs.statSync(p).size > 4e6) continue;
    const rel = path.relative(ROOT, p);
    const text = fs.readFileSync(p, 'utf8');
    text.split('\n').forEach((line, i) => {
      for (const r of RULES) {
        if (r.only && !r.only.test(rel)) continue;
        const m = line.match(r.re);
        if (!m) continue;
        // The check script and the docs describe these patterns on purpose.
        if (/^(scripts\/(check-public|build-catalog)\.mjs|docs\/(LAUNCH|SECURITY|SHARED_LIBRARY)\.md|NOTICE\.md|README)/.test(rel)) continue;
        const key = `${r.level}\u0000${r.id}`;
        counts.set(key, (counts.get(key) || 0) + 1);
        const s = samples.get(key) || [];
        if (s.length < (VERBOSE ? 50 : 4)) s.push(`${rel}:${i + 1}: …${line.trim().slice(Math.max(0, line.indexOf(m[0]) - 30), line.indexOf(m[0]) + 70).trim()}…`);
        samples.set(key, s);
      }
    });
  }
}

walk(ROOT);

const order = { block: 0, warn: 1, review: 2, info: 3 };
const rows = [...counts.entries()].sort((a, b) => order[a[0].split('\u0000')[0]] - order[b[0].split('\u0000')[0]]);
let blocking = 0;
for (const [key, n] of rows) {
  const [level, id] = key.split('\u0000');
  if (level === 'block') blocking += n;
  console.log(`\n[${level}] ${id}: ${n} line(s)`);
  for (const s of samples.get(key)) console.log(`  ${s}`);
}
if (!rows.length) console.log('Nothing found.');
console.log(`
block  — fix before publishing anywhere.
warn   — a bundled skill still credits a third party inline; the catalog build should have stripped it.
review — internal product names. Fine in a private repo; decide before going public.
info   — public vendor and model names; normally fine.`);
process.exit(blocking ? 1 : 0);
