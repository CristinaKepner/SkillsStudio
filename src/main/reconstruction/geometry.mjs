import { W, H } from './vision-core.mjs';

export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const round = x => Math.round(x * 1e6) / 1e6;
const add = (a, b) => a.map((x, i) => x + b[i]);
const mul = (a, k) => a.map(x => x * k);
const sub = (a, b) => add(a, mul(b, -1));
const cross = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a];
const unit = v => mul(v, 1 / Math.hypot(...v));
const Y = [0, 1, 0];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const vec = (v, n = 3) => Array.isArray(v) && v.length === n && v.every(Number.isFinite);
export const coincident = (a, b) => Math.hypot(...sub(a, b)) < 1e-7;
export const parallel = (a, b) => Math.hypot(...cross(a, b)) < 1e-7;
export const forward = k => unit(sub(k.target, k.position));
const tangent = fov => Math.tan(fov * Math.PI / 360);

export function rolledUp(k, degrees) {
  const dir = forward(k);
  const right = unit(cross(dir, parallel(dir, Y) ? [0, 0, 1] : Y));
  const angle = degrees * Math.PI / 180;
  return add(mul(cross(right, dir), Math.cos(angle)), mul(right, -Math.sin(angle)));
}

export function cameraAt(camera, t) {
  if (t <= camera[0].t) return camera[0];
  if (t >= camera.at(-1).t) return camera.at(-1);
  let lo = 0, hi = camera.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (camera[mid].t <= t) lo = mid;
    else hi = mid;
  }
  const a = camera[lo], b = camera[hi], f = (t - a.t) / (b.t - a.t);
  const lerp = (u, v) => add(mul(u, 1 - f), mul(v, f));
  return { t, position: lerp(a.position, b.position), target: lerp(a.target, b.target),
    ...((a.gateOffset || b.gateOffset) && { gateOffset: lerp(a.gateOffset ?? [0, 0], b.gateOffset ?? [0, 0]) }),
    ...(a.orthoHeight && { orthoHeight: a.orthoHeight + ((b.orthoHeight ?? a.orthoHeight) - a.orthoHeight) * f }),
    up: lerp(a.up ?? Y, b.up ?? Y), fov: a.fov + (b.fov - a.fov) * f };
}

// Pixel centres are normalized, with (0,0) in the upper left. Depth is axial.
export function lift(k, aspect, x, y, depth) {
  const dir = forward(k);
  const right = unit(cross(dir, k.up ?? Y)), up = cross(right, dir);
  const scale = k.orthoHeight ?? 2 * depth * tangent(k.fov);
  const [dx, dy] = k.gateOffset ?? [0, 0];
  const offset = add(mul(right, ((x - .5) * aspect + dx) * scale), mul(up, (.5 - y + dy) * scale));
  return add(add(k.position, mul(dir, depth)), offset).map(round);
}

// Evaluate the actual program camera (including supplied tracks and lens
// limits), assuming held-out image features lie on the reference plane.
export function cameraError(camera, samples, aspect) {
  let count = 0, behind = 0, fixed = 0, program = 0;
  for (let i = 1; i < samples.length; i++) {
    const a = cameraAt(camera, samples[i - 1].t), b = cameraAt(camera, samples[i].t);
    const dir = forward(b), right = unit(cross(dir, b.up ?? Y)), up = cross(right, dir);
    for (const p of samples[i].heldOut) {
      const point = lift(a, aspect, .5 + p.x / W, .5 + p.y / H, 5);
      const ray = sub(point, b.position);
      const depth = dot(ray, dir), height = b.orthoHeight ?? 2 * depth * tangent(b.fov);
      if (!(depth > 0 && height > 0)) { behind++; continue; }
      const [dx, dy] = b.gateOffset ?? [0, 0];
      const x = (dot(ray, right) / height - dx) * W / aspect, y = (dy - dot(ray, up) / height) * H;
      if (!Number.isFinite(x + y)) { behind++; continue; }
      count++;
      fixed += Math.hypot(p.dx, p.dy);
      program += Math.hypot(x - p.x - p.dx, y - p.y - p.dy);
    }
  }
  return { count, unprojectable: behind, fixedViewPx: count ? round(fixed / count) : null,
    programPx: count ? round(program / count) : null };
}

// Single-view gauge: a level camera 5 m from the reference plane. Expansion is
// explained by optical zoom. A dolly and a zoom cannot be separated here.
export function cameraFromFlow(samples, start, aspect) {
  let x = 0, y = 1.6, fov = 45;
  const key = t => ({ t, position: [x, y, 5], target: [x, y, 0], fov });
  const keys = [key(start)];
  for (const s of samples.slice(1)) {
    fov = clamp(360 / Math.PI * Math.atan(tangent(fov) / (1 + s.zoom)), 18, 90);
    const scale = 10 * tangent(fov);
    x = round(x - s.dx / W * scale * aspect);
    y = round(y + s.dy / H * scale);
    keys.push(key(s.t));
  }
  return keys;
}

// Associate compact motion regions. Require repeated detections; no semantic label.
function tracks(samples) {
  const all = [];
  let active = [];
  for (const [i, s] of samples.entries()) {
    active = active.filter(track => i - track.last <= 2);
    for (const box of s.boxes.slice(0, 2)) {
      let best, cost = .24;
      for (const track of active) {
        if (track.last === i) continue;
        const p = track.points.at(-1);
        const d = Math.hypot(box.x - p.x - s.dx / W, box.y - p.y - s.dy / H)
          + .25 * (Math.abs(box.w - p.w) + Math.abs(box.h - p.h));
        if (d < cost) { cost = d; best = track; }
      }
      if (!best) {
        best = { points: [] };
        active.push(best);
        all.push(best);
      }
      best.last = i;
      best.points.push({ t: s.t, ...box });
    }
  }
  return all.filter(a => a.points.length >= 3).sort((a, b) => b.points.length - a.points.length).slice(0, 4);
}

export function motionObjects(shot, samples, aspect) {
  return tracks(samples).map(({ points }, i) => {
    const keys = points.map(p => {
      const k = cameraAt(shot.camera, p.t);
      const depth = 3.5, scale = k.orthoHeight ?? 2 * depth * tangent(k.fov);
      return { t: p.t, position: lift(k, aspect, p.x, p.y, depth),
        size: [Math.max(.12, p.w * scale * aspect), Math.max(.12, p.h * scale), .32], visible: true };
    });
    const { position, size } = keys[0];
    const end = Math.min(shot.end, keys.at(-1).t + .18);
    keys.push({ ...keys.at(-1), t: end, visible: false });
    return { name: '运动区域 ' + (i + 1), kind: 'box', position, size, color: '#b0cadd',
      source: 'motion-residual', keys, imageTrack: points };
  });
}

// The generated floor has its top at y=0. Correct only inferred boxes. A
// supplied set or performer may deliberately be below the reference plane.
export function clearFloor(box, repairs) {
  for (const k of box.keys) {
    const bottom = k.position[1] - k.size[1] / 2;
    if (bottom >= 0) continue;
    repairs.push({ id: box.id, t: k.t, field: 'bottomY', before: bottom, after: 0 });
    k.position = [k.position[0], k.size[1] / 2, k.position[2]];
  }
  box.position = box.keys[0].position;
}

export function limitVisibility(object, start, end, sceneStart) {
  const keys = object.keys ??= [{ t: start, position: object.position, visible: true }];
  if (keys[0].t > sceneStart) {
    keys[0].visible ??= true;
    keys.unshift({ ...keys[0], t: sceneStart, visible: false });
  }
  if (keys.at(-1).t < end && keys.at(-1).visible !== false) keys.push({ ...keys.at(-1), t: end, visible: false });
  else if (keys.at(-1).t === end) keys.at(-1).visible = false;
  return object;
}

export function environment(shot, layout, aspect) {
  const k = shot.camera[0];
  const objects = [];
  for (const p of layout) {
    const depth = 7 + p.luma / 128;
    const span = k.orthoHeight ?? depth * 2 * tangent(k.fov);
    const position = lift(k, aspect, p.x, .5, depth);
    const h = Math.max(1, span * (1 - p.edgeY * .68));
    position[1] = h / 2;
    const shade = (160 + Math.round(p.luma / 4)).toString(16);
    objects.push({ name: '背景体块 ' + (objects.length + 1), kind: 'box', position,
      size: [span * aspect * p.w, h, .4 + p.edgeY], color: '#' + shade.repeat(3), source: 'edge-layout' });
  }
  return objects;
}

export function floorFor(shots) {
  let minX = 0, maxX = 0, minZ = 0, maxZ = 0;
  for (const shot of shots) for (const k of shot.camera) {
    for (const [x, , z] of [k.position, k.target]) {
      minX = Math.min(x, minX); maxX = Math.max(x, maxX);
      minZ = Math.min(z, minZ); maxZ = Math.max(z, maxZ);
    }
  }
  return { name: '参考地面', kind: 'plane', position: [(minX + maxX) / 2, -.025, (minZ + maxZ) / 2],
    size: [maxX - minX + 24, .05, maxZ - minZ + 18], color: '#e1e4e8', source: 'assumed' };
}

// Only explicit observations can produce people. Reference tracks use foot
// pivots, whereas the program uses object centres.
export function actorFromMark(mark, shot, aspect) {
  const height = mark.posture === 'seated' ? 1.2 : 1.72;
  const samples = mark.whiteModel?.samples?.length ? mark.whiteModel.samples : [mark];
  const keys = samples.map(sample => {
    const t = sample.t ?? (sample.timeUs == null ? shot.start : sample.timeUs / 1e6);
    const root = sample.root ?? sample;
    let position;
    if (vec(root.position)) position = add(root.position, [0, height / 2, 0]);
    else {
      const k = cameraAt(shot.camera, t);
      const h = root.height ?? mark.height;
      const d = root.depthM ?? (h > 0 && !k.orthoHeight ? height / (2 * h * tangent(k.fov)) : 5);
      const x = root.x ?? mark.x;
      if (!Number.isFinite(x)) throw new Error('Actor requires x or an observed world position');
      position = lift(k, aspect, x, root.y ?? mark.y ?? .5, d);
      if (Number.isFinite(root.floorY)) position[1] = root.floorY + height / 2;
    }
    const key = { t, position, visible: sample.visible ?? true };
    if (Number.isFinite(sample.facingDeg)) {
      const angle = sample.facingDeg * Math.PI / 360;
      key.rotation = [0, Math.sin(angle), 0, Math.cos(angle)];
    }
    return key;
  });
  return { name: mark.name || mark.label || '观察到的人物', kind: 'person', position: keys[0].position,
    size: [.5, height, .36], color: mark.color || '#dfc6ae', keys, source: 'actor-mark' };
}
