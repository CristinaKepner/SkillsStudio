// Relay for MCP clients that start a local command (Claude Desktop, Codex): JSON-RPC lines on
// stdin go to the running SkillsLab app's local agent connection, responses come back on stdout.
// Run with the app's own binary in Node mode (ELECTRON_RUN_AS_NODE=1), so nothing else needs
// installing. SKILLSLAB_PORT and SKILLSLAB_TOKEN come from the client's config.
// CommonJS and no dependencies: it is loaded from inside app.asar.
'use strict';
const http = require('node:http');
const readline = require('node:readline');

const port = Number(process.env.SKILLSLAB_PORT) || 47821;
const token = process.env.SKILLSLAB_TOKEN || '';

function post(body) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: '/mcp', method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${token}`, 'content-length': Buffer.byteLength(body) } }, (res) => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { data += c; });
      res.on('end', () => resolve({ status: res.statusCode, data }));
    });
    req.on('error', reject);
    req.end(body);
  });
}

const out = (obj) => process.stdout.write(`${JSON.stringify(obj)}\n`);
const failFor = (msg, message) => { if (msg && msg.id !== undefined) out({ jsonrpc: '2.0', id: msg.id, error: { code: -32000, message } }); };

const rl = readline.createInterface({ input: process.stdin });
let chain = Promise.resolve();
rl.on('line', (line) => {
  if (!line.trim()) return;
  let msg = null;
  try { msg = JSON.parse(line); } catch { return out({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
  // In order, one at a time, as the client sent them.
  chain = chain.then(async () => {
    try {
      const r = await post(line);
      if (r.status === 202 || !r.data) return;
      if (r.status === 401) return failFor(msg, 'SkillsLab refused the connection: copy it again from SkillsLab → Settings → My agent account.');
      process.stdout.write(`${r.data.trim()}\n`);
    } catch (e) {
      failFor(msg, e && e.code === 'ECONNREFUSED'
        ? 'SkillsLab is not open, or its agent connection is off. Open SkillsLab and turn it on in Settings → My agent account.'
        : `SkillsLab connection failed: ${e && e.message}`);
    }
  });
});
rl.on('close', () => { chain.then(() => process.exit(0)); });
