#!/usr/bin/env node
// Make the Ed25519 key pair that signs update feeds. Run once; keep the private key safe.
//   node scripts/update-keygen.mjs [--out ~/.config/skillslab/update-signing-key.pem]
//
// Writes the private key (PEM, mode 600) and prints the public key to add to
// src/main/update/pubkey.mjs. The private key then goes into the repository secret
// UPDATE_SIGNING_KEY (gh secret set UPDATE_SIGNING_KEY < the .pem file) and a password manager:
// without it no build can ship an update that existing installs accept.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { keyIdOf } from '../src/main/update/feed.mjs';

const i = process.argv.indexOf('--out');
const out = i > 0 ? process.argv[i + 1] : path.join(os.homedir(), '.config', 'skillslab', 'update-signing-key.pem');
if (fs.existsSync(out)) {
  console.error(`${out} already exists. Move it away first if you really mean to make a new key:`);
  console.error('installed copies only accept feeds signed by a key they were built with.');
  process.exit(1);
}
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
fs.mkdirSync(path.dirname(out), { recursive: true, mode: 0o700 });
fs.writeFileSync(out, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
const raw = publicKey.export({ type: 'spki', format: 'der' }).subarray(12).toString('base64');
console.log(`private key: ${out}`);
console.log(`public key:  ${raw}`);
console.log(`key id:      ${keyIdOf(raw)}`);
console.log('\nAdd the public key to UPDATE_PUBLIC_KEYS in src/main/update/pubkey.mjs.');
