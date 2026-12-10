// Checking for a newer SkillsLab Studio, downloading it and installing it.
//
// The app fetches the signed feed for its channel (beta or stable) from the build's update address
// and, failing that, from the repository's `updates` branch; it trusts a copy only if a key in
// pubkey.mjs signed it. A newer version is offered in a dialog with what changed. Choosing to update
// downloads the file in the background and checks its size and sha256 against the feed. Then:
//   - Windows installer copies and macOS copies that can write their own bundle restart into the new
//     version ("Restart and install"), or install when the user next quits ("Install on quit");
//   - other macOS copies get the verified dmg opened for them; the Windows portable exe and Linux
//     open the download in the browser.
// See install.mjs for how each platform installs, including the macOS rollback.
// Automatic checks run a little after launch and then every few hours, never pop up while a scout
// run, a pipeline job or a Lab generation is going, and never run in dev or self-test runs.
//
// Test against a local feed: SKILLSLAB_UPDATE_FEED=/path/to/beta.json (or an http(s) URL; {channel}
// in it is replaced) checks even an unpackaged run, which then only downloads and opens the file.
// SKILLSLAB_NO_UPDATE=1 turns checking off.

import fs from 'node:fs';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { app, dialog, net, shell } from 'electron';
import { openFeed, decide, assetKey, defaultChannel, compareVersions } from './feed.mjs';
import { downloadAsset } from './download.mjs';
import { installMode, bundlePath, bundleId, stageMac, launchMacSwap, launchNsis, settle, markStarted, cleanOld } from './install.mjs';
import { UPDATE_PUBLIC_KEYS } from './pubkey.mjs';

export const REPO_FEED = (channel) => `https://raw.githubusercontent.com/CristinaKepner/SkillsStudio/updates/${channel}.json`;
const FIRST_CHECK_MS = 30 * 1000;
const TICK_MS = 60 * 60 * 1000;
const EVERY_MS = 6 * 60 * 60 * 1000;
const MAX_FEED_BYTES = 1 << 20;

const run = (cmd, args) => new Promise((ok, bad) => execFile(cmd, args, { maxBuffer: 16 << 20 }, (e, stdout, stderr) => (e ? bad(new Error(`${path.basename(cmd)}: ${String(stderr || e.message).trim().slice(0, 300)}`)) : ok({ stdout, stderr }))));

/**
 * settings: the Settings store. defaults(): build-time defaults ({updateURL, updateFeeds}). emit(ev): to the
 * renderer. win(): the main window. busy(): true while work is running that a restart would cut off.
 */
export function createUpdater({ settings, defaults, emit, win, busy = () => false, testing = {} }) {
  const current = app.getVersion();
  const env = process.env;
  const enabled = !env.SKILLSLAB_NO_UPDATE && !env.SKILLSLAB_SELFTEST && (!!env.SKILLSLAB_UPDATE_FEED || app.isPackaged) && UPDATE_PUBLIC_KEYS.length > 0;
  const portable = !!env.PORTABLE_EXECUTABLE_FILE; // set by the Windows portable launcher
  const key = assetKey({ platform: process.platform, arch: process.arch, portable, translated: !!app.runningUnderARM64Translation });
  // testing: { mode, execPath, spawn, run } stand-ins for the tests; never set by the app.
  const execPath = testing.execPath || process.execPath;
  const sp = testing.spawn || spawn;
  const rn = testing.run || run;
  // An unpackaged run must never replace node_modules' Electron or run an installer.
  const mode = testing.mode || (app.isPackaged ? installMode({ platform: process.platform, portable, execPath }) : process.platform === 'darwin' ? 'open' : 'browser');
  const updatesDir = path.join(app.getPath('userData'), 'updates');

  let state = { enabled, current, mode, channel: channel(), status: 'idle', lastCheck: settings.get('lastUpdateCheck') || '', download: null, installOnQuit: false, lastInstall: null };
  let checking = null;
  let dl = null; // { version, status: downloading | ready | error, got, total, error, file, staged }
  let abort = null;
  let installing = false;
  const prompted = new Set(); // versions already offered automatically this session

  // What happened to the last install, before anything else touches the updates folder.
  let last = null;
  try {
    last = settle({ updatesDir, current });
  } catch {}

  function channel() {
    return settings.get('updateChannel') || defaultChannel(current);
  }

  function feedUrls(ch) {
    if (env.SKILLSLAB_UPDATE_FEED) return [env.SKILLSLAB_UPDATE_FEED.replaceAll('{channel}', ch)];
    const d = defaults();
    // A link of its own per channel (presigned on a private bucket), else <updateURL>/<channel>.json.
    const own = String(d.updateFeeds?.[ch] || '').trim();
    const base = String(d.updateURL || '').trim();
    return [
      /^https:\/\//.test(own) ? own : null,
      /^https:\/\//.test(base) ? `${base.replace(/\/+$/, '')}/${ch}.json` : null,
      REPO_FEED(ch),
    ].filter(Boolean);
  }

  async function fetchText(url) {
    if (!/^https?:\/\//.test(url)) {
      const file = url.startsWith('file://') ? new URL(url) : url;
      return fs.readFileSync(file, 'utf8');
    }
    // Plain http only for a local test feed; the built-in addresses are https.
    if (url.startsWith('http://') && !env.SKILLSLAB_UPDATE_FEED) throw new Error('feed must be https');
    const res = await net.fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    if (text.length > MAX_FEED_BYTES) throw new Error('feed too large');
    return text;
  }

  async function lang() {
    try {
      const w = win();
      const l = w && !w.isDestroyed() ? await w.webContents.executeJavaScript('window.i18n && window.i18n.lang') : null;
      if (l === 'en' || l === 'zh') return l;
    } catch {}
    return app.getLocale().startsWith('zh') ? 'zh' : 'en';
  }

  const shownDownload = () => (dl ? { version: dl.version, status: dl.status, got: dl.got || 0, total: dl.total || 0, error: dl.error || '' } : null);

  function publish(patch = {}) {
    state = { ...state, ...patch, download: shownDownload() };
    emit({ type: 'update', state });
    return state;
  }

  async function box(opts) {
    const w = win();
    return w && !w.isDestroyed() ? dialog.showMessageBox(w, { noLink: true, ...opts }) : dialog.showMessageBox({ noLink: true, ...opts });
  }

  // ---------- checking ----------

  /**
   * Fetch the feed and update the state. `dialogs`: 'all' (menu: also say "up to date" and errors),
   * 'offer' (settings button: only offer an update) or 'auto' (scheduled: offer once, not while busy,
   * not a skipped version).
   */
  function check({ dialogs = 'offer' } = {}) {
    if (!enabled) return Promise.resolve(state);
    if (checking) return checking;
    checking = (async () => {
      const ch = channel();
      publish({ status: 'checking', channel: ch, error: '' });
      const l = await lang();
      let feed = null;
      const errors = [];
      for (const url of feedUrls(ch)) {
        try {
          feed = openFeed(await fetchText(url), UPDATE_PUBLIC_KEYS);
          break;
        } catch (e) {
          errors.push(`${new URL(url, 'file:///').host || 'local'}: ${e.message}`);
        }
      }
      if (!feed) {
        publish({ status: 'error', error: errors.join('; ') || 'no update address' });
        if (dialogs === 'all') await say(l, 'error');
        return state;
      }
      const lastCheck = new Date().toISOString();
      settings.set({ lastUpdateCheck: lastCheck });
      const d = decide({ feed, current, key, skippedVersion: settings.get('skippedVersion'), lang: l, system: process.getSystemVersion(), allowHttp: /^http:\/\//.test(env.SKILLSLAB_UPDATE_FEED || '') });
      // A download for an older release than the feed now offers is no use any more.
      if (dl && dl.version !== d.latest && dl.status !== 'downloading') {
        dl = null;
        state.installOnQuit = false;
      }
      publish({ ...d, lastCheck, error: '' });
      if (d.status === 'available') {
        const auto = dialogs === 'auto';
        if (!auto || (!d.skipped && !prompted.has(d.latest) && !busy())) {
          prompted.add(d.latest);
          await offer(l);
        }
      } else if (dialogs === 'all') await say(l, 'none');
      return state;
    })().finally(() => {
      checking = null;
    });
    return checking;
  }

  const tr = (l, zh, en) => (l === 'en' ? en : zh);
  const osName = () => ({ darwin: 'macOS', win32: 'Windows' })[process.platform] || process.platform;
  const canInstall = () => mode === 'nsis' || mode === 'bundle';

  function howTo(l) {
    if (mode === 'nsis' || mode === 'bundle') return tr(l, '下载在后台进行，好了之后重启一下就完成安装，设置和数据都会保留。', 'It downloads in the background; a restart then finishes the install. Settings and data stay.');
    if (mode === 'open' && process.platform === 'darwin') return tr(l, '下载并校验后会打开安装包，把新版拖进「应用程序」替换旧版即可。若打开时提示「已损坏」，按 README 在终端运行一次 xattr 命令。', 'Once downloaded and verified, the dmg opens: drag the new app into Applications to replace this one. If macOS says it is damaged, run the xattr command from the README once.');
    if (portable) return tr(l, '下载新的 exe，替换现在这个文件即可，设置和数据不受影响。', 'Download the new exe and use it in place of this one; settings and data stay.');
    if (process.platform === 'win32') return tr(l, '下载后运行安装程序，设置和数据会保留。', 'Run the downloaded installer; settings and data stay.');
    return '';
  }

  /** The dialog that offers an update. */
  async function offer(l) {
    const s = state;
    if (dl?.version === s.latest && dl.status === 'ready') return readyPrompt(l);
    if (dl?.version === s.latest && dl.status === 'downloading') return;
    const inApp = !!s.asset && mode !== 'browser';
    const target = s.asset?.url || s.page;
    const first = inApp ? (canInstall() ? tr(l, '下载并安装', 'Download and install') : tr(l, '下载', 'Download')) : s.asset ? tr(l, '下载新版本', 'Download') : tr(l, '打开发布页', 'Open release page');
    const buttons = target ? [first, tr(l, '稍后', 'Later')] : [tr(l, '好', 'OK')];
    if (target && !s.required) buttons.push(tr(l, '跳过这个版本', 'Skip this version'));
    const notes = s.notes?.length ? `\n\n${tr(l, '更新内容', 'What’s new')}\n${s.notes.map((n) => `•  ${n}`).join('\n')}` : '';
    const lead = s.required
      ? tr(l, `你现在用的 ${current} 已不再支持，需要更新后继续使用。`, `${current} is no longer supported; please update to keep using the app.`)
      : tr(l, `你现在用的是 ${current}。`, `You have ${current}.`);
    const tail = s.needsSystem
      ? tr(l, `这个版本需要 ${osName()} ${s.needsSystem} 或更新的系统，这台电脑的系统版本是 ${process.getSystemVersion()}。`, `This version needs ${osName()} ${s.needsSystem} or later; this computer has ${process.getSystemVersion()}.`)
      : s.asset ? howTo(l) : target ? '' : tr(l, '这个版本没有适合这台电脑的安装包。', 'There is no download for this computer in this release.');
    const r = await box({
      type: 'info',
      buttons,
      defaultId: 0,
      cancelId: target ? 1 : 0,
      message: tr(l, `SkillsLab Studio ${s.latest} 可以更新了`, `SkillsLab Studio ${s.latest} is available`),
      detail: `${lead}${notes}\n\n${tail}`.trimEnd(),
    });
    if (!target) return;
    if (r.response === 0) {
      if (inApp) download().catch(() => {});
      else await open();
    } else if (r.response === 2) {
      settings.set({ skippedVersion: s.latest });
      publish({ skipped: true });
    }
  }

  async function say(l, what) {
    const opts = what === 'none'
      ? { type: 'info', buttons: [tr(l, '好', 'OK')], message: tr(l, '已经是最新版本', 'You’re up to date'), detail: tr(l, `SkillsLab Studio ${current}（${state.channel === 'beta' ? '测试版' : '正式版'}通道）`, `SkillsLab Studio ${current} (${state.channel} channel)`) }
      : { type: 'warning', buttons: [tr(l, '好', 'OK')], message: tr(l, '没能检查更新', 'Couldn’t check for updates'), detail: state.error || '' };
    await box(opts);
  }

  /** Open the download (or the release page) in the browser. */
  async function open() {
    const url = state.asset?.url || state.page;
    if (!url || !/^https:\/\//.test(url)) throw new Error('no download for this computer');
    await shell.openExternal(url);
    return url;
  }

  // ---------- downloading ----------

  /** Download (and on macOS stage) the offered version. Resolves when it is ready to install. */
  async function download() {
    const s = state;
    if (s.status !== 'available' || !s.asset) throw new Error('no update to download');
    if (mode === 'browser') return open();
    if (dl?.version === s.latest && (dl.status === 'downloading' || dl.status === 'ready')) return state;
    const version = s.latest;
    abort = new AbortController();
    dl = { version, status: 'downloading', got: 0, total: s.asset.size || 0 };
    publish();
    const l = await lang();
    try {
      const dir = path.join(updatesDir, version);
      let lastShown = 0;
      const file = await downloadAsset({
        asset: s.asset,
        dir,
        fetchImpl: (u, i) => net.fetch(u, i),
        signal: abort.signal,
        onProgress: ({ got, total }) => {
          dl = { ...dl, got, total };
          if (Date.now() - lastShown > 500) {
            lastShown = Date.now();
            publish();
          }
        },
      });
      let staged = null;
      if (mode === 'bundle') staged = await stageMac({ dmg: file, version, id: await bundleId({ app: bundlePath(execPath), run: rn }), dir, run: rn });
      dl = { ...dl, status: 'ready', file, staged, got: dl.total || dl.got };
      publish();
    } catch (e) {
      dl = e.cancelled ? null : { ...dl, status: 'error', error: e.message };
      publish();
      if (!e.cancelled) await box({ type: 'warning', buttons: [tr(l, '好', 'OK')], message: tr(l, '更新没能下载', 'The update could not be downloaded'), detail: e.message });
      return state;
    } finally {
      abort = null;
    }
    if (mode === 'open') {
      await shell.openPath(dl.file);
      await box({ type: 'info', buttons: [tr(l, '好', 'OK')], message: tr(l, `SkillsLab Studio ${version} 已下载并校验`, `SkillsLab Studio ${version} is downloaded and verified`), detail: howTo(l) });
      return state;
    }
    await readyPrompt(l);
    return state;
  }

  /** Downloaded and checked: restart now, or install when the user quits. */
  async function readyPrompt(l) {
    if (!dl || dl.status !== 'ready') return;
    if (mode === 'open') return shell.openPath(dl.file);
    const r = await box({
      type: 'info',
      buttons: [tr(l, '重启并安装', 'Restart and install'), tr(l, '退出时安装', 'Install on quit')],
      defaultId: 0,
      cancelId: 1,
      message: tr(l, `SkillsLab Studio ${dl.version} 已经下载好`, `SkillsLab Studio ${dl.version} is ready to install`),
      detail: busy()
        ? tr(l, '现在还有任务在运行（侦察、逆向或实验台生成），重启会中断它们。可以选「退出时安装」，下次退出 App 时自动装好。', 'Something is still running (scouting, reverse engineering or a Lab generation); restarting would stop it. Choose Install on quit to have it installed the next time you quit.')
        : tr(l, '重启只需要几秒钟，设置、工作区和技能都会保留。', 'Restarting takes a few seconds; settings, the workspace and skills stay.'),
    });
    if (r.response === 0) return install({ relaunch: true, confirmed: true });
    publish({ installOnQuit: true });
  }

  /** Stop a running download, or stop installing on quit. */
  function cancel() {
    if (abort) abort.abort();
    else publish({ installOnQuit: false });
    return state;
  }

  // ---------- installing ----------

  function launch(relaunch) {
    if (mode === 'nsis') launchNsis({ updatesDir, installer: dl.file, version: dl.version, from: current, relaunch, spawn: sp });
    else if (mode === 'bundle') launchMacSwap({ updatesDir, pid: process.pid, target: bundlePath(execPath), staged: dl.staged, version: dl.version, from: current, relaunch, spawn: sp });
    else throw new Error('this copy cannot install updates itself');
  }

  /** Install the downloaded version now: quits, installs, starts the new version. */
  async function install({ relaunch = true, confirmed = false } = {}) {
    if (!dl || dl.status !== 'ready') throw new Error('no update downloaded');
    if (mode === 'open') return shell.openPath(dl.file);
    if (!confirmed && busy()) {
      const l = await lang();
      const r = await box({
        type: 'warning',
        buttons: [tr(l, '仍然重启', 'Restart anyway'), tr(l, '退出时安装', 'Install on quit')],
        defaultId: 1,
        cancelId: 1,
        message: tr(l, '还有任务在运行', 'Something is still running'),
        detail: tr(l, '重启会中断正在进行的侦察、逆向或实验台生成。', 'Restarting stops the scouting, reverse engineering or Lab generation that is running.'),
      });
      if (r.response !== 0) return publish({ installOnQuit: true });
    }
    installing = true;
    try {
      launch(relaunch);
    } catch (e) {
      installing = false;
      throw e;
    }
    publish({ status: 'installing' });
    setImmediate(() => app.quit());
    return state;
  }

  // ---------- after an install ----------

  function whenLoaded(fn) {
    const w = win();
    if (!w || w.isDestroyed()) return setTimeout(() => whenLoaded(fn), 500).unref?.();
    if (w.webContents.isLoading()) w.webContents.once('did-finish-load', fn);
    else fn();
  }

  async function reportLast() {
    if (!last) return;
    const l = await lang();
    if (last.outcome === 'installed') return; // the settings card says "updated to …"
    const detail = last.outcome === 'rolled-back'
      ? tr(l, `新版本 ${last.version} 没能正常启动，已经换回 ${current}。`, `${last.version} did not start properly, so ${current} was put back.`)
      : tr(l, `更新到 ${last.version} 没有完成${last.note ? `：${last.note}` : '。'}`, `The update to ${last.version} did not finish${last.note ? `: ${last.note}` : '.'}`);
    const manual = last.mode === 'nsis' && last.installer && fs.existsSync(last.installer);
    const r = await box({
      type: 'warning',
      buttons: manual ? [tr(l, '打开安装程序', 'Open the installer'), tr(l, '好', 'OK')] : [tr(l, '好', 'OK')],
      defaultId: 0,
      cancelId: manual ? 1 : 0,
      message: tr(l, '更新没有装上', 'The update was not installed'),
      detail: `${detail}\n\n${tr(l, '可以稍后在「设置 → 更新」里再试，或从发布页手动下载。', 'You can try again later under Settings → Updates, or download it from the release page.')}`,
    });
    if (manual && r.response === 0) await shell.openPath(last.installer);
  }

  function start() {
    // Runs even with checking off: a version that was just installed must say it started, or the
    // macOS script puts the old one back.
    whenLoaded(() => {
      try {
        if (last?.outcome === 'installed') markStarted({ updatesDir, version: current, pending: last });
        cleanOld({ updatesDir, current, compare: compareVersions });
      } catch {}
      if (last) publish({ lastInstall: { outcome: last.outcome, version: last.version, from: last.from, note: last.note || '' } });
      reportLast().catch(() => {});
    });
    app.on('before-quit', () => {
      if (installing || !state.installOnQuit || dl?.status !== 'ready' || !canInstall()) return;
      installing = true;
      try {
        launch(false);
      } catch {}
    });
    if (!enabled) return;
    const tick = () => {
      if (!settings.get('autoCheckUpdates')) return;
      const lastCheck = Date.parse(settings.get('lastUpdateCheck') || '') || 0;
      if (Date.now() - lastCheck >= EVERY_MS) return check({ dialogs: 'auto' }).catch(() => {});
      // Found earlier while the user was busy: offer it now that they are not.
      if (state.status === 'available' && !state.skipped && !prompted.has(state.latest) && !busy()) {
        prompted.add(state.latest);
        lang().then(offer).catch(() => {});
      }
    };
    setTimeout(tick, FIRST_CHECK_MS).unref?.();
    setInterval(tick, TICK_MS).unref?.();
  }

  /** After the channel changes: forget what the old channel said. */
  function reset() {
    prompted.clear();
    if (abort) abort.abort();
    dl = null;
    return publish({ status: 'idle', channel: channel(), latest: undefined, notes: undefined, asset: undefined, page: undefined, required: false, skipped: false, error: '', installOnQuit: false });
  }

  return { start, check, open, download, install: () => install({ relaunch: true }), cancel, reset, state: () => state };
}
