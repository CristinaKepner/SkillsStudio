import test from 'node:test'
import assert from 'node:assert/strict'
import { makeEdit, directEdit, drawMotion } from '../mobile/motion.mjs'

const sources = [{ duration: 12 }, { duration: 6 }, { duration: 1.7 }]

test('one bounded clip per usable source, stable ids and original indices', () => {
  const list = [sources[0], { duration: NaN }, ...sources.slice(1)]
  const edit = makeEdit(list)
  assert.equal(edit.version, 1)
  assert.deepEqual(edit, makeEdit(list))
  assert.deepEqual(edit.clips.map(c => c.source), [0, 2, 3])
  assert.equal(new Set(edit.clips.map(c => c.id)).size, 3)
  assert.deepEqual(edit.clips.map(c => c.end - c.start), [4, 4, 1.7])
  assert.deepEqual(makeEdit([]).clips, [])
})

test('single long source samples three disjoint moments, short sources stay intact', () => {
  for (const duration of [10, 13.6, 120]) {
    const { clips } = makeEdit([{ duration }], { shots: [] })
    assert.equal(clips.length, 3)
    clips.forEach(({ start, end }, i) => {
      assert.ok(start >= 0 && end <= duration && end - start >= 3 && end - start <= 5)
      if (i) assert.ok(start > clips[i - 1].end)
    })
  }
  assert.equal(makeEdit([{ duration: .3 }]).clips[0].end, .3)
})

test('story shot ids determine order and labels, unfilmed steps are skipped', () => {
  const story = { title: '日落', steps: [
    { shotId: 'b', title: '看海' }, { shotId: null, title: '待拍' }, { shotId: 'a', title: '回头' },
  ] }
  const shots = [{ id: 'a', start: -1, end: 1.5 }, { id: 'b', start: 4, end: 14 }]
  const edit = makeEdit([sources[0]], { story, shots })
  assert.equal(edit.title, '日落')
  assert.deepEqual(edit.clips.map(c => [c.start, c.end, c.caption]), [[6, 10, '看海'], [0, 1.5, '回头']])
  const fallback = makeEdit([sources[0]], { story: { note: '山' }, shots })
  assert.equal(fallback.title, '山')
  assert.equal(fallback.clips[0].start, 0)
})

test('combined direction preserves quoted text, source data and unrelated fields', () => {
  const original = makeEdit(sources)
  const before = structuredClone(original)
  const pop = directEdit(original, '活泼，滑入，方形')
  assert.deepEqual([pop.style, pop.transition, pop.ratio], ['pop', 'wipe', '1:1'])
  const film = directEdit(pop, '改成横屏，电影感，片名《海风》，字幕关掉，淡入淡出')
  assert.deepEqual(film, { ...original, ratio: '16:9', title: '海风', captions: false })
  const clean = directEdit(film, '极简，硬切，打开字幕，把第一镜字幕改成「活泼，滑入。海 风」')
  assert.deepEqual([clean.style, clean.transition, clean.captions], ['clean', 'cut', true])
  assert.equal(clean.clips[0].caption, '活泼，滑入。海 风')
  assert.deepEqual(original, before)
  assert.deepEqual(directEdit(original, '加一点音乐，去掉第99镜'), before)
})

test('shot commands run in order and trim without stretching or deleting the last clip', () => {
  const original = makeEdit(sources)
  const edit = directEdit(original, '第2镜放开头，去掉第3镜，第二镜只留2秒')
  assert.deepEqual(edit.clips.map(c => c.source), [1, 0])
  assert.equal(edit.clips[1].end - edit.clips[1].start, 2)
  const fast = directEdit(edit, '节奏快点')
  assert.equal(fast.clips[1].end - fast.clips[1].start, 1.5)
  assert.equal(directEdit(fast, '第一镜只留50秒，删除第二镜，删除第一镜').clips.length, 1)
  assert.deepEqual(original, makeEdit(sources))
})

function frame(project, index, elapsed, quiet, width = 360, height = 640) {
  const rects = [], texts = [], source = Object.freeze({ videoWidth: 1920, videoHeight: 1080 })
  let depth = 0, image
  const ctx = {
    canvas: { width, height },
    save() { depth++ }, restore() { depth-- },
    drawImage(input, ...args) { assert.equal(input, source); image = args },
    measureText(s) { return { width: Array.from(s).length * 24 } },
    createLinearGradient() { return { addColorStop() {} } },
    fillRect(...args) { rects.push([this.fillStyle, this.globalAlpha, ...args]) },
    fillText(s, x, y, max) {
      assert.ok(this.measureText(s).width <= max && y > 0 && y < height)
      texts.push(s)
    },
  }
  drawMotion(ctx, source, project, index, elapsed, { quiet })
  assert.equal(depth, 0)
  return { rects, texts, image }
}

test('center cover, safe Chinese lettering and independent caption switch', () => {
  const edit = makeEdit(sources)
  const { image, texts } = frame({ ...edit, captions: false }, 0, 1)
  assert.deepEqual(image, [656.25, 0, 607.5, 1080, 0, 0, 360, 640])
  assert.deepEqual(texts, [edit.title])
  for (const style of ['film', 'pop', 'clean']) {
    for (const [w, h] of [[360, 640], [640, 360], [360, 360]]) {
      const copy = { ...edit, style, title: '海风🌊'.repeat(80) }
      const { texts } = frame(copy, 0, 1, false, w, h)
      assert.ok(texts.some(t => t.endsWith('…')))
      assert.ok(texts.includes(edit.clips[0].caption))
    }
  }
})

test('fade meets at black, wipe reveals across the cut, quiet mode suppresses overlays', () => {
  const edit = { ...makeEdit(sources), captions: false, title: '' }
  for (const [index, t] of [[0, 4], [1, 0]]) {
    assert.deepEqual(frame(edit, index, t).rects, [['#000', 1, 0, 0, 360, 640]])
  }
  const wipe = { ...edit, transition: 'wipe' }
  assert.deepEqual(frame(wipe, 1, .16).rects[0].slice(2), [180, 0, 180, 640])
  assert.deepEqual(frame(wipe, 1, .16, true).rects, [])
  assert.deepEqual(frame({ ...edit, transition: 'cut' }, 1, 0).rects, [])
})

test('quoted shot numbers do not reorder clips and negative requests are left alone', () => {
  const edit = makeEdit(sources)
  assert.deepEqual(directEdit(edit, '请不要改成横屏，别去掉第2镜，不要改片名《海风》'), edit)
  assert.deepEqual(directEdit(edit, '改成横屏片名《第2镜，放开头》字幕关掉淡入淡出'),
    { ...edit, title: '第2镜，放开头', ratio: '16:9', captions: false })
})
