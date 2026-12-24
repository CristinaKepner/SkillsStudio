import { W, H } from '../src/main/reconstruction/vision-core.mjs';
import { validateProgram } from '../src/main/reconstruction/validate.mjs';
import { shareSceneSpace } from '../src/main/reconstruction/shared-space.mjs';
import { createAnalysis, toRaster } from './video-analysis.mjs';
import { tryVision } from './vision.mjs';

const abortReason = signal => signal.reason ?? new DOMException('已取消重建', 'AbortError');

function check(signal) {
  if (signal?.aborted) throw abortReason(signal);
}

// Register before changing src/currentTime. Also detach on synchronous errors,
// cancellation and timeouts (e.g. a backgrounded mobile browser).
function waitFor(video, event, signal, action) {
  check(signal);
  return new Promise((resolve, reject) => {
    const done = error => {
      clearTimeout(timer);
      video.removeEventListener(event, ready);
      video.removeEventListener('error', failed);
      signal?.removeEventListener('abort', abort);
      if (error) reject(error);
      else resolve();
    };
    const ready = () => done();
    const failed = () => done(new Error('无法解码此视频，请尝试本机可播放的 MP4 文件'));
    const abort = () => done(abortReason(signal));
    const timer = setTimeout(() => done(new Error('视频解码超时，请保持页面在前台或换一个短片')), 15000);
    video.addEventListener(event, ready);
    video.addEventListener('error', failed);
    signal?.addEventListener('abort', abort, { once: true });
    try { action(); } catch (error) { done(error); }
  });
}

async function decode(file, signal, notify, authorize) {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  const canvas = document.createElement('canvas');
  canvas.width = W * 2;
  canvas.height = H * 2;
  const context = canvas.getContext('2d', { willReadFrequently: true, alpha: false });
  if (!context) throw new Error('浏览器无法读取画面');
  context.imageSmoothingQuality = 'high';
  const url = URL.createObjectURL(file);
  let released = false;
  function release() {
    if (released) return;
    released = true;
    try {
      video.pause();
      video.removeAttribute('src');
      video.load();
    } finally {
      URL.revokeObjectURL(url);
      canvas.width = canvas.height = 0;
    }
  }
  try {
    await waitFor(video, 'loadedmetadata', signal, () => { video.src = url; });
    const { videoWidth: width, videoHeight: height, duration } = video;
    if (![width, height, duration].every(n => Number.isFinite(n) && n > 0)) {
      throw new Error('无法读取视频尺寸或时长');
    }
    // The HTML video element exposes presentation time, not source FPS.
    const analysis = createAnalysis({ title: file.name || '本机视频', width, height, duration, fps: 30 });
    // Bound decode requests even on long videos. Seek while paused so no
    // playback permission or real-time rendering callback is needed.
    const count = Math.min(480, Math.ceil(duration * 6));
    const end = authorize && duration <= 120 ? .45 : .88;
    const seek = time => waitFor(video, 'seeked', signal, () => { video.currentTime = time; });
    for (let i = 0; i < count; i++) {
      const t = i * duration / count;
      // Trigger decoding even when a mobile browser preloads metadata only.
      const time = i ? t : Math.min(.001, duration / 2);
      await seek(time);
      check(signal);
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      analysis.push(t, toRaster(context.getImageData(0, 0, canvas.width, canvas.height).data));
      notify('analyze', .03 + (end - .03) * (i + 1) / count);
    }
    notify('build', end + .02);
    const draft = analysis.finish();
    // The standalone iPhone bundle runs on-device without a network adapter.
    const { result, visionStatus } = typeof __IPHONE_EDITOR__ !== 'undefined' && __IPHONE_EDITOR__
      ? { visionStatus: { status: 'local', shots: draft.scenes.reduce((n,s)=>n+s.shots.length,0), enhancedShots: 0 } }
      : await tryVision(draft, {
        authorize, signal, notify, video, canvas, context, seek, release, refine: analysis.refine,
      });
    check(signal);
    const program = result ?? analysis.refine(shareSceneSpace(draft));
    program.provenance.visionStatus = visionStatus;
    return program;
  } finally {
    release();
  }
}

export async function reconstructVideo(file, { signal, onProgress, authorize } = {}) {
  function notify(stage, progress, detail) {
    check(signal);
    onProgress?.({ stage, progress, ...detail });
    check(signal);
  }
  notify('probe', 0);
  if (!(file instanceof Blob) || !file.size) throw new Error('请选择非空的本机视频文件');
  // A playlist can refer to network resources even via a local blob URL.
  if (/mpegurl|dash\+xml/i.test(file.type) || /\.(m3u8?|mpd)$/i.test(file.name) ||
    /^\s*#EXTM3U/i.test(await file.slice(0, 64).text())) throw new Error('请选择本机视频文件，不能使用播放列表');
  check(signal);
  const program = await decode(file, signal, notify, authorize);
  notify('validate', .98);
  const validation = validateProgram(program);
  if (!validation.ok) throw new Error('重建数据无效，无法生成连续的场次与相机轨迹');
  program.provenance.validation = validation;
  notify('done', 1);
  return program;
}
