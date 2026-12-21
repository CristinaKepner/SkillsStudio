// The calling application owns all paths. A plan has no shell, path or network tools.
import { mkdtemp, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { search_asset, edit_scene, optimize_params, verify_4d } from './workspace.mjs';
import { render_and_diff } from './diff.mjs';
import { checkProgram } from '../whitebox.mjs';

const fields = new Map([
  ['search_asset', 'query'], ['edit_scene', 'edits'], ['optimize_params', 'observations'],
  ['render_and_diff', 't'], ['verify_4d', null],
]);

export async function runPlan(program, steps, { file, ffmpeg, diagnostics, signal } = {}) {
  checkProgram(program);
  if (!Array.isArray(steps) || !steps.length || steps.length > 64) throw new Error('Expected 1 to 64 tool calls');
  for (const step of steps) {
    const field = fields.get(step?.tool);
    if (field === undefined || Object.keys(step).some(key => key !== 'tool' && key !== field
      && !(step.tool === 'optimize_params' && key === 'maxStep'))) {
      throw new Error('Unknown reconstruction tool or field');
    }
    if (step.tool === 'render_and_diff') {
      if (!file || !ffmpeg || !diagnostics) throw new Error('render_and_diff needs video, ffmpeg and --diagnostics');
      if (!Number.isFinite(step.t) || step.t < 0 || step.t >= program.duration) throw new Error('Invalid diagnostic timestamp');
    }
  }
  // Always verify the last revision, even if the supplied plan omitted it.
  const calls = steps.at(-1).tool === 'verify_4d' ? steps : [...steps, { tool:'verify_4d' }];
  const trace = [];
  let directory;
  for (const step of calls) {
    signal?.throwIfAborted();
    const { tool } = step;
    let result;
    if (tool === 'search_asset') {
      result = await search_asset({ query: step.query ?? '' });
    } else if (tool === 'verify_4d') {
      result = await verify_4d(program);
      if (!result.ok) throw new Error('4D verification failed: ' + JSON.stringify(result.issues.slice(0, 5)));
    } else if (tool === 'render_and_diff') {
      if (!directory) {
        await mkdir(diagnostics, { recursive:true });
        directory = await mkdtemp(join(diagnostics, 'check-'));
      }
      const image = 'frame-' + (trace.length + 1) + '.png';
      const report = await render_and_diff(program, { file, ffmpeg, t:step.t, output:join(directory, image), signal });
      // Keep the 4D program portable. The caller receives the output directory separately.
      const { output, ...metrics } = report;
      result = { ...metrics, image };
    } else {
      const update = tool === 'edit_scene' ? await edit_scene(program, { edits:step.edits })
        : await optimize_params(program, { observations:step.observations, maxStep:step.maxStep });
      program = checkProgram(update.program);
      result = update.report;
    }
    trace.push({ tool, result });
  }
  signal?.throwIfAborted();
  return { program:{ ...program, provenance:{ ...program.provenance, tools:trace } }, directory };
}
