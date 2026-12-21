import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Matrix4, Mesh, Quaternion, Raycaster, Vector3 } from 'three'
import { unitGeometries, createPartLibrary, visionParts } from '../src/renderer/reconstruction-geometry.mjs'
import { animateObject, objectAt, visibleAt } from '../src/renderer/reconstruction-model.mjs'

const geometries = unitGeometries()
const partsFor = createPartLibrary(geometries)
const obj = (role, pose) => ({ source:'vision', role, pose, kind:role === 'actor' ? 'person' : 'box' })
const roles = ['sofa','chair','bed','table','wall','window','column','door','shelf','cabinet',
  'monitor','lamp','rug','stairs','plant','tree','vehicle','bag','cup','bottle','phone','prop','set']
const poses = ['stand','walk','sit','crouch','run','lie']

function bounds(parts, root = new Matrix4()) {
  const result = new Box3(), p = new Vector3()
  for (const {type,matrix,shade} of parts) {
    assert.ok(matrix.determinant() > 0)
    assert.ok(Number.isFinite(shade) && shade > 0)
    const points = geometries[type].attributes.position
    const world = new Matrix4().multiplyMatrices(root,matrix)
    for (let i = 0; i < points.count; i++) result.expandByPoint(p.fromBufferAttribute(points,i).applyMatrix4(world))
  }
  return result
}

test('vision templates are centered on actual surfaces, bounded in cost and shared across tracks', () => {
  const objects = roles.map(role => obj(role)).concat(
    ['actor','dog','cat'].flatMap(role => poses.map(pose => obj(role,pose))))
  for (const object of objects) {
    const parts = partsFor(object)
    assert.ok(parts.length >= 2 && parts.length <= 64,object.role)
    assert.equal(parts,partsFor({ ...object, trackId:123, color:'#fedcba', size:[2,3,4] }))
    const { min, max } = bounds(parts)
    for (const axis of 'xyz') {
      assert.ok(Math.abs(min[axis]+.5) < 1e-6,object.role)
      assert.ok(Math.abs(max[axis]-.5) < 1e-6,object.role)
    }
  }
})

test('only explicitly supported vision roles override the v1 render path', () => {
  for (const role of ['actor', 'person', ...roles]) {
    assert.equal(partsFor({ ...obj(role), source:undefined }),null)
    assert.equal(partsFor({ ...obj(role), source:'manual' }),null)
  }
  for (const role of ['constructor','__proto__','cat/sit','unknown',null,{},undefined]) {
    assert.equal(partsFor(obj(role)),null)
  }
  assert.equal(partsFor(obj('actor','unknown')),partsFor(obj('actor','stand')))
  assert.deepEqual(visionParts(obj('chair'),geometries),partsFor(obj('chair')))
})

test('human and pet poses have distinct silhouettes and facial features oriented towards +Z', () => {
  for (const role of ['actor','cat','dog']) {
    const shapes = poses.map(pose => partsFor(obj(role,pose)))
    assert.equal(new Set(shapes.map(parts => JSON.stringify(parts))).size,poses.length)
    const eyes = shapes[0].filter(p => p.shade < .1)
    assert.equal(eyes.length,2)
    const [a,b] = eyes.map(p => new Vector3().setFromMatrixPosition(p.matrix))
    assert.ok(a.x*b.x < 0 && a.z > 0 && b.z > 0 && a.y > 0)
  }
  const head = pose => new Vector3().setFromMatrixPosition(partsFor(obj('actor',pose)).find(p => p.type === 'head').matrix)
  assert.ok(head('sit').z < head('stand').z)
  assert.ok(head('lie').z < -.3)
})

test('openings pass rays while the structural members around them are pickable', () => {
  function hit(role,x,y) {
    const meshes = partsFor(obj(role)).map(({type,matrix}) => {
      const mesh = new Mesh(geometries[type])
      mesh.matrixWorld.copy(matrix)
      return mesh
    })
    return new Raycaster(new Vector3(x,y,2),new Vector3(0,0,-1)).intersectObjects(meshes,false).length > 0
  }
  for (const [role,x,y,edgeX,edgeY] of [
    ['table',0,-.2,.445,-.2], ['chair',0,-.3,.425,-.3],
    ['window',.2,.31,0,.31], ['shelf',.2,.1,.2,0]
  ]) {
    assert.equal(hit(role,x,y),false,role)
    assert.equal(hit(role,edgeX,edgeY),true,role)
  }
})

test('a single editable track moves, scales, rotates and hides the whole template', () => {
  const base = { ...obj('actor','walk'), position:[0,1,0], size:[.5,2,.6] }
  const changed = animateObject(base,0,2,{position:[4,3,2],size:[1,4,1.2],rotation:[0,1,0,0],visible:false})
  assert.equal(partsFor(changed),partsFor(base))
  assert.ok(visibleAt(changed,1))
  assert.equal(visibleAt(changed,2),false)
  const { position, rotation, size } = objectAt(changed,1)
  const root = new Matrix4().compose(new Vector3(...position),new Quaternion(...rotation),new Vector3(...size))
  const box = bounds(partsFor(changed),root)
  assert.ok(box.getCenter(new Vector3()).distanceTo(new Vector3(2,2,1)) < 1e-6)
  assert.ok(box.getSize(new Vector3()).distanceTo(new Vector3(.9,3,.75)) < 1e-6)
})
