import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { motionAuthorConfig } from '../../src/main/lab/motion-gateway.mjs';

import { motionSkillInvocation } from '../../src/main/lab/motion-skills.mjs';

const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'motion-gateway-'));
try {
  const file = path.join(dir, '.env');
  await fs.writeFile(file, 'ANTHROPIC_BASE_URL=http://127.0.0.2:19873\nANTHROPIC_AUTH_TOKEN=fixture-gateway-token\nANTHROPIC_MODEL=motion-test-model\n');
  const config = await motionAuthorConfig({}, file);
  const bundle = { names: ['orbit'], files: { 'orbit/SKILL.md': `---
name: orbit
description: Learn the orbit rule
---
ORBIT_BODY_MARKER_419` } };
  const job = motionSkillInvocation(bundle, config.command, 'TASK');
  const script = await fs.readFile(new URL('./session-smoke.cjs', import.meta.url));
  execFileSync('docker', ['run', '--rm', '-i', '--network=none', '--user', 'node', '--cap-drop=ALL', '--security-opt=no-new-privileges', ...config.flags, '-e', 'SSLAB_TEST_JOB', 'skillsstudio-motion:1', 'node', '-', ...job.command], { input: script, env: { ...process.env, ...config.env, SSLAB_TEST_JOB: job.input }, stdio: ['pipe', 'inherit', 'inherit'], timeout: 150000 });
} finally { await fs.rm(dir, { recursive: true, force: true }); }
