import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// A packaged app runs native helpers outside app.asar. Development uses the source tree.
export function motionRuntimeRoot(env = process.env, resources = process.resourcesPath, development = process.defaultApp) {
  if (env.SKILLSSTUDIO_MOTION_RUNTIME) return env.SKILLSSTUDIO_MOTION_RUNTIME;
  if (resources && !development) return path.join(resources, 'runtime', 'remotion');
  return fileURLToPath(new URL('../../../runtime/remotion/', import.meta.url));
}

export const runtimeRoot = motionRuntimeRoot();

function browserCandidates(env) {
  if (env.SKILLSSTUDIO_MOTION_BROWSER) return [env.SKILLSSTUDIO_MOTION_BROWSER];
  if (process.platform === 'win32') {
    const roots = [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter(Boolean);
    return ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe'].flatMap(exe => roots.map(dir => path.join(dir, exe)));
  }
  if (process.platform === 'darwin') {
    return ['Google Chrome', 'Chromium', 'Microsoft Edge'].flatMap(name => ['/Applications', path.join(env.HOME || '/', 'Applications')].map(dir => path.join(dir, `${name}.app/Contents/MacOS/${name}`)));
  }
  return ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium'];
}

export function localRenderer(env = process.env) {
  const script = path.join(runtimeRoot, 'render.cjs');
  const files = [script, ...['@remotion/renderer', '@remotion/bundler', 'remotion', 'react', 'react-dom'].map(name => path.join(runtimeRoot, 'node_modules', name, 'package.json'))];
  if (!path.isAbsolute(script) || !files.every(file => fs.existsSync(file))) throw Error('缺少本地 Remotion 渲染器，请运行 npm ci --prefix runtime/remotion。');
  const browser = browserCandidates(env).find(file => path.isAbsolute(file) && fs.statSync(file, { throwIfNoEntry: false })?.isFile());
  if (!browser) throw Error('请安装 Chrome、Edge 或 Chromium，或设置 SKILLSSTUDIO_MOTION_BROWSER 指向浏览器可执行文件。');
  return { script, browser };
}
