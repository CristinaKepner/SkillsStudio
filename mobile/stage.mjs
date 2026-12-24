import * as T from '../node_modules/three/build/three.module.js'
import { projectLens } from '../src/renderer/reconstruction-stage.mjs'
import { createPartLibrary, unitGeometries } from '../src/renderer/reconstruction-geometry.mjs'
import { vec, cameraAt, objectAt, clamp } from '../src/renderer/reconstruction-model.mjs'

const accent = 0x709bff
const xyz = () => new T.Vector3()
const simple = color => new T.MeshBasicMaterial({color})
const box = (o, t) => {
  const p = objectAt(o, t)
  return new T.Matrix4().compose(vec(p.position), new T.Quaternion().fromArray(p.rotation), vec(p.size))
}
function place(cam, key) {
  cam.position.fromArray(key.position)
  cam.up.fromArray(key.up)
  cam.lookAt(vec(key.target))
  cam.updateMatrixWorld()
}

// A single WebGL context serves the interactive diorama, original gates and film strip.
export function createStage(canvas) {
  const renderer = new T.WebGLRenderer({ canvas, antialias:true, alpha:true })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const world = new T.Scene()
  const free = new T.PerspectiveCamera(29, 1, .01, 1000)
  const perspective = free.clone(), ortho = new T.OrthographicCamera()
  const sun = new T.DirectionalLight(0xffefdf, 2.65)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024,1024)
  sun.shadow.bias = -.0003
  sun.shadow.normalBias = .008
  sun.shadow.radius = 3
  const fill = new T.DirectionalLight(0xc1dfff, .78)
  fill.position.set(2,3,-4)
  const sky = new T.HemisphereLight(0xfff9ef,0xcec2ae,1.48)
  const lamp = new T.PointLight(0xffb663,0,3.6,2)
  lamp.position.set(.5953,1.63,1.5281)
  world.add(sun, sun.target, fill, sky, lamp)
  const coords=[], tones=[]
  for (let i=-22;i<22;i++) for (let j=-22;j<22;j++) {
    for (const [a,b] of [[i+1,j],[i,j+1]]) {
      for (const [x,z] of [[i,j],[a,b]]) {
        coords.push(x/2,0,z/2)
        tones.push(.31,.44,.65,.24*(1-T.MathUtils.smoothstep(Math.hypot(x,z),5,22)))
      }
    }
  }
  const lattice=new T.BufferGeometry()
  lattice.setAttribute('position',new T.Float32BufferAttribute(coords,3))
  lattice.setAttribute('color',new T.Float32BufferAttribute(tones,4))
  const grid = new T.LineSegments(lattice,new T.LineBasicMaterial({vertexColors:true,transparent:true,depthWrite:false}))
  world.fog = new T.FogExp2(0x191b21, .025)
  const shapes = unitGeometries(), parts = createPartLibrary(shapes)
  const painted = simple(0xffffff)
  const surface = new T.MeshStandardMaterial({roughness:.83})
  const outline = new T.LineSegments(new T.EdgesGeometry(shapes.box), new T.LineBasicMaterial({color:accent,depthTest:false,transparent:true}))
  outline.renderOrder = 3
  const rig = new T.Group()
  world.add(grid, outline, rig)
  const cameraBody = simple(0x353537), hot = simple(accent), neutral = simple(0xfff6e5)
  const pyramid = new T.ConeGeometry(1,1,4,1,true).rotateY(Math.PI/4).scale(Math.SQRT2,1,Math.SQRT2).translate(0,-.5,0).rotateX(Math.PI/2)
  const frustum = new T.EdgesGeometry(pyramid)
  const wires = [0x97ebf7,accent].map((color,i)=>new T.LineBasicMaterial({color,transparent:true,opacity:i ? .98 : .55}))
  const glass = new T.MeshBasicMaterial({color:accent,transparent:true,opacity:.095,side:T.DoubleSide,depthWrite:false})
  function newGuide() {
    const group = new T.Group()
    const body = new T.Mesh(shapes.box,cameraBody)
    body.scale.set(.7,.54,.68)
    body.position.z = .47
    const lens = new T.Mesh(shapes.tube,neutral)
    lens.scale.set(.42,.3,.42)
    lens.rotation.x = Math.PI/2
    const top = new T.Mesh(shapes.box,neutral)
    top.scale.set(.39,.14,.27)
    top.position.set(0,.34,.47)
    const beam = new T.LineSegments(frustum,wires[0])
    const light = new T.Mesh(pyramid,glass)
    beam.add(light)
    group.add(body,lens,top,beam)
    rig.add(group)
    return {group,lens,top,beam,light}
  }
  const guides = []
  const ray = new T.Raycaster()
  const batches = new Map()
  let scene, models, center, span, corners, yaw, pitch, zoom, offset, active
  let moonlit
  function prepare(next) {
    const night = next.id==='atelier' && next.night===true
    if (scene === next && night === moonlit) return
    scene = next
    moonlit = night
    sun.color.setHex(night ? 0x9dbbff : 0xffefdf)
    sun.intensity = night ? .65 : 2.65
    fill.intensity = night ? 1.05 : .78
    sky.color.setHex(night ? 0x99b6ff : 0xfff9ef)
    sky.groundColor.setHex(night ? 0x797496 : 0xcec2ae)
    sky.intensity = night ? .72 : 1.48
    lamp.intensity = night ? 2.4 : 0
    const counts = {}
    models = scene.objects.map(o=>{
      const type = o.kind === 'sphere' ? 'ball' : o.kind === 'cylinder' ? 'tube' : 'box'
      const fallback = o.kind === 'person' ? {source:'vision',role:'actor'} : null
      const model = parts(o) || (fallback && parts(fallback)) || [{type,matrix:new T.Matrix4(),shade:1}]
      const base = new T.Color(o.color || '#f4e8d7')
      return model.map(p=>{
        const type = o.unlit===true ? '@'+p.type : p.type
        counts[type] = (counts[type] || 0) + 1
        return {...p, type, color:base.clone().multiplyScalar(p.shade)}
      })
    })
    for (const [type,count] of Object.entries(counts)) {
      const previous = batches.get(type)
      if (previous && previous.instanceMatrix.count >= count) continue
      if (previous) { world.remove(previous); previous.dispose() }
      const flat = type.startsWith('@')
      const mesh = new T.InstancedMesh(shapes[flat?type.slice(1):type],flat?painted:surface,count)
      mesh.receiveShadow = mesh.castShadow = !flat
      mesh.frustumCulled = false
      mesh.userData.ids = []
      batches.set(type,mesh)
      world.add(mesh)
    }
  }

  // Fit the entire scene once, independently of the active shot. Orbit and edits
  // keep the same pivot even when a different camera becomes active.
  function home(next) {
    const start = next.shots[0].start
    const first = cameraAt(next.shots[0],start)
    const axis = vec(first.position).sub(vec(first.target))
    yaw = Math.atan2(axis.x,axis.z) + .44
    pitch = .64
    zoom = 1
    offset = xyz()
    corners = next.shots.flatMap(s=>s.camera.map(c=>vec(c.position)))
    corners.push(vec(first.target))
    const bounds = new T.Box3().setFromPoints(corners)
    const radius = Math.max(2,bounds.getSize(xyz()).length())
    for (const o of next.objects) {
      if (o.source==='assumed' && o.kind==='plane') continue
      if (o.visible === false && !o.keys) continue
      const matrix = box(o,o.keys?.find(k=>k.visible!==false)?.t ?? start)
      if (Math.max(...o.size)>radius*3 || vec(o.position).distanceTo(vec(first.target))>radius*3) continue
      for (let i=0;i<8;i++) corners.push(new T.Vector3((i&1)-.5,((i>>1)&1)-.5,(i>>2)-.5).applyMatrix4(matrix))
    }
    bounds.setFromPoints(corners)
    center = bounds.getCenter(xyz())
    span = Math.max(1,bounds.getSize(xyz()).length()*.55)
    grid.scale.setScalar(span/5)
    grid.position.copy(center)
    grid.position.y = bounds.min.y-span*.008
    sun.target.position.copy(center)
    sun.position.copy(center).addScaledVector(new T.Vector3(.8,1.8,1.15),span*2)
    Object.assign(sun.shadow.camera,{left:-span,right:span,top:span,bottom:-span,far:span*9})
    sun.shadow.camera.updateProjectionMatrix()
  }
  function fit() {
    const pivot = center.clone().add(offset)
    const dir = xyz().setFromSphericalCoords(1,Math.PI/2-pitch,yaw)
    free.position.copy(pivot).add(dir)
    free.lookAt(pivot)
    const inverse = free.quaternion.clone().invert()
    const slope = Math.tan(T.MathUtils.degToRad(free.fov/2))
    const margin = canvas.clientHeight < 360 ? .83 : .72
    let distance = span
    for (const point of corners) {
      const v = point.clone().sub(center).applyQuaternion(inverse)
      distance = Math.max(distance,v.z+Math.max(Math.abs(v.x)/free.aspect/.93,Math.abs(v.y)/margin)/slope)
    }
    free.position.copy(pivot).addScaledVector(dir,distance*zoom)
    free.far = Math.max(1000,span*200)
    free.updateProjectionMatrix()
    free.updateMatrixWorld()
    world.fog.density = .15/(distance*zoom)
  }
  function geometry(time,selected,director) {
    outline.visible = false
    for (const mesh of batches.values()) mesh.count = 0
    const m = new T.Matrix4(), sub = new T.Matrix4()
    scene.objects.forEach((o,i)=>{
      const p = objectAt(o,time)
      if (!p.visible) return
      const pos = vec(p.position), q = new T.Quaternion().fromArray(p.rotation)
      if (director && selected!==i && Math.max(...p.size)>span*.58 && Math.min(...p.size)<span*.15) {
        const axis = p.size.indexOf(Math.min(...p.size))
        const normal = xyz().setComponent(axis,1).applyQuaternion(q)
        if (free.position.clone().sub(pos).dot(normal)*center.clone().sub(pos).dot(normal)<0) return
      }
      // Frame the set on its plinth in orbit mode. The full reference floor
      // remains intact for every camera view, export and explicit selection.
      const size = vec(p.size)
      if (director && selected!==i && o.source==='assumed' && o.kind==='plane') {
        const footprint = new T.Box3().setFromPoints(corners)
        const extents = footprint.getSize(xyz())
        size.x = Math.min(size.x, extents.x+.45+2*Math.abs(pos.x-center.x))
        size.z = Math.min(size.z, extents.z+.45+2*Math.abs(pos.z-center.z))
      }
      m.compose(pos,q,size)
      if (director && selected===i) {
        outline.visible=true
        m.decompose(outline.position,outline.quaternion,outline.scale)
        outline.scale.multiplyScalar(1.012)
      }
      for (const part of models[i]) {
        const mesh = batches.get(part.type)
        mesh.setMatrixAt(mesh.count,sub.multiplyMatrices(m,part.matrix))
        mesh.setColorAt(mesh.count,part.color)
        mesh.userData.ids[mesh.count++] = i
      }
    })
    for (const mesh of batches.values()) {
      mesh.visible = mesh.count>0
      if (mesh.visible) {
        mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true
        mesh.boundingSphere = null
      }
    }
  }
  function cameras(shot,time,aspect) {
    let n = 0
    const labels = []
    for (const s of scene.shots) {
      const on = s===shot
      if (!on && n>=24) continue
      const c = cameraAt(s,on ? time : s.start)
      const {group,lens,top,beam,light} = guides[n] ?? (guides[n]=newGuide())
      n++
      group.visible = true
      group.position.fromArray(c.position)
      group.quaternion.setFromRotationMatrix(new T.Matrix4().lookAt(group.position,vec(c.target),vec(c.up)))
      const scale = span*.105
      group.scale.setScalar(scale)
      top.material = lens.material = on ? hot : neutral
      beam.material = wires[Number(on)]
      light.visible = on
      const depth = group.position.distanceTo(vec(c.target))*(on ? .46 : .26)
      const half = Math.min(span*.3,Math.tan(T.MathUtils.degToRad(c.fov/2))*depth)
      beam.scale.set(half*aspect/scale,half/scale,depth/scale)
      labels.push({s,point:group.position.clone().project(free)})
    }
    for (;n<guides.length;n++) guides[n].group.visible=false
    return labels
  }
  function render(sc,shot,t,aspect,director,show,selected,travel=1) {
    prepare(sc)
    grid.visible = director
    rig.visible = director && show
    let labels = []
    if (director) {
      free.aspect = canvas.width/canvas.height
      fit()
      if (show) labels = cameras(shot,t,aspect)
      active = free
      if (travel < 1) {
        // Dolly from the shot into the orbit view in world coordinates. Keep
        // the projection centred and crop the source gate like object-fit:cover.
        const key=cameraAt(shot,t)
        place(perspective,key)
        const fromFov=key.orthoHeight ? 32 : key.fov
        const crop=Math.min(1,aspect/free.aspect)
        const start=2*Math.atan(Math.tan(fromFov*Math.PI/360)*crop)*180/Math.PI
        perspective.fov=start+(free.fov-start)*travel
        perspective.aspect=free.aspect
        perspective.far=free.far
        perspective.position.lerp(free.position,travel)
        perspective.quaternion.slerp(free.quaternion,travel)
        perspective.updateProjectionMatrix()
        perspective.updateMatrixWorld()
        rig.visible=false
        grid.visible=travel>.35
        grid.material.opacity=clamp((travel-.35)/.55,0,1)
        active=perspective
      } else grid.material.opacity=1
    } else {
      const c = cameraAt(shot,t)
      active = c.orthoHeight ? ortho : perspective
      active.far = 2000
      place(active,c)
      projectLens(active,c,aspect)
      world.fog.density = 0
    }
    geometry(t,selected,director)
    renderer.render(world,active)
    return labels
  }
  return {
    home,
    // Only while the editor is hidden. Share the existing GPU context with
    // the poster and never write preview camera poses to the project.
    poster(sc,out,travel,azimuth,elevation,seconds) {
      prepare(sc)
      yaw=azimuth
      pitch=elevation
      zoom=1.04
      offset.set(0,-.02,-.88)
      if (canvas.width!==out.width || canvas.height!==out.height) renderer.setSize(out.width,out.height,false)
      renderer.setViewport(0,0,out.width,out.height)
      const first=sc.shots[0]
      render(sc,first,Math.min(first.end,seconds),9/16,true,false,-1,travel)
      const ctx=out.getContext('2d')
      ctx.clearRect(0,0,out.width,out.height)
      ctx.drawImage(canvas,0,0)
    },
    draw(...args) {
      const d = Math.min(devicePixelRatio,2,1700/Math.max(canvas.clientWidth,canvas.clientHeight))
      const w = Math.max(1,Math.round(canvas.clientWidth*d)), h = Math.max(1,Math.round(canvas.clientHeight*d))
      if (canvas.width!==w || canvas.height!==h) renderer.setSize(w,h,false)
      renderer.setViewport(0,0,w,h)
      return render(...args)
    },
    thumbnail(sc,shot,aspect,thumb) {
      const w = Math.max(1,Math.round(Math.min(256,canvas.width,canvas.height*aspect,192*aspect)))
      const h = Math.max(1,Math.round(w/aspect))
      renderer.setViewport(0,0,w,h)
      render(sc,shot,shot.start,aspect,false,false,-1)
      thumb.width=w
      thumb.height=h
      thumb.getContext('2d').drawImage(canvas,0,canvas.height-h,w,h,0,0,w,h)
    },
    orbit(dx,dy) { yaw-=dx*.008; pitch=clamp(pitch+dy*.008,.03,1.55) },
    zoom(factor,dx=0,dy=0) {
      zoom=clamp(zoom*factor,.12,4)
      const k = 2*free.position.distanceTo(center.clone().add(offset))*Math.tan(T.MathUtils.degToRad(free.fov/2))/canvas.clientHeight
      offset.add(new T.Vector3(-dx*k,dy*k,0).applyQuaternion(free.quaternion))
    },
    pick(x,y) {
      ray.setFromCamera({x,y},active)
      const hit = ray.intersectObjects([...batches.values()].filter(b=>b.visible),false)[0]
      return hit ? hit.object.userData.ids[hit.instanceId] : -1
    }
  }
}
