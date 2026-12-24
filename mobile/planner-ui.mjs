import iris from './iris.webp'
import moon from './moon.webp'
import cover from './atelier.webp'
import moments from './moments.webp'

// Decorative symbols. Names of actions live on the containing buttons.
const marks = {
  sunbeam:'M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2M7 12a5 5 0 1 0 10 0 5 5 0 1 0-10 0',
  memory:'M6 6h15v15H6zM3 16V3h14M8 17l4-4 3 3 2-2 2 2M15 10h.1',
  feeling:'M12 21C8 18 2 14 2 8.5a5.4 5.4 0 0 1 10-2.8 5.4 5.4 0 0 1 10 2.8C22 14 16 18 12 21z',
  trip:'M21 3 3 10l8 3 3 8Z M11 13 21 3',
  smile:'M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0m6-3v1m8-1v1m-8 5q4 5 8 0',
  shuffle:'M3 7h2c6 0 8 10 14 10h2m-3-3 3 3-3 3M3 17h2c2 0 3.3-1.3 4.6-2.9M14.4 9.9C16 8 17 7 19 7h2m-3-3 3 3-3 3',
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
  $('studioIris').src=iris
  const captions = ['日常','回忆','心情','分享','趣味']
  const suggestions = [
    ['把落日留在窗边', '记录从磨豆到第一口咖啡的早晨', '晚饭出锅，慢慢推近升起的热气'],
    ['翻到那张旧照片', '记住搬家前，光落在墙上的样子', '奶奶包饺子时，拍一拍她手上的面粉'],
    ['下班路上，雨把街灯晕开', '下班路上的风，和天色变暗的几分钟', '用一束光拍出周末的安静'],
    ['第一次在山里醒来', '跟着街边的香味，找到一家小店', '记录一段骑行，最后拉远到山谷'],
    ['小狗的兜风日记', '猫咪偷坐我的椅子，假装什么都没发生', '把一次手忙脚乱的早餐拍成喜剧'],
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
    img.src = i ? moments : cover
    if(!i){
      const night=element('img','',slot)
      night.className='moonArt'
      night.alt=''
      night.draggable=false
      night.src=moon
    }
    return slot
  }
  goals.forEach((name,i) => {
    const poster = photo(i, $('posters'))
    if (!i) poster.firstChild.id='cover'
    posters.push(poster)
    const button = element('button','',$('goals'))
    button.setAttribute('aria-label',name)
    button.dataset.goal = name
    glyph(button,['sunbeam','memory','feeling','trip','smile'][i])
    element('span',captions[i],button)
    button.onclick = () => choose(name)
  })
  const note = $('note')
  let index = 0, generated = false, suggestion = 0
  function showSeed(){
    const night=!index && !suggestion && document.documentElement.dataset.mode==='night'
    const seed=night?'月光落在窗边':suggestions[index][suggestion]
    $('seed').textContent=seed
    $('goalName').textContent=goals[index]
    if(generated) note.value=seed
    note.placeholder='写下自己的想法…'
    $('useIdea').hidden=!generated && !!note.value.trim()
    $('useIdea').setAttribute('aria-label','使用灵感，'+seed)
  }
  $('inspire').onclick = () => {
    suggestion=(suggestion+1)%suggestions[index].length
    showSeed()
  }
  function useSeed(){
    if(!generated && note.value.trim())return
    generated=true
    note.value=$('seed').textContent
  }
  $('useIdea').onclick=useSeed
  document.addEventListener('studio-appearance',showSeed)
  note.oninput = () => {
    generated = false
    $('inspire').hidden=$('useIdea').hidden=!!note.value.trim()
  }
  const panel=$('ideaPanel')
  const viewport=globalThis.visualViewport
  const size=()=>{if(viewport)panel.style.setProperty('--keyboard-height',viewport.height+'px')}
  viewport?.addEventListener('resize',size)
  size()
  function ideas(open) {
    if (!open) note.blur()
    $('openIdeas').setAttribute('aria-expanded',String(open))
    panel.hidden=$('dismissIdeas').hidden=!open
    $('feature').inert=open
    if(open && document.activeElement?.matches(':focus-visible')) $('foldIdeas').focus({preventScroll:true})
    else if(panel.contains(document.activeElement)) $('openIdeas').focus({preventScroll:true})
  }
  $('openIdeas').onclick=()=>ideas(true)
  $('dismissIdeas').onclick=$('foldIdeas').onclick=()=>ideas(false)
  screen.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!panel.hidden&&$('busy').hidden)ideas(false)
  })
  let downY
  $('foldIdeas').onpointerdown=e=>{
    downY=e.clientY
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  $('foldIdeas').onpointerup=e=>{if(e.clientY-downY>30)ideas(false)}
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
    glyph,ideas,useSeed,
    storyArt(goal,program){
      const art=$('storyArt')
      art.replaceChildren()
      if(program && source.hasAttribute('src') && source.readyState>=2){
        drawFrame()
        if (!frame.hidden){
          const c=element('canvas','',art)
          c.width=frame.width
          c.height=frame.height
          c.getContext('2d').drawImage(frame,0,0)
          return
        }
      }
      if(!program || program.scenes[0]?.id==='atelier')photo(program?0:goals.indexOf(goal),art)
    },
    select(name) {
      for (const button of $('goals').children) {
        button.setAttribute('aria-pressed',button.dataset.goal === name)
      }
      const next = goals.indexOf(name)
      if (next !== index) {
        suggestion = 0

      }
      index = next
      showSeed()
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
