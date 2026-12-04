// The scout browser: a fixed-size window whose tabs are WebContentsViews, driven through the
// Chrome DevTools Protocol. It executes browser_toolset_20260801 member calls and returns
// tool_result content blocks. The user can watch, log in to X, and take over at any time.

import { BaseWindow, WebContentsView, session } from 'electron';
import { checkUrl, sanitizeUrlForModel, sanitizeTitle, riskOfElement, riskOfTyping } from './policy.mjs';
import { keyEvents, modifierMask } from './keys.mjs';
import { pageCall } from './pagescript.mjs';

export const VIEWPORT = { width: 1280, height: 800 };
const WORLD_ID = 1999;
const PARTITION = 'persist:scout';

export class ToolError extends Error {}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function chromeUA() {
  const v = process.versions.chrome || '140.0.0.0';
  return `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${v} Safari/537.36`;
}

export function scoutSession() {
  const s = session.fromPartition(PARTITION);
  if (!s.__sslabInit) {
    s.__sslabInit = true;
    s.setUserAgent(chromeUA());
    // Nothing the agent does should drop files on disk behind the user's back.
    s.on('will-download', (e) => e.preventDefault());
    s.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === 'fullscreen'));
  }
  return s;
}

export class ScoutBrowser {
  /**
   * @param {object} o
   * @param {() => string[]} o.allowedHosts
   * @param {(question: string) => Promise<boolean>} o.confirm  asks the user before risky actions
   * @param {(ev: object) => void} [o.onEvent]
   */
  constructor({ allowedHosts, confirm, onEvent }) {
    this.allowedHosts = allowedHosts;
    this.confirm = confirm;
    this.onEvent = onEvent || (() => {});
    this.win = null;
    this.tabs = new Map(); // tabId -> {view, wc}
    this.order = [];
    this.active = null;
    this.counter = 0;
    this.pending = []; // state_changes to report on the next successful result
    this.refused = 0;
    this.lastStateSig = '';
    this.media = []; // sniffed video URLs {url, mime, ts, pageUrl}
  }

  // ---------- window and tabs ----------

  ensureWindow() {
    if (this.win && !this.win.isDestroyed()) return this.win;
    this.win = new BaseWindow({
      width: VIEWPORT.width,
      height: VIEWPORT.height,
      useContentSize: true,
      resizable: false,
      maximizable: false,
      fullscreenable: false,
      title: 'SkillsLab Scout',
      backgroundColor: '#111111',
    });
    this.win.setContentSize(VIEWPORT.width, VIEWPORT.height);
    this.win.on('closed', () => {
      for (const t of this.tabs.values()) this.detach(t);
      this.win = null;
      this.tabs.clear();
      this.order = [];
      this.active = null;
      this.onEvent({ type: 'scout_window', open: false });
    });
    this.onEvent({ type: 'scout_window', open: true });
    return this.win;
  }

  show() {
    const w = this.ensureWindow();
    if (!this.tabs.size) this.openTab('https://x.com/home');
    w.show();
    w.focus();
  }

  isOpen() {
    return !!(this.win && !this.win.isDestroyed());
  }

  close() {
    if (this.isOpen()) this.win.close();
  }

  detach(t) {
    try {
      if (t.wc.debugger.isAttached()) t.wc.debugger.detach();
    } catch {}
    try {
      t.wc.close();
    } catch {}
  }

  openTab(url) {
    const win = this.ensureWindow();
    scoutSession();
    const view = new WebContentsView({
      webPreferences: {
        partition: PARTITION,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false,
      },
    });
    const id = `tab-${++this.counter}`;
    const wc = view.webContents;
    wc.setUserAgent(chromeUA());
    const tab = { id, view, wc };
    this.tabs.set(id, tab);
    this.order.push(id);
    view.setBounds({ x: 0, y: 0, width: VIEWPORT.width, height: VIEWPORT.height });
    win.contentView.addChildView(view);
    this.wireTab(tab);
    this.activate(id);
    if (url) {
      const c = checkUrl(url, this.allowedHosts());
      if (c.ok && c.url) wc.loadURL(c.url).catch(() => {});
    }
    return tab;
  }

  activate(id) {
    for (const [tid, t] of this.tabs) t.view.setVisible(tid === id);
    this.active = id;
    const t = this.tabs.get(id);
    if (t && this.isOpen()) this.win.setTitle(`SkillsLab Scout — ${t.wc.getTitle() || t.wc.getURL()}`);
  }

  closeTab(id) {
    const t = this.tabs.get(id);
    if (!t) return;
    if (this.isOpen()) this.win.contentView.removeChildView(t.view);
    this.detach(t);
    this.tabs.delete(id);
    this.order = this.order.filter((x) => x !== id);
    if (this.active === id) {
      const next = this.order[this.order.length - 1];
      if (next) this.activate(next);
      else this.active = null;
    }
  }

  wireTab(tab) {
    const { wc } = tab;
    const guard = (e, url) => {
      const c = checkUrl(url, this.allowedHosts());
      if (!c.ok) {
        e.preventDefault();
        this.refused += 1;
      }
    };
    wc.on('will-navigate', guard);
    wc.on('will-redirect', guard);
    wc.setWindowOpenHandler(({ url }) => {
      const c = checkUrl(url, this.allowedHosts());
      if (c.ok && c.url) {
        const t = this.openTab(c.url);
        this.pending.push({ type: 'tab_opened', tab_id: t.id });
      } else {
        this.refused += 1;
      }
      return { action: 'deny' };
    });
    wc.on('page-title-updated', () => {
      if (this.active === tab.id && this.isOpen()) this.win.setTitle(`SkillsLab Scout — ${wc.getTitle()}`);
    });
    try {
      wc.debugger.attach('1.3');
      wc.debugger.sendCommand('Network.enable').catch(() => {});
      wc.debugger.on('message', (_e, method, params) => {
        if (method !== 'Network.responseReceived') return;
        const r = params.response || {};
        const url = r.url || '';
        const mime = r.mimeType || '';
        if (/mpegurl|video\/mp4/i.test(mime) || /\.(m3u8|mp4)(\?|$)/i.test(url)) {
          if (/\/(vid|aud)\//.test(url) && /\.m4s(\?|$)/.test(url)) return;
          this.media.push({ url, mime, ts: Date.now(), pageUrl: wc.getURL(), tab: tab.id });
          if (this.media.length > 2000) this.media.splice(0, 500);
        }
      });
    } catch (err) {
      this.onEvent({ type: 'log', level: 'warn', text: `CDP attach failed: ${err.message}` });
    }
  }

  tab(tabId) {
    const id = tabId || this.active;
    if (!id) {
      const t = this.openTab('about:blank');
      return t;
    }
    const t = this.tabs.get(id);
    if (!t) throw new ToolError(`Unknown tab_id ${String(tabId).slice(0, 60)}. Use list_tabs to see open tabs.`);
    return t;
  }

  stateBlock({ force = false } = {}) {
    const tabs = this.order.map((id) => {
      const t = this.tabs.get(id);
      const entry = {
        tab_id: id,
        title: sanitizeTitle(t.wc.getTitle()),
        url: sanitizeUrlForModel(t.wc.getURL() || 'about:blank'),
      };
      if (id === this.active) entry.active = true;
      return entry;
    });
    const sig = JSON.stringify(tabs);
    const changes = this.pending.splice(0);
    if (!force && !changes.length && sig === this.lastStateSig) return null;
    this.lastStateSig = sig;
    const block = { type: 'browser_state', tabs };
    if (changes.length) block.state_changes = changes.filter((c) => tabs.some((t) => t.tab_id === c.tab_id));
    if (block.state_changes && !block.state_changes.length) delete block.state_changes;
    return block;
  }

  // ---------- low level helpers ----------

  async cdp(t, method, params) {
    if (!t.wc.debugger.isAttached()) t.wc.debugger.attach('1.3');
    return t.wc.debugger.sendCommand(method, params || {});
  }

  async page(t, cmd, arg) {
    const res = await t.wc.executeJavaScriptInIsolatedWorld(WORLD_ID, [{ code: pageCall(cmd, arg) }]);
    if (res && res.error) throw new ToolError(`Error: ${res.error}`);
    return res;
  }

  checkPoint(target) {
    if (!target || target.type !== 'coordinate') throw new ToolError('Error: this member needs a coordinate target {"type":"coordinate","x":..,"y":..}.');
    const x = Number(target.x);
    const y = Number(target.y);
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x >= VIEWPORT.width || y >= VIEWPORT.height) {
      throw new ToolError(`Error: [${target.x}, ${target.y}] is outside the ${VIEWPORT.width}x${VIEWPORT.height} viewport.`);
    }
    return { x: Math.round(x), y: Math.round(y) };
  }

  async point(t, target, { gate = false } = {}) {
    let x;
    let y;
    let info = null;
    if (target && target.type === 'ref') {
      if (typeof target.ref !== 'string') throw new ToolError('Error: ref target needs a "ref" string.');
      const r = await this.page(t, 'resolve', { ref: target.ref });
      ({ x, y, info } = r);
    } else {
      ({ x, y } = this.checkPoint(target));
      if (gate) info = (await this.page(t, 'at_point', { x, y })).info;
    }
    if (gate) {
      const risk = riskOfElement(info);
      if (risk) {
        const ok = await this.confirm(`Claude 想点击 ${risk}。这可能会修改你的 X 账号或公开发布内容。允许这一次吗？\nClaude wants to click ${risk}. Allow once?`);
        if (!ok) throw new ToolError(`Error: the user declined the click on ${risk}. The scout is read-only; do not like, repost, reply, follow or post.`);
      }
    }
    return { x, y, info };
  }

  async mouse(t, type, x, y, extra = {}) {
    await this.cdp(t, 'Input.dispatchMouseEvent', { type, x, y, ...extra });
  }

  async click(t, target, { button = 'left', count = 1, modifiers } = {}) {
    const mods = modifierMask(modifiers);
    const { x, y } = await this.point(t, target, { gate: true });
    await this.mouse(t, 'mouseMoved', x, y, { modifiers: mods });
    for (let i = 1; i <= count; i++) {
      await this.mouse(t, 'mousePressed', x, y, { button, clickCount: i, modifiers: mods });
      await this.mouse(t, 'mouseReleased', x, y, { button, clickCount: i, modifiers: mods });
    }
    await this.settle(t);
    const label = target.type === 'ref' ? `element ${target.ref}` : `(${x}, ${y})`;
    return label;
  }

  async settle(t, ms = 400) {
    await sleep(ms);
    const start = Date.now();
    while (t.wc.isLoadingMainFrame() && Date.now() - start < 8000) await sleep(150);
    // Client-rendered sites paint after the frame commits; wait for real content to appear.
    const until = Date.now() + 15000;
    let last = -1;
    while (Date.now() < until) {
      const n = await t.wc
        .executeJavaScriptInIsolatedWorld(WORLD_ID, [{ code: 'document.querySelectorAll("article,main a,button,[data-testid]").length' }])
        .catch(() => 99);
      if (n > 3 && n === last) break; // content present and no longer growing
      last = n;
      await sleep(500);
    }
  }

  async capture(t, rect) {
    const img = rect ? await t.wc.capturePage(rect) : await t.wc.capturePage();
    return img;
  }

  async screenshotBlock(t) {
    const img = await this.capture(t);
    const sized = img.resize({ width: VIEWPORT.width, height: VIEWPORT.height, quality: 'good' });
    return { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: sized.toJPEG(72).toString('base64') } };
  }

  // ---------- member dispatch ----------

  /**
   * Run one browser member call. Returns {content, is_error}.
   * Never throws for ordinary failures: errors become error results for the model.
   */
  async exec(name, input = {}) {
    try {
      const out = await this.run(name, input || {});
      return { content: out, is_error: false };
    } catch (err) {
      const text = err instanceof ToolError ? err.message : `Error: ${err && err.message ? err.message : String(err)}`;
      return { content: text.slice(0, 2000), is_error: true };
    }
  }

  withState(blocks, opts) {
    const s = this.stateBlock(opts);
    if (this.refused) {
      blocks.push({ type: 'text', text: `${this.refused} navigation(s) to sites outside the allowlist were blocked.` });
      this.refused = 0;
    }
    if (s) blocks.push(s);
    return blocks;
  }

  async run(name, input) {
    this.ensureWindow();
    const T = () => this.tab(input.tab_id);
    switch (name) {
      case 'navigate': {
        const c = checkUrl(input.url, this.allowedHosts());
        if (!c.ok) throw new ToolError(`Error: ${c.reason}`);
        const t = T();
        if (c.history === 'back') {
          if (!t.wc.navigationHistory.canGoBack()) throw new ToolError('Error: no earlier page in this tab.');
          t.wc.navigationHistory.goBack();
        } else if (c.history === 'forward') {
          if (!t.wc.navigationHistory.canGoForward()) throw new ToolError('Error: no later page in this tab.');
          t.wc.navigationHistory.goForward();
        } else if (c.history === 'reload') {
          t.wc.reload();
        } else {
          // Big single-page sites keep fetching long after the page is usable, so treat the
          // first paint as success and only fail when nothing renders at all.
          const ready = new Promise((resolve) => t.wc.once('dom-ready', () => resolve('ready')));
          const loaded = t.wc.loadURL(c.url).then(() => 'loaded', (e) => e);
          const res = await Promise.race([loaded, ready, sleep(45000).then(() => 'timeout')]);
          if (res === 'timeout') throw new ToolError(`Error: Navigation to ${sanitizeUrlForModel(c.url)} timed out after 45 seconds. The site may be slow or unreachable.`);
          if (res instanceof Error && !/ERR_ABORTED/.test(res.message)) {
            throw new ToolError(`Error: Navigation to ${sanitizeUrlForModel(c.url)} failed: ${res.message.slice(0, 200)}`);
          }
        }
        await this.settle(t, 1200);
        this.activate(t.id);
        const text = `Navigated to ${sanitizeUrlForModel(t.wc.getURL())} — ${sanitizeTitle(t.wc.getTitle())}`;
        return this.withState([{ type: 'text', text }], { force: true });
      }
      case 'screenshot': {
        const t = T();
        const img = await this.screenshotBlock(t);
        return this.withState([img, { type: 'text', text: 'Screenshot captured.' }]);
      }
      case 'zoom': {
        const t = T();
        const r = input.region;
        if (!Array.isArray(r) || r.length !== 4) throw new ToolError('Error: zoom needs region [x0, y0, x1, y1].');
        let [x0, y0, x1, y1] = r.map(Number);
        if ([x0, y0, x1, y1].some((v) => !Number.isFinite(v))) throw new ToolError('Error: region values must be numbers.');
        x0 = Math.max(0, Math.min(x0, VIEWPORT.width - 1));
        x1 = Math.max(x0 + 1, Math.min(x1, VIEWPORT.width));
        y0 = Math.max(0, Math.min(y0, VIEWPORT.height - 1));
        y1 = Math.max(y0 + 1, Math.min(y1, VIEWPORT.height));
        const rect = { x: Math.round(x0), y: Math.round(y0), width: Math.round(x1 - x0), height: Math.round(y1 - y0) };
        const img = await this.capture(t, rect);
        const scale = Math.min(4, 1280 / Math.max(rect.width, rect.height));
        const out = img.resize({ width: Math.max(1, Math.round(rect.width * scale)), height: Math.max(1, Math.round(rect.height * scale)), quality: 'best' });
        return [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: out.toJPEG(80).toString('base64') } }];
      }
      case 'left_click':
      case 'right_click':
      case 'middle_click':
      case 'double_click':
      case 'triple_click': {
        const t = T();
        const button = name === 'right_click' ? 'right' : name === 'middle_click' ? 'middle' : 'left';
        const count = name === 'double_click' ? 2 : name === 'triple_click' ? 3 : 1;
        const label = await this.click(t, input.target, { button, count, modifiers: input.modifiers });
        return this.withState([{ type: 'text', text: `Clicked ${label}.` }]);
      }
      case 'hover': {
        const t = T();
        const { x, y } = await this.point(t, input.target);
        await this.mouse(t, 'mouseMoved', x, y);
        await sleep(250);
        return this.withState([{ type: 'text', text: `Hovered at (${x}, ${y}).` }]);
      }
      case 'mouse_move': {
        const t = T();
        const { x, y } = this.checkPoint(input.target);
        await this.mouse(t, 'mouseMoved', x, y);
        return [{ type: 'text', text: `Moved pointer to (${x}, ${y}).` }];
      }
      case 'left_mouse_down':
      case 'left_mouse_up': {
        const t = T();
        const { x, y } = name === 'left_mouse_down' ? await this.point(t, input.target, { gate: true }) : this.checkPoint(input.target);
        await this.mouse(t, name === 'left_mouse_down' ? 'mousePressed' : 'mouseReleased', x, y, { button: 'left', clickCount: 1 });
        return this.withState([{ type: 'text', text: `${name === 'left_mouse_down' ? 'Pressed' : 'Released'} left button at (${x}, ${y}).` }]);
      }
      case 'left_click_drag': {
        const t = T();
        const a = this.checkPoint(input.from);
        const b = this.checkPoint(input.target);
        await this.mouse(t, 'mouseMoved', a.x, a.y);
        await this.mouse(t, 'mousePressed', a.x, a.y, { button: 'left', clickCount: 1 });
        for (let i = 1; i <= 8; i++) {
          await this.mouse(t, 'mouseMoved', Math.round(a.x + ((b.x - a.x) * i) / 8), Math.round(a.y + ((b.y - a.y) * i) / 8), { button: 'left' });
        }
        await this.mouse(t, 'mouseReleased', b.x, b.y, { button: 'left', clickCount: 1 });
        await this.settle(t);
        return this.withState([{ type: 'text', text: `Dragged from (${a.x}, ${a.y}) to (${b.x}, ${b.y}).` }]);
      }
      case 'scroll': {
        const t = T();
        const { x, y } = this.checkPoint(input.target);
        const dir = input.scroll_direction;
        const amt = Math.max(1, Math.min(10, Math.floor(Number(input.scroll_amount) || 3)));
        const d = amt * 120;
        const delta = { up: [0, -d], down: [0, d], left: [-d, 0], right: [d, 0] }[dir];
        if (!delta) throw new ToolError('Error: scroll_direction must be up, down, left or right.');
        await this.mouse(t, 'mouseWheel', x, y, { deltaX: delta[0], deltaY: delta[1] });
        await sleep(500);
        return [{ type: 'text', text: `Scrolled ${dir} ${amt} at (${x}, ${y}).` }];
      }
      case 'scroll_to': {
        const t = T();
        if (!input.target || input.target.type !== 'ref') throw new ToolError('Error: scroll_to needs a ref target.');
        const r = await this.page(t, 'scroll_to', { ref: input.target.ref });
        await sleep(300);
        return [{ type: 'text', text: r.text }];
      }
      case 'type': {
        const t = T();
        if (typeof input.text !== 'string') throw new ToolError('Error: type needs a text string.');
        const f = await this.page(t, 'focused', {});
        const risk = riskOfTyping(f.info);
        if (risk) {
          const ok = await this.confirm(`Claude 想在 ${risk} 里输入文字。允许吗？\nClaude wants to type into ${risk}. Allow?`);
          if (!ok) throw new ToolError('Error: the user declined typing into a compose box. The scout never posts or replies.');
        }
        await this.cdp(t, 'Input.insertText', { text: input.text.slice(0, 5000) });
        return [{ type: 'text', text: `Typed ${input.text.length} characters.` }];
      }
      case 'key': {
        const t = T();
        let events;
        try {
          events = keyEvents(input.text, input.repeat);
        } catch (e) {
          throw new ToolError(`Error: ${e.message}`);
        }
        if (/(^|\s|\+)enter$/i.test(String(input.text).trim()) || /(cmd|meta|ctrl)\+enter/i.test(String(input.text))) {
          const f = await this.page(t, 'focused', {});
          const risk = riskOfTyping(f.info);
          if (risk) {
            const ok = await this.confirm(`Claude 想在 ${risk} 里按回车（可能会发出内容）。允许吗？\nClaude wants to press Enter in ${risk}. Allow?`);
            if (!ok) throw new ToolError('Error: the user declined. The scout never posts or replies.');
          }
        }
        for (const ev of events) await this.cdp(t, 'Input.dispatchKeyEvent', ev);
        await this.settle(t, 300);
        return this.withState([{ type: 'text', text: `Pressed ${String(input.text).slice(0, 60)}.` }]);
      }
      case 'hold_key': {
        const t = T();
        const dur = Math.max(0, Math.min(30, Number(input.duration) || 0));
        let events;
        try {
          events = keyEvents(input.text, 1);
        } catch (e) {
          throw new ToolError(`Error: ${e.message}`);
        }
        const downs = events.filter((e) => e.type !== 'keyUp');
        const ups = events.filter((e) => e.type === 'keyUp');
        for (const ev of downs) await this.cdp(t, 'Input.dispatchKeyEvent', ev);
        await sleep(dur * 1000);
        for (const ev of ups) await this.cdp(t, 'Input.dispatchKeyEvent', ev);
        return [{ type: 'text', text: `Held ${String(input.text).slice(0, 40)} for ${dur}s.` }];
      }
      case 'wait': {
        const dur = Math.max(0, Math.min(30, Number(input.duration) || 0));
        await sleep(dur * 1000);
        return this.withState([{ type: 'text', text: `Waited ${dur}s.` }]);
      }
      case 'read_page': {
        const t = T();
        const r = await this.page(t, 'read_page', { filter: input.filter, depth: input.depth, ref: input.ref });
        return this.withState([{ type: 'text', text: r.text }]);
      }
      case 'find': {
        const t = T();
        const r = await this.page(t, 'find', { query: input.query });
        return [{ type: 'text', text: r.text }];
      }
      case 'get_page_text': {
        const t = T();
        const r = await this.page(t, 'get_page_text', {});
        return this.withState([{ type: 'text', text: r.text }]);
      }
      case 'form_input': {
        const t = T();
        if (!input.target || input.target.type !== 'ref') throw new ToolError('Error: form_input needs a ref target.');
        const r = await this.page(t, 'form_input', { ref: input.target.ref, value: input.value });
        return [{ type: 'text', text: r.text }];
      }
      case 'new_tab': {
        const t = this.openTab(null);
        t.wc.loadURL('about:blank').catch(() => {});
        this.pending.push({ type: 'tab_opened', tab_id: t.id });
        return [this.stateBlock({ force: true })];
      }
      case 'list_tabs':
        return [this.stateBlock({ force: true })];
      case 'switch_tab': {
        if (!this.tabs.has(input.tab_id)) throw new ToolError(`Error: unknown tab_id ${String(input.tab_id).slice(0, 60)}.`);
        this.activate(input.tab_id);
        return [this.stateBlock({ force: true })];
      }
      case 'close_tab': {
        if (!this.tabs.has(input.tab_id)) throw new ToolError(`Error: unknown tab_id ${String(input.tab_id).slice(0, 60)}.`);
        this.closeTab(input.tab_id);
        return [this.stateBlock({ force: true })];
      }
      default:
        throw new ToolError(`Error: ${name} is not enabled in this environment.`);
    }
  }

  // ---------- helpers used outside the toolset ----------

  async xPosts(limit = 20) {
    const t = this.tab();
    return (await this.page(t, 'x_posts', { limit })).posts || [];
  }

  currentUrl() {
    try {
      return this.tab().wc.getURL();
    } catch {
      return '';
    }
  }

  /**
   * Open a post in a hidden view of the same (logged-in) session and collect the video
   * variants from X's own GraphQL responses. Returns [{url, bitrate, content_type}] best first,
   * plus any HLS master playlists seen.
   */
  async resolveXVideo(postUrl, { timeoutMs = 20000 } = {}) {
    const c = checkUrl(postUrl, this.allowedHosts());
    if (!c.ok || !c.url) throw new Error(c.reason || 'bad url');
    const m = c.url.match(/\/status(?:es)?\/(\d+)/);
    const tweetId = m ? m[1] : null;
    const view = new WebContentsView({ webPreferences: { partition: PARTITION, sandbox: true, contextIsolation: true, backgroundThrottling: false } });
    scoutSession();
    const wc = view.webContents;
    const variants = new Map();
    const masters = new Set();
    const pendingBodies = new Map();
    const done = [];
    const collect = (obj) => {
      const stack = [obj];
      while (stack.length) {
        const o = stack.pop();
        if (!o || typeof o !== 'object') continue;
        if (Array.isArray(o)) {
          for (const x of o) stack.push(x);
          continue;
        }
        if (o.video_info && Array.isArray(o.video_info.variants)) {
          const owner = String(o.expanded_url || '');
          const matches = !tweetId || owner.includes(`/status/${tweetId}/`) || owner === '';
          if (matches) {
            for (const v of o.video_info.variants) {
              if (v && v.url) variants.set(v.url, { url: v.url, bitrate: v.bitrate || 0, content_type: v.content_type || '', duration_ms: o.video_info.duration_millis || null, aspect: o.video_info.aspect_ratio || null });
            }
          }
        }
        for (const k of Object.keys(o)) stack.push(o[k]);
      }
    };
    try {
      wc.debugger.attach('1.3');
      await wc.debugger.sendCommand('Network.enable');
      wc.debugger.on('message', (_e, method, params) => {
        if (method === 'Network.responseReceived') {
          const url = params.response?.url || '';
          if (/\/graphql\/.+\/(TweetDetail|TweetResultByRestId)/.test(url)) pendingBodies.set(params.requestId, url);
          if (/video\.twimg\.com\/.+\/pl\/[^/]+\.m3u8/.test(url) && !/\/(avc1|mp4a|hevc)\//.test(url)) masters.add(url);
        } else if (method === 'Network.loadingFinished' && pendingBodies.has(params.requestId)) {
          pendingBodies.delete(params.requestId);
          done.push(
            wc.debugger
              .sendCommand('Network.getResponseBody', { requestId: params.requestId })
              .then((b) => {
                const text = b.base64Encoded ? Buffer.from(b.body, 'base64').toString('utf8') : b.body;
                collect(JSON.parse(text));
              })
              .catch(() => {}),
          );
        }
      });
      // The view must have a size for X to render the player.
      view.setBounds({ x: 0, y: 0, width: VIEWPORT.width, height: VIEWPORT.height });
      await wc.loadURL(c.url).catch(() => {});
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        await sleep(500);
        await Promise.all(done);
        if (variants.size && Date.now() - start > 2500) break;
      }
      await Promise.all(done);
    } finally {
      try {
        wc.debugger.detach();
      } catch {}
      wc.close();
    }
    const mp4 = [...variants.values()].filter((v) => /mp4/.test(v.content_type) || /\.mp4(\?|$)/.test(v.url)).sort((a, b) => b.bitrate - a.bitrate);
    const hls = [...variants.values()].filter((v) => /mpegurl/i.test(v.content_type)).map((v) => v.url);
    return { mp4, hls: [...new Set([...hls, ...masters])] };
  }
}
