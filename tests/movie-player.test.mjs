import test from 'node:test'
import assert from 'node:assert/strict'
import { getEventListeners } from 'node:events'
import { moviePlayer } from '../mobile/movie-player.mjs'

const project = { transition: 'cut', clips: [
  { source: 0, start: 2, end: 2.5 },
  { source: 0, start: 4, end: 4.5 },
  { source: 1, start: 1, end: 1.5 },
] }
const local = 'file:///app/last%20shot.mp4'

class Video extends EventTarget {
  videoWidth = 640
  videoHeight = 360
  paused = true
  getAttribute(name) { return this[name] }
  removeAttribute(name) { delete this[name] }
  load() { this.readyState = this.src ? 1 : 0 }
  async play() { this.paused = false }
  pause() { this.paused = true }
  get currentTime() { return this.time }
  set currentTime(value) {
    this.time = value
    this.seeking = true
    queueMicrotask(() => {
      this.seeking = false
      this.readyState = 2
      this.dispatchEvent(new Event('seeked'))
    })
  }
}

function setup(t, url = './last shot.mp4') {
  const videos = [], frames = [], events = []
  const ctx = {
    canvas: { width: 320, height: 180 }, save() {}, restore() {},
    drawImage(video) { frames.push([video.src, video.currentTime]) },
  }
  const track = { stop() { events.push('release') } }
  const player = moviePlayer({
    getContext: () => ctx,
    captureStream: () => ({ getTracks: () => [track] }),
  }, [{ url: 'blob:first', duration: 5 }, { url, duration: 2 }])

  const globals = {
    location: new URL('file:///app/index.html'),
    window: new EventTarget(),
    document: Object.assign(new EventTarget(), {
      createElement() {
        const video = new Video()
        videos.push(video)
        return video
      },
    }),
    requestAnimationFrame: callback => setImmediate(() => {
      for (const video of videos) if (!video.paused) video.time += .25
      callback()
    }),
    cancelAnimationFrame: clearImmediate,
    MediaRecorder: class {
      static isTypeSupported(type) { return type === 'video/webm' }
      start() { this.state = 'recording'; events.push('start') }
      stop() {
        this.state = 'inactive'
        events.push('stop')
        // The last chunk arrives after stop() returns, before the stop event.
        setImmediate(() => {
          this.ondataavailable?.({ data: new Blob(['final frames']) })
          if (this.onstop) events.push('finished')
          this.onstop?.()
        })
      }
    },
  }
  const previous = new Map()
  t.after(() => {
    try {
      player.destroy()
      assert.ok(videos.every(v => v.paused && !v.src && v.readyState === 0))
      assert.equal(getEventListeners(document, 'visibilitychange').length, 0)
      assert.equal(getEventListeners(window, 'pagehide').length, 0)
    } finally {
      for (const [key, descriptor] of previous) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor)
        else delete globalThis[key]
      }
    }
  })
  for (const [key, value] of Object.entries(globals)) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key))
    Object.defineProperty(globalThis, key, { configurable: true, value })
  }
  return { player, frames, videos, events }
}

test('seek maps cut boundaries and offsets to source frames without playing', async t => {
  const { player, frames, videos } = setup(t)
  await player.seek(project, .5)
  await player.seek(project, 1.25)
  assert.deepEqual(frames, [['blob:first', 4], [local, 1.25]])
  assert.ok(videos.every(v => v.paused))
})

test('preview runs from a partial cut through disjoint trims and a source change', async t => {
  const { player, frames } = setup(t)
  const times = []
  await player.play(project, .25, { onTime: time => times.push(time) })
  assert.deepEqual(times, [.25, .5, .75, 1, 1.25, 1.5])
  assert.deepEqual(frames, [
    ['blob:first', 2.25], ['blob:first', 4], ['blob:first', 4.25], [local, 1], [local, 1.25],
  ])
})

test('a remote source in a later cut rejects the whole edit before loading', async t => {
  const { player, videos } = setup(t, 'https://example.invalid/movie.mp4')
  await assert.rejects(player.play(project, 0), /仅支持本机视频/)
  assert.equal(videos.length, 0)
})

test('aborting an export stops playback and releases the capture track', async t => {
  const { player, events, videos } = setup(t)
  const controller = new AbortController()
  await assert.rejects(player.play(project, 0, {
    record: true, signal: controller.signal,
    onTime(time) { if (time > 0) controller.abort() },
  }), { name: 'AbortError' })
  assert.deepEqual(events, ['start', 'stop', 'release'])
  assert.ok(videos.every(v => v.paused))
  assert.equal(getEventListeners(controller.signal, 'abort').length, 0)
})

test('export includes the asynchronous final chunk and releases the stream once', async t => {
  const { player, events } = setup(t)
  const movie = await player.play(project, 0, { record: true })
  assert.equal(movie.type, 'video/webm')
  assert.equal(await movie.text(), 'final frames')
  assert.deepEqual(events, ['start', 'stop', 'finished', 'release'])
})
