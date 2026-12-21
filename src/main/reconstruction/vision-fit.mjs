import { cameraAt, clamp, forward, lift, round, vec } from './geometry.mjs';
import { types, overlap } from './vision-observations.mjs';
import { centerPortrait } from './framing.mjs';

const span = camera => 2 * Math.tan(camera.fov * Math.PI / 360);
const minus = (a, b) => a.map((v, i) => v - b[i]);
const distance = (a, b) => Math.hypot(...minus(a, b));
const median = list => list.sort((a, b) => a - b)[Math.floor(list.length / 2)];
const depthOf = (camera, position) => {
  const offset = minus(position, camera.position);
  return forward(camera).reduce((sum, v, i) => sum + v * offset[i], 0);
};
const poses = {
  stand: [.5, 1.72, .36], walk: [.52, 1.72, .65], run: [.55, 1.6, 1.02],
  sit: [.55, 1.25, .78], crouch: [.58, 1.05, .8], lie: [.58, .38, 1.75],
};
const animals = { dog: [.32, .72, 1.05], cat: [.2, .36, .68] };
function body(type, pose) {
  if (type === 'actor') return [...poses[pose]];
  const [w, h, d] = animals[type];
  return [w, h * (pose === 'lie' ? .6 : pose === 'crouch' ? .75 : 1), d * (pose === 'sit' ? .75 : 1)];
}
const angles = { front: 0, 'front-right': 45, right: 90, 'back-right': 135,
  back: 180, 'back-left': -135, left: -90, 'front-left': -45 };
const thickness = {
  phone: .02, wall: .1, door: .08, window: .06, monitor: .16, shelf: .35, bookcase: .35, fridge: .68, cabinet: .5,
  table: .8, sofa: .88, bed: 1.9, chair: .55, stairs: 2, vehicle: 1.8, bag: .18, set: .42,
};
const architecture = new Set(['wall', 'door', 'window']);
const furniture = new Set(['chair', 'stool', 'sofa', 'table', 'bed', 'cabinet', 'shelf', 'bookcase', 'fridge', 'stairs', 'column', 'tree', 'plant', 'vehicle']);

// Reconnect a one-frame ID drift only for unambiguous near-identical detections.
// IDs seen together, repeated IDs and identities from earlier batches win.
function associate(rows, catalog) {
  const grouped = new Map();
  for (const { items } of rows) for (const item of items) {
    if (!grouped.has(item.id)) grouped.set(item.id, []);
    grouped.get(item.id).push(item);
  }
  const order = [...rows].sort((a, b) => Number(b.frame.main) - Number(a.frame.main));
  const anchors = [];
  for (const { items } of order) for (const item of items) {
    const matches = anchors.filter(a => a.type === item.type && a.id !== item.id &&
      !items.some(other => other.id === a.id) && overlap(a.box, item.box) > .68 &&
      (!a.layer || !item.layer || a.layer === item.layer));
    if (matches.length === 1 && grouped.get(item.id).length === 1 && !catalog.has(item.id) &&
        grouped.get(matches[0].id).length === 1) {
      const from = item.id;
      item.id = matches[0].id;
      for (const other of items) if (other.on === from) other.on = item.id;
    } else if (!anchors.some(a => a.id === item.id)) anchors.push(item);
  }
  for (const { items } of rows) for (const item of items) {
    const anchor = anchors.find(a => a.id === item.id);
    for (const key of ['layer', 'facing', 'on']) if (item[key] == null && anchor[key] != null) item[key] = anchor[key];
    if (item.type !== 'actor') continue;
    if (!item.crop && overlap(item.box, anchor.box) > .45 && anchor.crop) item.crop = anchor.crop;
    if (['unknown', 'hold', 'reach', 'still'].includes(item.action) && Object.hasOwn(poses, anchor.action)) {
      item.action = anchor.action;
    }
  }
}

function personExtent(item, aspect, pose) {
  const [l, t, r, b] = item.box;
  const ratio = (r - l) * aspect / (b - t);
  let crop = item.crop;
  if (crop === 'head' && (ratio > 1.35 || ratio < .58 && (l < .02 || r > .98))) crop = 'chest';
  if (!crop || crop === 'occluded' || (crop === 'full' && b > .99 && ratio > .7 && pose === 'stand')) {
    crop = 'full';
    if (b > .975 || item.crop === 'occluded' || ratio > .82 && pose === 'stand') {
      crop = ratio > .92 ? 'head' : ratio > .59 ? 'chest' : ratio > .36 ? 'waist' : 'knees';
    }
  }
  // Estimate the full projected silhouette from the visible anatomical segment.
  const fraction = pose === 'lie' ? 1 : ({
    full: 1, knees: .76, waist: .52, chest: .33, head: .155, legs: .5,
  })[crop];
  let height = (b - t) / Math.min(1, fraction * (pose === 'sit' && crop !== 'legs' ? 1.32 : 1));
  // A wide shoulder span is often stronger evidence of a tight close-up than
  // "waist" vs "chest", especially when hands or furniture mask the torso.
  if (pose === 'sit' && crop === 'knees' && b < .95) {
    // Seated knees project beside the torso. Their horizontal spread does not
    // imply a close-up when the lower body is hidden behind foreground props.
    height = (b - t) / .87;
  } else if (['knees', 'waist', 'chest'].includes(crop) && pose !== 'lie') {
    const shoulderHeight = (r - l) * aspect * poses[pose][1] / .50;
    height += .8 * (clamp(shoulderHeight, height * .92, height * 2.1) - height);
  }
  return { height, center: crop === 'legs' ? b - height / 2 : t + height / 2, crop };
}

function estimate(frame, item, aspect) {
  const { box: [l, t, r, b], type, action } = item;
  const camera = cameraAt(frame.shot.camera, frame.t);
  const pose = type === 'actor' || animals[type] ? (Object.hasOwn(poses, action) ? action : action === 'bend' ? 'crouch' : 'stand') : null;
  const height = pose ? body(type, pose)[1] : types[type][2];
  const extent = type === 'actor' ? personExtent(item, aspect, pose) : { center: (t + b) / 2, height: b - t };
  const d = camera.orthoHeight ? 5 : clamp(height / (extent.height * span(camera)), .32, 32);
  const direction = forward(camera);
  const angle = (Math.atan2(-direction[0], -direction[2]) + (angles[item.facing] ?? 0) * Math.PI / 180) / 2;
  // Bias inferred profiles toward the torso when hands or knees extend forward.
  const side = Math.sin((angles[item.facing] ?? 0) * Math.PI / 180);
  const bias = frame.auto && type === 'actor' && extent.crop !== 'head' ? side * (pose === 'sit' ? .095 : .055) : 0;
  return { frame, item, camera, pose, extent, x: (l + r) / 2 - bias * (r - l), y: extent.center, depth: d,
    rotation: [0, Math.sin(angle), 0, Math.cos(angle)] };
}

// A flow camera has arbitrary elevation. Infer a single vertical translation
// from people or furniture, preserving the lens, aim and motion throughout.
function elevation(points, aspect) {
  const estimates = [];
  for (const p of points) {
    const { camera, item, pose, depth, x, y } = p;
    if (item.action === 'jump' || item.on && !pose || !pose && !furniture.has(item.type)) continue;
    if (!pose && (item.box[3] > .98 || item.box[1] < .02)) continue;
    const height = pose ? body(item.type, pose)[1] : types[item.type][2];
    const offset = height / 2 - lift(camera, aspect, x, y, depth)[1];
    if (Number.isFinite(offset)) estimates.push({ offset, pose, layer: item.layer });
  }
  const people = estimates.filter(p => p.pose);
  const primary = people.filter(p => p.layer !== 'far' && p.layer !== 'back');
  const selected = primary.length ? primary : people.length ? people : estimates;
  return selected.length ? round(clamp(median(selected.map(p => p.offset)), -1.3, 1.6)) : 0;
}

export function shiftCamera(camera, { dy, origin, ratio }) {
  // Translate aim and eye together so the lens and direction are invariant.
  const delta = camera.position.map((v, i) => (v - origin[i]) * (ratio - 1) + (i === 1 ? dy : 0));
  const move = xyz => xyz.map((v, i) => round(v + delta[i]));
  return { ...camera, position: move(camera.position), target: move(camera.target) };
}

function place(p, aspect, depth, auto, support) {
  const { camera, item, pose, extent, x, y } = p;
  const { type, box: [l, t, r, b] } = item;
  const [, kind, nominal] = types[type];
  const scale = camera.orthoHeight ?? depth * span(camera);
  const width = clamp((r - l) * aspect * scale, .025, 32);
  const height = clamp((b - t) * scale, .025, 18);
  let size;
  if (pose) size = body(type, pose);
  else if (kind === 'sphere') size = Array(3).fill(Math.min(width, height));
  else if (type === 'rug') size = [width, nominal, clamp(height * 2.5, .45, 9)];
  else {
    // Very broad objects in the rear must not extend all the way to the camera.
    const z = kind === 'cylinder' ? width : thickness[type] ?? Math.min(width, height);
    size = [width, height, clamp(z, .015, Math.max(.025, depth * .45))];
  }
  const position = lift(camera, aspect, x, y, depth);
  if (!vec(position)) throw new Error('Degenerate interpolated camera');
  const ground = auto || item.layer || item.crop || ['sit', 'crouch', 'lie'].includes(pose);
  const floorSet = type === 'set' && (b - t > .5 || b > .82);
  const mounted = ['shelf','cabinet'].includes(type) && b < .45 && t < .1;
  if (type === 'rug' || (ground && !support && (pose && item.action !== 'jump' || furniture.has(type) && !mounted || type === 'door' || floorSet))) {
    // Keep a crop's visible anchor when an explicit camera has a different floor.
    const delta = size[1] / 2 - position[1];
    if (auto && pose && ['head', 'chest', 'waist', 'knees'].includes(extent.crop)) {
      // Keep the crown at its measured row while the feet remain planted.
      size[1] = clamp(lift(camera, aspect, x, t, depth)[1], size[1] * .88, size[1] * 1.12);
    }
    if (type === 'rug' || auto && pose || Math.abs(delta) < scale * .105 || delta > 0 && extent.crop === 'full') {
      position[1] = size[1] / 2;
    } else if (!pose && auto && !item.on) {
      size[1] = Math.max(.025, position[1] + size[1] / 2);
      position[1] = size[1] / 2;
    }
  }
  if (support && !support.pose) {
    const top = support.position[1] + support.size[1] / 2;
    if (Math.abs(top + size[1] / 2 - position[1]) < scale * .16) position[1] = top + size[1] / 2;
  }
  if (!pose && type !== 'rug' && ground && position[1] < size[1] / 2 && !support) {
    // Extend a bottom-clipped set piece down to the floor without moving its top.
    size[1] = Math.max(.025, position[1] + size[1] / 2);
    position[1] = size[1] / 2;
  }
  Object.assign(p, { depth, size: size.map(round), position: position.map(round) });
}

function layout(points, aspect, auto) {
  const people = points.filter(p => p.pose);
  const mids = people.filter(p => p.item.layer === 'mid' || !p.item.layer);
  const reference = median((mids.length ? mids : people).map(p => p.depth)) ?? 4;
  const rear = Math.max(reference, ...people.map(p => p.depth));
  const boundary = Math.max(rear + 1.35,
    ...points.filter(p => architecture.has(p.item.type) && p.item.layer !== 'near').map(p => Math.min(p.depth, rear + 6)));
  for (const p of points) {
    const { type, layer } = p.item;
    let d = p.depth;
    if (layer === 'near' && (mids.length || !p.pose)) d = Math.min(d, reference * .78);
    if (layer === 'far' && (mids.length || !p.pose)) d = clamp(d, reference * 1.25 + .32, rear + 5);
    if (layer === 'back' && !p.pose) d = clamp(d, rear + 1.2, rear + 6);
    if (layer === 'back' && ['shelf', 'bookcase', 'fridge', 'cabinet', 'set'].includes(type)) d = rear + 1.6;
    if (!p.pose && layer === 'mid') d = clamp(d, reference * .78, Math.max(2, reference * 1.2));
    if (architecture.has(type) && (layer || people.length) && layer !== 'near') {
      d = boundary + (type === 'wall' ? .18 : 0);
    }
    if (type === 'vehicle' && layer !== 'near') d = Math.max(d, Math.min(p.depth, 10), reference + 1);
    if (type === 'rug') d = reference;
    // Visible feet give a ray/ground intersection. Blend it only when compatible
    // with the height prior and depth ordering; shifted gates use lift too.
    if (auto && furniture.has(type) && !p.item.on && p.item.box[3] < .98) {
      const drop = p.camera.position[1] - lift(p.camera, aspect, p.x, p.item.box[3], 1)[1];
      const floorDepth = p.camera.position[1] / drop;
      if (floorDepth > d * .64 && floorDepth < d * 1.5 && (layer !== 'near' || floorDepth < reference)) d = floorDepth;
    }
    place(p, aspect, d, auto);
    if (auto) centerPortrait(p, aspect);
  }
  for (const p of points) {
    const support = points.find(q => q.item.id === p.item.on);
    if (!support) continue;
    if (p.pose === 'sit' && ['chair', 'stool', 'bed', 'sofa'].includes(support.item.type)) {
      // The chair back is behind the torso, even when its visible box is tiny.
      const inset = support.item.type === 'stool' ? 0 : thickness[support.item.type] / 2 - .1;
      place(support, aspect, p.depth + inset, auto);
      support.size[2] = thickness[support.item.type] ?? support.size[0];
      // The visible sliver beside a seated person is not the whole chair.
      support.size[0] = Math.max(support.size[0], .52);
      if (support.item.type === 'chair') {
        const [, sy, , cy] = p.rotation;
        support.position[0] = round(p.position[0] - inset * 2 * sy * cy);
        support.position[2] = round(p.position[2] - inset * (1 - 2 * sy * sy));
        support.rotation = p.rotation;
      }
      support.size[1] = types[support.item.type][2];
      support.position[1] = support.size[1] / 2;
    } else if (!p.pose) {
      if (support.item.type === 'actor') support.holding = true;
      place(p, aspect, Math.max(.25, support.depth - (support.pose ? .27 : .03)), auto, support);
    }
  }
}

// Compare the full silhouette centre and height inferred from the observed
// segment. At equal axial depth, transverse distance / frustum height = px / H.
function residual(point, fitted, aspect) {
  const { camera, x, y, extent } = point;
  const d = depthOf(camera, fitted.position);
  if (d <= 0) return 1;
  const scale = camera.orthoHeight ?? d * span(camera);
  const centerError = distance(lift(camera, aspect, x, y, d), fitted.position) / scale;
  const heightError = point.item.type === 'rug' ? 0 : Math.abs(fitted.size[1] / scale - extent.height);
  return round(Math.min(1, Math.max(centerError, heightError)));
}

export function fit(candidate, aspect, catalog = new Map()) {
  const tracks = new Map(), shots = new Map(), offsets = new Map();
  for (const row of candidate.observations) {
    const shot = row.frame.shot;
    if (!shots.has(shot)) shots.set(shot, []);
    shots.get(shot).push(row);
  }
  for (const [shot, rows] of shots) {
    associate(rows, catalog);
    const frames = rows.map(({ frame, items }) => items.map(item => estimate(frame, item, aspect)));
    const auto = rows[0].frame.auto;
    if (auto) {
      // Flow uses a five metre reference plane. At portrait distances the same
      // pixel motion requires a much smaller displacement in world space.
      const points = frames.flat();
      const depths = points.filter(p => p.pose && p.item.layer !== 'back' && p.item.layer !== 'far')
        .map(p => p.depth);
      const ratio = depths.length ? clamp(median(depths) / 5, .08, 2) : 1;
      const shift = { dy: 0, origin: shot.camera[0].position, ratio };
      const scaled = points.map(p => ({ ...p, camera: shiftCamera(p.camera, shift) }));
      shift.dy = elevation(scaled, aspect);
      if (ratio !== 1 || shift.dy) offsets.set(shot, shift);
    }
    for (const points of frames) {
      for (const p of points) {
        if (offsets.has(shot)) p.camera = shiftCamera(p.camera, offsets.get(shot));
        const key = p.frame.index + '/' + p.item.id;
        if (!tracks.has(key)) tracks.set(key, []);
        tracks.get(key).push(p);
      }
      layout(points, aspect, auto);
    }
  }
  const issues = candidate.issues;
  let count = 0, error = 0;
  for (const points of tracks.values()) {
    const fixed = types[points[0].item.type][3];
    const cost = anchor => points.reduce((sum, p) => sum + residual(p, anchor, aspect) * p.item.confidence, 0);
    const anchor = fixed && points.reduce((a, b) => cost(a) <= cost(b) ? a : b);
    let previous;
    for (const p of points) {
      const { id, type } = p.item;
      const f = p.frame.f;
      if (fixed) {
        p.position = anchor.position;
        p.size = anchor.size;
        p.rotation = anchor.rotation;
      }
      p.error = residual(p, p, aspect);
      // Ask for a second look only at discrepancies the model can correct.
      // A single grounded estimate or close crop can disagree with the camera prior.
      if (p.error > .35 && fixed && p !== anchor && overlap(p.item.box, anchor.item.box) === 0 &&
          distance(p.position, lift(p.camera, aspect, p.x, p.y, depthOf(p.camera, p.position))) >
            .35 * (p.camera.orthoHeight ?? p.depth * span(p.camera))) {
        issues.push({ code: 'projection-error', f, id, fractionOfHeight: p.error });
      }
      if (previous && !fixed) {
        const speed = distance(previous.position, p.position) / (p.frame.t - previous.frame.t);
        if (speed > (type === 'actor' ? 12 : 40)) issues.push({ code: 'check-id-or-box', f, id, metresPerSecond: round(speed) });
      }
      error += p.error;
      count++;
      previous = p;
    }
  }
  return { ...candidate, offsets, tracks, count, meanError: count ? round(error / count) : null };
}

// A rear plane is supported only by indoor furnishings. Keep it behind the
// observed geometry, and separate from measured tracks and reference images.
export function backdrop(shot, objects, aspect, id, start) {
  if (objects.some(o => ['wall', 'tree', 'vehicle'].includes(o.role)) ||
      !objects.some(o => ['sofa', 'shelf', 'bookcase', 'fridge', 'cabinet', 'bed'].includes(o.role))) return;
  const camera = cameraAt(shot.camera, (shot.start + shot.end) / 2);
  const depth = Math.max(4, ...objects.map(o => depthOf(camera, o.position) + o.size[2] / 2 + .15));
  const scale = depth * span(camera);
  const height = Math.max(3, camera.position[1] + scale * .65);
  const position = lift(camera, aspect, .5, .5, depth);
  position[1] = height / 2;
  const keys = [{ t: shot.start, position, visible: true }, { t: shot.end, position, visible: false }];
  if (start < shot.start) keys.unshift({ t: start, position, visible: false });
  return { id, name: '推测背景墙', source: 'vision', role: 'wall', kind: 'box', inferred: true,
    position, size: [scale * aspect * 1.3, height, .08], color: '#dedede', keys, observations: [] };
}
