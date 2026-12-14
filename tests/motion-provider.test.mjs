import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { motionProvider } from '../src/main/lab/motion-provider.mjs';

const settings = values => ({ get: k => values[k], apiKey: () => 'app-secret' });

test('animation uses the selected provider, API key, endpoint and model as a unit', async () => {
  const app = settings({ provider: 'gateway', mediaBaseURL: 'http://localhost:5000/v1/', model: 'selected-model' });
  assert.deepEqual(await motionProvider(app, { ANTHROPIC_BASE_URL: 'https://unrelated.invalid' }), {
    provider: 'gateway', model: 'selected-model', protocol: 'chat', endpoint: 'http://localhost:5000/v1/chat/completions', headers: { authorization: 'Bearer app-secret' },
  });
  const provider = await motionProvider(settings({ provider: 'openai', model: 'my-model' }));
  assert.equal(provider.endpoint, 'https://api.openai.com/v1/responses');
  assert.equal(provider.model, 'my-model');
  const anthropic = await motionProvider(settings({ provider: 'anthropic', model: 'my-model', baseURL: 'https://example.org/prefix/v1' }));
  assert.equal(anthropic.endpoint, 'https://example.org/prefix/v1/messages');
  assert.equal(anthropic.headers['x-api-key'], 'app-secret');
});

test('the existing private animation gateway keeps its host URL and cannot borrow another key', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'motion-api-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const file = path.join(root, '.env');
  const env = { SKILLSSTUDIO_MOTION_ENV_FILE: file, OPENAI_API_KEY: 'unrelated' };
  await fs.writeFile(file, 'ANTHROPIC_BASE_URL=http://127.0.0.1:3210\nANTHROPIC_AUTH_TOKEN=private\nANTHROPIC_MODEL=animation\n');
  const app = settings({ provider: 'gateway', model: 'other', baseURL: 'https://other.invalid' });
  const cfg = await motionProvider(app, env);
  assert.deepEqual(cfg, await motionProvider(null, {}, file));
  assert.equal(cfg.endpoint, 'http://127.0.0.1:3210/v1/messages');
  assert.equal(cfg.model, 'animation');
  assert.equal(cfg.headers.authorization, 'Bearer private');
  await fs.writeFile(file, 'ANTHROPIC_BASE_URL=https://other.invalid\n');
  await assert.rejects(motionProvider(app, env), /API Key/);
  await fs.writeFile(file, 'CLAUDE_CODE_OAUTH_TOKEN=not-api-auth\n');
  await assert.rejects(motionProvider(app, env), /API Key/);
  await fs.writeFile(file, 'OPENAI_API_KEY=codex-key\nOPENAI_BASE_URL=https://proxy.invalid/v1\nOPENAI_MODEL=custom\n');
  const direct = await motionProvider(app, env);
  assert.equal(direct.endpoint, 'https://proxy.invalid/v1/responses');
  assert.equal(direct.headers.authorization, 'Bearer codex-key');
});
