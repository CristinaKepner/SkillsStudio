import { app } from 'electron';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

export async function selftest({ win }) {
  const js = code => win.webContents.executeJavaScript(code);
  async function waitFor(code) {
    for (let i = 0; i < 120; i++) { if (await js(code)) return; await delay(100); }
    throw Error(`UI did not reach ${code}`);
  }
  await waitFor(`!!document.querySelector('[data-page="library"]')`);
  await js(`document.querySelector('[data-page="library"]').click()`);
  const button = `[...document.querySelectorAll('[role="tab"]')].find(b=>b.textContent.includes('Code2Anything'))`;
  await waitFor(`!!(${button})`);
  await js(`${button}.click()`);
  await waitFor(`document.querySelectorAll('.skillcard').length === 1`);
  await js(`document.querySelector('.skillcard').click()`);
  await waitFor(`document.querySelector('.skilldetail')?.textContent.includes('useCurrentFrame')`);
  assert.equal(await js(`${button}.getAttribute('aria-selected')`), 'true');
  const categories = await js(`window.sslab['lib:catalog']().then(c=>[...new Set(c.skills.map(s=>s.target))].sort())`);
  assert.deepEqual(categories, ['director','remotion']);
  console.log('Library category tab filters to the bundled animation skill and opens its instructions.');
  app.exit(0);
}
