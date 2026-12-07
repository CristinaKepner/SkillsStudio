// Run inside SkillsLab Electron with a disposable SKILLSLAB_USER_DATA and credentials for the test release.
// Exercises the actual Lab button and project-scoped MCP against the installed 3D editor.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { app } from 'electron';
import { createDirectorXRuntime } from '../src/main/lab/directorx-runtime.mjs';
import { createStageTools } from '../src/main/lab/directorx-tools.mjs';

export async function selftest({win, settings}) {
  const temp = process.env.SKILLSLAB_USER_DATA;
  assert.ok(temp && path.basename(temp).startsWith('directorx-selftest-'), 'Use a fresh directorx-selftest-* profile');
  const workspace = path.join(temp, 'workspace');
  settings.set({workspace, onboarded:true});
  const js = s => win.webContents.executeJavaScript(s);
  const wait = async (check, msg) => {
    for (let i = 0; i < 600; i++) {
      if (await check()) return;
      await delay(100);
    }
    throw Error(msg);
  };
  const ensure = createDirectorXRuntime(settings);
  const pids = new Set();
  const sessions = [];
  let result = 1;
  try {
    const project = await js("window.sslab['lab:create']({brief:'3D asset smoke test'})");
    await js(`localStorage.setItem('sslab.lab', ${JSON.stringify(project.id)}); localStorage.setItem('sslab.page','lab')`);
    win.webContents.reload();
    const button = "document.querySelector('[data-testid=lab-directorx]')";
    await wait(() => js('Boolean('+button+')').catch(() => false), 'Missing director toolbar button');
    await js(button+'.click()');
    await wait(() => js(button+'?.disabled === false'), 'Toolbar launch did not finish');
    async function sessionFor(id) {
      const config = await ensure(id);
      const ready = JSON.parse(await fs.readFile(path.join(config.runtimeDir,'studio.ready'), 'utf8'));
      assert.equal(ready.projectDir, path.join(workspace, 'lab', id, 'stage.dxproj'));
      pids.add(ready.pid);
      const tools = createStageTools(ensure, id);
      sessions.push(tools);
      return async (name, args={}) => {
        const response = await tools.callTool(name,args);
        assert.ok(!response.isError, response.content[0]?.text?.slice(0,500));
        return response.structuredContent?.data ?? JSON.parse(response.content[0].text);
      };
    }
    const call = await sessionFor(project.id);
    const catalog = await call('previs_cloud_assets', {limit:1});
    assert.equal(catalog.total,3553);
    const receipt = [];
    for (const assetId of ['kit:round_tree','terrain:terrain-2d9625e9990f']) {
      const {projectId, branchId, nodeId, head, scene} = await call('previs_read');
      const r = await call('previs_place_cloud_asset', {projectId,branchId,nodeId,sceneId:scene.sceneId,
        expectedHead:head,expectedSceneRevision:scene.revision,commandId:randomUUID(),assetId,position:[receipt.length*6,0,0]});
      receipt.push(r.objectId);
    }
    async function checkObjects(read) {
      const {scene} = await read('previs_read');
      for (const id of receipt) {
        const placed = scene.objects.find(o => o.id === id);
        assert.ok(placed && scene.meshAssets.some(m => m.id === placed.assetId), 'Geometry must be project-owned');
      }
    }
    await checkObjects(call);
    // Branch the live project. Start its separate window, then read its independently stored stage and meshes.
    const child = await js(`window.sslab['lab:fork'](${JSON.stringify(project.id)},'verify snapshot')`);
    const childCall = await sessionFor(child.id);
    await checkObjects(childCall);
    assert.equal(pids.size,2);
    console.log('DIRECTORX SELFTEST OK: Lab button, two project windows, private catalog, placed model + terrain, live fork');
    result = 0;
  } finally {
    await Promise.allSettled(sessions.map(s => s.close()));
    for (const pid of pids) { try { process.kill(pid,'SIGTERM'); } catch {} }
    if (result === 0) app.exit(0);
  }
}
