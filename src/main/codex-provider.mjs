import fs from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { PROVIDERS } from './llm.mjs';

const repoEnv = new URL('../../.env', import.meta.url);

function fromEnv(env) {
  if (env.OPENAI_API_KEY || env.OPENAI_BASE_URL || env.OPENAI_MODEL) {
    return { provider: 'openai', baseURL: env.OPENAI_BASE_URL, apiKey: env.OPENAI_API_KEY, model: env.OPENAI_MODEL, protocol: 'responses' };
  }
  if (env.ANTHROPIC_AUTH_TOKEN && !env.ANTHROPIC_BASE_URL) throw Error('ANTHROPIC_AUTH_TOKEN 需要 ANTHROPIC_BASE_URL。');
  return { provider: 'anthropic', baseURL: env.ANTHROPIC_BASE_URL, model: env.ANTHROPIC_MODEL,
    apiKey: env.ANTHROPIC_AUTH_TOKEN || env.ANTHROPIC_API_KEY, authMode: env.ANTHROPIC_AUTH_TOKEN ? 'bearer' : 'x-api-key' };
}

// Choose a complete configuration before reading any of its fields. In particular a key
// from the system keychain must never be sent to a URL from a different .env file.
export async function code2AnythingProvider(settings, env = process.env, file = repoEnv) {
  const override = env.SKILLSSTUDIO_MOTION_ENV_FILE;
  const apiKey = !override && settings?.apiKey?.();
  let config;
  if (apiKey) {
    config = appConfig(settings, apiKey);
    config.model = String(settings.get('code2AnythingModel') || '').trim() || config.model;
  } else {
    const text = await fs.readFile(override || file, 'utf8').catch(e => {
      if (override || e.code !== 'ENOENT') throw e;
      return '';
    });
    const local = parseEnv(text);
    config = fromEnv(override || Object.keys(local).some(k => /^(ANTHROPIC|OPENAI)_/.test(k)) ? local : env);
  }
  return providerConfig(config);
}

function appConfig(settings, apiKey) {
  const provider = settings.get('provider') || 'anthropic';
  return { provider, apiKey, model: settings.get('model'), authMode: settings.get('authMode'),
    baseURL: settings.get('baseURL') || (provider === 'gateway' ? settings.get('mediaBaseURL') : '') };
}

// Director conversations use the selected account, never a private animation override.
export function directorProvider(settings) {
  const apiKey = settings.apiKey();
  if (!apiKey) throw Error('请在模型与账户设置导演使用的 API Key。');
  return providerConfig(appConfig(settings, apiKey), '导演');
}

function providerConfig(config, purpose = 'Code2Anything') {
  const { provider, authMode } = config;
  if (!config.apiKey || !Object.hasOwn(PROVIDERS, provider)) throw Error('请在模型与账户设置 API Key，或配置独立的 Code2Anything API。');
  if (config.baseURL && !config.model) throw Error(`请指定${purpose}网关使用的模型。`);
  let url;
  try { url = new URL(config.baseURL || PROVIDERS[provider].base || (provider === 'anthropic' ? 'https://api.anthropic.com' : '')); }
  catch { throw Error(`${purpose} API 地址无效。`); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw Error(`${purpose} API 只接受 HTTP(S) 地址及路径。`);
  const baseURL = url.href.replace(/\/+$/, '');
  const model = config.model || PROVIDERS[provider].model;
  const protocol = config.protocol || (provider === 'anthropic' ? 'messages' : provider === 'openai' && url.hostname === 'api.openai.com' ? 'responses' : 'chat');
  const headers = provider === 'anthropic' && authMode !== 'bearer' ? { 'x-api-key': config.apiKey } : { authorization: `Bearer ${config.apiKey}` };
  if (provider === 'anthropic') headers['anthropic-version'] = '2023-06-01';
  // Gemini exposes function calling on its OpenAI-compatible endpoint.
  const endpoint = protocol === 'messages' ? `${baseURL.replace(/\/v1$/, '')}/v1/messages`
    : protocol === 'responses' ? `${baseURL}/responses`
    : provider === 'gemini' ? `${baseURL}/v1beta/openai/chat/completions` : `${baseURL}/chat/completions`;
  return { provider, model, protocol, endpoint, headers };
}
