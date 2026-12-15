// End-to-end self test inside the real Electron app. Not shipped in the package.
// Run: SKILLSLAB_SELFTEST=$PWD/tests/electron-selftest.mjs SELFTEST_OUT=<dir> SELFTEST_PHASES=driver,ui,media,llm,scout electron .
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app } from 'electron';
import { runScout } from '../src/main/scout/agent.mjs';
import { distillSkill, writeSkillFolder, zipDir } from '../src/main/distill/distill.mjs';
import { importLocalFile } from '../src/main/media/fetch.mjs';
import { Store } from '../src/main/store.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = process.env.SELFTEST_OUT || path.join(HERE, '..', '.selftest');
const PHASES = (process.env.SELFTEST_PHASES || 'driver,ui').split(',');
const report = { started: new Date().toISOString(), phases: {} };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function assert(cond, msg) {
  if (!cond) throw new Error('assert: ' + msg);
}
function textOf(content) {
  return (Array.isArray(content) ? content : [{ type: 'text', text: content }]).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
}
function jpegSize(b64) {
  const b = Buffer.from(b64, 'base64');
  for (let i = 2; i < b.length - 9; ) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1];
    const len = b.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xc3) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
    i += 2 + len;
  }
  return null;
}

async function phaseDriver(ctx) {
  const { browser } = ctx;
  const asked = [];
  browser.confirm = async (q) => {
    asked.push(q);
    return false;
  };
  const tab = browser.openTab(null);
  await tab.wc.loadFile(path.join(HERE, 'fixtures', 'xlike.html'));
  await sleep(500);
  const r = {};
  const ex = async (name, input) => {
    const res = await browser.exec(name, input);
    r[name] = r[name] || [];
    r[name].push({ is_error: res.is_error, text: textOf(res.content).slice(0, 300) });
    return res;
  };
  let res = await ex('read_page', { filter: 'interactive' });
  const tree = textOf(res.content);
  const searchRef = (tree.match(/searchbox "Search query" \[(ref_\d+)\]/) || [])[1];
  const likeRef = (tree.match(/button "380 Likes\. Like" \[(ref_\d+)\]/) || [])[1];
  assert(searchRef && likeRef, 'refs found in tree:\n' + tree);
  res = await ex('left_click', { target: { type: 'ref', ref: searchRef } });
  assert(!res.is_error, 'click search');
  await ex('type', { text: 'seedance 一镜到底' });
  await ex('key', { text: 'Enter' });
  res = await ex('get_page_text', {});
  assert(textOf(res.content).includes('enter: seedance 一镜到底'), 'typed + Enter reached the page');
  res = await ex('screenshot', {});
  const img = res.content.find((b) => b.type === 'image');
  const size = jpegSize(img.source.data);
  assert(size && size.w === 1280 && size.h === 800, 'screenshot 1280x800, got ' + JSON.stringify(size));
  r.screenshotBytes = Buffer.from(img.source.data, 'base64').length;
  fs.writeFileSync(path.join(OUT, 'driver-screenshot.jpg'), Buffer.from(img.source.data, 'base64'));
  res = await ex('zoom', { region: [0, 0, 320, 200] });
  assert(!res.is_error && res.content[0].type === 'image', 'zoom image');
  res = await ex('find', { query: 'bottom of the page' });
  const bottomText = textOf(res.content);
  res = await ex('scroll', { target: { type: 'coordinate', x: 640, y: 400 }, scroll_direction: 'down', scroll_amount: 5 });
  assert(!res.is_error, 'scroll');
  // risky click must be gated and declined
  res = await ex('left_click', { target: { type: 'ref', ref: likeRef } });
  assert(res.is_error && asked.length === 1, 'like click gated');
  assert(tab.wc.getTitle() !== 'LIKED', 'like did not happen');
  // coordinate click on the like button also gated
  const pt = await browser.page(tab, 'resolve', { ref: likeRef });
  res = await ex('left_click', { target: { type: 'coordinate', x: pt.x, y: pt.y } });
  assert(res.is_error && asked.length === 2, 'coordinate like gated');
  res = await ex('navigate', { url: 'javascript:alert(1)' });
  assert(res.is_error, 'js scheme refused');
  res = await ex('navigate', { url: 'https://evil.example.com/' });
  assert(res.is_error, 'off-allowlist refused');
  res = await ex('left_click', { target: { type: 'ref', ref: 'ref_9999' } });
  assert(res.is_error && /stale or not found/.test(textOf(res.content)), 'stale ref error');
  res = await ex('left_click', { target: { type: 'coordinate', x: 5000, y: 10 } });
  assert(res.is_error, 'out of viewport refused');
  const posts = await browser.xPosts(5);
  assert(posts[0] && posts[0].handle === 'maker_ai' && posts[0].has_video && /status\/1890000000000000001$/.test(posts[0].url), 'x_posts parsed: ' + JSON.stringify(posts));
  // tabs
  res = await ex('new_tab', {});
  const st = res.content[0];
  assert(res.content.length === 1 && st.type === 'browser_state' && st.state_changes[0].type === 'tab_opened', 'new_tab state');
  res = await ex('list_tabs', {});
  assert(res.content[0].tabs.length === 2, 'two tabs');
  res = await ex('switch_tab', { tab_id: tab.id });
  assert(res.content[0].tabs.find((x) => x.active).tab_id === tab.id, 'switch');
  res = await ex('close_tab', { tab_id: st.state_changes[0].tab_id });
  assert(res.content[0].tabs.length === 1, 'close');
  r.asked = asked;
  r.find = bottomText;
  r.posts = posts;
  return r;
}

async function openPage(win, page) {
  const tab = ['scout', 'cands', 'skills'].indexOf(page);
  const nav = tab < 0 ? page : 'learn';
  await win.webContents.executeJavaScript(`document.querySelector('[data-page="${nav}"]').click()`);
  if (tab >= 0) await win.webContents.executeJavaScript(`document.querySelectorAll('#subnav .subtab')[${tab}].click()`);
}

async function phaseUi(ctx) {
  const { win } = ctx;
  const shots = [];
  await win.webContents.executeJavaScript(`window.sslab['settings:set']({ devMode: true })`);
  win.webContents.reload();
  await sleep(1500);
  for (const page of ['scout', 'cands', 'skills', 'library', 'settings']) {
    await openPage(win, page);
    await sleep(900);
    if (page === 'library') {
      await win.webContents.executeJavaScript(`(document.querySelector('.libitem')||{click(){}}).click()`);
      await sleep(700);
      await win.webContents.executeJavaScript(`[...document.querySelectorAll('.tabs .chip')].pop().click()`);
      await sleep(2500);
      const img2 = await win.webContents.capturePage();
      fs.writeFileSync(path.join(OUT, 'ui-library-remote.png'), img2.toPNG());
      const body = await win.webContents.executeJavaScript(`document.querySelector('#view').innerText.slice(0,400)`);
      shots.push({ page: 'library-remote', text: body });
      await win.webContents.executeJavaScript(`document.querySelectorAll('.tabs .chip')[0].click()`);
      await sleep(600);
    }
    if (page === 'cands') {
      await win.webContents.executeJavaScript(`(document.querySelector('.item')||{click(){}}).click()`);
      await sleep(1500);
    }
    const img = await win.webContents.capturePage();
    const f = path.join(OUT, `ui-${page}.png`);
    fs.writeFileSync(f, img.toPNG());
    const errs = await win.webContents.executeJavaScript(`document.getElementById('toast').className`);
    shots.push({ page, file: f, toast: errs });
  }
  return shots;
}

async function phaseMedia(ctx) {
  const { store, stepAnalyze } = ctx;
  const src = process.env.SELFTEST_VIDEO;
  assert(src && fs.existsSync(src), 'SELFTEST_VIDEO missing');
  // Pin a specific ffmpeg (the bundled one, in CI) instead of whatever is on the machine.
  if (process.env.SELFTEST_FFMPEG) ctx.settings.set({ ffmpegPath: process.env.SELFTEST_FFMPEG });
  const { candidate } = store.upsert({ file: src, source_label: path.basename(src), user_note: 'selftest: how is the plush texture and city-hopping structure made?' }, { origin: 'file' });
  const m = await importLocalFile(src, store.candDir(candidate.id));
  store.update(candidate.id, (x) => ({ ...x, media: { file: path.basename(m.file), method: 'local' }, status: 'downloaded' }));
  const t0 = Date.now();
  await stepAnalyze(candidate.id);
  const a = store.readJson(candidate.id, 'analysis.json');
  assert(a.shot_count >= 1 && a.frames.length >= 1, 'analysis');
  ctx.candId = candidate.id;
  return { ffmpeg: ctx.tools().ffmpeg, id: candidate.id, ms: Date.now() - t0, duration: a.duration, shots: a.shot_count, frames: a.frames.length, aspect: a.aspect, audio: a.audio };
}

async function phaseLlm(ctx) {
  const { store, stepReverse, client, settings } = ctx;
  const id = ctx.candId;
  assert(id, 'media phase first');
  const t0 = Date.now();
  await stepReverse(id, {});
  const c = store.read(id);
  const card = store.readJson(id, c.cards[0].file);
  assert(card.shots.length >= 1 && card.skill_draft.name, 'card');
  const t1 = Date.now();
  store.update(id, (x) => ({ ...x, review: { rating: 4, approved: true, notes: '重点学毛绒材质的提示词写法和城市切换的转场' } }));
  const cards = [{ card, source: c.source, review: store.read(id).review }];
  const { skill, model } = await distillSkill({ client: client(), model: settings.get('model'), cards, userNote: '做成一个可复用的「毛绒质感城市漫游」技能', language: 'Chinese', effort: 'medium' });
  const dir = writeSkillFolder({ root: store.skillsRoot(), skill, cards, model });
  const zip = zipDir(dir, path.join(OUT, `${skill.name}.zip`));
  return { reverse_ms: t1 - t0, distill_ms: Date.now() - t1, card_title: card.title, techniques: card.techniques.map((x) => x.name), skill: skill.name, files: fs.readdirSync(dir), zip, usage: c.cards[0].usage };
}

async function phaseScout(ctx) {
  const { browser, client, settings, store } = ctx;
  browser.confirm = async () => false;
  const events = [];
  const saved = [];
  const r = await runScout({
    client: client(),
    browser,
    brief: process.env.SELFTEST_BRIEF || 'AI video one-take camera transitions made with Seedance or Kling',
    model: settings.get('model'),
    effort: 'low',
    maxCandidates: 1,
    maxTurns: Number(process.env.SELFTEST_TURNS || 8),
    language: 'Chinese',
    onCandidate: async (c) => {
      saved.push(c);
      store.upsert({ ...c }, { origin: 'scout-selftest' });
      return 'Saved.';
    },
    askUser: async (q) => {
      events.push({ ask: q });
      return 'I cannot log in right now. Stop browsing and write the summary of what you saw.';
    },
    emit: (e) => {
      if (e.type !== 'usage') events.push(e);
    },
  });
  const shot = await browser.tab().wc.capturePage();
  fs.writeFileSync(path.join(OUT, 'scout-final.png'), shot.toPNG());
  return { saved, usage: r.usage, events: events.map((e) => ({ type: e.type, name: e.name, text: (e.text || e.input || e.ask || '').toString().slice(0, 400) })) };
}

async function phaseLive(ctx) {
  const { browser } = ctx;
  browser.confirm = async () => false;
  const out = {};
  const nav = await browser.exec('navigate', { url: process.env.SELFTEST_LIVE_URL || 'https://x.com/explore' });
  out.navigate = { is_error: nav.is_error, text: textOf(nav.content).slice(0, 300) };
  const shot = await browser.exec('screenshot', {});
  const im = shot.content.find((b) => b.type === 'image');
  if (im) fs.writeFileSync(path.join(OUT, 'live.jpg'), Buffer.from(im.source.data, 'base64'));
  const tree = await browser.exec('read_page', { filter: 'interactive' });
  out.tree = textOf(tree.content).slice(0, 2500);
  out.treeLines = textOf(tree.content).split('\n').length;
  const text = await browser.exec('get_page_text', {});
  out.pageText = textOf(text.content).slice(0, 800);
  out.posts = await browser.xPosts(5).catch((e) => String(e));
  out.ua = await browser.tab().wc.executeJavaScriptInIsolatedWorld(1999, [{ code: 'navigator.userAgent' }]);
  if (nav.is_error) throw Object.assign(new Error('navigate: ' + out.navigate.text), { partial: out });
  if (out.treeLines <= 5) throw Object.assign(new Error('accessibility tree empty'), { partial: out });
  return out;
}

// Screenshots for the README, taken from a workspace that already holds real data.
async function phaseShots(ctx) {
  const { win } = ctx;
  const out = [];
  win.setBounds({ x: 0, y: 0, width: 1440, height: 920 });
  await sleep(600);
  const shot = async (name) => {
    await sleep(900);
    const img = await win.webContents.capturePage();
    const f = path.join(OUT, `${name}.png`);
    fs.writeFileSync(f, img.toPNG());
    out.push(f);
  };
  const click = (sel) => win.webContents.executeJavaScript(`(document.querySelector(${JSON.stringify(sel)})||{click(){}}).click()`);
  const scroll = (sel, y) => win.webContents.executeJavaScript(`(document.querySelector(${JSON.stringify(sel)})||{}).scrollTop=${y}`);
  await openPage(win, 'cands');
  await sleep(600);
  await click('.item');
  await sleep(2500);
  await shot('candidate');
  for (const [y, name] of [[900, 'frames'], [2200, 'card'], [3200, 'shottable']]) {
    await scroll('.detail', y);
    await shot(name);
  }
  await openPage(win, 'skills');
  await sleep(900);
  await click('.skill details summary');
  await shot('skill');
  await openPage(win, 'library');
  await sleep(600);
  await click('.libitem');
  await sleep(900);
  await shot('library');
  await openPage(win, 'scout');
  await shot('scout');
  return out;
}

// Add one more reference through the home input and wait for its card (no approval).
async function phaseAddVideo(ctx) {
  const { win, settings } = ctx;
  settings.set({ devMode: false, autoReverse: true });
  win.webContents.reload();
  await sleep(1500);
  const file = process.env.SELFTEST_VIDEO;
  const http = await import('node:http');
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'video/mp4', 'content-length': fs.statSync(file).size });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const js = (code) => win.webContents.executeJavaScript(code);
  try {
    const r = JSON.parse(await js(`window.sslab['app:start']({ text: ${JSON.stringify(`http://127.0.0.1:${server.address().port}/ref.mp4 ${process.env.SELFTEST_NOTE || ''}`)} }).then(JSON.stringify)`));
    for (let i = 0; i < 360; i++) {
      await sleep(1000);
      const c = JSON.parse(await js(`window.sslab['cand:get'](${JSON.stringify(r.id)}).then(JSON.stringify)`));
      if (c.cards.length && !c.busy) return { id: r.id, title: c.cardsData[0].card.title };
      if (c.status === 'error') throw new Error(c.error);
    }
    throw new Error('timed out');
  } finally {
    server.close();
  }
}

// README screenshots: the home screen in both languages, then developer mode.
async function phaseReadme(ctx) {
  const { win, settings } = ctx;
  win.setBounds({ x: 0, y: 0, width: 1200, height: 820 });
  const js = (code) => win.webContents.executeJavaScript(code);
  const shot = async (name) => {
    await sleep(1200);
    fs.writeFileSync(path.join(OUT, `${name}.png`), (await win.webContents.capturePage()).toPNG());
  };
  const out = [];
  for (const lang of ['en', 'zh']) {
    settings.set({ devMode: false });
    await js(`localStorage.setItem('sslab.lang', '${lang}'); localStorage.setItem('sslab.page', 'home')`);
    win.webContents.reload();
    await sleep(1800);
    await js(`document.activeElement && document.activeElement.blur()`);
    await shot(`home-${lang}`);
    out.push(`home-${lang}`);
  }
  await js(`localStorage.setItem('sslab.lang', 'zh'); localStorage.setItem('sslab.page', 'library')`);
  win.webContents.reload();
  await sleep(1800);
  await js(`(document.querySelector('.libitem')||{click(){}}).click()`);
  await shot('library-zh');
  out.push('library-zh');
  settings.set({ devMode: true });
  await js(`localStorage.setItem('sslab.lang', 'en'); localStorage.setItem('sslab.page', 'cands')`);
  win.setBounds({ x: 0, y: 0, width: 1440, height: 900 });
  win.webContents.reload();
  await sleep(1800);
  await js(`(document.querySelector('.item')||{click(){}}).click()`);
  await sleep(1500);
  await shot('dev-candidate');
  await js(`(() => { const d = document.querySelector('.detail'); const h = [...d.querySelectorAll('h3')].find((x) => /Segment screening|片段筛选/.test(x.textContent)); if (h) d.scrollTop = h.offsetTop - 80; })()`);
  await shot('dev-screen');
  await js(`(document.querySelector('.detail')||{}).scrollTop = 1500`);
  await shot('dev-card');
  out.push('dev-candidate', 'dev-screen', 'dev-card');
  settings.set({ devMode: false });
  return out;
}

// Simple mode end to end: paste a link, wait for the result card, approve, get a skill.
async function phaseHome(ctx) {
  const { win, settings } = ctx;
  win.setBounds({ x: 0, y: 0, width: 1280, height: 860 });
  settings.set({ devMode: false, autoReverse: true });
  win.webContents.reload();
  await sleep(1500);
  const shot = async (name) => {
    await sleep(700);
    fs.writeFileSync(path.join(OUT, `${name}.png`), (await win.webContents.capturePage()).toPNG());
  };
  await shot('home-empty');
  const file = process.env.SELFTEST_VIDEO;
  assert(file && fs.existsSync(file), 'SELFTEST_VIDEO missing');
  const http = await import('node:http');
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'video/mp4', 'content-length': fs.statSync(file).size });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/reference.mp4`;
  const js = (code) => win.webContents.executeJavaScript(code);
  try {
    // type into the one input and press Enter, the way a person would
    await js(`(() => { const b = document.getElementById('homeinput'); b.value = ${JSON.stringify(url + ' 想学毛绒质感和城市切换')}; b.dispatchEvent(new Event('input')); b.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })()`);
    await sleep(2500);
    await shot('home-working');
    const t0 = Date.now();
    let id = null;
    for (let i = 0; i < 360; i++) {
      await sleep(1000);
      const list = JSON.parse(await js(`window.sslab['cand:list']().then(JSON.stringify)`));
      const c = list[0];
      id = c && c.id;
      if (c && c.cards && c.cards.length && !c.busy) break;
      if (c && c.status === 'error') throw new Error('pipeline error: ' + c.error);
    }
    const reverseMs = Date.now() - t0;
    await js(`document.querySelector('.result')`);
    await shot('home-result');
    const approve = await js(`(() => { const b = [...document.querySelectorAll('.result button.primary')][0]; if (!b) return 'no button'; b.click(); return b.textContent; })()`);
    const t1 = Date.now();
    let skill = null;
    for (let i = 0; i < 240; i++) {
      await sleep(1000);
      const c = JSON.parse(await js(`window.sslab['cand:get'](${JSON.stringify(id)}).then(JSON.stringify)`));
      if (c.skill) { skill = c.skill; break; }
      if (c.error && !c.distilling) throw new Error('distill error: ' + c.error);
    }
    assert(skill, 'skill produced');
    await sleep(1200);
    await shot('home-skill');
    const text = await js(`document.querySelector('.results').innerText.slice(0, 600)`);
    return { id, reverseMs, approveButton: approve, distillMs: Date.now() - t1, skill, text };
  } finally {
    server.close();
  }
}

// The add-a-link path: candidate -> download -> analyse, driven through the same IPC the UI uses.
async function phaseAddUrl(ctx) {
  const { win, settings } = ctx;
  settings.set({ autoReverse: false });
  const http = await import('node:http');
  const file = process.env.SELFTEST_VIDEO;
  assert(file && fs.existsSync(file), 'SELFTEST_VIDEO missing');
  const server = http.createServer((req, res) => {
    const st = fs.statSync(file);
    res.writeHead(200, { 'content-type': 'video/mp4', 'content-length': st.size });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/clip.mp4`;
  try {
    const call = (name, arg) => win.webContents.executeJavaScript(`window.sslab[${JSON.stringify(name)}](${JSON.stringify(arg)}).then(JSON.stringify, (e) => 'ERR ' + e.message)`);
    const added = JSON.parse(await call('cand:addUrl', { url, note: 'selftest add-url' }));
    const id = added.id;
    let c = null;
    for (let i = 0; i < 60; i++) {
      await sleep(1000);
      c = JSON.parse(await call('cand:get', id));
      if (['analyzed', 'error'].includes(c.status) && !c.busy) break;
    }
    assert(c && c.status === 'analyzed', `status ${c && c.status}: ${c && c.error}`);
    assert(c.media && c.media.method === 'http', 'downloaded over http');
    assert(c.analysisData.frames.length > 3, 'frames');
    const list = JSON.parse(await call('cand:list', undefined));
    assert(list.some((x) => x.id === id), 'listed');
    return { id, status: c.status, method: c.media.method, shots: c.analysisData.shot_count, frames: c.analysisData.frames.length };
  } finally {
    server.close();
  }
}

// The in-app updater's macOS half on the real tools: mount the release dmg, copy the app out,
// check bundle id, version (read from inside app.asar) and code signature. Nothing is swapped.
async function phaseUpdate() {
  const dmg = process.env.SELFTEST_DMG;
  assert(dmg && fs.existsSync(dmg), 'SELFTEST_DMG missing');
  const { execFile } = await import('node:child_process');
  const { stageMac, bundleId, bundlePath, rmrf } = await import('../src/main/update/install.mjs');
  const run = (cmd, args) => new Promise((ok, bad) => execFile(cmd, args, (e, stdout, stderr) => (e ? bad(new Error(`${cmd}: ${stderr || e.message}`)) : ok({ stdout, stderr }))));
  const own = bundlePath(process.execPath);
  assert(own, `not running from an app bundle: ${process.execPath}`);
  const id = await bundleId({ app: own, run });
  const dir = path.join(OUT, 'update-stage');
  rmrf(dir);
  const t0 = Date.now();
  const staged = await stageMac({ dmg, version: app.getVersion(), id, dir, run });
  const mounted = (await run('hdiutil', ['info'])).stdout.includes(dir);
  assert(!mounted, 'the dmg was left mounted');
  rmrf(dir); // a bundle with app.asar inside: the delete the updater does after an install
  assert(!fs.existsSync(dir), 'staged bundle not deleted');
  return { id, version: app.getVersion(), staged: path.relative(OUT, staged), ms: Date.now() - t0 };
}

export async function selftest(ctx) {
  fs.mkdirSync(OUT, { recursive: true });
  await sleep(1500);
  const map = { addvideo: phaseAddVideo, readme: phaseReadme, home: phaseHome, addurl: phaseAddUrl, shots: phaseShots, driver: phaseDriver, ui: phaseUi, media: phaseMedia, llm: phaseLlm, scout: phaseScout, live: phaseLive, update: phaseUpdate };
  let ok = true;
  for (const p of PHASES) {
    const t0 = Date.now();
    try {
      report.phases[p] = { ok: true, result: await map[p](ctx), ms: Date.now() - t0 };
      console.log(`PHASE ${p} OK (${Date.now() - t0} ms)`);
    } catch (e) {
      ok = false;
      report.phases[p] = { ok: false, error: String(e.stack || e), partial: e.partial || null, ms: Date.now() - t0 };
      console.log(`PHASE ${p} FAILED: ${e.stack || e}`);
    }
    fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  }
  console.log(ok ? 'SELFTEST OK' : 'SELFTEST FAILED');
  app.exit(ok ? 0 : 1);
}
