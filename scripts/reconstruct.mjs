#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { reconstructVideo, reconstructObservations } from '../src/main/reconstruction/agent.mjs';

const usage = `Local 4D reconstruction (no model or network access)

  node scripts/reconstruct.mjs video.mp4 [-o program.json] [--report trace.json]
  node scripts/reconstruct.mjs video.mp4 --observations shots.json --ffmpeg ffmpeg
  node scripts/reconstruct.mjs shots.json -o program.json
  node scripts/reconstruct.mjs --input video.mp4 --out program.json

Without -o/--out the program goes to stdout. --report also saves provenance.
Use --title TEXT to override the title. Input JSON is data only.
Movie metadata takes priority. With JSON alone provide duration (or last end),
width, height and fps (defaults 1280x720 at 24 fps). Supply a v1 program or
{"shots":[{"start":0,"end":2,"camera":[{"t":0,"position":[0,1.6,5],
"target":[0,1,0],"fov":45}]}]}. Times are absolute seconds, positions are
Y-up metres, FOV is vertical in degrees. DirectorX startUs/endUs/cameraKeys
(timeUs), caption_v3.shots (start_time/end_time), and frame timing sheets
(fps and inclusive local_in_1based/local_out_1based) are also accepted.
Shots must cover the entire timeline. Only explicit people/actors or person
objects become people. Motion boxes and set depth are approximate.
`;

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    input: { type: 'string', short: 'i' }, out: { type: 'string', short: 'o' },
    observations: { type: 'string' }, report: { type: 'string' }, title: { type: 'string' },
    ffmpeg: { type: 'string' }, help: { type: 'boolean', short: 'h' },
  } });
  if (values.help) return process.stdout.write(usage);
  const file = values.input ?? positionals[0];
  if (!file || positionals.length > (values.input ? 0 : 1)) throw new Error(usage);
  const paths = [file, values.observations, values.out, values.report].filter(Boolean).map(p => resolve(p));
  if (new Set(paths).size !== paths.length) throw new Error('Use distinct input and output paths');
  const json = async p => JSON.parse(await readFile(p, 'utf8'));
  const encode = data => JSON.stringify(data, null, 2) + '\n';
  const controller = new AbortController();
  process.once('SIGINT', () => controller.abort());
  const options = { ffmpeg: values.ffmpeg, title: values.title, signal: controller.signal };
  let program;
  if (/\.json$/i.test(file)) {
    if (values.observations) throw new Error('--observations needs a video input');
    program = reconstructObservations(await json(file), options);
  } else {
    if (values.observations) options.observations = await json(values.observations);
    program = await reconstructVideo(file, options);
  }
  if (values.report) await writeFile(values.report, encode(program.provenance));
  if (values.out) await writeFile(values.out, encode(program));
  else process.stdout.write(encode(program));
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
