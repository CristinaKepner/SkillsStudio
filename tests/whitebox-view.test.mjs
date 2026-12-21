import test from 'node:test'
import assert from 'node:assert/strict'
import { cutsOf, cutAt, cameraAt, objectAt, setKey, animateObject, replaceTrack, transferMove, frameTime, visibleAt } from '../src/renderer/reconstruction-model.mjs'
import { frameCount, webmWriter } from '../src/renderer/reconstruction-video.mjs'
import { unitGeometries, projectLens } from '../src/renderer/reconstruction-stage.mjs'
import { OrthographicCamera, PerspectiveCamera, Vector3 } from 'three'
import { lift } from '../src/main/reconstruction/geometry.mjs'

const key = (t,x) => ({t,position:[x,1,4],target:[0,1,0],fov:40+x})
const first = { start:0,end:3,camera:[key(.5,0),key(2.5,2)] }
const second = { start:3,end:9,camera:[{ t:3,position:[8,1,0],target:[0,1,0],fov:26 }] }
const actor = { kind:'person',position:[0,1,0],size:[.6,2,.3] }

test('shifted and orthographic shots retain the frame across depth, edits and camera switches', () => {
  const aspect = 16/9
  for (const ortho of [true,false]) {
    const cam = ortho ? new OrthographicCamera() : new PerspectiveCamera()
    const a = { ...key(0,0), gateOffset:[.2,-.3], ...(ortho && {orthoHeight:6}) }
    const b = { ...a, t:2, gateOffset:[.4,.1], ...(ortho && {orthoHeight:2}) }
    const shot = { start:0, end:2, camera:[a,b] }
    const pose = cameraAt(shot,1)
    cam.position.fromArray(pose.position)
    cam.lookAt(...pose.target)
    cam.updateMatrixWorld()
    for (const lens of [pose, {...pose, gateOffset:undefined}, pose]) {
      projectLens(cam,lens,aspect)
      for (const d of [2,5,23]) for (const [x,y] of [[0,0],[1,1],[.5,.5],[.1,.75]]) {
        const xyz = new Vector3().fromArray(lift(lens,aspect,x,y,d))
        const ndc = xyz.clone().project(cam)
        assert.ok(Math.abs(ndc.x - (x*2-1)) < 1e-6)
        assert.ok(Math.abs(ndc.y - (1-y*2)) < 1e-6)
        assert.ok(ndc.unproject(cam).distanceTo(xyz) < 1e-7)
      }
    }
    const applied = transferMove(first,shot)
    assert.deepEqual(applied[0].gateOffset,a.gateOffset)
    assert.equal(applied[0].orthoHeight,a.orthoHeight)
  }
})

test('cuts use absolute seconds, skip empty scenes and switch on the exact cut', () => {
  assert.deepEqual(cutsOf(null),[])
  const cuts = cutsOf({scenes:[{shots:[]},{shots:[first,second]}]})
  assert.equal(cuts[0].s,1)
  assert.equal(cutAt(cuts,2.9999),0)
  assert.equal(cutAt(cuts,3),1)
  assert.equal(cutAt(cuts,9),1)
  assert.equal(cameraAt(first,0).fov,40)
  assert.equal(cameraAt(first,1.5).position[0],1)
  assert.equal(cameraAt(first,3).fov,42)
})

test('visibility changes at key time and rotation uses quaternion interpolation', () => {
  const item = {...actor,keys:[
    { t:3,position:[0,1,0],visible:false },
    { t:5,position:[2,1,0],visible:true,rotation:[0,1,0,0] }
  ]}
  assert.equal(objectAt(item,4).visible,false)
  assert.ok(Math.abs(objectAt(item,4).rotation[1]-Math.SQRT1_2)<1e-6)
  assert.equal(objectAt(item,5).visible,true)
  assert.deepEqual(objectAt(item,7).position,[2,1,0])
})

test('editing a static actor anchors the opening pose without mutating the program', () => {
  const program = {scenes:[{shots:[first]},{objects:[actor],shots:[second]}]}
  const moved = animateObject(actor,3,7,{...objectAt(actor,7),position:[4,1,0]})
  const result = replaceTrack(program,1,'objects',0,moved)
  assert.equal(result.scenes[0],program.scenes[0])
  assert.equal(result.scenes[1].shots,program.scenes[1].shots)
  assert.equal(program.scenes[1].objects[0].keys,undefined)
  assert.deepEqual(objectAt(moved,5).position,[2,1,0])
  assert.deepEqual(setKey(moved.keys,{t:3+1e-8,visible:false}).map(k=>k.t),[3,7])
  assert.deepEqual(setKey(moved.keys,{t:6,position:[0,1,0]}).map(k=>k.t),[3,6,7])
})

test('move transfer respects destination frame, scale and timing', () => {
  const keys = transferMove(first,second)
  assert.deepEqual(keys.map(k=>k.t),[3,4,8,9])
  assert.deepEqual(keys[0].position,[8,1,0])
  assert.ok(Math.abs(keys.at(-1).position[2]+4)<1e-7)
  assert.equal(keys.at(-1).fov,28)
  assert.equal(second.camera.length,1)
})

test('unit shapes apply dimensions exactly once including cylinder and limb heights', () => {
  for (const geometry of Object.values(unitGeometries())) {
    geometry.computeBoundingBox()
    const {min,max} = geometry.boundingBox
    for (const axis of 'xyz') {
      assert.ok(Math.abs(min[axis]+.5)<1e-6,geometry.type+' min '+axis)
      assert.ok(Math.abs(max[axis]-.5)<1e-6,geometry.type+' max '+axis)
    }
    geometry.dispose()
  }
})

test('rounded cut durations avoid an extra frame without dropping partial frames', () => {
  assert.equal(frameCount(.5416667,24),13)
  assert.equal(frameCount(31.5416667-31,24),13)
  assert.equal(frameCount(.5418,24),14)
  assert.equal(frameCount(.001,30),1)
  const cut = .5416667
  const time = frameTime(13 / 24)
  assert.equal(cutAt([{start:0},{start:cut}],time),1)
  assert.equal(visibleAt({keys:[{t:0},{t:cut,visible:false}]},time),false)
})

test('WebM writer produces VP8 track, seek index and clusters at keyframes', () => {
  const mux = webmWriter(640,360,24,3)
  for (const [type,timestamp] of [['key',0],['delta',41667],['key',2_000_000]]) {
    mux.push({type,timestamp,byteLength:3,copyTo:buf=>buf.set([2,3,4])})
  }
  const bytes = Buffer.from(mux.finish())
  assert.equal(bytes.toString('hex',0,4),'1a45dfa3')
  assert.ok(bytes.includes('V_VP8'))
  assert.equal(bytes.toString('hex').split('1f43b675').length,3)
  assert.ok(bytes.includes(Buffer.from('1c53bb6b','hex')))
})
