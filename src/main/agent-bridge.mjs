// The local agent connection: a Model Context Protocol server on 127.0.0.1, so the user's own
// agent (Claude Desktop, Claude Code, Codex…) can drive the Lab on the user's own plan. The app
// never signs in to those services and never sees their credentials: the agent connects to us.
//
// Transport: MCP "Streamable HTTP" with plain JSON responses (no server-sent events) at /mcp.
// Clients that only speak stdio use agent-bridge-stdio.cjs, which relays to this endpoint.
// Every request needs `Authorization: Bearer <token>`; requests from a web page (an Origin other
// than a local one) are refused, so a site in a browser cannot reach it.
// Pure Node: the tools get their powers from `deps`, so tests run without Electron.
import http from 'node:http';
import crypto from 'node:crypto';

export const PROTOCOL = '2025-06-18';
export const DEFAULT_PORT = 47821;

const json = (res, status, body, headers = {}) => {
  const text = body === undefined ? '' : JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json', ...headers });
  res.end(text);
};
const rpcError = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });
const sameToken = (a, b) => {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
const localOrigin = (o) => !o || o === 'null' || /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i.test(o);

/**
 * Handle one JSON-RPC message. tools: [{ name, title, description, inputSchema, run(args, ctx) }].
 * Returns the response object, or null for a notification.
 */
export async function handleRpc(msg, { tools, info, instructions, onClient, onCall }) {
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return rpcError(msg?.id, -32600, 'Invalid request');
  const isNote = msg.id === undefined;
  const { method, params = {} } = msg;
  if (isNote) return null; // notifications/initialized, notifications/cancelled…
  if (method === 'initialize') {
    onClient?.(params.clientInfo || {});
    return { jsonrpc: '2.0', id: msg.id, result: { protocolVersion: typeof params.protocolVersion === 'string' ? params.protocolVersion : PROTOCOL, capabilities: { tools: { listChanged: false } }, serverInfo: info, instructions } };
  }
  if (method === 'ping') return { jsonrpc: '2.0', id: msg.id, result: {} };
  if (method === 'tools/list') return { jsonrpc: '2.0', id: msg.id, result: { tools: tools.map(({ name, title, description, inputSchema }) => ({ name, title, description, inputSchema })) } };
  if (method === 'tools/call') {
    const tool = tools.find((t) => t.name === params.name);
    if (!tool) return rpcError(msg.id, -32602, `Unknown tool: ${params.name}`);
    onCall?.(tool.name);
    try {
      const out = await tool.run(params.arguments || {});
      const content = Array.isArray(out?.content) ? out.content : [{ type: 'text', text: typeof out === 'string' ? out : JSON.stringify(out, null, 1) }];
      return { jsonrpc: '2.0', id: msg.id, result: { content, isError: false } };
    } catch (e) {
      return { jsonrpc: '2.0', id: msg.id, result: { content: [{ type: 'text', text: String(e?.message || e) }], isError: true } };
    }
  }
  return rpcError(msg.id, -32601, `Method not found: ${method}`);
}

/**
 * Start the server. Resolves to { port, close(), status() } once listening; rejects if the port is
 * taken. token: the bearer token clients must send.
 */
export function startAgentBridge({ port = DEFAULT_PORT, token, tools, info, instructions }) {
  if (!token) throw new Error('agent connection needs a token');
  const st = { clients: {}, lastCall: null, calls: 0 };
  const ctx = {
    tools, info, instructions,
    onClient: (c) => { const name = String(c.title || c.name || 'agent').slice(0, 60); st.clients[name] = { name, version: String(c.version || ''), seen: new Date().toISOString() }; },
    onCall: (name) => { st.calls++; st.lastCall = { tool: name, at: new Date().toISOString() }; },
  };
  const server = http.createServer(async (req, res) => {
    if (!localOrigin(req.headers.origin)) return json(res, 403, rpcError(null, -32000, 'Requests from web pages are not accepted'));
    const auth = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!sameToken(auth, token)) return json(res, 401, rpcError(null, -32001, 'Unauthorized: copy the connection again from SkillsLab → Settings'));
    if (new URL(req.url, 'http://x').pathname !== '/mcp') return json(res, 404, rpcError(null, -32000, 'Not found'));
    if (req.method !== 'POST') return json(res, 405, rpcError(null, -32000, 'Use POST'), { allow: 'POST' });
    let body = '';
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 8 << 20) return json(res, 413, rpcError(null, -32000, 'Too large'));
    }
    let msg;
    try { msg = JSON.parse(body); } catch { return json(res, 400, rpcError(null, -32700, 'Parse error')); }
    const batch = Array.isArray(msg);
    const out = (await Promise.all((batch ? msg : [msg]).map((m) => handleRpc(m, ctx)))).filter(Boolean);
    if (!out.length) { res.writeHead(202); return res.end(); }
    json(res, 200, batch ? out : out[0]);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject);
      resolve({
        port: server.address().port,
        status: () => ({ listening: true, port: server.address().port, clients: Object.values(st.clients), lastCall: st.lastCall, calls: st.calls }),
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}

/** How each client connects. exe/script run the stdio relay; token goes only into the user's own config. */
export function clientSetup({ client, port, token, exe, script }) {
  const env = { ELECTRON_RUN_AS_NODE: '1', SKILLSLAB_PORT: String(port), SKILLSLAB_TOKEN: token };
  const q = (s) => `"${String(s).replace(/"/g, '\\"')}"`;
  if (client === 'claude-code') return `claude mcp add skillslab --scope user ${Object.entries(env).map(([k, v]) => `-e ${k}=${v}`).join(' ')} -- ${q(exe)} ${q(script)}`;
  if (client === 'codex') return `[mcp_servers.skillslab]\ncommand = ${q(exe)}\nargs = [${q(script)}]\nenv = { ${Object.entries(env).map(([k, v]) => `${k} = ${q(v)}`).join(', ')} }`;
  if (client === 'claude-desktop') return JSON.stringify({ mcpServers: { skillslab: { command: exe, args: [script], env } } }, null, 2);
  if (client === 'http') return `URL: http://127.0.0.1:${port}/mcp\nHeader: Authorization: Bearer ${token}`;
  throw new Error(`unknown client ${client}`);
}

/** The same text with the token hidden, for showing in the window. */
export const maskToken = (text, token) => (token ? String(text).split(token).join('••••••••') : String(text));

/** Merge the SkillsLab entry into a Claude Desktop config object (other servers untouched). */
export function mergeDesktopConfig(current, entry) {
  const cfg = current && typeof current === 'object' ? { ...current } : {};
  cfg.mcpServers = { ...(cfg.mcpServers || {}), skillslab: entry };
  return cfg;
}
