import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { mineEntries } from '../src/main/lab/mine.mjs';
import { ingredientText, skillMenu } from '../src/main/lab/plan.mjs';
import { motionSkillFiles, motionSkillInvocation, skillTarget } from '../src/main/lab/motion-skills.mjs';

test('selected animation skills go to the CLI with their references, not to director planning', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'skill-routing-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  for (const name of ['orbit', 'story']) {
    const dir = path.join(root, name);
    await fs.mkdir(path.join(dir, 'rules'), { recursive: true });
    await fs.writeFile(path.join(dir, 'SKILL.md'), `---\nname: ${name}\ntarget-agent: ${name === 'orbit' ? 'remotion' : 'director'}\ndescription: How to use ${name}\n---\n# ${name}\nPRIVATE_${name}_INSTRUCTIONS`);
    await fs.writeFile(path.join(dir, 'rules', 'sample.md'), 'reference');
  }
  const catalog = { skills: mineEntries(root) };
  const menu = skillMenu(catalog, 'orbit', 10);
  const orbit = catalog.skills.find(s => s.name === 'orbit');
  assert.doesNotMatch(menu, /mine-orbit/);
  assert.doesNotMatch(ingredientText(orbit, root), /PRIVATE_orbit/);
  const bundle = motionSkillFiles(catalog.skills, catalog, root, root);
  assert.deepEqual(bundle.names, ['mine-orbit']);
  assert.match(bundle.files['mine-orbit/SKILL.md'], /PRIVATE_orbit/);
  assert.equal(bundle.files['mine-orbit/rules/sample.md'], 'reference');
  assert.equal(motionSkillFiles([], catalog, root, root).names.length, 0);
  assert.ok(motionSkillInvocation(bundle, ['claude'], 'go').input.includes('motion:mine-orbit'));
  assert.equal(skillTarget({ name: 'remotion-best-practices' }), 'remotion');
  assert.equal(skillTarget({ name: 'animation-storyboarding' }), 'director');
});
