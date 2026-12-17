#!/usr/bin/env node
// Build build/icon.icns from scripts/make-icon.mjs renders, with PNG entries only, so a macOS
// package can be made on any OS (electron-builder otherwise needs macOS's sips).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const OUT = process.argv[2] || path.join(process.cwd(), 'build', 'icon.icns');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'icns-'));
const entries = [['icp4', 16], ['icp5', 32], ['icp6', 64], ['ic07', 128], ['ic08', 256], ['ic09', 512], ['ic10', 1024], ['ic11', 32], ['ic12', 64], ['ic13', 256], ['ic14', 512]];
const cache = new Map();
const chunks = [];
for (const [type, size] of entries) {
  if (!cache.has(size)) {
    const f = path.join(tmp, `${size}.png`);
    execFileSync(process.execPath, [fileURLToPath(new URL('./make-icon.mjs', import.meta.url)), f, String(size)], { stdio: 'ignore' });
    cache.set(size, fs.readFileSync(f));
  }
  const png = cache.get(size);
  const head = Buffer.alloc(8);
  head.write(type, 0, 'ascii');
  head.writeUInt32BE(png.length + 8, 4);
  chunks.push(head, png);
}
const body = Buffer.concat(chunks);
const header = Buffer.alloc(8);
header.write('icns', 0, 'ascii');
header.writeUInt32BE(body.length + 8, 4);
fs.writeFileSync(OUT, Buffer.concat([header, body]));
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`${OUT} (${entries.length} entries)`);
