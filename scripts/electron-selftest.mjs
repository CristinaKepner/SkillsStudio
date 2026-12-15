import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import electron from 'electron';

const env = { ...process.env, SKILLSLAB_SELFTEST: fileURLToPath(new URL('../tests/electron-selftest.mjs', import.meta.url)) };
delete env.ELECTRON_RUN_AS_NODE;
const result = spawnSync(electron, ['.'], { stdio: 'inherit', env });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
