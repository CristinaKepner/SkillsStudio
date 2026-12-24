import test from 'node:test';
import assert from 'node:assert/strict';
import { shareSceneSpace } from '../src/main/reconstruction/shared-space.mjs';
import { validateProgram } from '../src/main/reconstruction/validate.mjs';
import { objectAt, visibleAt } from '../src/renderer/reconstruction-model.mjs';

const camera = (t, x = 0) => ({ t, position: [x, 1, 5], target: [x, 1, 0], fov: 45 });
function program(n = 2) {
  const shots = Array.from({ length: n }, (_, i) => ({
    id: 's' + i, name: 'shot', start: i, end: i+1, camera: [camera(i), camera(i+.9,.5)],
  }));
  return { version: 1, width: 1280, height: 720, fps: 24, title: 'Set', duration: n,
    scenes: [{ id: 'room', name: 'room', objects: [], shots }],
    provenance: { trace: shots.map(s => ({ shotId: s.id, camera: 'flow', similarity: .9 })) } };
}

function asset(t, trackId, role, x, z, scale = 1) {
  const position = [x,.5*scale,z], id = t + '-' + trackId;
  return { id, name: id, trackId, role, kind: 'box', position, size: [scale,scale,scale],
    source: 'vision', observations: [{ t: t+.5, confidence: .9 }], keys: [
      ...(t ? [{ t: 0, position, visible: false }] : []),
      { t, position, visible: true }, { t: t+1, position, visible: false },
    ] };
}

function solve(p) {
  const original = structuredClone(p);
  const result = shareSceneSpace(p);
  assert.deepEqual(p, original);
  assert.notEqual(p.scenes[0], result.scenes[0]);
  assert.deepEqual(validateProgram(result), { ok: true, issues: [] });
  assert.deepEqual(shareSceneSpace(result), result);
  return result.scenes[0];
}

function close(a,b) {
  assert.equal(a.length,b.length);
  assert.ok(a.every((x,i) => Math.abs(x-b[i]) < 1e-6), a + ' vs ' + b);
}

function reverse() {
  const p = program();
  const s = p.scenes[0];
  // World = rotateY(pi) * local * 2 + [1,0,1].
  s.objects = [
    asset(0,1,'chair',-1,0), asset(0,2,'chair',1,0), asset(0,3,'lamp',2,2),
    asset(1,1,'chair',1,.5,.5), asset(1,2,'chair',0,.5,.5), asset(1,3,'lamp',-.5,-.5,.5),
  ];
  return p;
}

test('reverse angle, two identical chairs, complete camera path and animated props', () => {
  const p = reverse(), s = p.scenes[0];
  const prop = asset(1,4,'prop',0,.5,.5);
  prop.keys.splice(2, 0, { t: 1.6, position: [.5,1,.5], size: [.1,.2,.3], rotation: [0,0,0,1] });
  s.objects.push(prop);
  for (const k of s.shots[1].camera) Object.assign(k, { up: [.6,.8,0], gateOffset: [.1,.05], orthoHeight: 2 });
  p.provenance.trace[1].tracks = ['1-1','1-2','1-3','1-4'];
  const result = shareSceneSpace(p);
  assert.deepEqual(result.provenance.trace[1].tracks, ['0-1','0-2','0-3','1-4']);
  const { objects, shots, space } = solve(p);
  assert.equal(space.shots[1].method, 'anchors');
  assert.equal(space.shots[1].matches.length, 3);
  assert.equal(space.shots[1].rmsXZ, 0);
  assert.equal(objects.filter(o => o.role === 'chair').length, 2);
  close(shots[1].camera[0].position,[1,2,-9]);
  close(shots[1].camera[1].position,[0,2,-9]);
  close(shots[1].camera[1].target,[0,2,1]);
  close(shots[1].camera[1].up,[-.6,.8,0]);
  assert.equal(shots[1].camera[1].orthoHeight, 4);
  assert.deepEqual(shots[1].camera[1].gateOffset,[.1,.05]);
  const moving = objects.find(o => o.id === prop.id);
  close(moving.position,[1,.5,0]);
  close(moving.keys[2].position,[0,2,0]);
  close(moving.keys[2].size,[.2,.4,.6]);
  assert.ok(Math.abs(moving.keys[2].rotation[1]) > .999);
  assert.deepEqual(moving.keys.map(k => [k.t,k.visible]), prop.keys.map(k => [k.t,k.visible]));
  assert.equal(visibleAt(moving,.5), false);
  assert.equal(visibleAt(moving,1.3), true);
  const chair = objects.find(o => o.id === '0-1');
  assert.equal(chair.shared, true);
  assert.equal('keys' in chair, false);
  assert.deepEqual(chair.sourceShots,['s0','s1']);
  assert.equal(chair.observations.length, 2);
  chair.position[0] += 3;
  for (const time of [.5,1.5]) close(objectAt(chair,time).position,[2,.5,0]);
  assert.equal(shareSceneSpace(result).scenes[0].objects.length, objects.length);
});

test('inconsistent track is excluded from alignment and retained as a local estimate', () => {
  const p = reverse();
  p.scenes[0].objects.push(asset(0,9,'desk',0,2), asset(1,9,'desk',8,4,.5));
  for (const o of p.scenes[0].objects.filter(o => o.trackId === 9)) o.role = 'table';
  const { space, objects } = solve(p);
  assert.equal(space.shots[1].matches.length, 3);
  assert.equal(objects.filter(o => o.role === 'table').length, 2);
  assert.equal(visibleAt(objects.find(o => o.id === '1-9'), .5), false);
});

test('a geometrically consistent constellation can recover renumbered tracks', () => {
  const p = reverse();
  for (const o of p.scenes[0].objects.slice(3)) o.trackId += 20;
  const { objects, space } = solve(p);
  assert.equal(objects.length, 3);
  assert.ok(space.shots[1].matches.every(p => p.evidence === 'geometry'));
});

test('one anchor, low confidence or no match leaves an independent shot local', () => {
  const p = reverse(), scene = p.scenes[0];
  scene.objects[4].observations[0].confidence = .2;
  scene.objects[5].observations[0].projectionError = 1;
  const result = solve(p);
  assert.deepEqual(result.shots[1],scene.shots[1]);
  assert.deepEqual(result.objects.slice(3),scene.objects.slice(3));
  assert.equal(result.space.shots[1].method, 'local');
  assert.equal(result.space.shots[1].transform, null);
  assert.equal(result.space.shots[1].rmsXZ, null);
});

test('provided extrinsics, manual assets and distinct scenes are preserved', () => {
  const p = reverse(), s = p.scenes[0];
  p.provenance.trace.forEach(row => row.camera = 'provided');
  const manual = { ...asset(1,7,'chair',0,0), source: 'provided', model: { ref: 'chair' } };
  s.objects.push(manual);
  p.duration = 3;
  p.scenes.push({ id: 'room2', name: 'room2', objects: [asset(2,1,'chair',-1,0)],
    shots: [{ id: 's2', name: 'new', start: 2, end: 3, camera: [camera(2)] }] });
  p.scenes[1].objects[0].keys.shift();
  const result = solve(p);
  assert.deepEqual(result.shots, s.shots);
  assert.deepEqual(result.objects.find(o => o.id === manual.id),manual);
  assert.equal(result.objects.filter(o => o.trackId === 1).length,2);
  assert.deepEqual(shareSceneSpace(p).scenes[1].objects[0].sourceShots,['s2']);
});

test('mobile layout and desktop proxies agree, bad cuts fall back, only one reference floor remains', () => {
  const p = program(3);
  const layout = [
    { x: .2, w: .2, edgeY: .1, luma: 50 },
    { x: .4, w: .2, edgeY: .5, luma: 110 },
    { x: .8, w: .3, edgeY: .8, luma: 190 },
  ];
  p.provenance.trace.forEach((row,i) => {
    row.layout = layout.map(a => ({ ...a, x: a.x - .1*i }));
    if (i === 2) row.similarity = .35;
  });
  p.scenes[0].objects = ['floor','floor-2'].map(id => ({ id, name: id, kind: 'plane',
    source: 'assumed', position: [0,-.025,0], size: [20,.05,20] }));
  const { space, objects, shots } = solve(p);
  assert.deepEqual(space.shots.map(s => s.method),['reference','layout','local']);
  assert.equal(objects.length,4);
  assert.equal(objects.filter(o => o.shared && !o.keys).length,4);
  assert.ok(shots[1].camera[0].position[0] > .8);
  assert.deepEqual(shots[2],p.scenes[0].shots[2]);
  p.scenes[0].objects.push(...objects.slice(1).map(({ shared, sourceShots, ...o }) => o));
  const desktop = solve(p);
  assert.deepEqual(desktop.shots, shots);
  assert.deepEqual(desktop.objects, objects);
});

test('old supplied programs are readable without generating scenery', () => {
  const p = program();
  p.scenes[0].objects.push({ ...asset(0,1,'chair',0,0), source: 'provided' });
  assert.deepEqual(solve(p), p.scenes[0]);
  assert.throws(() => shareSceneSpace({ version: 2 }), /v1/);
});

test('consistent adjacent boundaries constrain a pan, not an arbitrary free rotation', () => {
  const p = program(3);
  const [a,b,c] = p.provenance.trace;
  a.layout = [
    { x: .3, w: .2, edgeY: .3, luma: 149 },
    { x: .46, w: .12, edgeY: .7, luma: 155 },
  ];
  b.layout = [
    { x: .4, w: .2, edgeY: .31, luma: 145 },
    { x: .56, w: .12, edgeY: .72, luma: 143 },
  ];
  c.layout = [b.layout[0], { ...b.layout[1], x: .65 }];
  const { space, shots } = solve(p);
  assert.deepEqual(space.shots.map(s => s.method),['reference','layout','local']);
  assert.equal(space.shots[1].matches.length, 2);
  assert.equal(space.shots[1].transform.yaw, 0);
  assert.equal(space.shots[1].transform.scale, 1);
  assert.ok(shots[1].camera[0].position[0] < -1);
  assert.deepEqual(shots[2],p.scenes[0].shots[2]);
});

test('same-track duplicate already in place is absorbed without moving an underconstrained camera', () => {
  const p = program();
  const other = asset(1,2,'sofa',0,0);
  delete other.keys;
  p.scenes[0].objects.push(asset(0,1,'chair',-1,0), asset(0,3,'lamp',2,2),
    asset(1,1,'chair',-1.01,0), other);
  const { space, shots, objects } = solve(p);
  assert.equal(space.shots[1].method,'local');
  assert.equal(space.shots[1].transform,null);
  assert.deepEqual(shots,p.scenes[0].shots);
  assert.equal(objects.filter(o => o.role === 'chair').length,1);
  assert.equal(visibleAt(objects.find(o => o.id === other.id), .5),false);
});

test('reprojection uses the observation time, and excludes contradictory detections', () => {
  const p = program();
  for (const [i,shot] of p.scenes[0].shots.entries()) {
    shot.camera = [camera(i),camera(i+1,1)];
    for (const [n,role] of ['lamp','chair','table'].entries()) {
      const o = asset(i,n,role,n-.5,0);
      const span = 10 * Math.tan(Math.PI / 8);
      const x = .5 + (n-1) / span / (1280/720), y = .5 + .5 / span;
      o.observations[0].box = i && n === 2 ? [.01,.1,.12,.25] : [x-.05,y-.05,x+.05,y+.05];
      p.scenes[0].objects.push(o);
    }
  }
  const { space } = solve(p);
  assert.equal(space.shots[1].matches.length,2);
  assert.equal(space.shots[1].meanImageError,0);
});

test('a bridge view registers a deferred shot, with no need for a common object across every cut', () => {
  const p = program(3);
  for (const [t,tracks] of [[1,2,5,6],[3,4],[1,2,3,4]].entries()) {
    for (const n of tracks) p.scenes[0].objects.push(asset(t,n,'chair',n+t,0));
  }
  const { space, shots, objects } = solve(p);
  assert.equal(objects.length,6);
  assert.deepEqual(space.shots.map(s => s.method),['reference','anchors','anchors']);
  close(shots[1].camera[0].position,[-1,1,5]);
  close(shots[2].camera[0].position,[-2,1,5]);
});

test('vision refinement can supersede a solved draft once without overwriting later edits', () => {
  const draft = program();
  draft.provenance.trace[0].layout = [{ x: .4, w: .3, edgeY: .25, luma: 120 }];
  const refined = shareSceneSpace(draft);
  assert.equal(refined.scenes[0].space.basis, 'layout');
  refined.scenes[0].objects.push(...reverse().scenes[0].objects);
  const result = shareSceneSpace(refined);
  const scene = result.scenes[0];
  assert.equal(scene.space.basis, 'vision');
  assert.equal(scene.objects.length, 3);
  scene.objects[0].position[0] = 9;
  scene.shots[1].camera[0].position[1] = 2;
  assert.deepEqual(shareSceneSpace(result), result);
});

// Generate boxes from a known second camera, then deliberately replace each
// reconstructed depth independently. No single similarity can repair the points.
function croppedRoom() {
  const p = program();
  const scene = p.scenes[0];
  const layout = [
    ['chair',-1.7,1.2,.55], ['sofa',-.1,-.35,.9], ['table',0,1,.75],
    ['lamp',1.1,.5,.5], ['shelf',-1.3,-.6,.85], ['cup',.08,1,.13],
  ];
  for (const t of [0,1]) {
    scene.shots[t].camera = [camera(t)];
    const yaw = t ? .47 : 0, c = Math.cos(yaw), s = Math.sin(yaw);
    for (const [n,[role,x,z,size]] of layout.entries()) {
      const y = role === 'cup' ? .815 : size/2;
      const dx = x-(t ? 1.5 : 0), dz = z-(t ? 3.2 : 5);
      const depth = -s*dx-c*dz, h = 2*depth*Math.tan(Math.PI/8);
      const u = .5+(c*dx-s*dz)/h*9/16, v = .5-(y-1)/h;
      const w = size*(Math.abs(c)+Math.abs(s))/h*9/16;
      const box = [u-w/2,v-size/h/2,u+w/2,v+size/h/2].map(a => Math.min(1,Math.max(0,a)));
      const factor = t ? [.42,1.4,.9,1.7,.65,1.2][n] : 1;
      const o = asset(t,n+1,role,(c*dx-s*dz)*factor,5-depth*factor,size*factor);
      o.position[1] = 1+(y-1)*factor;
      o.observations = [.1,.5,.9].map(dt => ({ t:t+dt, confidence:.92,box:box.slice(),
        ...(role === 'cup' && { on:3 }) }));
      scene.objects.push(o);
    }
  }
  return p;
}

test('image resection resolves conflicting depths and tracks a stationary supported prop', () => {
  const p = croppedRoom();
  const s = solve(p);
  const report = s.space.shots[1];
  assert.equal(report.reprojected, true);
  assert.ok(Math.abs(report.transform.yaw - .47) < .12);
  assert.ok(report.meanImageError < .06);
  assert.equal(report.matches.length,6);
  assert.equal(s.objects.length,6);
  assert.deepEqual(s.objects.find(o => o.role === 'cup').sourceShots,['s0','s1']);
});

test('moving a prop relative to its support keeps both local tracks and their visibility', () => {
  const p = croppedRoom();
  const cup = p.scenes[0].objects.at(-1);
  cup.observations[2].box[0] += .17;
  cup.observations[2].box[2] += .17;
  cup.keys.splice(2,0,{ t:1.9,position:[.5,.8,1],visible:true });
  const s = solve(p);
  const cups = s.objects.filter(o => o.role === 'cup');
  assert.equal(cups.length,2);
  assert.ok(cups.every(o => !o.shared && o.keys.length));
  assert.equal(visibleAt(cups[1],.5),false);
  assert.equal(visibleAt(cups[1],1.5),true);
});

test('image resection respects provided cameras and does not solve from props alone', () => {
  const p = croppedRoom();
  p.provenance.trace[1].camera = 'provided';
  assert.deepEqual(solve(p).shots[1],p.scenes[0].shots[1]);
  p.provenance.trace[1].camera = 'flow';
  p.scenes[0].objects = p.scenes[0].objects.filter(o => ['table','cup'].includes(o.role));
  const scene = solve(p);
  assert.equal(scene.space.shots[1].method,'local');
  assert.equal(scene.objects.filter(o => o.role === 'cup' && !o.shared).length,2);
});

test('large background decor requires independent agreement in world space', () => {
  const p = reverse();
  const a = asset(0,17,'prop',-1,-1,1.4);
  const b = asset(1,17,'prop',1,1,.7);
  for (const o of [a,b]) o.observations[0].layer = 'back';
  p.scenes[0].objects.push(a,b);
  assert.deepEqual(solve(p).objects.find(o => o.id === a.id).sourceShots,['s0','s1']);
  b.position[0] += 2;
  assert.equal(solve(p).objects.filter(o => o.role === 'prop').length,2);
});
