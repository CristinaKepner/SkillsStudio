// Checking for a newer SkillsLab Studio and telling the user about it.
//
// The app fetches the signed feed for its channel (beta or stable) from the build's update address
// and, failing that, from the repository's `updates` branch; it trusts a copy only if a key in
// pubkey.mjs signed it. A newer version is offered in a dialog with what changed; the download opens
// in the browser. Automatic checks run a little after launch and then every few hours, never while
// a scout run, a pipeline job or a Lab generation is going, and never in dev or self-test runs.
//
// Test against a local feed: SKILLSLAB_UPDATE_FEED=/path/to/beta.json (or an http(s) URL; {channel}
// in it is replaced) checks even an unpackaged run. SKILLSLAB_NO_UPDATE=1 turns checking off.

import fs from 'node:fs';
import { app, dialog, net, shell } from 'electron';
import { openFeed, decide, assetKey, defaultChannel } from './feed.mjs';
import { UPDATE_PUBLIC_KEYS } from './pubkey.mjs';

export const REPO_FEED = (channel) => `https://raw.githubusercontent.com/CristinaKepner/SkillsStudio/updates/${channel}.json`;
const FIRST_CHECK_MS = 30 * 1000;
const TICK_MS = 60 * 60 * 1000;
const EVERY_MS = 6 * 60 * 60 * 1000;
const MAX_FEED_BYTES = 1 << 20;

/**
 * settings: the Settings store. defaults(): build-time defaults ({updateURL}). emit(ev): to the
 * renderer. win(): the main window. busy(): true while work is running that a dialog would interrupt.
 */
export function createUpdater({ settings, defaults, emit, win, busy = () => false }) {
  const current = app.getVersion();
  const env = process.env;
  const enabled = !env.SKILLSLAB_NO_UPDATE && !env.SKILLSLAB_SELFTEST && (!!env.SKILLSLAB_UPDATE_FEED || app.isPackaged) && UPDATE_PUBLIC_KEYS.length > 0;
  const portable = !!env.PORTABLE_EXECUTABLE_FILE; // set by the Windows portable launcher
  const key = assetKey({ platform: process.platform, arch: process.arch, portable, translated: !!app.runningUnderARM64Translation });

  let state = { enabled, current, channel: channel(), status: 'idle', lastCheck: settings.get('lastUpdateCheck') || '' };
  let checking = null;
  const prompted = new Set(); // versions already offered automatically this session

  function channel() {
    return settings.get('updateChannel') || defaultChannel(current);
  }

  function feedUrls(ch) {
    if (env.SKILLSLAB_UPDATE_FEED) return [env.SKILLSLAB_UPDATE_FEED.replaceAll('{channel}', ch)];
    const base = String(defaults().updateURL || '').trim();
    return [/^https:\/\//.test(base) ? `${base.replace(/\/+$/, '')}/${ch}.json` : null, REPO_FEED(ch)].filter(Boolean);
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

  function publish(patch) {
    state = { ...state, ...patch };
    emit({ type: 'update', state });
    return state;
  }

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
      const d = decide({ feed, current, key, skippedVersion: settings.get('skippedVersion'), lang: l, system: process.getSystemVersion() });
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

  function howTo(l) {
    if (process.platform === 'darwin') return tr(l, '下载后打开 dmg，把新版拖进「应用程序」替换旧版。若打开时提示「已损坏」，按 README 在终端运行一次 xattr 命令。', 'Open the downloaded dmg and drag the new app into Applications to replace the old one. If macOS says it is damaged, run the xattr command from the README once.');
    if (portable) return tr(l, '下载新的 exe，替换现在这个文件即可，设置和数据不受影响。', 'Download the new exe and use it in place of this one; settings and data stay.');
    if (process.platform === 'win32') return tr(l, '下载后运行安装程序，设置和数据会保留。', 'Run the downloaded installer; settings and data stay.');
    return '';
  }

  /** The dialog that offers an update. */
  async function offer(l) {
    const s = state;
    const target = s.asset?.url || s.page;
    const buttons = target ? [s.asset ? tr(l, '下载新版本', 'Download') : tr(l, '打开发布页', 'Open release page'), tr(l, '稍后', 'Later')] : [tr(l, '好', 'OK')];
    if (target && !s.required) buttons.push(tr(l, '跳过这个版本', 'Skip this version'));
    const notes = s.notes?.length ? `\n\n${tr(l, '更新内容', 'What’s new')}\n${s.notes.map((n) => `•  ${n}`).join('\n')}` : '';
    const lead = s.required
      ? tr(l, `你现在用的 ${current} 已不再支持，需要更新后继续使用。`, `${current} is no longer supported; please update to keep using the app.`)
      : tr(l, `你现在用的是 ${current}。`, `You have ${current}.`);
    const w = win();
    const opts = {
      type: 'info',
      buttons,
      defaultId: 0,
      cancelId: target ? 1 : 0,
      noLink: true,
      message: tr(l, `SkillsLab Studio ${s.latest} 可以更新了`, `SkillsLab Studio ${s.latest} is available`),
      detail: `${lead}${notes}\n\n${s.needsSystem ? tr(l, `这个版本需要 ${osName()} ${s.needsSystem} 或更新的系统，这台电脑的系统版本是 ${process.getSystemVersion()}。`, `This version needs ${osName()} ${s.needsSystem} or later; this computer has ${process.getSystemVersion()}.`) : s.asset ? howTo(l) : target ? '' : tr(l, '这个版本没有适合这台电脑的安装包。', 'There is no download for this computer in this release.')}`.trimEnd(),
    };
    const r = w && !w.isDestroyed() ? await dialog.showMessageBox(w, opts) : await dialog.showMessageBox(opts);
    if (!target) return;
    if (r.response === 0) await open();
    else if (r.response === 2) {
      settings.set({ skippedVersion: s.latest });
      publish({ skipped: true });
    }
  }

  async function say(l, what) {
    const w = win();
    const opts = what === 'none'
      ? { type: 'info', buttons: [tr(l, '好', 'OK')], message: tr(l, '已经是最新版本', 'You’re up to date'), detail: tr(l, `SkillsLab Studio ${current}（${state.channel === 'beta' ? '测试版' : '正式版'}通道）`, `SkillsLab Studio ${current} (${state.channel} channel)`) }
      : { type: 'warning', buttons: [tr(l, '好', 'OK')], message: tr(l, '没能检查更新', 'Couldn’t check for updates'), detail: state.error || '' };
    if (w && !w.isDestroyed()) await dialog.showMessageBox(w, opts);
    else await dialog.showMessageBox(opts);
  }

  /** Open the download (or the release page) in the browser. */
  async function open() {
    const url = state.asset?.url || state.page;
    if (!url || !/^https:\/\//.test(url)) throw new Error('no download for this computer');
    await shell.openExternal(url);
    return url;
  }

  function start() {
    if (!enabled) return;
    const tick = () => {
      if (!settings.get('autoCheckUpdates')) return;
      const last = Date.parse(settings.get('lastUpdateCheck') || '') || 0;
      if (Date.now() - last >= EVERY_MS) return check({ dialogs: 'auto' }).catch(() => {});
      // Found earlier while the user was busy: offer it now that they are not.
      if (state.status === 'available' && !state.skipped && !prompted.has(state.latest) && !busy()) {
        prompted.add(state.latest);
        lang().then(offer).catch(() => {});
      }
    };
    setTimeout(tick, FIRST_CHECK_MS);
    setInterval(tick, TICK_MS);
  }

  /** After the channel changes: forget what the old channel said. */
  function reset() {
    prompted.clear();
    return publish({ status: 'idle', channel: channel(), latest: undefined, notes: undefined, asset: undefined, page: undefined, required: false, skipped: false, error: '' });
  }

  return { start, check, open, reset, state: () => state };
}
