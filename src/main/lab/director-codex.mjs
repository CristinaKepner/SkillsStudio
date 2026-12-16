import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import Ajv from 'ajv';
import { runCodex, resolveCodex } from '../codex-cli.mjs';
import { parseJsonReply } from '../llm.mjs';
import { runtimeRoot } from './motion-runtime.mjs';
import { directorProvider } from './motion-provider.mjs';
import { withCodexProvider } from './motion-proxy.mjs';

const validator = new Ajv();
const timeout = 10 * 60 * 1000;

// The project ledger and chat are the source of truth across edits, forks and
// cancellations. Never resume the animation author's writable Codex thread.
export function createDirector(settings, net) {
  return async function decide({ system, messages, schema, effort = 'medium', signal, onProgress }) {
    signal?.throwIfAborted();
    const provider = directorProvider(settings);
    const bin = await resolveCodex(path.join(runtimeRoot, 'author'));
    const validate = validator.compile(schema);
    const history = messages.slice(0, -1);
    const { content } = messages.at(-1);
    const images = Array.isArray(content) ? content.filter(part => part.type === 'image') : [];
    const prompt = typeof content === 'string' ? content : content.filter(part => part.type === 'text').map(part => part.text).join('\n');
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'skillslab-director-'));
    try {
      const workspace = {};
      for (const name of ['home', 'cwd', 'tmp']) {
        workspace[name] = path.join(root, name);
        await fs.mkdir(workspace[name], { mode: 0o700 });
      }
      const outputSchema = path.join(root, 'decision.json');
      await fs.writeFile(outputSchema, JSON.stringify(schema));
      let streamed = false;
      const onText = delta => {
        streamed = true;
        onProgress?.({ type: 'text', delta });
      };
      const result = await withCodexProvider(provider, async ({ token, url }) => {
        const { stdout } = await runCodex(bin, {
          model: provider.model, url, token, workspace, signal, timeout, outputSchema, effort,
          prompt,
        }).catch(err => {
          signal?.throwIfAborted();
          if (err.killed) throw Error('Codex 导演响应超时，请精简需求后重试。');
          const status = err.stdout?.match(/(?:status |HTTP )(\d{3})/i)?.[1];
          throw Error(`Codex 导演执行失败${status ? ' (HTTP ' + status + ')' : ''}，请检查模型、账户和网关设置。`);
        });
        signal?.throwIfAborted();
        const events = stdout.trim().split(/\r?\n/).map(line => JSON.parse(line));
        const answer = events.findLast(e => e.type === 'item.completed' && e.item?.type === 'agent_message')?.item.text;
        if (!answer || !events.some(e => e.type === 'turn.completed')) throw Error('Codex 导演未完成本轮决策。');
        return answer;
      }, signal, { system, history, images, effort, onText, fetchImpl: net?.fetch?.bind(net) });
      const decision = parseJsonReply({ content: [{ type: 'text', text: result }] });
      if (!validate(decision)) throw Error(`Codex 导演返回的数据格式有误：${validator.errorsText(validate.errors)}`);
      if (!streamed) onText(result);
      return decision;
    } finally {
      await fs.rm(root, { recursive: true, force: true, maxRetries: 5 });
    }
  };
}
