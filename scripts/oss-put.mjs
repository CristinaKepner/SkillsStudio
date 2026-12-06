#!/usr/bin/env node
// Upload one file to OSS and print a presigned download link (private bucket friendly).
//   node scripts/oss-put.mjs <local-file> <object-key> [--presign-days 30]
import fs from 'node:fs';
import { conf, put, presign } from './oss-lib.mjs';
const [file, key] = process.argv.slice(2).filter((x) => !x.startsWith('--'));
const daysArg = process.argv.indexOf('--presign-days');
const days = daysArg > 0 ? Number(process.argv[daysArg + 1]) : 30;
if (!file || !key) {
  console.error('usage: oss-put.mjs <local-file> <object-key> [--presign-days 30]');
  process.exit(2);
}
const c = conf();
const type = /\.dmg$/i.test(file) ? 'application/x-apple-diskimage' : /\.zip$/i.test(file) ? 'application/zip' : 'application/octet-stream';
await put(c, key, fs.readFileSync(file), type);
console.log(presign(c, key, days));
