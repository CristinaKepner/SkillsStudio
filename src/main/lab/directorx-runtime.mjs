import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { app } from 'electron';
import { LabStore } from './store.mjs';

const pending = new Map();
function launched({target, projectDir, runtimeDir, userData}) {
  const args = [...(app.isPackaged ? [] : [app.getAppPath()]), '--skillslab-stage', '--studio-project', projectDir];
  // A stage may outlive the Lab window. Its single-instance lock belongs to this project.
  const env = { ...process.env, DX_RUNTIME_DIR: runtimeDir, DX_USER_DATA: userData, DX_STUDIO_ASSET_CACHE:path.join(app.getPath('userData'),'cinemap-cloud-cache') };
  for (const key of ['ELECTRON_RUN_AS_NODE','DX_RENDERER_URL','DX_OFFICIAL_CORE','SKILLSLAB_SELFTEST']) delete env[key];
  const log = fs.openSync(path.join(userData, 'stage.log'), 'a', 0o600);
  try {
    const child = spawn(target, args, {env,stdio:['ignore',log,log],detached:true,windowsHide:true});
    child.unref();
    return child;
  } finally { fs.closeSync(log); }
}
function running(config) {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(config.runtimeDir, 'studio.ready'), 'utf8'));
    if (path.resolve(data.projectDir) !== config.projectDir || !Number.isInteger(data.pid) || data.pid <= 0 || !data.nodeId || !data.sceneId) return false;
    process.kill(data.pid, 0);
    return true;
  } catch { return false; }
}
export function createDirectorXRuntime(settings) {
  return async function ensureDirectorX(projectId, {focus = false} = {}) {
    const store = new LabStore(settings.get('workspace'));
    if (store.get(projectId).id !== projectId) throw new Error('实验不存在 / Unknown experiment');
    const projectDir = path.join(fs.realpathSync(store.dir(projectId)), 'stage.dxproj');
    const key = createHash('sha256').update(projectDir).digest('hex');
    const userData = path.join(app.getPath('userData'), 'directorx', key);
    const runtimeDir = path.join(userData, 'runtime');
    const root = app.isPackaged ? path.join(process.resourcesPath, 'directorx') : path.join(app.getAppPath(), 'vendor/directorx/apps/desktop/out');
    const config = { projectDir, runtimeDir, userData, mcpPath:path.join(root, 'mcp-server.mjs') };
    if (![config.mcpPath, path.join(root,'main.cjs')].every(file => fs.existsSync(file))) {
      throw new Error('缺少 3D 导演台。开发版请运行 npm run build:directorx。 / Build the 3D director with npm run build:directorx.');
    }
    const prior = pending.get(projectDir);
    if (prior) return prior;
    fs.mkdirSync(runtimeDir, {recursive:true, mode:0o700});
    const ready = running(config);
    if (ready && !focus) return config;
    const child = launched({...config, target:process.execPath});
    let failure;
    child.once('error', error => { failure = error; });
    if (ready) return config;
    const wait = (async () => {
      const deadline = Date.now() + 60_000;
      do {
        if (running(config)) return config;
        if (failure || child.signalCode || (child.exitCode !== null && child.exitCode !== 0)) throw new Error('3D 导演台启动失败 / 3D director failed to start. '+path.join(userData,'stage.log'));
        await delay(120);
      } while (Date.now() < deadline);
      throw new Error('3D 导演台尚未就绪 / 3D director did not become ready. '+path.join(userData,'stage.log'));
    })();
    pending.set(projectDir, wait);
    try { return await wait; } finally { pending.delete(projectDir); }
  };
}
