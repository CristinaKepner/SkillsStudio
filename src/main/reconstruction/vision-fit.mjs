import { cameraAt, clamp, forward, lift, round, vec } from './geometry.mjs';
import { types, overlap } from './vision-observations.mjs';

const span = camera => 2 * Math.tan(camera.fov * Math.PI / 360);
const minus = (a, b) => a.map((v, i) => v - b[i]);
const distance = (a, b) => Math.hypot(...minus(a, b));
const median = list => list.sort((a, b) => a - b)[Math.floor(list.length / 2)];
const depthOf = (camera, position) => {
  const offset = minus(position, camera.position);
  return forward(camera).reduce((sum, v, i) => sum + v * offset[i], 0);
};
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
    if (!item.layer && anchor.layer) item.layer = anchor.layer;
  }
}

function estimate(frame, item, aspect) {
  const { box: [l, t, r, b], type } = item;
  const camera = cameraAt(frame.shot.camera, frame.t);
  const extent = { center: (t + b) / 2, height: b - t };
  const depth = camera.orthoHeight ? 5 : clamp(types[type][2] / (extent.height * span(camera)), .32, 32);
  const direction = forward(camera);
  const angle = Math.atan2(-direction[0], -direction[2]) / 2;
  return { frame, item, camera, extent, x: (l + r) / 2, y: extent.center, depth,
    rotation: [0, Math.sin(angle), 0, Math.cos(angle)] };
}

// Use only uncropped, freestanding furnishings to calibrate a flow camera.
function anchors(points) {
  return points.filter(({ item }) => furniture.has(item.type) && !item.on &&
    item.box[3] < .98 && item.box[1] > .02 && item.layer !== 'back' && item.layer !== 'far');
}

function elevation(points, aspect) {
  const offsets = points.map(({ item, camera, x, y, depth }) =>
    types[item.type][2] / 2 - lift(camera, aspect, x, y, depth)[1]).filter(Number.isFinite);
  return offsets.length ? round(clamp(median(offsets), -1.3, 1.6)) : 0;
}

export function shiftCamera(camera, { dy, origin, ratio }) {
  // Translate aim and eye together so the lens and direction are invariant.
  const delta = camera.position.map((v, i) => (v - origin[i]) * (ratio - 1) + (i === 1 ? dy : 0));
  const move = xyz => xyz.map((v, i) => round(v + delta[i]));
  return { ...camera, position: move(camera.position), target: move(camera.target) };
}

function place(p, aspect, depth, auto, support) {
  const { camera, item, x, y } = p;
  const { type, box: [l, t, r, b] } = item;
  const [, kind, nominal] = types[type];
  const scale = camera.orthoHeight ?? depth * span(camera);
  const width = clamp((r - l) * aspect * scale, .025, 32);
  const height = clamp((b - t) * scale, .025, 18);
  let size;
  if (kind === 'sphere') size = Array(3).fill(Math.min(width, height));
  else if (type === 'rug') size = [width, nominal, clamp(height * 2.5, .45, 9)];
  else {
    // Very broad objects in the rear must not extend all the way to the camera.
    // Back-layer props suspended well above the floor often describe wall
    // decoration. Use a shallow relief rather than an extruded cube.
    const relief = type === 'prop' && item.layer === 'back' && !item.on && b < .7;
    const z = kind === 'cylinder' ? width : relief ? .06 : thickness[type] ?? Math.min(width, height);
    size = [width, height, clamp(z, .015, Math.max(.025, depth * .45))];
  }
  const position = lift(camera, aspect, x, y, depth);
  if (!vec(position)) throw new Error('Degenerate interpolated camera');
  const ground = auto || item.layer;
  const floorSet = type === 'set' && (b - t > .5 || b > .82);
  const standingLamp = type === 'lamp' && height > 1 && height > width * 2 &&
    b > .64 && t > .02 && !item.on && auto;
  const mounted = ['shelf','cabinet'].includes(type) && b < .45 && t < .1;
  if (type === 'rug' || (ground && !support && (furniture.has(type) && !mounted || type === 'door' || floorSet || standingLamp))) {
    // Keep a crop's visible anchor when an explicit camera has a different floor.
    const delta = size[1] / 2 - position[1];
    if (type === 'rug' || Math.abs(delta) < scale * .105) {
      position[1] = size[1] / 2;
    } else if (auto && !item.on) {
      size[1] = Math.max(.025, position[1] + size[1] / 2);
      position[1] = size[1] / 2;
    }
  }
  if (support) {
    const top = support.position[1] + support.size[1] / 2;
    if (Math.abs(top + size[1] / 2 - position[1]) < scale * .16) position[1] = top + size[1] / 2;
  }
  if (type !== 'rug' && ground && position[1] < size[1] / 2 && !support) {
    // Extend a bottom-clipped set piece down to the floor without moving its top.
    size[1] = Math.max(.025, position[1] + size[1] / 2);
    position[1] = size[1] / 2;
  }
  Object.assign(p, { depth, size: size.map(round), position: position.map(round) });
}

function layout(points, aspect, auto) {
  const reference = median(anchors(points).filter(p => p.item.layer !== 'near').map(p => p.depth)) ?? 4;
  const rear = reference;
  const boundary = Math.max(rear + 1.35,
    ...points.filter(p => architecture.has(p.item.type) && p.item.layer !== 'near').map(p => Math.min(p.depth, rear + 6)));
  for (const p of points) {
    const { type, layer } = p.item;
    let d = p.depth;
    if (layer === 'near') d = Math.min(d, reference * .78);
    if (layer === 'far') d = clamp(d, reference * 1.25 + .32, rear + 5);
    if (layer === 'back') d = clamp(d, rear + 1.2, rear + 6);
    if (layer === 'back' && ['shelf', 'bookcase', 'fridge', 'cabinet', 'set'].includes(type)) d = rear + 1.6;
    if (layer === 'mid') d = clamp(d, reference * .78, Math.max(2, reference * 1.2));
    if (architecture.has(type) && layer && layer !== 'near') {
      d = boundary + (type === 'wall' ? .18 : 0);
    }
    if (type === 'vehicle' && layer !== 'near') d = Math.max(d, Math.min(p.depth, 10), reference + 1);
    if (type === 'rug') d = reference;
    // Visible bases give a ray/ground intersection. Blend it only when compatible
    // with the height prior and depth ordering; shifted gates use lift too.
    if (auto && furniture.has(type) && !p.item.on && p.item.box[3] < .98) {
      const drop = p.camera.position[1] - lift(p.camera, aspect, p.x, p.item.box[3], 1)[1];
      const floorDepth = p.camera.position[1] / drop;
      if (floorDepth > d * .64 && floorDepth < d * 1.5 && (layer !== 'near' || floorDepth < reference)) d = floorDepth;
    }
    place(p, aspect, d, auto);
  }
  for (const p of points) {
    const support = points.find(q => q.item.id === p.item.on);
    if (support) place(p, aspect, Math.max(.25, support.depth - .03), auto, support);
  }
}

// Compare projected centres and heights in units of image height.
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
      // Flow uses a five metre reference plane. Rescale only estimated cameras.
      const points = anchors(frames.flat());
      const depths = points.map(p => p.depth);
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
      const { id } = p.item;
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
        if (speed > 40) issues.push({ code: 'check-id-or-box', f, id, metresPerSecond: round(speed) });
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
