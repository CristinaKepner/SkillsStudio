// Bridge between the sandboxed renderer and the main process. Only named calls cross it.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const CALLS = [
  'recon:open', 'recon:save', 'recon:close',
  'settings:get', 'settings:set', 'settings:onboard', 'settings:setKey', 'settings:testKey', 'settings:setScreenKey', 'settings:testScreen', 'tools:status', 'app:openExternal', 'app:pickDir', 'update:state', 'update:check', 'update:open', 'update:download', 'update:install', 'update:cancel',
  'app:start', 'cand:addPath', 'skill:fromCandidate',
  'scout:open', 'scout:start', 'scout:stop', 'scout:answer', 'scout:status',
  'cand:list', 'cand:get', 'cand:addUrl', 'cand:addFile', 'cand:run', 'cand:stop', 'cand:note', 'cand:review', 'cand:remove', 'cand:reveal',
  'skill:distill', 'skill:list', 'skill:install', 'skill:export', 'skill:reveal', 'skill:delete', 'skill:import', 'skill:classify', 'skill:setLabels',
  'lib:catalog', 'lib:read', 'lib:readLongform', 'lib:files', 'lib:install', 'lib:fork', 'lib:installedNames', 'lib:remote', 'lib:remoteInstall',
  'settings:setMediaKey', 'media:models',
  'traces:stats', 'traces:export', 'traces:clear', 'agent:status', 'agent:set', 'agent:preview', 'agent:copy', 'agent:installDesktop', 'agent:rotate', 'lab:openDirectorX', 'lab:create3d', 'lab:check3d', 'lab:checkAccept', 'lab:world3d', 'lab:openScene', 'lab:build3d', 'lab:buildWorld', 'lab:playScene', 'lab:list', 'lab:get', 'lab:create', 'lab:update', 'lab:addIngredient', 'lab:addVideo', 'lab:pickFootage', 'lab:addFootage', 'lab:removeFootage', 'lab:analyzeFootage', 'lab:packages', 'lab:cutSet', 'lab:cutMusic', 'lab:cut', 'lab:setIngredient', 'lab:removeIngredient',
  'lab:plan', 'lab:cancel', 'lab:continuity', 'lab:fixContinuity', 'lab:castSet', 'lab:castLock', 'lab:castFromShot', 'lab:castRedraw', 'lab:archetypes', 'lab:applyArchetype', 'lab:exportProject', 'lab:castFromAsset', 'lab:castToAsset', 'lab:settingToAsset', 'assets:list', 'assets:save', 'assets:remove', 'assets:setMain', 'assets:removeRef', 'assets:addRef', 'assets:describe', 'assets:sheet', 'lab:insights', 'lab:recommend', 'persona:get', 'persona:set', 'persona:forget', 'persona:reflect', 'lab:estimate', 'lab:chat', 'lab:generate', 'lab:stop', 'lab:running', 'lab:fork', 'lab:remove', 'lab:reveal', 'lab:export',
];

const api = {};
for (const name of CALLS) {
  api[name] = async (...args) => {
    const r = await ipcRenderer.invoke(name, ...args);
    if (!r.ok) throw new Error(r.error);
    return r.data;
  };
}
api.onEvent = (fn) => {
  const h = (_e, ev) => fn(ev);
  ipcRenderer.on('event', h);
  return () => ipcRenderer.removeListener('event', h);
};
api.platform = process.platform;
// Dropped files: the renderer gets a File object; only the preload can turn it into a path.
api.pathForFile = (file) => webUtils.getPathForFile(file);

contextBridge.exposeInMainWorld('sslab', api);
