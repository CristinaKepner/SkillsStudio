import train from './train.webp'
import moments from './moments.webp'

// Decorative symbols. Names of actions live on the containing buttons.
const marks = {
  addVideo:'M4 12h16M12 4v16',
  shuffle:'M3 7h2c6 0 8 10 14 10h2m-3-3 3 3-3 3M3 17h2c2 0 3.3-1.3 4.6-2.9M14.4 9.9C16 8 17 7 19 7h2m-3-3 3 3-3 3',
  aperture:'M12 1.4a10.6 10.6 0 1 0 .001 0M9.75 8.1h12.1M14.25 8.1l6.05 10.48M16.5 12l-6.05 10.48M14.25 15.9H2.15M9.75 15.9 3.7 5.42M7.5 12l6.05-10.48',
  profile:'M12 2a10 10 0 1 0 .001 0M12 6.5a3.1 3.1 0 1 0 .001 0M5.5 19.2q1.8-4.1 6.5-4.1t6.5 4.1',
  folder:'M2 7Q2 4 5 4h4l2.5 2.5H19q3 0 3 3V17q0 3-3 3H5q-3 0-3-3ZM2 10h20',
  film:'M3 6q0-2 2-2h9q2 0 2 2v12q0 2-2 2H5q-2 0-2-2ZM16 10l5-3v10l-5-3M6 12h7m-3.5-3.5v7',
  compose:'M12 4H6q-3 0-3 3v11q0 3 3 3h11q3 0 3-3v-6M10 10l8-8q1-1 2 0l2 2q1 1 0 2l-8 8-5 1Z',
  save:'M4 14v4q0 3 3 3h10q3 0 3-3v-4M12 3v12m-5-5 5 5 5-5',
  down:'M6 9l6 6 6-6',forward:'M9 5l7 7-7 7',
  device:'M6 5q0-3 3-3h6q3 0 3 3v14q0 3-3 3H9q-3 0-3-3ZM10 19h4',
  hold:'M3 6h18v12H3ZM9 12h6m-3-3v6',
  push:'M2 12h7M5 8l4 4-4 4m17-4h-7m4-4-4 4 4 4',
  pull:'M9 12H2m4-4-4 4 4 4m9-4h7m-4-4 4 4-4 4',
  left:'M21 12H3m6-6-6 6 6 6',right:'M3 12h18m-6-6 6 6-6 6',
  orbit:'M7 16C-1 14 1 7 12 7s13 9 0 10m3-4-4 4 4 3',
}

export function plannerControls({ screen, goals, icon, element, choose }) {
  const $ = id => document.getElementById(id)
  function glyph(node, name) {
    if (!Object.hasOwn(marks, name)) return icon(node,name)
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg')
    svg.setAttribute('aria-hidden','true')
    svg.setAttribute('viewBox','0 0 24 24')
    const line = document.createElementNS(svg.namespaceURI,'path')
    line.setAttribute('d',marks[name])
    svg.append(line)
    node.querySelector('svg')?.remove()
    node.prepend(svg)
  }
  for (const node of screen.querySelectorAll('[data-glyph]')) glyph(node,node.dataset.glyph)
  const captions = ['日常','回忆','心情','分享','趣味']
  const suggestions = [
    ['海边等一班慢车，镜头跟着车窗右移', '记录从磨豆到第一口咖啡的早晨', '晚饭出锅，慢慢推近升起的热气'],
    ['翻一遍旧相册，停在最喜欢的那页', '记住搬家前，光落在墙上的样子', '奶奶包饺子时，拍一拍她手上的面粉'],
    ['拍雨滴滑过车窗，最后拉远到街灯', '下班路上的风，和天色变暗的几分钟', '用一束光拍出周末的安静'],
    ['从搭帐篷到日出，分享第一次露营', '跟着街边的香味，找到一家小店', '记录一段骑行，最后拉远到山谷'],
    ['小狗兜风时，耳朵被风吹起来了', '猫咪偷坐我的椅子，假装什么都没发生', '把一次手忙脚乱的早餐拍成喜剧'],
  ]
  // The four square scenes share one texture. CSS crops the same quadrant
  // in both the viewfinder and the smaller contact print.
  const posters = []
  function photo(i, parent) {
    const slot = element('span','',parent)
    slot.className = 'photo shot' + i
    slot.setAttribute('aria-hidden','true')
    const img = element('img','',slot)
    img.alt = ''
    img.draggable = false
    img.src = i ? moments : train
    return slot
  }
  goals.forEach((name,i) => {
    const poster = photo(i, $('posters'))
    if (!i) poster.firstChild.id='cover'
    posters.push(poster)
    const button = element('button','',$('goals'))
    button.setAttribute('aria-label',name)
    button.dataset.goal = name
    photo(i,button)
    element('span',captions[i],button)
    button.onclick = () => choose(name)
  })
  const note = $('note')
  let index = 0, generated = false, suggestion = 0
  $('inspire').onclick = () => {
    if (!generated && note.value.trim()) return
    const lines = suggestions[index]
    note.value = lines[suggestion++ % lines.length]
    generated = true
  }
  note.oninput = () => {
    generated = false
    $('inspire').hidden = !!note.value.trim()
  }
  const feature = $('feature')
  let start
  feature.addEventListener('touchstart', event => {
    start = event.touches.length === 1 && !event.target.closest('button') && $('coverFrame').hidden
      ? event.touches[0] : null
  },{passive:true})
  feature.addEventListener('touchend', event => {
    if (!start || event.touches.length || note.disabled) return
    const end = event.changedTouches[0]
    const dx = end.clientX - start.clientX
    const dy = end.clientY - start.clientY
    if (Math.abs(dx) > Math.max(45,Math.abs(dy)*2)) choose(goals[(index + (dx>0?-1:1) + goals.length)%goals.length])
    start = null
  },{passive:true})

  const web = !globalThis.webkit?.messageHandlers?.studioGPT
  const model = $('model')
  if (web) {
    $('connect').setAttribute('aria-label','如何使用 ChatGPT')
    model.options[1].textContent = 'ChatGPT · 手动'
    $('gpt').textContent = '去规划'
    icon($('gpt'),'spark')
  }
  model.onchange = () => {
    const local = model.value === 'local'
    $('modelName').textContent = model.selectedOptions[0].textContent
    glyph($('modelIcon'),local ? 'device' : 'spark')
    $('gpt').hidden = local
    $('plan').hidden = !local
  }

  // Keep a single small in-memory preview of the current clip. Never seek
  // the editor's player, write a frame to disk or persist one in a project.
  const frame = $('coverFrame'), source = $('source')
  function resetFrame() {
    frame.hidden = true
    frame.width = 0
    $('posters').hidden = false
    $('importLabel').textContent = '导入视频'
  }
  function drawFrame() {
    if (!source.hasAttribute('src') || !source.videoWidth || source.readyState < 2) return
    try {
      const ratio = Math.min(1, 960 / Math.max(source.videoWidth, source.videoHeight))
      frame.width = Math.max(1, Math.round(source.videoWidth * ratio))
      frame.height = Math.max(1, Math.round(source.videoHeight * ratio))
      frame.getContext('2d').drawImage(source,0,0,frame.width,frame.height)
      frame.hidden = false
      $('posters').hidden = true
      $('importLabel').textContent = '更换视频'
    } catch { resetFrame() }
  }
  source.addEventListener('emptied',resetFrame)
  source.addEventListener('loadeddata',drawFrame)
  return {
    glyph,
    select(name) {
      for (const button of $('goals').children) {
        button.setAttribute('aria-pressed',button.dataset.goal === name)
      }
      const next = goals.indexOf(name)
      if (next !== index) {
        suggestion = 0
        if (generated) note.value = suggestions[next][suggestion++]
      }
      index = next
      note.placeholder = '比如，' + suggestions[index][0]
      posters.forEach((p,i)=>p.classList.toggle('current',i===index))
    },
    setNote(value) {
      note.value = value
      note.oninput()
    },
    refresh() {
      if (!source.hasAttribute('src')) resetFrame()
      else drawFrame()
    },
  }
}
