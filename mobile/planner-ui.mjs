// Decorative symbols. Names of actions live on the containing buttons.
const marks = {
  aperture:'M12 1.4a10.6 10.6 0 1 0 .001 0M9.75 8.1h12.1M14.25 8.1l6.05 10.48M16.5 12l-6.05 10.48M14.25 15.9H2.15M9.75 15.9 3.7 5.42M7.5 12l6.05-10.48',
  profile:'M12 2a10 10 0 1 0 .001 0M12 6.5a3.1 3.1 0 1 0 .001 0M5.5 19.2q1.8-4.1 6.5-4.1t6.5 4.1',
  folder:'M2 7Q2 4 5 4h4l2.5 2.5H19q3 0 3 3V17q0 3-3 3H5q-3 0-3-3ZM2 10h20',
  film:'M3 6q0-2 2-2h9q2 0 2 2v12q0 2-2 2H5q-2 0-2-2ZM16 10l5-3v10l-5-3M6 12h7m-3.5-3.5v7',
  compose:'M12 4H6q-3 0-3 3v11q0 3 3 3h11q3 0 3-3v-6M10 10l8-8q1-1 2 0l2 2q1 1 0 2l-8 8-5 1Z',
  save:'M4 14v4q0 3 3 3h10q3 0 3-3v-4M12 3v12m-5-5 5 5 5-5',
  down:'M6 9l6 6 6-6',forward:'M9 5l7 7-7 7',
  device:'M6 5q0-3 3-3h6q3 0 3 3v14q0 3-3 3H9q-3 0-3-3ZM10 19h4',
  studio:'M2 7v-3q0-2 2-2h3m10 0h3q2 0 2 2v3m0 10v3q0 2-2 2h-3M7 22H4q-2 0-2-2v-3M5 8l7-4 7 4v8l-7 4-7-4ZM5 8l7 4 7-4m-7 4v8',
  memories:'M6 6q0-2 2-2h11q2 0 2 2v10q0 2-2 2H8q-2 0-2-2ZM2.5 8v10q0 3.5 3.5 3.5h11M6 15l5-5 4 4 2-2 4 4M16 8h.4',
  plane:'M21.3 2.7 2.7 10.2q-.9.4.1.8l7.3 2.9 2.9 7.3q.4 1 .8.1L21.6 3q.2-.6-.3-.3M10.1 13.9l11-10.8',
  fun:'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0M7.5 14q4.5 7 9 0M8.6 9v1.2M14.5 10l1.9-1',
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
  const prompts = [
    ['日常','sun','比如，傍晚去海边散步'],
    ['回忆','memories','比如，奶奶包饺子的手'],
    ['心情','heart','比如，雨后的安静'],
    ['分享','plane','比如，第一次露营'],
    ['趣味','fun','比如，猫咪偷坐我的椅子'],
  ]
  goals.forEach((name,i) => {
    const [title,symbol] = prompts[i]
    const button = element('button',title,$('goals'))
    button.setAttribute('aria-label',name)
    button.dataset.goal = name
    const well = element('span','',button)
    glyph(well,symbol)
    button.prepend(well)
    button.onclick = () => choose(name)
  })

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
    $('cover').hidden = false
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
      $('cover').hidden = true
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
      $('note').placeholder = prompts[goals.indexOf(name)][2]
    },
    refresh() {
      if (!source.hasAttribute('src')) resetFrame()
      else drawFrame()
    },
  }
}
