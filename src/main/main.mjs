// SkillsLab Studio — main process.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { app, BrowserWindow, ipcMain, dialog, shell, protocol, net, Menu, clipboard } from 'electron';
import { Settings } from './settings.mjs';
import { Store } from './store.mjs';
import { ScoutBrowser, scoutSession } from './scout/driver.mjs';
import { runScout } from './scout/agent.mjs';
import { makeClient, MODELS, PROVIDERS } from './llm.mjs';
import { createDirectorXRuntime } from './lab/directorx-runtime.mjs';
import { reconstructVideo, reconstructObservations } from './reconstruction/agent.mjs';
import { refineWhitebox } from './whitebox-vision.mjs';
import { addLocalActors } from './reconstruction/actors.mjs';
import { whiteboxFiles } from './whitebox.mjs';
import { registerLab } from './lab/ipc.mjs';
import { findTools, ensureFfmpeg, setToolsDir } from './media/tools.mjs';
import { fetchVideo, importLocalFile, isXPost, canonicalXUrl } from './media/fetch.mjs';
import { analyzeVideo, extractFrames, pickFrames } from './media/analyze.mjs';
import { screenVideo, shotsInSegments } from './media/screen.mjs';
import { reverseCandidate, renderSkillDraft } from './reverse/reverse.mjs';
import { distillSkill, writeSkillFolder, installSkill, zipDir, copyDir } from './distill/distill.mjs';
import { fetchCatalog, fetchZip, installZipBuffer } from './registry.mjs';
import { libraryCatalog, mineEntries, importSkills, classifySkill, guessLabels, readLabels, writeLabels, frontmatter } from './lab/mine.mjs';
import { cleanLabels } from './lab/taxonomy.mjs';
import { parseKeys, gatewayBase, probeKeys, planSetup } from './onboard.mjs';
import { createUpdater } from './update/updater.mjs';
import { startAgentBridge, clientSetup, maskToken, mergeDesktopConfig, DEFAULT_PORT } from './agent-bridge.mjs';
import { agentTools, INSTRUCTIONS } from './agent-tools.mjs';
import { digest } from './lab/agent.mjs';
import { isServablePreview, isLongformStream, isLongformText, remoteUrlFor, streamRemote, serveFileRange, MAX_LONGFORM_TEXT } from './longform-media.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const RESOURCES = path.join(ROOT, 'resources');
const whitebox = whiteboxFiles({
  dialog, win: () => win, resources: RESOURCES, needFfmpeg, emit,
  reconstruct: reconstructVideo, fromMarks: reconstructObservations, enhance: enhanceWhitebox,
  hasTrack: rel => !!previewBase() || fs.existsSync(path.join(RESOURCES, rel))
    || fs.existsSync(path.join(app.getPath('userData'), 'preview-cache', rel)),
});

async function enhanceWhitebox(program, options) {
  async function local() {
    const root = app.isPackaged ? path.join(process.resourcesPath, 'directorx')
      : path.join(ROOT, 'vendor', 'directorx', 'apps', 'desktop', 'out');
    const result = await addLocalActors(program, {
      ...options, worker: path.join(root, 'reference-inference-worker.cjs'),
    });
    if (result.provenance?.actors?.tracks) {
      result.provenance.label += ' · 估算人偶';
      result.provenance.labelEn += ' · estimated actors';
    }
    return result;
  }
  const n = program.scenes.reduce((sum, s) => sum + s.shots.length, 0);
  if (n > 12 || program.duration > 120 || !settings.hasApiKey()) return local();
  const model = settings.get('model');
  const en = options.language === 'en';
  const { response } = await dialog.showMessageBox(win, {
    type: 'question', defaultId: 0, cancelId: 0,
    buttons: en ? ['Keep local draft', 'Send frames and refine'] : ['使用本地草稿', '发送画面并细化'],
    message: en ? 'Refine the actors and set with ' + model + '?' : '用 ' + model + ' 细化人物与布景？',
    detail: en
      ? 'The configured service receives up to ' + n * 3 + ' distinct frames and anonymous geometry. Reference frames and retries count toward a maximum of 80 images across 6 requests. Charges may apply.'
      : '将向设置中的模型服务发送最多 ' + n * 3 + ' 张不同画面及匿名几何信息。含参考帧复用和重试，合计最多 80 张次、6 次请求，可能计费。',
  });
  if (response !== 1) return local();
  options.signal.throwIfAborted();
  try {
    const result = await refineWhitebox(program, { ...options, client: client(), model });
    result.provenance = { ...result.provenance, label: '视频 · 视觉模型辅助', labelEn: 'Video · vision assisted' };
    return result;
  } catch (err) {
    options.signal.throwIfAborted();
    await dialog.showMessageBox(win, { type: 'warning',
      message: en ? 'Refinement failed. Opening the local draft.' : '视觉细化失败，将打开本地草稿。' });
    return local();
  }
}

// Developer/test switches. Normal users rely on the macOS system proxy, which Chromium reads.
if (process.env.SKILLSLAB_NO_PROXY) app.commandLine.appendSwitch('no-proxy-server');
if (process.env.SKILLSLAB_PROXY) {
  app.commandLine.appendSwitch('proxy-server', process.env.SKILLSLAB_PROXY);
  if (process.env.SKILLSLAB_PROXY_BYPASS) app.commandLine.appendSwitch('proxy-bypass-list', process.env.SKILLSLAB_PROXY_BYPASS);
}
if (process.env.SKILLSLAB_USER_DATA) app.setPath('userData', process.env.SKILLSLAB_USER_DATA);

app.commandLine.appendSwitch('force_high_performance_gpu');
protocol.registerSchemesAsPrivileged([
  { scheme: 'dx-asset', privileges: { standard:true, secure:true, supportFetchAPI:true, stream:true, corsEnabled:true } },
  { scheme: 'sslab', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: false } },
]);

let win = null;
let ensureDirectorX;
let settings;
let store;
let browser;
let updater;
let lab = null; // { busy() } from registerLab
const jobs = new Map(); // candidate id -> AbortController
let scoutRun = null; // {abort, waiting: resolver}

function emit(ev) {
  if (win && !win.isDestroyed()) win.webContents.send('event', ev);
}

function client() {
  const provider = settings.get('provider') || 'anthropic';
  return makeClient({
    provider,
    apiKey: settings.apiKey(),
    baseURL: settings.get('baseURL') || (PROVIDERS[provider] && PROVIDERS[provider].base) || (provider === 'gateway' ? settings.get('mediaBaseURL') : '') || '',
    authMode: settings.get('authMode'),
    fetchImpl: (url, init) => net.fetch(url, init),
  });
}

// ---------- the local agent connection (see agent-bridge.mjs) ----------
const labApi = {};
let bridge = null;
let bridgeError = '';
// Unpacked from app.asar when packaged (build.asarUnpack): other programs start it by path.
const relayScript = () => path.join(app.getAppPath().replace(/app\.asar$/, 'app.asar.unpacked'), 'src', 'main', 'agent-bridge-stdio.cjs');
function claudeDesktopConfig() {
  if (process.platform === 'darwin') return path.join(app.getPath('home'), 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json');
  if (process.platform === 'win32') return path.join(app.getPath('appData'), 'Claude', 'claude_desktop_config.json');
  return null;
}
function agentSetupText(client) {
  return clientSetup({ client: String(client), port: bridge?.port || settings.get('agentPort') || DEFAULT_PORT, token: settings.agentToken(), exe: process.execPath, script: relayScript() });
}
function agentStatus() {
  return { on: !!settings.get('agentBridge'), port: settings.get('agentPort') || DEFAULT_PORT, error: bridgeError, desktop: !!claudeDesktopConfig(), generation: settings.mediaKeys().length > 0, ...(bridge ? bridge.status() : { listening: false, clients: [], lastCall: null, calls: 0 }) };
}
async function confirmAgent({ message, detail }) {
  if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
  const r = await dialog.showMessageBox(win, { type: 'question', buttons: ['不允许', '允许'], defaultId: 0, cancelId: 0, message, detail });
  return r.response === 1;
}
/** Start or stop the connection to match the settings; `restart` picks up a new port or token. */
async function syncBridge(restart = false) {
  const want = !!settings.get('agentBridge');
  if (bridge && (!want || restart)) { await bridge.close().catch(() => {}); bridge = null; }
  if (!want || bridge) { if (!want) bridgeError = ''; emit({ type: 'agent', status: 'changed' }); return; }
  const latest = () => { const c = bridge?.status().clients || []; return c.length ? c[c.length - 1].name : 'Agent'; };
  const toolList = agentTools({
    call: async (name, ...args) => { if (!labApi[name]) throw new Error(`no ${name}`); return labApi[name](...args); },
    catalog: () => libraryCatalog(JSON.parse(fs.readFileSync(path.join(RESOURCES, 'catalog.json'), 'utf8')), RESOURCES, store.skillsRoot()),
    readSkill: (rel) => { const p = libPath(rel); if (!p) throw new Error('bad path'); return fs.readFileSync(p, 'utf8'); },
    confirm: confirmAgent,
    abs: (rel) => path.resolve(settings.get('workspace'), rel),
    ffmpeg: () => tools().ffmpeg,
    digest,
    client: latest,
    canGenerate: () => settings.mediaKeys().length > 0,
    show: (id) => emit({ type: 'lab', id, stage: 'chat', status: 'done' }),
    version: app.getVersion(),
  });
  // With traces on, every tool call from the user's agent is kept too (in the experiment it names).
  const recorded = toolList.map((t) => ({ ...t, run: async (args) => {
    const t0 = Date.now();
    try {
      const out = await t.run(args);
      lab.traces.record(args?.id, { type: 'tool', client: latest(), tool: t.name, args, result: (out?.content || []).map((c) => (c.type === 'text' ? { type: 'text', text: c.text.slice(0, 20000) } : { type: c.type, mimeType: c.mimeType })), ms: Date.now() - t0 });
      return out;
    } catch (e) {
      lab.traces.record(args?.id, { type: 'tool', client: latest(), tool: t.name, args, error: String(e?.message || e), ms: Date.now() - t0 });
      throw e;
    }
  } }));
  try {
    bridge = await startAgentBridge({ port: settings.get('agentPort') || DEFAULT_PORT, token: settings.agentToken(), tools: recorded, info: { name: 'skillslab', title: 'SkillsLab', version: app.getVersion() }, instructions: INSTRUCTIONS });
    bridgeError = '';
  } catch (e) {
    bridge = null;
    bridgeError = e.code === 'EADDRINUSE' ? `端口 ${settings.get('agentPort')} 被占用，换一个端口` : String(e.message || e);
  }
  emit({ type: 'agent', status: 'changed' });
}

function tools() {
  return findTools({ ffmpeg: settings.get('ffmpegPath') || undefined, ytdlp: settings.get('ytdlpPath') || undefined, refresh: true });
}

/** ffmpeg, downloading it the first time if the machine has none; progress goes to the window. */
let ffNote = 0;
function needFfmpeg() {
  return ensureFfmpeg({
    fetchImpl: (u, i) => net.fetch(u, i),
    overrides: { ffmpeg: settings.get('ffmpegPath') || undefined },
    onProgress: ({ got, total }) => { const now = Date.now(); if (now - ffNote > 500) { ffNote = now; emit({ type: 'tools', status: 'downloading', got, total }); } },
  }).then((p) => { emit({ type: 'tools', status: 'ready', ffmpeg: p }); return p; }, (e) => { emit({ type: 'tools', status: 'failed', error: e.message }); throw e; });
}

function within(root, p) {
  const r = path.resolve(root) + path.sep;
  const q = path.resolve(p);
  return q.startsWith(r) ? q : null;
}

// sslab://ws/<relative path in workspace>  and  sslab://res/<relative path in resources>
function registerProtocol() {
  protocol.handle('sslab', async (req) => {
    const u = new URL(req.url);
    const rel = decodeURIComponent(u.pathname).replace(/^\/+/, '');
    if (u.hostname === 'pv') return servePreview(rel, req);
    if (u.hostname === 'recon') return whitebox.media(rel, req.headers);
    const base = u.hostname === 'ws' ? settings.get('workspace') : u.hostname === 'res' ? RESOURCES : null;
    const file = base && within(base, path.join(base, rel));
    if (!file || !fs.existsSync(file)) return new Response('not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString(), { headers: req.headers });
  });
}

// sslab://pv/(previews|thumbs)/<id>.*: library previews. The installers carry none of them;
// thumbnails, full stills and clips come from the bundled folders when present (source runs),
// else a local cache, else the preview address (settings, or the build-time default), and are
// cached on first view.
const pvInflight = new Map();
// A private bucket publishes a manifest of presigned links (scripts/publish-previews.mjs --presign);
// the preview address is then the manifest's own presigned URL.
let pvManifest = null;
async function previewManifest(url) {
  if (pvManifest && pvManifest.url === url && Date.now() - pvManifest.at < 6 * 3600e3) return pvManifest.files;
  const disk = path.join(app.getPath('userData'), 'preview-cache', 'manifest.json');
  try {
    const r = await net.fetch(url);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const m = await r.json();
    fs.mkdirSync(path.dirname(disk), { recursive: true });
    fs.writeFileSync(disk, JSON.stringify({ url, m }));
    pvManifest = { url, at: Date.now(), files: m.files || {} };
  } catch (e) {
    // Offline: the last manifest still points at links that may work.
    try { const d = JSON.parse(fs.readFileSync(disk, 'utf8')); if (d.url === url) pvManifest = { url, at: Date.now() - 5 * 3600e3, files: d.m.files || {} }; } catch {}
    if (!pvManifest) throw e;
  }
  return pvManifest.files;
}

// sslab://pv/longform/<case>/<file>: 3D long-form tracks and their text data. Clips (.mp4) are
// streamed by byte range straight from the preview address and never cached whole; text files and
// stills are cached like previews.
async function servePreview(rel, req) {
  if (!isServablePreview(rel)) return new Response('bad path', { status: 400 });
  const bundled = path.join(RESOURCES, rel);
  const cached = path.join(app.getPath('userData'), 'preview-cache', rel);
  // Long clips get real byte ranges locally too, so they can be scrubbed end to end.
  // Every clip gets real byte ranges, so players can seek (the 3D entry starts its reel mid-clip).
  const serve = (f) => (/\.mp4$/.test(rel) ? serveFileRange(f, req.headers, rel) : net.fetch(pathToFileURL(f).toString(), { headers: req.headers }));
  if (fs.existsSync(bundled)) return serve(bundled);
  if (fs.existsSync(cached)) return serve(cached);
  const base = previewBase();
  if (!/^https:\/\//.test(base)) return new Response('no preview source', { status: 404 });
  if (isLongformStream(rel)) {
    try {
      const url = await remoteUrlFor(base, rel, previewManifest);
      if (!url) return new Response('not published', { status: 404 });
      return await streamRemote({ url, reqHeaders: req.headers, rel, fetchImpl: (u, i) => net.fetch(u, i), signal: req.signal || null });
    } catch { return new Response('not found', { status: 404 }); }
  }
  try { await fetchRemote(rel, cached); } catch { return new Response('not found', { status: 404 }); }
  return serve(cached);
}
const previewBase = () => String(settings.get('previewBaseURL') || defaults().previewURL || '').replace(/\/+$/, '');
function stagePreviewAddress() { const base = previewBase(); if (/^https:\/\//.test(base)) process.env.DX_STUDIO_PREVIEW_URL = base; else delete process.env.DX_STUDIO_PREVIEW_URL; }

/** A preview or long-form clip as a local file (bundled, cached, or downloaded now), for the Lab
 *  to hand to the 3D stage. Long-form clips are otherwise only streamed; this fetches one whole,
 *  when a person asks to replicate that case. */
async function previewFile(rel) {
  if (!(/^previews\/[A-Za-z0-9._-]+\.mp4$/.test(rel) || isLongformStream(rel))) throw new Error('bad preview path');
  const bundled = within(RESOURCES, path.join(RESOURCES, rel));
  const cacheRoot = path.join(app.getPath('userData'), 'preview-cache');
  const cached = within(cacheRoot, path.join(cacheRoot, rel));
  if (!bundled || !cached) throw new Error('bad preview path');
  if (fs.existsSync(bundled)) return bundled;
  if (!fs.existsSync(cached)) await fetchRemote(rel, cached, { maxBytes: 600 * 1024 * 1024 });
  return cached;
}

/** Download one file from the preview address (plain prefix or presigned manifest) into dest. */
function fetchRemote(key, dest, { maxBytes = 0 } = {}) {
  if (!pvInflight.has(key)) {
    pvInflight.set(key, (async () => {
      const base = previewBase();
      if (!/^https:\/\//.test(base)) throw new Error('No preview address is set (Settings › Generation).');
      const url = await remoteUrlFor(base, key, previewManifest);
      if (!url) throw Object.assign(new Error(`${key} is not published`), { code: 'ENOENT' });
      const r = await net.fetch(url);
      if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { code: r.status === 404 || r.status === 403 ? 'ENOENT' : 'EHTTP' });
      if (maxBytes && Number(r.headers.get('content-length')) > maxBytes) throw new Error(`${key} is larger than ${Math.round(maxBytes / 1048576)} MB`);
      const buf = Buffer.from(await r.arrayBuffer());
      if (maxBytes && buf.length > maxBytes) throw new Error(`${key} is larger than ${Math.round(maxBytes / 1048576)} MB`);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(`${dest}.part`, buf);
      fs.renameSync(`${dest}.part`, dest);
    })().finally(() => pvInflight.delete(key)));
  }
  return pvInflight.get(key);
}

// The template-engine skills' card folders (skills/templates/<name>/templates) are not in the
// installers. Installing or copying such a skill first fetches skills-data/<name>.zip and builds a
// full copy of the skill in the app's data folder, which the library then reads instead.
const fullRoot = () => path.join(app.getPath('userData'), 'library-full');
function needsData(rel) { return /^skills\/templates\/[a-z0-9._-]+$/i.test(rel) && !fs.existsSync(path.join(RESOURCES, rel, 'templates')); }
async function hydrateSkill(rel) {
  rel = String(rel).replace(/\/+$/, '');
  if (!needsData(rel)) return path.join(RESOURCES, rel);
  const full = path.join(fullRoot(), rel);
  if (fs.existsSync(path.join(full, 'templates'))) return full;
  const name = path.basename(rel);
  const zip = path.join(app.getPath('userData'), 'preview-cache', 'skills-data', `${name}.zip`);
  await fetchRemote(`skills-data/${name}.zip`, zip);
  const tmp = path.join(app.getPath('userData'), `library-incoming-${process.pid}`);
  fs.rmSync(tmp, { recursive: true, force: true });
  try {
    installZipBuffer({ buf: fs.readFileSync(zip), name, destRoot: tmp });
    const stage = `${full}.part`;
    fs.rmSync(stage, { recursive: true, force: true });
    copyDir(path.join(RESOURCES, rel), stage);
    copyDir(path.join(tmp, name, 'templates'), path.join(stage, 'templates'));
    fs.rmSync(full, { recursive: true, force: true });
    fs.renameSync(stage, full);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  return full;
}

async function confirm(question) {
  const parent = browser && browser.win && !browser.win.isDestroyed() ? browser.win : win;
  const r = await dialog.showMessageBox(parent, {
    type: 'warning',
    buttons: ['拒绝 Deny', '允许一次 Allow once'],
    defaultId: 0,
    cancelId: 0,
    message: question,
  });
  return r.response === 1;
}

function createWindow() {
  win = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 1040,
    minHeight: 680,
    title: 'SkillsLab Studio',
    backgroundColor: '#0f1115',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    // Windows/Linux: keep the native menu (Alt shows it) out of the way of the app's own top bar.
    autoHideMenuBar: process.platform !== 'darwin',
    webPreferences: {
      preload: path.join(HERE, '..', 'preload', 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadFile(path.join(HERE, '..', 'renderer', 'index.html'));
  win.on('closed', () => {
    whitebox.close();
    win = null;
  });
}

// ---------- candidate pipeline ----------

function candPath(id, ...rest) {
  return path.join(store.candDir(id), ...rest);
}

async function stepFetch(id, signal) {
  const c = store.read(id);
  if (c.media && fs.existsSync(candPath(id, path.basename(c.media.file)))) return c;
  store.update(id, (x) => ({ ...x, status: 'downloading', error: null }));
  emit({ type: 'cand', id });
  const t = tools();
  const url = c.source.post_url || c.source.url;
  if (!url) throw new Error('No source URL or file.');
  const fetchImpl = isXPost(url) ? (u, init) => scoutSession().fetch(u, init) : (u, init) => net.fetch(u, init);
  const r = await fetchVideo({
    url,
    outDir: store.candDir(id),
    tools: t,
    fetchImpl,
    browser,
    signal,
    onProgress: (p) => emit({ type: 'progress', id, stage: 'download', p }),
    log: (text) => emit({ type: 'log', id, text }),
  });
  return store.update(id, (x) => ({ ...x, status: 'downloaded', media: { file: path.basename(r.file), method: r.method, source_media: r.source_media || null } }));
}

async function stepAnalyze(id, signal) {
  const c = store.read(id);
  if (!c.media) throw new Error('Video not downloaded yet.');
  store.update(id, (x) => ({ ...x, status: 'analyzing', error: null }));
  emit({ type: 'cand', id });
  await needFfmpeg();
  const t = tools();
  fs.rmSync(candPath(id, 'frames'), { recursive: true, force: true });
  fs.rmSync(candPath(id, 'screen.json'), { force: true });
  const analysis = await analyzeVideo({
    ffmpeg: t.ffmpeg,
    file: candPath(id, c.media.file),
    outDir: store.candDir(id),
    maxFrames: settings.get('maxFrames'),
    signal,
    onProgress: (stage) => emit({ type: 'progress', id, stage }),
  });
  return store.update(id, (x) => ({ ...x, status: 'analyzed', screen: null, analysis: { shot_count: analysis.shot_count, duration: analysis.duration, aspect: analysis.aspect } }));
}

const LANG_NAMES = { Chinese: '中文', English: 'English', Japanese: '日本語' };

async function stepScreen(id, signal) {
  const cfg = settings.screenConfig();
  if (!cfg) return store.read(id);
  const c = store.read(id);
  const analysis = store.readJson(id, 'analysis.json');
  store.update(id, (x) => ({ ...x, status: 'screening', error: null }));
  emit({ type: 'cand', id });
  const r = await screenVideo({
    ffmpeg: tools().ffmpeg,
    file: candPath(id, c.media.file),
    outDir: store.candDir(id),
    analysis,
    cfg,
    fetchImpl: (u, init) => net.fetch(u, init),
    language: LANG_NAMES[settings.get('language')] || '中文',
    signal,
    onProgress: (p) => emit({ type: 'progress', id, ...p }),
  });
  const brief = (r.selected || []).map((g) => ({ start: g.start, end: g.end, final: g.final ?? null, role: g.role || '', technique: g.technique || '' }));
  return store.update(id, (x) => ({ ...x, status: 'screened', screen: { skipped: r.skipped || null, selected: brief, windows: r.windows.length, calls: r.usage.calls } }));
}

/** When screening picked segments, reverse-engineer those: their shots and fresh keyframes. */
async function focusAnalysis(id, c, analysis, signal) {
  let sc = null;
  try {
    sc = store.readJson(id, 'screen.json');
  } catch {
    return analysis;
  }
  if (!sc || sc.skipped || !sc.selected || !sc.selected.length) return analysis;
  const shots = shotsInSegments(analysis.shots, sc.selected).map((s, i) => ({ ...s, idx: i + 1, orig: s.idx }));
  if (!shots.length) return analysis;
  const frames = pickFrames(shots, settings.get('maxFrames'));
  fs.rmSync(candPath(id, 'frames-sel'), { recursive: true, force: true });
  const got = await extractFrames({ ffmpeg: tools().ffmpeg, file: candPath(id, c.media.file), outDir: store.candDir(id), subdir: 'frames-sel', frames, landscape: analysis.width >= analysis.height, signal });
  return { ...analysis, shots, shot_count: shots.length, frames: got, focus: sc.selected };
}

async function stepReverse(id, { feedback } = {}, signal) {
  const c = store.read(id);
  const analysis = store.readJson(id, 'analysis.json');
  const prev = c.cards.length ? store.readJson(id, c.cards[c.cards.length - 1].file) : null;
  store.update(id, (x) => ({ ...x, status: 'reversing', error: null }));
  emit({ type: 'cand', id });
  const cardAnalysis = await focusAnalysis(id, c, analysis, signal);
  const { card, usage, model } = await reverseCandidate({
    client: client(),
    model: settings.get('model'),
    dir: store.candDir(id),
    candidate: { ...c.source, user_note: c.source.user_note },
    analysis: cardAnalysis,
    feedback: feedback || null,
    previousCard: feedback ? prev : null,
    language: settings.get('language'),
    effort: settings.get('analysisEffort'),
    signal,
  });
  const v = c.cards.length + 1;
  const file = `card-v${v}.json`;
  fs.writeFileSync(candPath(id, file), JSON.stringify(card, null, 2));
  store.writeText(id, `SKILL.draft-v${v}.md`, renderSkillDraft(card, c.source));
  return store.update(id, (x) => ({
    ...x,
    status: 'reversed',
    title: card.title,
    cards: [...x.cards, { v, file, draft: `SKILL.draft-v${v}.md`, created: new Date().toISOString(), model, feedback: feedback || null, usage }],
  }));
}

async function runJob(id, steps, opts = {}) {
  if (jobs.has(id)) throw new Error('This candidate is already being processed.');
  const ac = new AbortController();
  jobs.set(id, ac);
  await needFfmpeg().catch(() => {});
  // Screening sits between analysis and reverse engineering whenever it is set up.
  if (steps.includes('analyze') && steps.includes('reverse') && !steps.includes('screen') && settings.screenConfig()) {
    steps = [...steps];
    steps.splice(steps.indexOf('reverse'), 0, 'screen');
  }
  try {
    for (const s of steps) {
      if (s === 'fetch') await stepFetch(id, ac.signal);
      if (s === 'analyze') await stepAnalyze(id, ac.signal);
      if (s === 'screen') await stepScreen(id, ac.signal);
      if (s === 'reverse') await stepReverse(id, opts, ac.signal);
      emit({ type: 'cand', id });
    }
  } catch (err) {
    store.update(id, (x) => ({ ...x, status: 'error', error: String(err.message || err).slice(0, 2000) }));
    emit({ type: 'cand', id });
    throw err;
  } finally {
    jobs.delete(id);
  }
  return store.read(id);
}

function pipelineSteps(c) {
  const steps = [];
  if (!c.media) steps.push('fetch');
  if (!c.analysis || !c.media) steps.push('analyze');
  if (settings.screenConfig() && (!c.screen || steps.includes('analyze'))) steps.push('screen');
  if (settings.get('autoReverse') && !c.cards.length) steps.push('reverse');
  return steps;
}

// ---------- IPC ----------

function handle(name, fn) {
  ipcMain.handle(name, async (_e, ...args) => {
    try {
      if (!win || _e.sender !== win.webContents || _e.senderFrame !== win.webContents.mainFrame) throw new Error("Lab window required");
      return { ok: true, data: await fn(...args) };
    } catch (err) {
      return { ok: false, error: String(err && err.message ? err.message : err) };
    }
  });
}

function registerIpc() {
  handle('recon:open', whitebox.open);
  handle('recon:save', whitebox.save);
  handle('recon:close', whitebox.close);
  handle('settings:get', () => ({ ...settings.public(), models: MODELS, providers: PROVIDERS, defaultGateway: defaults().gatewayURL || '', previewSource: previewSource() }));
  // First run: check pasted gateway keys, then set the whole app up from what they can reach.
  handle('settings:onboard', async ({ keys: text, baseURL } = {}) => {
    const base = gatewayBase(baseURL || settings.get('mediaBaseURL') || defaults().gatewayURL);
    if (!base) throw new Error('需要接口地址');
    const keys = parseKeys(text);
    if (!keys.length) throw new Error('需要至少一个 Key');
    const results = await probeKeys({ base, keys, fetchImpl: (u, i) => net.fetch(u, i) });
    const plan = planSetup(results, keys, { imageModel: settings.get('imageModel'), videoModel: settings.get('videoModel'), listenModel: settings.get('listenModel') });
    if (plan.ok) {
      settings.setApiKey(plan.mainKey);
      settings.setMediaKey(plan.goodKeys.join('\n'));
      settings.set({ provider: 'gateway', baseURL: base, mediaBaseURL: base, onboarded: true,
        ...(plan.model ? { model: plan.model } : {}), ...(plan.imageModel ? { imageModel: plan.imageModel } : {}), ...(plan.videoModel ? { videoModel: plan.videoModel } : {}), ...(plan.listenModel ? { listenModel: plan.listenModel } : {}) });
    }
    const { mainKey, goodKeys, ...shown } = plan; // keys never go back to the renderer
    return { ...shown, base, settings: { ...settings.public(), models: MODELS, providers: PROVIDERS, defaultGateway: defaults().gatewayURL || '' } };
  });
  handle('settings:setMediaKey', (key) => {
    settings.setMediaKey(String(key || '').trim());
    return settings.public();
  });
  handle('settings:set', async (patch) => {
    if (patch && ('agentBridge' in patch || 'agentPort' in patch)) setTimeout(() => syncBridge(true), 0);
    const before = settings.get('workspace');
    const channelBefore = settings.get('updateChannel');
    const r = settings.set(patch);
    if (r.workspace !== before) { await ensureDirectorX?.closeAll(); store = new Store(r.workspace); }
    if (r.updateChannel !== channelBefore) updater.reset();
    stagePreviewAddress();
    return r;
  });
  handle('settings:setKey', (key) => {
    settings.setApiKey(String(key || '').trim());
    return settings.public();
  });
  handle('settings:setScreenKey', (key) => {
    settings.setScreenKey(String(key || '').trim());
    return settings.public();
  });
  handle('settings:testScreen', async () => {
    const cfg = settings.screenConfig();
    if (!cfg) throw new Error('Set the screening endpoint and key first.');
    const res = await net.fetch(cfg.baseURL.replace(/\/+$/, '') + '/chat/completions', {
      method: 'POST',
      headers: { authorization: `Bearer ${cfg.key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model: cfg.model, max_tokens: 400, messages: [{ role: 'user', content: 'Reply with the single word: ready' }] }),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
    const j = JSON.parse(text);
    return { model: j.model || cfg.model, text: (j.choices?.[0]?.message?.content || '').slice(0, 60) };
  });
  handle('settings:testKey', async () => {
    const m = await client().messages.create({ model: settings.get('model'), max_tokens: 2000, messages: [{ role: 'user', content: 'Reply with the single word: ready' }] });
    return { model: m.model, text: (m.content.find((b) => b.type === 'text') || {}).text || '' };
  });
  handle('tools:status', () => {
    const t = tools();
    return { ffmpeg: t.ffmpeg, ytdlp: t.ytdlp, platform: process.platform, version: app.getVersion() };
  });
  handle('app:openExternal', (url) => {
    if (!/^https?:\/\//.test(url)) throw new Error('only http(s) links');
    return shell.openExternal(url);
  });
  // ---------- my agent account: the local agent connection ----------
  handle('agent:status', () => agentStatus());
  handle('agent:set', async ({ on, port } = {}) => {
    const patch = {};
    if (on !== undefined) patch.agentBridge = !!on;
    if (port !== undefined) patch.agentPort = Math.max(1024, Math.min(65535, Number(port) || DEFAULT_PORT));
    if (Object.keys(patch).length) settings.set(patch);
    await syncBridge(true);
    return agentStatus();
  });
  // The setup text with the real token goes to the clipboard; the window only sees it masked.
  handle('agent:preview', (client) => maskToken(agentSetupText(client), settings.agentToken()));
  handle('agent:copy', (client) => { clipboard.writeText(agentSetupText(client)); return maskToken(agentSetupText(client), settings.agentToken()); });
  handle('agent:installDesktop', async () => {
    const file = claudeDesktopConfig();
    if (!file) throw new Error('这台电脑上没有 Claude Desktop 的配置位置');
    const r = await dialog.showMessageBox(win, { type: 'question', buttons: ['取消', '写入'], defaultId: 1, cancelId: 0, message: '把 SkillsLab 加进 Claude Desktop？', detail: `会在 ${file} 里加一项 "skillslab"（原文件先备份），别的设置不动。写好后重启 Claude Desktop。` });
    if (r.response !== 1) return null;
    let cur = {};
    if (fs.existsSync(file)) { cur = JSON.parse(fs.readFileSync(file, 'utf8') || '{}'); fs.copyFileSync(file, `${file}.bak`); }
    const entry = JSON.parse(agentSetupText('claude-desktop')).mcpServers.skillslab;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(mergeDesktopConfig(cur, entry), null, 2));
    return file;
  });
  // ---------- data: full conversation traces (lab/traces.mjs) ----------
  handle('traces:stats', () => lab.traces.stats());
  handle('traces:clear', async () => {
    const r = await dialog.showMessageBox(win, { type: 'warning', buttons: ['取消', '删除'], defaultId: 0, cancelId: 0, message: '删除所有保存的对话轨迹？', detail: '只删轨迹文件；实验、对话记录、生成的文件都不动。删了不能恢复。' });
    return r.response === 1 ? lab.traces.clear() : lab.traces.stats();
  });
  handle('traces:export', async () => {
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    const r = await dialog.showSaveDialog(win, { defaultPath: `skillslab-traces-${stamp}.zip`, filters: [{ name: 'Zip', extensions: ['zip'] }] });
    if (r.canceled || !r.filePath) return null;
    const tmp = fs.mkdtempSync(path.join(app.getPath('temp'), 'sslab-traces-'));
    const dest = path.join(tmp, `skillslab-traces-${stamp}`);
    fs.mkdirSync(dest);
    try {
      const ws = settings.get('workspace');
      const manifest = lab.traces.collect(dest, { sessionsDir: path.join(store.root, 'sessions'), personaFile: path.join(ws, 'agent', 'persona.json'), list: () => labApi['lab:list']?.() || [] });
      zipDir(dest, r.filePath);
      return { file: r.filePath, ...manifest };
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  });
  handle('agent:rotate', async () => { settings.rotateAgentToken(); await syncBridge(true); return agentStatus(); });
  handle('update:state', () => updater.state());
  handle('update:check', () => updater.check({ dialogs: 'offer' }));
  handle('update:open', () => updater.open());
  handle('update:download', () => updater.download());
  handle('update:install', () => updater.install());
  handle('update:cancel', () => updater.cancel());
  handle('app:pickDir', async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  });

  // scout
  handle('scout:open', () => {
    browser.show();
    return true;
  });
  const startScout = async ({ brief, maxCandidates }) => {
    if (scoutRun) throw new Error('A scouting session is already running.');
    if ((settings.get('provider') || 'anthropic') !== 'anthropic') throw new Error('X 侦察需要 Claude 的浏览器工具：在设置里把对话模型提供方切到 Anthropic。其余功能（逆向、蒸馏、实验台）可以用任何提供方。');
    if (!brief || !String(brief).trim()) throw new Error('Write a brief first.');
    const ac = new AbortController();
    scoutRun = { ac, waiting: null };
    const log = [];
    const ev = (e) => {
      if (e.type !== 'usage') log.push({ t: Date.now(), ...e });
      emit({ ...e, scope: 'scout' });
    };
    const onCandidate = async (input) => {
      const url = canonicalXUrl(input.post_url) || input.post_url;
      let post = null;
      try {
        post = (await browser.xPosts(30)).find((p) => canonicalXUrl(p.url) === url) || null;
      } catch {}
      const { candidate, created } = store.upsert(
        {
          post_url: url,
          author_handle: String(input.author_handle || post?.handle || '').replace(/^@/, ''),
          post_text: post?.text || '',
          post_time: post?.time || '',
          engagement: post ? { replies: post.replies, reposts: post.reposts, likes: post.likes, views: post.views } : null,
          summary: input.summary,
          why: input.why,
          technique_guess: input.technique_guess,
          tools_mentioned: input.tools_mentioned,
          shared_prompt: input.shared_prompt,
          has_video: input.has_video,
          brief,
        },
        { origin: 'scout' },
      );
      emit({ type: 'cand', id: candidate.id });
      if (created && input.has_video) {
        runJob(candidate.id, pipelineSteps(candidate)).catch((e) => emit({ type: 'log', id: candidate.id, level: 'error', text: e.message }));
      }
      return created ? `Saved as ${candidate.id}. The app will download and analyse it.` : `Already saved as ${candidate.id}; merged the new notes.`;
    };
    const askUser = (q) =>
      new Promise((resolve) => {
        scoutRun.waiting = resolve;
        ac.signal.addEventListener('abort', () => resolve('The user stopped the session.'), { once: true });
      });
    (async () => {
      try {
        const r = await runScout({
          client: client(),
          browser,
          brief,
          model: settings.get('model'),
          effort: settings.get('scoutEffort'),
          maxCandidates: Number(maxCandidates) || settings.get('maxCandidates'),
          maxTurns: settings.get('maxTurns'),
          language: settings.get('language'),
          onCandidate,
          askUser,
          emit: ev,
          signal: ac.signal,
        });
        store.logSession({ brief, saved: r.saved, usage: r.usage, events: log });
      } catch (err) {
        ev({ type: 'error', text: err.message || String(err) });
        store.logSession({ brief, error: String(err.message || err), events: log });
      } finally {
        scoutRun = null;
        emit({ type: 'scout_end', scope: 'scout' });
      }
    })();
    return true;
  };
  handle('scout:start', startScout);
  handle('scout:stop', () => {
    if (scoutRun) scoutRun.ac.abort();
    return true;
  });
  handle('scout:answer', (text) => {
    if (scoutRun && scoutRun.waiting) {
      const w = scoutRun.waiting;
      scoutRun.waiting = null;
      w(String(text || 'done'));
    }
    return true;
  });
  handle('scout:status', () => ({ running: !!scoutRun, waiting: !!(scoutRun && scoutRun.waiting), windowOpen: browser.isOpen() }));

  // candidates
  handle('cand:list', () =>
    store.list().map((c) => {
      // Older records have no title field: take it from the latest card once.
      if (!c.title && c.cards && c.cards.length) {
        try {
          const title = store.readJson(c.id, c.cards[c.cards.length - 1].file).title;
          if (title) c = store.update(c.id, (x) => ({ ...x, title }));
        } catch {}
      }
      return { ...c, busy: jobs.has(c.id) };
    }),
  );
  handle('cand:get', (id) => {
    const c = store.read(id);
    let analysis = null;
    try {
      analysis = store.readJson(id, 'analysis.json');
    } catch {}
    const cards = c.cards.map((k) => {
      let card = null;
      let draft = '';
      try {
        card = store.readJson(id, k.file);
        draft = fs.readFileSync(candPath(id, k.draft), 'utf8');
      } catch {}
      return { ...k, card, draftText: draft };
    });
    let screen = null;
    try {
      screen = store.readJson(id, 'screen.json');
    } catch {}
    return { ...c, busy: jobs.has(id), analysisData: analysis, cardsData: cards, screenData: screen };
  });
  handle('cand:addUrl', ({ url, note }) => {
    const u = String(url || '').trim();
    if (!/^https?:\/\//.test(u)) throw new Error('Paste an http(s) link.');
    const x = canonicalXUrl(u);
    const { candidate } = store.upsert(x ? { post_url: x, user_note: note || '' } : { url: u, source_label: new URL(u).hostname, user_note: note || '' }, { origin: 'manual' });
    runJob(candidate.id, pipelineSteps(candidate)).catch(() => {});
    return candidate;
  });
  const addLocalFile = async (src, note = '') => {
    if (!/\.(mp4|mov|m4v|webm|mkv)$/i.test(src)) throw new Error('Drop a video file (mp4, mov, m4v, webm, mkv).');
    const { candidate } = store.upsert({ file: src, source_label: path.basename(src), user_note: note }, { origin: 'file' });
    const m = await importLocalFile(src, store.candDir(candidate.id));
    store.update(candidate.id, (x) => ({ ...x, media: { file: path.basename(m.file), method: 'local' }, status: 'downloaded' }));
    runJob(candidate.id, pipelineSteps(store.read(candidate.id))).catch(() => {});
    return store.read(candidate.id);
  };
  const addLink = (u, note = '') => {
    const x = canonicalXUrl(u);
    const { candidate } = store.upsert(x ? { post_url: x, user_note: note } : { url: u, source_label: new URL(u).hostname, user_note: note }, { origin: 'manual' });
    runJob(candidate.id, pipelineSteps(candidate)).catch(() => {});
    return candidate;
  };

  // The one entry point of the simple mode: a link, a dropped file, or a sentence.
  handle('app:start', async ({ text, filePath } = {}) => {
    if (filePath) return { kind: 'video', id: (await addLocalFile(filePath)).id };
    const t = String(text || '').trim();
    if (!t) throw new Error('Paste a link, drop a video, or describe what you want to learn.');
    const urlMatch = t.match(/https?:\/\/\S+/);
    if (urlMatch) {
      const note = t.replace(urlMatch[0], '').trim();
      return { kind: 'video', id: addLink(urlMatch[0].replace(/[),.;!?]+$/, ''), note).id };
    }
    if (!settings.hasApiKey()) throw new Error('Add your Anthropic API key in Settings first.');
    await startScout({ brief: t, maxCandidates: Math.min(3, settings.get('maxCandidates')) });
    return { kind: 'scout' };
  });
  handle('cand:addPath', ({ path: p, note }) => addLocalFile(String(p || ''), note || ''));

  // Happy with a result: approve it and distill a skill from that one card.
  handle('skill:fromCandidate', async ({ id, notes }) => {
    const c = store.read(id);
    if (!c.cards.length) throw new Error('This video has not been reverse-engineered yet.');
    store.update(id, (x) => ({ ...x, review: { ...x.review, approved: true, notes: notes != null ? String(notes) : x.review.notes, updated: new Date().toISOString() }, distilling: true }));
    emit({ type: 'cand', id });
    try {
      const cur = store.read(id);
      const cards = [{ card: store.readJson(id, cur.cards[cur.cards.length - 1].file), source: cur.source, review: cur.review }];
      const { skill, model } = await distillSkill({ client: client(), model: settings.get('model'), cards, userNote: cur.review.notes || cur.source.user_note || '', language: settings.get('language'), effort: settings.get('analysisEffort') });
      const dir = writeSkillFolder({ root: store.skillsRoot(), skill, cards, model });
      store.update(id, (x) => ({ ...x, distilling: false, skill: skill.name }));
      emit({ type: 'cand', id });
      return { name: skill.name, dir };
    } catch (err) {
      store.update(id, (x) => ({ ...x, distilling: false, error: String(err.message || err).slice(0, 2000) }));
      emit({ type: 'cand', id });
      throw err;
    }
  });

  handle('cand:addFile', async ({ note } = {}) => {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Video', extensions: ['mp4', 'mov', 'm4v', 'webm', 'mkv'] }] });
    if (r.canceled) return null;
    const src = r.filePaths[0];
    const { candidate } = store.upsert({ file: src, source_label: path.basename(src), user_note: note || '' }, { origin: 'file' });
    const m = await importLocalFile(src, store.candDir(candidate.id));
    store.update(candidate.id, (x) => ({ ...x, media: { file: path.basename(m.file), method: 'local' }, status: 'downloaded' }));
    runJob(candidate.id, pipelineSteps(store.read(candidate.id))).catch(() => {});
    return store.read(candidate.id);
  });
  handle('cand:run', ({ id, steps, feedback }) => {
    const c = store.read(id);
    let s = steps && steps.length ? steps.filter((x) => ['fetch', 'analyze', 'screen', 'reverse'].includes(x)) : null;
    if (!s) {
      s = [];
      if (!c.media) s.push('fetch');
      if (!c.analysis || !c.media) s.push('analyze');
      if (settings.screenConfig() && !c.screen) s.push('screen');
      s.push('reverse');
    }
    runJob(id, s, { feedback }).catch(() => {});
    return true;
  });
  handle('cand:stop', (id) => {
    const j = jobs.get(id);
    if (j) j.abort();
    return true;
  });
  handle('cand:note', ({ id, note }) => store.update(id, (x) => ({ ...x, source: { ...x.source, user_note: String(note || '') } })));
  handle('cand:review', ({ id, rating, approved, notes }) =>
    store.update(id, (x) => ({ ...x, review: { rating: rating == null ? null : Math.max(1, Math.min(5, Number(rating))), approved: !!approved, notes: String(notes || ''), updated: new Date().toISOString() } })),
  );
  handle('cand:remove', (id) => {
    if (jobs.has(id)) throw new Error('Stop the job first.');
    store.remove(id);
    return true;
  });
  handle('cand:reveal', (id) => shell.openPath(store.candDir(id)));

  // skills
  handle('skill:distill', async ({ ids, userNote, updateName }) => {
    const cands = ids.map((id) => store.read(id));
    const cards = cands
      .filter((c) => c.cards.length)
      .map((c) => ({ card: store.readJson(c.id, c.cards[c.cards.length - 1].file), source: c.source, review: c.review }));
    if (!cards.length) throw new Error('Pick at least one reverse-engineered candidate.');
    let existing = null;
    if (updateName) {
      const p = path.join(store.skillsRoot(), updateName, 'SKILL.md');
      if (fs.existsSync(p)) existing = fs.readFileSync(p, 'utf8');
    }
    emit({ type: 'distill', stage: 'start', n: cards.length });
    const { skill, model } = await distillSkill({ client: client(), model: settings.get('model'), cards, existing, userNote, language: settings.get('language'), effort: settings.get('analysisEffort') });
    if (updateName) skill.name = updateName;
    const dir = writeSkillFolder({ root: store.skillsRoot(), skill, cards, model });
    emit({ type: 'distill', stage: 'done', name: skill.name });
    classifyMine([skill.name], { force: true });
    return { name: skill.name, dir };
  });
  handle('skill:list', () => store.listSkills());
  handle('skill:install', (name) => {
    const src = within(store.skillsRoot(), path.join(store.skillsRoot(), name));
    if (!src || !fs.existsSync(src)) throw new Error('No such skill.');
    const target = settings.get('skillsInstallDir');
    fs.mkdirSync(target, { recursive: true });
    return installSkill(src, target);
  });
  handle('skill:export', async (name) => {
    const src = within(store.skillsRoot(), path.join(store.skillsRoot(), name));
    if (!src) throw new Error('No such skill.');
    const r = await dialog.showSaveDialog(win, { defaultPath: `${name}.zip`, filters: [{ name: 'Zip', extensions: ['zip'] }] });
    if (r.canceled) return null;
    return zipDir(src, r.filePath);
  });
  handle('skill:reveal', (name) => shell.openPath(path.join(store.skillsRoot(), name)));
  // Import the user's own skills (folder, SKILL.md or zip) and file them into the library's vocabulary.
  handle('skill:import', async ({ paths } = {}) => {
    let src = (paths || []).map(String).filter(Boolean);
    if (!src.length) {
      const r = await dialog.showOpenDialog(win, { properties: ['openFile', 'openDirectory', 'multiSelections'], filters: [{ name: 'Skill', extensions: ['md', 'zip'] }] });
      if (r.canceled) return [];
      src = r.filePaths;
    }
    const names = [];
    const errors = [];
    for (const p of src) {
      try { names.push(...importSkills(p, store.skillsRoot())); } catch (e) { errors.push(`${path.basename(p)}: ${e.message}`); }
    }
    if (!names.length && errors.length) throw new Error(errors.join('\n'));
    for (const n of names) {
      const dir = path.join(store.skillsRoot(), n);
      const md = fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8');
      const fm = frontmatter(md);
      writeLabels(dir, { title: '', blurb: String(fm.description || '').slice(0, 80), labels: guessLabels(`${n} ${md}`), level: '入门', by: 'guess' });
    }
    classifyMine(names, { force: true });
    return names.map((n) => `mine-${n}`);
  });
  handle('skill:classify', (name) => { classifyMine([String(name)], { force: true }); return true; });
  handle('skill:setLabels', ({ name, labels, title, target }) => {
    const dir = within(store.skillsRoot(), path.join(store.skillsRoot(), String(name)));
    if (!dir || !fs.existsSync(path.join(dir, 'SKILL.md'))) throw new Error('No such skill.');
    const cur = readLabels(dir) || {};
    writeLabels(dir, { ...cur, ...(['director', 'remotion'].includes(target) ? { target } : {}), ...(title ? { title: String(title).slice(0, 24) } : {}), labels: cleanLabels(labels), by: 'user' });
    return true;
  });
  handle('skill:delete', (name) => {
    const p = within(store.skillsRoot(), path.join(store.skillsRoot(), name));
    if (p) fs.rmSync(p, { recursive: true, force: true });
    return true;
  });

  // library
  handle('lib:catalog', () => {
    const c = JSON.parse(fs.readFileSync(path.join(RESOURCES, 'catalog.json'), 'utf8'));
    return { ...libraryCatalog(c, RESOURCES, store.skillsRoot()), classifying: [...classifying] };
  });
  handle('lib:read', (rel) => {
    const p = libPath(rel);
    if (!p) throw new Error('bad path');
    return fs.readFileSync(p, 'utf8');
  });
  // 3D long-form text data (full dialogue, full prompt corpus, segment manifests, per-segment
  // solution.py). Bundled copy, else the preview cache, else fetched once from the preview address.
  // null when the file is not published, so the view can fall back to the bundled excerpts.
  handle('lib:readLongform', (rel) => readLongform(rel));
  handle('lib:files', (rel) => {
    const base = libPath(rel);
    if (!base) throw new Error('bad path');
    const out = [];
    const walk = (d, r) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const rr = r ? `${r}/${e.name}` : e.name;
        if (e.isDirectory()) walk(path.join(d, e.name), rr);
        else out.push(rr);
      }
    };
    walk(base, '');
    return out.sort();
  });
  handle('lib:install', async (rel) => {
    if (needsData(String(rel))) await hydrateSkill(rel);
    const src = libPath(rel);
    if (!src || !fs.existsSync(path.join(src, 'SKILL.md'))) throw new Error('Not an installable skill.');
    const target = settings.get('skillsInstallDir');
    fs.mkdirSync(target, { recursive: true });
    return installSkill(src, target);
  });
  handle('lib:fork', async (rel) => {
    // Copy a library skill into My skills so it can be edited and re-distilled.
    if (needsData(String(rel))) await hydrateSkill(rel);
    const src = libPath(rel);
    if (!src) throw new Error('bad path');
    const dst = path.join(store.skillsRoot(), path.basename(src));
    if (fs.existsSync(dst)) throw new Error('A skill with this name already exists in My skills.');
    copyDir(src, dst);
    // It keeps its library labels, so it stays filed the same way under 我的.
    const entry = JSON.parse(fs.readFileSync(path.join(RESOURCES, 'catalog.json'), 'utf8')).skills.find((x) => x.path === rel);
    if (entry?.labels) writeLabels(dst, { title: entry.title || '', blurb: entry.blurb || '', labels: entry.labels, level: entry.level || '入门', by: 'library' });
    return dst;
  });
  handle('lib:installedNames', () => {
    const d = settings.get('skillsInstallDir');
    try {
      return fs.readdirSync(d).filter((n) => fs.existsSync(path.join(d, n, 'SKILL.md')));
    } catch {
      return [];
    }
  });
  handle('lib:remote', async () => {
    const out = [];
    for (const u of settings.get('registryUrls') || []) {
      try {
        out.push({ url: u, ok: true, catalog: await fetchCatalog((x, i) => net.fetch(x, i), u) });
      } catch (e) {
        out.push({ url: u, ok: false, error: e.message });
      }
    }
    return out;
  });
  handle('lib:remoteInstall', async ({ url, name, sha256, into }) => {
    // into: 'mine' (the workspace, so it can be edited and re-distilled) or 'claude'
    const buf = await fetchZip((x, i) => net.fetch(x, i), url);
    const root = into === 'claude' ? settings.get('skillsInstallDir') : store.skillsRoot();
    fs.mkdirSync(root, { recursive: true });
    const r = installZipBuffer({ buf, name, destRoot: root, expectSha256: sha256 || null });
    if (into !== 'claude') classifyMine([name], { force: true });
    return { dir: r.dir, files: r.files.length };
  });
}

/** Whether full previews can be shown: bundled with a source checkout, or a preview address set. */
/** A long-form text file (case data) from the app, its cache, or the preview address; null when unpublished. */
async function readLongform(rel) {
  rel = String(rel || '');
  if (!isLongformText(rel)) throw new Error('bad path');
  const bundled = within(RESOURCES, path.join(RESOURCES, rel));
  const cacheRoot = path.join(app.getPath('userData'), 'preview-cache');
  const cached = within(cacheRoot, path.join(cacheRoot, rel));
  if (!bundled || !cached) throw new Error('bad path');
  let file = fs.existsSync(bundled) ? bundled : fs.existsSync(cached) ? cached : null;
  if (!file) {
    if (!/^https:\/\//.test(previewBase())) return null;
    try { await fetchRemote(rel, cached, { maxBytes: MAX_LONGFORM_TEXT }); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
    file = cached;
  }
  if (fs.statSync(file).size > MAX_LONGFORM_TEXT) throw new Error(`${rel} is larger than 12 MB`);
  return fs.readFileSync(file, 'utf8');
}

function previewSource() {
  if (fs.existsSync(path.join(RESOURCES, 'previews'))) return 'bundled';
  return /^https:\/\//.test(String(settings.get('previewBaseURL') || defaults().previewURL || '')) ? 'remote' : '';
}

// Build-time defaults (resources/defaults.json, written by the release workflow from repository
// variables, so no private address lives in the source): {gatewayURL, previewURL, updateURL,
// updateFeeds}.
let defaultsCache = null;
function defaults() {
  if (!defaultsCache) { try { defaultsCache = JSON.parse(fs.readFileSync(path.join(RESOURCES, 'defaults.json'), 'utf8')); } catch { defaultsCache = {}; } }
  return defaultsCache;
}

// Library paths: "pack/skill" inside the bundled resources, or "mine:<name>" in My skills.
function libPath(rel) {
  rel = String(rel || '');
  if (rel.startsWith('mine:')) return within(store.skillsRoot(), path.join(store.skillsRoot(), rel.slice(5)));
  // A template skill already fetched in full is read from its full copy.
  const m = rel.match(/^(skills\/templates\/[a-z0-9._-]+)(\/.*)?$/i);
  if (m && needsData(m[1]) && fs.existsSync(path.join(fullRoot(), m[1], 'templates'))) return within(fullRoot(), path.join(fullRoot(), rel));
  return within(RESOURCES, path.join(RESOURCES, rel));
}

// Background classification of My skills, one at a time. Skills the user labelled stay as they are.
const classifying = new Set();
let classifyChain = Promise.resolve();
function classifyMine(names, { force = false } = {}) {
  for (const name of names) {
    if (classifying.has(name)) continue;
    classifying.add(name);
    emit({ type: 'skill', stage: 'classify', name, status: 'running' });
    classifyChain = classifyChain.then(async () => {
      const dir = path.join(store.skillsRoot(), name);
      try {
        const cur = readLabels(dir);
        if (cur?.by === 'user' || (!force && cur?.by === 'model')) return;
        const md = fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8');
        let c = null;
        try { c = settings.apiKey() || settings.get('provider') === 'gateway' ? client() : null; } catch {}
        const out = await classifySkill({ client: c, model: settings.get('model'), name, md });
        if (readLabels(dir)?.by !== 'user') writeLabels(dir, out);
        emit({ type: 'skill', stage: 'classify', name, status: 'done', by: out.by });
      } catch (e) {
        emit({ type: 'skill', stage: 'classify', name, status: 'failed', error: e.message });
      } finally {
        classifying.delete(name);
      }
    });
  }
}

function buildMenu() {
  if (process.platform !== 'darwin') return;
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        role: 'appMenu',
        submenu: [
          { role: 'about' },
          { label: 'Check for Updates…', click: () => updater.check({ dialogs: 'all' }).catch(() => {}) },
          { type: 'separator' },
          { role: 'services' },
          { type: 'separator' },
          { role: 'hide' },
          { role: 'hideOthers' },
          { role: 'unhide' },
          { type: 'separator' },
          { role: 'quit' },
        ],
      },
      { role: 'editMenu' },
      { label: 'Scout', submenu: [{ label: 'Open scout browser', accelerator: 'CmdOrCtrl+Shift+B', click: () => browser.show() }] },
      { role: 'windowMenu' },
      { role: 'help', submenu: [{ label: 'GitHub', click: () => shell.openExternal('https://github.com/CristinaKepner/SkillsStudio') }] },
    ]),
  );
}

app.whenReady().then(() => {
  settings = new Settings();
  setToolsDir(path.join(app.getPath('userData'), 'tools'));
  store = new Store(settings.get('workspace'));
  browser = new ScoutBrowser({ allowedHosts: () => settings.allowedHosts(), confirm, onEvent: (e) => emit({ ...e, scope: 'scout' }) });
  registerProtocol();
  updater = createUpdater({ settings, defaults, emit, win: () => win, busy: () => jobs.size > 0 || !!scoutRun || !!lab?.busy() || whitebox.busy() });
  registerIpc();
  // The 3D stage reads its asset library through links the preview address publishes, so it works
  // without OSS credentials (scripts/directorx-assets/publish-links.mjs). Stages opened later see a change.
  stagePreviewAddress();
  ensureDirectorX = createDirectorXRuntime(settings, { window: () => win, onReturn: projectId => emit({type:'directorx:returned', projectId}), onShow: projectId => emit({type:'directorx:show', projectId}), onSelection: (projectId, selection) => emit({type:'directorx:selection', projectId, selection}) });
  handle('lab:openDirectorX', async id => { await ensureDirectorX(id, {focus:true}); return {open:true}; });
  lab = registerLab({
    ensureDirectorX, previewFile, readLongform,
    handle: (name, fn) => { labApi[name] = fn; handle(name, fn); }, settings, net, emit, client, tools, dialog, shell, resources: RESOURCES, version: app.getVersion(),
    win: () => win,
    candStore: () => store,
    mineRoot: () => store.skillsRoot(),
    needFfmpeg,
    importVideo: async (src) => {
      const { candidate } = store.upsert({ file: src, source_label: path.basename(src), user_note: '实验台参考视频' }, { origin: 'file' });
      const m = await importLocalFile(src, store.candDir(candidate.id));
      store.update(candidate.id, (x) => ({ ...x, media: { file: path.basename(m.file), method: 'local' }, status: 'downloaded' }));
      runJob(candidate.id, pipelineSteps(store.read(candidate.id))).catch(() => {});
      return store.read(candidate.id);
    },
  });
  buildMenu();
  createWindow();
  updater.start();
  syncBridge();
  // Skills that arrived before auto-classification existed, or were only guessed offline.
  setTimeout(() => {
    try { classifyMine(mineEntries(store.skillsRoot()).filter((e) => e.classified === 'none' || e.classified === 'guess').map((e) => e.name)); } catch {}
  }, 4000);
  if (process.env.SKILLSLAB_SELFTEST) import(pathToFileURL(process.env.SKILLSLAB_SELFTEST).href).then((m) => m.selftest({ win, browser, settings, store, ensureDirectorX, emit, client, stepAnalyze, stepReverse, tools })).catch((e) => {
    console.error('SELFTEST FAILED', e);
    app.exit(1);
  });
  app.on('activate', () => {
    if (!BrowserWindow.getAllWindows().length) createWindow();
  });
});

app.on('will-quit', () => { bridge?.close().catch(() => {}); });
let readyToQuit = false;
app.on('before-quit', (event) => {
  if (readyToQuit || !ensureDirectorX) return;
  event.preventDefault();
  ensureDirectorX.closeAll().finally(() => { readyToQuit = true; app.quit(); });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
