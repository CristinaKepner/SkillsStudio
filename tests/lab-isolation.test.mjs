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
  const sent = [];
  let delayGet, currentRequest;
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
    'lab:chat': (id, { text, requestId }) => new Promise((resolve, reject) => {
      currentRequest = requestId;
      sent.push(text);
      const project = projects.find(p => p.id === id);
      project.chat.push({ role: 'user', text });
      chats.set(id, error => {
        if (error) return reject(error);
        project.chat.push({ role: 'agent', text: 'reply to ' + text });
        resolve(project);
      });
    }) },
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
  await send('second B');
  await send('remove B');
  type('third B');
  $('.bpinput input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  await settle();
  check(document.querySelectorAll('.umsg.queued').length === 3, 'missing queued messages');
  await click(document.querySelectorAll('.umsg.queued button')[1]);
  check(sent.length === 2, 'sent a concurrent turn');
  type('draft B');
  event({ stage: 'job', status: 'running' });
  event({ stage: 'generate', item: 'clip:7', status: 'done' });
  event({ stage: 'trace', step: 'think', detail: 'trace A', status: 'running' });
  event({ stage: 'live', kind: 'agent', text: 'stream A', chars: 8 });
  check(!document.body.textContent.includes('stream A') && !$('.jobcard'), 'A event painted in B');
  await version(1);
  for (const text of ['trace A', 'stream A', 'Shot 7']) check(document.body.textContent.includes(text), `lost background ${text}`);
  check(!$('.umsg.queued'), 'B queue leaked into A');
  check($('.bpinput input').value === 'draft A', 'lost draft A');
  let release;
  delayGet = new Promise(r => { release = r; });
  const stale = window.renderLab(S);
  await version(2); release(); await stale;
  check($('.bigbrief').value === 'B', 'late A render replaced B');
  chats.get('A')(); await settle(); await window.renderLab(S);
  check($('.amsg.live') && document.querySelectorAll('.umsg.queued').length === 2, 'A completion cleared B busy or queue');
  check(!$('.bpfoot button').disabled, 'B cannot accept follow-ups');
  check($('.bpinput input').value === 'draft B', 'lost draft B');
  chats.get('B')(); await settle();
  check(sent.join('|') === 'message A|message B|second B', 'wrong next turn');
  check(document.body.textContent.includes('reply to message B'), 'previous reply missing');
  chats.get('B')(); await settle();
  check(sent.slice(2).join('|') === 'second B|third B', 'wrong order or removed message sent');
  chats.get('B')(); await settle();
  check(!$('.amsg.live') && !$('.umsg.queued'), 'B stayed busy after completion');
  check($('.bpinput input').value === 'draft B', 'draining queue cleared draft');

  await send('failed turn');
  await send('after failure');
  chats.get('B')(new Error('IPC failed')); await settle();
  check(sent.at(-1) === 'after failure', 'failed request blocked the next turn');
  chats.get('B')(); await settle();

  let finishBuild;
  S.api['lab:build3d'] = () => new Promise(resolve => { finishBuild = resolve; });
  const build = window.labHost.build3d(S, 'B', 'build');
  await settle();
  await send('after build');
  check(sent.at(-1) === 'after failure', 'chat overlapped a build');
  finishBuild(); await build; await settle();
  check(sent.at(-1) === 'after build', 'build completion did not resume chat');
  chats.get('B')(); await settle();

  let receipt;
  const steers = [];
  S.api['lab:steer'] = (id, message) => new Promise(resolve => {
    steers.push({ id, ...message });
    receipt = resolve;
  });
  await send('active');
  await send('during startup');
  event({ id: 'B', stage: 'steering', requestId: 'obsolete', turnId: 'old' });
  check(!steers.length, 'stale turn took a queued message');
  event({ id: 'B', stage: 'steering', requestId: currentRequest, turnId: 'current' });
  await settle();
  check(steers[0]?.text === 'during startup', 'startup queue was not steered');
  await send('while busy');
  check(steers.length === 1, 'sent simultaneous steers');
  receipt(true); await settle();
  check(steers[1]?.text === 'while busy' && steers[1].turnId === 'current', 'missing second steer');
  chats.get('B')(); await settle();
  check(sent.at(-1) === 'active', 'replayed before receipt');
  receipt(true); await settle();
  check(sent.at(-1) === 'active' && !$('.umsg.queued'), 'replayed accepted steer');

  await send('last turn');
  event({ id: 'B', stage: 'steering', requestId: currentRequest, turnId: 'ending' });
  await settle();
  await send('missed turn');
  receipt(false); await settle();
  chats.get('B')(); await settle();
  check(sent.filter(text => text === 'missed turn').length === 1, 'late steer must start one new turn');
  chats.get('B')(); await settle();

  const plans = new Map();
  S.api['lab:plan'] = (id, { requestId }) => new Promise(resolve => {
    plans.set(id, resolve);
    event({ id, stage: 'steering', requestId, turnId: 'plan-' + id });
  });
  S.api['lab:recommend'] = async id => ({ items: [{ id, tags: [], title: `skill ${id}` }] });
  S.api['lab:insights'] = async id => ({ director: { text: `tip ${id}` } });
  projects.forEach(p => { p.assets = {}; });
  for (const [n, id] of [[1, 'A'], [2, 'B']]) {
    await version(n);
    check(!$('.stagepanel'), `${id} inherited another project's open station`);
    await click($('.pipe .node'));
    check($('.stagepanel').textContent.includes(`skill ${id}`), `wrong recommendations in ${id}`);
    check($('.stagepanel').textContent.includes(`tip ${id}`), `wrong insights in ${id}`);
    await click($('[data-act="redo"]'));
    check(plans.has(id), `plan ${id} did not start`);
  }
  await open();
  await send('keep the original light');
  check(steers.at(-1).turnId === 'plan-B', 'station replan did not receive chat steering');
  receipt(true); await settle();
  plans.get('A')(); await settle(); await window.renderLab(S);
  check($('[data-act="redo"]').disabled, 'A plan completion cleared B station');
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
