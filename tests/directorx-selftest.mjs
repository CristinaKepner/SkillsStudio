// SKILLSLAB_SELFTEST=<this file> SKILLSLAB_USER_DATA=<fresh directorx-selftest-* profile> <SkillsLab binary>
// Uses only the real Lab entry, embedded editor and authenticated project tools. Cloud fixtures require OSS access.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { app, BrowserWindow } from 'electron';
import { createStageTools } from '../src/main/lab/directorx-tools.mjs';

const openButton = '[data-testid=lab-directorx]';
const stageBack = '[data-testid=stage-back]';

async function until(check, message, timeout = 60000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = await check();
    if (value) return value;
    await delay(80);
  }
  throw new Error(message);
}

function evaluate(contents, fn, arg = null) {
  return contents.executeJavaScript('(' + fn.toString() + ')(' + JSON.stringify(arg) + ')');
}

async function click(contents, selector) {
  const point = await until(() => evaluate(contents, selector => {
    const target = document.querySelector(selector);
    if (!target || target.disabled) return false;
    target.scrollIntoView({block:'nearest', inline:'nearest'});
    const {x, y, width, height} = target.getBoundingClientRect();
    if (!width || !height) return false;
    const point = {x:Math.floor(x + width/2), y:Math.floor(y + height/2)};
    return target.contains(document.elementFromPoint(point.x,point.y)) && point;
  },selector), 'Control is not clickable: ' + selector);
  contents.focus();
  contents.sendInputEvent({type:'mouseMove', ...point});
  contents.sendInputEvent({type:'mouseDown', button:'left', clickCount:1, ...point});
  contents.sendInputEvent({type:'mouseUp', button:'left', clickCount:1, ...point});
}

function activeEditor(win) {
  // The editor must be a visible child of this exact native window.
  return win.contentView.children.find(child => child.webContents && child.webContents !== win.webContents &&
    !child.webContents.isDestroyed() &&
    child.getVisible() && child.getBounds().width > 0 &&
    /\/renderer\/index\.html/.test(child.webContents.getURL()));
}

async function activeScene(contents) {
  return evaluate(contents, async () => {
    const v = await window.dx.core.read({kind:'canvas.view'});
    const selected = document.querySelector('.stage-scene-strip [aria-pressed=true]');
    const node = v.nodes.find(n => n.type === 'scene.program');
    return selected && node.params.document.scenes.find(s => s.name === selected.textContent.trim())?.sceneId;
  });
}

async function search(contents, selector, value) {
  await click(contents,selector);
  await until(()=>evaluate(contents,selector=>document.activeElement === document.querySelector(selector),selector),
    'Input did not receive keyboard focus: ' + selector);
  await contents.insertText(value);
  await until(()=>evaluate(contents,({selector,value})=>document.querySelector(selector)?.value === value,{selector,value}),
    'Input did not retain text: ' + selector);
}

async function thumbnail(contents, selector) {
  try {
    return await until(() => evaluate(contents, selector => {
      const card = document.querySelector(selector);
      if (!card) return false;
      card.scrollIntoView({block:'nearest',inline:'nearest'});
      const image = card.querySelector('img');
      return image?.complete && image.naturalWidth > 0 && [image.naturalWidth,image.naturalHeight];
    },selector), 'No decoded image for ' + selector);
  } catch (error) {
    const state = await evaluate(contents,selector=>{
      const library=document.querySelector('[data-testid=stage-cinemap-library]');
      const panel=library?.querySelector('[role=tabpanel][data-state=active]');
      return {tab:library?.querySelector('[aria-selected=true]')?.textContent,
        query:panel?.querySelector('input[type=search]')?.value,card:panel?.querySelector(selector)?.innerText,
        status:panel?.querySelector('[role=alert], [role=status]')?.innerText?.slice(0,240),
        cards:panel?.querySelectorAll('.stage-library-card').length};
    },selector);
    throw new Error(error.message + ': ' + JSON.stringify(state));
  }
}

async function toolData(tools, name, args = {}) {
  const result = await tools.callTool(name,args);
  assert.ok(!result.isError, result.content[0]?.text?.slice(0,500));
  return result.structuredContent?.data ?? JSON.parse(result.content[0].text);
}

async function renderFrame(client) {
  const model = await toolData(client, 'previs_read');
  const receipt = await toolData(client, 'previs_preview', {
    projectId:model.projectId, branchId:model.branchId, expectedHead:model.head, commandId:randomUUID(),
    nodeId:model.nodeId, sceneId:model.scene.sceneId, expectedSceneRevision:model.scene.revision,
    timeUs:0, settings:{width:320,height:180,fps:24},
  });
  const jobId = receipt.value.jobId;
  await until(async () => {
    const result = await client.callTool('previs_job_status',{jobId});
    const status = result.structuredContent?.data?.jobs?.[0];
    assert.ok(!result.isError && status, 'Could not query the frozen render job');
    if (['failed','cancelled'].includes(status.state)) throw Error('Render ' + status.state + ': ' + JSON.stringify(status));
    if (status.state !== 'succeeded') return false;
    const image = result.content.find(c => c.type === 'image' && c.mimeType === 'image/png');
    assert.ok(image, 'Frame job succeeded without a local PNG');
    const bytes = Buffer.from(image.data,'base64');
    assert.equal(bytes.readUInt32BE(16),320);
    assert.equal(bytes.readUInt32BE(20),180);
    return true;
  }, 'Offscreen frame render timed out',90000);
  return jobId;
}

export async function selftest({win, settings, ensureDirectorX}) {
  const temp = process.env.SKILLSLAB_USER_DATA;
  assert.ok(temp && path.basename(temp).startsWith('directorx-selftest-'), 'Use a fresh directorx-selftest-* profile');
  const workspace = path.join(temp, 'workspace');
  settings.set({workspace,onboarded:true});
  const main = win.webContents;
  const tools = [];
  const native = BrowserWindow.getAllWindows().map(w => w.id);
  const extraWindows = [];
  const onWindow = (_event, w) => extraWindows.push(w.id);
  app.on('browser-window-created',onWindow);
  const oneWindow = () => {
    assert.deepEqual(BrowserWindow.getAllWindows().map(w=>w.id),native,'Opening or closing the stage changed the native windows');
    assert.deepEqual(extraWindows,[], 'A transient native window was created');
  };
  const open = async () => {
    await click(main,openButton);
    const view = await until(() => activeEditor(win),'Stage did not appear within the Lab window');
    await until(() => evaluate(view.webContents, selector=>!!document.querySelector(selector),stageBack), 'Missing stage Back control');
    oneWindow();
    return view.webContents;
  };
  const back = async (contents, project) => {
    await click(contents,stageBack);
    await until(() => !activeEditor(win), 'Back to canvas left the 3D stage covering the Lab');
    await until(() => evaluate(main,({project,selector}) => {
      const el=document.querySelector(selector), box=el?.getBoundingClientRect();
      return localStorage.getItem('sslab.lab') === project && box?.width > 0 &&
        document.activeElement === el && document.querySelector('.stagepanel .spinput input')?.value === 'Keep this canvas draft' &&
        el.contains(document.elementFromPoint(box.x + box.width/2,box.y + box.height/2));
    },{project,selector:openButton}), 'The Lab did not restore the same experiment, unsent draft and keyboard focus');
    oneWindow();
  };
  try {
    const project = await evaluate(main,()=>window.sslab['lab:create']({brief:'Embedded stage acceptance'}));
    await evaluate(main,id=>{
      localStorage.setItem('sslab.lab',id);
      localStorage.setItem('sslab.page','lab');
    },project.id);
    main.reload();
    await until(()=>evaluate(main,sel=>Boolean(document.querySelector(sel)),openButton).catch(()=>false),'Missing Lab toolbar');
    await click(main,'.pipe button.node');
    await search(main,'.stagepanel .spinput input','Keep this canvas draft');
    let editor = await open();
    const firstScene = await until(()=>activeScene(editor),'Missing initial scene');
    console.log('DIRECTORX SELFTEST: real Lab button opened the editor in the host window');
    const [width,height] = win.getContentSize();
    const originalBounds = activeEditor(win).getBounds();
    const [minWidth] = win.getMinimumSize();
    const newWidth = width > minWidth + 60 ? width - 60 : width + 60;
    win.setContentSize(newWidth,height);
    await until(()=> activeEditor(win)?.getBounds().width === originalBounds.width + newWidth - width,
      'Embedded stage did not resize with its host window');
    win.setContentSize(width,height);
    assert.ok(await evaluate(editor,()=>!!window.dx && !window.sslab), 'Editor must have only its project bridge');
    assert.ok(await evaluate(main,()=>!!window.sslab && !window.dx), 'Lab must have only the host bridge');
    await click(editor,'[data-testid=stage-tool-library]');
    await search(editor,'[data-testid=stage-cinemap-library] input[type=search]','kit:round_tree');
    const tree='[data-cloud-asset="kit:round_tree"]';
    assert.deepEqual(await thumbnail(editor,tree),[320,240]);
    await click(editor,tree + ' button');
    const treeId = await until(()=>evaluate(editor, async id=>{
      const view=await window.dx.core.read({kind:'canvas.view'});
      const scene=view.nodes.find(n=>n.type==='scene.program').params.document.scenes.find(s=>s.sceneId===id);
      const asset=scene.meshAssets?.find(a=>a.source==='Cinemap cloud / kit:round_tree');
      return asset && scene.objects.find(o=>o.assetId===asset.id)?.id;
    },firstScene),'Object card did not add a tree');

    const sceneTab='[data-testid=stage-cinemap-library] [role=tab]:last-child';
    await click(editor,sceneTab);
    await until(()=>evaluate(editor,selector=>document.querySelector(selector)?.getAttribute('aria-selected') === 'true',sceneTab),
      'The scene tab did not activate');
    await search(editor,'[data-testid=stage-cinemap-library] [role=tabpanel]:last-child[data-state=active] input[type=search]','in_room_std_film_dancehall');
    const dancehall='[data-testid=cinemap-import-in_room_std_film_dancehall]';
    const sceneThumb=await thumbnail(editor,dancehall);
    await fs.writeFile(path.join(temp,'cloud-scene-library.png'),(await win.capturePage()).toPNG());
    await click(editor,dancehall);
    const sceneId=await until(async()=>{
      const id=await activeScene(editor);
      return id && id!==firstScene && id;
    },'Imported scene did not become active',90000);
    const sceneStats=await evaluate(editor, async id=>{
      const v=await window.dx.core.read({kind:'canvas.view'});
      const scene=v.nodes.find(n=>n.type==='scene.program').params.document.scenes.find(s=>s.sceneId===id);
      const geometry=new Map();
      for (const mesh of scene.meshAssets) {
        const {mesh:data}=await window.dx.core.read({kind:'previs.mesh',projectId:v.projectId,hash:mesh.hash});
        geometry.set(mesh.id,data.indices.length / 3);
      }
      return {name:scene.name,objects:scene.objects.length,triangles:scene.objects.reduce((n,o)=>n+(geometry.get(o.assetId)??0),0)};
    },sceneId);
    assert.equal(sceneStats.objects,180);
    assert.ok(sceneStats.triangles>1000);
    console.log('DIRECTORX SELFTEST: cloud thumbnails, object placement and editable scene import passed');

    await back(editor,project.id);
    const config=await ensureDirectorX(project.id);
    assert.equal(config.projectDir,path.join(workspace,'lab',project.id,'stage.dxproj'));
    assert.ok(!activeEditor(win),'A background agent re-opened the stage');
    const originalTools=createStageTools(ensureDirectorX,project.id);
    tools.push(originalTools);
    const read=await toolData(originalTools,'previs_read');
    assert.equal(read.scene.sceneId,sceneId,'Agent focus must remain on the last edited scene');
    assert.equal((await toolData(originalTools,'previs_cloud_assets',{limit:1})).total,3553);
    const child=await evaluate(main,id=>window.sslab['lab:fork'](id,'verify embedded snapshot'),project.id);
    editor=await open();
    await until(async () => await activeScene(editor) === sceneId, 'Re-entry lost the selected scene');
    const childTools=createStageTools(ensureDirectorX,child.id);
    tools.push(childTools);
    await toolData(childTools,'previs_read');
    const childCfg=await ensureDirectorX(child.id);
    assert.notEqual(config.runtimeDir,childCfg.runtimeDir);
    assert.notEqual(config.projectDir,childCfg.projectDir);
    assert.equal(activeEditor(win)?.webContents.id,editor.id,'A background experiment displaced the foreground canvas');
    oneWindow();
    const childOriginal=await toolData(childTools,'previs_read',{sceneId:firstScene});
    assert.ok(childOriginal.scene.objects.some(o=>o.id===treeId),'Fork did not retain the source tree');
    console.log('DIRECTORX SELFTEST: canvas return, scene re-entry and a concurrent background Lab agent passed');
    // A fork snapshots the internal UUIDs too. Its separate socket/directory, plus stale-scope checks, isolates writes.
    const foreignWrite={projectId:randomUUID(),branchId:read.branchId,nodeId:read.nodeId,sceneId:read.scene.sceneId,
      expectedHead:read.head,expectedSceneRevision:read.scene.revision,commandId:randomUUID(),assetId:'kit:round_tree'};
    const forbidden=await childTools.callTool('previs_place_cloud_asset',foreignWrite);
    assert.ok(forbidden.isError,'An experiment accepted a write for a different project ID');
    const undo='button[aria-label="撤销"], button[aria-label="Undo"]';
    await click(editor,undo);
    await until(async()=>await activeScene(editor)===firstScene,'Undo did not restore the original scene');
    await click(editor,undo);
    await until(()=>evaluate(editor,async ({id,tree})=>{
      const v=await window.dx.core.read({kind:'canvas.view'});
      const scene=v.nodes.find(n=>n.type==='scene.program').params.document.scenes.find(s=>s.sceneId===id);
      return scene && !scene.objects.some(o=>o.id===tree);
    },{id:firstScene,tree:treeId}),'Undo did not remove the original tree');
    const childAfter=await toolData(childTools,'previs_read',{sceneId:firstScene});
    assert.ok(childAfter.scene.objects.some(o=>o.id===treeId),'Undo changed another experiment');
    await back(editor,project.id);
    const snapshot = await toolData(childTools,'previs_read');
    const placed = await toolData(childTools,'previs_place_cloud_asset',{
      projectId:snapshot.projectId,branchId:snapshot.branchId,nodeId:snapshot.nodeId,sceneId:snapshot.scene.sceneId,
      expectedHead:snapshot.head,expectedSceneRevision:snapshot.scene.revision,commandId:randomUUID(),
      assetId:'terrain:terrain-2d9625e9990f',position:[6,0,0],
    });
    const childWithTerrain = await toolData(childTools,'previs_read');
    const terrain = childWithTerrain.scene.objects.find(o=>o.id===placed.objectId);
    assert.ok(terrain && childWithTerrain.scene.meshAssets.some(m=>m.id===terrain.assetId),
      'Terrain placed by the Lab agent must have geometry owned by its experiment');
    assert.ok(!activeEditor(win), 'Agent placement covered the Lab canvas');
    console.log('DIRECTORX SELFTEST: isolated undo, mutation scope and cloud terrain placement passed');
    // Render workers may create hidden offscreen windows. They must never present new editor windows
    // or return media from the other experiment, even when both snapshots share stage UUIDs.
    app.off('browser-window-created',onWindow);
    let workerShown = false;
    const observeWorker = (_event, window) => {
      if (window.isVisible()) workerShown = true;
      window.once('show',()=>{workerShown=true;});
    };
    app.on('browser-window-created',observeWorker);
    try {
      const parentFrameTools = createStageTools(ensureDirectorX,project.id);
      const childFrameTools = createStageTools(ensureDirectorX,child.id);
      tools.push(parentFrameTools,childFrameTools);
      const [parentFrame,childFrame] = await Promise.all([renderFrame(parentFrameTools),renderFrame(childFrameTools)]);
      assert.notEqual(parentFrame,childFrame);
      const foreignJob = await parentFrameTools.callTool('previs_job_status',{jobId:childFrame});
      assert.ok(foreignJob.isError && !foreignJob.content.some(item=>item.type==='image'),
        'Parent experiment could see a child frame job');
      assert.ok(!workerShown && !activeEditor(win), 'Export revealed a background window or covered the Lab');
    } finally {
      app.off('browser-window-created',observeWorker);
    }
    await Promise.all(tools.splice(0).map(client=>client.close()));
    await evaluate(main,id=>window.sslab['lab:remove'](id),child.id);
    await until(async () =>
      !await fs.access(childCfg.projectDir).then(()=>true,()=>false) &&
      !await fs.access(path.join(childCfg.runtimeDir,'studio.ready')).then(()=>true,()=>false),
    'Removing the child experiment left a stage or a live runtime record');
    console.log('DIRECTORX SELFTEST OK: one native Lab window, cloud thumbnails, editable import, return and re-entry, independent agents and undo, concurrent per-experiment PNG renders', {sceneThumb,...sceneStats});
  } finally {
    app.off('browser-window-created',onWindow);
    await Promise.allSettled(tools.map(client=>client.close()));
  }
  // Quit normally so the host cleans up its embedded renderers and backend jobs.
  app.quit();
}
