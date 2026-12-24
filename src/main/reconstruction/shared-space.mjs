// Register per-shot estimates in an upright scene. A yaw and uniform scale
// preserve gravity, ground contact, camera roll and perspective throughout a cut.
// Inputs and outputs are plain v1 data. The solver never needs frames or a model.
const staticRoles = new Set(('chair table sofa bed wall door window column tree set shelf cabinet ' +
  'bookcase fridge stool monitor lamp rug stairs plant').split(' '));
const identity = { yaw: 0, scale: 1, translation: [0, 0, 0] };
const up = [0, 1, 0];
const add = (a, b) => a.map((v, i) => v + b[i]);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const mul = (a, k) => a.map(v => v * k);
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const cross = ([x,y,z], [a,b,c]) => [y*c-z*b, z*a-x*c, x*b-y*a];
const unit = v => mul(v, 1 / Math.hypot(...v));
const horizontal = ([x,,z]) => Math.hypot(x, z);
const round = x => Math.round(x * 1e6) / 1e6;
const ratio = (a, b) => Math.max(a / b, b / a);
const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
function median(a) {
  const sorted = a.slice().sort((x, y) => x - y);
  return (sorted[(a.length - 1) >> 1] + sorted[a.length >> 1]) / 2;
}

function rotate([x, y, z], yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return [c*x+s*z, y, c*z-s*x];
}
function point(p, fit) {
  return add(mul(rotate(p, fit.yaw), fit.scale), fit.translation);
}
function pose(k, fit, object = false) {
  const result = { ...k, position: point(k.position, fit) };
  if (k.target) result.target = point(k.target, fit);
  if (k.up) result.up = rotate(k.up, fit.yaw);
  if (k.orthoHeight) result.orthoHeight = k.orthoHeight * fit.scale;
  if (k.size) result.size = mul(k.size, fit.scale);
  if ((object || k.rotation) && fit.yaw) {
    // Keys without a rotation inherit the transformed object's rotation.
    const [x,y,z,w] = k.rotation ?? [0,0,0,1];
    const c = Math.cos(fit.yaw / 2), s = Math.sin(fit.yaw / 2);
    result.rotation = [c*x+s*z, c*y+s*w, c*z-s*x, c*w-s*y];
  }
  return result;
}

function basis(camera) {
  const forward = unit(sub(camera.target, camera.position));
  const right = unit(cross(forward, camera.up ?? up));
  return { forward, right, vertical: cross(right, forward) };
}
const span = (k, depth) => k.orthoHeight ?? 2 * depth * Math.tan(k.fov * Math.PI / 360);

// Each strip in an opening frame is a weak observation of the background.
// Reproduce the draft's depth prior so the same solve works without a desktop draft.
function mass(k, aspect, p, index, id) {
  const { forward, right, vertical } = basis(k);
  const [dx,dy] = k.gateOffset ?? [0,0];
  const depth = 7 + p.luma / 128, height = span(k, depth);
  const position = add(add(k.position, mul(forward, depth)),
    add(mul(right, ((p.x - .5) * aspect + dx) * height), mul(vertical, dy * height)));
  const h = Math.max(1, height * (1 - p.edgeY * .68));
  position[1] = h / 2;
  const shade = (160 + Math.round(p.luma / 4)).toString(16);
  const yaw = Math.atan2(-forward[0], -forward[2]);
  return { id, name: '背景体块 ' + (index + 1), source: 'edge-layout', kind: 'box',
    position, size: [height * aspect * p.w, h, .4 + p.edgeY], color: '#' + shade.repeat(3),
    rotation: [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)] };
}

// Sample the actual camera trajectory at the detection time, including zoom,
// roll and off-axis projection. Cache these samples across pose hypotheses.
function sample(keys, t) {
  let lo = 0, hi = keys.length - 1;
  if (!Number.isFinite(t) || t <= keys[lo].t) return keys[lo];
  if (t >= keys[hi].t) return keys[hi];
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (keys[m].t <= t) lo = m;
    else hi = m;
  }
  const a = keys[lo], b = keys[hi], u = (t - a.t) / (b.t - a.t);
  const mix = (x, y) => add(mul(x, 1 - u), mul(y, u));
  return { position: mix(a.position,b.position), target: mix(a.target,b.target),
    up: mix(a.up ?? up, b.up ?? up), fov: a.fov + u * (b.fov - a.fov),
    gateOffset: mix(a.gateOffset ?? [0,0], b.gateOffset ?? [0,0]),
    ...(a.orthoHeight && { orthoHeight: a.orthoHeight + u * (b.orthoHeight - a.orthoHeight) }) };
}

// Reproject in the local camera frame via the inverse similarity. Include
// clipped detections in the reported centre discrepancy but don't reject a
// match solely because an object extends beyond the image boundaries.
function projection(anchor, position, fit) {
  if (!anchor.samples?.length) return null;
  const local = mul(rotate(sub(position, fit.translation), -fit.yaw), 1 / fit.scale);
  const errors = [];
  for (const { k, forward, right, vertical, box: [l,t,r,b] } of anchor.samples) {
    const ray = sub(local, k.position), depth = dot(ray, forward);
    if (!(depth > 0)) return Infinity;
    const height = span(k, depth), [dx,dy] = k.gateOffset ?? [0,0];
    const x = dot(ray, right) / height - dx - ((l + r) / 2 - .5) * anchor.aspect;
    const y = dot(ray, vertical) / height - dy - (.5 - (t + b) / 2);
    errors.push(Math.hypot(x, y));
  }
  return errors.length ? median(errors) : null;
}

function stable(o) {
  return staticRoles.has(o.role) && stationary(o);
}
function stationary(o) {
  if (o.visible === false || o.holding) return false;
  if (o.observations?.some(p => ['move','walk','run','jump'].includes(p.action))) return false;
  return !o.keys?.some(k => Math.hypot(...sub(k.position, o.position)) > .001 ||
    k.size?.some((v, i) => Math.abs(v - o.size[i]) > .001) ||
    k.rotation && Math.abs(dot(k.rotation, o.rotation ?? [0,0,0,1])) < .99999);
}

// Large decor may be labelled as a generic prop. It cannot vote on the
// camera, and needs independent spatial agreement after registration.
function decor(o) {
  return o.role === 'prop' && o.trackId != null && Math.min(o.size[0],o.size[1]) > .6 &&
    stationary(o) && o.observations?.length && o.observations.every(r =>
      r.layer === 'back' && r.on == null && r.confidence >= .85 &&
      (!r.action || r.action === 'unknown' || r.action === 'still'));
}

function reliable(o) {
  const obs = o.observations;
  return !obs?.length || median(obs.map(p => p.confidence ?? 1)) >= .55 &&
    median(obs.map(p => p.projectionError ?? 0)) < .65;
}

function links(local, world) {
  const pairs = [];
  for (const a of local) for (const b of world) {
    if (a.support != null || b.support != null) continue;
    const x = a.object, y = b.object;
    if (x.kind !== y.kind || x.role !== y.role || !!a.strip !== !!b.strip) continue;
    let cost = 0, tracked = false;
    if (a.strip) {
      const light = Math.abs(a.strip.luma - b.strip.luma);
      const edge = Math.abs(a.strip.edgeY - b.strip.edgeY);
      const width = ratio(x.size[0], y.size[0]);
      if (light > 20 || edge > .145 || width > 1.65) continue;
      cost = light / 40 + edge * 3 + Math.log(width) * .6;
    } else {
      tracked = x.trackId != null && String(x.trackId) === String(y.trackId);
      const dimensions = x.size.map((v, i) => y.size[i] / v);
      const stretch = Math.max(...dimensions) / Math.min(...dimensions);
      if (stretch > (tracked ? 2.5 : 1.35)) continue;
      cost = Math.log(stretch) * .6;
    }
    pairs.push({ a, b, tracked, cost, from: x.position, to: y.position });
  }
  // Bound hypothesis generation even when a long scene has many similar chairs.
  return pairs.sort((p,q) => Number(q.tracked) - Number(p.tracked) || p.cost - q.cost).slice(0, 48);
}

// Centred least squares on the XZ plane. Retain Y=0 as the common floor.
// A two-point fit can explain any baseline, so also test independent size priors.
function estimate(pairs) {
  const centre = key => mul(pairs.reduce((s,p) => add(s, p[key]), [0,0,0]), 1 / pairs.length);
  const a = centre('from'), b = centre('to');
  let xx = 0, xz = 0, length = 0;
  for (const pair of pairs) {
    const [x,,z] = sub(pair.from, a), [u,,v] = sub(pair.to, b);
    xx += x*u + z*v;
    xz += z*u - x*v;
    length += x*x + z*z;
  }
  if (length < .055) return;
  const yaw = Math.atan2(xz, xx);
  const scale = Math.hypot(xx, xz) / length;
  if (scale < .45 || scale > 2.2) return;
  if (pairs[0].a.strip && (Math.abs(yaw) > .45 || ratio(scale, 1) > 1.4)) return;
  const translation = sub(b, mul(rotate(a, yaw), scale));
  translation[1] = 0;
  return { yaw, scale, translation };
}

function evaluate(fit, pairs) {
  const candidates = [];
  for (const p of pairs) {
    const size = p.b.object.size, strip = !!p.a.strip;
    const error = horizontal(sub(point(p.from, fit), p.to));
    const limit = strip ? .38 : Math.min(.55, .14 + .14 * Math.max(...size));
    if (error > limit) continue;
    if (!strip) {
      const factors = size.map((v, i) => ratio(v, p.a.object.size[i] * fit.scale));
      if (median(factors) > (p.tracked ? 1.48 : 1.23) ||
          Math.abs(p.to[1] - p.from[1] * fit.scale) > .15 + size[1] * .4) continue;
    }
    const imageError = projection(p.a, p.to, fit);
    if (imageError != null && (!Number.isFinite(imageError) || imageError > .23 + p.a.imageError)) continue;
    const weight = (p.tracked ? 4 : 1) - .45 * error / limit - .5 * p.cost - .3 * (imageError ?? 0);
    candidates.push({ ...p, weight, error, imageError });
  }
  const assigned = [], used = new Set();
  for (const row of candidates.sort((a,b) => b.weight - a.weight)) {
    if (used.has(row.a) || used.has(row.b)) continue;
    assigned.push(row);
    used.add(row.a);
    used.add(row.b);
  }
  const score = assigned.reduce((s,p) => s + p.weight, 0);
  return { fit, assigned, score };
}

// Two adjacent strips give three boundary displacements. Require all three
// to agree before accepting a pan, with no free scale or heading parameters.
function pan(p, q) {
  if (p.a.strip.x > q.a.strip.x) return pan(q,p);
  const shifts = [];
  for (const side of ['a','b']) {
    const l = p[side].strip, r = q[side].strip;
    if (Math.abs(l.x + l.w/2 - r.x + r.w/2) > .01 || l.w + r.w < .22) return;
    shifts.push([l.x - l.w/2, l.x + l.w/2, r.x + r.w/2]);
  }
  const delta = sub(...shifts);
  if (Math.max(...delta) - Math.min(...delta) > .03) return;
  for (const { a, b } of [p,q]) {
    if (Math.abs(a.strip.luma - b.strip.luma) > 14 ||
        Math.abs(a.strip.edgeY - b.strip.edgeY) > .07) return;
  }
  const dx = mean([p.to[0] - p.from[0], q.to[0] - q.from[0]]);
  return { yaw: 0, scale: 1, translation: [dx,0,0] };
}

// For supported props the independent single-frame depth estimate can jump
// with the support. Test for motion in support-relative image coordinates.
function supportOf(o, objects) {
  const rows = o.observations;
  if (!['prop','cup','bowl','bottle'].includes(o.role) || o.holding || o.visible === false ||
      o.trackId == null || !rows || rows.length < 3 || rows[0].on == null) return;
  const support = objects.find(s => s.trackId === rows[0].on && stable(s) && reliable(s));
  if (!support) return;
  if (o.keys?.some(k => k.visible !== false && !rows.some(r => r.t === k.t) &&
      Math.hypot(...sub(k.position,o.position)) > .001)) return;
  const offsets = [];
  for (const r of rows) {
    const base = support.observations?.find(s => s.t === r.t)?.box;
    if (!base || !r.box || r.on !== support.trackId || !(r.confidence >= .8) ||
        r.action && !['still','unknown'].includes(r.action)) return;
    offsets.push([0,1].map(i => (r.box[i] + r.box[i+2] - base[i] - base[i+2]) /
      (2 * (base[i+2] - base[i]))));
  }
  if (offsets.every(p => p.every(Number.isFinite) &&
      offsets.every(q => Math.hypot(...sub(p,q)) < .105))) return support.trackId;
}

// Resection for level perspective cameras. A partly visible landmark often
// has a good bearing but an unreliable reconstructed distance. Fit the known
// world landmarks directly to their observed bearings and apparent sizes.
function resection(frame, world, initial) {
  if (frame.layout || frame.locked || !frame.shot.camera.every(k => !k.up && !k.orthoHeight &&
      k.target[2] < k.position[2] && k.target[0] === k.position[0] && k.target[1] === k.position[1])) return;
  const rows = [];
  for (const a of frame.anchors) {
    const x = a.object;
    if (x.trackId == null || !a.samples.length || median(x.observations.map(r => r.confidence ?? 0)) < .8) continue;
    const b = world.find(w => w.object.trackId === x.trackId && w.object.role === x.role &&
      w.object.kind === x.kind && w.support === a.support && w.samples?.length &&
      median(w.object.observations.map(r => r.confidence ?? 0)) >= .8);
    if (!b || rows.some(p => p.b === b)) continue;
    const { k, box: [l,t,r,d] } = a.samples[a.samples.length >> 1];
    if (!(r > l && d > t)) continue;
    const [dx,dy] = k.gateOffset ?? [0,0], f = 1 / span(k,1);
    const [w,h,z] = b.object.size;
    rows.push({ a,b,tracked:true, from:x.position, to:b.object.position, k, f, w,h,z,
      u: ((l+r-1)/2*a.aspect + dx), v: (.5-(t+d)/2 + dy),
      width:(r-l)*a.aspect, height:d-t, left:l<.015, right:r>.985, top:t<.015, bottom:d>.985 });
  }
  const fixed = rows.filter(p => p.a.support == null);
  if (fixed.length < 3 || Math.max(...fixed.map(p => p.u)) - Math.min(...fixed.map(p => p.u)) < .28) return;
  const origin = frame.shot.camera[frame.shot.camera.length >> 1].position;
  if (!(origin[1] > 0)) return;
  // Hypothesis parameters are the camera centre and yaw at the middle key.
  // During refinement all other keys follow the same similarity.
  function residual(p, [cx,cy,cz,yaw]) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const x = p.to[0]-cx, z = p.to[2]-cz;
    const scale = cy / origin[1];
    const depth = -s*x - c*z + (p.k.position[2]-origin[2])*scale;
    if (depth < .08) return 4;
    const factor = p.f / depth;
    const u = (c*x-s*z-(p.k.position[0]-origin[0])*scale)*factor;
    const v = (p.to[1]-p.k.position[1]*scale)*factor;
    const width = (Math.abs(c)*p.w + Math.abs(s)*p.z)*factor, height = p.h*factor;
    // A clipped edge supplies a one-sided constraint, not a silhouette centre.
    const dx = u-p.u, dy = v-p.v;
    const eX = (p.left && dx<0 || p.right && dx>0) ? Math.max(0,Math.abs(dx)-width*.45) : dx;
    const eY = (p.top && dy>0 || p.bottom && dy<0) ? Math.max(0,Math.abs(dy)-height*.45) : dy;
    const dw = Math.log(width/p.width), dh = Math.log(height/p.height);
    return Math.hypot(eX, eY*.8, p.left || p.right ? Math.min(dw,0)*.14 : dw*.15,
      p.top || p.bottom ? Math.min(dh,0)*.12 : dh*.12);
  }
  function loss(pose) {
    if (pose[1] < origin[1]*.65 || pose[1] > origin[1]*1.65) return Infinity;
    let cost = 0;
    for (const p of rows) {
      const e = residual(p,pose);
      cost += Math.log1p((e/.12)**2) * (p.a.support == null ? 1 : .7);
    }
    return cost;
  }
  const starts = [];
  if (initial) starts.push([...point(origin,initial.fit),initial.fit.yaw]);
  for (let i = 0; i < 24; i++) {
    const yaw = i*Math.PI/12, c = Math.cos(yaw), s = Math.sin(yaw);
    let best, min = Infinity;
    for (const p of rows) {
      const width = Math.abs(c)*p.w + Math.abs(s)*p.z;
      const depth = p.f * (p.left || p.right ? p.h/p.height : width/p.width);
      const x = p.u*depth/p.f;
      const pose = [p.to[0]-c*x+s*depth,origin[1],p.to[2]+s*x+c*depth,yaw];
      const cost = loss(pose);
      if (cost < min) { best = pose; min = cost; }
    }
    if (best) starts.push(best);
  }
  const candidates = starts.map(pose => ({pose, cost:loss(pose)})).sort((a,b) => a.cost-b.cost).slice(0,6);
  // Bounded pattern search in camera coordinates and around the centre of
  // interest. Orbit steps couple yaw and lateral travel under tight framing.
  for (const candidate of candidates) {
    for (let step = .32; step >= .002; step /= 2) for (let iter = 0; iter < 5; iter++) {
      const before = candidate.cost;
      for (let axis = 0; axis < 5; axis++) for (const sign of [-1,1]) {
        const [x,y,z,yaw] = candidate.pose;
        const c = Math.cos(yaw), s = Math.sin(yaw), delta = step*sign;
        const pose = [x,y,z,yaw];
        if (axis === 0) { pose[0] += c*delta; pose[2] -= s*delta; }
        if (axis === 1) { pose[0] += s*delta; pose[2] += c*delta; }
        if (axis === 2) pose[1] += delta*.4;
        if (axis === 3) pose[3] += delta*.5;
        if (axis === 4) {
          const range = median(rows.map(p => (x-p.to[0])*s + (z-p.to[2])*c));
          pose[3] += delta;
          pose[0] += range*(Math.sin(pose[3])-s);
          pose[2] += range*(Math.cos(pose[3])-c);
        }
        const cost = loss(pose);
        if (cost < candidate.cost) Object.assign(candidate,{pose,cost});
      }
      if (before === candidate.cost) break;
    }
  }
  const best = candidates.sort((a,b) => a.cost-b.cost)[0];
  if (!best) return;
  // Prefer the geometric estimate when it already explains the same landmarks.
  if (initial && initial.assigned.length >= rows.length &&
      best.cost >= .9 * loss(starts[0])) return;
  const [x,y,z,yaw] = best.pose, scale = y / origin[1];
  const fit = { yaw,scale,translation:sub([x,y,z],mul(rotate(origin,yaw),scale)) };
  const inliers = fixed.filter(p => residual(p,best.pose) < .26);
  if (inliers.length < 3 || inliers.length < fixed.length*.6 ||
      median(inliers.map(p => residual(p,best.pose))) > .19) return;
  const accepted = [];
  for (const p of rows) {
    const error = horizontal(sub(point(p.from,fit),p.to));
    const imageError = projection(p.a,p.to,fit);
    if (!Number.isFinite(imageError) || residual(p,best.pose) > (p.a.support == null ? .55 : .32)) continue;
    accepted.push({...p,error,imageError});
  }
  // A support-relative observation cannot validate the support itself.
  const assigned = accepted.filter(p => p.a.support == null ||
    accepted.some(q => q.a.object.trackId === p.a.support));
  if (assigned.filter(p => p.a.support == null).length < 3 ||
      initial && assigned.length < initial.assigned.length) return;
  return { fit,assigned,method:'anchors', reprojected:true };
}

function register(frame, world) {
  const pairs = links(frame.anchors, world);
  if (frame.locked) {
    // Supplied extrinsics already define world coordinates. Never move a
    // camera to make a claimed identity agree with the other cameras.
    const result = evaluate(identity, pairs.filter(p => p.tracked || p.a.strip ||
      p.cost < .08 && horizontal(sub(p.from, p.to)) < .05));
    return { ...result, method: 'provided' };
  }
  const hypotheses = [];
  for (const [i, p] of pairs.entries()) for (let j = 0; j < i; j++) {
    const q = pairs[j];
    if (p.a === q.a || p.b === q.b) continue;
    const translation = frame.layout && frame.trace.similarity >= .8 && pan(p,q);
    const fit = translation || estimate([p,q]);
    if (!fit) continue;
    const result = evaluate(fit, pairs);
    const rows = result.assigned;
    if (rows.length < 2) continue;
    const tracks = rows.filter(r => r.tracked).length;
    if (frame.layout) {
      if (frame.trace.similarity != null && frame.trace.similarity < .6) continue;
      if (rows.length < 3 && !translation) continue;
      if (rows.every(r => Math.abs(r.a.strip.luma - rows[0].a.strip.luma) < 6 &&
        Math.abs(r.a.strip.edgeY - rows[0].a.strip.edgeY) < .04)) continue;
    } else if (tracks < 2) {
      // Independently numbered furniture needs a constellation, never just a
      // type match. When a track is available prefer it over lookalikes.
      if (rows.length < 3 || new Set(rows.map(r => r.a.object.role)).size < 2 ||
          rows.some(r => !r.tracked && r.cost > .12)) continue;
    }
    hypotheses.push(result);
  }
  hypotheses.sort((a,b) => b.score - a.score);
  const best = hypotheses[0];
  if (!best) return;
  // Symmetric scenes and contradictory IDs can admit distinct, equally good
  // camera poses. In that case retain the original shot-local estimates.
  for (const alt of hypotheses.slice(1)) {
    if (alt.score < best.score * .94) break;
    const camera = frame.shot.camera[0].position;
    if (horizontal(sub(point(camera, best.fit), point(camera, alt.fit))) > .65 ||
        Math.cos(best.fit.yaw - alt.fit.yaw) < .96) return;
  }
  if (frame.layout && best.assigned.length === 2) return { ...best, method: 'layout' };
  const fit = estimate(best.assigned);
  const refined = fit && evaluate(fit, pairs);
  const result = refined?.assigned.length === best.assigned.length &&
    refined.score >= best.score * .98 ? refined : best;
  return { ...result, method: frame.layout ? 'layout' : 'anchors' };
}

function owner(o, frames) {
  const explicit = frames.find(f => f.shot.id === o.shotId || f.trace.tracks?.includes(o.id));
  if (explicit) return explicit;
  const times = o.observations?.map(obs => obs.t).filter(Number.isFinite) ?? [];
  const keys = o.keys?.filter(k => k.visible !== false) ?? [];
  const t = times[0] ?? keys[0]?.t;
  const frame = frames.find(f => f.shot.start <= t && t < f.shot.end);
  if (!frame || times.some(v => v < frame.shot.start || v >= frame.shot.end) ||
      keys.some(k => k.t < frame.shot.start || k.t > frame.shot.end)) return;
  return frame;
}

function prepare(scene, traces, aspect, ids) {
  const frames = scene.shots.map(shot => {
    const trace = traces.get(shot.id) ?? shot.trace ?? {};
    return { shot, trace, objects: [], anchors: [], layout: false };
  });
  const edges = [], floors = [], walls = [];
  for (const o of scene.objects) {
    if (o.shared || o.manual || o.edited) continue;
    if (o.source === 'assumed' && o.kind === 'plane') floors.push(o);
    if (o.source === 'edge-layout') edges.push(o);
    if (o.source === 'vision' && o.inferred && o.role === 'wall') walls.push(o);
    else if (o.source === 'vision' || o.source === 'motion-residual' ||
        (!o.source && o.trackId != null && (o.shotId || o.observations))) {
      owner(o, frames)?.objects.push(o);
    }
  }
  const vision = frames.some(f => f.objects.some(o => o.source !== 'motion-residual'));
  const supported = new Map();
  for (const f of frames) for (const o of f.objects) {
    const id = supportOf(o,f.objects);
    if (id != null) supported.set(o,id);
  }
  const supplied = scene.objects.some(o => o.source === 'provided' || o.source === 'manual');
  for (const f of frames) {
    const { shot, trace } = f;
    const cameraSource = trace.camera ?? shot.cameraSource;
    // When the provenance was stripped, only recognize the reconstruction
    // pipeline's own default, level, forward-facing camera as adjustable.
    const prior = shot.camera.every(k => k.position[2] === 5 && k.target[2] === 0 &&
      k.position[0] === k.target[0] && k.position[1] === k.target[1] && !k.orthoHeight && !k.up);
    f.locked = shot.cameraProvided === true || (cameraSource == null ? !prior :
      !['flow','fixed-prior','estimated','auto'].includes(cameraSource));
    for (const object of f.objects) {
      const support = supported.get(object);
      if (support != null) {
        const same = frames.flatMap(v => v.objects).filter(o => o.trackId === object.trackId && o.role === object.role);
        if (same.length < 2 || same.some(o => supported.get(o) !== support)) continue;
      } else if (!stable(object)) continue;
      if (!reliable(object)) continue;
      const samples = [];
      for (const obs of object.observations ?? []) {
        if (!Array.isArray(obs.box) || obs.box.length !== 4 || !obs.box.every(Number.isFinite)) continue;
        const k = sample(shot.camera, obs.t);
        samples.push({ k, ...basis(k), box: obs.box });
      }
      const a = { object, samples, aspect, support };
      a.imageError = projection(a, object.position, identity);
      if (a.imageError == null || a.imageError < .75) f.anchors.push(a);
    }
    if (vision || supplied) continue;
    f.layout = true;
    const layout = Array.isArray(trace.layout) ? trace.layout : [];
    for (const [i,p] of layout.entries()) {
      if (![p?.x,p?.w,p?.edgeY,p?.luma].every(Number.isFinite) ||
          p.x < 0 || p.x > 1 || p.w <= 0 || p.w > 1 || p.luma < 0 ||
          p.luma > 255 || p.edgeY < 0 || p.edgeY > 1) continue;
      let id = shot.id + '-mass-' + (i + 1);
      while (ids.has(id)) id += '-v';
      ids.add(id);
      const existing = f === frames[0] && edges[i];
      const object = existing || mass(shot.camera[0], aspect, p, i, id);
      f.anchors.push({ object, shot, aspect, strip: p });
    }
  }
  return { frames, walls, edges, floors, vision };
}

function diagnostic(frame, result) {
  const { fit, assigned, method } = result;
  const image = assigned.map(p => p.imageError).filter(Number.isFinite);
  return {
    shotId: frame.shot.id, method, anchorCount: frame.anchors.length,
    ...(result.reprojected && { reprojected:true }),
    ...(method === 'local' && { reason: frame.anchors.length < 2 ? 'insufficient-anchors' : 'no-consensus' }),
    matches: assigned.map(p => ({ from: p.a.object.id, to: p.b.object.id,
      evidence: p.tracked ? 'track' : p.a.strip ? 'layout' : 'geometry', error: round(p.error) })),
    rmsXZ: assigned.length ? round(Math.sqrt(mean(assigned.map(p => p.error ** 2)))) : null,
    meanImageError: image.length ? round(mean(image)) : null,
    transform: method === 'local' ? null : {
      yaw: round(fit.yaw), scale: round(fit.scale), translation: fit.translation.map(round),
    },
  };
}

// An unresolved cut may still repeat a landmark already in exactly the
// right place. Absorb only corroborated repeats, never use them to derive
// extrinsics or propagate unregistered furniture into the shared scene.
function localRepeats(frame, world) {
  if (frame.layout) return [];
  const candidates = links(frame.anchors, world).filter(p => p.tracked &&
    p.a.object.size.every((v,i) => ratio(v,p.b.object.size[i]) < 1.3) &&
    Math.hypot(...sub(p.from,p.to)) < .08 * Math.max(...p.b.object.size) + .03);
  return evaluate(identity, candidates).assigned;
}

function absorb(o, kept, shot, remove, remap) {
  kept.sourceShots.push(shot.id);
  if (o.observations) kept.observations = [...(kept.observations ?? []), ...o.observations]
    .sort((a,b) => a.t - b.t);
  remove.add(o);
  remap.set(o.id, kept.id);
}

function share(o, shots) {
  o.shared = true;
  o.sourceShots = shots;
  delete o.keys;
}

// Extend the generated reference plane only when registration takes a camera
// or an estimated object outside it. Never resize user-supplied geometry.
function cover(floor, scene) {
  const points = scene.shots.flatMap(s => s.camera.map(k => k.position))
    .concat(scene.objects.filter(o => o !== floor && o.shared).map(o => o.position));
  for (const i of [0,2]) {
    let low = floor.position[i] - floor.size[i]/2, high = low + floor.size[i];
    for (const p of points) {
      low = Math.min(low, p[i] - 1);
      high = Math.max(high, p[i] + 1);
    }
    if (high - low > floor.size[i] + 1e-6) {
      floor.position[i] = (high + low) / 2;
      floor.size[i] = high - low;
    }
  }
}

function solve(scene, traces, aspect, ids) {
  if (!scene.shots.length) return;
  // Visual refinement can replace a previously solved draft's proxies while
  // retaining scene metadata. Allow that transition once. Subsequent calls
  // must preserve edits to the registered objects and camera paths.
  const refinement = scene.space?.basis === 'layout' && scene.objects.some(o => o.source === 'vision');
  if (scene.space?.solver === 'upright-v1' && !refinement) return;
  const { frames, walls, edges, floors, vision } = prepare(scene, traces, aspect, ids);
  if (!frames.some(f => f.anchors.length) && !walls.length && !edges.length && !floors.length) return;
  const world = [], remove = new Set([...walls, ...floors.slice(1)]);
  if (refinement && vision) for (const o of scene.objects) {
    if (o.source === 'edge-layout' && o.shared && !o.manual && !o.edited) remove.add(o);
  }
  const remap = new Map();
  const decorations = new Map();
  const pending = new Set(frames);
  // Seed the coordinate system with calibrated shots or the most complete
  // view. Try deferred cuts again once a bridging shot contributes landmarks.
  const ordered = frames.slice().sort((a,b) => Number(b.locked) - Number(a.locked) ||
    (a.layout ? 0 : b.anchors.length - a.anchors.length));
  const seed = ordered.find(f => f.anchors.length);
  function apply(frame, result) {
    const { shot, objects, anchors } = frame;
    frame.diagnostic = diagnostic(frame, result);
    pending.delete(frame);
    const { fit, assigned } = result;
    if (fit !== identity) {
      shot.camera = shot.camera.map(k => pose(k, fit));
      for (const o of objects) {
        Object.assign(o, pose(o, fit, true));
        if (o.keys) o.keys = o.keys.map(k => pose(k, fit));
      }
    }
    for (const o of objects.filter(decor)) {
      const prior = decorations.get(o.trackId), kept = prior?.object;
      if (!kept) decorations.set(o.trackId,{object:o,shot});
      else if (assigned.length >= 3 && prior.shot !== shot && kept.kind === o.kind &&
          Math.hypot(...sub(kept.position,o.position)) < .35 * Math.max(...kept.size) &&
          kept.size.every((v,i) => ratio(v,o.size[i]) < 1.5)) {
        if (!kept.shared) share(kept,[prior.shot.id]);
        absorb(o, kept, shot, remove, remap);
      }
    }
    for (const a of anchors) {
      const o = a.object;
      const match = assigned.find(p => p.a === a);
      if (match) {
        absorb(o, match.b.object, shot, remove, remap);
        continue;
      }
      if (a.strip) {
        if (fit !== identity) Object.assign(o, pose(o, fit, true));
        // A change of segmentation or lighting does not justify another
        // background layer. Only grow the layout into uncovered regions.
        if (frame !== seed && world.some(b => horizontal(sub(o.position, b.object.position)) <
            .45 * (o.size[0] + b.object.size[0]) + .25)) continue;
        if (!scene.objects.includes(o)) scene.objects.push(o);
      } else if (world.some(b => o.trackId != null && o.trackId === b.object.trackId)) {
        // Same ID failed consensus. Preserve the local object and its keys.
        continue;
      }
      // Keep animation until another registered view confirms a stationary prop.
      if (a.support != null) a.pendingKeys = o.keys;
      share(o, [shot.id]);
      world.push(a);
    }
  }
  if (seed) apply(seed, { fit: identity, assigned: [], method: seed.locked ? 'provided' : 'reference' });
  while (pending.size && world.length) {
    const before = pending.size;
    for (const f of pending) {
      const spatial = register(f, world);
      const result = resection(f,world,spatial) ?? spatial;
      if (result) apply(f, result);
    }
    if (pending.size === before) break;
  }
  for (const a of world) if (a.support != null && a.object.sourceShots.length === 1) {
    delete a.object.shared;
    delete a.object.sourceShots;
    if (a.pendingKeys) a.object.keys = a.pendingKeys;
  }
  for (const f of pending) {
    const assigned = localRepeats(f, world);
    for (const match of assigned) absorb(match.a.object, match.b.object, f.shot, remove, remap);
    f.diagnostic = diagnostic(f, { fit: identity, assigned, method: 'local' });
  }
  // Some v1 producers only supply a shot ID or observation times. A failed
  // alignment must not make all such local assets visible in every shot.
  for (const f of frames) for (const o of f.objects) {
    if (o.shared || o.keys || remove.has(o) || o.visible === false) continue;
    const { start, end } = f.shot;
    o.keys = [{ t: start, position: o.position, visible: true }, { t: end, position: o.position, visible: false }];
    if (start > frames[0].shot.start) o.keys.unshift({ t: frames[0].shot.start, position: o.position, visible: false });
  }
  const order = new Map(frames.map((f,i) => [f.shot.id, i]));
  for (const a of world) a.object.sourceShots?.sort((a,b) => order.get(a) - order.get(b));
  for (const { object } of decorations.values()) object.sourceShots?.sort((a,b) => order.get(a) - order.get(b));

  const all = [...order.keys()];
  if (floors.length) share(floors[0], all.slice());
  if (vision) for (const o of edges) remove.add(o);
  else for (const o of edges) if (!o.shared) share(o, [frames[0].shot.id]);
  // A fabricated rear wall can bisect a reverse shot. Keep at most the
  // reference backdrop and only if all camera paths stay on its front side.
  const wall = walls.find(o => owner(o, frames) === seed);
  if (wall && seed && !world.some(a => a.object.role === 'wall') &&
      frames.every(f => f.shot.camera.every(k => k.position[2] > wall.position[2] + .1))) {
    remove.delete(wall);
    share(wall, [seed.shot.id]);
  }
  scene.objects = scene.objects.filter(o => !remove.has(o));
  if (floors.length) cover(floors[0], scene);
  const removed = new Set([...remove].map(o => o.id));
  for (const { trace } of frames) if (Array.isArray(trace.tracks)) {
    trace.tracks = [...new Set(trace.tracks.map(id => remap.get(id) ?? id).filter(id => !removed.has(id)))];
  }
  scene.space = { ...scene.space, solver: 'upright-v1', basis: vision || scene.objects.some(o => o.source === 'vision') ? 'vision' : 'layout',
    referenceShot: seed?.shot.id ?? null,
    shots: frames.map(f => f.diagnostic) };
}

export function shareSceneSpace(program) {
  if (program?.version !== 1 || !Array.isArray(program.scenes)) throw new TypeError('Expected v1 program');
  const out = structuredClone(program);
  const trace = out.provenance?.trace;
  const traces = new Map(Array.isArray(trace) ? trace.map(row => [row.shotId, row]) : []);
  const ids = new Set(out.scenes.flatMap(s => [s.id, ...s.shots.map(k => k.id), ...s.objects.map(o => o.id)]));
  for (const scene of out.scenes) solve(scene, traces, out.width / out.height, ids);
  return out;
}
