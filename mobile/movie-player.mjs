import { drawMotion } from './motion.mjs'

const cancelled = () => new DOMException('已取消播放', 'AbortError')
const timeout = () => new Error('视频处理超时，请保持页面在前台并重试')
const decodeError = () => new Error('无法读取视频，请选择本机可播放的视频')

// Object URLs belong to the caller. Resolve relative paths against the page,
// ignoring any <base> tag, and never turn a supplied URL into a remote request.
function localURL(url) {
  if (typeof url === 'string' && url.startsWith('blob:')) return url
  if (typeof url === 'string' && url.trim() && !/^[a-z][\w+.-]*:|^\/\/|[\\\x00-\x1f]/i.test(url.trim())) {
    const resolved = new URL(url, location.href)
    if ((resolved.protocol === 'file:' && !resolved.host) ||
      (resolved.origin === location.origin && ['localhost', '127.0.0.1', '[::1]'].includes(resolved.hostname))) {
      return resolved.href
    }
  }
  throw new Error('仅支持本机视频')
}

function timeline(project, sources) {
  let total = 0
  const cuts = project.clips.map(({ source, start, end }, index) => {
    const media = sources[source]
    if (!Number.isInteger(source) || !Number.isFinite(media?.duration) ||
      !Number.isFinite(start) || !Number.isFinite(end) ||
      start < 0 || end <= start || end > media.duration + .001) throw new Error('剪辑范围无效')
    const offset = total
    total += end - start
    return { url: localURL(media.url), index, start, end, offset, until: total }
  })
  if (!cuts.length) throw new Error('请先添加片段')
  return { cuts, total }
}

// Bound each media operation independently, including promises that never
// settle (play permission, decoder stalls, a suspended animation frame).
function wait(signal, begin) {
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    let timer, cleanup, settled = false
    function finish(error) {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal.removeEventListener('abort', abort)
      cleanup?.()
      if (error) reject(error)
      else resolve()
    }
    function reset() {
      clearTimeout(timer)
      timer = setTimeout(() => finish(timeout()), 12000)
    }
    const abort = () => finish(signal.reason)
    signal.addEventListener('abort', abort)
    reset()
    try {
      cleanup = begin(finish, reset)
      if (settled) cleanup?.()
    } catch (error) { finish(error) }
  })
}

function videoElement() {
  const video = document.createElement('video')
  video.muted = video.defaultMuted = video.playsInline = true
  video.preload = 'auto'
  return video
}

async function prepare(video, cut, elapsed, signal) {
  signal.throwIfAborted()
  if (video.getAttribute('src') !== cut.url || video.error) {
    video.src = cut.url
    video.load()
  }
  await wait(signal, done => {
    let positioned = false
    function check() {
      if (video.error) return done(decodeError())
      if (video.readyState < 1) return
      if (!positioned) {
        positioned = true
        // A tiny seek wakes metadata-only preload on iOS, even at time zero.
        const epsilon = Math.min(.001, (cut.end - cut.start) / 2)
        const target = elapsed >= cut.end - cut.start ? cut.end - epsilon : cut.start + elapsed
        try { video.currentTime = target || epsilon } catch (error) { return done(error) }
      }
      if (!video.seeking && video.readyState >= 2) done()
    }
    const events = ['loadedmetadata', 'loadeddata', 'seeked', 'canplay', 'error']
    for (const event of events) video.addEventListener(event, check)
    check()
    return () => {
      for (const event of events) video.removeEventListener(event, check)
    }
  })
}

function playCut(video, cut, elapsed, signal, draw) {
  return wait(signal, (done, reset) => {
    let frame, last = elapsed
    function tick() {
      try {
        if (video.error) return done(decodeError())
        const time = video.currentTime
        if (time >= cut.end || video.ended) return done()
        if (video.readyState >= 2 && time - cut.start > last) {
          last = time - cut.start
          reset()
          draw(last)
        }
        if (!signal.aborted) frame = requestAnimationFrame(tick)
      } catch (error) { done(error) }
    }
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      video.pause()
    }
  })
}

function recordCanvas(canvas, controller) {
  const unsupported = new Error('此浏览器不支持视频导出，请尝试新版 Safari 或 Chrome')
  if (!canvas.captureStream || !globalThis.MediaRecorder) throw unsupported
  const stream = canvas.captureStream(30)
  const chunks = []
  let recorder, format
  const fail = () => controller.abort(new Error('视频录制失败，请重试'))
  function close() {
    if (recorder) {
      recorder.ondataavailable = recorder.onstop = recorder.onerror = null
      if (recorder.state !== 'inactive') {
        try { recorder.stop() } catch {}
      }
    }
    for (const track of stream.getTracks()) track.stop()
  }
  for (const mimeType of ['video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp8', 'video/webm']) {
    try {
      if (!MediaRecorder.isTypeSupported(mimeType)) continue
      recorder = new MediaRecorder(stream, { mimeType })
      recorder.ondataavailable = ({ data }) => { if (data?.size) chunks.push(data) }
      recorder.onerror = fail
      recorder.onstop = fail
      recorder.start()
      format = mimeType.split(';')[0]
      break
    } catch {
      if (recorder) recorder.onerror = recorder.onstop = recorder.ondataavailable = null
      recorder = null
    }
  }
  if (!recorder) {
    close()
    throw unsupported
  }
  return {
    close,
    async finish() {
      await wait(controller.signal, done => {
        recorder.onstop = () => done()
        recorder.stop()
      })
      if (!chunks.length) throw new Error('未录到画面，请重试')
      return new Blob(chunks, { type: format })
    }
  }
}

export function moviePlayer(canvas, sources) {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('无法创建预览画布')
  let active, destroyed = false
  const videos = []

  async function run(project, t, playing, { onTime, signal, record = false } = {}) {
    if (destroyed || signal?.aborted || document.hidden) throw cancelled()
    const { cuts, total } = timeline(project, sources)
    const time = Math.min(total, Math.max(0, Number.isFinite(t) ? t : 0))
    // Adjacent decimal trims can sum to e.g. 0.30000000000000004.
    const first = cuts.find(cut => time + 1e-9 < cut.until) ?? cuts.at(-1)
    active?.abort(cancelled())
    const controller = active = new AbortController()
    const job = controller.signal
    const cancel = () => controller.abort(cancelled())
    const visibility = () => { if (document.hidden) cancel() }
    let recording
    // Stop synchronously before a replacement job can reuse the decoders.
    job.addEventListener('abort', () => {
      recording?.close()
      for (const video of videos) video.pause()
    }, { once: true })
    signal?.addEventListener('abort', cancel)
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pagehide', cancel)
    try {
      if (playing && time + 1e-9 >= total) {
        onTime?.(total)
        return null
      }
      // Keep two decoders at most. Cue the next cut while the current one
      // plays, including for two disjoint ranges of the same source.
      let video = videos[0] ??= videoElement()
      let elapsed = time + 1e-9 >= total ? first.end - first.start : Math.max(0, time - first.offset)
      let ready = prepare(video, first, elapsed, job)
      for (let i = first.index; i < cuts.length; i++) {
        const cut = cuts[i]
        await ready
        job.throwIfAborted()
        if (!playing) {
          drawMotion(ctx, video, project, i, elapsed)
          return
        }
        const next = i + 1 < cuts.length && (videos[(i + 1 - first.index) % 2] ??= videoElement())
        if (next) ready = prepare(next, cuts[i + 1], 0, job).catch(error => controller.abort(error))
        await wait(job, done => { video.play().then(() => done(), done) })
        job.throwIfAborted()
        if (record && !recording) {
          // captureStream may immediately sample the existing canvas.
          drawMotion(ctx, video, project, i, elapsed)
          recording = recordCanvas(canvas, controller)
        }
        const draw = seconds => {
          drawMotion(ctx, video, project, i, seconds)
          onTime?.(cut.offset + seconds)
        }
        draw(elapsed)
        await playCut(video, cut, elapsed, job, draw)
        job.throwIfAborted()
        video = next
        elapsed = 0
      }
      const result = recording ? await recording.finish() : null
      job.throwIfAborted()
      onTime?.(total)
      return result
    } finally {
      signal?.removeEventListener('abort', cancel)
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pagehide', cancel)
      cancel()
      if (active === controller) active = null
    }
  }

  return {
    seek: (project, t) => run(project, t, false),
    play: (project, t, options) => run(project, t, true, options),
    destroy() {
      destroyed = true
      active?.abort(cancelled())
      for (const video of videos.splice(0)) {
        video.pause()
        video.removeAttribute('src')
        video.load()
      }
    }
  }
}
