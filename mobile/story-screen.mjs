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

export function createStoryScreen({ current, change, preview, enterStage, toast, icon, element }) {
  const screen = $('planner')
  let goal = goals[0], task
  const input = () => ({ goal, note: $('note').value.trim() })
  const editing = () => !$('brief').hidden

  function choose(value) {
    goal = value
    for (const button of $('goals').children) {
      button.setAttribute('aria-pressed', button.textContent === goal)
    }
  }
  const icons = ['sun', 'album', 'heart', 'share', 'smile']
  goals.forEach((name, i) => {
    const button = element('button', name, $('goals'))
    icon(button, icons[i])
    button.onclick = () => choose(name)
  })
  choose(goal)
  if (!globalThis.webkit?.messageHandlers?.studioGPT) {
    $('connect').textContent='如何使用'
    $('localHint').textContent='本机规划无需登录。网页可复制要求到 ChatGPT，再粘贴方案。'
  }

  function counts(plan, sample) {
    const matched = plan.steps.filter(s => s.shotId !== null).length
    const missing = plan.steps.length - matched
    $('matchCount').textContent = sample ? '示例 · 可预演 ' + matched + ' 镜'
      : !current().program ? '出发前 · ' + missing + ' 镜待拍'
      : '匹配 ' + matched + ' 镜 · ' + (missing ? '待补拍 ' + missing + ' 镜' : '镜头已配齐')
    $('doneCount').textContent = '已勾选 ' + plan.checked.filter(Boolean).length + ' / ' + plan.steps.length
  }

  function list(plan, sample) {
    $('planMeta').textContent = (sample ? '示例布景  /  ' : '') + plan.goal + '  /  ' + sources[plan.source]
    $('planTitle').textContent = plan.title
    $('summary').textContent = sample ? '在示例布景里试试机位，导入自己的视频后再匹配。' : plan.summary
    counts(plan, sample)
    const n = plan.steps.filter(s=>s.shotId!==null).length
    $('previewPlan').hidden = n === 0 && !!current().program
    $('previewPlan').textContent = n ? '预演整片 · 调整 ' + n + ' 镜' : '用示例场景预演我的清单'
    icon($('previewPlan'), 'play')
    $('previewPlan').onclick = () => n ? preview(null) : enterStage(true)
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
      const matched = step.shotId !== null
      const detail = element(matched ? 'button' : 'div', '', row)
      detail.className = 'step'
      const label = element('span', '', detail)
      element('small', pad(i+1), label)
      element('b', step.title, label)
      element('span', step.tip, detail)
      const foot = element('span', '', detail)
      element('small', moves[step.move], foot)
      if (matched) {
        element('em', sample ? '预演示例' : '预演本镜', foot)
        icon(foot, 'play')
        detail.onclick = () => preview(step, i)
      } else {
        element('em', current().program ? '待补拍' : '待拍', foot)
      }
    })
  }

  function show(edit = false) {
    const { program, story, sample } = current()
    const brief = edit || !story
    $('editor').hidden = true
    screen.hidden = false
    $('brief').hidden = !brief
    $('storyList').hidden = brief
    $('resumeList').hidden = !story
    $('newStory').hidden = !(program || story)
    $('newStory').textContent = sample ? '退出示例' : '新建空白清单'
    $('quickStage').textContent = program ? '导演台' : '导入视频'
    icon($('quickStage'), program ? 'cube' : 'video')
    $('savePlan').textContent = program ? '保存工程' : '保存清单'
    icon($('savePlan'), 'save')
    $('plan').textContent = program ? '按素材规划镜头' : '生成拍摄清单'
    icon($('plan'), 'list')
    $('studioLabel').textContent = program ? '回到导演台' : '看 3D 示例'
    element('small', !program ? '体验导演台' : sample ? '示例布景' : '查看当前素材', $('studioLabel'))
    if (story) restore(story)
    if (!brief) list(story, sample)
    screen.scrollTop = 0
  }

  function restore(story) {
    choose(story.goal)
    $('note').value = story.note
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
    for (const node of screen.querySelectorAll('button, textarea')) {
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
    try { change(local(current().program)); show() }
    catch (error) { toast(error.message) }
  }
  $('editBrief').onclick = () => show(true)
  $('resumeList').onclick = () => show()
  $('quickStage').onclick = () => current().program ? enterStage() : $('importVideo').click()
  $('studio').onclick = () => enterStage()
  return {
    show, cancel, local, match, restore,
    reset() { choose(goals[0]); $('note').value = '' }
  }
}
