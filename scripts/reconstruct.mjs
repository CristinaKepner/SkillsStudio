#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { addLocalActors } from '../src/main/reconstruction/actors.mjs';
import { findTools } from '../src/main/media/tools.mjs';
import { readProgram, checkProgram } from '../src/main/whitebox.mjs';
import { reconstructVideo, reconstructObservations } from '../src/main/reconstruction/agent.mjs';

const usage = `4D reconstruction (local by default)

  node scripts/reconstruct.mjs video.mp4 [-o program.json] [--report trace.json] [--actors]
  node scripts/reconstruct.mjs video.mp4 --observations shots.json --ffmpeg ffmpeg
  node scripts/reconstruct.mjs video.mp4 --vision --vision-provider openai --vision-base-url https://host/v1 --vision-model MODEL -o program.json
  node scripts/reconstruct.mjs shots.json -o program.json
  node scripts/reconstruct.mjs --input video.mp4 --out program.json
  node scripts/reconstruct.mjs video.mp4 --plan steps.json --diagnostics checks -o program.json
  node scripts/reconstruct.mjs resources/whitebox/wb-case-06.json.br -o program.json

--vision authorizes this clip only. Set SKILLSLAB_VISION_KEY in the environment.
Choose --vision-provider openai (default), gateway, gemini or anthropic. Set
--vision-model to a multi-image model (default: provider preset). For a gateway
supply --vision-base-url including /v1. Gemini uses the native service root.
Use HTTPS or local loopback HTTP. Up to 12 shots / 120 seconds. Sends up to
3 sampled frames per shot and anonymous timing and geometry, never the source
file or audio. Including references and retries: up to 80 images / 6 requests.
Charges may apply. A local fallback still writes output and exits successfully.
Check stderr or --report visionStatus.status (enhanced or local). With both
--actors and --vision, local actors run only when vision falls back.

Without -o/--out the program goes to stdout. --report also saves provenance.
Use --title TEXT to override the title. Input JSON is data only.
Video timing takes priority for shot lists. A complete v1 program keeps its own
timing and can be paired with video. With JSON alone provide duration (or last end),
width, height and fps (defaults 1280x720 at 24 fps). Supply a v1 program or
{"shots":[{"start":0,"end":2,"camera":[{"t":0,"position":[0,1.6,5],
"target":[0,1,0],"fov":45}]}]}. Times are absolute seconds, positions are
Y-up metres, FOV is vertical in degrees. DirectorX startUs/endUs/cameraKeys
(timeUs), caption_v3.shots (start_time/end_time), and frame timing sheets
(fps and inclusive local_in_1based/local_out_1based) are also accepted.
Shots must cover the entire timeline. Use --actors for optional local YuNet
mannequins on videos up to 120s (requires npm run build:directorx). Without
--actors or --vision only supplied actors become people. Depth and scale are estimates.
Optional --plan accepts a JSON array of search_asset, edit_scene, render_and_diff,
optimize_params and verify_4d calls. Only the command line may supply paths.
See docs/RECONSTRUCTION.md for the inputs, outputs and examples.
`;

async function main() {
  // Keep the dedicated key out of ffmpeg and local worker environments.
  const visionKey = process.env.SKILLSLAB_VISION_KEY;
  delete process.env.SKILLSLAB_VISION_KEY;
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    input: { type: 'string', short: 'i' }, out: { type: 'string', short: 'o' },
    actors: { type: 'boolean' }, vision: { type: 'boolean' },
    'vision-model': { type: 'string' }, 'vision-provider': { type: 'string' }, 'vision-base-url': { type: 'string' },
    plan: { type: 'string' }, diagnostics: { type: 'string' },
    observations: { type: 'string' }, report: { type: 'string' }, title: { type: 'string' },
    ffmpeg: { type: 'string' }, help: { type: 'boolean', short: 'h' },
  } });
  if (values.help) return process.stdout.write(usage);
  if (!values.vision && Object.keys(values).some(k => k.startsWith('vision-'))) {
    throw new Error('Vision settings require explicit --vision consent for this video');
  }
  const file = values.input ?? positionals[0];
  if (!file || positionals.length > (values.input ? 0 : 1)) throw new Error(usage);
  const paths = [file, values.observations, values.out, values.report, values.plan, values.diagnostics].filter(Boolean).map(p => resolve(p));
  if (new Set(paths).size !== paths.length) throw new Error('Use distinct input and output paths');
  const json = async p => JSON.parse(await readFile(p, 'utf8'));
  const encode = data => JSON.stringify(data, null, 2) + '\n';
  const controller = new AbortController();
  process.once('SIGINT', () => controller.abort());
  const options = { ffmpeg: values.ffmpeg, title: values.title, signal: controller.signal };
  let program;
  const isProgramInput = /\.json(?:\.br)?$/i.test(file);
  const loadData = path => /\.br$/i.test(path) ? readProgram(path, true) : json(path);
  if (isProgramInput) {
    if (values.vision) throw new Error('--vision needs a video input');
    if (values.actors) throw new Error('--actors needs a video input');
    if (values.observations) throw new Error('--observations needs a video input');
    const data = await loadData(file);
    program = data?.version === 1 && Array.isArray(data.scenes) ? checkProgram(data) : reconstructObservations(data, options);
  } else {
    if (values.observations) options.observations = await loadData(values.observations);
    const data = options.observations;
    program = data?.version === 1 && Array.isArray(data.scenes) ? checkProgram(data) : await reconstructVideo(file, options);
    if (values.vision) {
      const { runVision, visionReason } = await import('../src/main/vision-route.mjs');
      const { PROVIDERS } = await import('../src/main/llm.mjs');
      const provider = values['vision-provider'] ?? 'openai';
      program = await runVision(program, {
        file: resolve(file), ffmpeg: options.ffmpeg ?? findTools().ffmpeg, signal: options.signal,
        config: { provider, apiKey: visionKey, baseURL: values['vision-base-url'],
          model: values['vision-model'] ?? PROVIDERS[provider]?.model },
        authorize: () => values.vision,
      });
      const { status, added, reason, httpStatus } = program.provenance.visionStatus;
      const { enhancedShots, shots } = program.provenance.visionStatus;
      const detail = status === 'enhanced' ? provider + ', ' + added + ' new objects, ' + enhancedShots + '/' + shots + ' shots'
        : reason === 'config' ? 'Check SKILLSLAB_VISION_KEY, --vision-provider, --vision-base-url and --vision-model'
        : visionReason(reason, true, httpStatus);
      console.error('vision: ' + status + ' · ' + detail);
    }
    if (values.actors && !(values.vision && program.provenance.visionStatus.status === 'enhanced')) {
      const worker = fileURLToPath(new URL('../vendor/directorx/apps/desktop/out/reference-inference-worker.cjs', import.meta.url));
      program = await addLocalActors(program, { file, worker, signal: controller.signal, ffmpeg: options.ffmpeg ?? findTools().ffmpeg });
      if (!program.provenance?.actors) console.error('Local actor pass unavailable or skipped. Kept original tracks.');
    }
  }
  if (values.title) program.title = values.title;
  if (values.plan) {
    const { runPlan } = await import('../src/main/reconstruction/plan.mjs');
    const result = await runPlan(program, await json(values.plan), {
      file: isProgramInput ? undefined : resolve(file), ffmpeg: options.ffmpeg ?? findTools().ffmpeg,
      diagnostics: values.diagnostics, signal: options.signal,
    });
    program = result.program;
    if (result.directory) console.error('Diagnostics: ' + result.directory);
  }
  if (values.report) await writeFile(values.report, encode(program.provenance ?? {}));
  // Full programs can be too large to reopen when written with indentation.
  const output = JSON.stringify(program) + '\n';
  if (values.out) await writeFile(values.out, output);
  else process.stdout.write(output);
}

main().catch(error => {
  console.error(error.code?.startsWith('ERR_PARSE_ARGS') ? 'Invalid arguments. See --help.' : error.message);
  process.exitCode = 1;
});
