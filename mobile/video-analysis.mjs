import { W, H, distance, difference, histogram, flow, fit, layout } from '../src/main/reconstruction/vision-core.mjs';
import { cameraFromFlow, floorFor, round } from '../src/main/reconstruction/geometry.mjs';
import { surfaces, fitSurfaces } from './video-surfaces.mjs';

const pixels = W * H;
const average = (bytes, i) => (bytes[i] + bytes[i + 4] + bytes[i + 4 * W] + bytes[i + 4 * W + 4]) / 4;

// Canvas returns display-oriented RGBA. Keep normalized x/y coordinates even
// for portrait video. The camera conversion restores the original aspect.
export function toRaster(rgba) {
  if (rgba.length === pixels * 16) {
    // Integrate a 2x2 footprint. A single bilinear sample of an HD frame
    // aliases narrow edges, making anchors unstable between devices.
    const reduced = new Uint8ClampedArray(pixels * 4);
    const stride = 2 * W * 4;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      for (let channel = 0; channel < 3; channel++) {
        const p = 2 * y * stride + x * 8 + channel;
        reduced[(y * W + x) * 4 + channel] =
          (rgba[p] + rgba[p + 4] + rgba[p + stride] + rgba[p + stride + 4]) / 4;
      }
    }
    rgba = reduced;
  }
  const frame = new Uint8ClampedArray(pixels * 1.5);
  for (let i = 0; i < pixels; i++) {
    const p = 4 * i;
    frame[i] = .299 * rgba[p] + .587 * rgba[p + 1] + .114 * rgba[p + 2];
  }
  let u = pixels, v = pixels * 1.25;
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
    const a = 4 * (y * W + x);
    const r = average(rgba, a), g = average(rgba, a + 1), blue = average(rgba, a + 2);
    frame[u++] = 128 - .169 * r - .331 * g + .5 * blue;
    frame[v++] = 128 + .5 * r - .419 * g - .081 * blue;
  }
  return frame;
}

// Project early observations onto the opening view using cumulative flow.
// A temporal median suppresses transients. Never fill off-screen cells with
// black: they would create spurious walls at the edge of a pan.
function stableLayout(views) {
  const image = new Uint8Array(pixels);
  const values = [], cb = new Uint8Array(pixels), cr = new Uint8Array(pixels), stable = new Uint8Array(pixels);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    values.length = 0;
    let blue = 0, red = 0;
    for (const { frame, scale, dx, dy } of views) {
      const u = Math.round((x - W / 2) * scale + W / 2 + dx);
      const v = Math.round((y - H / 2) * scale + H / 2 + dy);
      if (u < 0 || u >= W || v < 0 || v >= H) continue;
      values.push(frame[v * W + u]);
      const c = pixels + (v >> 1) * (W / 2) + (u >> 1);
      blue += frame[c]; red += frame[c + pixels / 4];
    }
    values.sort((a, b) => a - b);
    const i = y * W + x, count = values.length;
    image[i] = values[count >> 1];
    cb[i] = Math.round(blue / count); cr[i] = Math.round(red / count);
    stable[i] = count >= 3 && values[Math.floor(count * .75)] - values[Math.floor(count * .25)] <= 16;
  }
  return { layout: layout(image, { requireStructure: true }), regions: surfaces(image, cb, cr, stable) };
}

// Sparse patch matches are ambiguous along long plain edges. For a pan
// through such a set, test the translation implied by row and column sums.
// Require agreement across the image so a single moving patch cannot win.
function pan(a, b) {
  const x1 = new Int32Array(W), x2 = new Int32Array(W);
  const y1 = new Int32Array(H), y2 = new Int32Array(H);
  for (let i = 0; i < pixels; i++) {
    x1[i % W] += a[i]; x2[i % W] += b[i];
    y1[Math.floor(i / W)] += a[i]; y2[Math.floor(i / W)] += b[i];
  }
  function offset(u, v) {
    let best = Infinity, shift = 0;
    for (let d = -8; d <= 8; d++) {
      let cost = Math.abs(d);
      for (let i = 8; i < u.length - 8; i++) cost += Math.abs(u[i] - v[i + d]);
      if (cost < best) { best = cost; shift = d; }
    }
    return shift;
  }
  const dx = offset(x1, x2), dy = offset(y1, y2);
  if (!dx && !dy) return;
  let before = 0, after = 0, support = 0;
  for (let y = 8; y < H - 8; y++) for (let x = 8; x < W - 8; x++) {
    const i = y * W + x;
    const fixed = Math.abs(a[i] - b[i]), moved = Math.abs(a[i] - b[i + dy * W + dx]);
    before += fixed; after += moved;
    if (fixed > moved + 12 && Math.abs(x - W / 2) >= W / 6 && Math.abs(y - H / 2) >= H / 6) {
      support |= 1 << ((x < W / 2 ? 1 : 0) + (y < H / 2 ? 2 : 0));
    }
  }
  if (after < .2 * before && support === 15) {
    return { method: 'pan-luma', before, after, dx, dy, zoom: 0, matches: 0, heldOut: [] };
  }
}

// Look for multiple ordered, contrasting regions under a common lateral
// shift / change in scale. A lone vertical line is not a location anchor.
function commonStructure(a, b) {
  for (let i = 0; i + 2 < a.length; i++) for (let j = 0; j + 2 < b.length; j++) {
    const scale = b[j + 1].w / a[i + 1].w;
    if (scale < .5 || scale > 2) continue;
    const first = a.slice(i, i + 3), second = b.slice(j, j + 3);
    if (first.every(p => Math.abs(p.luma - first[0].luma) < 25)) continue;
    if (first.every((p, k) => Math.abs(p.luma - second[k].luma) < 24 &&
      Math.abs(p.edgeY - second[k].edgeY) < .15 &&
      Math.abs((p.x - first[1].x) * scale - (second[k].x - second[1].x)) < .075)) return scale;
  }
  return false;
}

// A close-up of the same three regions constrains relative magnification.
// Apply only once against the reference shot, without chaining lens drift.
function adjustLens(camera, scale) {
  const origin = camera[0].position;
  for (const k of camera) {
    k.fov = 360 / Math.PI * Math.atan(Math.tan(k.fov * Math.PI / 360) / scale);
    for (const axis of [0, 1]) {
      k.position[axis] = k.target[axis] = origin[axis] + (k.position[axis] - origin[axis]) / scale;
    }
  }
}

function similarity(a, b) {
  const raw = 1 - distance(a.hist, b.hist);
  return round(commonStructure(a.layout, b.layout) ? Math.max(raw, .65) : Math.max(0, raw));
}

function isCut(change, delta, baseline, motion) {
  if (delta > .48) return true;
  if (change <= Math.max(13, baseline * 2)) return false;
  // Large pixel differences can be explained by a coherent pan or zoom.
  if (motion.before > 0 && motion.after < .45 * motion.before && delta < .25) return false;
  return delta > .10 || change > Math.max(22, baseline * 3);
}

// Streaming, with one frame of lookahead to reject single-frame flashes.
// The only retained images are the current pair and up to 9 anchor views.
export function createAnalysis(info) {
  const shots = [];
  let current, previous, candidate, baseline = 0, frames = 0;
  function close(end) {
    if (!current) return;
    const { views, hist, samples, start, boundary } = current;
    const shot = { start, end, hist, samples, boundary, ...stableLayout(views) };
    shot.similarity = shots.length ? similarity(shots.at(-1), shot) : null;
    shots.push(shot);
  }
  function accept(next, motion, boundary) {
    if (!motion) {
      close(next.t);
      current = { start: next.t, views: [], samples: [], hist: new Float32Array(next.hist.length), boundary };
      baseline = 0;
      motion = fit([]);
    } else baseline = .8 * baseline + .2 * boundary.change;
    const { samples, hist, views } = current;
    const { heldOut, ...sample } = motion;
    samples.push({ t: next.t, ...sample, checkCount: heldOut.length });
    for (let i = 0; i < hist.length; i++) hist[i] += (next.hist[i] - hist[i]) / samples.length;
    if (views.length < 9) {
      const prev = views.at(-1) ?? { scale: 1, dx: 0, dy: 0 };
      const factor = 1 + sample.zoom;
      views.push({ frame: next.frame, scale: prev.scale * factor,
        dx: prev.dx * factor + sample.dx, dy: prev.dy * factor + sample.dy });
    }
    previous = next;
  }
  function push(t, frame) {
    frames++;
    const next = { t, frame, hist: histogram(frame) };
    if (!previous) return accept(next, null, { change: 0, delta: 0 });
    if (candidate) {
      const returned = difference(previous.frame, frame) < Math.max(9, baseline * 1.5)
        && distance(previous.hist, next.hist) < .09;
      if (!returned) accept(candidate.next, null, candidate.boundary);
      candidate = null;
    }
    const change = difference(previous.frame, frame), delta = distance(previous.hist, next.hist);
    const motion = (change > 2 && delta < .2 && pan(previous.frame, frame)) || fit(flow(previous.frame, frame));
    const boundary = { change, delta };
    if (t - current.start > .18 && info.duration - t > .1 && isCut(change, delta, baseline, motion)) {
      candidate = { next, boundary };
    } else accept(next, motion, boundary);
  }
  function finish() {
    if (!current) throw new Error('未能解码视频帧');
    if (candidate) accept(candidate.next, null, candidate.boundary);
    close(info.duration);
    const scenes = [], trace = [];
    let reference;
    for (const [i, data] of shots.entries()) {
      const { start, end, samples, layout, similarity, boundary } = data;
      if (!scenes.length || similarity < .6) {
        const n = scenes.length + 1;
        scenes.push({ id: 'scene-' + n, name: '场次 ' + n, shots: [], objects: [] });
        reference = data;
      }
      const id = 'shot-' + (i + 1);
      const camera = cameraFromFlow(samples, start, info.width / info.height);
      const moving = samples.some(s => s.after < s.before);
      if (!moving) camera.length = 1;
      const scale = reference === data ? 1 : commonStructure(reference.layout, layout) || 1;
      const lensScale = Math.abs(scale - 1) > .05 ? scale : 1;
      if (lensScale !== 1) adjustLens(camera, lensScale);
      scenes.at(-1).shots.push({ id, name: '镜头 ' + (i + 1), start, end, camera });
      trace.push({ shotId: id, interval: [start, end], timing: 'frame-change',
        camera: moving ? 'flow' : 'fixed-prior', similarity, boundary, layout, lensScale, samples, tracks: [] });
    }
    for (const scene of scenes) scene.objects.push({ id: scene.id + '-floor', ...floorFor(scene.shots) });
    return { version: 1, ...info, scenes, provenance: {
      mode: 'video', trace, repairs: [],
      measurement: { raster: [W, H], frames, fps: frames / info.duration, motionStride: 1 },
      assumptions: ['浏览器按时间抽帧，切点精度受采样间隔限制。时间线按 30 fps 编辑。',
        '相机以 5 米参考面和 45° 初始垂直视角估算，按稳定边缘间距推算相对变焦。尺度和深度为近似值。'],
    } };
  }
  function refine(program) {
    let index = 0;
    for (const scene of program.scenes) {
      const { regions, layout } = shots[index];
      // A partially enhanced scene may contain both observed and empty
      // shots. Its shared props already define the set for all those views.
      if (!scene.objects.some(o => o.source === 'vision')) {
        fitSurfaces(scene, regions, info.width / info.height, layout);
      }
      index += scene.shots.length;
    }
    return program;
  }
  return { push, finish, refine };
}
