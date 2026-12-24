import { installMovie } from './movie.mjs'
import { installAppearance } from './appearance.mjs'
import { setAtelierNight } from './atelier.mjs'
import { optics } from './optics.mjs'
import { livingPoster, quiet } from './living.mjs'
import { createStage } from './stage.mjs'
import { validateProgram } from '../src/main/reconstruction/validate.mjs'
import { connectProjects } from './ios-projects.mjs'
import { configureVision, iphoneVision } from './ios-vision.mjs'
import { openConnection } from './companion.mjs'
import { compilePlan, moves } from './story.mjs'
import { createStoryScreen, readStory } from './story-screen.mjs'
const iphone=typeof __IPHONE_EDITOR__!=='undefined' && __IPHONE_EDITOR__
const hasReplay = typeof __ROOM_REPLAY__ !== 'undefined' && __ROOM_REPLAY__
import { cameraAt, cutsOf, cutAt, clamp, objectAt } from '../src/renderer/reconstruction-model.mjs'

const $ = id=>document.getElementById(id)
const nativeVision=iphone ? globalThis.webkit?.messageHandlers?.studioVision : null
const visionEnabled=iphone ? !!nativeVision : document.querySelector('meta[name=scene-vision]')?.content==='enabled'
const paths = {
  xAdd:'M6 4h12q3 0 3 3v10q0 3-3 3H6q-3 0-3-3V7q0-3 3-3ZM8 12h8m-4-4v8',
  xCompare:'M5 5h14q3 0 3 3v8q0 3-3 3H5q-3 0-3-3V8q0-3 3-3ZM12 3v18m3-13v8m3-8v8',
  xGuides:'M8 4H5q-2 0-2 2v3m13-5h3q2 0 2 2v3M3 15v3q0 2 2 2h3m8 0h3q2 0 2-2v-3M8 12a4 4 0 1 0 8 0 4 4 0 1 0-8 0Z',
  xSliders:'M3 6h3m4 0h11M3 12h11m4 0h3M3 18h4m4 0h10M6 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0m8 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0m-7 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  xReplay:'M12 2 8 6l4 4M8 6h5a7.5 7.5 0 1 1-8 7',
  xSwap:'M3 8h17l-4-4m5 12H4l4 4',
  xExport:'M4 10v8q0 3 3 3h10q3 0 3-3v-8M12 15V2m-4 4 4-4 4 4',
  xImport:'M4 13v5q0 3 3 3h10q3 0 3-3v-5M12 2v13m-4-4 4 4 4-4',
  xFolder:'M3 7q0-3 3-3h4l2.5 3H18q3 0 3 3v7q0 3-3 3H6q-3 0-3-3ZM3 10h18',
  xPrivacy:'M12 2 4 5v6q0 7 8 11 8-4 8-11V5ZM8.5 12l2.5 2.5 5-5',
  xLeft:'M20 12H4m7-7-7 7 7 7',xRight:'M4 12h16m-7-7 7 7-7 7',
  xDown:'M12 4v16m-7-7 7 7 7-7',xUp:'M12 20V4m-7 7 7-7 7 7',
  xTurnLeft:'M3 4v6h6M3 10a9 9 0 1 1 2 8',xTurnRight:'M21 4v6h-6m6 0a9 9 0 1 0-2 8',
  xMinus:'M4 12h16',
  list:'M3 6l2 2 3-4m3 2h10M3 13l2 2 3-4m3 2h10M3 20l2 2 3-4m3 2h10',
  sun:'M7 12a5 5 0 1 0 10 0 5 5 0 1 0-10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  album:'M7 3h14v14H7zM3 7v14h14M7 14l5-5 4 4 2-2 3 3M16 7h.2',
  heart:'M12 21 4 13C-2 6 7 0 12 7c5-7 14-1 8 6Z',
  share:'M3 18v-2Q3 8 13 8V3l9 9-9 8v-5q-7-2-10 3Z',
  smile:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M8 14q4 5 8 0M9 9v1m6-1v1',
  video:'M3 6h18v15H3zM12 17V9m-3 3 3-3 3 3M6 3h12',
  check:'M5 12l5 5 9-10',back:'M14 5l-7 7 7 7',
  save:'M4 3h13l4 4v14H4zM8 3v6h8V3M8 21v-7h9v7',
  spark:'M10 4q0 9 8 9-8 0-8 9 0-9-8-9 8 0 8-9ZM19 2v6m-3-3h6',
  space:'M12 2 22 7.5 12 13 2 7.5Z M2 8v9l10 5 10-5V8 M12 13v9 M7 5l10 5.5v4',
  plus:'M12 4v16M4 12h16',more:'M4 12h.5m7.25 0h.5m7.25 0h.5',
  cube:'M3 7l9-5 9 5v10l-9 5-9-5Z M3 7l9 5 9-5 M12 12v10',
  layers:'M2 7l10-5 10 5-10 5Z M2 12l10 5 10-5 M2 17l10 5 10-5',
  home:'M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5 M8 12h8m-4-4v8',
  hand:'M7 13V5a1.5 1.5 0 0 1 3 0v6-8a1.5 1.5 0 0 1 3 0v8-6a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v7q0 7-6 7-4 0-6-3l-4-6q0-3 4 0Z',
  camera:'M3 6h12v12H3z M15 10l6-4v12l-6-4Z',
  play:'M6 3l14 9-14 9z',pause:'M6 4h4v16H6z M14 4h4v16h-4z',
  undo:'M8 4 3 9l5 5 M3 9h12a6 6 0 0 1 0 12h-3',
  up:'M6 15l6-6 6 6',close:'M5 5l14 14M5 19 19 5'
}
function icon(node,name) {
  if (optics(node,name))return
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg')
  svg.setAttribute('viewBox','0 0 24 24')
  svg.setAttribute('aria-hidden','true')
  const path = document.createElementNS(svg.namespaceURI,'path')
  path.setAttribute('d',paths[name])
  svg.append(path)
  node.querySelector('svg')?.remove()
  node.prepend(svg)
}
document.querySelectorAll('[data-icon]').forEach(node=>icon(node,node.dataset.icon))
function element(tag,text,parent) {
  const node=document.createElement(tag)
  node.textContent=text
  parent.append(node)
  return node
}
const pad=n=>String(n).padStart(2,'0')
const clock=t=>pad(Math.floor(t/60))+':'+pad(Math.floor(t%60))+'.'+Math.floor(t*10%10)
const world=$('world'), video=$('source'), strip=$('strip'), sheet=$('sheet'), panel=$('panel')
let draft, sample=false, trial, beforeDemo
let stage, program, cuts, index, aspect, time, mode='orbit', show=true, selected=-1, playing=false
let controller, videoURL, toastTimer, previous, openPanel, dirty=false, thumbFrame, playFrame
const changes=[], pins=new Map(), pending=new Set()
const adjusted=new WeakSet()
const scene=()=>program.scenes[cuts[index].s]
const shot=()=>scene().shots[cuts[index].k]
const director=()=>mode==='orbit'
function toast(text) {
  $('toast').textContent=text
  $('toast').hidden=false
  clearTimeout(toastTimer)
  toastTimer=setTimeout(()=>$('toast').hidden=true,3800)
}

function check(p) {
  if (!Array.isArray(p?.scenes) || p.scenes.length > 10000 ||
      !p.scenes.every(s=>s?.objects?.length<=4096 && s.shots?.length<=10000) ||
      !validateProgram(p).ok) throw new Error('需要有效的 v1 场景 JSON 文件')
}

let dissolve
function flyIn() {
  if(!program || !director() || trial || quiet.matches || shot().camera[0]?.orthoHeight || scene().objects.length>750)return
  const start=performance.now()
  const tick=now=>{
    const p=clamp((now-start)/1250,0,1)
    dissolve=null
    draw(p*p*(3-2*p))
    if(p<1)dissolve=requestAnimationFrame(tick)
  }
  draw(0)
  dissolve=requestAnimationFrame(tick)
}
function draw(travel=1) {
  if(dissolve!=null){ cancelAnimationFrame(dissolve); dissolve=null }
  if (!program || $('editor').hidden) return
  const item=shot()
  const lens=trial && !trial.original ? trial.tracks.get(item)?.lens ?? item : item
  const labels=stage.draw(scene(),lens,time,aspect,director(),show,selected,travel)
  const w=world.clientWidth, h=world.clientHeight
  const occupied=[]
  labels.sort((a,b)=>Number(b.s===shot())-Number(a.s===shot()))
  for (const pin of pins.values()) pin.hidden=true
  for (const {s,point} of labels) {
    if (Math.max(Math.abs(point.x),Math.abs(point.y),Math.abs(point.z))>1) continue
    let pin=pins.get(s)
    if (!pin) {
      const k=scene().shots.indexOf(s)
      pin=element('button',pad(k+1),$('pins'))
      pin.ariaLabel='机位 '+(k+1)+' '+s.name
      icon(pin,'camera')
      pin.onclick=()=>seek(s.start)
      pins.set(s,pin)
    }
    const x=clamp((point.x+1)*w/2,31,w-31)
    const y=clamp((1-point.y)*h/2+30,22,h-23)
    const target=[y,y+46,y-46,y+92,y-92].find(v=>{
      if (v<22||v>h-22) return false
      if (v<86) return false
      if (v>h-132 && x>w-104) return false
      return !occupied.some(([a,b])=>Math.abs(x-a)<56&&Math.abs(v-b)<45)
    })
    if (target===undefined) continue
    occupied.push([x,target])
    pin.hidden=false
    pin.setAttribute('aria-pressed',s===shot())
    pin.style.transform='translate('+Math.round(x-26)+'px,'+Math.round(target-22)+'px)'
  }
}
function layout() {
  if (!program || $('editor').hidden) return
  const compare=mode==='compare'
  video.hidden=!compare
  $('stage').className=mode
  for (const id of ['orbit','lens','compare']) $(id).setAttribute('aria-pressed',mode===id)
  const r=$('screens').getBoundingClientRect()
  const row=r.width/r.height>aspect
  $('screens').style.flexDirection=row?'row':'column'
  const width=r.width/(compare&&row?2:1), height=r.height/(compare&&!row?2:1)
  const w=director()?width:Math.min(width,height*aspect)
  world.style.width=w+'px'
  world.style.height=(director()?height:w/aspect)+'px'
  video.style.width=world.style.width
  video.style.height=world.style.height
  if (compare) {
    for (const [id,target] of [['modelTag',world],['videoTag',video]]) {
      $(id).style.left=target.offsetLeft+6+'px'
      $(id).style.top=target.offsetTop+6+'px'
    }
  }
  draw()
}
function setMode(id) {
  mode=id
  close()
  layout()
  syncVideo()
}
function thumbs() {
  if (thumbFrame || !pending.size || playing || $('editor').hidden || trial) return
  thumbFrame=requestAnimationFrame(()=>{
    thumbFrame=0
    if (playing || !pending.size || $('editor').hidden || trial) return
    const thumb=pending.values().next().value
    pending.delete(thumb)
    const {s,k}=cuts[thumb.dataset.index], sc=program.scenes[s]
    stage.thumbnail(sc,sc.shots[k],aspect,thumb)
    draw()
    thumbs()
  })
}
const observer=new IntersectionObserver(entries=>{
  for (const {target,isIntersecting} of entries) {
    if (!target.isConnected) continue
    if (isIntersecting && target.dataset.stale) {
      delete target.dataset.stale
      pending.add(target)
    }
  }
  thumbs()
},{root:strip})
function refresh(sc,changedShot) {
  for (const thumb of strip.querySelectorAll('canvas')) {
    const cut=cuts[thumb.dataset.index]
    if (program.scenes[cut.s]!==sc || (changedShot && sc.shots[cut.k]!==changedShot)) continue
    thumb.dataset.stale='1'
    observer.unobserve(thumb)
    observer.observe(thumb)
  }
}
function timeline() {
  observer.disconnect()
  pending.clear()
  strip.replaceChildren()
  $('ticks').replaceChildren()
  $('seek').max=program.duration
  $('duration').textContent=clock(program.duration)
  cuts.forEach(({s,k,start,end},i)=>{
    const item=program.scenes[s].shots[k]
    const card=element('button','',strip)
    card.ariaLabel='第 '+(s+1)+' 场 · 镜头 '+(k+1)+' '+(item.name||'')+'，'+(end-start).toFixed(1)+' 秒'
    const thumb=element('canvas','',card)
    thumb.dataset.index=i
    thumb.dataset.stale='1'
    observer.observe(thumb)
    element('b',pad(k+1),card)
    element('span',item.name||'镜头 '+(k+1),card)
    element('small',(end-start).toFixed(1)+'s',card)
    card.onclick=()=>seek(start)
    if (i) element('i','',$('ticks')).style.left=start/program.duration*100+'%'
  })
}
function update(t) {
  time=clamp(t,0,program.duration)
  if (trial) {
    const {start,end}=trial.item
    $('takeProgress').style.transform='scaleX('+clamp((time-start)/(end-start),0,1)+')'
  }
  const next=cutAt(cuts,time)
  if (trial?.move==='整片' && (index!==next || time===0)) {
    const {s,k}=cuts[next], item=program.scenes[s].shots[k]
    const step=program.story.steps.find(step=>step.shotId===item.id)
    $('takeName').textContent=(sample?'示例 · ':'')+pad(next+1)+' '+(step?.title||item.name)
    $('takeState').textContent=!trial.original&&step?'预演 · '+moves[step.move]:'原机位'
  }
  if (next!==index) {
    if (cuts[index]?.s!==cuts[next].s) {
      close()
      pins.clear()
      $('pins').replaceChildren()
      stage.home(program.scenes[cuts[next].s])
    }
    strip.children[index]?.removeAttribute('aria-current')
    index=next
    const card=strip.children[index]
    card.setAttribute('aria-current','true')
    card.scrollIntoView({inline:'nearest',block:'nearest'})
    const sc=scene()
    $('sceneNumber').textContent='场 '+pad(cuts[index].s+1)
    $('sceneName').textContent=sc.name||program.title
    $('inventory').ariaLabel='查看场内物件，'+$('sceneName').textContent+'，'+sc.shots.length+' 个机位，'+sc.objects.length+' 件物件'
    $('shotNumber').textContent=pad(cuts[index].k+1)
    $('shotName').textContent=shot().name||'当前机位'
    $('details').ariaLabel='校准机位 '+$('shotNumber').textContent+' '+$('shotName').textContent
  }
  $('seek').value=time
  $('seek').style.setProperty('--done',time/program.duration*100+'%')
  $('time').textContent=clock(time)
  $('seek').setAttribute('aria-valuetext',$('time').textContent+' / '+$('duration').textContent)
  draw()
}
function syncVideo() {
  if (!videoURL) return
  if (video.hidden || !playing) video.pause()
  if (video.hidden) return
  if (Math.abs(video.currentTime-time)>.015) video.currentTime=time
  if (playing) video.play().catch(error=>{
    if (error.name!=='AbortError') { pause(); toast('原视频播放失败') }
  })
}
function pause() {
  playing=false
  cancelAnimationFrame(playFrame)
  video.pause()
  icon($('play'),'play')
  $('play').ariaLabel='播放'
  thumbs()
}
function seek(t) {
  if (!program) return
  pause()
  close()
  update(t)
  syncVideo()
}
function tick(now) {
  if (!playing) return
  const useVideo=videoURL&&!video.hidden&&!video.ended
  const next=useVideo?video.currentTime:time+(now-previous)/1000
  if (trial && next>=trial.item.end) {
    update(Math.max(trial.item.start,trial.item.end-.001))
    pause()
    return
  }
  update(next)
  previous=now
  if (time>=program.duration) pause()
  else playFrame=requestAnimationFrame(tick)
}
$('play').onclick=()=>{
  if (!program) return
  if (playing) return pause()
  close()
  if (time>=program.duration) update(0)
  playing=true
  previous=performance.now()
  icon($('play'),'pause')
  $('play').ariaLabel='暂停'
  syncVideo()
  playFrame=requestAnimationFrame(tick)
}
document.addEventListener('visibilitychange',()=>{ if (document.hidden) pause() })
$('seek').oninput=e=>seek(+e.target.value)
for (const id of ['orbit','lens','compare']) $(id).onclick=()=>program&&setMode(id)
$('home').onclick=()=>{ if (program) { stage.home(scene()); draw() } }
$('guides').onclick=()=>{
  show=!show
  $('guides').setAttribute('aria-pressed',show)
  draw()
}

function close() {
  if (sheet.open) sheet.close()
  sheet.hidden=true
  selected=-1
  openPanel=null
}
function open(type,title) {
  pause()
  if (type==='menu' && sheet.open) close()
  openPanel=type
  sheet.dataset.panel=type
  panel.replaceChildren()
  $('heading').textContent=title
  sheet.hidden=false
  if (!sheet.open) {
    if (type==='menu' || type==='privacy') sheet.showModal()
    else sheet.show()
  } else $('close').focus({preventScroll:true})
  sheet.scrollTop=0
}
function action(text,fn,symbol) {
  const btn=element('button',text,panel)
  if (symbol) icon(btn,symbol)
  btn.onclick=fn
  return btn
}
$('close').onclick=()=>{ close(); draw() }
sheet.oncancel=e=>{ e.preventDefault(); $('close').click() }
sheet.onclick=e=>{
  if (e.target!==sheet) return
  const r=sheet.getBoundingClientRect()
  if (e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) $('close').click()
}
document.addEventListener('keydown',e=>{
  if (e.key==='Escape' && !document.querySelector('dialog[open]:not(#sheet)')) {
    e.preventDefault()
    $(trial?'discard':'close').click()
  }
})
// Use a single rigid transform for the whole track. Translation follows the
// opening camera's horizontal axes, yaw pivots at the opening lens position.
function moveCamera(track,axis,sign) {
  const pivot=track[0].position
  const dx=track[0].target[0]-pivot[0], dz=track[0].target[2]-pivot[2]
  const heading=Math.hypot(dx,dz)>1e-7 ? Math.atan2(dx,-dz) : 0
  const angle=axis===2 ? sign*Math.PI/36 : 0
  const c=Math.cos(angle), s=Math.sin(angle)
  const lateral=axis===0 ? sign*.1 : 0
  const forward=axis===1 ? sign*.1 : 0
  const tx=lateral*Math.cos(heading)+forward*Math.sin(heading)
  const tz=lateral*Math.sin(heading)-forward*Math.cos(heading)
  const turn=([x,y,z])=>[x*c-z*s,y,x*s+z*c]
  function transform([x,y,z]) {
    if (!angle) return [x+tx,y,z+tz]
    const [rx,,rz]=turn([x-pivot[0],y,z-pivot[2]])
    return [rx+pivot[0],y,rz+pivot[2]]
  }
  return track.map(k=>({
    ...k, position:transform(k.position), target:transform(k.target),
    ...(angle && k.up && {up:turn(k.up)})
  }))
}
function remember(change) {
  changes.push({...change,time,sc:scene()})
  dirty=true
  $('undo').disabled=false
}
function cameraPanel() {
  if (!program) return
  const item=shot(), key=cameraAt(item,time)
  open('camera','机位 '+pad(cuts[index].k+1)+(item.name?' · '+item.name:''))
  const meta=scene().space?.shots
  const local=Array.isArray(meta)&&meta.find(k=>k?.shotId===item.id)?.method==='local'
  const note=element('p','',panel)
  note.setAttribute('role','status')
  function status() {
    const calibrated=adjusted.has(item.camera)
    const evidence=(local?'证据不足 · ':'')+(calibrated?'已调整':local?'待校准':'仅本镜')
    note.textContent=evidence+' · '+(key.orthoHeight?'正交':key.fov.toFixed(1)+'° 视野')+' · '+item.camera.length+' 关键帧'
    note.classList.toggle('warning',local&&!calibrated)
  }
  status()
  const controls=element('div','',panel)
  controls.className='axes'
  const axes=[['横移 0.1','向左','向右','xLeft','xRight'],['前后 0.1','向后','向前','xDown','xUp'],['旋转 5°','向左','向右','xTurnLeft','xTurnRight']]
  axes.forEach(([label,less,more,minusIcon,plusIcon],axis)=>{
    const line=element('div','',controls)
    element('span',label,line)
    for (const sign of [-1,1]) {
      const btn=element('button','',line)
      icon(btn,sign<0?minusIcon:plusIcon)
      btn.ariaLabel=label+' '+(sign<0?less:more)
      btn.onclick=()=>{
        remember({item,camera:item.camera})
        item.camera=moveCamera(item.camera,axis,sign)
        adjusted.add(item.camera)
        status()
        revert.disabled=false
        draw()
        refresh(scene(),item)
      }
    }
  })
  const revert=action('撤销',undo,'undo')
  revert.disabled=!changes.length
  action('回放',()=>{ seek(item.start); setMode('lens'); $('play').click() },'play').ariaLabel='从本镜起点回放'
}
$('details').onclick=cameraPanel
function inventory() {
  if (!program) return
  open('items','场内物件 · '+scene().objects.length)
  scene().objects.forEach((o,i)=>{
    const btn=action(o.name||'物件 '+(i+1),()=>inspect(i))
    const visible=objectAt(o,time).visible
    btn.disabled=!visible
    element('small',!visible?'未出镜':o.keys?'动画':o.shared?'全场共享':'静物',btn)
  })
}
$('inventory').onclick=inventory
function inspect(i) {
  if (!director()) setMode('orbit')
  const o=scene().objects[i]
  open('item',o.name||'物件')
  selected=i
  draw()
  const count=o.sourceShots?.length
  element('p',o.keys?'动画轨道 · 只读':(o.shared?'全场共享':'场内静物')+' · 移动会同步到本场所有机位'+(count?' · 来自 '+count+' 镜':''),panel)
  if (!o.keys) {
    const controls=element('div','',panel)
    controls.className='axes'
    ;['左右','高度','前后'].forEach((name,axis)=>{
      const line=element('div','',controls)
      const value=element('span',name+' '+o.position[axis].toFixed(2),line)
      value.setAttribute('aria-live','polite')
      for (const step of [-.1,.1]) {
        const button=element('button','',line)
        icon(button,step<0?'xMinus':'plus')
        button.ariaLabel=name+(step<0?'减少':'增加')+' 0.1'
        button.onclick=()=>{
          remember({o,position:o.position})
          o.position=o.position.map((v,k)=>axis===k?v+step:v)
          value.textContent=name+' '+o.position[axis].toFixed(2)
          revert.disabled=false
          draw()
          refresh(scene())
        }
      }
    })
  }
  const revert=action('撤销',undo,'undo')
  revert.disabled=!changes.length
  action('全部物件',inventory,'layers')
}
function undo() {
  if (!changes.length) return
  const entry=changes.pop(), reopen=openPanel==='item'||openPanel==='camera'
  if (entry.tracks) {
    for (const {item,camera,sc} of entry.tracks) {
      item.camera=camera
      refresh(sc,item)
    }
    dirty=true
    $('undo').disabled=!changes.length
    seek(time)
    return
  }
  if (entry.item) entry.item.camera=entry.camera
  else entry.o.position=entry.position
  dirty=true
  $('undo').disabled=!changes.length
  const here=entry.item ? entry.item===shot() : entry.sc===scene()
  seek(here?time:entry.time)
  if (reopen) {
    if (entry.item) cameraPanel()
    else inspect(scene().objects.indexOf(entry.o))
  }
  refresh(entry.sc,entry.item)
}
$('undo').onclick=undo
const pointers=new Map()
let start, dragged
world.onpointerdown=e=>{
  if (!program || trial) return
  world.setPointerCapture(e.pointerId)
  pointers.set(e.pointerId,e)
  start=e
  dragged=pointers.size>1
}
world.onpointermove=e=>{
  const prev=pointers.get(e.pointerId)
  if (!prev) return
  const dx=e.clientX-prev.clientX,dy=e.clientY-prev.clientY
  dragged ||= Math.hypot(e.clientX-start.clientX,e.clientY-start.clientY)>5
  pointers.set(e.pointerId,e)
  if (!director()||!dragged) return
  const other=[...pointers.values()].find(p=>p!==e)
  if (other) {
    const distance=p=>Math.max(1,Math.hypot(other.clientX-p.clientX,other.clientY-p.clientY))
    stage.zoom(distance(prev)/distance(e),dx/2,dy/2)
  } else stage.orbit(dx,dy)
  draw()
}
world.onpointercancel=e=>pointers.delete(e.pointerId)
world.onpointerup=e=>{
  if (!pointers.delete(e.pointerId)||dragged) return
  const r=world.getBoundingClientRect()
  const i=stage.pick((e.clientX-r.left)*2/r.width-1,1-(e.clientY-r.top)*2/r.height)
  if (i===-1) $('close').click()
  else inspect(i)
}
world.onwheel=e=>{
  if (!program||!director()||trial) return
  e.preventDefault()
  stage.zoom(Math.exp(e.deltaY*.001))
  draw()
}
let visionSummary=''
const snapshot=()=>program || draft
function change(story) {
  if (program) program.story=story
  else draft={version:1, kind:'shooting-list', title:story.title, story}
  dirty=true
}

function enterStage(rehearse=false) {
  if (!program) return example(rehearse)
  $('toast').hidden=true
  close()
  $('planner').hidden=true
  $('editor').hidden=false
  layout()
  thumbs()
  if(!sample && !playing)flyIn()
}
function enterList() {
  pause()
  close()
  planner.show()
}
const planner=createStoryScreen({
  thumbnail:(sc,item,canvas)=>{
    if (!stage || !program || !$('editor').hidden || !program.scenes.includes(sc)) return
    stage.thumbnail(sc,item,aspect,canvas)
    canvas.hidden=false
  },
  current:()=>({program:program??null,story:snapshot()?.story,sample}),
  change,preview,enterStage,toast,icon,element
})
$('toList').onclick=enterList

// Keep the real program untouched until adoption. Only the stage reads
// the temporary track, so saving or replacing a project cannot leak a preview.
function preview(step,i) {
  try {
    const next=compilePlan(program,program.story,{shotId:step?.shotId})
    check(next)
    const tracks=new Map()
    const ids=new Set((step ? [step] : program.story.steps).map(entry=>entry.shotId))
    for (const {s,k} of cuts) {
      const sc=program.scenes[s], item=sc.shots[k]
      if (ids.has(item.id)) tracks.set(item,{sc,item,lens:next.scenes[s].shots[k]})
    }
    if (!tracks.size) throw new Error('请先匹配素材')
    const item=step?tracks.keys().next().value:{start:0,end:program.duration}
    trial={item,tracks,move:step ? moves[step.move] : '整片',original:false}
    $('takeName').textContent=(sample?'示例 · ':'')+(step?pad(i+1)+' '+step.title:program.story.title)
    $('apply').querySelector('span').textContent=step?'采用':'采用 '+tracks.size+' 镜'
    $('apply').ariaLabel=step?'采用本镜运镜':'采用 '+tracks.size+' 个镜头的运镜'
    $('again').ariaLabel=step?'重播本镜':'重播整片'
    $('tryout').hidden=false
    mode='lens'
    enterStage()
    playTrial()
    $('again').focus({preventScroll:true})
  } catch (error) {
    trial=null
    $('tryout').hidden=true
    enterList()
    toast(error.message || '这个机位暂时无法预演')
  }
}
function playTrial() {
  $('swap').querySelector('span').textContent=trial.original?'方案':'原镜'
  $('swap').ariaLabel=trial.original?'切换到运镜方案':'切换到原镜'
  $('takeState').textContent=trial.original?'原机位':'预演 · '+trial.move
  $('apply').disabled=trial.original
  $('modelTag').textContent=trial.original?'原机位':'方案'
  seek(trial.item.start)
  $('play').click()
}
function stopTrial() {
  if (!trial) return
  pause()
  trial=null
  $('tryout').hidden=true
  thumbs()
  $('modelTag').textContent='原机位'
}
$('again').onclick=playTrial
$('swap').onclick=()=>{ trial.original=!trial.original; playTrial() }
$('discard').onclick=()=>{ stopTrial(); enterList() }
$('apply').onclick=()=>{
  const {tracks}=trial
  stopTrial()
  remember({tracks:Array.from(tracks.values(),({item,sc})=>({item,sc,camera:item.camera}))})
  for (const {item,sc,lens} of tracks.values()) {
    item.camera=lens.camera
    adjusted.add(item.camera)
    refresh(sc,item)
  }
  layout()
  $('undo').focus({preventScroll:true})
  toast('已采用 '+tracks.size+' 镜，可撤销')
}

function clearProject() {
  resetMovie()
  planner.cancel()
  stopTrial()
  pause()
  close()
  if (videoURL) { video.removeAttribute('src'); video.load(); URL.revokeObjectURL(videoURL) }
  videoURL=null
  observer.disconnect()
  pending.clear()
  pointers.clear()
  pins.clear()
  $('pins').replaceChildren()
  strip.replaceChildren()
  changes.length=0
  program=draft=undefined
  sample=dirty=false
  visionSummary=''
}
function load(p,origin,file,summary='') {
  check(p)
  if (!stage) throw new Error('请使用支持 WebGL 2 的浏览器')
  const demo=origin==='示例'||origin==='视觉样片'||p.provenance?.mode==='example'||p.storySample===true
  const saved=readStory(p.story,p)
  const invalid=p.story!==undefined&&!saved
  const fromVideo=origin!=='视觉样片' && !!file
  let story=saved
  const matchDraft=!p.story && !!draft && !demo
  if (!story && (fromVideo||demo||matchDraft)) {
    const old=sample ? beforeDemo?.draft?.story : snapshot()?.story
    try { story=demo ? planner.local(p,null) : planner.match(p,old??null) }
    catch { /* The scene may still be editable manually. */ }
  }
  beforeDemo=demo ? (program ? beforeDemo : {draft,dirty}) : null
  clearProject()
  sample=demo
  if (demo) p.storySample=true
  if (story) { p.story=story; planner.restore(story) }
  else { delete p.story; planner.reset() }
  visionSummary=summary
  $('origin').classList.toggle('hasSummary',Boolean(summary))
  $('toast').hidden=true
  videoURL=file&&URL.createObjectURL(file)
  if (videoURL) video.src=videoURL
  $('compare').hidden=!videoURL
  $('videoTag').textContent=origin==='视觉样片'?'原创样片':'原片'
  $('origin').textContent=demo?'示例':origin
  dirty=(fromVideo||matchDraft) && !!story
  $('undo').disabled=true
  index=-1
  aspect=p.width/p.height
  program=p
  cuts=cutsOf(p)
  timeline()
  mode='orbit'
  show=true
  $('guides').setAttribute('aria-pressed',true)
  $('editor').hidden=false
  $('planner').hidden=true
  update(0)
  layout()
  if (story && (saved || !demo)) enterList()
  if (invalid) toast('清单格式无效，已忽略')
  else if (fromVideo && story && story.source!=='local') toast('已按顺序匹配素材，请预演核对')
}
function openProject(p,origin) {
  if (p?.version===1 && p.kind==='shooting-list' && !p.scenes) {
    const story=readStory(p.story,null)
    if (!story) throw new Error('无效清单')
    clearProject()
    beforeDemo=null
    change(story)
    dirty=false
    planner.show()
  } else load(p,origin)
}
function save() {
  const value=snapshot()
  if (!value) return
  if (projects) { close(); projects.save(); return }
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([JSON.stringify(value)],{type:'application/json'}))
  a.download=(value.title||'场景')+'.json'
  a.click()
  dirty=false
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  close()
  draw()
}
function replaceOK() {
  return !dirty || confirm('当前修改尚未保存，确定替换工程？')
}
const projects=iphone && connectProjects(window,{
  current:snapshot,
  saved:()=>{ dirty=false },
  replaceOK,
  open(p) {
    controller?.abort()
    controller=null
    openProject(p,'工程')
  },
  toast
})
function beginRead(title) {
  controller?.abort()
  const job=controller=new AbortController()
  close()
  $('status').textContent=title
  $('jobNote').textContent=''
  $('progress').removeAttribute('value')
  $('cancel').textContent='取消'
  job.signal.addEventListener('abort',()=>endRead(job),{once:true})
  dialog.showModal()
  return job
}
function endRead(job) {
  if (controller!==job) return
  dialog.close()
  controller=null
}
async function example(rehearse=false) {
  if (program&&!replaceOK()) return
  const job=beginRead('正在载入示例')
  try {
    const p=iphone ? JSON.parse(document.getElementById('starter').textContent)
      : await (await fetch('./example.json',{signal:job.signal})).json()
    if (controller===job) {
      if (rehearse===true && draft?.story) {
        const shots=p.scenes.flatMap(sc=>sc.shots)
        p.story={...structuredClone(draft.story),steps:draft.story.steps.map((step,i)=>({...step,shotId:shots[i]?.id??null}))}
        load(p,'示例')
        preview(null)
      } else load(p,'示例')
    }
  } catch {
    if (controller===job) {
      if (!program) $('sceneName').textContent='示例加载失败'
      toast('示例未能加载，请从菜单导入 JSON')
    }
  } finally { endRead(job) }
}
// Optional read-only sample files. Never reuse the user's video or upload
// an import. Both resources are served with the app, on the same origin.
async function replay() {
  if (program&&!replaceOK()) return
  const job=beginRead('正在载入视觉重建样片')
  try {
    const [programFile,videoFile]=await Promise.all(['./replay.json','./replay.mp4'].map(path=>
      fetch(path,{signal:job.signal,mode:'same-origin'})))
    if (!programFile.ok||!videoFile.ok) throw new Error()
    const [p,file]=await Promise.all([programFile.json(),videoFile.blob()])
    if (controller!==job) return
    load(p,'视觉样片',file)
    setMode('compare')
    $('toast').hidden=true
  } catch {
    if (controller===job) toast('样片载入失败，请稍后重试')
  } finally { endRead(job) }
}
$('more').onclick=()=>{
  open('menu',snapshot()?.title||'项目')
  if (visionSummary) element('p',visionSummary,panel)
  if (projects) {
    if (snapshot()) action('保存到本机',save,'xImport')
    action('我的工程',()=>{ close(); projects.library() },'xFolder')
  } else if (snapshot()) action(program?'导出场景 JSON':'导出清单 JSON',save,'xExport')
  action('导入 JSON',()=>{ close(); $('jsonFile').click() },'video').ariaLabel='导入场景或清单 JSON'
  if (hasReplay) action('重建样片',replay,'xCompare')
  if (nativeVision) action('Gemini 视觉服务',async()=>{
    close()
    try { await configureVision(nativeVision) }
    catch { toast('无法打开视觉服务设置，请稍后重试') }
  },'spark')
  action('内置示例',example,'cube')
  if (iphone) action('隐私政策',()=>{
    open('privacy','隐私政策')
    for (const line of __IPHONE_PRIVACY__.trim().split('\n\n').slice(1)) element('p',line,panel)
  },'xPrivacy')
  if (projects) element('p','清单和场景保存在本机，不含原视频。可在「我的工程」分享 JSON。',panel)
}
$('projectMenu').onclick=$('more').onclick
$('savePlan').onclick=save
$('newStory').onclick=()=>{
  if (!replaceOK()) return
  controller?.abort()
  controller=null
  clearProject()
  if (beforeDemo) {
    draft=beforeDemo.draft
    dirty=beforeDemo.dirty
    beforeDemo=null
  }
  planner.reset()
  planner.show()
}
$('importVideo').onclick=$('add').onclick=()=>{ pause(); $('videoFile').click() }
$('jsonFile').onchange=async e=>{
  const file=e.target.files[0]
  e.target.value=''
  if (!file||!replaceOK()) return
  const job=beginRead('正在打开工程')
  try {
    if (file.size>96*1024*1024) throw new Error()
    const p=JSON.parse(await file.text())
    if (controller===job) openProject(p,'JSON')
  } catch {
    if (controller===job) toast('导入失败，请选择有效的 v1 场景或清单 JSON')
  } finally { endRead(job) }
}
const stages={
  probe:'读取视频',analyze:'本机分析镜头',build:'构建共享空间',validate:'检查场景',done:'重建完成',
  'vision-frames':'提取抽样画面','vision-track':'视觉分析','vision-repair':'修正场景'
}
const reasons={
  limit:'超过 120 秒或 12 个镜头',declined:'已选择仅本机',empty:'没有可用的增强结果',
  failed:'视觉重建失败',partial:'部分镜头未能增强',offline:'网络不可用',timeout:'服务响应超时',
  model:'当前账号没有此视觉模型权限',
  rate:'请求过于频繁',auth:'服务授权失效',config:'服务未配置',busy:'服务繁忙'
}
function loadVideo(p,file) {
  const result=visionEnabled && p.provenance?.visionStatus
  if (!result) return load(p,'本机',file)
  const {shots,enhancedShots,reason}=result
  const model=result.provider==='gpt'?'GPT':'Gemini'
  const partial=enhancedShots>0 && enhancedShots<shots
  const enhanced=result.status==='enhanced' && enhancedShots>0
  const origin=partial?'部分增强':enhanced?model:'本机'
  const detail=partial ? model+' 增强 '+enhancedShots+'/'+shots+' 镜，其余本机重建'
    : enhanced ? model+' 已增强全部 '+shots+' 个镜头' : '已使用本机重建结果'
  const summary=detail+(reason && !(partial && reason==='partial') ? ' · '+(reasons[reason]||'增强未完成') : '')
  load(p,origin,file,summary)
  toast(summary)
}
const dialog=$('job')
function chooseVision(job,{shots,frames,duration,signal}) {
  if (job!==controller || job.signal.aborted || signal?.aborted) return false
  if (!(Number.isFinite(duration) && duration>0 && duration<=120 && Number.isInteger(shots) && shots>0 && shots<=12 &&
      Number.isInteger(frames) && frames>0 && frames<=3*shots)) return false
  $('status').textContent='用 Gemini 重建共享空间？'
  $('sampleCount').textContent=shots+' 个镜头 · '+frames+' 帧 · '+duration.toFixed(1)+' 秒'
  $('processing').hidden=true
  $('consent').hidden=false
  $('status').setAttribute('aria-describedby','sampleCount disclosure')
  $('status').focus()
  dialog.scrollTop=0
  return new Promise(resolve=>{
    function abort() { finish(false) }
    function finish(allowed) {
      job.signal.removeEventListener('abort',abort)
      signal?.removeEventListener('abort',abort)
      $('enhance').onclick=$('localOnly').onclick=null
      $('consent').hidden=true
      $('processing').hidden=false
      $('status').removeAttribute('aria-describedby')
      $('status').textContent=allowed?'准备抽样画面':'本机重建'
      $('jobNote').textContent=allowed?'已授权本片 · Gemini 3.8 Flash':'视频只在本机处理'
      $('cancel').focus()
      resolve(allowed)
    }
    job.signal.addEventListener('abort',abort)
    signal?.addEventListener('abort',abort)
    $('enhance').onclick=()=>finish(true)
    $('localOnly').onclick=()=>finish(false)
  })
}
$('cancel').onclick=()=>controller?.abort()
dialog.oncancel=e=>{ e.preventDefault(); controller?.abort() }
$('videoFile').onchange=async e=>{
  const file=e.target.files[0]
  e.target.value=''
  if (!file||(program&&!replaceOK())) return
  controller?.abort()
  const job=controller=new AbortController()
  const {signal}=job
  const onProgress=({stage,progress,batch,batches})=>{
    if (controller!==job || signal.aborted || !$('consent').hidden) return
    const label=visionEnabled ? stages[stage] || (stage.startsWith('vision-')?'视觉重建':stage) : stage
    const count=batches>1 && batch!=null ? ' '+batch+'/'+batches : ''
    $('status').textContent=label+count+' · '+Math.round(progress*100)+'%'
    $('progress').value=progress
  }
  $('toast').hidden=true
  $('cancel').textContent='取消重建'
  $('jobNote').textContent=visionEnabled?'先在本机分析，授权后才发送抽样画面':'视频只在本机处理'
  onProgress({stage:'读取视频',progress:0})
  signal.addEventListener('abort',()=>dialog.close(),{once:true})
  dialog.showModal()
  const native=nativeVision && iphoneVision(nativeVision,{
    signal, cancel:()=>job.abort(), login:openConnection,
    onChoice:provider=>{
      $('jobNote').textContent='已授权本片 · '+(provider==='gpt'?'GPT 6.3 Astra':'Gemini 3.8 Flash')
    }
  })
  try {
    const {reconstructVideo}=await import('./reconstruct.mjs')
    if (signal.aborted) return
    const options={signal,onProgress,onFrame:(frame,fraction)=>{
      if(controller!==job||signal.aborted)return
      const strip=$('develop')
      const slot=Math.min(2,Math.floor(fraction*3))
      const cell=strip.children[slot]
      const scale=164/Math.min(frame.videoWidth,frame.videoHeight)
      const w=frame.videoWidth*scale,h=frame.videoHeight*scale
      cell.width=cell.height=164
      cell.getContext('2d')?.drawImage(frame,(164-w)/2,(164-h)/2,w,h)
      cell.classList.add('filled')
      strip.hidden=false
    }}
    if (native) {
      options.authorize=native.authorize
      options.request=native.request
    } else if (visionEnabled) options.authorize=async info=>chooseVision(job,info)
    const p=await reconstructVideo(file,options)
    if (native?.provider) p.provenance.visionStatus.provider=native.provider
    if (controller===job && !signal.aborted) loadVideo(p,file)
  } catch (err) {
    if (controller===job && !signal.aborted) toast('重建失败 · '+(err?.message||'请重新选择视频'))
  } finally {
    native?.close()
    if (controller===job) {
      dialog.close()
      controller=null
    }
  }
}
$('job').addEventListener('close',()=>{
  if ($('job').open)return
  $('develop').hidden=true
  for(const cell of $('develop').children){
    cell.width=cell.height=0
    cell.classList.remove('filled')
  }
})
const resetMovie=installMovie({iphone,icon,current:()=>({program,story:snapshot()?.story,url:videoURL})})
installAppearance({iphone,icon,onChange(night){
  if (!sample || !program) return
  for (const sc of program.scenes) {
    if(sc.id!=='atelier') continue
    setAtelierNight(sc,night)
    refresh(sc)
  }
  if (!$('editor').hidden) { thumbs(); draw() }
  if (!$('planner').hidden && !$('storyList').hidden) planner.show()
}})
try {
  stage=createStage(world)
  new ResizeObserver(layout).observe($('screens'))
  livingPoster(stage,()=>!!program,p=>{load(p,'示例'); flyIn()})
  if (hasReplay && location.hash==='#replay') replay()
} catch {
  toast('3D 预览需要 WebGL 2，仍可使用拍摄清单')
}
