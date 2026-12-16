import fs from 'node:fs/promises';
import path from 'node:path';
import { startAgentBridge } from '../agent-bridge.mjs';

const threadId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const active = new Map();

async function directory(parent, name) {
  const dir = path.join(parent, name);
  await fs.mkdir(dir, { mode: 0o700 }).catch(e => { if (e.code !== 'EEXIST') throw e; });
  if (!(await fs.lstat(dir)).isDirectory()) throw Error('导演会话目录无效。');
  return dir;
}

// Keep the thread with its project (including across restarts), never under
// the shared fork root or the animation author's writable CODEX_HOME.
export async function withDirectorSession(projectDir, signal, run) {
  const pending = active.get(projectDir);
  const work = (async () => {
    await pending?.catch(() => {});
    signal?.throwIfAborted();
    const root = await directory(projectDir, 'director');
    const workspace = {};
    for (const key of ['home', 'cwd', 'tmp']) workspace[key] = await directory(root, key);
    const file = path.join(root, 'thread');
    const previous = await fs.readFile(file, 'utf8').catch(e => { if (e.code !== 'ENOENT') throw e; });
    if (previous && !threadId.test(previous)) throw Error('导演会话 ID 无效。');
    // A cancelled or failed turn may already be in the CLI log. Only resume
    // completed conversations. The app chat restores context on a fresh start.
    if (previous) await fs.unlink(file);
    const { id, result } = await run({ workspace, previous });
    signal?.throwIfAborted();
    if (!threadId.test(id) || (previous && id !== previous)) throw Error('导演会话不匹配。');
    await fs.writeFile(file, id, { mode: 0o600, flag: 'wx' });
    return result;
  })();
  active.set(projectDir, work);
  try { return await work; }
  finally { if (active.get(projectDir) === work) active.delete(projectDir); }
}

export async function withDirectorBridge(token, tools, run) {
  const bridge = await startAgentBridge({ port: 0, token, tools, info: { name: 'skillslab', version: '1' } });
  try { return await run(bridge.port); }
  finally { await bridge.close(); }
}
