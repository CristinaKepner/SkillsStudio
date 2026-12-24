import { plannerControls } from './planner-ui.mjs'
import { goals, moves, makePlan } from './story.mjs'
import { askGPT, openConnection } from './companion.mjs'

const $ = id => document.getElementById(id)
const pad = n => String(n).padStart(2, '0')
const text = (value, max) => typeof value === 'string' && value.length <= max
const sources = { local: '本机规划', 'gpt-6.3-astra': 'GPT 6.3 Astra', imported: '手动导入', policy: '策略规划' }

// Both saved projects and remote responses are data. Only keep known fields,
// and never let a restored step address a camera in a different program.
export function readStory(value, program) {
  if (!value || !goals.includes(value.goal) || !text(value.note, 1000) ||
      !text(value.title, 500) || !value.title.trim() || !text(value.summary, 2000) ||
      !Array.isArray(value.steps) || value.steps.length < 3 || value.steps.length > 5) return null
  const ids = new Set(program?.scenes.flatMap(sc => sc.shots.map(s => s.id)))
  const steps = []
  for (const step of value.steps) {
    if (!step || !text(step.title, 500) || !step.title.trim() || !text(step.tip, 2000) ||
        typeof step.move !== 'string' || !Object.hasOwn(moves, step.move) ||
        !Number.isFinite(step.strength) || step.strength < .1 || step.strength > 1 ||
        (step.shotId !== null && !ids.has(step.shotId))) return null
    const { title, tip, move, strength, shotId } = step
    ids.delete(shotId)
    steps.push({ title, tip, move, strength, shotId })
  }
  const { goal, note, title, summary } = value
  const checked = steps.map((_, i) => Array.isArray(value.checked) && value.checked[i] === true)
  const source = typeof value.source === 'string' && Object.hasOwn(sources, value.source) ? value.source : 'local'
  return { goal, note, title, summary, steps, checked, source }
}

export function createStoryScreen({ current, change, preview, enterStage, toast, icon, element, thumbnail }) {
  const screen = $('planner')
  let goal = goals[0], task
  const input = () => ({ goal, note: $('note').value.trim() })
  const editing = () => !$('brief').hidden

  const ui = plannerControls({ screen, goals, icon, element, choose })
  function choose(value) {
    goal = value
    ui.select(value)
  }
  choose(goal)

  function counts(plan, sample) {
    const matched = plan.steps.filter(s => s.shotId !== null).length
    const missing = plan.steps.length - matched
    $('matchCount').textContent = sample ? '示例 · ' + matched + ' 镜'
      : !current().program ? '待拍 ' + plan.checked.filter(v => !v).length + ' 镜'
      : missing ? '已配 ' + matched + ' 镜 · 待补 ' + missing + ' 镜' : '已配齐 ' + matched + ' 镜'
    const done = plan.checked.filter(Boolean).length
    $('doneCount').textContent = done + ' / ' + plan.steps.length
    $('doneCount').setAttribute('aria-label','已勾选 ' + done + ' 镜，共 ' + plan.steps.length + ' 镜')
    icon($('doneCount'),'check')
    $('planMeter').replaceChildren()
    const next=plan.checked.indexOf(false)
    for (const row of $('steps').children) row.classList.toggle('nextTake',row=== $('steps').children[next])
    for (const complete of plan.checked) {
      const part = element('span','',$('planMeter'))
      part.classList.toggle('complete',complete)
    }
  }

  function list(plan, sample) {
    $('aboutPlan').open = false
    ui.storyArt(plan.goal,current().program)
    $('planMeta').textContent = plan.goal + '  ·  ' + sources[plan.source]
    const vision = current().program?.provenance?.visionStatus
    if (vision?.status === 'enhanced' && Number.isInteger(vision.enhancedShots) && vision.enhancedShots > 0) {
      const provider = vision.provider === 'gpt' ? 'GPT' : 'Gemini'
      $('planMeta').textContent += '  ·  ' + provider + ' 重建 ' + vision.enhancedShots + ' 镜'
    }
    $('planTitle').textContent = plan.source === 'local' ?
      plan.note || current().program?.title || plan.title : plan.title
    $('summary').textContent = sample ? '示例布景。导入自己的视频后重新匹配。' : plan.summary
    const shots = new Map(current().program?.scenes.flatMap(scene =>
      scene.shots.map(shot => [shot.id,{scene,shot}])))
    const frames = []
    const matched = plan.steps.some(s => s.shotId !== null)
    $('previewPlan').hidden = !matched && !!current().program
    $('previewPlan').textContent = matched ? '预演整片' : '示例预演'
    icon($('previewPlan'), 'play')
    $('previewPlan').onclick = () => matched ? preview(null) : enterStage(true)
    $('steps').replaceChildren()
    plan.steps.forEach((step, i) => {
      const row = element('li', '', $('steps'))
      const check = element('button', '', row)
      check.className = 'done'
      check.setAttribute('role', 'checkbox')
      check.setAttribute('aria-checked', plan.checked[i])
      check.setAttribute('aria-label', '完成第 ' + (i+1) + ' 镜 ' + step.title)
      icon(check, 'check')
      check.onclick = () => {
        plan.checked[i] = !plan.checked[i]
        check.setAttribute('aria-checked', plan.checked[i])
        change(plan)
        counts(plan, sample)
      }
      const {scene,shot} = shots.get(step.shotId) || {}
      const detail = element('button', '', row)
      detail.className = 'step'
      row.classList.toggle('withShot',!!shot)
      const label = element('span', '', detail)
      element('small', pad(i+1), label)
      element('b', step.title, label)
      const foot = element('span', '', detail)
      if (shot) ui.glyph(foot, step.move)
      element('span', moves[step.move], foot)
      element('span', shot ? +(shot.end-shot.start).toFixed(1) + ' 秒'
        : current().program ? '待补拍' : '待拍', foot)
      if (!shot) {
        const guide = element('span','',detail)
        guide.className='moveGuide'
        guide.dataset.move=step.move
        ui.glyph(guide,step.move)
      }
      const toggle = element('button', '', row)
      toggle.className = 'expandTip'
      ui.glyph(toggle, 'down')
      const tip = element('p', step.tip, row)
      tip.id = 'tip-' + i
      tip.hidden = true
      const reveal = () => {
        tip.hidden = !tip.hidden
        toggle.setAttribute('aria-expanded', !tip.hidden)
        if (!shot) detail.setAttribute('aria-expanded', !tip.hidden)
      }
      toggle.setAttribute('aria-label', '拍摄建议 · ' + step.title)
      toggle.setAttribute('aria-expanded', false)
      toggle.setAttribute('aria-controls', tip.id)
      toggle.onclick = reveal
      if (shot) {
        const play = element('span','',detail)
        play.className = 'playOne'
        icon(play,'play')
        const canvas = element('canvas','',play)
        canvas.hidden = true
        frames.push({scene,shot,canvas})
        detail.setAttribute('aria-label', '预演第 ' + (i+1) + ' 镜 · ' + step.title + ' · ' + foot.textContent)
        detail.onclick = () => preview(step, i)
      } else {
        detail.setAttribute('aria-controls', tip.id)
        detail.setAttribute('aria-expanded', false)
        detail.onclick = reveal
      }
    })
    counts(plan, sample)
    // Reuse the hidden director's renderer, at most one frame per paint.
    // Opening a different project, leaving the list or entering preview cancels the queue.
    function drawNext() {
      const item = frames.shift()
      if (screen.hidden || $('storyList').hidden || !item?.canvas.isConnected) return
      try {
        thumbnail(item.scene,item.shot,item.canvas)
        if(!$('storyArt').childElementCount && !item.canvas.hidden){
          const poster=element('canvas','',$('storyArt'))
          poster.width=item.canvas.width
          poster.height=item.canvas.height
          poster.getContext('2d').drawImage(item.canvas,0,0)
        }
      }
      catch { /* The play button works without an image. */ }
      if (frames.length) requestAnimationFrame(drawNext)
    }
    if (frames.length) requestAnimationFrame(drawNext)
  }

  function show(edit = false) {
    const { program, story, sample } = current()
    const brief = edit || !story
    ui.ideas(brief && edit)
    $('editor').hidden = true
    screen.hidden = false
    screen.firstElementChild.dataset.view = brief ? 'brief' : 'list'
    for (const id of ['brief','brand','connect']) $(id).hidden = !brief
    for (const id of ['storyList','listName','editBrief','savePlan']) $(id).hidden = brief
    $('resumeList').hidden = !story
    $('newStory').hidden = !(program || story)
    $('newStory').setAttribute('aria-label',sample ? '退出示例' : '新建清单')
    ui.glyph($('newStory'),sample ? 'close' : 'compose')
    $('quickStage').textContent = program ? '3D 导演台' : '导入视频'
    $('quickStage').setAttribute('aria-label',$('quickStage').textContent)
    ui.glyph($('quickStage'), program ? 'cube' : 'film')
    $('addClip').hidden = !program
    $('savePlan').setAttribute('aria-label',program ? '保存工程' : '保存清单')
    $('feature').classList.toggle('hasProject',!!program)
    $('stageInfo').textContent = program && !sample ? program.scenes.length + ' 场' : '示例'
    if (story) restore(story)
    if (brief) ui.refresh()
    else list(story, sample)
    screen.scrollTop = 0
  }

  function restore(story) {
    choose(story.goal)
    ui.setNote(story.note)
  }

  function local(program, old = current().story) {
    const plan = readStory(makePlan(program, input()), program)
    if (!plan) throw new Error('无法生成清单，请调整想法再试')
    if (old?.goal === plan.goal && old.note === plan.note) {
      // A new import can change the number or order of suggested shots.
      plan.checked = plan.steps.map(step => old.steps.some((s, i) => s.title === step.title && old.checked[i]))
    }
    return plan
  }

  function match(program, old) {
    // For an authored list keep the instructions and completion state.
    // Assign available takes in order, without claiming to know their content.
    if (old && old.source !== 'local' &&
        old.goal === goal && old.note === input().note) {
      const takes = program.scenes.flatMap(sc => sc.shots)
      const steps = old.steps.map((s, i) => ({ ...s, shotId: takes[i]?.id ?? null }))
      return { ...old, steps, checked: [...old.checked] }
    }
    return local(program, old)
  }

  function busy(job) {
    task = job
    $('busy').hidden = !job
    $('assistantActions').hidden = !!job
    for (const node of screen.querySelectorAll('button, textarea, select')) {
      if (node !== $('cancelPlan')) node.disabled = !!job
    }
  }
  function cancel() {
    task?.abort()
    busy(null)
  }
  $('cancelPlan').onclick = cancel
  $('connect').onclick = async () => {
    try { await openConnection() }
    catch (error) { if (error.name !== 'AbortError') toast(error.message) }
  }
  $('gpt').onclick = async () => {
    const job = new AbortController()
    busy(job)
    try {
      if (editing() && !$('note').value.trim()) ui.useSeed()
      const { program, story } = current()
      const base = editing() ? local(program) : story
      const result = await askGPT(program, base, { signal: job.signal })
      if (job !== task || job.signal.aborted) return
      const plan = readStory(result, program)
      if (!plan) throw new Error('没有收到有效的拍摄清单，请重试')
      if (plan.source !== 'imported') plan.source = 'gpt-6.3-astra'
      change(plan)
      show()
    } catch (error) {
      if (job === task && error.name !== 'AbortError') toast(error.message)
    } finally {
      if (job === task) busy(null)
    }
  }
  $('plan').onclick = () => {
    if (!$('note').value.trim()) ui.useSeed()
    try { change(local(current().program)); show() }
    catch (error) { toast(error.message) }
  }
  $('editBrief').onclick = () => show(true)
  $('resumeList').onclick = () => show()
  $('quickStage').onclick = () => current().program ? enterStage() : $('importVideo').click()
  $('addClip').onclick = () => $('importVideo').click()
  $('studio').onclick = () => enterStage()
  return {
    show, cancel, local, match, restore,
    reset() { choose(goals[0]); ui.setNote('') }
  }
}
