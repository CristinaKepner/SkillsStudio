import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { motionProvider } from '../../src/main/lab/motion-provider.mjs';
import { authorTurn, motionWorkspace } from '../../src/main/lab/motion-codex.mjs';

const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'motion-gateway-'));
const work = await motionWorkspace(dir);
const bundle = { names: ['orbit'], files: { 'orbit/SKILL.md': '---\nname: orbit\ndescription: Draw a moon orbit\n---\nORBIT_BODY_MARKER_419' } };
const seen = [];
const server = http.createServer(async (req, res) => {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  const body = JSON.parse(raw);
  const history = JSON.stringify(body.messages);
  const n = history.includes('second orbit') ? 2 : 1;
  seen.push({ url: req.url, auth: req.headers.authorization, body });
  const done = body.messages.at(-1)?.content?.[0]?.type === 'tool_result';
  const code = `export default function Scene(){return null} // ${n}`;
  const target = `shots/${n}/Scene.tsx`;
  const cmd = process.platform === 'win32'
    ? `if ($env:SKILLSLAB_TURN_TOKEN -or $env:SKILLSLAB_PARENT_ONLY) { exit 33 }; Set-Content -Path '${target}' -Value '${code}' -Encoding utf8`
    : `test -z "$SKILLSLAB_TURN_TOKEN$SKILLSLAB_PARENT_ONLY" || exit 33; printf '%s' '${code}' > '${target}'`;
  const block = done ? { type: 'text', text: 'completed' } : { type: 'tool_use', id: `toolu_write${n}`, name: 'exec_command', input: { cmd } };
  res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ content: [block] }));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
try {
  const file = path.join(dir, '.env');
  await fs.writeFile(file, `ANTHROPIC_BASE_URL=http://127.0.0.1:${server.address().port}\nANTHROPIC_AUTH_TOKEN=fixture-gateway-token\nANTHROPIC_MODEL=motion-test-model\n`);
  const provider = await motionProvider(null, {}, file);
  process.env.SKILLSLAB_PARENT_ONLY = 'not-for-cli';
  let first;
  for (const n of [1, 2]) {
    const shot = path.join(work.cwd, 'shots', String(n));
    await fs.mkdir(shot);
    const id = await authorTurn(work, provider, bundle, n === 1 ? 'first orbit' : 'second orbit');
    if (n === 1) first = id;
    else assert.equal(id, first);
    const result = seen.at(-1).body.messages.at(-1);
    assert.match(JSON.stringify(result), /exit code 0|exited with code 0/i);
    assert.match(await fs.readFile(path.join(shot, 'Scene.tsx'), 'utf8'), new RegExp(`export default.*// ${n}`));
  }
  assert.equal(seen.length, 4);
  for (const { url, auth, body } of seen) {
    assert.equal(url, '/v1/messages');
    assert.equal(auth, 'Bearer fixture-gateway-token');
    assert.equal(body.model, 'motion-test-model');
    assert.doesNotMatch(JSON.stringify(body), /fixture-gateway-token/);
  }
  assert.match(JSON.stringify(seen.at(-1).body.messages), /first orbit/);
  assert.match(JSON.stringify(seen[0].body), /ORBIT_BODY_MARKER_419/);
  const other = await motionWorkspace(await fs.mkdtemp(path.join(dir, 'fork-')));
  await fs.mkdir(path.join(other.cwd, 'shots', '1'));
  const separate = await authorTurn(other, provider, null, 'independent shot');
  assert.notEqual(separate, first);
  assert.doesNotMatch(JSON.stringify(seen.at(-1).body), /first orbit|second orbit|ORBIT_BODY_MARKER_419/);
  console.log('Codex wrote two shots in one thread, loaded the selected skill, and isolated a second project.');
} finally {
  server.close();
  await fs.rm(dir, { recursive: true, force: true });
}
