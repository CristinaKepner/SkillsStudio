// Offline rules drawn from resources/skills/craft (camera, timing, composition,
// transition) and director (cozy-ai-vlog-creator, urban-memory-narrative-short).
import { Box3, Quaternion, Ray, Vector3 } from '../node_modules/three/build/three.module.js'
import { objectAt, vec } from '../src/renderer/reconstruction-model.mjs'
export const goals = Object.freeze(['记录生活', '保存记忆', '表达感受', '分享经历', '娱乐大众'])
export const moves = Object.freeze({ hold:'固定', push:'推近', pull:'拉远', left:'左移', right:'右移', orbit:'环绕' })

// One action and one dominant movement per shot. These are prompts for the
// author, never descriptions of what happened in the source footage.
const beats = {
  记录生活: [
    ['从眼前开始', '用平视中景带一点前景，把做事的位置放在右三分线上。', 'right'],
    ['跟完一件小事', '从手边取近景，选一个日常动作，从开始一直拍到松手。', 'push'],
    ['留住日常声响', '回到刚才的角度，动作结束后留一拍，收下现场声。', 'hold'],
  ],
  保存记忆: [
    ['给回忆一个坐标', '拍一张全景，让时间线索和地点标记一起入画。', 'pull'],
    ['记住一处痕迹', '让侧光擦过旧痕或纹理，近景里留一点边缘作大小参照。', 'push'],
    ['再看一眼', '对齐开头的构图，拍一段空镜，留出说下日期和地点的时间。', 'hold'],
  ],
  表达感受: [
    ['先留一块空白', '把视线落点放在画面一侧，另一侧留给明暗变化。', 'left'],
    ['让情绪靠近', '选一处反光或阴影作特写，等光线变化一次再切。', 'push'],
    ['给情绪留余地', '用远景把落点缩到画面下方，让环境声延续到片尾。', 'pull'],
  ],
  分享经历: [
    ['交代从哪出发', '用广角交代起点，在下一步要去的方向留出空间。', 'right'],
    ['拆开关键一步', '从操作者一侧拍中近景，保留动作起因和结果，别越轴。', 'hold'],
    ['亮出结果', '让结果占画面中央，留一件熟悉的东西作大小参照。', 'pull'],
  ],
  娱乐大众: [
    ['只给半条线索', '用近景卡住关键部分，只露出能让人猜错的边角。', 'push'],
    ['多等半拍', '用相同角度重复一次铺垫，在答案揭晓前停半拍。', 'hold'],
    ['揭开反差', '切到更宽的角度让答案完整入画，留一拍给观众反应。', 'pull'],
  ],
}
const technique = {
  hold:'把手机靠稳，锁住构图。', push:'沿视线向前小步靠近。', pull:'沿视线后撤，保持中心不偏。',
  left:'向左平移，镜头朝向不变。', right:'向右平移，镜头朝向不变。', orbit:'对准同一点，等距走一小段弧线。',
}
const themes = [
  [/饭|厨|菜|烘焙|咖啡|美食|早餐|探店/, '从桌面斜上方拍，等盛出或倒入的瞬间再切。'],
  [/旅行|出游|徒步|爬山|海边|公路|旅途|出发/, '选一处沿途标记，让它与前进方向同时入画。'],
  [/猫|狗|宠物/, '把手机降到宠物视线高度，在它面朝的一侧留白。'],
  [/生日|毕业|婚礼|纪念|团聚/, '找一件能标记这一天的物件，拍下它被使用的瞬间。'],
  [/运动|球|骑行|跑步|滑板/, '站在运动路线一侧，用同一方向拍完一次起步到停下。'],
  [/雨|夜景|日落|黄昏|落日|晚霞/, '对亮部锁曝光，保留暗处轮廓，等光影发生变化。'],
  [/孤独|想念|离别|难过|安静/, '让空处占大半个画面，等最后一点动静消失。'],
]

function intentions(note) {
  const tokens = /固定|定机位|不动|静止|推近|推进|推镜|[慢缓轻快前]推|靠近|拉远|拉镜|[慢缓快]拉|后拉(?!远|镜)|左移|向左|往左|右移|向右|往右|环绕|绕拍|绕着|\b(?:push|pull|left|right|orbit|hold)\b/gi
  const wanted = [], banned = new Set()
  let ending
  for (const match of note.matchAll(tokens)) {
    const word = match[0].toLowerCase()
    const move = /左/.test(word) ? 'left' : /右/.test(word) ? 'right' : /绕/.test(word) ? 'orbit'
      : /推|靠/.test(word) ? 'push' : /拉/.test(word) ? 'pull' : Object.hasOwn(moves, word) ? word : 'hold'
    const before = note.slice(0,match.index)
    if (/(不要|避免|别|不想|不)[慢缓轻快地\s]*$/.test(before)) banned.add(move)
    else if (/(最后|结尾|收尾|末尾)[慢缓轻快地\s]*$/.test(before)) ending = move
    else wanted.push(move)
  }
  return { wanted, banned, ending }
}

const add = (a,b,k=1) => a.map((v,i) => v + b[i]*k)
const diff = (a,b) => add(a,b,-1)
const length = a => Math.hypot(...a)
const cross = ([x,y,z],[a,b,c]) => [y*c-z*b,z*a-x*c,x*b-y*a]
const up = [0,1,0]
const vector = (v,n=3) => Array.isArray(v) && v.length === n && v.every(Number.isFinite)
const positive = n => Number.isFinite(n) && n > 0
const list = (a,max) => Array.isArray(a) && a.length > 0 && a.length <= max
function requireValid(ok) {
  if (!ok) throw new Error('需要有效的 v1 白模，请检查镜头时间、机位和场景。')
}
function checkLens(k) {
  requireValid(vector(k.position) && vector(k.target) && vector(k.up ?? up) &&
    positive(k.fov) && k.fov < 180 && (k.orthoHeight === undefined || positive(k.orthoHeight)) &&
    (k.gateOffset === undefined || vector(k.gateOffset,2)))
  const axis = diff(k.position,k.target), radius = length(axis)
  const right = cross(k.up ?? up,axis), width = length(right)
  requireValid(Number.isFinite(radius) && radius >= 1e-7 && Number.isFinite(width) && width/radius >= 1e-7)
}

// Match the v1 absolute clock. The mobile importer performs full schema
// validation; also guard the inputs used here when called independently.
function inventory(program) {
  requireValid(program?.version === 1 && list(program.scenes,10000) && typeof program.title === 'string' &&
    [program.duration,program.width,program.height,program.fps].every(positive))
  const rows = [], ids = new Set()
  let cursor = 0
  for (const [i,scene] of program.scenes.entries()) {
    requireValid(list(scene?.shots,10000) && Array.isArray(scene.objects) && scene.objects.length <= 4096)
    for (const shot of scene.shots) {
      requireValid(typeof shot?.id === 'string' && shot.id && !ids.has(shot.id) && shot.start === cursor &&
        positive(shot.end) && shot.end > cursor && list(shot.camera,100000))
      ids.add(shot.id)
      const first = shot.camera[0]
      let prior = -Infinity, moving = false
      for (const k of shot.camera) {
        requireValid(Number.isFinite(k?.t) && k.t >= cursor && k.t <= shot.end && k.t > prior &&
          (k.orthoHeight === undefined) === (first.orthoHeight === undefined))
        checkLens(k)
        prior = k.t
        moving ||= length(diff(first.position,k.position)) > .01 || length(diff(first.target,k.target)) > .01 ||
          Math.abs(first.fov-k.fov) > .5 || Math.abs((first.orthoHeight ?? 0)-(k.orthoHeight ?? 0)) > .01
      }
      rows.push({shot,scene,number:i+1,seconds:shot.end-cursor,moving})
      cursor = shot.end
    }
  }
  requireValid(cursor === program.duration)
  return rows
}

function propFor({scene,shot}) {
  return scene.objects.find(o => o && !['person','plane'].includes(o.kind) && !['actor','person'].includes(o.role) &&
    !['assumed','actor-mark','edge-layout','stable-region','motion-residual'].includes(o.source) &&
    (!o.sourceShots || (Array.isArray(o.sourceShots) && o.sourceShots.includes(shot.id))) &&
    typeof o.name === 'string' && o.name.trim() && visibleDuring(o,shot))
}

function visibleDuring(object,shot) {
  if (!object.keys) return object.visible !== false
  return Array.isArray(object.keys) && object.keys.some((key,i,keys) =>
    key?.t < shot.end && (keys[i+1]?.t ?? Infinity) > shot.start && (key.visible ?? object.visible) !== false)
}

export function makePlan(program, {goal=goals[0],note=''}={}) {
  if (!goals.includes(goal) || typeof note !== 'string') throw new Error('请选择创作目标并填写文字想法。')
  note = note.trim().slice(0,1000)
  const rows = program == null ? [] : inventory(program)
  const [opening,action,ending] = beats[goal]
  const {wanted,banned,ending:lastMove} = intentions(note)
  const theme = themes.find(([pattern]) => pattern.test(note))?.[1]
  const first = rows[0], last = rows.length > 1 ? rows.at(-1) : null
  // Reserve the original cut order. Prefer a sustained shot for the action,
  // with a visible prop for memory and a stable frame for a comic pause.
  let middle, best = -Infinity
  for (const row of rows.slice(1,-1)) {
    if (row.seconds < 1.5) continue
    const score = Math.min(row.seconds,5) + (row.moving === (goal === '分享经历') ? 1 : 0) +
      (goal === '保存记忆' && propFor(row) ? 3 : 0)
    if (score > best) { middle = row; best = score }
  }
  const slots = [[opening,first], [action,middle], [ending,last]]
  if (program?.scenes.length > 1) {
    const transition = rows.find(r => r.number === 2)
    slots.splice(middle && middle.number === 1 ? 2 : 1,0,[
      ['接上下一场', '在第 1、2 场切点两侧找形状相似的轮廓，对齐大小和位置，保持运动同向。','hold'],
      transition !== middle && transition !== last && transition.seconds >= 1.5 ? transition : null,
    ])
  }
  if (middle && !propFor(middle) && ['记录生活','保存记忆'].includes(goal)) {
    slots.splice(-1,0,[['补一个物件特写','白模里缺少明确的物件线索。挑一件与当天有关的小物，让纹理占满半幅。','push'],null])
  }
  const steps = slots.map(([[title,tip,preferred],row],i) => {
    const short = row && row.seconds < 1.5
    const repeat = wanted.length === 1 && (wanted[0] === 'hold' || /全程|全部|每镜/.test(note))
    let move = i === slots.length-1 && lastMove ? lastMove : wanted[repeat ? 0 : i]
    move ??= short && i > 0 ? 'hold' : preferred
    if (banned.has(move)) move = banned.has('hold') ? Object.keys(moves).find(m => !banned.has(m)) ?? 'hold' : 'hold'
    const strength = move === 'hold' ? .1 : short ? .18 : /轻|慢|缓|安静/.test(note) ? .3 :
      /快|猛|大幅/.test(note) ? .85 : row?.moving ? .35 : .55
    const prefix = row ? `第${row.number}场 · ${+row.seconds.toFixed(2)}秒，${row.moving ? '原机位有运动' : '原机位平稳'}。` :
      program ? '补拍 3–5 秒。' : '拍 3–5 秒。'
    let detail = ''
    if (title === action[0]) {
      const prop = row && propFor(row)
      if (program && !middle) detail += rows.length > 2 ? '中间的短切不足 1.5 秒。' : '还缺独立的过程镜头。'
      if (theme) tip = theme
      else if (note && !wanted.length && !banned.size && !lastMove) detail += `选一个能让人想到「${note.slice(0,18)}」的细节。`
      if (prop) detail += `可用白模里的「${prop.name.trim().slice(0,20)}」定位。`
    }
    return {title,tip:prefix + (short ? '短切只留一个落点。' : tip) + detail + technique[move],
      shotId:row?.shot.id ?? null,move,strength}
  })
  const missing = steps.filter(s => s.shotId === null).length
  const summary = program ? `${program.scenes.length} 场 ${rows.length} 镜，选用 ${steps.length-missing} 镜，${missing ? '建议补拍 '+missing+' 镜' : '无需补拍'}。` :
    '出发前准备好 3 镜，每镜只做一个动作，开拍和结束时各稳一拍。'
  return {goal,note,title:note ? goal+' · '+note.slice(0,24) : goal+' · '+opening[0],summary,steps,source:'local'}
}

// Reconstruction may aim at a virtual point metres behind a nearby subject.
// Bound both ends of the dolly by visible boxes in front and walls behind.
function dollyLimit(objects,shot,base,radius,aspect) {
  const eye=vec(base.position), front=vec(base.target).sub(eye).normalize()
  const side=front.clone().cross(vec(base.up??up)).normalize(), vertical=side.clone().cross(front)
  const span=Math.tan(base.fov*Math.PI/360)
  const probes=[[0,0],[.42,0],[-.42,0],[0,.42],[0,-.42]].map(([x,y])=>
    front.clone().addScaledVector(side,x*span*aspect).addScaledVector(vertical,y*span).normalize())
  probes.push(front.clone().negate())
  const box=new Box3(), ray=new Ray(), hit=new Vector3(), inverse=new Quaternion()
  let travel=.21*radius
  for (const obj of objects) {
    if (!vector(obj.position)||!vector(obj.size)) continue
    const times=obj.keys?.length?[shot.start,(shot.start+shot.end)/2,shot.end-(shot.end-shot.start)*1e-6]:[shot.start]
    for (const t of times) {
      const pose=objectAt(obj,t)
      if (!pose.visible) continue
      inverse.fromArray(pose.rotation).normalize().invert()
      ray.origin.copy(eye).sub(vec(pose.position)).applyQuaternion(inverse)
      box.max.fromArray(pose.size).multiplyScalar(.5)
      box.min.copy(box.max).negate()
      if (box.containsPoint(ray.origin)) continue
      for (const direction of probes) {
        ray.direction.copy(direction).applyQuaternion(inverse)
        if (!ray.intersectBox(box,hit)) continue
        const depth=hit.distanceTo(ray.origin)*Math.abs(direction.dot(front))
        travel=Math.min(travel,depth*.38)
      }
    }
  }
  return travel/radius
}

// The player interpolates linearly, so sample smoothstep in absolute seconds.
// Centre the new move around the original pose, also changing the opening view.
function track(shot,{move,strength},objects,aspect) {
  // Reopening an adopted plan must not move its starting point again. A camera
  // calibration also moves this key, so the next plan inherits the correction.
  const base = shot.camera.find(k=>k.storyPivot===true) ?? shot.camera[0]
  const axis = diff(base.position,base.target)
  const side = cross(base.up ?? up,axis)
  const radius = length(axis), width = length(side), right = side.map(x => x/width)
  const spanScale = move==='push'||move==='pull' ? 2*dollyLimit(objects,shot,base,radius,aspect) : 0
  const keys = []
  for (let i=0;i<=8;i++) {
    const u = i/8, t = i === 8 ? shot.end : shot.start + (shot.end-shot.start)*u
    if (t <= keys.at(-1)?.t) continue
    const key = {...structuredClone(base),t}
    delete key.storyPivot
    if (i===4 && move!=='hold') {
      key.storyPivot=true
      keys.push(key)
      continue
    }
    const delta = (u*u*(3-2*u)-.5)*strength
    if (move === 'push' || move === 'pull') {
      const scale = (move === 'push' ? -1 : 1)*delta*spanScale
      key.position = add(base.position,axis,scale)
      if (base.orthoHeight) key.orthoHeight *= 1+(move==='push'?-1:1)*delta*.42
    } else if (move === 'orbit') {
      const angle = delta*.66
      key.position = add(add(base.target,axis,Math.cos(angle)),right,radius*Math.sin(angle))
    } else if (move !== 'hold') {
      const span = base.orthoHeight ?? Math.min(radius,2*radius*Math.tan(base.fov*Math.PI/360))
      const offset = (move === 'left' ? -1 : 1)*delta*span*.36
      key.position = add(base.position,right,offset)
      key.target = add(base.target,right,offset)
    }
    checkLens(key)
    keys.push(key)
    if (move === 'hold') break
  }
  return keys
}

export function compilePlan(program,plan,{shotId}={}) {
  const ids = new Set(inventory(program).map(r => r.shot.id))
  const edits = new Map()
  const text = value => typeof value === 'string' && value.length <= 2000
  if (!list(plan?.steps,5) || plan.steps.length < 3 || !goals.includes(plan.goal) ||
    ![plan.note,plan.title,plan.summary].every(text) ||
    (plan.source !== undefined && !['local','gpt-6.3-astra','imported','policy'].includes(plan.source)) ||
    (plan.checked !== undefined && (!Array.isArray(plan.checked) || plan.checked.length > plan.steps.length ||
      !plan.checked.every(v => typeof v === 'boolean')))) throw new Error('创作计划格式无效。')
  for (const step of plan.steps) {
    if (!step || !text(step.title) || !text(step.tip) || typeof step.move !== 'string' || !Object.hasOwn(moves,step.move) ||
      !Number.isFinite(step.strength) || step.strength < .1 || step.strength > 1 ||
      (step.shotId !== null && (!ids.has(step.shotId) || edits.has(step.shotId)))) {
      throw new Error('请检查镜头编号、运镜和强度，或重新规划。')
    }
    if (step.shotId !== null) edits.set(step.shotId,step)
  }
  if (shotId !== undefined && !edits.has(shotId)) throw new Error('请选择计划中已有的镜头。')
  const result = structuredClone({...program,story:plan})
  for (const scene of result.scenes) for (const shot of scene.shots) {
    if (edits.has(shot.id) && (shotId === undefined || shot.id === shotId)) {
      shot.camera=track(shot,edits.get(shot.id),scene.objects,result.width/result.height)
    }
  }
  return result
}
