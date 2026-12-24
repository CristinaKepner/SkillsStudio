// All times are source seconds. Transitions are drawn inside the clips, so a
// playback clock and an export clock can use exactly the same edit list.
const label = s => typeof s === 'string' ? s.trim() : ''
const clamp = t => Math.max(0, Math.min(1, t))

export function makeEdit(sources, { story, shots } = {}) {
  const steps = Array.isArray(story?.steps) ? story.steps : []
  const clips = []
  function take(source, a, b, step) {
    const length = Math.min(4, b - a)
    const start = a + (b - a - length) / 2
    const end = Math.min(b, start + length)
    if (!(end > start)) return
    const n = clips.length + 1
    clips.push({ id: 'clip-' + n, source, start, end, caption: label(step?.title) || '镜头 ' + String(n).padStart(2, '0') })
  }
  sources.forEach(({ duration }, source) => {
    if (!Number.isFinite(duration) || duration <= 0) return
    if (sources.length > 1) return take(source, 0, duration, steps[source])

    const ranges = (Array.isArray(shots) ? shots : []).filter(s =>
      Number.isFinite(s?.start) && Number.isFinite(s?.end) &&
      Math.min(s.end, duration) > Math.max(s.start, 0))
    const byId = new Map(ranges.filter(s => s.id != null).map(s => [s.id, s]))
    for (const step of steps) {
      const shot = byId.get(step?.shotId)
      if (!shot) continue // Unfilmed steps are suggestions, not extra footage.
      take(source, Math.max(0, shot.start), Math.min(duration, shot.end), step)
      byId.delete(shot.id)
    }
    if (clips.length) return
    if (ranges.length) {
      ranges.forEach((s, i) => take(source, Math.max(0, s.start), Math.min(duration, s.end), steps[i]))
    } else if (duration >= 10) {
      const length = Math.min(4, duration * .3)
      for (let i = 0; i < 3; i++) {
        const start = i * (duration - length) / 2
        take(source, start, Math.min(start + length, duration), steps[i])
      }
    } else take(source, 0, duration, steps[0])
  })
  return { version: 1, style: 'film', ratio: '9:16', transition: 'fade',
    title: label(story?.title) || label(story?.note) || '片刻之间', captions: true, clips }
}

function number(word) {
  if (/^\d/.test(word)) return Number(word)
  const digit = s => '零一二三四五六七八九'.indexOf(s.replace('两', '二'))
  if (!word.includes('十')) return digit(word)
  const [a, b, extra] = word.split('十')
  if (extra !== undefined || a.length > 1 || b.length > 1) return NaN
  return (a ? digit(a) : 1) * 10 + (b ? digit(b) : 0)
}

const settings = [
  ['ratio', /横屏|横版|16[:：]9/, '16:9'], ['ratio', /竖屏|竖版|9[:：]16/, '9:16'],
  ['ratio', /方形|方屏|方版|1[:：]1/, '1:1'],
  ['style', /电影感|电影风|电影$|胶片/, 'film'], ['style', /活泼|跳跃|明快/, 'pop'], ['style', /极简|简约|简洁/, 'clean'],
  ['transition', /硬切|直切|无转场/, 'cut'], ['transition', /淡入|淡出|过黑/, 'fade'],
  ['transition', /滑入|擦除|划入/, 'wipe'],
  ['captions', /字幕(?:关|关闭|隐藏|取消)|(?:关闭?|关掉|去掉|隐藏|取消|不要)字幕/, false],
  ['captions', /字幕(?:开|打开|显示)|(?:打开|开启?|显示|加上)字幕/, true],
]
const quote = /^([《「“"])([\s\S]*)[》」”"]$/
const unquote = value => value.trim().replace(quote, '$2').trim()

export function directEdit(project, instruction) {
  const clips = project.clips.map(c => ({ ...c }))
  const edit = { ...project, clips }
  // Quoted copy is opaque, even when it contains punctuation or commands.
  const clauses = label(instruction).match(/(?:《[^》]*》|「[^」]*」|“[^”]*”|"[^"]*"|[^，,。；;、\n])+/g) || []
  for (const clause of clauses) {
    let text = clause.trim()
    if (/^(?:把|将)?(?:片名|标题)(?:放在|放到|移到|移至|移向|靠|往|居)/.test(text)) {
      if (/上方|顶部|上面|靠上/.test(text)) edit.titleY = .23
      else if (/底部|下方|下面|靠下/.test(text)) edit.titleY = .67
      else if (/居中|中间|中央/.test(text)) edit.titleY = .5
      continue
    }
    const title = text.match(/(?:片名|标题)\s*(?:改成|改为|换成|设为|叫做?|为|[:：])?\s*(《[^》]*》|「[^」]*」|“[^”]*”|"[^"]*"|.+$)/)
    if (title && !text.slice(0, title.index).includes('字幕')) {
      if (!/别|不要|不用|不改/.test(text.slice(0, title.index))) edit.title = unquote(title[1])
      text = text.slice(0, title.index) + text.slice(title.index + title[0].length)
    }
    const command = text.replace(/\s+/g, '')
    if (/^(?:请)?(?:别|不用|不要(?!字幕)|不想|不改)/.test(command)) continue
    const target = command.match(/第(\d+|[零一二两三四五六七八九十]+)(?:个)?(?:镜头?|段)/)
    if (target) {
      const i = number(target[1]) - 1
      const clip = clips[i]
      if (!clip || /不要|别|不用/.test(command.slice(0, target.index))) continue
      const caption = text.match(/字幕\s*(?:改成|换成|改为|设为|写成|写上|[:：])\s*(.+)$/)
      if (caption) {
        clip.caption = unquote(caption[1])
        edit.captions = true
        continue
      }
      if (/去掉|删除|删掉|移除/.test(command) && !command.includes('字幕')) {
        if (clips.length > 1) clips.splice(i, 1)
        continue
      }
      const trim = command.match(/(?:只留|保留|留|剪到|缩到|改为|改成)(\d+(?:\.\d+)?|[一二两三四五六七八九十]+)秒/)
      if (trim && number(trim[1]) > 0) clip.end = Math.min(clip.end, clip.start + number(trim[1]))
      if (/(?:放|移|挪|调)(?:在|到)?(?:片头|最前|开头|第一位)/.test(command)) clips.unshift(...clips.splice(i, 1))
      else if (/(?:放|移|挪|调)(?:在|到)?(?:片尾|最后|结尾|末尾)/.test(command)) clips.push(...clips.splice(i, 1))
      continue
    }
    for (const [key, pattern, value] of settings) if (pattern.test(command)) edit[key] = value
    if (/节奏(?:再|更)?快|加快节奏|快一点|快点/.test(command)) {
      for (const c of clips) c.end = Math.min(c.end, c.start + Math.max(.5, (c.end - c.start) * .75))
    }
  }
  return edit
}

const ease = t => 1 - (1 - clamp(t)) ** 3
const sans = '"PingFang SC", "Noto Sans CJK SC", sans-serif'
const serif = '"Songti SC", "Noto Serif CJK SC", serif'

// Use actual glyph widths instead of estimating a character count. Keep at
// most two lines in the safe area and avoid cutting through surrogate pairs.
function linesFor(ctx, text, width) {
  const rows = []
  let line = ''
  for (const ch of text.replace(/\s+/g, ' ').trim()) {
    if (ctx.measureText(line + ch).width <= width) {
      line += ch
    } else if (!rows.length) {
      rows.push(line)
      line = ch
    } else {
      const chars = Array.from(line)
      while (chars.length && ctx.measureText(chars.join('') + '…').width > width) chars.pop()
      line = chars.join('') + '…'
      break
    }
  }
  if (line) rows.push(line)
  return rows
}

function lettering(ctx, text, style, title, alpha, enter, position) {
  if (!alpha || !text) return
  const { width: w, height: h } = ctx.canvas
  const unit = Math.min(w, h)
  const pop = style === 'pop', clean = style === 'clean'
  const size = unit * (title ? clean ? .079 : .092 : .046)
  const width = w * (pop ? .74 : .8)
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.font = (pop ? '900 ' : clean ? '500 ' : '600 ') + size + 'px ' + (title && !clean && !pop ? serif : sans)
  ctx.textBaseline = 'middle'
  ctx.textAlign = clean ? 'left' : 'center'
  const rows = linesFor(ctx, text, width)
  const leading = size * 1.32
  const x = clean ? w * .1 : w / 2
  const y = (title ? h * (position ?? (clean ? .56 : .45)) : h * .84 - (rows.length - 1) * leading / 2)
    + size * (1 - enter) * (pop ? .85 : .32)
  const top = y - (rows.length - 1) * leading / 2
  if (pop) {
    const span = Math.min(width, Math.max(...rows.map(row => ctx.measureText(row).width))) + size * .85
    const height = leading * rows.length + size * .23
    ctx.fillStyle = '#fa5279'
    ctx.fillRect(x - span / 2 + size * .12, y - height / 2 + size * .13, span, height)
    ctx.fillStyle = title ? '#edff64' : '#fff8e7'
    ctx.fillRect(x - span / 2, y - height / 2, span, height)
    ctx.fillStyle = '#1f1831'
  } else {
    ctx.shadowColor = 'rgba(0,0,0,.85)'
    ctx.shadowBlur = size * .28
    ctx.shadowOffsetY = size * .05
    if (title) {
      const span = size * (clean ? .83 : 1.8) * enter
      ctx.fillStyle = clean ? '#fff' : '#f6cd8d'
      ctx.fillRect(clean ? x : x - span / 2, top - size * .99, span, size * (clean ? .075 : .027))
    }
    ctx.fillStyle = clean ? '#fff' : '#fff7e9'
  }
  rows.forEach((row, i) => ctx.fillText(row, x, top + i * leading, width))
  ctx.restore()
}

export function drawMotion(ctx, source, project, index, elapsed, { quiet = false } = {}) {
  const clip = project.clips[index]
  if (!clip) return
  const { width: w, height: h } = ctx.canvas
  const sw = source.videoWidth || source.naturalWidth || source.displayWidth || source.width
  const sh = source.videoHeight || source.naturalHeight || source.displayHeight || source.height
  if (!(sw > 0 && sh > 0 && w > 0 && h > 0)) return
  const duration = clip.end - clip.start
  const t = Math.max(0, Math.min(elapsed, duration))
  const left = duration - t
  const { style, transition } = project
  const scale = Math.max(w / sw, h / sh)
  const cw = w / scale, ch = h / scale
  ctx.save()
  try {
    ctx.globalAlpha = 1
    ctx.drawImage(source, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, w, h)
    const opening = Math.min(2.35, duration * .75)
    if (!index && project.title && t < opening) {
      const enter = quiet ? 1 : ease(t / (opening * .27))
      const alpha = quiet ? 1 : enter * clamp((opening - t) / (opening * .22))
      ctx.fillStyle = 'rgba(10,12,20,' + (.22 * alpha) + ')'
      ctx.fillRect(0, 0, w, h)
      lettering(ctx, project.title, style, true, alpha, enter, project.titleY)
    }
    if (project.captions && clip.caption) {
      const edge = Math.min(.24, duration * .22)
      const enter = quiet ? 1 : ease(t / edge)
      const alpha = quiet ? 1 : enter * clamp(left / edge)
      if (style !== 'pop') {
        const shade = ctx.createLinearGradient(0, h * .64, 0, h)
        shade.addColorStop(0, 'rgba(0,0,0,0)')
        shade.addColorStop(1, 'rgba(0,0,0,' + (.64 * alpha) + ')')
        ctx.fillStyle = shade
        ctx.fillRect(0, .64 * h, w, .36 * h)
      }
      lettering(ctx, clip.caption, style, false, alpha, enter)
    }
    if (quiet || transition === 'cut') return
    // A single opaque layer bridges the edit. No previous frame, hidden
    // secondary player or overlapping timeline is needed on either side.
    const edge = Math.min(.32, duration * .32)
    const incoming = index > 0 && t < edge
    const outgoing = index < project.clips.length - 1 && left < edge
    if (!incoming && !outgoing) return
    const amount = clamp(1 - (incoming ? t : left) / edge)
    if (transition === 'fade') {
      ctx.fillStyle = '#000'
      ctx.globalAlpha = amount
      ctx.fillRect(0, 0, w, h)
    } else if (transition === 'wipe') {
      ctx.fillStyle = style === 'pop' ? '#edff64' : style === 'clean' ? '#f5f4ef' : '#15171e'
      const span = w * amount * amount * (3 - 2 * amount)
      ctx.fillRect(incoming ? w - span : 0, 0, span, h)
    }
  } finally {
    ctx.restore()
  }
}
