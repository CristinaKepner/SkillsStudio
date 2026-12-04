#!/usr/bin/env node
// Draw build/icon.png (1024×1024 RGBA) without any image library: analytic shapes, 3×
// supersampling, zlib-deflated PNG. electron-builder turns it into .icns and .ico.
//   node scripts/make-icon.mjs [out.png] [size]

import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';

const OUT = process.argv[2] || path.join(process.cwd(), 'build', 'icon.png');
const SIZE = Number(process.argv[3]) || 1024;
const SS = 3; // supersampling factor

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
const sdCircle = (px, py, cx, cy, r) => Math.hypot(px - cx, py - cy) - r;

function rotated(px, py, cx, cy, deg) {
  const a = (-deg * Math.PI) / 180;
  const dx = px - cx;
  const dy = py - cy;
  return [cx + dx * Math.cos(a) - dy * Math.sin(a), cy + dx * Math.sin(a) + dy * Math.cos(a)];
}

// Colours
const GOLD = [243, 196, 99];
const GOLD_DEEP = [224, 138, 60];
const BLUE = [90, 169, 230];
const DARK_TOP = [28, 34, 48];
const DARK_BOT = [13, 16, 22];

/** Colour (rgb 0..255) and alpha 0..1 at a point in unit space. */
function shade(x, y) {
  const body = sdRoundRect(x, y, 0.5, 0.5, 0.5, 0.5, 0.225);
  if (body > 0) return null;
  // background: diagonal gradient plus a warm glow in the top-left
  let col = mix(DARK_TOP, DARK_BOT, clamp01((x * 0.35 + y * 0.9) / 1.2));
  const glow = clamp01(1 - Math.hypot(x - 0.28, y - 0.26) / 0.62);
  col = mix(col, [60, 48, 34], glow * glow * 0.85);

  const put = (sd, colour, soft = 0.0022) => {
    const a = clamp01(0.5 - sd / soft);
    if (a > 0) col = mix(col, colour, a);
  };

  // camera body: a rounded-rect outline
  const bodyRect = sdRoundRect(x, y, 0.5, 0.425, 0.295, 0.185, 0.035);
  put(Math.abs(bodyRect) - 0.014, GOLD);
  // lens: ring with a cool core
  const lensR = 0.113;
  const lens = sdCircle(x, y, 0.625, 0.425, lensR);
  if (lens < 0) {
    const t = clamp01(1 - Math.hypot(x - 0.59, y - 0.39) / (lensR * 1.5));
    put(lens, mix([16, 20, 27], BLUE, t * 0.62), 0.004);
  }
  put(Math.abs(lens) - 0.013, GOLD_DEEP);
  // viewfinder bump on the top left of the body
  put(sdRoundRect(x, y, 0.345, 0.212, 0.058, 0.03, 0.014), GOLD);
  // shutter dot
  put(sdCircle(x, y, 0.375, 0.372, 0.021), GOLD_DEEP);

  // five bars below: the shot list / rhythm
  const bars = [0.085, 0.15, 0.055, 0.12, 0.072];
  bars.forEach((hgt, i) => {
    const bx = 0.245 + i * 0.085;
    const sd = sdRoundRect(x, y, bx, 0.83 - hgt / 2, 0.028, hgt / 2, 0.012);
    put(sd, i % 2 ? GOLD : BLUE);
  });

  // a slim diagonal highlight across the top, like light on glass
  const [rx, ry] = rotated(x, y, 0.5, 0.5, -32);
  const streak = sdRoundRect(rx, ry, 0.33, 0.1, 0.42, 0.012, 0.012);
  if (streak < 0) col = mix(col, [255, 255, 255], 0.06);

  // edge: slightly lighter rim
  const rim = clamp01(0.5 - (Math.abs(body + 0.004) - 0.0035) / 0.004);
  if (rim > 0) col = mix(col, [70, 80, 96], rim * 0.8);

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

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, png(render(SIZE), SIZE));
console.log(`${OUT} ${SIZE}x${SIZE}`);
