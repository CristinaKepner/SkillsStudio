// Exercise the shipped renderer in Chromium. Only the DOM helpers and IPC boundary are stubbed.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import test from 'node:test';

async function scenario() {
  const projects = ['A', 'B'].map((id, i) => ({ id, root: 'A', brief: id, version: i + 1, chat: [] }));
  const chats = new Map();
  let delayGet;
  const S = { state: { page: 'lab' }, $view: document.body, guard: fn => fn(), toast: () => {},
    h(tag, attrs, ...kids) {
      const el = document.createElement(tag);
      for (const [k, v] of Object.entries(attrs || {})) {
        if (k === 'html') el.innerHTML = v;
        else if (k === 'onclick' || k === 'value' || k === 'disabled') el[k] = v;
        else el.setAttribute(k, v);
      }
      el.append(...kids.flat(Infinity).filter(x => x != null));
      return el;
    },
    put: (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter(x => x != null)),
    api: { 'lab:list': async () => projects, 'lab:get': async id => {
      if (delayGet && id === 'A') await delayGet;
      return structuredClone(projects.find(p => p.id === id));
    }, 'lab:running': async () => false, 'lab:insights': async () => ({}),
    'lab:chat': id => new Promise(resolve => chats.set(id, resolve)) },
  };
  const $ = s => document.querySelector(s);
  const settle = () => new Promise(resolve => setTimeout(resolve, 0));
  const click = async el => { el.click(); await settle(); };
  const version = n => click(document.querySelectorAll('.ver')[n - 1]);
  const check = (ok, msg) => { if (!ok) throw new Error(msg); };
  const open = async () => { if ($('.botdock .botface')) await click($('.botdock .botface')); };
  const type = text => { const el = $('.bpinput input'); el.value = text; el.dispatchEvent(new Event('input')); };
  const send = async text => { type(text); await click($('[aria-label="Send"]')); };
  const event = fields => window.labOnEvent(S, { type: 'lab', id: 'A', ...fields });
  await window.renderLab(S);
  await click($('.labitem'));
  await open(); await send('message A'); type('draft A');
  await version(2); await open();
  check(!$('.bpfoot button').disabled, 'A pending disabled Send in B');
  check($('.bpinput input').value === '', 'B inherited draft A');
  await send('message B'); type('draft B');
  check(chats.has('B'), 'B chat did not start');
  event({ stage: 'job', status: 'running' });
  event({ stage: 'generate', item: 'clip:7', status: 'done' });
  event({ stage: 'trace', step: 'think', detail: 'trace A', status: 'running' });
  event({ stage: 'live', kind: 'agent', text: 'stream A', chars: 8 });
  check(!document.body.textContent.includes('stream A') && !$('.jobcard'), 'A event painted in B');
  await version(1);
  for (const text of ['trace A', 'stream A', 'Shot 7']) check(document.body.textContent.includes(text), `lost background ${text}`);
  check($('.bpinput input').value === 'draft A', 'lost draft A');
  let release;
  delayGet = new Promise(r => { release = r; });
  const stale = window.renderLab(S);
  await version(2); release(); await stale;
  check($('.bigbrief').value === 'B', 'late A render replaced B');
  chats.get('A')(); await settle(); await window.renderLab(S);
  check($('.bpfoot button').disabled, 'A completion cleared B busy');
  check($('.bpinput input').value === 'draft B', 'lost draft B');
  chats.get('B')(); await settle();
  check(!$('.bpfoot button').disabled, 'B stayed busy after completion');

  const plans = new Map();
  S.api['lab:plan'] = id => new Promise(resolve => plans.set(id, resolve));
  S.api['lab:recommend'] = async id => ({ items: [{ id, tags: [], title: `skill ${id}` }] });
  S.api['lab:insights'] = async id => ({ director: { text: `tip ${id}` } });
  projects.forEach(p => { p.assets = {}; });
  for (const [n, id] of [[1, 'A'], [2, 'B']]) {
    await version(n);
    check(!$('.stagepanel'), `${id} inherited another project's open station`);
    await click($('.pipe .node'));
    check($('.stagepanel').textContent.includes(`skill ${id}`), `wrong recommendations in ${id}`);
    check($('.stagepanel').textContent.includes(`tip ${id}`), `wrong insights in ${id}`);
    await click($('[aria-label="Redo this station"]'));
    check(plans.has(id), `plan ${id} did not start`);
  }
  plans.get('A')(); await settle(); await window.renderLab(S);
  check($('[aria-label="Redo this station"]').disabled, 'A plan completion cleared B station');
  plans.get('B')(); await settle();

  let finishFork;
  S.api['lab:fork'] = () => new Promise(resolve => { finishFork = resolve; });
  await click($('[aria-label="Branch"]')); await version(1);
  finishFork({ id: 'late branch' }); await settle();
  check($('.bigbrief').value === 'A', 'a late fork navigated away from A');
}

if (process.versions.electron) {
  const { app, BrowserWindow } = await import('electron');
  app.whenReady().then(async () => {
    const win = new BrowserWindow({ show: false });
    await win.loadFile(path.join(app.getPath('userData'), 'fixture.html'));
    const lab = await fs.readFile(new URL('../src/renderer/lab.js', import.meta.url), 'utf8');
    await win.webContents.executeJavaScript(`window.i18n = {lang:'en'}; ${lab}`);
    await win.webContents.executeJavaScript(`(${scenario})()`);
    app.exit(0);
  }).catch(err => { console.error(err); app.exit(1); });
} else {
  test('Lab keeps concurrent projects and delayed renders isolated', { skip: process.platform === 'linux' && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY }, async () => {
    const { default: electron } = await import('electron');
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lab-isolation-'));
    try {
      await fs.writeFile(path.join(dir, 'fixture.html'), '<!doctype html><body></body>');
      const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
      await promisify(execFile)(electron, [`--user-data-dir=${dir}`, fileURLToPath(import.meta.url)], { env, timeout: 30000 });
    } catch (err) { assert.fail(err.stderr || err.message); }
    finally { await fs.rm(dir, { recursive: true, force: true, maxRetries: 5 }); }
  });
}
