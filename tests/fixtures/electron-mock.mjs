// A stand-in for the parts of Electron the updater uses, for tests/update-flow.test.mjs. The test
// drives it through globalThis.__electronMock.
const m = (globalThis.__electronMock ||= { version: '1.0.0', userData: '', dialogs: [], answers: [], opened: [], paths: [], quits: 0, handlers: {} });
export const app = {
  getVersion: () => m.version,
  get isPackaged() { return true; },
  runningUnderARM64Translation: false,
  getLocale: () => 'zh-CN',
  getPath: () => m.userData,
  on: (ev, fn) => { (m.handlers[ev] ||= []).push(fn); },
  quit: () => { m.quits++; },
};
export const dialog = { showMessageBox: async (...a) => { const o = a[a.length - 1]; m.dialogs.push(o); return { response: m.answers.length ? m.answers.shift() : 1 }; } };
export const net = { fetch: (u, i) => fetch(u, i) };
export const shell = { openExternal: async (u) => { m.opened.push(u); }, openPath: async (p) => { m.paths.push(p); return ''; } };
