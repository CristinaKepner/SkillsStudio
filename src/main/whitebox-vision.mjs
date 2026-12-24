// Opt-in only. The caller supplies an authorized local file and a configured makeClient.
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { promisify } from 'node:util';
import { createMessage, textOf } from './llm.mjs';
import { traceScope } from './trace.mjs';
import { system } from './reconstruction/vision-observations.mjs';
import { refineProgram } from './reconstruction/vision-program.mjs';

const run = promisify(execFile);

async function extract(frames, { file, ffmpeg, signal, onProgress }) {
  if (typeof file !== 'string' || !isAbsolute(file) || !(await stat(file).catch(() => null))?.isFile()) {
    throw new Error('Expected a local video file');
  }
  const dir = await mkdtemp(join(tmpdir(), 'whitebox-'));
  try {
    const output = join(dir, 'frame.jpg');
    for (const frame of frames) {
      onProgress?.({ stage: 'vision-frames', progress: .3 * (frame.f - 1) / frames.length });
      signal?.throwIfAborted();
      try {
        await run(ffmpeg, ['-nostdin', '-v', 'error', '-protocol_whitelist', 'file',
          '-format_whitelist', 'mov,matroska,webm,avi,mpeg,mpegts,flv,asf,ogg,gif',
          '-ss', frame.t.toFixed(6), '-threads', '2', '-i', file, '-map', '0:v:0', '-an', '-sn',
          '-frames:v', '1', '-filter_threads', '1', '-vf',
          'scale=768:768:force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1',
          '-threads', '1', '-q:v', '4', '-map_metadata', '-1', '-y', output],
        { signal, windowsHide: true, timeout: 20000, killSignal: 'SIGKILL' });
        const jpeg = await readFile(output);
        await rm(output); // No stale frame if a later seek reaches EOF.
        if (!jpeg.length || jpeg.length > 1024 * 1024) throw new Error();
        frame.data = jpeg.toString('base64');
      } catch {
        signal?.throwIfAborted();
        throw new Error('Could not extract video frame ' + frame.f);
      }
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function request({ client, model, signal }, content) {
  signal?.throwIfAborted();
  const timeout = AbortSignal.timeout(300000);
  const opts = { signal: signal ? AbortSignal.any([signal, timeout]) : timeout, maxRetries: 0 };
  const params = { model, system, max_tokens: 16384, messages: [{ role: 'user', content }] };
  if (client.__provider === 'gemini') params.__jsonHint = 'Return a JSON object with a frames array.';
  try {
    // Never persist raw replies in conversation traces. Disable SDK retries and
    // stop the compatible adapter's automatic HTTP retries at the first error.
    const result = await traceScope.exit(() => {
      if (!client.__provider || client.__provider === 'anthropic') return client.messages.create(params, opts);
      return createMessage({ ...client, __fetch: async (...args) => {
        const response = await client.__fetch(...args);
        if (!response.ok) {
          await response.body?.cancel();
          throw new Error();
        }
        return response;
      } }, params, opts);
    });
    return textOf(result);
  } catch {
    signal?.throwIfAborted();
    throw new Error(timeout.aborted ? 'Vision request timed out' : 'Vision request failed. Check the configured image model.');
  }
}

export async function refineWhitebox(program, { file, ffmpeg, client, model, signal, onProgress, preserveProgram = false }) {
  signal?.throwIfAborted();
  if (!client?.messages?.create || typeof model !== 'string' || !model.trim()) throw new Error('Configure an image model first');
  return refineProgram(program, {
    signal, onProgress, preserveProgram,
    extract: frames => extract(frames, { file, ffmpeg, signal, onProgress }),
    request: content => request({ client, model, signal }, content),
  });
}
