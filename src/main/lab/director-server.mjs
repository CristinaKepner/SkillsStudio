import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { codexArgs, codexEnvironment } from '../codex-cli.mjs';

const input = text => [{ type: 'text', text, text_elements: [] }];

// Scope stdio to the lifetime of the provider token and MCP bridge. The project
// thread survives process exit. Only the owner of this turn gets a steer handle.
export async function runDirectorServer(bin, options) {
  const { workspace, previous, model, token, prompt, signal, timeout, saveThread, onActive } = options;
  signal?.throwIfAborted();
  const child = spawn(bin, codexArgs(options), {
    cwd: workspace.cwd, env: codexEnvironment(workspace, token, bin),
    windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'],
  });
  const closed = new Promise(resolve => child.once('close', resolve));
  const lines = createInterface({ input: child.stdout });
  const pending = new Map();
  let serial = 0, threadId, turnId, reply, finished = false, failure;
  let interruptTimer;
  const { promise: done, resolve: complete } = Promise.withResolvers();
  function fail(error) {
    failure ??= error;
    for (const p of pending.values()) p.reject(failure);
    pending.clear();
    complete();
  }
  const disconnect = () => fail(Error('Codex App Server 连接已断开。'));
  child.on('error', disconnect);
  child.stdin.on('error', disconnect);
  lines.on('close', disconnect);
  function send(message) {
    child.stdin.write(JSON.stringify(message) + '\n');
  }
  function request(method, params) {
    return new Promise((resolve, reject) => {
      if (failure) return reject(failure);
      const id = ++serial;
      pending.set(id, { resolve, reject, method });
      send({ id, method, params });
    });
  }
  lines.on('line', line => {
    let msg;
    try { msg = JSON.parse(line); } catch { return fail(Error('Codex App Server 返回了无效消息。')); }
    const { id, method, params, result, error } = msg;
    if (id != null) {
      // Never grant additional permissions or run client-side tools.
      if (method) return send({ id, error: { code: -32601, message: 'Unsupported client request' } });
      const p = pending.get(id);
      if (!p) return;
      pending.delete(id);
      // An explicit refusal (e.g. the turn just ended) is safe to queue.
      // Losing the connection is ambiguous and must not trigger a retry.
      if (error && p.method === 'turn/steer') p.resolve(null);
      else if (error) p.reject(Error('Codex 请求失败 (' + p.method + ')。'));
      else p.resolve(result);
      return;
    }
    if (!threadId || params?.threadId !== threadId) return;
    if (method === 'item/completed' && (!turnId || params.turnId === turnId) && params.item?.type === 'agentMessage') reply = params.item.text;
    if (method === 'turn/completed' && (!turnId || params.turn.id === turnId)) {
      finished = true;
      if (params.turn.status !== 'completed') {
        const status = params.turn.error?.message?.match(/(?:status |HTTP )(\d{3})/i)?.[1];
        return fail(Error('Codex 导演未完成本轮对话' + (status ? ' (HTTP ' + status + ')' : '') + '。'));
      }
      complete();
    }
  });
  const abort = () => {
    if (!turnId || finished) return fail(signal.reason);
    request('turn/interrupt', { threadId, turnId }).catch(disconnect);
    interruptTimer = setTimeout(() => fail(signal.reason), 1500).unref();
  };
  signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(() => fail(Error('Codex 导演响应超时，请精简需求后重试。')), timeout);
  try {
    await request('initialize', { clientInfo: { name: 'skillslab', version: '1.0.0' } });
    send({ method: 'initialized' });
    const config = { cwd: workspace.cwd, model, modelProvider: 'skillslab', sandbox: 'read-only', approvalPolicy: 'never' };
    const { thread } = previous
      ? await request('thread/resume', { ...config, threadId: previous, excludeTurns: true })
      : await request('thread/start', config);
    threadId = thread.id;
    if (previous && threadId !== previous) throw Error('导演会话不匹配。');
    const { turn } = await request('turn/start', { threadId, input: input(prompt) });
    turnId = turn.id;
    await saveThread(threadId);
    if (!finished && !signal?.aborted) onActive?.({
      threadId, turnId,
      async steer(text) {
        if (finished || failure || signal?.aborted) return false;
        const response = await request('turn/steer', { threadId, expectedTurnId: turnId, input: input(text) });
        return response?.turnId === turnId;
      },
    });
    await done;
    signal?.throwIfAborted();
    if (failure) throw failure;
    if (!reply) throw Error('Codex 导演未返回回复。');
    return { id: threadId, reply };
  } finally {
    finished = true;
    clearTimeout(timer);
    clearTimeout(interruptTimer);
    signal?.removeEventListener('abort', abort);
    child.stdin.end();
    const kill = setTimeout(() => child.kill('SIGKILL'), 1500);
    kill.unref();
    onActive?.(null);
    await closed;
    clearTimeout(kill);
  }
}
