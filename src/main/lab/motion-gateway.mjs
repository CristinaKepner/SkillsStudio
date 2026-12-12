import fs from 'node:fs/promises';
import { parseEnv } from 'node:util';

const repoEnv = new URL('../../../.env', import.meta.url);
const settingsPath = '/home/node/.claude/skillsstudio-runtime.json';
const launch = `set -eu; umask 077; f=$(mktemp /home/node/.claude/.runtime.XXXXXX); printf '%s' "$SKILLSSTUDIO_MOTION_SETTINGS" > "$f"; mv -fT "$f" ${settingsPath}; exec claude --settings ${settingsPath} "$@"`;

export async function motionAuthorConfig(env = process.env, file = env.SKILLSSTUDIO_MOTION_ENV_FILE || repoEnv) {
  const text = await fs.readFile(file, 'utf8').catch(e => {
    if (e.code !== 'ENOENT' || env.SKILLSSTUDIO_MOTION_ENV_FILE) throw e;
    return '';
  });
  const local = parseEnv(text);
  // Never pair a URL from one configuration with a secret from another.
  const config = Object.keys(local).some(k => /^ANTHROPIC_/.test(k)) ? local : env;
  const gateway = config.ANTHROPIC_BASE_URL;
  // A gateway token or an API key only: a third-party app may not run on a Claude.ai subscription login.
  const key = (gateway ? ['ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_API_KEY'] : ['ANTHROPIC_API_KEY']).find(k => config[k]);
  if (!key || (config.ANTHROPIC_AUTH_TOKEN && !gateway)) throw Error('请在 .env 配齐 ANTHROPIC_BASE_URL、ANTHROPIC_AUTH_TOKEN 和 ANTHROPIC_MODEL，或设置 ANTHROPIC_API_KEY。');
  const settings = {};
  const flags = [];
  if (gateway) {
    let url;
    try { url = new URL(gateway); } catch { throw Error('ANTHROPIC_BASE_URL 不是有效的网关地址。'); }
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw Error('网关地址只可包含 HTTP(S) 地址及路径。');
    if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
      url.hostname = 'host.docker.internal';
      flags.push('--add-host=host.docker.internal:host-gateway');
    }
    if (!config.ANTHROPIC_MODEL) throw Error('请在 .env 设置 ANTHROPIC_MODEL，使用网关实际提供的模型。');
    settings.env = { ANTHROPIC_BASE_URL: url.toString().replace(/\/$/, '') };
    for (const k of ['ANTHROPIC_DEFAULT_HAIKU_MODEL', 'ANTHROPIC_DEFAULT_SONNET_MODEL', 'ANTHROPIC_DEFAULT_OPUS_MODEL']) if (config[k]) settings.env[k] = config[k];
  }
  if (config.ANTHROPIC_MODEL) settings.model = config.ANTHROPIC_MODEL;
  return { flags: [...flags, '-e', key, '-e', 'SKILLSSTUDIO_MOTION_SETTINGS'], env: { [key]: config[key], SKILLSSTUDIO_MOTION_SETTINGS: JSON.stringify(settings) }, command: ['sh', '-c', launch, 'motion-author'] };
}
