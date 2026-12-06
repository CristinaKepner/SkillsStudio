// Distill approved template cards into a finished skill folder, then install or export it.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createMessage, baseParams, parseJsonReply, refusalText, textOf } from '../llm.mjs';
import { SKILL_SCHEMA, JSON_HINT } from '../reverse/schema.mjs';
import { slugify } from '../reverse/reverse.mjs';

const SYSTEM = `You write Agent Skills (SKILL.md folders) for AI video creation. A skill is loaded by an agent such as Claude Code when its description matches the user's request, so:
- the description says what the skill does and when to use it, with the phrases users actually say (in English and the user's language);
- the body is an operating procedure an agent can follow end to end: inputs to ask for, numbered workflow, prompt templates with {placeholders}, a QA checklist that can be checked against frames, pitfalls, and what to do when a step fails;
- generalise across all the approved reference cards; keep what they share, note variants;
- follow the user's review notes: they decide what counts as the technique;
- never paste long verbatim text from the source authors; credit sources in a references file instead (handles and URLs are given);
- keep it model-agnostic where possible, and name concrete models only as examples.`;

export async function distillSkill({ client, model, cards, existing, userNote, language = 'Chinese', effort = 'high', signal, maxTokens = 48000 }) {
  const blocks = cards.map((c, i) => {
    const review = c.review || {};
    return [
      `### Reference ${i + 1}: ${c.card.title}`,
      c.source.post_url ? `Source: ${c.source.post_url}${c.source.author_handle ? ` (@${c.source.author_handle})` : ''}` : 'Source: local reference video',
      `User rating: ${review.rating ?? '—'}/5. User notes: ${review.notes || '(none)'}`,
      'Card JSON:',
      JSON.stringify(c.card),
    ].join('\n');
  });
  const text = [
    `Write the skill in ${language} (keep "name" in English kebab-case). ${cards.length} reference card(s) the user approved follow.`,
    userNote ? `What the user wants this skill to be:\n"""\n${userNote}\n"""` : '',
    existing ? `This updates an existing skill. Current SKILL.md:\n"""\n${existing.slice(0, 40000)}\n"""\nKeep its name unless it is clearly wrong.` : '',
    ...blocks,
  ]
    .filter(Boolean)
    .join('\n\n');
  const params = {
    ...baseParams(model, { effort }),
    max_tokens: maxTokens,
    system: SYSTEM,
    messages: [{ role: 'user', content: text }],
    output_config: { effort, format: { type: 'json_schema', schema: SKILL_SCHEMA } },
    __jsonHint: `${JSON_HINT}\nSchema:\n${JSON.stringify(SKILL_SCHEMA)}`,
  };
  let msg = await createMessage(client, params, { signal });
  try {
    parseJsonReply(msg);
  } catch {
    // One retry with the contract repeated at the end of the conversation.
    const again = { ...params, messages: [...params.messages, { role: 'assistant', content: msg.content }, { role: 'user', content: 'That reply was not a JSON object. Send the same content again as one JSON object matching the schema, with no prose and no code fence.' }] };
    msg = await createMessage(client, again, { signal });
  }
  const refusal = refusalText(msg);
  if (refusal) throw new Error(refusal);
  let skill;
  try {
    skill = parseJsonReply(msg);
  } catch (e) {
    const raw = textOf(msg);
    throw new Error(`${e.message} (stop_reason=${msg.stop_reason}, ${raw.length} chars: ${raw.slice(0, 160)}…${raw.slice(-160)})`);
  }
  skill.name = slugify(skill.name);
  return { skill, usage: msg.usage, model: msg.model };
}

export function safeRelPath(p) {
  const norm = path.posix.normalize(String(p).replace(/\\/g, '/')).replace(/^\/+/, '');
  if (!norm || norm.startsWith('..') || norm.includes('/../') || /[\x00-\x1f]/.test(norm)) return null;
  if (!/^[A-Za-z0-9._\-/]+$/.test(norm)) return null;
  if (norm === 'SKILL.md' || norm.split('/').length > 4) return null;
  // Distilled skills carry documents and data only. Executable code generated from web
  // material is not written; a user can add scripts by hand after review.
  if (!/\.(md|json|txt|ya?ml|csv)$/i.test(norm)) return null;
  return norm;
}

function yaml(s) {
  return JSON.stringify(String(s).replace(/\s+/g, ' ').trim());
}

/** Write the skill folder. Returns the folder path. Version bumps when the folder exists. */
export function writeSkillFolder({ root, skill, cards, model }) {
  const dir = path.join(root, skill.name);
  let version = 1;
  const provPath = path.join(dir, 'provenance.json');
  if (fs.existsSync(provPath)) {
    try {
      version = (JSON.parse(fs.readFileSync(provPath, 'utf8')).version || 0) + 1;
    } catch {}
  }
  fs.mkdirSync(dir, { recursive: true });
  const md = `---\nname: ${skill.name}\ndescription: ${yaml(skill.description)}\n---\n\n${skill.skill_md_body.trim()}\n`;
  fs.writeFileSync(path.join(dir, 'SKILL.md'), md);
  const written = ['SKILL.md'];
  for (const f of skill.files || []) {
    const rel = safeRelPath(f.path);
    if (!rel) continue;
    const p = path.join(dir, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, f.content);
    written.push(rel);
  }
  const sources = cards.map((c) => ({ title: c.card.title, post_url: c.source.post_url || null, author: c.source.author_handle || null, rating: c.review?.rating ?? null }));
  const refs = ['# Sources', '', 'This skill was distilled by SkillsLab Studio from these reference works. Credit belongs to their authors; no media from them is included.', '', ...sources.map((s) => `- ${s.title}${s.author ? ` — @${s.author}` : ''}${s.post_url ? ` — ${s.post_url}` : ''}`), ''];
  fs.mkdirSync(path.join(dir, 'references'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'references', 'sources.md'), refs.join('\n'));
  const prov = { schema: 'sslab.provenance/1', name: skill.name, version, distilled_at: new Date().toISOString(), model, sources, changelog: skill.changelog, files: written };
  fs.writeFileSync(provPath, JSON.stringify(prov, null, 2));
  return dir;
}

export function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (e.name === '.DS_Store') continue;
    const s = path.join(src, e.name);
    const d = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(s, d);
    else if (e.isFile()) fs.copyFileSync(s, d);
  }
}

/** Install a skill folder into a skills directory (e.g. ~/.claude/skills). */
export function installSkill(srcDir, targetRoot) {
  const name = path.basename(srcDir);
  const dst = path.join(targetRoot, name);
  if (fs.existsSync(dst)) {
    const backup = `${dst}.bak-${Date.now()}`;
    fs.renameSync(dst, backup);
  }
  copyDir(srcDir, dst);
  return dst;
}

// ---------- minimal zip writer (deflate), so export works without external tools ----------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  if (zlib.crc32) return zlib.crc32(buf) >>> 0;
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function listFiles(dir, base = '') {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === '.DS_Store') continue;
    const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...listFiles(path.join(dir, e.name), rel));
    else if (e.isFile()) out.push(rel);
  }
  return out.sort();
}

export function zipDir(srcDir, outFile) {
  const prefix = path.basename(srcDir);
  const parts = [];
  const central = [];
  let offset = 0;
  for (const rel of listFiles(srcDir)) {
    const data = fs.readFileSync(path.join(srcDir, rel));
    const comp = zlib.deflateRawSync(data, { level: 9 });
    const name = Buffer.from(`${prefix}/${rel}`, 'utf8');
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8 names
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(0, 10);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    parts.push(local, name, comp);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    c.writeUInt16LE(20, 6);
    c.writeUInt16LE(0x0800, 8);
    c.writeUInt16LE(8, 10);
    c.writeUInt32LE(0, 12);
    c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(comp.length, 20);
    c.writeUInt32LE(data.length, 24);
    c.writeUInt16LE(name.length, 28);
    c.writeUInt32LE(offset, 42);
    central.push(c, name);
    offset += local.length + name.length + comp.length;
  }
  const cdir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  const count = central.length / 2;
  end.writeUInt16LE(count, 8);
  end.writeUInt16LE(count, 10);
  end.writeUInt32LE(cdir.length, 12);
  end.writeUInt32LE(offset, 16);
  fs.writeFileSync(outFile, Buffer.concat([...parts, cdir, end]));
  return outFile;
}
