// The demonstration and editor share the same renderer and the same editable
// scene. The preview owns it only while there is no project on the stage.
import { atelierProgram, setAtelierNight } from './atelier.mjs'
const $=id=>document.getElementById(id)
const unit=x=>Math.min(1,Math.max(0,x))
const smooth=x=>unit(x)**2*(3-2*unit(x))
export const quiet=matchMedia('(prefers-reduced-motion: reduce)')

export function livingPoster(stage,occupied,open) {
  document.querySelector('.filmHud').hidden=false
  const picture=$('feature'), canvas=$('modelFrame'), scene=atelierProgram().scenes[0]
  const cover=$('modelPlate'),shine=$('shine'),lights=$('sunFlares')
  let raf,active=false,initialized=false,progress=0,auto=true,drag,from,when,target
  const label=$('lensCode')
  const focal=Math.round(18/Math.tan(scene.shots[0].camera[0].fov*Math.PI/360))
  label.textContent=focal+' MM'
  let angle=.53,tilt=.46,last=0
  const visible=()=>!$('planner').hidden && !$('brief').hidden && !occupied() &&
    $('ideaPanel').hidden && !$('job').open && !$('sheet').open && !$('movie').open && !document.hidden
  for(let n=0;n<24;n++){
    const point=document.createElement('i')
    const j=(n*37%23)/23
    point.style.left=(50+Math.sin(n*7.15)*(1.1+8*j))+'%'
    point.style.top=(53.8+14*j)+'%'
    point.style.animationDelay=(-n*.51)+'s'
    point.style.animationDuration=(1.1+n%7*.31)+'s'
    lights.append(point)
  }
  function size(){
    const w=picture.clientWidth,h=picture.clientHeight
    const s=Math.min(1.65,1280/Math.max(w,h),devicePixelRatio)
    canvas.width=Math.max(1,Math.round(w*s))
    canvas.height=Math.max(1,Math.round(h*s))
    lights.style.width=Math.max(w,h*9/16)+'px'
    lights.style.height=Math.max(h,w*16/9)+'px'
  }
  function paint(p){
    progress=unit(p)
    const wipe=smooth(p/.34), travel=smooth((p-.27)/.73)
    picture.classList.toggle('inSpace',p>.45)
    $('spaceView').setAttribute('aria-pressed',String(p>.45))
    $('photoView').setAttribute('aria-pressed',String(p<=.45))
    const x=120*wipe-10
    cover.style.clipPath='polygon(0 0,'+(x+10)+'% 0,'+(x-10)+'% 100%,0 100%)'
    shine.style.left=x+'%'
    shine.style.transform='skewX('+(-Math.atan(.2*canvas.width/canvas.height))+'rad)'
    const reading=travel>.6?'3D · '+Math.round((angle*180/Math.PI%360+360)%360)%360+'°':focal+' MM'
    if(label.textContent!==reading)label.textContent=reading
    shine.style.opacity=Math.sin(Math.PI*wipe)
    if (wipe===0) return
    if (!initialized) {stage.home(scene); initialized=true}
    stage.poster(scene,canvas,travel,angle,tilt,0)
  }
  function tick(now){
    raf=0
    if(!active || !visible())return
    if(now-last<1000/38){raf=requestAnimationFrame(tick);return}
    last=now
    const ms=now-when
    if(auto) {
      // Hold the photograph, wipe to its lens, pull up and orbit the actual
      // geometry, return to the image once and leave the controls in charge.
      angle=.61-1.2*smooth((ms-3000)/4300)
      tilt=.43+.16*Math.sin(unit((ms-3060)/3900)*Math.PI)
      if(ms<1770) { /* no GPU work during the initial hold */ }
      else if(ms<4200)paint((ms-1770)/2430)
      else if(ms<7300)paint(1)
      else if(ms<8950)paint(1-(ms-7300)/1650)
      else {auto=false;paint(0);return}
    } else {
      const t=quiet.matches?1:unit(ms/(1350*Math.abs(target-from)+1))
      paint(from+(target-from)*t)
      if(t===1)return
    }
    raf=requestAnimationFrame(tick)
  }
  function run(play,end=0){
    cancelAnimationFrame(raf)
    auto=play&&!quiet.matches
    from=progress
    target=end
    when=performance.now()
    if(play) {angle=.61;tilt=.43;paint(0)}
    raf=requestAnimationFrame(tick)
  }
  function sync(){
    const can=visible()
    if(active===can)return
    active=can
    if (!can){
      cancelAnimationFrame(raf)
      initialized=false
      drag=null
    } else {
      size()
      if (!auto) paint(progress)
      else run(true)
    }
  }
  $('photoView').onclick=()=>run(false,0)
  $('spaceView').onclick=()=>run(false,1)
  $('againView').onclick=()=>run(true,quiet.matches?1:0)
  const obs=new MutationObserver(sync)
  for(const id of ['planner','brief','ideaPanel','sheet','job','movie'])
    obs.observe($(id),{attributes:true,attributeFilter:['hidden','open']})
  document.addEventListener('visibilitychange',sync)
  quiet.addEventListener('change',()=>{if(active&&quiet.matches)run(false,0)})
  new ResizeObserver(()=>{if(active){size();paint(progress)}}).observe(picture)
  picture.addEventListener('pointerdown',e=>{
    if (!active||drag||e.target.closest('button')||!e.isPrimary)return
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,angle,tilt,p:progress,moved:false}
    picture.setPointerCapture(e.pointerId)
  })
  picture.addEventListener('pointermove',e=>{
    if(!drag||drag.id!==e.pointerId||!active)return
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y
    if(!drag.moved && Math.hypot(dx,dy)<7)return
    drag.moved=true
    auto=false
    cancelAnimationFrame(raf)
    if(drag.p>.88){
      angle=drag.angle-dx*.011
      tilt=Math.max(.07,Math.min(1.4,drag.tilt+dy*.008))
      paint(1)
    }else paint(drag.p+Math.abs(dx)/(picture.clientWidth*.57))
  })
  picture.addEventListener('pointerup',e=>{
    if(!drag||drag.id!==e.pointerId)return
    const {moved,p}=drag
    drag=null
    if (!moved) run(false,progress>.55?0:1)
    else if(p<=.88)run(false,progress>.37?1:0)
  })
  picture.addEventListener('pointercancel',()=>{
    if(drag&&drag.moved)run(false,progress>.37?1:0)
    drag=null
  })
  const night=()=>document.documentElement.dataset.mode==='night'
  setAtelierNight(scene,night())
  document.addEventListener('studio-appearance',()=>{
    setAtelierNight(scene,night())
    if(active && visible())paint(progress)
  })
  const original=$('studio').onclick
  $('studio').onclick=()=>{
    if(occupied())return original()
    const example=atelierProgram()
    setAtelierNight(example.scenes[0],night())
    open(example)
  }
  sync()
}
