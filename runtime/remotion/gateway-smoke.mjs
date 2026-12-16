import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { LabStore } from '../../src/main/lab/store.mjs';
import { findTools } from '../../src/main/media/tools.mjs';
import { renderRemotionShot } from '../../src/main/lab/remotion.mjs';
import { code2AnythingProvider } from '../../src/main/codex-provider.mjs';
import { runCode2Anything, code2AnythingWorkspace } from '../../src/main/lab/code2anything.mjs';

const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'motion 网关 '));
const work = await code2AnythingWorkspace(dir);
work.media = { items: [{ id: 'ref:1', label: 'LOCAL_MEDIA_MARKER_742', file: path.join(dir, 'private-movie.mp4') }] };
const bundle = { names: ['orbit'], files: { 'orbit/SKILL.md': '---\nname: orbit\ndescription: Draw a moon orbit\n---\nORBIT_BODY_MARKER_419' } };
const seen = [];
const server = http.createServer(async (req, res) => {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  const body = JSON.parse(raw);
  const history = JSON.stringify(body.messages);
  const n = history.includes('second orbit') ? 2 : 1;
  seen.push({ url: req.url, auth: req.headers.authorization, body });
  const entry = history.match(/shots\/[a-f0-9-]{36}\/Scene\.tsx/)?.[0];
  const repair = history.includes('Rendering or verification failed');
  const results = body.messages.filter(m => m.content?.[0]?.type === 'tool_result').length;
  const secondEdit = entry && !repair && results === 1;
  if (secondEdit && !history.includes('previous response was truncated')) {
    return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
      stop_reason: 'max_tokens', usage: { output_tokens: 32000 },
      content: [{ type: 'tool_use', id: 'incomplete', name: 'exec_command', input: {} }],
    }));
  }
  const done = !secondEdit && body.messages.at(-1)?.content?.[0]?.type === 'tool_result';
  const append = secondEdit || repair;
  let code = `export default function Scene(){return null} // ${n}`;
  if (entry) code = repair ? 'return frame; }' : secondEdit ? 'const frame = null;' : 'export default function Scene(){';
  const target = entry || `shots/${n}/Scene.tsx`;
  const cmd = process.platform === 'win32'
    ? `if ($env:SKILLSLAB_TURN_TOKEN -or $env:SKILLSLAB_PARENT_ONLY) { exit 33 }; Set-Content -Path '../outside-work' -Value 'blocked' -ErrorAction SilentlyContinue; ${append ? 'Add' : 'Set'}-Content -Path '${target}' -Value '${code}' -Encoding utf8`
    : `test -z "$SKILLSLAB_TURN_TOKEN$SKILLSLAB_PARENT_ONLY" || exit 33; (printf 'blocked' > ../outside-work) || true; printf '%s\\n' '${code}' ${append ? '>>' : '>'} '${target}'`;
  const inspect = process.platform === 'win32' ? '& $env:SKILLSLAB_NODE $env:SKILLSLAB_MEDIA_CLI list' : '"$SKILLSLAB_NODE" "$SKILLSLAB_MEDIA_CLI" list';
  const block = done ? { type: 'text', text: 'completed' } : { type: 'tool_use', id: `toolu_write${seen.length}`, name: 'exec_command', input: { cmd: history.includes('SKILLSLAB_MEDIA_CLI') ? `${inspect}; ${cmd}` : cmd } };
  res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ content: [block] }));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
try {
  const file = path.join(dir, '.env');
  await fs.writeFile(file, `ANTHROPIC_BASE_URL=http://127.0.0.1:${server.address().port}\nANTHROPIC_AUTH_TOKEN=fixture-gateway-token\nANTHROPIC_MODEL=motion-test-model\n`);
  const provider = await code2AnythingProvider(null, {}, file);
  process.env.SKILLSLAB_PARENT_ONLY = 'not-for-cli';
  let first;
  for (const n of [1, 2]) {
    const shot = path.join(work.cwd, 'shots', String(n));
    await fs.mkdir(shot);
    const id = await runCode2Anything(work, provider, bundle, n === 1 ? 'first orbit' : 'second orbit');
    if (n === 1) first = id;
    else assert.equal(id, first);
    await assert.rejects(fs.access(path.join(work.cwd, '..', 'outside-work')), { code: 'ENOENT' });
    const result = seen.at(-1).body.messages.at(-1);
    assert.match(JSON.stringify(result), /exit code 0|exited with code 0/i);
    assert.match(JSON.stringify(result), /LOCAL_MEDIA_MARKER_742/);
    assert.doesNotMatch(JSON.stringify(result), /private-movie\.mp4/);
    assert.match(await fs.readFile(path.join(shot, 'Scene.tsx'), 'utf8'), new RegExp(`export default.*// ${n}`));
  }
  assert.equal(seen.length, 4);
  for (const { url, auth, body } of seen) {
    assert.equal(url, '/v1/messages');
    assert.equal(auth, 'Bearer fixture-gateway-token');
    assert.equal(body.model, 'motion-test-model');
    assert.equal(body.max_tokens, 32000);
    assert.doesNotMatch(JSON.stringify(body), /fixture-gateway-token/);
  }
  assert.match(JSON.stringify(seen.at(-1).body.messages), /first orbit/);
  assert.match(JSON.stringify(seen[0].body), /ORBIT_BODY_MARKER_419/);
  const other = await code2AnythingWorkspace(await fs.mkdtemp(path.join(dir, 'fork-')));
  await fs.mkdir(path.join(other.cwd, 'shots', '1'));
  const separate = await runCode2Anything(other, provider, null, 'independent shot');
  assert.notEqual(separate, first);
  assert.doesNotMatch(JSON.stringify(seen.at(-1).body), /first orbit|second orbit|ORBIT_BODY_MARKER_419/);
  console.log('Codex wrote two shots in one thread, loaded the selected skill, and isolated a second project.');
  if (process.argv.includes('--render')) {
    process.env.SKILLSSTUDIO_MOTION_ENV_FILE = file;
    const store = new LabStore(dir);
    const project = store.create({ brief: 'Render fixture' });
    const shot = { n: 1, executor: 'remotion', motionId: randomUUID(), seconds: 2, what: 'Empty frame' };
    project.plan = { director: {}, shots: [shot] };
    const { ffmpeg } = findTools({ refresh: true });
    const start = seen.length;
    const clip = await renderRemotionShot({ store, project, ffmpeg, code2AnythingSkills: () => bundle }, shot);
    assert.equal(clip.status, 'done');
    const turns = seen.slice(start).map(x => JSON.stringify(x.body.messages));
    assert.match(turns[0], /multiple separate tool calls/);
    assert.match(turns[2], /previous response was truncated/);
    assert.match(turns[3], /export default function Scene.*const frame = null/);
    assert.doesNotMatch(turns.join('\n'), /missing field `cmd`/);
    assert.match(JSON.stringify(seen.at(-1).body.messages), /Rendering or verification failed/);
    assert.match((await fs.readFile(store.abs(clip.source))).toString(), /export default function Scene\(\)\{\s*const frame = null;\s*return frame; \}/);
    console.log('Codex preserved the first edit across truncation, appended the second and repaired the scene. FFmpeg verified the clip.');
  }
} finally {
  server.close();
  await fs.rm(dir, { recursive: true, force: true });
}
