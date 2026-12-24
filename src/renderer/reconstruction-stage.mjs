import * as THREE from '../../node_modules/three/build/three.module.js'
import { cameraAt, vec, clamp } from './reconstruction-model.mjs'
import { createPartLibrary, unitGeometries } from './reconstruction-geometry.mjs'
export { unitGeometries }

const rad = THREE.MathUtils.degToRad
const ramp = THREE.MathUtils.smoothstep
const white = new THREE.Color('#fafafa')
const ink = new THREE.Color('#394455')
const accent = 0xff623d
const yAxis = new THREE.Vector3(0, 1, 0)
const zero = new THREE.Vector3()
const unit = new THREE.Quaternion()

// Rest pose faces +Z. Dimensions are normalized to a centered, full-height box.
// Joint caps and tapered limb segments stay distinct even in a wide shot.
function mannequin() {
  const parts = []
  function part(type, center, size, shade = 1, rotation = unit) {
    parts.push({ type, shade, matrix: new THREE.Matrix4().compose(vec(center), rotation, vec(size)) })
  }
  function link(a, b, w, d, shade) {
    // Rotate in metres so slanted arms and knees retain a round cross-section.
    const dims = new THREE.Vector3(.57,1.75,.32)
    const delta = vec(b).sub(vec(a)).multiply(dims)
    const length = delta.length()
    const matrix = new THREE.Matrix4().compose(vec(a).lerp(vec(b),.5).multiply(dims),
      new THREE.Quaternion().setFromUnitVectors(yAxis,delta.normalize()), new THREE.Vector3(w*dims.x,length,d*dims.z))
    matrix.premultiply(new THREE.Matrix4().makeScale(1/dims.x,1/dims.y,1/dims.z))
    parts.push({ type:'limb',shade:shade ?? 1,matrix })
  }
  part('ball', [0, .434, 0], [.37, .132, .78])
  part('ball', [0, .413, .093], [.285, .088, .58], .96)
  part('ball', [0, .421, .397], [.069, .024, .15], .88)
  part('tube', [0, .357, 0], [.17, .073, .35], .54)
  part('limb', [0, .205, 0], [.65, .18, .8])
  part('ball', [0, .275, 0], [.72, .128, .87])
  part('ball', [0, .109, 0], [.49, .143, .65], .73)
  part('ball', [0, .036, 0], [.57, .123, .79], .98)
  for (const s of [-1, 1]) {
    const shoulder = [s*.349, .273, 0], elbow = [s*.425, .108, -.067], wrist = [s*.444, -.033, .085]
    const hip = [s*.147, .006, 0], knee = [s*.178, -.218, .04], ankle = [s*.21, -.445, -.056]
    for (const p of [shoulder, elbow, wrist, hip, knee, ankle]) {
      const r = p === wrist ? .08 : p === shoulder ? .153 : .118
      part('ball', p, [r, r*.36, r*1.95], .42)
    }
    link(elbow, shoulder, .153, .32)
    link(wrist, elbow, .128, .28)
    part('ball', [s*.446, -.074, .127], [.098, .086, .287])
    link(knee, hip, .239, .55)
    link(ankle, knee, .184, .39)
    part('ball', [s*.21, -.472, .077], [.18, .056, .84], .81)
  }
  return parts
}
const figure = mannequin()

function buildGuide() {
  const group = new THREE.Group()
  const camera = new THREE.Group()
  const cone = new THREE.Group()
  const corners = new THREE.Float32BufferAttribute(new Float32Array(8*3), 3)
  const edges = new THREE.BufferGeometry().setAttribute('position', corners)
  edges.setIndex([4,5,5,6,6,7,7,4, 0,4,1,5,2,6,3,7, 0,1,1,2,2,3,3,0])
  cone.add(new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: accent })))
  const glass = new THREE.BufferGeometry().setAttribute('position', corners)
  glass.setIndex([0,4,5,0,5,1,1,5,6,1,6,2,2,6,7,2,7,3,3,7,4,3,4,0])
  cone.add(new THREE.Mesh(glass, new THREE.MeshBasicMaterial({
    color: accent, transparent: true, opacity: .075, side: THREE.DoubleSide, depthWrite: false
  })))
  for (const mesh of cone.children) mesh.frustumCulled = false
  function setGate(key, aspect) {
    const [x,y] = key.gateOffset ?? [0,0]
    for (let i = 0; i < 4; ++i) {
      const u = (i === 0 || i === 3 ? -1 : 1) + 2*x/aspect
      const v = (i < 2 ? -1 : 1) + 2*y
      corners.setXYZ(i, key.orthoHeight ? u : 0, key.orthoHeight ? v : 0, 0)
      corners.setXYZ(i+4, u, v, -1)
    }
    corners.needsUpdate = true
  }
  const body = new THREE.Mesh(new THREE.BoxGeometry(.75,.52,.77), new THREE.MeshStandardMaterial({ color: ink }))
  body.position.z = .54
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(.24,.2,.31,20), new THREE.MeshBasicMaterial({ color: accent }))
  lens.rotation.x = Math.PI / 2
  const handle = new THREE.Mesh(new THREE.BoxGeometry(.32,.13,.36), body.material)
  handle.position.set(0,.31,.6)
  camera.add(body, lens, handle)
  const path = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: accent }))
  const points = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: accent, size: 5, sizeAttenuation: false }))
  const axis = new THREE.ArrowHelper(new THREE.Vector3(0,0,-1), zero, 1, accent)
  group.add(cone, camera, path, points, axis)
  return { group, cone, camera, path, points, axis, setGate }
}

// Gate offsets are positive right/up, measured in units of frame height.
export function projectLens(cam, key, aspect) {
  const [dx, dy] = key.gateOffset ?? [0,0]
  if (cam.isOrthographicCamera) {
    const h = key.orthoHeight
    cam.left = h * (dx - aspect / 2)
    cam.right = h * (dx + aspect / 2)
    cam.bottom = h * (dy - .5)
    cam.top = h * (dy + .5)
  } else {
    cam.aspect = aspect
    cam.fov = key.fov
  }
  cam.updateProjectionMatrix()
  if (cam.isPerspectiveCamera && (dx || dy)) {
    cam.projectionMatrix.elements[8] += 2 * dx / aspect
    cam.projectionMatrix.elements[9] += 2 * dy
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert()
  }
}

export function makeStage(canvas, aspect) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  const world = new THREE.Scene()
  world.background = new THREE.Color('#d7dee5')
  const view = new THREE.PerspectiveCamera(43, aspect, .015, 500)
  const perspective = view.clone(), ortho = new THREE.OrthographicCamera()
  const sun = new THREE.DirectionalLight(0xfff4df, 2.1)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024,1024)
  sun.shadow.bias = -.00025
  sun.shadow.normalBias = .012
  sun.shadow.radius = 3
  const fill = new THREE.DirectionalLight(0xd9edff, .65)
  fill.position.set(4,3,-5)
  world.add(new THREE.HemisphereLight(0xf4f9ff, 0x9dabbc, 1.68), sun, sun.target, fill)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1,1), new THREE.MeshStandardMaterial({ color: 0xc5ccd4 }))
  floor.receiveShadow = true
  floor.rotation.x = -Math.PI / 2
  // Short segments also render correctly on software WebGL when a grid line
  // extends behind the eye. Fade the survey grid towards the horizon.
  const vertices = [], gridColors = []
  for (let x=-18; x<18; x++) for (let z=-18; z<18; z++) {
    const fade = 1 - ramp(Math.hypot(x,z),4,18)
    if (fade <= 0) continue
    vertices.push(x,0,z,x+1,0,z, x,0,z,x,0,z+1)
    for (const axis of [z,x]) for (let n=0; n<2; n++) gridColors.push(.15,.22,.3,(axis ? .21 : .38)*fade)
  }
  const lattice = new THREE.BufferGeometry()
  lattice.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3))
  lattice.setAttribute('color',new THREE.Float32BufferAttribute(gridColors,4))
  const grid = new THREE.LineSegments(lattice,new THREE.LineBasicMaterial({vertexColors:true,transparent:true,depthWrite:false}))
  const outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry()), new THREE.LineBasicMaterial({ color: 0x007fa5 }))
  const g = buildGuide()
  const otherViews = new THREE.LineSegments(new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color:0x176394, transparent:true, opacity:.82, depthWrite:false }))
  world.add(floor, grid, g.group, outline, otherViews)
  const geometries = unitGeometries()
  const partsFor = createPartLibrary(geometries)
  const surface = new THREE.MeshStandardMaterial({ roughness: .71, metalness: .045 })
  const batches = {}
  const matrix = new THREE.Matrix4(), sub = new THREE.Matrix4(), tint = new THREE.Color()
  const ray = new THREE.Raycaster()
  let sceneRef, shotRef, colors, models, poses, lengths, center, extent, distance, yaw, pitch, focus, floorY
  const calcEye = () => new THREE.Vector3().setFromSphericalCoords(distance, pitch, yaw).add(focus)
  function home() {
    focus = center.clone()
    distance = extent * 2.55
    const opening = cameraAt(shotRef, shotRef.start)
    const side = vec(opening.position).sub(vec(opening.target))
    yaw = Math.atan2(side.x, side.z) + 1.05
    pitch = 1.05
  }
  function setScene(scene, objects) {
    sceneRef = scene
    colors = objects.map(o => /^#[0-9a-f]{6}$/i.test(o.color) ? new THREE.Color(o.color)
      : o.kind === 'person' ? white : new THREE.Color(o.kind === 'plane' ? '#bdc6cc' : '#dde2e6'))
    models = objects.map(o => partsFor(o) ?? (o.kind === 'person' ? figure : null))
    const counts = Object.fromEntries(Object.keys(geometries).map(type => [type, 0]))
    for (const [i, obj] of objects.entries()) {
      if (models[i]) for (const part of models[i]) counts[part.type]++
      else counts[kind(obj)]++
    }
    for (const [key, n] of Object.entries(counts)) {
      const prev = batches[key]
      if (!n || (prev && prev.instanceMatrix.count >= n)) continue
      if (prev) { world.remove(prev); prev.dispose() }
      const mesh = new THREE.InstancedMesh(geometries[key], surface, n)
      mesh.castShadow = mesh.receiveShadow = true
      mesh.frustumCulled = false
      mesh.userData.ids = []
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      batches[key] = mesh
      world.add(mesh)
    }
  }
  function kind(o) { return o.kind === 'sphere' ? 'ball' : o.kind === 'cylinder' ? 'tube' : 'box' }
  function put(type, transform, color, index) {
    const mesh = batches[type]
    mesh.setMatrixAt(mesh.count, transform)
    mesh.setColorAt(mesh.count, color)
    mesh.userData.ids[mesh.count++] = index
  }
  // One line batch for the other cameras, independent of preview resolution.
  // Only the active shot gets a full-length frustum and motion path.
  function showSetup(shot) {
    const points = []
    if (sceneRef.space || sceneRef.objects?.some(o => o.shared)) {
      for (const other of sceneRef.shots) {
        if (other === shot) continue
        const c = cameraAt(other, other.start)
        const eye = vec(c.position)
        const basis = new THREE.Matrix4().lookAt(eye, vec(c.target), vec(c.up))
        const depth = Math.min(extent*.16, Math.max(.12, eye.distanceTo(vec(c.target))*.25))
        const half = depth * .32
        const width = half * Math.min(2, Math.max(.6, aspect))
        const corners = [[-1,1],[1,1],[1,-1],[-1,-1]].map(([x,y]) =>
          new THREE.Vector3(x*width, y*half, -depth).applyMatrix4(basis).add(eye))
        corners.forEach((a,i) => points.push(eye,a,a,corners[(i+1)%4]))
        const top = new THREE.Vector3(0,half*1.65,-depth).applyMatrix4(basis).add(eye)
        points.push(corners[0],top,top,corners[1])
      }
    }
    otherViews.geometry.dispose()
    otherViews.geometry = new THREE.BufferGeometry().setFromPoints(points)
  }
  function setShot(shot, preserve) {
    const start = cameraAt(shot, shot.start)
    const anchor = vec(start.target)
    const bounds = new THREE.Box3().expandByPoint(anchor)
    const trail = shot.camera.map(c => vec(c.position))
    for (const p of trail) bounds.expandByPoint(p)
    const radius = Math.max(1.8, bounds.getSize(new THREE.Vector3()).length())
    floorY = Infinity
    for (const p of poses) {
      if (!p) continue
      const at = vec(p.position)
      if (at.distanceTo(anchor) > Math.max(5, radius * 1.55)) continue
      const half = vec(p.size).multiplyScalar(.5)
      if (half.length() < radius) {
        bounds.expandByPoint(at.clone().sub(half))
        bounds.expandByPoint(at.clone().add(half))
      }
      if (half.y < radius) floorY = Math.min(floorY, at.y - half.y)
    }
    floorY = Number.isFinite(floorY) ? Math.min(floorY, anchor.y - .02) - .01 : anchor.y - 1.3
    center = bounds.getCenter(new THREE.Vector3())
    extent = Math.max(2.2, bounds.getSize(new THREE.Vector3()).length() * .56)
    const scale = Math.max(1, 10 ** Math.floor(Math.log10(extent / 3)))
    floor.scale.setScalar(Math.max(extent * 120, 300))
    floor.position.set(center.x, floorY, center.z)
    grid.position.set(Math.round(center.x/scale)*scale, floorY+.006*scale, Math.round(center.z/scale)*scale)
    grid.scale.setScalar(scale)
    sun.target.position.copy(anchor)
    sun.position.copy(anchor).addScaledVector(new THREE.Vector3(-1,2,1), extent * 2)
    const r = Math.max(4, extent * 1.23)
    Object.assign(sun.shadow.camera, { left:-r, right:r, top:r, bottom:-r, near:.02, far:extent*10 })
    sun.shadow.camera.updateProjectionMatrix()
    for (const node of [g.path, g.points]) {
      node.geometry.dispose()
      node.geometry = new THREE.BufferGeometry().setFromPoints(node === g.path ? trail :
        trail.filter((_, i) => i % Math.max(1, Math.ceil(trail.length / 20)) === 0 || i === trail.length - 1))
    }
    lengths = trail.length
    showSetup(shot)
    shotRef = shot
    if (!preserve || !focus) home()
  }
  function draw(scene, shot, t, frames, { director = false, intro = 1, selected = -1, guides = true, preserve = false } = {}) {
    const objects = scene.objects ?? []
    const changed = scene !== sceneRef
    if (changed) setScene(scene, objects)
    poses = frames
    if (changed || shotRef !== shot) setShot(shot, preserve)
    const c = cameraAt(shot, t)
    const target = vec(c.target)
    const shotCam = c.orthoHeight ? ortho : perspective
    shotCam.position.fromArray(c.position)
    shotCam.up.fromArray(c.up)
    shotCam.lookAt(target)
    shotCam.near = Math.max(.005, Math.min(.03, extent / 500))
    shotCam.far = Math.max(500, extent * 125)
    projectLens(shotCam, c, aspect)
    const fly = ramp(intro, .18, .96)
    if (director) {
      const ratio = canvas.width / canvas.height
      const end = calcEye()
      view.aspect = ratio
      view.near = shotCam.near
      view.far = Math.max(shotCam.far, distance * 5)
      view.position.lerpVectors(shotCam.position, end, fly)
      view.up.copy(shotCam.up).lerp(yAxis, fly).normalize()
      view.lookAt(target.clone().lerp(focus, fly))
      const startFov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(rad(c.fov / 2)) * Math.max(1, aspect / ratio)))
      view.fov = THREE.MathUtils.lerp(startFov, Math.max(43, THREE.MathUtils.radToDeg(2 * Math.atan(.4/ratio))), fly)
      const gateOffset = c.gateOffset?.map(v => v * (1 - fly) * Math.min(1, ratio / aspect))
      projectLens(view, { fov: view.fov, gateOffset }, ratio)
    }
    const active = director ? view : shotCam
    floor.visible = true
    grid.visible = director && guides
    g.group.visible = director && guides && fly > .01
    otherViews.visible = g.group.visible && intro > .74 && otherViews.geometry.attributes.position.count > 0
    if (g.group.visible) {
      const d = Math.max(.1, shotCam.position.distanceTo(target))
      const depth = Math.min(d*.82, extent*.91) * ramp(intro,.18,.59)
      const h = c.orthoHeight ? c.orthoHeight * .5 : Math.tan(rad(c.fov / 2))*depth
      g.setGate(c, aspect)
      for (const item of [g.camera, g.cone]) {
        item.position.copy(shotCam.position)
        item.quaternion.copy(shotCam.quaternion)
      }
      g.camera.scale.setScalar(Math.min(d*.2, extent*.11) * ramp(intro,.22,.46))
      g.cone.scale.set(h*aspect, h, depth)
      g.axis.position.copy(shotCam.position)
      g.axis.setDirection(shotCam.getWorldDirection(new THREE.Vector3()))
      g.axis.setLength(depth*1.14, depth*.055, depth*.035)
      const reveal = ramp(intro,.33,.82)
      g.path.geometry.setDrawRange(0, Math.ceil(lengths*reveal))
      g.points.geometry.setDrawRange(0, Math.ceil(g.points.geometry.attributes.position.count*reveal))
    }
    outline.visible = false
    for (const mesh of Object.values(batches)) mesh.count = 0
    const eye = view.position
    for (const [i, p] of poses.entries()) {
      if (!p) continue
      const obj = objects[i]
      const size = vec(p.size)
      const pos = vec(p.position)
      const q = new THREE.Quaternion().fromArray(p.rotation)
      // Open up near walls and ceilings in the dollhouse view only.
      if (director && fly > .4 && i !== selected && obj.kind !== 'person' && Math.max(...p.size) > extent*.75) {
        if (obj.kind === 'sphere' && Math.max(...p.size) > extent*25) continue
        const local = eye.clone().sub(pos).applyQuaternion(q.clone().invert())
        const inside = focus.clone().sub(pos).applyQuaternion(q.clone().invert())
        const axis = p.size.indexOf(Math.min(...p.size))
        if (local.getComponent(axis)*inside.getComponent(axis) < 0 && Math.min(...p.size) < extent*.18) continue
      }
      matrix.compose(pos, q, size)
      if (i === selected && director) {
        outline.visible = true
        outline.position.copy(pos)
        outline.quaternion.copy(q)
        outline.scale.copy(size).multiplyScalar(1.015)
      }
      if (models[i]) {
        for (const part of models[i]) put(part.type, sub.multiplyMatrices(matrix, part.matrix), tint.copy(colors[i]).multiplyScalar(part.shade), i)
      } else put(kind(obj), matrix, colors[i], i)
    }
    for (const mesh of Object.values(batches)) {
      mesh.visible = mesh.count > 0
      if (!mesh.visible) continue
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true
      mesh.boundingSphere = null
    }
    renderer.render(world, active)
  }
  return {
    draw, home,
    resize(w, h) { renderer.setSize(w, h, false) },
    orbit(dx, dy, pan) {
      if (pan) {
        const k = 2 * distance * Math.tan(rad(view.fov*.5)) / canvas.clientHeight
        focus.add(new THREE.Vector3(-dx*k,dy*k,0).applyQuaternion(view.quaternion))
      } else {
        yaw -= dx*.007
        pitch = clamp(pitch-dy*.007, .035, Math.PI-.035)
      }
    },
    zoom(dy) { distance = clamp(distance * Math.exp(dy*.001), .08, extent*24) },
    frame(index) {
      const p = poses[index]
      if (!p) return home()
      focus = vec(p.position)
      distance = Math.max(.6, vec(p.size).length()*1.67)
    },
    camera() { return { position: view.position.toArray(), target: focus.toArray(), up:[0,1,0], fov:view.fov } },
    pick(x,y) {
      ray.setFromCamera({ x,y }, view)
      const hit = ray.intersectObjects(Object.values(batches).filter(b => b.visible), false)[0]
      return hit ? hit.object.userData.ids[hit.instanceId] : -1
    },
    dispose() {
      const resources = new Set([surface, ...Object.values(geometries)])
      world.traverse(node => {
        if (node.isInstancedMesh) node.dispose()
        if (node.geometry) resources.add(node.geometry)
        if (node.material) resources.add(node.material)
      })
      for (const item of resources) item.dispose()
      sun.shadow.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    }
  }
}
