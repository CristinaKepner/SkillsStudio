// One clip, one service and one explicit decision. No credentials or raw
// service replies are copied into the program, dialogs, or error diagnostics.
import { makeClient, PROVIDERS } from './llm.mjs';
import { refineWhitebox } from './whitebox-vision.mjs';
import { checkProgram } from './whitebox.mjs';

const names = { gateway: 'Gateway', anthropic: 'Anthropic', openai: 'OpenAI-compatible', gemini: 'Gemini' };
const reasons = {
  limit: ['超出 12 镜或 120 秒上限', 'Limit exceeded (12 shots or 120 seconds)'],
  config: ['视觉配置不可用，请检查设置 → 模型与账户', 'Vision unavailable. Check Settings → Models & accounts'],
  declined: ['未授权发送画面', 'Frames not shared'],
  failed: ['视觉细化失败，请检查模型是否支持图片及服务额度', 'Vision failed. Check image support and service quota'],
  empty: ['视觉模型未提供可用的新对象', 'No usable new objects from vision'],
};

export function visionReason(reason, en, httpStatus) {
  const detail = reasons[reason][en ? 1 : 0];
  if (!httpStatus) return detail;
  const issue = httpStatus === 401 || httpStatus === 403
    ? (en ? 'Check the service key and model access' : '请检查服务 Key 和模型权限')
    : httpStatus === 429 ? (en ? 'Check rate limits and quota' : '请检查请求频率和剩余额度') : detail;
  return 'HTTP ' + httpStatus + ' · ' + issue;
}

export function desktopVisionConfig(settings) {
  const provider = settings.get('provider');
  const mode = settings.get('accountMode');
  // A newly selected account tile may still have the previous provider saved.
  if (mode && mode !== (provider === 'gateway' ? 'gateway' : 'apikey')) return null;
  return {
    provider, baseURL: settings.get('baseURL') || (provider === 'gateway' ? settings.get('mediaBaseURL') : ''),
    model: settings.get('visionModel') || settings.get('model') || PROVIDERS[provider]?.model,
    authMode: settings.get('authMode'), apiKey: settings.apiKey({ vision: true }),
  };
}

function resolveConfig(config) {
  if (!config || !Object.hasOwn(names, config.provider)) return null;
  const { provider, authMode } = config;
  if (typeof config.apiKey !== 'string' || typeof config.model !== 'string' ||
      (config.baseURL != null && typeof config.baseURL !== 'string')) return null;
  const apiKey = config.apiKey.trim();
  const model = config.model.trim();
  if (!apiKey || /\s/.test(apiKey) || !model || model === apiKey || model.length > 200 || /[\p{C}]/u.test(model)) return null;
  const base = config.baseURL?.trim() || PROVIDERS[provider].base || (provider === 'anthropic' ? 'https://api.anthropic.com' : '');
  const url = URL.parse(base);
  if (!url || url.username || url.password || url.search || url.hash) return null;
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(loopback && url.protocol === 'http:')) return null;
  let baseURL = url.href.replace(/\/+$/, '');
  if (provider === 'gemini') baseURL = baseURL.replace(/\/v1beta$/, '');
  return { provider, model, apiKey, authMode, baseURL };
}

function visionClient(config, send) {
  const { provider, apiKey, authMode, baseURL } = config;
  return makeClient({ ...config, privateRequest: true, fetchImpl: (url, init) => {
    const target = new URL(url);
    if (target.origin !== new URL(baseURL).origin || init.method !== 'POST') throw new Error('Invalid vision destination');
    // Drop ambient SDK headers (including ANTHROPIC_CUSTOM_HEADERS), browser
    // cookies and redirects. A 307 could otherwise forward both JPEGs and key.
    const headers = { 'content-type': 'application/json' };
    if (provider === 'anthropic') headers['anthropic-version'] = '2023-06-01';
    if (provider === 'gemini') headers['x-goog-api-key'] = apiKey;
    else if (provider === 'anthropic' && authMode !== 'bearer') headers['x-api-key'] = apiKey;
    else headers.authorization = 'Bearer ' + apiKey;
    return send(url, { ...init, headers, credentials: 'omit', redirect: 'error' });
  } });
}

export function visionDialog({ provider, model, origin, shots }, en) {
  const service = names[provider] + ' · ' + origin;
  return {
    type: 'question', defaultId: 0, cancelId: 0,
    buttons: en ? ['Keep local draft', 'Send frames and refine'] : ['使用本地草稿', '发送画面并细化'],
    message: en ? 'Refine the environment and props in this clip with ' + model + '?' : '用 ' + model + ' 细化本片的空间和道具？',
    detail: service + '\n' + (en
      ? 'Sampled frames may contain people. This clip only. Send up to ' + shots * 3 + ' distinct sampled frames and anonymous timing and geometry, without the video file or audio. Including references and retries, at most 80 images across 6 requests. Charges may apply.'
      : '本次仅授权本片，抽帧画面可能包含人物。仅发送最多 ' + shots * 3 + ' 张不同的抽样画面及匿名时间和几何信息，不发送原片或音频。含参考帧复用和重试，最多 80 张次、6 次请求，可能计费。'),
  };
}

export async function runVision(program, { file, ffmpeg, signal, onProgress, config, authorize, send = fetch, preserveProgram }) {
  const shots = program.scenes.reduce((n, scene) => n + scene.shots.length, 0);
  let httpStatus;
  const local = reason => ({ ...program, provenance: { ...program.provenance,
    visionStatus: { status: 'local', reason, ...(httpStatus && { httpStatus }) },
  } });
  signal?.throwIfAborted();
  if (shots > 12 || program.duration > 120) return local('limit');
  const route = resolveConfig(config);
  if (!route) return local('config');
  const { provider, model, baseURL } = route;
  const approved = await authorize({ provider, model, origin: new URL(baseURL).origin, shots });
  signal?.throwIfAborted();
  if (approved !== true) return local('declined');
  try {
    const client = visionClient(route, async (url, init) => {
      const response = await send(url, init);
      // Save only an HTTP code, never the body (which may echo user data).
      httpStatus = response.status >= 400 && response.status <= 599 ? response.status : undefined;
      return response;
    });
    const result = checkProgram(await refineWhitebox(program, {
      file, ffmpeg, signal, onProgress, model, client, preserveProgram,
    }));
    const existing = new Set(program.scenes.flatMap(s => s.objects.map(o => o.id)));
    const added = result.scenes.reduce((n, s) => n + s.objects.filter(o => o.source === 'vision' && !existing.has(o.id)).length, 0);
    if (!added && !result.provenance.vision.regrouped) return local('empty');
    result.provenance.visionStatus = { status: 'enhanced', provider, model, added,
      shots, enhancedShots: result.provenance.vision.enhancedShots };
    return result;
  } catch {
    signal?.throwIfAborted();
    return local('failed');
  }
}
