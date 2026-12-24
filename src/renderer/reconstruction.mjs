import * as THREE from '../../node_modules/three/build/three.module.js'
import { cameraAt, objectAt, cutsOf, cutAt, replaceTrack, transferMove, setKey, vec, clamp, animateObject, visibleAt, frameTime, editablePose, changePose, sharedProp, updateObjectPose } from './reconstruction-model.mjs'
import { makeStage } from './reconstruction-stage.mjs'
import { renderVideo } from './reconstruction-video.mjs'
import { whiteboxAssets } from '../whitebox-assets.mjs'

// Camera-only clipboard, shared across successive projects in this window.
let copiedMove

const icons = {
  cube:'M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10',
  film:'M3 5h18v14H3zM10 5v14m4-14v14M3 10h7m4 4h7',
  camera:'M3 6h12v12H3zM15 10l6-4v12l-6-4z',
  compare:'M3 5h7v14H3zM14 5h7v14h-7z',
  replay:'M3 4v6h6M4 10a8 8 0 1 1 1 7M10 9l5 3-5 3z',
  focus:'M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5M9 12h6m-3-3v6',
  grid:'M4 4h16v16H4zM4 12h16M12 4v16',
  undo:'M4 10h11a5 5 0 0 1 0 10H9M9 5l-5 5 5 5',
  save:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  close:'M6 6l12 12M6 18 18 6', plus:'M5 12h14M12 5v14',
  prev:'M6 5v14m12-14L8 12l10 7z', next:'M18 5v14M6 5l10 7-10 7z',
  play:'M6 4v16l13-8z', pause:'M8 5v14m8-14v14',
  arrow:'M4 12h16m-6-6 6 6-6 6', tune:'M4 7h5m4 0h7M9 5h4v4H9zM4 17h9m4 0h3m-7-2h4v4h-4z'
}
function icon(key) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${icons[key]}"/></svg>`
}
function button(id, key, label, compact = false) {
  return `<button data-act="${id}" title="${label}" aria-label="${label}">${icon(key)}${compact ? '' : '<span>'+label+'</span>'}</button>`
}
const pad = n => String(n).padStart(2, '0')
const posesAt = (scene,t) => (scene.objects ?? []).map(o => visibleAt(o,t) ? objectAt(o,t) : null)
const clock = t => pad(Math.floor(t / 60)) + ':' + pad(Math.floor(t % 60)) + '.' + pad(Math.floor(t*100 + 1e-6)%100)

function markup(t) {
  const triple = (field, title) => `<div class="rc-triple" data-axis="${field}"><b>${title}</b>${[...'XYZ'].map((axis,i) =>
    `<label>${axis}<input aria-label="${title} ${axis}" data-field="${field}" data-i="${i}" type="number" step="any"></label>`).join('')}</div>`
  return `<header>
    <i>${icon('cube')}</i><strong>${t('白模导演台','Whitebox Director')}</strong>
    <span data-el="title"></span><small data-el="source"></small>
    ${button('undo','undo',t('撤销','Undo'))}
    ${button('export','save',t('导出','Export'))}
    ${button('close','close',t('关闭','Close'),true)}
  </header>
  <div class="rc-work">
    <aside class="rc-list">
      <h3>${icon('film')}${t('分镜','Storyboard')}<small data-el="total"></small></h3>
      <select data-el="scenes" aria-label="${t('场次','Scene')}"></select>
      <nav data-el="cuts"></nav>
    </aside>
    <div class="rc-monitor">
      <div class="rc-bar">
        ${button('list','film',t('分镜','Storyboard'),true)}
        <div class="rc-tabs">
          ${button('director','cube',t('导演视角','Director'))}
          ${button('shot','camera',t('机位回看','Camera'))}
          ${button('compare','compare',t('原片对照','Compare'))}
        </div>
        ${button('replay','replay',t('重播揭示','Replay'))}
        ${button('grid','grid',t('显示视锥和轨迹','Camera guides'),true)}
        ${button('home','focus',t('复位视角','Reset view'),true)}
        ${button('panel','tune',t('编辑','Edit'),true)}
      </div>
      <div class="rc-stage">
        <div class="rc-screen"><canvas data-el="canvas"></canvas></div>
        <video muted playsinline preload="auto" hidden></video>
        <div class="rc-hud"><b data-el="slate"></b><span data-el="lens"></span></div>
        <span data-el="videoLabel">${t('原片','SOURCE')}</span>
        <span data-el="tip"></span>
        <strong data-el="failure" hidden></strong>
      </div>
    </div>
    <aside class="rc-panel">
      <h3>${icon('tune')}${t('编辑','Inspector')}<small data-el="at"></small></h3>
      <div class="rc-fields">
        <label>${t('场名','Scene')}<input type="text" data-el="sceneName" maxlength="120"></label>
        <label>${t('镜名','Shot')}<input type="text" data-el="shotName" maxlength="120"></label>
        <p data-el="description"></p>
      </div>
      <div class="rc-fields">
        <div class="rc-line"><b>${t('编辑对象','Selection')}</b>${button('add','plus',t('添加人偶','Add actor'))}</div>
        <div class="rc-props"><select data-el="asset" aria-label="${t('白模类型','Prop type')}"></select>${button('addProp','plus',t('添加道具','Add prop'))}</div>
        <select data-el="objects" aria-label="${t('编辑对象','Selection')}"></select>
        ${triple('position', t('位置 · 米','Position · m'))}
        <div data-el="cameraTools">
          ${triple('target', t('注视点 · 米','Target · m'))}
          <label data-el="lensField">${t('垂直视角','FOV')} °<input data-field="fov" type="number" min="1" max="175" step="any"></label>
          <label data-el="heightField">${t('正交高度','Ortho height')} m<input data-field="orthoHeight" type="number" min="0.001" step="any"></label>
          ${button('capture','camera',t('用当前视角设机位','Use director view'))}
        </div>
        <div data-el="objectTools">
          <label data-el="poseField" hidden>${t('姿势 · 整条轨迹','Pose · full track')}
            <select data-el="pose">
              <option value="stand">${t('站立','Stand')}</option>
              <option value="sit">${t('坐下','Sit')}</option>
              <option value="walk">${t('行走','Walk')}</option>
              <option value="run">${t('奔跑','Run')}</option>
              <option value="crouch">${t('蹲伏','Crouch')}</option>
              <option value="lie">${t('躺卧','Lie down')}</option>
            </select>
          </label>
          ${triple('size', t('尺寸 · 米','Size · m'))}
          ${triple('rotation', t('旋转 · 度','Rotation · °'))}
          <label>${t('颜色','Color')}<input type="color" data-el="color"></label>
          ${button('frame','focus',t('聚焦所选物体','Frame selection'))}
          ${button('key','plus',t('插入关键帧','Insert keyframe'))}
          ${button('remove','close',t('从本场移除','Remove from scene'))}
        </div>
        <p data-el="note"></p>
      </div>
      <div class="rc-fields" data-el="moves">
        <b>${t('迁移本镜运镜到','Transfer this move to')}</b>
        <select data-el="destination" aria-label="${t('目标镜头','Destination')}"></select>
        ${button('transfer','arrow',t('替换目标运镜','Replace move'))}
        <p>${t('保留目标首帧构图，按镜长缩放时间。','Keep the opening frame and fit the new duration.')}</p>
      </div>
      <div class="rc-fields">
        <b>${t('跨项目迁移','Across projects')}</b>
        ${button('copyMove','camera',t('复制本镜运镜','Copy camera move'))}
        ${button('pasteMove','arrow',t('应用到本镜','Apply to this shot'))}
        <p data-el="clipboard"></p>
      </div>
    </aside>
  </div>
  <footer>
    <div class="rc-transport">
      ${button('prev','prev',t('上一镜','Previous shot'),true)}
      ${button('play','play',t('播放','Play'),true)}
      ${button('next','next',t('下一镜','Next shot'),true)}
      <strong data-el="tc"></strong><small data-el="length"></small>
      <span data-el="current"></span><small data-el="format"></small>
    </div>
    <div class="rc-timeline"><canvas data-el="ruler"></canvas><input data-el="time" type="range" min="0" step="any" aria-label="${t('全片时间','Film time')}"></div>
  </footer>
  <div data-el="toast" role="status" hidden></div>
  <dialog class="rc-export">
    <h3>${t('导出','Export')}${button('cancel','close',t('取消','Cancel'),true)}</h3>
    <section>
      ${button('json','cube',t('保存完整程序 · JSON','Save program · JSON'))}
      ${button('png','camera',t('当前机位画面 · PNG','Camera still · PNG'))}
      ${button('webm','film',t('重渲染本镜 · WebM','Render this shot · WebM'))}
      ${button('film','film',t('重渲染全片 · WebM','Render full film · WebM'))}
    </section>
    <p data-el="settings"></p><progress max="1" hidden></progress>
    <p data-el="exportStatus" role="status"></p>
  </dialog>
  <dialog class="rc-export" data-el="discard">
    <h3>${t('还有未保存的修改','Unsaved changes')}</h3>
    <section>
      ${button('saveExit','cube',t('保存 JSON 并关闭','Save JSON and close'))}
      ${button('stay','camera',t('继续编辑','Keep editing'))}
      ${button('leave','close',t('放弃修改','Discard changes'))}
    </section>
  </dialog>`
}

export function openReconstruction({ program, videoUrl, startTime = 0, videoOffset = 0, tr = (zh => zh), onClose }) {
  const root = document.createElement('dialog')
  root.className = 'rc'
  root.setAttribute('aria-label', tr('白模导演台','Whitebox Director'))
  root.innerHTML = markup(tr)
  const $ = name => root.querySelector(name)
  const el = Object.fromEntries([...root.querySelectorAll('[data-el]')].map(x => [x.dataset.el,x]))
  const act = name => $(`[data-act="${name}"]`)
  const video = $('video'), modal = $('.rc-export'), screen = $('.rc-screen'), viewport = $('.rc-stage')
  const cuts = cutsOf(program)
  const fps = clamp(Number(program?.fps) || 24, 1, 120)
  const aspect = (program?.width > 0 && program.height > 0) ? program.width/program.height : 16/9
  const duration = cuts.at(-1)?.end || 0
  let time = clamp(Number(startTime) || 0, 0, duration)
  let index = cutAt(cuts, time), selected = -1, mode = 'director', guides = true
  let stage, observer, closed = false, raf, timer, playing = false, playStart, introStart, drag, exportJob
  let didChange = false, videoReady = false, lastVisible, lastTip
  const history = []
  let savedProgram = program
  const cut = () => cuts[index]
  const scene = () => program.scenes[cut().s]
  const shot = () => scene().shots[cut().k]
  const object = () => scene().objects?.[selected]
  const active = (id, on) => act(id).setAttribute('aria-pressed', String(on))
  const shotTitle = i => program.scenes[cuts[i].s].shots[cuts[i].k].name || tr('未命名','Untitled')
  const sceneTitle = i => program.scenes[i].name || tr('未命名','Untitled')
  function toast(text) {
    el.toast.textContent = text
    el.toast.hidden = false
    clearTimeout(timer)
    timer = setTimeout(() => { el.toast.hidden = true }, 3200)
  }
  function close() {
    if (closed) return
    closed = true
    exportJob?.abort()
    cancelAnimationFrame(raf)
    clearTimeout(timer)
    observer?.disconnect()
    video.onloadedmetadata = video.onerror = null
    video.pause()
    video.removeAttribute('src')
    video.load()
    stage?.dispose()
    root.close()
    root.remove()
    onClose?.()
  }
  function fail(text) {
    cancelAnimationFrame(raf)
    video.pause()
    el.failure.textContent = text
    el.failure.hidden = false
    for (const child of root.querySelectorAll('button,input,select')) child.disabled = child !== act('close')
  }
  document.body.appendChild(root)
  root.showModal()
  function requestClose() {
    if (program === savedProgram) return close()
    pause()
    el.discard.showModal()
  }
  act('close').onclick = requestClose
  root.oncancel = event => { event.preventDefault(); requestClose() }
  act('stay').onclick = () => el.discard.close()
  act('leave').onclick = close
  act('saveExit').onclick = async () => {
    act('saveExit').disabled = true
    try {
      if (await window.sslab['recon:save']('json', JSON.stringify(program))) close()
    } catch {
      el.discard.close()
      toast(tr('保存失败，请检查机位或保存位置。','Save failed. Check camera poses and destination.'))
    } finally {
      act('saveExit').disabled = false
    }
  }
  el.title.textContent = program?.title ?? ''
  const provenance = program?.provenance
  el.source.textContent = tr(provenance?.label || '', provenance?.labelEn || '') || provenance?.label || provenance?.labelEn || ''
  el.source.title = el.source.textContent
  if (!cuts.length) {
    fail(tr('没有可播放的镜头，请检查程序中的场次和机位。','No playable shots. Check scenes and camera tracks.'))
    return close
  }
  try { stage = makeStage(el.canvas, aspect) }
  catch {
    fail(tr('无法启动 WebGL 2，请检查显卡加速设置。','WebGL 2 unavailable. Check hardware acceleration.'))
    return close
  }

  function updateLabels() {
    const sceneChoices = [], dest = [], rows = []
    let lastScene = -1
    for (const [i,c] of cuts.entries()) {
      if (c.s !== lastScene) {
        lastScene = c.s
        sceneChoices.push(new Option(pad(c.s+1)+'  '+sceneTitle(c.s), i))
      }
      const text = pad(i+1)+'  '+shotTitle(i)
      dest.push(new Option(text,i))
      const button = document.createElement('button')
      button.dataset.cut = i
      button.title = text
      const num = document.createElement('small'), name = document.createElement('b'), stamp = document.createElement('small')
      num.textContent = pad(i+1)
      name.textContent = shotTitle(i)
      stamp.textContent = clock(c.start)+'  ·  '+(c.end-c.start).toFixed(1)+'s'
      button.append(num,name,stamp)
      rows.push(button)
    }
    el.scenes.replaceChildren(...sceneChoices)
    el.destination.replaceChildren(...dest)
    el.cuts.replaceChildren(...rows)
    el.moves.hidden = cuts.length < 2
    updateClipboard()
    el.total.textContent = cuts.length
    el.time.max = duration
    el.length.textContent = '/ '+clock(duration)
    el.format.textContent = `${program.width} × ${program.height}   ${fps} fps`
  }

  function updateCut(scroll = true) {
    const s = cut().s
    el.scenes.value = cuts.findIndex(c => c.s === s)
    el.cuts.querySelector('[aria-current]')?.removeAttribute('aria-current')
    const row = el.cuts.children[index]
    row.setAttribute('aria-current','true')
    if (scroll) row.scrollIntoView({ block:'nearest' })
    for (const opt of el.destination.options) opt.disabled = Number(opt.value) === index
    if (Number(el.destination.value) === index || !el.destination.value) el.destination.value = (index+1) % cuts.length
    el.sceneName.value = scene().name ?? ''
    el.shotName.value = shot().name ?? ''
    const registration = Array.isArray(scene().space?.shots)
      ? scene().space.shots.find(row => row?.shotId === shot().id) : null
    const explanation = registration?.method === 'local'
      ? tr('共同参照物不足，已保留估算机位，可手动校准。','Too few landmarks. Check and adjust this estimated camera.')
      : ''
    el.description.textContent = [shot().description, explanation].filter(Boolean).join(' · ')
    el.current.textContent = sceneTitle(s)+'   /   '+shotTitle(index)
    el.slate.textContent = tr('场 ','SC ')+pad(s+1)+'   /   '+tr('镜 ','SH ')+pad(index+1)
    act('prev').disabled = index === 0
    act('next').disabled = index === cuts.length-1
    act('undo').disabled = !history.length
    lastVisible = null
  }

  function updateFields(c, poses = posesAt(scene(),time)) {
    const items = scene().objects ?? []
    const visible = []
    for (const [i,pose] of poses.entries()) if (pose) visible.push(i)
    const key = visible.join(',')
    if (lastVisible !== key) {
      if (!visible.includes(selected)) selected = -1
      el.objects.replaceChildren(new Option(tr('摄影机','Camera'),-1),
        ...visible.map(i => new Option(items[i].name || items[i].id,i)))
      lastVisible = key
    }
    el.objects.value = selected
    const isCam = selected < 0
    el.cameraTools.hidden = !isCam
    el.lensField.hidden = !!c.orthoHeight
    el.heightField.hidden = !c.orthoHeight
    el.objectTools.hidden = isCam
    const pose = editablePose(object())
    el.poseField.hidden = !pose
    if (pose && el.pose.value !== pose) el.pose.value = pose
    const p = isCam ? c : objectAt(object(), time)
    if (!isCam) {
      p.rotation = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().fromArray(p.rotation),'YXZ')
        .toArray().slice(0,3).map(THREE.MathUtils.radToDeg)
      el.color.value = object().color || '#fafafa'
    }
    const shared = sharedProp(object())
    if (!isCam) {
      const btn = act('key')
      const label = shared ? tr('转为动画并插帧','Animate and insert key') : tr('插入关键帧','Insert keyframe')
      if (btn.title !== label) {
        btn.querySelector('span').textContent = btn.title = label
        btn.setAttribute('aria-label', label)
      }
    }
    const count = scene().shots.length
    const note = isCam ? tr('修改只影响当前镜头的机位。','Edits affect this shot’s camera only.')
      : shared ? tr('全场共享 · 修改布景会同步到本场 '+count+' 个镜头。','Shared set · Edits apply across all '+count+' shots in this scene.')
      : tr('移动、旋转或缩放会在当前时间自动插帧。颜色应用于全场。','Transforms set a keyframe here. Color applies to the whole scene.')
    if (el.note.textContent !== note) el.note.textContent = note
    for (const input of root.querySelectorAll('[data-field]')) {
      const field = input.dataset.field
      if (input === document.activeElement || p[field] == null) continue
      const raw = typeof p[field] === 'number' ? p[field] : p[field][Number(input.dataset.i)]
      const value = String(+raw.toFixed(3))
      if (value !== input.value) input.value = value
    }
  }

  function ruler() {
    const bar = el.ruler
    const w = Math.round(bar.clientWidth*2), h = Math.round(bar.clientHeight*2)
    if (w !== bar.width || h !== bar.height) { bar.width = w; bar.height = h }
    const ctx = bar.getContext('2d')
    ctx.clearRect(0,0,w,h)
    const x = t => (w-10)*t/duration+5
    const step = Math.max(1, Math.ceil(duration*135/Math.max(1,w)))
    ctx.font = '20px monospace'
    ctx.fillStyle = '#77808a'
    for (let t=0; t<duration; t+=step) {
      ctx.fillText(clock(t).slice(0,5),x(t)+2,21)
      ctx.fillRect(x(t),25,2,6)
    }
    for (const [i,c] of cuts.entries()) {
      const len = x(c.end)-x(c.start)
      ctx.fillStyle = i === index ? '#ff6946' : c.s%2 ? '#a8bbcd' : '#c9d4df'
      ctx.beginPath()
      ctx.roundRect(x(c.start),36,Math.max(1,len-3),h-40,6)
      ctx.fill()
      if (len > 62) {
        ctx.fillStyle = i === index ? '#fff' : '#324253'
        ctx.fillText(pad(i+1),x(c.start)+10,h-15)
      }
    }
    ctx.fillStyle = '#293445'
    ctx.fillRect(x(time)-2,0,4,h)
    ctx.fillRect(x(time)-5,0,10,9)
  }
  function resize() {
    const w = Math.max(1,screen.clientWidth), h = Math.max(1,screen.clientHeight)
    const ratio = mode === 'director' ? w/h : aspect
    const cw = Math.min(w,h*ratio), ch = cw/ratio
    const pixel = Math.min(window.devicePixelRatio, 1.75, 1920/Math.max(cw,ch))
    const width = Math.max(1,Math.round(cw*pixel)), height = Math.max(1,Math.round(ch*pixel))
    if (el.canvas.width !== width || el.canvas.height !== height) stage.resize(width,height)
    el.canvas.style.width = cw+'px'
    el.canvas.style.height = ch+'px'
  }
  function syncVideo(force = false) {
    if (!videoReady) return
    const desired = clamp(time + videoOffset, 0, video.duration || Infinity)
    if ((force || !video.seeking) && Math.abs(desired-video.currentTime) > (playing && !force ? .14 : .012)) video.currentTime = desired
  }
  function refresh() {
    if (closed || exportJob || !el.failure.hidden) return
    cancelAnimationFrame(raf)
    const now = performance.now()
    if (playing) {
      const next = Math.min(duration, (now-playStart)/1000)
      if (next >= duration) pause()
      setTime(next)
      syncVideo()
    }
    const intro = introStart == null ? 1 : clamp((now-introStart)/3200,0,1)
    if (intro === 1) introStart = null
    const director = mode === 'director'
    viewport.dataset.mode = mode
    viewport.classList.toggle('rc-intro',intro < .35)
    video.style.opacity = String(!videoReady ? 0 : intro < .35 ? 1-THREE.MathUtils.smoothstep(intro,.11,.35)
      : THREE.MathUtils.smoothstep(intro,.5,.78))
    el.videoLabel.hidden = !videoReady || intro < .75
    const tip = intro < .35 ? tr('01   原始机位','01   Original framing') :
      intro < .72 ? tr('02   视锥与运镜轨迹','02   Lens and camera path') :
      director ? tr('拖动环绕  ·  右键平移  ·  滚轮缩放  ·  点选物体','Drag to orbit  ·  Right drag to pan  ·  Scroll to zoom  ·  Click to select')
        : tr('空格播放  ·  左右键逐帧','Space to play  ·  Arrow keys to step')
    if (tip !== lastTip) el.tip.textContent = lastTip = tip
    const c = cameraAt(shot(), time)
    el.lens.textContent = c.orthoHeight ? tr('正交 ','Ortho ')+c.orthoHeight.toFixed(2)+' m' : 'FOV '+c.fov.toFixed(1)+'°'
    el.time.value = time
    el.tc.textContent = el.at.textContent = clock(time)
    const poses = posesAt(scene(),time)
    updateFields(c,poses)
    resize()
    stage.draw(scene(),shot(),time,poses,{ director,intro,selected,guides,preserve:didChange })
    didChange = false
    ruler()
    if (playing || intro < 1) raf = requestAnimationFrame(refresh)
  }
  function pause() {
    if (!playing) return
    playing = false
    video.pause()
    act('play').innerHTML = icon('play')
    act('play').title = tr('播放','Play')
    act('play').setAttribute('aria-label',act('play').title)
  }
  function setTime(t) {
    time = clamp(t,0,duration)
    const next = cutAt(cuts,time)
    if (next !== index) {
      if (cuts[next].s !== cut().s || !sharedProp(object())) selected = -1
      else didChange = true
      index = next
      updateCut()
    }
  }
  function seek(t) {
    pause()
    introStart = null
    setTime(t)
    syncVideo(true)
    refresh()
  }
  function togglePlay() {
    introStart = null
    if (playing) return seek(time)
    if (time >= duration) setTime(0)
    playStart = performance.now()-time*1000
    playing = true
    syncVideo(true)
    if (videoReady) video.play().catch(() => {})
    act('play').innerHTML = icon('pause')
    act('play').title = tr('暂停','Pause')
    act('play').setAttribute('aria-label',act('play').title)
    refresh()
  }
  function switchMode(value) {
    introStart = null
    mode = value
    for (const id of ['director','shot','compare']) active(id,mode === id)
    act('grid').disabled = mode !== 'director'
    act('capture').disabled = mode !== 'director'
    refresh()
  }
  function replay() {
    pause()
    switchMode('director')
    stage.home()
    syncVideo(true)
    introStart = performance.now()
    refresh()
  }
  function change(next, newSelection = selected, jump = index, labels = false) {
    pause()
    introStart = null
    history.push({ program,index,selected,time })
    if (history.length > 60) history.shift()
    program = next
    selected = newSelection
    didChange = jump === index
    if (jump !== index) { index = jump; time = cut().start; syncVideo(true) }
    if (labels) updateLabels()
    updateCut(!didChange)
    refresh()
  }
  function writeCamera(c) {
    const p = { ...cameraAt(shot(),time), ...c, t:time }
    const dir = vec(p.target).sub(vec(p.position))
    if (dir.length() < .001 || dir.normalize().cross(vec(p.up)).length() < 1e-6) {
      toast(tr('请检查机位、注视点和向上方向。','Check the camera, target and up direction.'))
      return refresh()
    }
    change(replaceTrack(program,cut().s,'shots',cut().k,{ ...shot(), camera:setKey(shot().camera,p) }))
  }
  function editField(input) {
    const field = input.dataset.field
    const i = Number(input.dataset.i)
    const value = input.valueAsNumber
    if (!Number.isFinite(value) || Math.abs(value) > 1e6 || (field === 'size' && value <= 0)
      || (field === 'orthoHeight' && value < .001) || (field === 'fov' && (value < 1 || value > 175))) {
      toast(tr('请输入有效数值，尺寸需为正，视角为 1–175°。','Use positive sizes and a 1–175° field of view.'))
      return refresh()
    }
    const p = selected < 0 ? cameraAt(shot(),time) : objectAt(object(),time)
    if (field === 'fov' || field === 'orthoHeight') p[field] = value
    else if (field === 'rotation') {
      const angles = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().fromArray(p.rotation),'YXZ')
      angles[['x','y','z'][i]] = THREE.MathUtils.degToRad(value)
      p.rotation = new THREE.Quaternion().setFromEuler(angles).toArray()
    } else {
      p[field] = p[field].slice()
      p[field][i] = value
    }
    if (selected < 0) return writeCamera(p)
    writePose(p)
  }

  function writePose(p, animate = false) {
    const updated = (animate ? animateObject : updateObjectPose)(object(),scene().shots[0].start,time,p)
    change(replaceTrack(program,cut().s,'objects',selected,updated))
  }
  act('key').onclick = () => {
    writePose(objectAt(object(),time),true)
    toast(tr('已插入关键帧','Keyframe inserted')+' · '+clock(time))
  }
  const assetTitle = a => tr(a.name, a.id[0].toUpperCase()+a.id.slice(1))
  for (const a of whiteboxAssets) if (a.kind !== 'person') el.asset.add(new Option(assetTitle(a), a.id))
  act('add').onclick = () => addObject(whiteboxAssets.find(a => a.kind === 'person'))
  act('addProp').onclick = () => addObject(whiteboxAssets.find(a => a.id === el.asset.value))
  act('remove').onclick = () => {
    if (selected < 0) return
    const scenes = program.scenes.slice()
    scenes[cut().s] = { ...scene(), objects:scene().objects.filter((_,i) => i !== selected) }
    change({ ...program, scenes }, -1)
    toast(tr('已从本场移除，可撤销。','Removed from this scene. Undo is available.'))
  }
  function addObject(asset) {
    const items = scene().objects ?? []
    if (items.length >= 4096) return toast(tr('本场已达物体上限。','Scene object limit reached.'))
    const c = cameraAt(shot(),time)
    const position = vec(c.target)
    const people = items.filter(o => o.kind === 'person')
    const floor = items.filter(o => o.kind === 'plane').map(o => objectAt(o,time)).find(p => p.visible)
    const nearby = people.map(o => objectAt(o,time)).find(p => p.visible)
    position.y = asset.size[1]/2 + (floor ? floor.position[1]+floor.size[1]/2 : nearby ? nearby.position[1]-nearby.size[1]/2 : 0)
    const side = vec(c.target).sub(vec(c.position)).cross(new THREE.Vector3(0,1,0)).normalize()
    for (let k=0; k<=people.length; k++) {
      if (people.every(o => {
        const p = objectAt(o,time)
        return !p.visible || Math.hypot(position.x-p.position[0],position.z-p.position[2]) > .55
      })) break
      position.addScaledVector(side,.68)
    }
    const yaw = Math.atan2(c.position[0]-position.x,c.position[2]-position.z)
    const added = {
      id:asset.id+'-'+crypto.randomUUID(), kind:asset.kind,
      ...(asset.kind === 'person' ? {} : { shared:true }),
      name:assetTitle(asset)+' '+(items.filter(o => o.kind === asset.kind).length+1),
      size:asset.size.slice(), position:position.toArray(), color:'#f6f4ee',
      rotation:new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),yaw).toArray()
    }
    change(replaceTrack(program,cut().s,'objects',items.length,added),items.length)
  }
  act('undo').onclick = () => {
    if (!history.length) return
    pause()
    introStart = null
    const prev = history.pop()
    didChange = index === prev.index
    ;({ program,index,selected,time } = prev)
    updateLabels()
    updateCut()
    syncVideo(true)
    refresh()
  }
  for (const input of [el.sceneName,el.shotName]) {
    input.onfocus = () => { pause(); introStart = null }
    input.onkeydown = event => { if (event.key === 'Enter' && !event.isComposing) input.blur() }
  }
  for (const name of ['sceneName','shotName']) el[name].onchange = () => {
    const value = el[name].value.trim()
    if (!value) return updateCut(false)
    if (name === 'sceneName') {
      const scenes = program.scenes.slice()
      scenes[cut().s] = { ...scene(),name:value }
      change({ ...program,scenes },selected,index,true)
    } else change(replaceTrack(program,cut().s,'shots',cut().k,{...shot(),name:value}),selected,index,true)
  }
  for (const input of root.querySelectorAll('[data-field]')) {
    input.onfocus = () => { pause(); introStart = null }
    input.onchange = () => editField(input)
    input.onblur = () => updateFields(cameraAt(shot(),time))
    input.onkeydown = event => { if (event.key === 'Enter') input.blur() }
  }
  el.color.onchange = () => change(replaceTrack(program,cut().s,'objects',selected,{...object(),color:el.color.value}))
  el.pose.onfocus = () => { pause(); introStart = null }
  el.pose.onchange = () => {
    const next = changePose(object(),el.pose.value)
    if (next !== object()) change(replaceTrack(program,cut().s,'objects',selected,next))
  }
  el.objects.onchange = () => { selected = Number(el.objects.value); seek(time) }
  act('capture').onclick = () => {
    if (introStart != null) seek(time)
    const view = stage.camera()
    // Blender binds one projection type to a shot. Match the current view at
    // its focus plane when posing an orthographic camera from the director.
    if (cameraAt(shot(),time).orthoHeight) {
      const depth = vec(view.position).distanceTo(vec(view.target))
      view.orthoHeight = 2 * depth * Math.tan(THREE.MathUtils.degToRad(view.fov / 2))
    }
    writeCamera({...view, gateOffset:undefined})
    switchMode('shot')
  }
  function updateClipboard() {
    act('pasteMove').disabled = !copiedMove
    el.clipboard.textContent = copiedMove?.name ?? tr('复制后可在其他场景或视频中应用。','Copy a move to use in another scene or video.')
  }
  act('copyMove').onclick = () => {
    const {start, end, camera} = shot()
    copiedMove = { start, end, camera:structuredClone(camera), name:program.title+' · '+shotTitle(index) }
    updateClipboard()
    toast(tr('已复制运镜，打开另一个项目后仍可应用。','Move copied. Open another project to reuse it.'))
  }
  act('pasteMove').onclick = () => {
    if (!copiedMove) return
    change(replaceTrack(program,cut().s,'shots',cut().k,{...shot(),camera:transferMove(copiedMove,shot())}),-1)
    toast(tr('已应用运镜，可撤销。','Move applied. Undo is available.'))
  }
  act('transfer').onclick = () => {
    const dest = Number(el.destination.value), c = cuts[dest]
    if (!c || dest === index) return
    const item = program.scenes[c.s].shots[c.k]
    change(replaceTrack(program,c.s,'shots',c.k,{...item,camera:transferMove(shot(),item)}),-1,dest)
    toast(tr('运镜已迁移，可撤销。','Camera move replaced. Undo is available.'))
  }
  act('frame').onclick = () => { switchMode('director'); stage.frame(selected); refresh() }
  act('home').onclick = () => { stage.home(); switchMode('director') }
  act('grid').onclick = () => { guides = !guides; active('grid',guides); refresh() }
  active('grid',guides)
  for (const id of ['director','shot','compare']) act(id).onclick = () => switchMode(id)
  for (const id of ['list','panel']) act(id).onclick = () => {
    const item = $('.rc-'+id)
    const show = getComputedStyle(item).display === 'none'
    item.classList.toggle('expanded',show)
    item.classList.toggle('folded',!show)
    if (show && window.innerWidth < 850) $('.rc-'+(id === 'list' ? 'panel':'list')).classList.remove('expanded')
  }
  act('replay').onclick = replay
  act('play').onclick = togglePlay
  act('prev').onclick = () => seek(cuts[Math.max(0,index-1)].start)
  act('next').onclick = () => seek(cuts[Math.min(cuts.length-1,index+1)].start)
  el.cuts.onclick = event => {
    const row = event.target.closest('[data-cut]')
    if (row) seek(cuts[Number(row.dataset.cut)].start)
  }
  el.scenes.onchange = () => seek(cuts[Number(el.scenes.value)].start)
  el.time.oninput = () => seek(el.time.valueAsNumber)
  root.onkeydown = event => {
    if (modal.open || el.discard.open || event.isComposing || (!el.failure.hidden) || (event.target !== el.time && /INPUT|SELECT/.test(event.target.tagName))) return
    if (event.code === 'Space') { event.preventDefault(); togglePlay() }
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault()
      seek(frameTime((Math.round(time*fps)+(event.key === 'ArrowRight' ? 1:-1))/fps))
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault()
      act('undo').click()
    }
  }

  const canvas = el.canvas
  canvas.oncontextmenu = event => event.preventDefault()
  canvas.onpointerdown = event => {
    if (mode !== 'director') return
    introStart = null
    canvas.setPointerCapture(event.pointerId)
    drag = { x:event.clientX,y:event.clientY,pan:event.button !== 0 || event.shiftKey,moved:false }
    refresh()
  }
  canvas.onpointermove = event => {
    if (!drag) return
    const dx = event.clientX-drag.x, dy = event.clientY-drag.y
    if (!drag.moved && Math.hypot(dx,dy)<3) return
    stage.orbit(dx,dy,drag.pan)
    drag = { ...drag,x:event.clientX,y:event.clientY,moved:true }
    refresh()
  }
  canvas.onpointerup = event => {
    if (drag && !drag.moved && !drag.pan) {
      selected = stage.pick(event.offsetX/canvas.clientWidth*2-1,1-event.offsetY/canvas.clientHeight*2)
      seek(time)
    }
    drag = null
  }
  canvas.onlostpointercapture = () => { drag = null }
  canvas.onwheel = event => {
    if (mode !== 'director') return
    event.preventDefault()
    introStart = null
    stage.zoom(event.deltaY)
    refresh()
  }

  const scale = Math.min(1,1280/Math.max(program.width || 1280,program.height || 720))
  const w = Math.max(2,2*Math.round((program.width || 1280)*scale/2))
  const h = Math.max(2,2*Math.round((program.height || 720)*scale/2))
  const progress = $('progress')
  act('export').onclick = () => {
    seek(time)
    modal.showModal()
    el.settings.textContent = tr('原机位白模画面，无声','Silent camera render')+' · '+w+' × '+h+' · '+fps+' fps'
    el.exportStatus.textContent = ''
    for (const id of ['webm','film']) act(id).disabled = !window.VideoEncoder
    if (!window.VideoEncoder) el.exportStatus.textContent = tr('此环境缺少视频编码器。','Video encoder unavailable.')
  }
  function stopExport() {
    if (exportJob) exportJob.abort()
    else modal.close()
  }
  modal.oncancel = event => { event.preventDefault(); event.stopPropagation(); stopExport() }
  act('cancel').onclick = stopExport
  for (const id of ['json','png','webm','film']) act(id).onclick = async () => {
    if (exportJob) return
    exportJob = new AbortController()
    const { signal } = exportJob
    const kind = id === 'film' ? 'webm' : id
    const status = text => { el.exportStatus.textContent = text }
    const section = $('.rc-export section')
    section.inert = true
    progress.value = 0
    progress.hidden = kind !== 'webm'
    status(tr('正在准备…','Preparing…'))
    try {
      const start = id === 'film' ? 0 : cut().start
      const length = id === 'film' ? duration : cut().end-cut().start
      const draw = t => {
        const at = frameTime(start+t)
        const c = cuts[cutAt(cuts,at)]
        const sc = program.scenes[c.s]
        stage.draw(sc,sc.shots[c.k],at,posesAt(sc,at),{ preserve:true })
      }
      let data
      if (kind === 'json') data = JSON.stringify(program)
      else {
        stage.resize(w,h)
        if (kind === 'png') {
          draw(time-start)
          const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/png'))
          data = new Uint8Array(await blob.arrayBuffer())
        } else {
          data = await renderVideo(canvas,fps,length,draw,fraction => {
            progress.value = fraction
            status(tr('渲染中 ','Rendering ')+Math.floor(fraction*100)+'%')
          },signal)
        }
      }
      signal.throwIfAborted()
      progress.value = 1
      status(tr('正在保存…','Saving…'))
      act('cancel').disabled = true
      const saved = await window.sslab['recon:save'](kind,data)
      if (saved) {
        if (kind === 'json') savedProgram = program
        modal.close()
        toast(tr('已保存 ','Saved ')+kind.toUpperCase())
      } else status(tr('未保存。','Not saved.'))
    } catch {
      status(signal.aborted ? tr('已取消。','Cancelled.') :
        tr('导出失败，请检查编码支持或保存位置。','Export failed. Check codec support or save location.'))
    } finally {
      exportJob = null
      progress.hidden = true
      section.inert = false
      act('cancel').disabled = false
      didChange = true
      refresh()
    }
  }

  function sourceFailed() {
    video.hidden = true
    videoReady = false
    act('compare').hidden = true
    if (mode === 'compare') switchMode('shot')
    toast(tr('原片无法播放，可继续编辑白模。','Source unavailable. Whitebox editing is still available.'))
    refresh()
  }
  act('compare').hidden = !videoUrl
  if (videoUrl) {
    video.onloadedmetadata = () => {
      videoReady = true
      syncVideo(true)
      if (playing) video.play().catch(() => {})
      refresh()
    }
    video.onerror = sourceFailed
    video.hidden = false
    video.src = videoUrl
  }
  el.canvas.addEventListener('webglcontextlost',() => {
    if (closed) return
    exportJob?.abort()
    if (modal.open) modal.close()
    fail(tr('图形上下文已丢失，请重新打开导演台。','Graphics context lost. Reopen the director.'))
  })
  updateLabels()
  updateCut()
  observer = new ResizeObserver(refresh)
  observer.observe(screen)
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) switchMode('director')
  else replay()
  return close
}
