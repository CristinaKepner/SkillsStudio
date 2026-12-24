import { directEdit, makeEdit } from './motion.mjs'
import { moviePlayer } from './movie-player.mjs'
import { seconds, shareMovie } from './movie-actions.mjs'
import { askEditor } from './companion.mjs'

const $=id=>document.getElementById(id)
const pad=x=>String(x).padStart(2,'0')
const clock=t=>pad(Math.floor(t/60))+':'+pad(Math.floor(t%60))
const abort=()=>new DOMException('已取消','AbortError')
const next=(keys,key)=>keys[(keys.indexOf(key)+1)%keys.length]
const styles={film:'电影',pop:'活泼',clean:'极简'}
const fx={fade:'淡出',wipe:'滑入',cut:'硬切'}
const sizes={'9:16':[720,1280],'16:9':[1280,720],'1:1':[960,960]}
const release=sources=>sources.forEach(s=>{if(s.owned)URL.revokeObjectURL(s.url)})

async function metadata(source,signal,position){
  signal.throwIfAborted()
  const video=document.createElement('video')
  video.muted=true
  video.playsInline=true
  video.preload='auto'
  try{
    await new Promise((resolve,reject)=>{
      const fail=()=>reject(new Error('素材无法读取，请换一段本机可播放的视频'))
      const stop=()=>reject(abort())
      const timer=setTimeout(fail,18000)
      signal.addEventListener('abort',stop,{once:true})
      video.onloadedmetadata=()=>{
        if(!(video.videoWidth && video.videoHeight && Number.isFinite(video.duration) && video.duration>.05))return fail()
        source.duration=video.duration
        source.wide=video.videoWidth>video.videoHeight
        video.currentTime=position ?? Math.min(.4,video.duration*.25)
      }
      video.onseeked=()=>{
        const tile=document.createElement('canvas')
        tile.width=168; tile.height=108
        const k=Math.max(tile.width/video.videoWidth,tile.height/video.videoHeight)
        const w=k*video.videoWidth,h=k*video.videoHeight
        tile.getContext('2d').drawImage(video,(tile.width-w)/2,(tile.height-h)/2,w,h)
        source.tile=tile
        resolve()
      }
      video.onerror=fail
      source.cleanup=()=>{clearTimeout(timer);signal.removeEventListener('abort',stop)}
      video.src=source.url
      video.load()
    })
  }finally{
    source.cleanup?.()
    delete source.cleanup
    video.onloadedmetadata=video.onerror=video.onseeked=null
    video.removeAttribute('src')
    video.load()
  }
}

export function installMovie({icon,current,iphone}){
  const modal=$('movie'), canvas=$('movieCanvas'), track=$('clips'), port=globalThis.webkit?.messageHandlers?.studioMovie
  let player,project,playback,job,timer,at=0,index=0,sources=[],history=[],original,usingGPT=false
  // Cache only tiny representatives of the current timeline. A seek or
  // reorder must never attach an earlier cut's image to a newly selected take.
  let contact
  const tiles=new Map()
  async function thumbnails(p){
    contact?.abort()
    const active=contact=new AbortController()
    for(const [i,c] of p.clips.entries()){
      if(active.signal.aborted)return
      const source=sources[c.source]
      const key=c.id+'@'+c.start+':'+c.end
      let image=tiles.get(key)
      if(!image){
        const frame={url:source.url}
        try{await metadata(frame,active.signal,c.start+(c.end-c.start)*.33)}
        catch{continue}
        if(active.signal.aborted || project!==p)return
        image=frame.tile
        if(tiles.size>=36)tiles.delete(tiles.keys().next().value)
        tiles.set(key,image)
      }
      track.children[i].firstChild.getContext('2d').drawImage(image,0,0)
    }
  }
  const say=(msg,sticky=false)=>{
    clearTimeout(timer)
    $('movieNotice').textContent=msg
    $('movieNotice').hidden=!msg
    if(msg&&!sticky)timer=setTimeout(()=>say(''),3300)
  }
  const error=e=>{if(e?.name!=='AbortError')say(e.message || '请重试')}
  function pause(){
    playback?.abort()
    playback=null
    icon($('moviePlay'),'play')
    $('moviePlay').setAttribute('aria-label','播放')
  }
  function lock(task){
    job=task
    $('movieTools').inert=modal.querySelector('.movieHead').inert=!!task
    $('movieStop').hidden=!task
    if(!task)say('')
  }
  async function busy(msg,fn){
    if(job)return
    pause()
    const task=new AbortController()
    lock(task)
    say(msg,true)
    try{
      const result=await fn(task.signal)
      if(job===task){lock(null);result?.()}
    }catch(e){
      if(job===task){lock(null);error(e)}
    }
  }
  function stop(){
    job?.abort()
    lock(null)
    pause()
  }
  function reset(){
    drag=null
    stop()
    $('trim').close()
    modal.close()
    player?.destroy()
    contact?.abort(); tiles.clear()
    release(sources)
    sources=[]; history=[]; project=player=original=null
    track.replaceChildren()
    canvas.width=canvas.width
    $('movieNote').value=''
  }
  function updateTime(t){
    at=t
    $('movieTime').value=t
    $('movieTC').textContent=clock(t)+' / '+clock(seconds(project))
    let end=0
    const i=project.clips.findIndex(c=>t<(end+=c.end-c.start))
    const selected=i<0?project.clips.length-1:i
    if(index!==selected||!track.querySelector('[aria-current=true]')){
      index=selected
      for(const b of track.children)b.setAttribute('aria-current',String(+b.dataset.index===index))
      track.children[index]?.scrollIntoView({block:'nearest',inline:'nearest'})
    }
  }
  function frame(t){
    pause()
    updateTime(t)
    player.seek(project,t).catch(error)
  }
  function draw(i=0){
    const empty=!project
    $('movieEmpty').hidden=!empty
    $('movieTools').hidden=canvas.hidden=empty
    $('movieUndo').disabled=!history.length
    $('movieExport').disabled=empty
    if(empty)return
    const [w,h]=sizes[project.ratio]
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
    $('movieRatio').textContent=project.ratio
    $('movieCC').setAttribute('aria-pressed',project.captions)
    $('movieStyle').textContent=styles[project.style]
    $('movieFX').textContent=fx[project.transition]
    $('movieTime').max=seconds(project)
    track.replaceChildren()
    let t=0
    const starts=[]
    for(const [n,c] of project.clips.entries()){
      const b=document.createElement('button')
      const tile=document.createElement('canvas'), image=sources[c.source].tile
      tile.width=image.width;tile.height=image.height
      tile.getContext('2d').drawImage(image,0,0)
      const label=document.createElement('span')
      label.textContent=pad(n+1)+' · '+(c.end-c.start).toFixed(1)+'s'
      b.append(tile,label)
      b.setAttribute('aria-label','第 '+(n+1)+' 镜 '+c.caption)
      b.dataset.index=n
      starts.push(t)
      b.onclick=()=>frame(starts[n]+Math.min(.65,(c.end-c.start)*.35))
      track.append(b)
      t+=c.end-c.start
    }
    thumbnails(project)
    track.children[Math.min(i,track.children.length-1)].click()
  }
  function commit(p,focus=0){
    if(!p.clips.length||seconds(p)>120.001)return say('请将成片控制在 120 秒以内')
    if(JSON.stringify(p)===JSON.stringify(project))return say('未改动，试试「第2镜放开头」')
    if(project)history=[...history.slice(-19),project]
    project=p
    draw(focus)
  }
  function add(batch,context={}){
    if(batch.length+sources.length>12){release(batch);say('每次剪辑最多使用 12 个视频');return}
    busy('正在读取本机视频…',async signal=>{
      try{
        for(const source of batch)await metadata(source,signal)
        signal.throwIfAborted()
        const p=makeEdit(batch,context)
        if(!p.clips.length)throw new Error('请重新选择视频')
        if(!project){
          if(batch[0].wide)p.ratio='16:9'
          if(context.story?.source==='local'&&context.story.note)p.title=context.story.note
          p.title=p.title.slice(0,80)
          if(!context.story)p.captions=false
        }else{
          const clips=batch.map((s,i)=>({id:crypto.randomUUID(),source:i+sources.length,start:0,end:Math.min(4,s.duration),caption:''}))
          Object.assign(p,project,{clips:project.clips.concat(clips)})
        }
        if(seconds(p)>120.001)throw new Error('请先将成片缩短到 120 秒以内')
        return ()=>{
          player?.destroy()
          sources=sources.concat(batch)
          player=moviePlayer(canvas,sources)
          commit(p,project?.clips.length||0)
        }
      }catch(e){release(batch);throw e}
    })
  }
  function open(){
    const {url,program,story}=current()
    if(original!==url && project)reset()
    original=url
    modal.showModal()
    draw(index)
    if(!project&&url)add([{url}],{story,shots:program.scenes.flatMap(s=>s.shots)})
  }
  $('openMovie').onclick=$('cutPlan').onclick=open
  $('movieBack').onclick=()=>{stop();modal.close()}
  modal.addEventListener('close',()=>{contact?.abort();pause()})
  modal.oncancel=e=>{if(job){e.preventDefault();stop()}else pause()}
  $('movieStop').onclick=stop
  $('movieAdd').onclick=$('chooseMovie').onclick=()=>{if(!job){pause();$('movieFiles').click()}}
  $('movieFiles').onchange=e=>{
    const files=[...e.target.files]
    e.target.value=''
    if(!files.length||job)return
    add(files.map(file=>({url:URL.createObjectURL(file),owned:true})),{story:current().story})
  }
  $('movieUndo').onclick=()=>{
    if(!history.length)return
    project=history.pop()
    const count=Math.max(...[project,...history].flatMap(p=>p.clips.map(c=>c.source)))+1
    if(count<sources.length){
      player.destroy()
      release(sources.splice(count))
      player=moviePlayer(canvas,sources)
    }
    draw()
  }
  $('movieTime').oninput=e=>frame(+e.target.value)
  $('moviePlay').onclick=async()=>{
    if(playback)return pause()
    const active=playback=new AbortController()
    icon($('moviePlay'),'pause')
    $('moviePlay').setAttribute('aria-label','暂停')
    const from=at>=seconds(project)-.05||at<.7 ? 0:at
    try{await player.play(project,from,{signal:active.signal,onTime:updateTime})}
    catch(e){error(e)}
    finally{if(active===playback)pause()}
  }
  $('movieExport').onclick=()=>{
    if(!confirm('导出静音短片？请保持应用在前台，直到播放结束。'))return
    contact?.abort()
    busy('正在导出静音短片…',async signal=>{
      const blob=await player.play(project,0,{signal,record:true,onTime:updateTime})
      signal.throwIfAborted()
      if(iphone){
        if(!port)throw new Error('当前版本无法分享视频')
        await shareMovie(port,blob,signal)
      }else{
        const a=document.createElement('a')
        a.href=URL.createObjectURL(blob)
        a.download='Studio.'+(blob.type==='video/mp4'?'mp4':'webm')
        a.click()
        setTimeout(()=>URL.revokeObjectURL(a.href),60000)
      }
    })
  }
  for(const [name,key,values] of [['movieStyle','style',styles],['movieRatio','ratio',sizes],['movieFX','transition',fx]]){
    $(name).onclick=()=>commit({...project,[key]:next(Object.keys(values),project[key])},key==='style'?0:index)
  }
  // Letterbox bars are outside the movie. Only the normalized title
  // position is stored so a new aspect ratio can reuse the same placement.
  let drag=null
  const relativeY=e=>{
    const r=canvas.getBoundingClientRect()
    const h=Math.min(r.height,r.width*canvas.height/canvas.width)
    return (e.clientY-r.top-(r.height-h)/2)/h
  }
  canvas.onpointerdown=e=>{
    if(!e.isPrimary||job||!project?.title||index||at>=2.35||at>=(project.clips[0].end-project.clips[0].start)*.75)return
    const y=relativeY(e)
    if(Math.abs(y-(project.titleY??(project.style==='clean'?.56:.45)))>.16)return
    pause()
    drag={id:e.pointerId,y}
    canvas.setPointerCapture(e.pointerId)
  }
  canvas.onpointermove=e=>{
    if(drag?.id!==e.pointerId||job||!project)return
    const y=relativeY(e)
    if(Math.abs(y-drag.y)<.01)return
    drag.titleY=Math.max(.21,Math.min(.68,y))
    player.seek({...project,titleY:drag.titleY},at).catch(error)
  }
  canvas.onlostpointercapture=e=>{
    if(drag?.id!==e.pointerId)return
    const y=drag.titleY
    drag=null
    if(y && project && modal.open && !job)commit({...project,titleY:y})
  }
  $('movieCC').onclick=()=>commit({...project,captions:!project.captions},index)
  $('movieTrim').onclick=()=>{
    pause()
    const c=project.clips[index]
    $('editName').textContent='镜头 '+pad(index+1)+' · '+sources[c.source].duration.toFixed(2)+'s'
    $('movieIn').value=+c.start.toFixed(3)
    $('movieOut').value=+c.end.toFixed(3)
    $('movieCaption').value=c.caption
    $('movieTitle').value=project.title
    $('trimError').textContent=''
    $('earlier').disabled=!index
    $('later').disabled=index===project.clips.length-1
    $('dropClip').disabled=project.clips.length<2
    $('trim').showModal()
  }
  function trim(action){
    const p=structuredClone(project), c=p.clips[index]
    const start=$('movieIn').valueAsNumber,end=$('movieOut').valueAsNumber
    const duration=sources[c.source].duration
    if(action!=='delete'){
      if(!(start>=0&&Math.min(end,duration)>start&&end<=duration+.001)){
        $('trimError').textContent='请在原片时长内选择有效的起点和终点'
        return
      }
      c.start=start;c.end=Math.min(end,duration)
      if(c.caption!==$('movieCaption').value)p.captions=true
      c.caption=$('movieCaption').value
      p.title=$('movieTitle').value
      if(seconds(p)>120.001){$('trimError').textContent='成片最长 120 秒';return}
    }
    if(action==='delete')p.clips.splice(index,1)
    else if(action)p.clips.splice(index+action,0,...p.clips.splice(index,1))
    $('trim').close()
    commit(p,index+(Number(action)||0))
  }
  $('trimForm').onsubmit=e=>{e.preventDefault();trim(0)}
  $('earlier').onclick=()=>trim(-1)
  $('later').onclick=()=>trim(1)
  $('dropClip').onclick=()=>trim('delete')
  $('noTrim').onclick=()=>$('trim').close()
  const model=$('movieModel')
  model.hidden=!iphone||!globalThis.webkit?.messageHandlers?.studioGPT
  model.onclick=()=>{
    usingGPT=!usingGPT
    model.setAttribute('aria-pressed',usingGPT)
    model.textContent=usingGPT?'GPT':'本机'
  }
  $('direction').onsubmit=e=>{
    e.preventDefault()
    const note=$('movieNote'),cmd=note.value.trim()
    if(!cmd)return say('试试「活泼，滑入，第二镜只留2秒」')
    note.blur()
    const apply=p=>{
      const old=project
      commit(p)
      if(old!==project)note.value=''
    }
    if(!usingGPT)apply(directEdit(project,cmd))
    else busy('正在调整剪辑…',async signal=>{
      const p=await askEditor(project,cmd,signal)
      return ()=>apply(p)
    })
  }
  return reset
}
