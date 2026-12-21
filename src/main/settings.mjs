// App settings. Non-secret values live in settings.json; the API key is encrypted with the
// OS keychain through Electron safeStorage and never sent to the renderer.

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { app, safeStorage } from 'electron';
import { PROVIDERS } from './llm.mjs';
import { DEFAULT_ALLOWED_HOSTS } from './scout/policy.mjs';

const DEFAULTS = {
  // Which API the language model calls go to: gateway | anthropic | openai | gemini.
  provider: 'anthropic',
  baseURL: '',
  authMode: 'x-api-key',
  model: 'claude-opus-5-5',
  visionModel: '', // Empty follows the chat model on the same account.
  scoutEffort: 'medium',
  analysisEffort: 'high',
  language: 'Chinese',
  uiLanguage: 'zh',
  maxCandidates: 6,
  maxTurns: 40,
  maxFrames: 24,
  autoReverse: true,
  devMode: false,
  screenEnabled: true,
  screenBaseURL: '',
  screenModel: 'gemini-3.8-flash',
  screenWindow: 8,
  screenStride: 4,
  screenTopK: 3,
  extraHosts: [],
  workspace: '',
  skillsInstallDir: path.join(os.homedir(), '.claude', 'skills'),
  registryUrls: ['https://raw.githubusercontent.com/CristinaKepner/SkillsStudio/main/resources/catalog.json'],
  ffmpegPath: '',
  ytdlpPath: '',
  // Lab: image / video / sound generation through a MossHub-style gateway.
  mediaBaseURL: '', // e.g. the MossHub gateway's /v1 address
  imageModel: 'gpt-image-2.5-sunburst',
  videoModel: 'doubao-seedance-2-5-260628',
  videoResolution: '1080p',
  listenModel: 'gemini-3.8-flash', // checks generated sound (dialogue, SFX, BGM) by listening
  labBudget: 80, // a soft limit shown in the Lab, in the user's currency
  priceImage: 0, // optional unit prices for the Lab's estimates; 0 = show counts only
  priceVideoSecond: 0,
  previewBaseURL: '', // where full previews (stills, clips) are fetched from; layout <base>/previews/<id>.jpg
  webSearch: true, // the Lab's director may search the web through the model service
  searchModel: '', // empty: the chat model; on a gateway, whichever GPT or Claude model a key can reach
  onboarded: false, // first-run key setup finished (or skipped)
  // How the director thinks: gateway (MossHub) | apikey | agent (the user's own agent over the local connection).
  accountMode: '',
  agentBridge: false, // the local agent connection (MCP on 127.0.0.1) is on
  agentPort: 47821,
  saveTraces: false, // keep full conversation traces (model requests, raw replies, thinking) on this machine
  // Updates: '' follows the build (betas on beta, releases on stable).
  updateChannel: '',
  autoCheckUpdates: true,
  skippedVersion: '',
  lastUpdateCheck: '',
};

// Bind the saved main key to the endpoint that was selected when it was
// saved. Keep its file and encryption format compatible with older releases.
function keyService({ provider, baseURL, mediaBaseURL }) {
  const base = baseURL || PROVIDERS[provider]?.base || (provider === 'gateway' ? mediaBaseURL : 'https://api.anthropic.com');
  return crypto.createHash('sha256').update(provider + '\n' + String(base).trim().replace(/\/+$/, '')).digest('hex');
}

export class Settings {
  constructor() {
    this.dir = app.getPath('userData');
    this.file = path.join(this.dir, 'settings.json');
    this.secretFile = path.join(this.dir, 'api-key.bin');
    this.screenSecretFile = path.join(this.dir, 'screen-key.bin');
    this.mediaSecretFile = path.join(this.dir, 'media-key.bin');
    this.agentSecretFile = path.join(this.dir, 'agent-token.bin');
    this.values = { ...DEFAULTS };
    try {
      Object.assign(this.values, JSON.parse(fs.readFileSync(this.file, 'utf8')));
    } catch {}
    if (!this.values.workspace) this.values.workspace = path.join(this.dir, 'workspace');
    // Older installations have a single key and no binding yet.
    this.keyService = this.values._keyService || keyService(this.values);
    delete this.values._keyService;
    // Test/CI overrides, never persisted.
    if (process.env.SKILLSLAB_BASE_URL) this.values.baseURL = process.env.SKILLSLAB_BASE_URL;
    if (process.env.SKILLSLAB_WORKSPACE) this.values.workspace = process.env.SKILLSLAB_WORKSPACE;
    if (process.env.SKILLSLAB_SCREEN_BASE_URL) this.values.screenBaseURL = process.env.SKILLSLAB_SCREEN_BASE_URL;
  }

  get(k) {
    return this.values[k];
  }

  public() {
    return { ...this.values, hasApiKey: this.hasApiKey(), keySource: this.keySource(), hasScreenKey: !!this.screenKey(), mediaKeyCount: this.mediaKeys().length, mediaKeyShared: !this.readSecret(this.mediaSecretFile) && this.mediaKeys().length > 0 };
  }

  set(patch) {
    const previous = keyService(this.values);
    const allowed = Object.keys(DEFAULTS);
    for (const [k, v] of Object.entries(patch || {})) {
      if (!allowed.includes(k)) continue;
      this.values[k] = v;
    }
    this.values.maxCandidates = clampInt(this.values.maxCandidates, 1, 30, 6);
    this.values.maxTurns = clampInt(this.values.maxTurns, 5, 120, 40);
    this.values.maxFrames = clampInt(this.values.maxFrames, 6, 40, 24);
    this.values.screenWindow = clampInt(this.values.screenWindow, 3, 30, 8);
    this.values.screenStride = clampInt(this.values.screenStride, 1, this.values.screenWindow, 4);
    this.values.screenTopK = clampInt(this.values.screenTopK, 1, 6, 3);
    this.values.screenBaseURL = String(this.values.screenBaseURL || '').trim();
    if (!['gateway', 'anthropic', 'openai', 'gemini'].includes(this.values.provider)) this.values.provider = 'anthropic';
    this.values.mediaBaseURL = String(this.values.mediaBaseURL || '').trim();
    if (previous !== keyService(this.values) && !Object.hasOwn(patch, 'visionModel')) this.values.visionModel = '';
    this.values.visionModel = String(this.values.visionModel || '').trim();
    this.values.labBudget = clampInt(this.values.labBudget, 0, 100000, 80);
    this.values.priceImage = Math.max(0, Number(this.values.priceImage) || 0);
    this.values.priceVideoSecond = Math.max(0, Number(this.values.priceVideoSecond) || 0);
    if (!['', 'beta', 'stable'].includes(this.values.updateChannel)) this.values.updateChannel = '';
    this.values.autoCheckUpdates = this.values.autoCheckUpdates !== false;
    this.values.skippedVersion = String(this.values.skippedVersion || '').slice(0, 40);
    this.values.lastUpdateCheck = String(this.values.lastUpdateCheck || '').slice(0, 40);
    this.values.extraHosts = (this.values.extraHosts || []).map((h) => String(h).trim().toLowerCase()).filter((h) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(h));
    this.persist();
    return this.public();
  }

  persist() {
    fs.mkdirSync(this.dir, { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify({ ...this.values, _keyService: this.keyService }, null, 2));
  }

  allowedHosts() {
    return [...DEFAULT_ALLOWED_HOSTS, ...(this.values.extraHosts || [])];
  }

  setApiKey(key) {
    this.writeSecret(this.secretFile, key);
    this.keyService = keyService(this.values);
    this.persist();
  }

  apiKey({ vision = false } = {}) {
    if (process.env.SKILLSLAB_API_KEY_FILE) {
      // CI may choose a service after launch, before opening its first clip.
      // Never reuse that override for a second service in the same session.
      if (vision) {
        this.visionFileService ??= keyService(this.values);
        if (this.visionFileService !== keyService(this.values)) return '';
      }
      try {
        return fs.readFileSync(process.env.SKILLSLAB_API_KEY_FILE, 'utf8').trim();
      } catch { return ''; }
    }
    if (fs.existsSync(this.secretFile)) {
      return this.keyService === keyService(this.values) ? this.readSecret(this.secretFile) : '';
    }
    // Never forward an ambient Anthropic credential to a custom host.
    if (keyService(this.values) === keyService(DEFAULTS)) return process.env.ANTHROPIC_API_KEY || '';
    return '';
  }

  writeSecret(file, key) {
    fs.mkdirSync(this.dir, { recursive: true });
    if (!key) return fs.rmSync(file, { force: true });
    const data = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(key) : Buffer.from('plain:' + key);
    fs.writeFileSync(file, data, { mode: 0o600 });
  }

  /** The local agent connection's token: made once, kept in the keychain, replaced on request. */
  agentToken() {
    let t = this.readSecret(this.agentSecretFile);
    if (!t) { t = crypto.randomBytes(24).toString('base64url'); this.writeSecret(this.agentSecretFile, t); }
    return t;
  }

  rotateAgentToken() {
    this.writeSecret(this.agentSecretFile, '');
    return this.agentToken();
  }

  readSecret(file) {
    try {
      const buf = fs.readFileSync(file);
      if (buf.subarray(0, 6).toString() === 'plain:') return buf.subarray(6).toString();
      return safeStorage.decryptString(buf);
    } catch {
      return '';
    }
  }

  setScreenKey(key) {
    this.writeSecret(this.screenSecretFile, key);
  }

  screenKey() {
    if (process.env.SKILLSLAB_SCREEN_KEY_FILE) {
      try {
        return fs.readFileSync(process.env.SKILLSLAB_SCREEN_KEY_FILE, 'utf8').trim();
      } catch {}
    }
    return this.readSecret(this.screenSecretFile);
  }

  setMediaKey(key) {
    this.writeSecret(this.mediaSecretFile, key);
  }

  /**
   * Media keys (one per line or comma separated; each may unlock different models). With none
   * set, a gateway main key doubles as the media key.
   */
  mediaKeys() {
    let raw = '';
    if (process.env.SKILLSLAB_MEDIA_KEY_FILES) {
      raw = process.env.SKILLSLAB_MEDIA_KEY_FILES.split(',').map((f) => { try { return fs.readFileSync(f.trim(), 'utf8').trim(); } catch { return ''; } }).join('\n');
    } else raw = this.readSecret(this.mediaSecretFile);
    const keys = raw.split(/[\s,;，；]+/).map((k) => k.trim()).filter(Boolean);
    if (!keys.length && this.values.provider === 'gateway' && this.apiKey()) keys.push(this.apiKey());
    return [...new Set(keys)];
  }

  /** The screening endpoint, or null when it is off or not set up. */
  screenConfig() {
    const v = this.values;
    const key = this.screenKey();
    if (!v.screenEnabled || !v.screenBaseURL || !key) return null;
    return { baseURL: v.screenBaseURL, key, model: v.screenModel || 'gemini-3.8-flash', window: v.screenWindow, stride: v.screenStride, topK: v.screenTopK };
  }

  hasApiKey() {
    return !!this.apiKey();
  }

  keySource() {
    if (process.env.SKILLSLAB_API_KEY_FILE) return 'env-file';
    if (!this.hasApiKey()) return 'none';
    if (fs.existsSync(this.secretFile)) return 'keychain';
    if (process.env.ANTHROPIC_API_KEY) return 'env';
    return 'none';
  }
}

function clampInt(v, lo, hi, d) {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d;
}
