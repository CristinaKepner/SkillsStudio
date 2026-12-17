import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { app } from 'electron';
import { LabStore } from '../src/main/lab/store.mjs';

export async function selftest({ win, settings }) {
  const store = new LabStore(settings.get('workspace'));
  const p = store.create({ brief: '产品展示', duration: 15 });
  p.plan = { director: { title: 'Demo', characters: [], settings: [] }, shots: [{ n: 1, executor: 'video', seconds: 5, what: '产品亮起', characters: [] }] };
  p.assets.bgm = { file: store.rel(p.id, 'v1-bgm.m4a') };
  p.assets.final = { file: store.rel(p.id, 'v2-film.mp4'), soundtrack: { mix: store.rel(p.id, 'v2-mix.wav'), preview: store.rel(p.id, 'preview.mp4'), passes: 1 } };
  store.save(p);
  const js = code => win.webContents.executeJavaScript(code);
  async function wait(code) {
    for (let i = 0; i < 120; i++) {
      if (await js(code)) return;
      await delay(60);
    }
    throw Error(`UI did not reach ${code}`);
  }
  const choose = mode => js(`document.querySelector('[data-music-mode="${mode}"]').click()`);
  await wait(`!!document.querySelector('[data-page="lab"]')`);
  await js(`if(window.i18n.lang==='en')window.i18n.toggle(); localStorage.setItem('sslab.lab','${p.id}');document.querySelector('[data-page="lab"]').click()`);
  await wait(`!!document.querySelector('.labitem') || !!document.querySelector('.filmcard')`);
  await js(`document.querySelector('.labitem')?.click()`);
  await wait(`document.querySelectorAll('button.node').length===8`);
  await js(`document.querySelectorAll('button.node')[5].click()`);
  await wait(`document.querySelector('[data-music-mode="video"]')?.getAttribute('aria-pressed')==='true'`);
  await choose('code2anything');
  await wait(`!!document.querySelector('.music-mode textarea')`);
  await js(`(()=>{const e=document.querySelector('.music-mode textarea');e.value='轻快电钢琴，转场跟随卡片滑动，片尾留白。'; e.dispatchEvent(new Event('change'));document.querySelectorAll('button.node')[6].click()})()`);
  await wait(`!!document.querySelector('.spcompose') && document.querySelectorAll('button.node')[6].getAttribute('aria-pressed')==='true'`);
  assert.equal(store.get(p.id).musicMode, 'code2anything');
  assert.equal(await js(`document.querySelector('.music-mode textarea').value`), '轻快电钢琴，转场跟随卡片滑动，片尾留白。');
  await js(`document.querySelector('[data-act="music-mode"]').click()`);
  await wait(`!!document.querySelector('.editbody')`);
  await js(`window.confirm=message=>{window.__estimate=message;return false};document.querySelector('.filmcard .chipbtn.dark').click()`);
  await wait(`window.__estimate?.includes('Code2Anything')`);
  assert.equal(await js(`window.sslab['lab:running']('${p.id}')`), false);
  if (process.env.MUSIC_UI_SCREENSHOT) {
    await delay(200);
    await fs.writeFile(process.env.MUSIC_UI_SCREENSHOT, (await win.webContents.capturePage()).toPNG());
  }
  await choose('video');
  await wait(`!document.querySelector('.music-mode textarea')`);
  assert.equal(store.get(p.id).musicMode, 'video');
  assert.equal(store.get(p.id).soundtrackPrompt, '轻快电钢琴，转场跟随卡片滑动，片尾留白。');
  await js(`document.querySelector('.botface[aria-label="打开导演对话"]').click()`);
  await wait(`!!document.querySelector('.bptabs button[aria-label="资产"]')`);
  await js(`document.querySelector('.bptabs button[aria-label="资产"]').click()`);
  await wait(`!!document.querySelector('.assetstab audio')`);
  const players = await js(`[...document.querySelectorAll('.assetstab audio')].map(a=>[a.src,a.getAttribute('aria-label')])`);
  assert.match(players[0][0], /v2-mix\.wav/);
  assert.match(players[0][1], /Code2Anything/);
  assert.match(players[1][0], /v1-bgm\.m4a/);
  assert.match(players[1][1], /未混入/);
  console.log('Music selection persists across Sound, Make, Cut and billing confirmation.');
  app.exit(0);
}
