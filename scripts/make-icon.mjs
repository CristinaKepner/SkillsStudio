#!/usr/bin/env node
// Draw build/icon.png (1024×1024 RGBA) without any image library: analytic shapes, 4×
// supersampling, zlib-deflated PNG. electron-builder turns it into .icns. With no arguments it
// also writes build/icon.ico for Windows, each size drawn at that size so small ones stay crisp.
//   node scripts/make-icon.mjs [out.png] [size]

import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';

const OUT = process.argv[2] || path.join(process.cwd(), 'build', 'icon.png');
const SIZE = Number(process.argv[3]) || 1024;
const SS = 4; // supersampling factor

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// signed distance helpers, all in 0..1 unit space
function sdRoundRect(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - (hw - r);
  const qy = Math.abs(py - cy) - (hh - r);
  const ax = Math.max(qx, 0);
  const ay = Math.max(qy, 0);
  return Math.hypot(ax, ay) + Math.min(Math.max(qx, qy), 0) - r;
}
// Colours: ink body, white lens ring, coral iris and REC light (same marks as the in-app logo and bot).
const INK_TOP = [30, 32, 40];
const INK_BOT = [12, 13, 17];
const BARREL = [31, 32, 39];
const WHITE = [255, 255, 255];
const CORAL = [255, 90, 54];
const PUPIL = [10, 10, 10];

const dist = (x, y, cx, cy) => Math.hypot(x - cx, y - cy);

/** Colour (rgb 0..255) and alpha 0..1 at a point in unit space. */
function shade(x, y) {
  const body = sdRoundRect(x, y, 0.5, 0.5, 0.48, 0.48, 0.22);
  if (body > 0) return null;
  let col = mix(INK_TOP, INK_BOT, clamp01((x * 0.5 + y * 0.8) / 1.2));
  const cx = 0.5;
  const cy = 0.52;
  const d = dist(x, y, cx, cy);
  if (d < 0.29) col = BARREL; // lens barrel
  if (Math.abs(d - 0.29) < 0.03) col = WHITE; // ring
  if (d < 0.17) col = CORAL; // iris
  if (d < 0.075) col = PUPIL; // pupil
  if (dist(x, y, 0.445, 0.465) < 0.036) col = WHITE; // glint
  if (dist(x, y, 0.8, 0.2) < 0.05) col = CORAL; // REC light
  // edge: slightly lighter rim
  const rim = clamp01(0.5 - (Math.abs(body + 0.004) - 0.0035) / 0.004);
  if (rim > 0) col = mix(col, [64, 68, 78], rim * 0.7);
  return { col, a: clamp01(0.5 - body / 0.0022) };
}

function render(size) {
  const px = Buffer.alloc(size * size * 4);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const s = shade((i + (sx + 0.5) / SS) / size, (j + (sy + 0.5) / SS) / size);
          if (!s) continue;
          r += s.col[0] * s.a;
          g += s.col[1] * s.a;
          b += s.col[2] * s.a;
          a += s.a;
        }
      }
      const n = SS * SS;
      const o = (j * size + i) * 4;
      if (a > 0) {
        px[o] = Math.round(r / a);
        px[o + 1] = Math.round(g / a);
        px[o + 2] = Math.round(b / a);
      }
      px[o + 3] = Math.round((a / n) * 255);
    }
  }
  return px;
}

function png(px, size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let j = 0; j < size; j++) {
    raw[j * (size * 4 + 1)] = 0; // filter: none
    px.copy(raw, j * (size * 4 + 1) + 1, j * size * 4, (j + 1) * size * 4);
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Windows icon: a directory of PNG images (Vista and later read PNG entries). */
function ico(sizes) {
  const imgs = sizes.map((n) => png(render(n), n));
  const head = Buffer.alloc(6 + 16 * sizes.length);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(sizes.length, 4);
  let off = head.length;
  sizes.forEach((n, i) => {
    const e = 6 + 16 * i;
    head[e] = n >= 256 ? 0 : n;
    head[e + 1] = n >= 256 ? 0 : n;
    head.writeUInt16LE(1, e + 4); // planes
    head.writeUInt16LE(32, e + 6); // bits per pixel
    head.writeUInt32LE(imgs[i].length, e + 8);
    head.writeUInt32LE(off, e + 12);
    off += imgs[i].length;
  });
  return Buffer.concat([head, ...imgs]);
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, png(render(SIZE), SIZE));
console.log(`${OUT} ${SIZE}x${SIZE}`);
if (!process.argv[2]) {
  const icoOut = path.join(path.dirname(OUT), 'icon.ico');
  fs.writeFileSync(icoOut, ico([16, 20, 24, 32, 40, 48, 64, 128, 256]));
  console.log(icoOut);
}
