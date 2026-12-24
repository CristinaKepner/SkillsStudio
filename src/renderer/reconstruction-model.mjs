import * as THREE from '../../node_modules/three/build/three.module.js'

export const clamp = THREE.MathUtils.clamp
export const vec = a => new THREE.Vector3().fromArray(a)
const identity = [0, 0, 0, 1]
const vertical = [0, 1, 0]
const lerp = (a, b, u) => a.map((v, i) => THREE.MathUtils.lerp(v, b[i], u))

// Last timestamp <= t. Used for both half-open cuts and keyframe segments.
function floorIndex(rows, key, t) {
  let lo = 0, hi = rows.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (rows[mid][key] <= t) lo = mid + 1
    else hi = mid
  }
  return lo - 1
}

export function cutsOf(program) {
  return (program?.scenes ?? []).flatMap((scene, s) =>
    (scene.shots ?? []).flatMap((shot, k) => shot.end > shot.start && shot.camera?.length
      ? [{ s, k, start: shot.start, end: shot.end }] : []))
}
export const cutAt = (cuts, t) => Math.max(0, floorIndex(cuts, 'start', t))
function segment(rows, t) {
  const i = Math.max(0, floorIndex(rows, 't', t))
  const a = rows[i], b = rows[i + 1] || a
  return [a, b, b === a ? 0 : clamp((t - a.t) / (b.t - a.t), 0, 1)]
}

export function cameraAt(shot, t) {
  const [a, b, u] = segment(shot.camera, clamp(t, shot.start, shot.end))
  const up = vec(lerp(a.up ?? vertical, b.up ?? vertical, u))
  return {
    t, position: lerp(a.position, b.position, u), target: lerp(a.target, b.target, u),
    fov: THREE.MathUtils.lerp(a.fov, b.fov, u),
    ...((a.gateOffset || b.gateOffset) && {gateOffset: lerp(a.gateOffset ?? [0,0], b.gateOffset ?? [0,0], u)}),
    ...(a.orthoHeight && {orthoHeight: THREE.MathUtils.lerp(a.orthoHeight, b.orthoHeight ?? a.orthoHeight, u)}),
    up: up.lengthSq() > 1e-9 ? up.normalize().toArray() : vertical.slice()
  }
}

export function objectAt(obj, t) {
  if (!obj.keys?.length) return { position: obj.position, rotation: obj.rotation ?? identity, size: obj.size, visible: obj.visible !== false }
  const [a, b, u] = segment(obj.keys, t)
  const qa = a.rotation ?? obj.rotation ?? identity
  const qb = b.rotation ?? obj.rotation ?? identity
  const rotation = qa === qb ? qa : new THREE.Quaternion().fromArray(qa)
    .slerp(new THREE.Quaternion().fromArray(qb), u).normalize().toArray()
  return {
    position: lerp(a.position, b.position, u), rotation,
    size: lerp(a.size ?? obj.size, b.size ?? obj.size, u),
    visible: (a.visible ?? obj.visible) !== false
  }
}

export function visibleAt(obj, t) {
  const keys = obj.keys
  return ((keys?.length ? keys[Math.max(0, floorIndex(keys, 't', t))].visible : undefined) ?? obj.visible) !== false
}

export function frameTime(t) {
  return Math.round(t * 1e7) / 1e7
}

export function setKey(rows, key) {
  const index = floorIndex(rows, 't', key.t + 1e-6)
  const copy = rows.slice()
  if (index >= 0 && Math.abs(rows[index].t - key.t) <= 1e-6) {
    copy[index] = { ...rows[index], ...key, t: rows[index].t }
  } else copy.splice(index + 1, 0, key)
  return copy
}

// Move the source dolly, aim and roll into the destination's opening camera frame.
// Preserve opening composition, scaling travel by the new focus distance.
export function transferMove(src, dest) {
  const a = cameraAt(src, src.start), b = cameraAt(dest, dest.start)
  const frame = c => new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().lookAt(vec(c.position), vec(c.target), vec(c.up)))
  const rotation = frame(b).multiply(frame(a).invert())
  const distance = c => Math.max(0.01, vec(c.position).distanceTo(vec(c.target)))
  const factor = distance(b) / distance(a)
  const point = (key, field) => vec(key[field]).sub(vec(a[field]))
    .multiplyScalar(factor).applyQuaternion(rotation).add(vec(b[field])).toArray()
  const times = [src.start, ...src.camera.filter(c => c.t > src.start && c.t < src.end).map(c => c.t), src.end]
  return times.map(t => {
    const c = cameraAt(src, t)
    return {
      t: t === src.end ? dest.end : dest.start + (t - src.start) / (src.end - src.start) * (dest.end - dest.start),
      position: point(c, 'position'), target: point(c, 'target'),
      up: vec(c.up).applyQuaternion(rotation).normalize().toArray(),
      ...((b.gateOffset || c.gateOffset || a.gateOffset) && {gateOffset: [0,1].map(i =>
        (b.gateOffset?.[i] ?? 0) + (c.gateOffset?.[i] ?? 0) - (a.gateOffset?.[i] ?? 0))}),
      ...(b.orthoHeight && {orthoHeight: b.orthoHeight * (c.orthoHeight ?? 1) / (a.orthoHeight ?? 1)}),
      fov: clamp(b.fov + c.fov - a.fov, 1, 175)
    }
  })
}

export function animateObject(obj, start, time, pose) {
  const keys = obj.keys?.length ? obj.keys : [{ t:start, ...objectAt(obj,start) }]
  const { shared, ...track } = obj
  return { ...track, keys:setKey(keys,{ ...pose,t:time }) }
}

export const sharedProp = obj => obj?.shared === true && !obj.keys?.length

// A static prop has one transform per set. Switching lenses must not implicitly
// insert a key, otherwise preceding shots still show the original layout.
export function updateObjectPose(obj, start, time, pose) {
  if (!sharedProp(obj)) return animateObject(obj, start, time, pose)
  const { position, size, rotation } = pose
  return { ...obj, position, size, rotation }
}

// Full local extents used by the vision fit. Only ratios are applied, so
// custom proportions and independently scaled keyframes survive pose edits.
const actorSize = {
  stand:[.5,1.72,.36], sit:[.55,1.25,.78], walk:[.52,1.72,.65],
  run:[.55,1.6,1.02], crouch:[.58,1.05,.8], lie:[.58,.38,1.75]
}
const validPose = pose => typeof pose === 'string' && Object.hasOwn(actorSize,pose)
export function editablePose(obj) {
  if (obj?.source !== 'vision' || !['actor','person','dog','cat'].includes(obj.role)) return null
  return validPose(obj.pose) ? obj.pose : 'stand'
}

export function changePose(obj, pose) {
  const current = editablePose(obj)
  if (!current || !validPose(pose) || current === pose) return obj
  const animal = obj.role === 'cat' || obj.role === 'dog'
  const dimensions = p => animal
    ? [1, p === 'lie' ? .6 : p === 'crouch' ? .75 : 1, p === 'sit' ? .75 : 1]
    : actorSize[p]
  const from = dimensions(current)
  const ratio = dimensions(pose).map((v,i) => v / from[i])
  function resize(frame) {
    const before = frame.size ?? obj.size
    const size = before.map((v,i) => v * ratio[i])
    // Project all three half-extents onto world Y to support tilted tracks.
    const rotation = new THREE.Quaternion().fromArray(frame.rotation ?? obj.rotation ?? identity)
    const axis = vec(vertical).applyQuaternion(rotation.invert()).toArray()
    const dy = axis.reduce((sum,v,i) => sum + Math.abs(v)*(size[i]-before[i])/2, 0)
    const position = frame.position.slice()
    position[1] += dy
    return { ...frame, position, ...(frame.size && { size }) }
  }
  return { ...resize(obj), pose, ...(obj.keys && { keys:obj.keys.map(resize) }) }
}

// Reuse every untouched scene, object and shot, including their animation arrays.
export function replaceTrack(program, s, field, index, value) {
  const scenes = program.scenes.slice()
  const scene = scenes[s]
  const rows = scene[field]?.slice() ?? []
  rows[index] = value
  scenes[s] = { ...scene, [field]: rows }
  return { ...program, scenes }
}
