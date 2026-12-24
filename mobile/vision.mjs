import { refineProgram } from '../src/main/reconstruction/vision-program.mjs';
import { shareSceneSpace } from '../src/main/reconstruction/shared-space.mjs';
import { validateProgram } from '../src/main/reconstruction/validate.mjs';
import { requestVision } from './gateway.mjs';

// WKWebView cannot fetch, even when an explicitly authorized native request fails.
const defaultRequest = typeof __IPHONE_EDITOR__ !== 'undefined' && __IPHONE_EDITOR__ ? null : requestVision;
const reasons = new Set(['offline', 'timeout', 'rate', 'auth', 'config', 'busy', 'model']);
const failure = error => reasons.has(error?.code) ? error.code : 'failed';

// Draw only the display-oriented pixels. A canvas encoder may add its own
// APP1 metadata or comments, so discard these before the first JPEG scan.
function jpeg(canvas) {
  const prefix = 'data:image/jpeg;base64,';
  // Keep even a full 14-image batch (12 targets, 2 references) below
  // the private service's 7 MiB request limit. No extra frames are read.
  let data;
  for (const quality of [.86, .72, .56, .4]) {
    const url = canvas.toDataURL('image/jpeg', quality);
    if (!url.startsWith(prefix)) throw new Error('无法编码 JPEG');
    if (url.length - prefix.length <= 500000) {
      data = url.slice(prefix.length);
      break;
    }
  }
  if (!data) throw new Error('抽样画面过大');
  let bytes = atob(data);
  if (!bytes.startsWith('\xff\xd8')) throw new Error('无效的 JPEG');
  let stripped = false;
  for (let i = 2; i < bytes.length;) {
    if (bytes[i] !== '\xff') throw new Error('无效的 JPEG');
    const marker = bytes.charCodeAt(i + 1);
    if (marker === 0xda || marker === 0xd9) return stripped ? btoa(bytes) : data;
    if (marker === 0xff) { i++; continue; }
    const size = bytes.charCodeAt(i + 2) * 256 + bytes.charCodeAt(i + 3);
    if (!(size >= 2 && i + 2 + size <= bytes.length)) break;
    if (marker === 0xe1 || marker === 0xfe) {
      bytes = bytes.slice(0, i) + bytes.slice(i + 2 + size);
      stripped = true;
    } else i += 2 + size;
  }
  throw new Error('无效的 JPEG');
}

async function extractFrames(frames, { signal, video, canvas, context, seek, release }, progress) {
  const scale = Math.min(1, 768 / Math.max(video.videoWidth, video.videoHeight));
  canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
  canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
  context.imageSmoothingQuality = 'high';
  for (const [i, frame] of frames.entries()) {
    progress({ stage: 'vision-frames', progress: .3 * i / frames.length });
    await seek(frame.t);
    signal?.throwIfAborted();
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    frame.data = jpeg(canvas);
  }
  // Do not hold the decoder or the source URL during network requests.
  release();
}

// A dismissed prompt may never resolve. Cancellation must still free the
// local video, and a late approval must never resume an abandoned job.
async function consent(authorize, info) {
  const { signal } = info;
  if (!signal) return authorize(info);
  signal.throwIfAborted();
  let abort;
  try {
    return await new Promise((resolve, reject) => {
      abort = () => reject(signal.reason);
      signal.addEventListener('abort', abort, { once: true });
      Promise.resolve(authorize(info)).then(resolve, reject);
    });
  } finally {
    signal.removeEventListener('abort', abort);
  }
}

export async function tryVision(draft, options) {
  const { signal, notify, authorize, request = defaultRequest } = options;
  const timeline = draft.scenes.flatMap(scene => scene.shots);
  const shots = timeline.length;
  const local = reason => ({ visionStatus: { status: 'local', shots, enhancedShots: 0, ...(reason && { reason }) } });
  if (typeof authorize !== 'function' || typeof request !== 'function') return local();
  if (shots > 12 || draft.duration > 120) return local('limit');

  // Mirror the core planner's three-sample cap, including sub-3-frame clips.
  const tick = t => Math.ceil(t * draft.fps - 1e-6);
  const frames = timeline.reduce((n, s) => n + Math.max(1, Math.min(3, tick(s.end) - tick(s.start))), 0);
  try {
    const approved = await consent(authorize, { shots, frames, duration: draft.duration, signal });
    signal?.throwIfAborted();
    if (approved !== true) return local('declined');
    function onProgress({ stage, progress, batch, batches }) {
      if (stage !== 'done') notify(stage, .48 + .48 * progress, batch == null ? {} : { batch, batches });
    }
    let requestError;
    const refined = await refineProgram(draft, {
      signal, onProgress,
      extract: planned => {
        if (planned.length !== frames) throw new Error('抽帧数量与授权不符');
        return extractFrames(planned, options, onProgress);
      },
      request: async content => {
        signal?.throwIfAborted();
        // The core may keep earlier batches after a failure. Retain its
        // cause for the UI, and never send more images after a failed call.
        if (requestError) throw requestError;
        try { return await request(content, { signal }); }
        catch (error) { requestError = error; throw error; }
      },
    });
    signal?.throwIfAborted();
    if (requestError?.name === 'AbortError') throw requestError;
    const { enhancedShots, batches } = refined.provenance.vision;
    const failed = batches.some(batch => batch.failed);
    if (!enhancedShots) return local(requestError ? failure(requestError) : failed ? 'failed' : 'empty');
    // Unobserved scenes still get measured surfaces. Scenes with vision
    // objects have no local strips to replace.
    const result = options.refine(shareSceneSpace(refined));
    if (!validateProgram(result).ok) return local('failed');
    const partial = failed || enhancedShots < shots;
    const visionStatus = { status: 'enhanced', shots, enhancedShots };
    if (requestError) visionStatus.reason = failure(requestError);
    else if (partial) visionStatus.reason = 'partial';
    return { result, visionStatus };
  } catch (error) {
    signal?.throwIfAborted();
    if (error?.name === 'AbortError') throw error;
    return local(failure(error));
  }
}
