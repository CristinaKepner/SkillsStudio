// WebCodecs supplies compressed VP8 packets. Write a single, silent WebM track
// with millisecond timestamps, known duration and one seek cue per keyframe.
// Offline timestamps keep camera timing intact even on software WebGL.
const bytes = (value, length) => {
  const out = new Uint8Array(length)
  for (let i = length - 1; i >= 0; i--) {
    out[i] = value & 255
    value = Math.floor(value / 256)
  }
  return out
}
const width = x => Math.max(1, Math.ceil(Math.log2(x + 1) / 8))
const uint = x => bytes(x, width(x))
function vint(x) {
  let n = 1
  while (x >= 2 ** (7 * n) - 1) n++
  const out = bytes(x, n)
  out[0] |= 1 << (8 - n)
  return out
}
function join(parts) {
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0))
  let at = 0
  for (const part of parts) { out.set(part, at); at += part.length }
  return out
}
function element(id, ...parts) {
  const data = parts.map(p => typeof p === 'string' ? new TextEncoder().encode(p) :
    typeof p === 'number' ? uint(p) : p)
  return join([uint(id), vint(data.reduce((sum, p) => sum + p.length, 0)), ...data])
}

export function webmWriter(w, h, fps, duration) {
  const e = element
  const header = e(0x1a45dfa3, e(0x4286, 1), e(0x42f7, 1), e(0x42f2, 4), e(0x42f3, 8),
    e(0x4282, 'webm'), e(0x4287, 2), e(0x4285, 2))
  const ms = new Uint8Array(8)
  new DataView(ms.buffer).setFloat64(0, duration * 1000)
  const info = e(0x1549a966, e(0x2ad7b1, 1000000), e(0x4489, ms),
    e(0x4d80, 'SkillsLab'), e(0x5741, 'SkillsLab'))
  const tracks = e(0x1654ae6b, e(0xae, e(0xd7, 1), e(0x73c5, 1), e(0x83, 1), e(0x86, 'V_VP8'),
    e(0x23e383, Math.round(1e9 / fps)), e(0xe0, e(0xb0, w), e(0xba, h))))
  const clusters = [], cues = []
  let blocks = [], base = 0, offset = info.length + tracks.length
  function flush() {
    if (!blocks.length) return
    const cluster = e(0x1f43b675, e(0xe7, base), ...blocks)
    clusters.push(cluster)
    cues.push(e(0xbb, e(0xb3, base), e(0xb7, e(0xf7, 1), e(0xf1, offset))))
    offset += cluster.length
    blocks = []
  }
  return {
    push(packet) {
      const time = Math.round(packet.timestamp / 1000)
      if (packet.type === 'key') { flush(); base = time }
      const payload = new Uint8Array(packet.byteLength)
      packet.copyTo(payload)
      blocks.push(e(0xa3, 0x81, bytes(time - base, 2), packet.type === 'key' ? 0x80 : 0, payload))
    },
    finish() {
      flush()
      if (!clusters.length) throw new Error('Empty VP8 stream')
      const index = e(0x1c53bb6b, ...cues)
      return join([header, uint(0x18538067), vint(offset + index.length), info, tracks, ...clusters, index])
    }
  }
}

// Seven-decimal cut times can be a fraction of a microsecond past a frame.
export const frameCount = (duration, fps) => Math.max(1, Math.ceil(duration * fps - 1e-4))

export async function renderVideo(canvas, fps, duration, draw, progress, signal) {
  const { width, height } = canvas
  const writer = webmWriter(width, height, fps, duration)
  let failure
  let packetBytes = 0
  const encoder = new VideoEncoder({ output: packet => {
    if (failure) return
    packetBytes += packet.byteLength
    if (packetBytes > 510 * 1024 * 1024) {
      failure = new RangeError('Render exceeds the in-memory WebM limit')
      return
    }
    writer.push(packet)
  }, error: e => { failure = e } })
  const count = frameCount(duration, fps)
  const stamp = i => Math.round(Math.min(duration, i / fps) * 1e6)
  try {
    encoder.configure({ codec: 'vp8', width, height, framerate: fps, bitrate: 5_000_000, latencyMode: 'realtime' })
    let last = performance.now()
    for (let i = 0; i < count; i++) {
      signal.throwIfAborted()
      if (failure) throw failure
      draw(i / fps)
      const frame = new VideoFrame(canvas, { timestamp: stamp(i), duration: stamp(i + 1) - stamp(i) })
      try { encoder.encode(frame, { keyFrame: i % Math.round(fps * 2) === 0 }) }
      finally { frame.close() }
      if (encoder.encodeQueueSize >= 6) await encoder.flush()
      if (performance.now() - last > 60) {
        progress((i + 1) / count)
        await new Promise(resolve => setTimeout(resolve, 0))
        last = performance.now()
      }
    }
    await encoder.flush()
    if (failure) throw failure
    signal.throwIfAborted()
    return writer.finish()
  } finally {
    if (encoder.state !== 'closed') encoder.close()
  }
}
