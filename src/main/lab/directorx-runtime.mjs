// The Lab owns one native editor view per open experiment. Detaching a view retains its drafts and
// undo history, and leaves the experiment's scoped MCP service available to the Lab director.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { app, session, WebContentsView } from 'electron';
import { LabStore } from './store.mjs';

const require = createRequire(import.meta.url);

function readyFile(config) {
  try { return JSON.parse(fs.readFileSync(path.join(config.runtimeDir, 'studio.ready'), 'utf8')); }
  catch { return null; }
}
function configure(settings, projectId) {
  const store = new LabStore(settings.get('workspace'));
  if (store.get(projectId).id !== projectId) throw new Error('实验不存在 / Unknown experiment');
  const projectDir = path.join(fs.realpathSync(store.dir(projectId)), 'stage.dxproj');
  const key = createHash('sha256').update(projectDir).digest('hex');
  const userData = path.join(app.getPath('userData'), 'directorx', key);
  const root = app.isPackaged ? path.join(process.resourcesPath, 'directorx') : path.join(app.getAppPath(), 'vendor/directorx/apps/desktop/out');
  return { projectDir, userData, root, runtimeDir:path.join(userData, 'runtime'), mcpPath:path.join(root, 'mcp-server.mjs') };
}
/** Clips the Lab prepared for a replicated case (reference/<file>), the one to share next first:
 *  the segment being built (three.nextPick), then the case's clip (three.reference). */
function preparedReference(settings, projectId) {
  try {
    const store = new LabStore(settings.get('workspace'));
    const three = store.get(projectId)?.three;
    return [three?.nextPick, three?.reference]
      .filter(file => file && path.basename(file) === file)
      .map(file => path.join(store.dir(projectId), 'reference', file))
      .filter(full => fs.existsSync(full));
  } catch { return []; }
}
// The Lab director's chat panel (440 px, see .botpanel) stays beside the stage on the right, so the
// person talks to the same director that plans the film. Narrow windows give the stage the whole width.
export const STAGE_DOCK = 440;
export function stageBounds(width, height) {
  const dock = width >= 1100 ? STAGE_DOCK : 0;
  return { x:0, y:0, width:width - dock, height };
}
function resize({owner, view}) {
  if (owner.isDestroyed()) return;
  const [width, height] = owner.getContentSize();
  view.setBounds(stageBounds(width, height));
}

export function createDirectorXRuntime(settings, { window, onReturn, onShow = () => {}, onSelection = () => {} }) {
  const sessions = new Map();
  const owners = new WeakSet();
  let active = null, focusRequest = 0;

  function detach(record) {
    if (active !== record) return;
    active = null;
    record.runtime.setVisible(false);
    if (!record.owner.isDestroyed()) {
      record.owner.contentView.removeChildView(record.view);
      record.owner.webContents.focus();
      onReturn(record.id);
    }
  }

  function close(record) {
    if (!record) return;
    if (record.closing) return record.closing;
    detach(record);
    record.closing = (async () => {
      try { await record.runtime.close(); }
      finally {
        if (!record.view.webContents.isDestroyed()) record.view.webContents.close({waitForBeforeUnload:false});
        if (sessions.get(record.config.projectDir) === record) sessions.delete(record.config.projectDir);
      }
    })();
    return record.closing;
  }

  function registerOwner(owner) {
    if (owners.has(owner)) return;
    owners.add(owner);
    owner.on('resize', () => { if (active?.owner === owner) resize(active); });
    // A reloaded Lab cannot keep the detached document from its previous navigation in focus.
    owner.webContents.on('did-start-navigation', details => {
      if (details.isMainFrame && !details.isSameDocument && active?.owner === owner) {
        ++focusRequest;
        detach(active);
      }
    });
    owner.once('closed', () => {
      ++focusRequest;
      for (const record of sessions.values()) if (record.owner === owner) void close(record);
    });
  }

  function open(config, id, owner) {
    const {projectDir, root, userData, runtimeDir, mcpPath} = config;
    const entry = path.join(root, 'editor-runtime.cjs');
    if (![mcpPath, entry].every(file => fs.existsSync(file)))
      throw new Error('缺少 3D 导演台。开发版请运行 npm run build:directorx。 / Build the director with npm run build:directorx.');
    fs.mkdirSync(runtimeDir, {recursive:true, mode:0o700});
    const old = readyFile(config);
    if (old && old.pid !== process.pid && Number.isInteger(old.pid) && old.pid > 0 && old.projectDir === projectDir) {
      let alive = false;
      try { process.kill(old.pid, 0); alive = true; } catch (e) { alive = e.code === 'EPERM'; }
      if (alive) throw new Error('请先关闭这个实验的旧版导演台窗口，再打开内嵌导演台。 / Close the previous director for this experiment first.');
    }
    fs.rmSync(path.join(runtimeDir, 'studio.ready'), {force:true});
    const { createEditorRuntime } = require(entry);
    const view = new WebContentsView({webPreferences:{
      session:session.fromPath(userData), preload:path.join(root, 'preload.cjs'),
      sandbox:true, contextIsolation:true, nodeIntegration:false, spellcheck:false,
    }});
    view.setBackgroundColor('#151619');
    const record = {id, config, owner, view, runtime:null, ready:null, closing:null};
    record.runtime = createEditorRuntime({
      owner, contents:view.webContents, projectDir, runtimeDir, userData,
      assetCache:path.join(app.getPath('userData'), 'cinemap-cloud-cache'),
      visible:() => active === record,
      // The Lab renderer opens the stage the usual way (so its layout follows); wait for it.
      show:async () => {
        if (active === record) return true;
        if (record.closing || owner.isDestroyed()) return false;
        onShow(record.id);
        for (let i = 0; i < 150 && active !== record && !record.closing; i++) await delay(100);
        return active === record;
      },
      preparedReference:() => preparedReference(settings, id),
      onSelection:selection => { if (active === record) onSelection(record.id, selection); },
      returnToLab:() => { if (active === record) { ++focusRequest; detach(record); } },
      onCoreExit:() => { void close(record); },
    });
    sessions.set(projectDir, record);
    registerOwner(owner);
    resize(record);
    view.webContents.once('render-process-gone', () => { void close(record); });
    view.webContents.once('destroyed', () => { void close(record); });
    const start = async () => {
      await record.runtime.start();
      while (!record.closing) {
        const data = readyFile(config);
        if (data?.pid === process.pid && data.projectDir === projectDir && data.nodeId && data.sceneId) return;
        await delay(80);
      }
      throw new Error('导演台已关闭 / The director was closed.');
    };
    let timer;
    const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('3D 导演台启动超时 / The director timed out during startup.')), 60_000); });
    record.ready = Promise.race([start(), timeout]).catch(async error => { await close(record); throw error; }).finally(() => clearTimeout(timer));
    return record;
  }

  async function ensureDirectorX(id, {focus = false} = {}) {
    const token = focus ? ++focusRequest : null;
    const config = configure(settings, id);
    const owner = window();
    if (!owner || owner.isDestroyed()) throw new Error('请先打开实验窗口 / Open the Lab first.');
    let record = sessions.get(config.projectDir);
    if (record?.closing) { await record.closing; record = sessions.get(config.projectDir); }
    record ??= open(config, id, owner);
    await record.ready;
    if (record.closing || owner.isDestroyed()) throw new Error('导演台已关闭 / The director was closed.');
    if (focus && token === focusRequest) {
      if (active !== record) {
        if (active) detach(active);
        active = record;
        owner.contentView.addChildView(record.view);
        resize(record);
        record.runtime.setVisible(true);
      }
      if (owner.isMinimized()) owner.restore();
      owner.focus();
      record.view.webContents.focus();
    }
    return config;
  }

  ensureDirectorX.closeProject = id => close(sessions.get(configure(settings, id).projectDir));
  ensureDirectorX.closeAll = () => { ++focusRequest; return Promise.all([...sessions.values()].map(close)); };
  return ensureDirectorX;
}
