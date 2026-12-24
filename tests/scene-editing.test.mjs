import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { checkProgram } from '../src/main/whitebox.mjs'
import { optimize_params } from '../src/main/reconstruction/workspace.mjs'
import { objectAt, sharedProp, replaceTrack, updateObjectPose, animateObject } from '../src/renderer/reconstruction-model.mjs'

const before = checkProgram(JSON.parse(await readFile(new URL('../mobile/example.json', import.meta.url))))
const room = before.scenes[0]
const table = room.objects[0]

test('constraints from two lenses refine one set position instead of animating it', () => {
  const observations = [0,1].map(i => ({ objectId:table.id, shotId:room.shots[i].id,
    t:room.shots[i].start, x:.63, y:.68 }))
  const { program, report } = optimize_params(before, { observations, maxStep:.3 })
  const updated = program.scenes[0].objects[0]
  assert.ok(report.after < report.before)
  assert.ok(sharedProp(updated))
  assert.deepEqual(report.trace[0].to,report.trace[1].to)
  assert.ok(Math.hypot(...updated.position.map((v,i)=>v-table.position[i])) <= .300001)
})

test('a set edit on the second shot persists across all lenses and JSON round trip', () => {
  const pose = { ...objectAt(table, 5), position:[1,.32,-.5], size:[.4,.6,.8], rotation:[0,.6,0,.8] }
  const moved = updateObjectPose(table,0,5,pose)
  const program = replaceTrack(before,0,'objects',0,moved)
  const scene = checkProgram(JSON.parse(JSON.stringify(program))).scenes[0]
  assert.equal(scene.objects.length,room.objects.length)
  assert.equal(scene.objects[0].keys, undefined)
  assert.deepEqual(scene.shots,room.shots)
  assert.equal(scene.shots.length,3)
  for (const shot of scene.shots) assert.deepEqual(objectAt(scene.objects[0],shot.start),pose)
  assert.notDeepEqual(table.position,pose.position)
  assert.equal(sharedProp(moved),true)
})

test('only explicit animation creates keys on a shared object, and preserves old tracks', () => {
  const start = objectAt(table,0)
  const animated = animateObject(table,0,5,start)
  const moved = updateObjectPose(animated,0,9,{ ...start,position:[0,0,0] })
  assert.equal(sharedProp(animated),false)
  assert.deepEqual(moved.keys.map(k=>k.t),[0,5,9])
  assert.deepEqual(objectAt(moved,0),start)
  assert.deepEqual(objectAt(moved,10).position,[0,0,0])
  assert.equal(table.keys,undefined)
})
