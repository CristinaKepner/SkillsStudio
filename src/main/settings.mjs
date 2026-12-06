// App settings. Non-secret values live in settings.json; the API key is encrypted with the
// OS keychain through Electron safeStorage and never sent to the renderer.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { app, safeStorage } from 'electron';
import { DEFAULT_ALLOWED_HOSTS } from './scout/policy.mjs';

const DEFAULTS = {
  baseURL: '',
  authMode: 'x-api-key',
  model: 'claude-opus-5-5',
  scoutEffort: 'medium',
  analysisEffort: 'high',
  language: 'Chinese',
  uiLanguage: 'zh',
  maxCandidates: 6,
  maxTurns: 40,
  maxFrames: 24,
  autoReverse: true,
  devMode: false,
  extraHosts: [],
  workspace: '',
  skillsInstallDir: path.join(os.homedir(), '.claude', 'skills'),
  registryUrls: ['https://raw.githubusercontent.com/jjjzzzjjj/skillslab-studio/main/resources/catalog.json'],
  ffmpegPath: '',
  ytdlpPath: '',
};

export class Settings {
  constructor() {
    this.dir = app.getPath('userData');
    this.file = path.join(this.dir, 'settings.json');
    this.secretFile = path.join(this.dir, 'api-key.bin');
    this.values = { ...DEFAULTS };
    try {
      Object.assign(this.values, JSON.parse(fs.readFileSync(this.file, 'utf8')));
    } catch {}
    if (!this.values.workspace) this.values.workspace = path.join(this.dir, 'workspace');
    // Test/CI overrides, never persisted.
    if (process.env.SKILLSLAB_BASE_URL) this.values.baseURL = process.env.SKILLSLAB_BASE_URL;
    if (process.env.SKILLSLAB_WORKSPACE) this.values.workspace = process.env.SKILLSLAB_WORKSPACE;
  }

  get(k) {
    return this.values[k];
  }

  public() {
    return { ...this.values, hasApiKey: this.hasApiKey(), keySource: this.keySource() };
  }

  set(patch) {
    const allowed = Object.keys(DEFAULTS);
    for (const [k, v] of Object.entries(patch || {})) {
      if (!allowed.includes(k)) continue;
      this.values[k] = v;
    }
    this.values.maxCandidates = clampInt(this.values.maxCandidates, 1, 30, 6);
    this.values.maxTurns = clampInt(this.values.maxTurns, 5, 120, 40);
    this.values.maxFrames = clampInt(this.values.maxFrames, 6, 40, 24);
    this.values.extraHosts = (this.values.extraHosts || []).map((h) => String(h).trim().toLowerCase()).filter((h) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(h));
    fs.mkdirSync(this.dir, { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(this.values, null, 2));
    return this.public();
  }

  allowedHosts() {
    return [...DEFAULT_ALLOWED_HOSTS, ...(this.values.extraHosts || [])];
  }

  setApiKey(key) {
    fs.mkdirSync(this.dir, { recursive: true });
    if (!key) {
      fs.rmSync(this.secretFile, { force: true });
      return;
    }
    if (safeStorage.isEncryptionAvailable()) {
      fs.writeFileSync(this.secretFile, safeStorage.encryptString(key), { mode: 0o600 });
    } else {
      fs.writeFileSync(this.secretFile, Buffer.from('plain:' + key), { mode: 0o600 });
    }
  }

  apiKey() {
    if (process.env.SKILLSLAB_API_KEY_FILE) {
      try {
        return fs.readFileSync(process.env.SKILLSLAB_API_KEY_FILE, 'utf8').trim();
      } catch {}
    }
    try {
      const buf = fs.readFileSync(this.secretFile);
      if (buf.subarray(0, 6).toString() === 'plain:') return buf.subarray(6).toString();
      return safeStorage.decryptString(buf);
    } catch {
      return process.env.ANTHROPIC_API_KEY || '';
    }
  }

  hasApiKey() {
    return !!this.apiKey();
  }

  keySource() {
    if (process.env.SKILLSLAB_API_KEY_FILE) return 'env-file';
    if (fs.existsSync(this.secretFile)) return 'keychain';
    if (process.env.ANTHROPIC_API_KEY) return 'env';
    return 'none';
  }
}

function clampInt(v, lo, hi, d) {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d;
}
