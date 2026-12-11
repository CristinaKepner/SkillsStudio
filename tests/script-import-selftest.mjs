import { app, dialog } from 'electron';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

export async function selftest({ win }) {
  const csv = path.join(app.getPath('userData'), '示例分镜.csv');
  await fs.writeFile(csv, '镜号,场景,画面与动作,人物,对白与声音\n1,机舱,指针下降,小林,警报声');
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [csv] });
  const js = code => win.webContents.executeJavaScript(code);
  const wait = async code => {
    for (let i = 0; i < 100; i++) { if (await js(code)) return; await delay(50); }
    throw Error(`Import UI did not reach ${code}`);
  };
  await wait(`!!document.querySelector('[data-page="lab"]')`);
  await js(`if(window.i18n.lang!=='en')window.i18n.toggle();document.querySelector('[data-page="lab"]').click()`);
  const button = text => `[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)})`;
  await wait(`!!(${button('Import storyboard CSV')})`);
  await js(`${button('9:16')}.click();${button('Import storyboard CSV')}.click()`);
  await wait(`!!document.querySelector('.strip .shot')`);
  const project = await js(`window.sslab['lab:get'](localStorage.getItem('sslab.lab'))`);
  assert.equal(project.ratio,'9:16'); assert.equal(project.plan.shots[0].what,'指针下降');
  assert.equal(await js(`document.body.textContent.includes('Director edits locked')`),true);
  await js(`document.querySelector('.strip .shot').click()`);
  await wait(`!!document.querySelector('.shotpanel')`);
  assert.equal(await js(`document.querySelector('.shotpanel').textContent.includes('警报声')`), true);
  assert.equal(await js(`!!(${button('Generate video')})`), true);
  console.log('Imported a locked CSV through the real Lab UI; generation remains available.');
  app.exit(0);
}
