// Pure measurements on a normalized planar YUV420 raster, shared by ffmpeg and Canvas.
export const W = 128, H = 80;
const N = W * H;

// Smoothed Y, Cb, Cr histograms. Each channel has unit mass before weighting.
export function histogram(frame) {
  const bins = new Float32Array(51);
  for (let i = 0; i < N * 1.5; i += 2) {
    const channel = i < N ? 0 : i < N * 1.25 ? 1 : 2;
    const index = channel * 17 + (frame[i] >> 4);
    const weight = (channel ? 2 : 1) / N;
    const part = (frame[i] & 15) / 16;
    bins[index] += weight * (1 - part);
    bins[index + 1] += weight * part;
  }
  return bins;
}

export function distance(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / 2;
}

export function difference(a, b) {
  let sum = 0;
  for (let i = 0; i < N; i += 3) sum += Math.abs(a[i] - b[i]);
  return sum * 3 / N;
}

function patchCost(a, b, i, j) {
  let cost = 0;
  for (let v = -3; v <= 3; v += 2) {
    for (let u = -3; u <= 3; u += 2) {
      const k = v * W + u;
      cost += Math.abs(a[i + k] - b[j + k]);
    }
  }
  return cost;
}

// Sparse block matching with a small displacement penalty for repetitive textures.
export function flow(a, b) {
  const matches = [];
  for (let y = 12; y < H - 11; y += 9) {
    for (let x = 12; x < W - 11; x += 9) {
      const i = y * W + x;
      if (patchCost(a, a, i - 1 - W, i + 1 + W) < 85) continue;
      let best = patchCost(a, b, i, i), dx = 0, dy = 0;
      if (best > 20) {
        for (let v = -8; v <= 8; v++) {
          for (let u = -8; u <= 8; u++) {
            const score = patchCost(a, b, i, i + v * W + u) + 1.5 * (Math.abs(u) + Math.abs(v));
            if (score < best) { best = score; dx = u; dy = v; }
          }
        }
      }
      if (best < 280) matches.push({ x: x - W / 2, y: y - H / 2, dx, dy });
    }
  }
  return matches;
}

const median = values => values.sort((a, b) => a - b)[values.length >> 1];
const residual = (p, dx, dy, zoom) => Math.hypot(p.dx - dx - zoom * p.x, p.dy - dy - zoom * p.y);

// Minimize clipped endpoint error over translation and isotropic expansion.
// Reject local consensus (e.g. one moving car against a flat sky) as camera evidence.
export function fit(all) {
  // A deterministic subset checks generalization to blocks not used by the estimator.
  const heldOut = all.filter((_, i) => i % 5 === 4);
  const matches = all.filter((_, i) => i % 5 !== 4);
  const score = (x, y, z) => matches.reduce((sum, p) => sum + Math.min(3, residual(p, x, y, z)), 0);
  const before = score(0, 0, 0);
  let dx = 0, dy = 0, zoom = 0, after = before;
  if (matches.length >= 8 && before > 0) {
    for (let i = -12; i <= 12; i++) {
      const z = i / 100;
      const x = median(matches.map(p => p.dx - p.x * z));
      const y = median(matches.map(p => p.dy - p.y * z));
      const error = score(x, y, z);
      if (error >= after - 0.01 * matches.length) continue;
      const support = matches.filter(p => residual(p, x, y, z) <= 1.5);
      const cells = new Set(support.map(p => (p.x < 0 ? 1 : 0) + (p.y < 0 ? 2 : 0)));
      if (cells.size >= 3 && support.length >= matches.length * 0.52) {
        dx = x; dy = y; zoom = z; after = error;
      }
    }
  }
  return { dx, dy, zoom, matches: matches.length, before, after, heldOut };
}

// Candidate background masses between strong vertical edges in the opening view.
export function layout(frame, { requireStructure = false } = {}) {
  const columns = [];
  for (let x = 2; x < W - 2; x++) {
    let strength = 0, signed = 0;
    for (let y = 8; y < H - 8; y++) {
      const gradient = frame[y * W + x - 1] - frame[y * W + x + 1];
      strength += Math.abs(gradient);
      signed += gradient;
    }
    // Texture has high total contrast but usually no consistent polarity.
    if (strength > 600 && (!requireStructure || Math.abs(signed) > .55 * strength)) columns.push({ x, strength });
  }
  const bounds = [0, W];
  for (const { x } of columns.sort((a, b) => b.strength - a.strength)) {
    if (bounds.every(v => Math.abs(v - x) >= 13)) bounds.push(x);
    if (bounds.length >= 7) break;
  }
  bounds.sort((a, b) => a - b);
  const bands = bounds.slice(1).map((end, i) => {
    const start = bounds[i];
    let light = 0, row = H / 2, peak = 0;
    for (let y = 4; y < H - 4; y++) {
      let edge = 0, signed = 0;
      for (let x = start; x < end; x++) {
        light += frame[y * W + x];
        const gradient = frame[y * W + x] - frame[(y - 1) * W + x];
        edge += Math.abs(gradient);
        signed += gradient;
      }
      if (edge > peak && (!requireStructure || Math.abs(signed) > .55 * edge)) { peak = edge; row = y; }
    }
    if (requireStructure && bounds.length === 2 && peak < W * 12) return null;
    return { x: (start + end) / (2 * W), w: (end - start) / W, edgeY: row / H,
      luma: Math.round(light / ((end - start) * (H - 8))) };
  });
  return bands.filter(Boolean);
}
