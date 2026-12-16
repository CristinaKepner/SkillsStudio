import fs from 'node:fs';
import path from 'node:path';

// Existing recipes and MCP responses use "remotion" as the persisted production target.
export function skillTarget(skill) {
  if (String(skill.target).toLowerCase() === 'code2anything') return 'remotion';
  if (skill.target === 'director' || skill.target === 'remotion') return skill.target;
  if (skill.kind === 'video' || skill.pack === 'references') return 'director';
  return skill.pack === 'remotion' || [skill.name, skill.id, skill.title].some(x => /(?:^|[^a-z])remotion(?:$|[^a-z])/i.test(x || '')) ? 'remotion' : 'director';
}

export function code2AnythingSkillFiles(ingredients, catalog, resources, mineRoot) {
  const files = {};
  const names = [];
  let bytes = 0;
  for (const ing of ingredients || []) {
    const entry = catalog.skills.find(s => s.id === ing.id);
    if (skillTarget(entry || ing) !== 'remotion') continue;
    if (!entry) throw Error(`找不到 Code2Anything 技能 ${ing.id}，请重新导入或从配方移除。`);
    const mine = entry.path.startsWith('mine:');
    const root = fs.realpathSync(mine ? mineRoot : resources);
    const dir = fs.realpathSync(path.resolve(root, mine ? entry.path.slice(5) : entry.path));
    if (!dir.startsWith(root + path.sep)) throw Error('Code2Anything 技能路径超出了技能库。');
    const name = entry.id.toLowerCase().replace(/[^a-z0-9-]/g, '-');
    if (!name || names.includes(name)) throw Error('Code2Anything 技能标识冲突。');
    names.push(name);
    const read = (rel) => {
      const file = path.join(dir, rel);
      const stat = fs.lstatSync(file);
      if (!stat.isFile() || stat.nlink !== 1 || fs.realpathSync(file) !== file) throw Error('Code2Anything 技能仅支持普通文件。');
      bytes += stat.size;
      if (bytes > 2 * 1024 * 1024 || Object.keys(files).length >= 256) throw Error('所选 Code2Anything 技能超过 2 MiB 或 256 个文件。');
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
