// Deterministic data-only tools. No filesystem, external asset references or code evaluation.
import { cameraAt, forward, lift, vec } from './geometry.mjs';
import { validateProgram } from './validate.mjs';

import { whiteboxAssets as assets } from '../../whitebox-assets.mjs';

function requireValue(test, message) {
  if (!test) throw new Error(message);
}

function fields(value, allowed) {
  requireValue(value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype, 'Expected plain JSON object');
  for (const key of Reflect.ownKeys(value)) {
    requireValue(allowed.includes(key) && 'value' in Object.getOwnPropertyDescriptor(value, key), 'Unexpected field');
  }
}

export function search_asset(args = {}) {
  fields(args, ['query']);
  const { query = '' } = args;
  requireValue(typeof query === 'string' && query.length <= 128, 'Invalid query');
  const terms = query.trim().toLowerCase().split(/\s+/);
  return structuredClone(assets.filter(a => terms.every(q => [a.id, a.name, a.category, a.kind].some(s => s.includes(q)))));
}

const diff = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const mix = (a, b, f) => a.map((v, i) => v + f * (b[i] - v));
const inside = (shot, t) => Number.isFinite(t) && t >= shot.start && t < shot.end;

export function verify_4d(program) {
  const { issues } = validateProgram(program);
  const warnings = [];
  if (issues.length) return { ok: false, issues, warnings };
  function checkTrack(keys, owner, scene) {
    for (let i = 1; i < keys.length; i++) {
      const a = keys[i - 1], b = keys[i];
      if (a.visible === false || b.visible === false) continue;
      if (scene && !scene.shots.some(s => inside(s, a.t) && inside(s, b.t))) continue;
      const step = Math.hypot(...diff(b.position, a.position));
      const speed = step / (b.t - a.t);
      const warn = (code, value) => warnings.push({ code, id: owner.id, start: a.t, end: b.t, value });
      if (speed > 15 && step > .5) warn('teleport', speed);
      if (scene) {
        const x = a.size ?? owner.size, y = b.size ?? owner.size;
        const ratio = Math.max(...x.map((v, j) => Math.max(v / y[j], y[j] / v)));
        if (ratio > 2 && b.t - a.t < 1) warn('scale-jump', ratio);
      }
    }
  }
  for (const scene of program.scenes) {
    if (!scene.objects.length) warnings.push({ code: 'empty-set', id: scene.id });
    for (const shot of scene.shots) checkTrack(shot.camera, shot);
    for (const o of scene.objects) checkTrack(o.keys ?? [], o, scene);
  }
  return { ok: true, issues, warnings };
}

function checked(program) {
  const result = validateProgram(program);
  requireValue(result.ok, 'Invalid program ' + JSON.stringify(result.issues.slice(0, 3)));
  return program;
}

function lookup(program, id, type) {
  requireValue(typeof id === 'string' && id.length > 0, 'Expected id');
  for (const scene of program.scenes) {
    const item = type === 'scenes' ? scene : scene[type].find(o => o.id === id);
    if (item?.id === id) return { scene, item };
  }
  throw new Error('Unknown id in ' + type);
}

function objectAt(o, t) {
  const keys = o.keys ?? [];
  const i = keys.findIndex(k => k.t >= t);
  if (!keys.length) return { position: [...o.position], t };
  if (i <= 0 || keys[i].t === t) return { ...(i < 0 ? keys.at(-1) : keys[i]), t };
  const a = keys[i - 1], b = keys[i], f = (t - a.t) / (b.t - a.t);
  const k = { t, position: mix(a.position, b.position, f) };
  if (a.visible !== undefined) k.visible = a.visible;
  if (a.size || b.size) k.size = mix(a.size ?? o.size, b.size ?? o.size, f);
  if (a.rotation || b.rotation) {
    const x = a.rotation ?? o.rotation ?? [0, 0, 0, 1], y = b.rotation ?? o.rotation ?? [0, 0, 0, 1];
    const q = mix(x, dot(x, y) < 0 ? y.map(v => -v) : y, f);
    k.rotation = q.map(v => v / Math.hypot(...q));
  }
  return k;
}

function put(keys, key) {
  const i = keys.findIndex(k => k.t >= key.t);
  if (i < 0) keys.push(key);
  else if (keys[i].t === key.t) keys[i] = { ...keys[i], ...key };
  else keys.splice(i, 0, key);
}

const transform = ['position', 'size', 'rotation', 'visible'];
function patchFor(edit) {
  const patch = edit.patch ?? {};
  const allowed = edit.op === 'camera' ? ['position', 'target', 'up', 'fov', 'gateOffset', 'orthoHeight']
    : edit.op === 'key' ? transform : [...transform, 'name', 'color'];
  fields(patch, allowed);
  requireValue(edit.op === 'add' || Object.keys(patch).length > 0, 'Empty patch');
  for (const [k, v] of Object.entries(patch)) {
    if (k === 'visible') requireValue(typeof v === 'boolean', 'Invalid visibility');
    else if (k === 'name') requireValue(typeof v === 'string' && v.length > 0 && v.length <= 128, 'Invalid name');
    else if (k === 'color') requireValue(typeof v === 'string' && /^#[a-f0-9]{6}$/i.test(v), 'Invalid color');
    else if (k === 'fov' || k === 'orthoHeight') requireValue(Number.isFinite(v) && v > 0, 'Invalid lens');
    else requireValue(vec(v, k === 'rotation' ? 4 : k === 'gateOffset' ? 2 : 3), 'Invalid vector');
  }
  return structuredClone(patch);
}

export function edit_scene(program, args) {
  fields(args, ['edits']);
  requireValue(Array.isArray(args.edits) && args.edits.length > 0 && args.edits.length <= 256, 'Expected 1–256 edits');
  const out = structuredClone(checked(program)), trace = [];
  for (const edit of args.edits) {
    fields(edit, ['op', 'objectId', 'shotId', 'sceneId', 'assetId', 't', 'patch']);
    const { op, objectId, shotId, sceneId, assetId, t } = edit;
    const patch = patchFor(edit);
    if (op === 'add') {
      fields(edit, ['op', 'sceneId', 'assetId', 'objectId', 'patch']);
      const { scene } = lookup(out, sceneId, 'scenes');
      const asset = assets.find(a => a.id === assetId);
      requireValue(asset && typeof objectId === 'string' && /^[\w.-]{1,100}$/.test(objectId) &&
        !['__proto__', 'prototype', 'constructor'].includes(objectId), 'Invalid asset or id');
      const { name, kind, size, color } = asset;
      scene.objects.push({ id: objectId, name, kind, size: [...size], color,
        ...(kind !== 'person' && scene.space ? { shared:true } : {}),
        position: [0, (patch.size ?? size)[1] / 2, 0], ...patch });
    } else if (op === 'update') {
      fields(edit, ['op', 'objectId', 'patch']);
      Object.assign(lookup(out, objectId, 'objects').item, patch);
    } else if (op === 'key') {
      fields(edit, ['op', 'objectId', 't', 'patch']);
      const { item, scene } = lookup(out, objectId, 'objects');
      requireValue(scene.shots.some(s => inside(s, t)) || t === scene.shots.at(-1).end, 'Invalid object time');
      const k = objectAt(item, t);
      delete item.shared;
      put(item.keys ??= [], { ...k, ...patch });
    } else if (op === 'camera') {
      fields(edit, ['op', 'shotId', 't', 'patch']);
      const { item } = lookup(out, shotId, 'shots');
      requireValue(inside(item, t) || t === item.end, 'Invalid camera time');
      put(item.camera, { ...cameraAt(item.camera, t), t, ...patch });
    } else throw new Error('Unknown edit op');
    trace.push({ op, id: objectId ?? shotId, ...(t !== undefined && { t }), fields: Object.keys(patch) });
  }
  return { program: checked(out), report: { applied: trace.length, trace } };
}

// Build an affine screen basis at fixed axial depth via the shared lens model.
// Project onto the right/down axes and optimize only those two degrees of freedom.
function fit(camera, aspect, origin, x, y, maxStep) {
  const depth = dot(diff(origin, camera.position), forward(camera));
  requireValue(depth > 1e-5, 'Object behind camera');
  const corner = lift(camera, aspect, 0, 0, depth);
  const axes = [diff(lift(camera, aspect, 1, 0, depth), corner), diff(lift(camera, aspect, 0, 1, depth), corner)];
  const residual = p => axes.map((a, i) => dot(diff(p, corner), a) / dot(a, a) - [x, y][i]);
  const error = p => Math.hypot(...residual(p));
  const before = error(origin);
  requireValue(Number.isFinite(before), 'Degenerate projection');
  let position = origin;
  const history = [before];
  // First try the unconstrained least-squares solution. On the boundary
  // use projected gradient steps to account for unequal screen axis scales.
  const step = Math.min(...axes.map(a => dot(a, a)));
  for (let i = 0; i < 16 && history.at(-1) > 1e-7; i++) {
    const r = residual(position);
    const proposal = position.map((v, j) => v - axes.reduce((sum, a, k) =>
      sum + a[j] * r[k] * (i === 0 ? 1 : step / dot(a, a)), 0));
    const distance = Math.hypot(...diff(proposal, origin));
    const next = distance > maxStep ? mix(origin, proposal, maxStep / distance) : proposal;
    const after = error(next);
    if (!(after < history.at(-1) - 1e-12)) break;
    history.push(after);
    position = next;
  }
  return { position, before, after: history.at(-1), history };
}

// Use one position for all observations of a shared prop. Each camera's
// normalized image coordinates are evaluated at the proposed depth. Bound
// the total displacement from the original position, even across iterations.
function fitSet(rows, aspect, maxStep) {
  const origin = rows[0].original.position;
  const views = rows.map(({ shot, t, entry }) => {
    const c = cameraAt(shot.camera, t), dir = forward(c);
    const target = diff(lift(c, aspect, entry.x, entry.y, 1), c.position);
    const axes = [[1,0],[0,1]].map(([x,y]) => {
      const axis = diff(lift(c, aspect, x, y, 1), lift(c, aspect, 0, 0, 1));
      return axis.map(v => v / dot(axis, axis));
    });
    return p => {
      const ray = diff(p, c.position), depth = dot(ray, dir);
      if (!(depth > 1e-5)) return null;
      const divisor = c.orthoHeight ? 1 : depth;
      return axes.map(axis => {
        const uv = dot(ray, axis) / divisor;
        const gradient = c.orthoHeight ? axis : axis.map((v,i) => (v - uv * dir[i]) / depth);
        return { residual:uv - dot(target, axis), gradient };
      });
    };
  });
  function evaluate(p) {
    const errors = [], grad = [0,0,0];
    let total = 0, norm = 0;
    for (const view of views) {
      const projected = view(p);
      if (!projected) return null;
      let sq = 0;
      for (const { residual, gradient } of projected) {
        sq += residual ** 2;
        norm += dot(gradient, gradient);
        for (let i = 0; i < 3; i++) grad[i] += residual * gradient[i];
      }
      total += sq;
      errors.push(Math.sqrt(sq));
    }
    return { errors, grad, norm, total };
  }
  let p = origin, result = evaluate(p);
  requireValue(Number.isFinite(result?.total), 'Invalid shared projection');
  const history = result.errors.map(v => [v]);
  for (let i = 0; i < 48 && result.total > 1e-12; i++) {
    let step = 1 / result.norm;
    let proposal = p, next;
    for (let j = 0; j < 10; j++, step /= 2) {
      const q = p.map((v,k) => v - step * result.grad[k]);
      const length = Math.hypot(...diff(q, origin));
      proposal = length > maxStep ? mix(origin, q, maxStep / length) : q;
      next = evaluate(proposal);
      if (next && next.total < result.total) break;
    }
    if (!next || !(next.total < result.total - 1e-14)) break;
    p = proposal;
    result = next;
    next.errors.forEach((e,k) => history[k].push(e));
  }
  rows.forEach(({ entry }, i) => Object.assign(entry,
    { before:history[i][0], after:history[i].at(-1), history:history[i], to:[...p] }));
  return [...p];
}

export function optimize_params(program, args) {
  fields(args, ['observations', 'maxStep']);
  const { observations, maxStep = 1 } = args;
  requireValue(Number.isFinite(maxStep) && maxStep > 0 && maxStep <= 5, 'Invalid maxStep');
  requireValue(Array.isArray(observations) && observations.length > 0 && observations.length <= 512, 'Expected 1–512 observations');
  const out = structuredClone(checked(program)), trace = [], seen = new Set(), fits = [], changed = new Set();
  const shared = new Map();
  for (const obs of observations) {
    fields(obs, ['shotId', 'objectId', 't', 'x', 'y']);
    const { shotId, objectId, t, x, y } = obs;
    const { scene, item: shot } = lookup(program, shotId, 'shots');
    const object = scene.objects.find(o => o.id === objectId);
    requireValue(object && inside(shot, t) && [x, y].every(v => Number.isFinite(v) && v >= 0 && v <= 1), 'Invalid observation');
    const token = JSON.stringify([objectId, t]);
    requireValue(!seen.has(token), 'Duplicate observation');
    seen.add(token);
    const original = objectAt(object, t);
    requireValue((original.visible ?? object.visible) !== false, 'Invisible object');
    const fitResult = fit(cameraAt(shot.camera, t), program.width / program.height, original.position, x, y, maxStep);
    const { position, before, after, history } = fitResult;
    trace.push({ shotId, objectId, t, x, y, before, after, history, from: [...original.position], to: [...position] });
    if (object.shared && !object.keys?.length) {
      if (!shared.has(objectId)) shared.set(objectId, []);
      shared.get(objectId).push({ shot, t, original, entry:trace.at(-1) });
      continue;
    }
    fits.push({ object, shot, t, original, position, before, after });
    if (before !== after) changed.add(objectId);
  }
  for (const [id, rows] of shared) {
    lookup(out, id, 'objects').item.position = rows.length === 1 ? rows[0].entry.to.slice()
      : fitSet(rows, program.width / program.height, maxStep);
  }
  // Even a zero-error mark needs a key when a neighbouring correction
  // could otherwise move it through interpolation.
  for (const { object, shot, t, original, position, before, after } of fits) {
    if (!changed.has(object.id)) continue;
    const { item: target, scene } = lookup(out, object.id, 'objects');
    const keys = target.keys ??= [];
    // Restore the original curve on both sides of each correction. Never
    // overwrite a different edited key or a previously fitted observation.
    const anchors = [Math.max(shot.start, t - .5), Math.min(shot.end, t + .5)];
    if (t === shot.start && t > scene.shots[0].start) anchors.push(Math.max(scene.shots[0].start, t - 1 / program.fps));
    for (const anchor of before === after ? [] : anchors) {
      if (anchor !== t && !keys.some(k => k.t === anchor)) put(keys, structuredClone(objectAt(object, anchor)));
    }
    put(keys, { ...structuredClone(original), position: [...position] });
  }
  const rmse = field => Math.sqrt(trace.reduce((sum, row) => sum + row[field] ** 2, 0) / trace.length);
  return { program: checked(out), report: { before: rmse('before'), after: rmse('after'), trace } };
}
