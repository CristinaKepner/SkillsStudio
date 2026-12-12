// Runs INSIDE the runtime container without network access or real credentials.
const http = require('node:http');
const { execFile } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const server = http.createServer();
const first = 'create the blue orbit component';
const second = 'use the previous orbit for a second shot';
const launcher = process.argv.slice(2);
const gateway = launcher.length > 0;
let usedGatewayModel = false;
let resumed = false;
let loadedSkill = false;
server.on('request', async (req, res) => {
  let raw = ''; for await (const chunk of req) raw += chunk;
  if (!req.url.startsWith('/v1/messages')) { res.writeHead(404).end(); return; }
  const body = JSON.parse(raw);
  if (body.model === 'motion-test-model' && req.headers.authorization === 'Bearer fixture-gateway-token') usedGatewayModel = true;
  const history = JSON.stringify(body.messages);
  if (history.includes('ORBIT_BODY_MARKER_419')) loadedSkill = true;
  const turn = history.includes(second) ? 2 : 1;
  if (turn === 2 && history.includes(first)) resumed = true;
  const target = `/work/shots/${turn}/Scene.tsx`;
  const written = await fs.access(target).then(() => true, () => false);
  const block = written ? { type: 'text', text: 'completed' } : process.env.SSLAB_TEST_JOB && !loadedSkill ? { type: 'tool_use', id: 'toolu_skill', name: 'Skill', input: { skill: 'motion:orbit' } } : { type: 'tool_use', id: `toolu_write${turn}`, name: 'Write', input: { file_path: target, content: `export default function Scene(){return null} // ${turn}` } };
  const msg = { id: 'msg_smoke', type: 'message', role: 'assistant', model: body.model, content: [block], stop_reason: written ? 'end_turn' : 'tool_use', stop_sequence: null, usage: { input_tokens: 20, output_tokens: 10 } };
  if (!body.stream) return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(msg));
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify({ type: event, ...data })}\n\n`);
  send('message_start', { message: { ...msg, content: [], stop_reason: null } });
  send('content_block_start', { index: 0, content_block: written ? { type: 'text', text: '' } : { ...block, input: {} } });
  send('content_block_delta', { index: 0, delta: written ? { type: 'text_delta', text: block.text } : { type: 'input_json_delta', partial_json: JSON.stringify(block.input) } });
  send('content_block_stop', { index: 0 }); send('message_delta', { delta: { stop_reason: msg.stop_reason, stop_sequence: null }, usage: msg.usage }); send('message_stop', {}); res.end();
});
server.listen(gateway ? 19873 : 0, gateway ? '127.0.0.2' : '127.0.0.1', async () => {
  try {
    const id = randomUUID();
    for (const [flag, prompt] of [['--session-id', first], ['--resume', second]]) {
      const output = await new Promise((resolve, reject) => {
        const child = execFile(launcher[0] || 'claude', [...launcher.slice(1), '-p', '--dangerously-skip-permissions', '--strict-mcp-config', ...(process.env.SSLAB_TEST_JOB ? [] : ['--disable-slash-commands', '--tools', 'Read,Write,Edit,Glob,Grep']), '--setting-sources', '', '--output-format', 'json', flag, id], { timeout: 60000, env: { ...process.env, ...(gateway ? {} : { ANTHROPIC_BASE_URL: `http://127.0.0.1:${server.address().port}`, ANTHROPIC_API_KEY: 'local-fixture' }), CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' } }, (err, stdout, stderr) => err ? reject(Error(stderr || stdout || err.message)) : resolve(JSON.parse(stdout)));
        child.stdin.end(process.env.SSLAB_TEST_JOB ? process.env.SSLAB_TEST_JOB.replace('TASK', prompt) : prompt);
      });
      assert.equal(output.session_id, id); assert.equal(output.is_error, false);
    }
    assert.equal(resumed, true);
    if (process.env.SSLAB_TEST_JOB) assert.equal(loadedSkill, true, 'native Skill tool must load the plugin body');
    if (gateway) {
      assert.equal(usedGatewayModel, true, 'gateway must receive selected model and bearer token');
      const config = await fs.readFile('/home/node/.claude/skillsstudio-runtime.json', 'utf8');
      assert.ok(!config.includes('fixture-gateway-token'));
    }
    for (const i of [1, 2]) assert.match(await fs.readFile(`/work/shots/${i}/Scene.tsx`, 'utf8'), /export default/);
    console.log('Two real CLI processes wrote their assigned shot files using one session and retained history.');
  } catch (err) { console.error(err.message); process.exitCode = 1; } finally { server.close(); }
});
