import fs from 'node:fs';
import path from 'node:path';

export function skillTarget(skill) {
  if (skill.target === 'director' || skill.target === 'remotion') return skill.target;
  if (skill.kind === 'video' || skill.pack === 'references') return 'director';
  return skill.pack === 'remotion' || [skill.name, skill.id, skill.title].some(x => /(?:^|[^a-z])remotion(?:$|[^a-z])/i.test(x || '')) ? 'remotion' : 'director';
}

export function motionSkillFiles(ingredients, catalog, resources, mineRoot) {
  const files = {};
  const names = [];
  let bytes = 0;
  for (const ing of ingredients || []) {
    const entry = catalog.skills.find(s => s.id === ing.id);
    if (skillTarget(entry || ing) !== 'remotion') continue;
    if (!entry) throw Error(`找不到动画技能 ${ing.id}，请重新导入或从配方移除。`);
    const mine = entry.path.startsWith('mine:');
    const root = fs.realpathSync(mine ? mineRoot : resources);
    const dir = fs.realpathSync(path.resolve(root, mine ? entry.path.slice(5) : entry.path));
    if (!dir.startsWith(root + path.sep)) throw Error('动画技能路径超出了技能库。');
    const name = entry.id.toLowerCase().replace(/[^a-z0-9-]/g, '-');
    if (!name || names.includes(name)) throw Error('动画技能标识冲突。');
    names.push(name);
    const read = (rel) => {
      const file = path.join(dir, rel);
      const stat = fs.lstatSync(file);
      if (!stat.isFile() || stat.nlink !== 1 || fs.realpathSync(file) !== file) throw Error('动画技能仅支持普通文件。');
      bytes += stat.size;
      if (bytes > 2 * 1024 * 1024 || Object.keys(files).length >= 256) throw Error('所选动画技能超过 2 MiB 或 256 个文件。');
      return fs.readFileSync(file, 'utf8');
    };
    const body = read('SKILL.md').replace(/^﻿?---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '');
    const desc = String(entry.description || entry.blurb || entry.title || name).replace(/\s+/g, ' ').slice(0, 600);
    files[`${name}/SKILL.md`] = `---\nname: ${name}\ndescription: ${JSON.stringify(desc)}\n---\n${body}${ing.note ? `\n\nProject note: ${ing.note}` : ''}`;
    const walk = rel => {
      for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
        if (e.name.startsWith('.') || e.name === 'node_modules' || e.isSymbolicLink()) continue;
        const child = path.posix.join(rel, e.name);
        if (e.isDirectory()) walk(child);
        else if (child !== 'SKILL.md' && e.isFile() && /\.(md|mdx|tsx?|jsx?)$/i.test(e.name)) files[`${name}/${child}`] = read(child);
      }
    };
    walk('');
  }
  return { names, files };
}

// This bootstrap runs inside the disposable author container, not on the host.
const loadPlugin = `const fs=require('node:fs'),path=require('node:path');const {spawn}=require('node:child_process');
const {files,prompt}=JSON.parse(fs.readFileSync(0,'utf8'));const root=fs.mkdtempSync('/tmp/ss-skills-');
fs.mkdirSync(root+'/.claude-plugin');fs.writeFileSync(root+'/.claude-plugin/plugin.json',JSON.stringify({name:'motion'}));
for(const [rel,text] of Object.entries(files)){const f=path.resolve(root,'skills',rel);if(!f.startsWith(root+'/skills/'))throw Error('Invalid skill file');fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,text);}
const [cmd,...args]=process.argv.slice(1);const p=spawn(cmd,[...args,'--plugin-dir',root],{stdio:['pipe','inherit','inherit']});p.on('exit',c=>{process.exitCode=c??1});p.stdin.end(prompt);`;

export function motionSkillInvocation(bundle, command, prompt) {
  if (!bundle?.names.length) return { command: [...command, '--disable-slash-commands', '--tools', 'Read,Write,Edit,Glob,Grep'], input: prompt };
  const selected = bundle.names.map(n => `motion:${n}`).join(', ');
  return { command: ['node', '-e', loadPlugin, ...command, '--tools', 'Read,Write,Edit,Glob,Grep,Skill'], input: JSON.stringify({ files: bundle.files, prompt: `For this shot use the Skill tool to load the selected Remotion skills: ${selected}. Use only the skills selected for this job.\n${prompt}` }) };
}
