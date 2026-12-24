import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { iphoneVision } from '../mobile/ios-vision.mjs'
import { W, H } from '../src/main/reconstruction/vision-core.mjs'
import { system } from '../src/main/reconstruction/vision-observations.mjs'
import { validateProgram } from '../src/main/reconstruction/validate.mjs'

// Simulate the iPhone build flag when vision.mjs selects its default transport.
async function loadEditor() {
  const previous = globalThis.__IPHONE_EDITOR__
  globalThis.__IPHONE_EDITOR__ = true
  try { return await import('../mobile/reconstruct.mjs') }
  finally {
    if (previous === undefined) delete globalThis.__IPHONE_EDITOR__
    else globalThis.__IPHONE_EDITOR__ = previous
  }
}
const { reconstructVideo } = await loadEditor()

beforeEach(t => {
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw new Error('Unexpected web request') })
  t.after(() => assert.equal(fetch.mock.callCount(), 0))
})

const info = { shots: 1, frames: 3, duration: 1 }
const maxInfo = { shots: 12, frames: 36, duration: 120 }
const meta = value => ({ type: 'text', text: JSON.stringify(value) })
// Only the JPEG markers are parsed by the bridge. Canvas supplies pixels separately.
const sof = '\xff\xc0\x00\x0b\x08\x03\x00\x01\xb0\x01\x01\x11\x00'
const metadata = '\xff\xe1\x00\x08Exif\0\0\xff\xfe\x00\x08secret'
const jpeg = (headers = '', scan = '') => btoa('\xff\xd8' + headers + sof + '\xff\xda' + scan + '\xff\xd9')
const image = (data = jpeg()) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } })
const target = { target: 1, shot: 1, mode: 'MAIN', seconds: .5 }
const cleanImage = { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + jpeg() } }

function userBlocks(payload) {
  const { messages } = JSON.parse(payload)
  assert.equal(messages.length, 2)
  assert.deepEqual(messages[0], { role: 'system', content: system })
  assert.equal(messages[1].role, 'user')
  return messages[1].content.map(block => block.type === 'text' ? JSON.parse(block.text) : block)
}

function batch(count = 1, data = jpeg()) {
  const blocks = [meta({ known: {} })]
  for (let i = 13; i <= count; i++) blocks.push(meta({ reference: i, items: [] }), image(data))
  for (let i = 0; i < Math.min(count, 12); i++) {
    blocks.push(meta({ target: i + 1, shot: 1 + Math.floor(i / 3),
      mode: i % 3 ? 'TRACK' : 'MAIN', seconds: i }), image(data))
  }
  return blocks
}

function session(t, ...choices) {
  const controller = new AbortController()
  const messages = [], selected = []
  const port = {
    postMessage(message) {
      messages.push(message)
      if (message.action === 'begin') return port.begin()
      if (message.action === 'configure') return port.configure()
      if (message.action === 'batch') return port.respond(message)
      if (message.action === 'end') return port.end()
    },
    begin: () => ({ ok: true, choice: choices.shift() }),
    configure: () => ({ ok: true }),
    end: () => ({ ok: true }),
    respond: () => ({ ok: true, text: '{"frames":[]}' }),
  }
  const login = t.mock.fn(async () => {})
  const signal = controller.signal
  const native = iphoneVision(port, {
    signal, login, cancel: () => controller.abort(), onChoice: value => selected.push(value),
  })
  t.after(native.close)
  return { native, controller, signal, selected, port, login, messages, actions: () => messages.map(m => m.action) }
}

test('no batch before consent, after a local choice or under an invalid consent scope', async t => {
  const { native, messages, selected } = session(t, 'local', 'gpt')
  await assert.rejects(native.request(batch()), { code: 'auth' })
  for (const invalid of [{ shots: 0 }, { shots: 13, frames: 36 }, { shots: 1.5 }, { frames: 0 },
    { frames: 4 }, { frames: 1.5 }, { duration: 0 }, { duration: 120.1 }]) {
    assert.equal(await native.authorize({ ...info, ...invalid }), false)
  }
  assert.deepEqual(messages, [])
  assert.equal(await native.authorize(info), false)
  assert.equal(await native.authorize(info), false)
  await assert.rejects(native.request(batch()), { code: 'auth' })
  assert.deepEqual(selected, [])
  assert.deepEqual(messages, [{ action: 'begin', id: messages[0].id, ...info }])
})

for (const setup of ['configure', 'login']) {
  test(setup + ' requires another explicit choice for the same import', async t => {
    const { native, port, login, selected, messages } = session(t, setup, 'gemini')
    const pending = Promise.withResolvers()
    const started = Promise.withResolvers()
    function wait() { started.resolve(); return pending.promise }
    if (setup === 'login') login.mock.mockImplementation(wait)
    else port.configure = wait
    const approved = native.authorize(info)
    await started.promise
    await assert.rejects(native.request(batch()), { code: 'auth' })
    assert.deepEqual(selected, [])
    pending.resolve({ ok: true })
    assert.equal(await approved, true)
    assert.deepEqual(selected, ['gemini'])
    assert.equal(native.provider, 'gemini')
    const begin = { action: 'begin', id: messages[0].id, ...info }
    assert.deepEqual(messages, setup === 'login' ? [begin, begin] : [begin, { action: 'configure' }, begin])
    assert.equal(login.mock.callCount(), setup === 'login' ? 1 : 0)
  })
}

test('abort discards a late approval and ends the import exactly once', async t => {
  const { native, controller, port, messages, selected } = session(t)
  const pending = Promise.withResolvers()
  port.begin = () => pending.promise
  const approved = native.authorize(info)
  controller.abort()
  pending.resolve({ ok: true, choice: 'gpt' })
  await assert.rejects(approved, { name: 'AbortError' })
  await assert.rejects(native.request(batch()), { name: 'AbortError' })
  native.close()
  assert.deepEqual(selected, [])
  const { id } = messages[0]
  assert.deepEqual(messages, [{ action: 'begin', id, ...info }, { action: 'end', id }])
})

test('closing revokes in-flight and future requests even if the bridge cannot acknowledge end', async t => {
  const { native, port, messages, actions } = session(t, 'gpt')
  const pending = Promise.withResolvers()
  port.respond = () => pending.promise
  port.end = () => { throw new Error('disconnected') }
  assert.equal(await native.authorize(info), true)
  const request = native.request(batch())
  native.close()
  pending.resolve({ ok: true, text: 'late result' })
  await assert.rejects(request, { code: 'auth' })
  await assert.rejects(native.request(batch()), { code: 'auth' })
  await assert.rejects(native.authorize(info), { code: 'auth' })
  const next = iphoneVision(port, { signal: new AbortController().signal })
  await assert.rejects(next.request(batch()), { code: 'auth' })
  next.close()
  assert.deepEqual(actions(), ['begin', 'batch', 'end', 'end'])
  assert.equal(messages[2].id, messages[0].id)
  assert.notEqual(messages[3].id, messages[0].id)
})

test('native errors expose only public codes and reject malformed responses', async t => {
  const invalid = session(t, 'unknown')
  await assert.rejects(invalid.native.authorize(info), { code: 'config' })
  await assert.rejects(invalid.native.request(batch()), { code: 'auth' })
  assert.deepEqual(invalid.actions(), ['begin'])
  for (const [reply, code] of [
    ...['auth', 'busy', 'config', 'offline', 'timeout', 'rate', 'model'].map(error => [{ ok: false, error }, error]),
    [{ ok: false, error: 'private detail' }, 'failed'], [undefined, 'failed'],
    [{ ok: true, text: 1 }, 'failed'], [{ ok: true, text: '  ' }, 'failed'],
    [{ ok: true, text: 'a'.repeat(160001) }, 'failed'], [new Error('private detail'), 'offline'],
  ]) {
    const { native, port } = session(t, 'gpt')
    await native.authorize(info)
    port.respond = () => { if (reply instanceof Error) throw reply; return reply }
    await assert.rejects(native.request(batch()), { code, message: '视觉服务暂不可用' })
  }
})

test('per-import budgets allow six requests and 80 images including references, but no more', async t => {
  for (const [counts, excess] of [
    [[1, 1, 1, 1, 1, 1], 1],
    [[14, 14, 14, 14, 14], 11],
    [[12, 12, 14, 14, 14, 14], 1],
  ]) {
    const { native, actions } = session(t, 'gemini')
    assert.equal(await native.authorize(maxInfo), true)
    for (const count of counts) await native.request(batch(count))
    await assert.rejects(native.request(batch(excess)), { code: 'failed' })
    assert.deepEqual(actions(), ['begin', ...counts.map(() => 'batch')])
  }
  const { native, actions } = session(t, 'gpt')
  await native.authorize(maxInfo)
  // Individually below the JPEG limit, together above 7 MiB.
  await assert.rejects(native.request(batch(14, jpeg('', 'A'.repeat(400000)))), { code: 'failed' })
  assert.deepEqual(actions(), ['begin'])
})

test('the native boundary rejects unsafe image markers and allowlists correction and reference data', async t => {
  const { native, messages, actions } = session(t, 'gemini')
  await native.authorize(maxInfo)
  const context = meta({ known: {} })
  for (const invalid of [
    [context, meta(target), image(jpeg(metadata))],
    [context, meta(target), image('file:///private/clip.mov')],
    [meta({ known: { 1: 'person' } }), meta(target), image()],
    [context, meta({ ...target, mode: 'TRACK' }), image()],
    [context, meta(target), image(), meta(target), image()],
  ]) await assert.rejects(native.request(invalid))
  assert.deepEqual(actions(), ['begin'])
  const item = { id: 1, type: 'chair', confidence: .9, box_2d: [10, 20, 150, 200] }
  const items = [{ ...item, caption: 'private detail' }]
  const issues = [{ code: 'invalid-box', f: 1, detail: 'private detail' }]
  const prior = [{ f: 1, items, path: 'private detail' }]
  await native.request([
    meta({ known: { 1: 'chair' }, correction: { issues, prior }, prompt: 'private detail' }),
    meta({ reference: 2, items, name: 'private detail' }), image(),
    meta({ ...target, file: 'private detail' }), image(),
  ])
  assert.deepEqual(userBlocks(messages[1].payload), [
    { known: { 1: 'chair' }, correction: {
      issues: [{ code: 'invalid-box', f: 1 }], prior: [{ f: 1, items: [item] }],
    } },
    { reference: 2, items: [item] }, cleanImage, target, cleanImage,
  ])
  assert.doesNotMatch(JSON.stringify(messages), /private detail/)
})

const clip = Object.assign(new File(['original film bytes'], 'private-film.mov', { type: 'video/quicktime' }), {
  path: '/private/album/recording.mov',
})
const sourceURL = 'blob:private-video-url'

function decoder(t, duration = 1) {
  const state = { encoded: [], released: false }
  const pixels = [20, 220].map(value => new Uint8ClampedArray(W * H * 16).fill(value))
  const video = new class extends EventTarget {
    videoWidth = 1080
    videoHeight = 1920
    duration = duration
    set src(url) {
      assert.equal(url, sourceURL)
      this.dispatchEvent(new Event('loadedmetadata'))
    }
    set currentTime(time) {
      state.time = time
      this.dispatchEvent(new Event('seeked'))
    }
    pause() {}
    removeAttribute() {}
    load() {}
  }()
  const canvas = {
    getContext: () => ({
      drawImage() {},
      // Alternating brightness gives the real cut detector one shot per second.
      getImageData: () => ({ data: pixels[Math.floor(state.time) % 2] }),
    }),
    toDataURL(type) {
      state.encoded.push([type, this.width, this.height])
      return 'data:image/jpeg;base64,' + jpeg(metadata)
    },
  }
  const previous = globalThis.document
  globalThis.document = { createElement: tag => tag === 'video' ? video : canvas }
  t.mock.method(URL, 'createObjectURL', () => sourceURL)
  const revoke = t.mock.method(URL, 'revokeObjectURL', () => { state.released = true })
  t.after(() => {
    if (previous === undefined) delete globalThis.document
    else globalThis.document = previous
    assert.deepEqual(revoke.mock.calls.map(call => call.arguments), [[sourceURL]])
    assert.equal(canvas.width + canvas.height, 0)
  })
  return state
}

function reconstruct({ native, signal }) {
  return reconstructVideo(clip, { signal, authorize: native.authorize, request: native.request })
    .finally(native.close)
}

test('an iPhone without a native request handler stays local even with an authorize callback', async t => {
  const state = decoder(t)
  const authorize = t.mock.fn(() => true)
  const program = await reconstructVideo(clip, { authorize })
  assert.equal(authorize.mock.callCount(), 0)
  assert.equal(program.provenance.visionStatus.status, 'local')
  assert.deepEqual(state.encoded, [])
})

for (const choice of ['local', 'cancel']) {
  test(choice + ' ends the import without encoding frames or sending a batch', async t => {
    const state = decoder(t)
    const job = session(t, choice)
    if (choice === 'cancel') {
      await assert.rejects(reconstruct(job), { name: 'AbortError' })
      assert.ok(job.signal.aborted)
    } else {
      const program = await reconstruct(job)
      assert.deepEqual(program.provenance.visionStatus, {
        status: 'local', shots: 1, enhancedShots: 0, reason: 'declined',
      })
      assert.ok(validateProgram(program).ok)
    }
    assert.deepEqual(job.actions(), ['begin', 'end'])
    assert.deepEqual(state.encoded, [])
  })
}

function observations(count) {
  const table = { id: 1, type: 'table', box_2d: [200, 400, 800, 600], c: .9 }
  const frames = Array.from({ length: count }, (_, i) => ({ f: i + 1, items: [table] }))
  return { ok: true, text: JSON.stringify({ frames }) }
}

test('approved reconstruction releases the source before sending sanitized sampled frames', async t => {
  const state = decoder(t)
  const job = session(t, 'gpt')
  let released
  job.port.respond = () => {
    released = state.released
    return observations(3)
  }
  const program = await reconstruct(job)
  assert.equal(released, true)
  assert.deepEqual(state.encoded, Array(3).fill(['image/jpeg', 432, 768]))
  const [{ id }, { payload }] = job.messages
  assert.ok(id)
  assert.deepEqual(job.messages, [
    { action: 'begin', id, ...info }, { action: 'batch', id, payload }, { action: 'end', id },
  ])
  assert.doesNotMatch(JSON.stringify(job.messages), /private-film|recording\.mov|original film bytes|private-video-url|video\/quicktime/)
  assert.deepEqual(userBlocks(payload), [
    { known: {} },
    { target: 1, shot: 1, mode: 'TRACK', seconds: .166667 }, cleanImage,
    { target: 2, shot: 1, mode: 'MAIN', seconds: .5 }, cleanImage,
    { target: 3, shot: 1, mode: 'TRACK', seconds: .833333 }, cleanImage,
  ])
  assert.deepEqual(program.provenance.visionStatus, { status: 'enhanced', shots: 1, enhancedShots: 1 })
  assert.ok(program.scenes[0].objects.some(o => o.role === 'table' && o.source === 'vision'))
  assert.ok(validateProgram(program).ok)
  assert.doesNotMatch(JSON.stringify(program), /recording\.mov|private-video-url|original film bytes|base64/)
})

test('a disconnected bridge falls back to a validated local scene without leaking the error', async t => {
  decoder(t)
  const job = session(t, 'gpt')
  job.port.respond = () => { throw new Error(clip.path) }
  const program = await reconstruct(job)
  assert.deepEqual(job.actions(), ['begin', 'batch', 'end'])
  assert.deepEqual(program.provenance.visionStatus, {
    status: 'local', shots: 1, enhancedShots: 0, reason: 'offline',
  })
  assert.ok(validateProgram(program).ok)
  assert.doesNotMatch(JSON.stringify(program), /recording\.mov|base64/)
})

test('cancel during a native batch ignores its success and never completes locally', async t => {
  decoder(t)
  const job = session(t, 'gpt')
  job.port.respond = () => {
    job.controller.abort()
    return observations(3)
  }
  await assert.rejects(reconstruct(job), { name: 'AbortError' })
  assert.deepEqual(job.actions(), ['begin', 'batch', 'end'])
})

test('a native failure stops later batches and retains the previously enhanced shots', async t => {
  decoder(t, 9)
  const job = session(t, 'gemini')
  let sent = 0
  job.port.respond = () => ++sent === 1 ? observations(12) : { ok: false, error: 'rate' }
  const program = await reconstruct(job)
  assert.deepEqual(job.actions(), ['begin', 'batch', 'batch', 'end'])
  assert.deepEqual(program.provenance.visionStatus, {
    status: 'enhanced', shots: 9, enhancedShots: 4, reason: 'rate',
  })
  assert.equal(program.scenes.at(-1).shots.at(-1).end, 9)
  assert.ok(validateProgram(program).ok)
})
