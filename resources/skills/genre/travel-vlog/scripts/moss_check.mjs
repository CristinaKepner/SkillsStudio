// Validate a travel-vlog moss_workflow.json against the real MOSS r55 node registry and graph rules,
// using SkillsLab's validator (static: node types, params schema, port typing, missing inputs). No generation.
// Usage: node moss_check.mjs <run_dir>/moss_workflow.json   (SKILLSLAB_ROOT overrides the SkillsLab checkout)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const root = process.env.SKILLSLAB_ROOT || '<local>';
const { validateWorkflow } = await import(pathToFileURL(join(root, 'scripts/moss-source.mjs')));
const wf = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const r = await validateWorkflow(wf);
console.log(JSON.stringify({ valid: r.valid, errors: r.errors, warnings: r.warnings || [], nodes: wf.nodes.length, edges: wf.edges.length }));
process.exit(r.valid ? 0 : 1);
