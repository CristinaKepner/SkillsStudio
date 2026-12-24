import { W, H } from '../src/main/reconstruction/vision-core.mjs';
import { clamp, lift } from '../src/main/reconstruction/geometry.mjs';

const N = W * H;
const hex = v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');

// Connected components of persistent colour. Require both a small local
// gradient and agreement with the seed, so gradual shading cannot bridge
// an unlimited number of differently coloured surfaces.
export function surfaces(light, cb, cr, stable) {
  const queue = new Int32Array(N), used = new Uint8Array(N), regions = [];
  const delta = (i, j) => Math.abs(light[i] - light[j]) +
    1.5 * (Math.abs(cb[i] - cb[j]) + Math.abs(cr[i] - cr[j]));
  for (let seed = 0; seed < N; seed++) {
    if (used[seed] || !stable[seed]) continue;
    let n = 1, l = W, r = 0, t = H, b = 0, lum = 0, u = 0, v = 0;
    queue[0] = seed;
    used[seed] = 1;
    for (let k = 0; k < n; k++) {
      const i = queue[k], x = i % W, y = (i / W) | 0;
      l = Math.min(l, x); r = Math.max(r, x + 1);
      t = Math.min(t, y); b = Math.max(b, y + 1);
      lum += light[i]; u += cb[i]; v += cr[i];
      for (const j of [i - W, i + W, i - 1, i + 1]) {
        if (!stable[j] || used[j] || Math.abs(j % W - x) > 1 || delta(i, j) > 20 || delta(seed, j) > 46) continue;
        queue[n++] = j;
        used[j] = 1;
      }
    }
    const w = r - l, h = b - t;
    const coverage = n > N * .12 ? .24 : .34;
    if (n < 10 || w < 2 || h < 2 || n < w * h * coverage || n > N * .75) continue;
    lum /= n; u = u / n - 128; v = v / n - 128;
    const color = '#' + hex(lum + 1.402 * v) + hex(lum - .344 * u - .714 * v) + hex(lum + 1.772 * u);
    regions.push({ l, r, t, b, n, color });
  }
  return regions.sort((a, b) => b.n - a.n).slice(0, 64);
}

const rgb = p => [1, 3, 5].map(i => parseInt(p.color.slice(i, i + 2), 16));
const width = p => p.r - p.l, height = p => p.b - p.t;
const overlap = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l);

function coalesce(regions) {
  const groups = [];
  for (const p of regions.filter(p => p.n >= 32)) {
    const near = groups.find(q => {
      const aligned = Math.abs(q.t - p.t) + Math.abs(q.b - p.b) <= 5 && overlap(q, p) >= -3;
      const stacked = Math.abs(q.l - p.l) + Math.abs(q.r - p.r) <= 6 &&
        Math.max(q.t, p.t) <= Math.min(q.b, p.b) + 4;
      return (aligned || stacked) && rgb(p).every((v, i) => Math.abs(v - rgb(q)[i]) < 18);
    });
    if (!near) groups.push({ ...p });
    else {
      near.t = Math.min(near.t, p.t); near.b = Math.max(near.b, p.b);
      near.l = Math.min(near.l, p.l); near.r = Math.max(near.r, p.r);
      near.n += p.n;
    }
  }
  return groups;
}

// The level reference camera has a known height prior. Intersect rays
// through lower contours with its ground plane. Depth away from visible
// contact points remains approximate, especially for mounted surfaces.
export function fitSurfaces(scene, regions, aspect, layout) {
  const shot = scene.shots[0], camera = shot.camera[0];
  const strips = scene.objects.filter(o => o.source === 'edge-layout' && o.sourceShots?.includes(shot.id));
  if (!strips.length || scene.space?.referenceShot !== shot.id) return;
  const groups = coalesce(regions);
  const ground = groups.find(p => p.b >= H - 1 && p.t >= H * .57 && width(p) > W * .32);
  const wall = groups.find(p => p.t < H * .18 && p.b > H * .56 && width(p) > W * .42 &&
    (p.b < H * .87 || (ground && p.n > N * .16)));
  // Similar wall and floor colours may connect around the edge of the
  // image. Clip the background at the observed start of the floor patch.
  if (wall && ground && wall.b > ground.t) wall.b = ground.t;
  const blocks = groups.filter(p => p !== wall && p !== ground && p.n >= 44 && height(p) >= 4 &&
    p.b < H - 1 && p.t >= 4 && width(p) < W * .78 && height(p) < H * .8);
  if (blocks.length < 3 || !blocks.some(p => p.b > H * .65) || !(wall || ground)) return;
  const eye = camera.position[1], tangent = 2 * Math.tan(camera.fov * Math.PI / 360);
  const contact = row => clamp(eye / (Math.max(.05, row / H - .5) * tangent), 2, 11);
  const far = contact(wall?.b ?? ground.t);
  const shapes = [];
  function add(p, label, depth, bottom, h, z, centre = false) {
    const w = width(p) * depth * tangent * aspect / W;
    const position = lift(camera, aspect, (p.l + p.r) / (2 * W), .5, depth);
    position[1] = bottom + h / 2;
    if (!centre) position[2] -= z / 2;
    const id = shot.id + '-surface-' + (shapes.length + 1);
    shapes.push({ id, name: label + ' ' + (shapes.length + 1), kind: 'box', position,
      size: [w, h, z], color: p.color, shared: true, sourceShots: [shot.id], source: 'stable-region',
      bounds: [p.l / W, p.t / H, p.r / W, p.b / H] });
  }
  if (wall) add(wall, '背景面', far, 0, eye + (.5 - wall.t / H) * far * tangent, .09);
  if (ground) {
    const near = contact(ground.b), back = contact(ground.t);
    add(ground, '地面色块', (near + back) / 2, 0, .025, Math.max(.05, back - near), true);
  }
  for (const p of blocks.slice(0, 14)) {
    const ratio = width(p) / height(p) * aspect * H / W;
    const posts = regions.filter(q => Math.abs(q.t - p.b) <= 3 && height(q) > 4 &&
      width(q) <= width(p) * .16 && height(q) > 2 * width(q) && overlap(q, p) > -width(p) * .5);
    const left = posts.find(q => Math.abs(q.l - p.l) <= width(p) * .5);
    const right = posts.find(q => left && q.l > left.r + width(p) * .6 &&
      Math.abs(q.r - p.r) <= width(p) * .5 && rgb(q).every((c, i) => Math.abs(c - rgb(left)[i]) < 30));
    if (ratio > 2 && left && right && left !== right && Math.min(left.b, right.b) > H * .7) {
      const d = contact(Math.max(left.b, right.b));
      const top = eye - (p.b / H - .5) * d * tangent;
      if (top > .15) {
        const z = clamp(d * height(p) / Math.max(1, p.t - H / 2), .15, 1.7);
        add({ ...p, l: left.l, r: right.r }, '水平面', d, top - .09, .09, z);
        for (const q of [left, right]) add(q, '竖向支撑', d, 0, top - .09, width(q) * d * tangent * aspect / W);
        continue;
      }
    }
    if (p.b < H * .58) {
      if (!wall) continue;
      const layers = blocks.filter(q => q !== p && q.l <= p.l && q.r >= p.r && q.t <= p.t && q.b >= p.b).length;
      const d = far - .1 - .08 * layers;
      add(p, '立面色块', d, eye + (.5 - p.b / H) * d * tangent, height(p) * d * tangent / H, .07);
      continue;
    }
    // Ignore floor shadows wholly inside the lower planar component.
    if (ground && p.t >= ground.t && p.b < ground.b && overlap(p, ground) >= width(p) * .9) continue;
    const adjoining = blocks.filter(q => q.b > p.b && q.t <= p.b + 2 && q.t >= p.t &&
      overlap(p, q) > Math.min(width(p), width(q)) * .35);
    const foot = Math.max(p.b, ...adjoining.map(q => q.b));
    // A narrow horizontal face directly below a wider upright contour
    // projects toward the viewer. Keep its front clear of the backing.
    const ledge = ratio > 3 && blocks.find(q => Math.abs(q.b - p.t) <= 2 &&
      overlap(q, p) > width(p) * .75 && height(q) > height(p));
    const base = Math.min(far - .25, contact(foot));
    const d = ledge ? base - Math.min(.52, width(p) * base * tangent * aspect / W * .2) : base;
    const h = eye + (.5 - p.t / H) * d * tangent;
    const z = clamp(width(p) * aspect * tangent * d / W * .35, .15, 1.2);
    if (h > .06) add(p, '落地体块', d, 0, h, Math.min(z, far - d));
  }
  if (shapes.length < 4) return;
  // Keep the matched strip IDs on the best overlapping measured surfaces
  // so solver diagnostics and cross-shot provenance continue to resolve.
  const available = new Set(shapes);
  for (const strip of strips.sort((a,b) => b.sourceShots.length - a.sourceShots.length)) {
    const anchor = layout[Number(strip.id.split('-').at(-1)) - 1];
    if (!anchor) continue;
    const score = o => {
      const [l,,r] = o.bounds;
      const intersection = Math.min(r, anchor.x + anchor.w / 2) - Math.max(l, anchor.x - anchor.w / 2);
      return intersection / (Math.max(r, anchor.x + anchor.w / 2) - Math.min(l, anchor.x - anchor.w / 2));
    };
    const match = [...available].sort((a, b) => score(b) - score(a))[0];
    if (!match || score(match) < .23) continue;
    match.id = strip.id;
    match.sourceShots = strip.sourceShots;
    available.delete(match);
  }
  scene.objects = scene.objects.filter(o => !strips.includes(o)).concat(shapes);
  scene.space.surfaces = { referenceShot: shot.id, count: shapes.length, depth: 'ground-contact-prior' };
}
