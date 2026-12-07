/** A render worker can receive a frozen scene and return frames, but cannot access the application API. */
import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("dxRender", {
  ready: () => ipcRenderer.invoke("previs-render:ready"),
  onStart: (callback: (request: unknown) => void) => {
    ipcRenderer.on("previs-render:start", (_event, request: unknown) =>
      callback(request),
    );
  },
  frame: (index: number, png: string) =>
    ipcRenderer.invoke("previs-render:frame", { index, png }),
  audio: (wav: ArrayBuffer | undefined, report: unknown) =>
    ipcRenderer.invoke("previs-render:audio", { wav, report }),
  done: (error?: string) => ipcRenderer.invoke("previs-render:done", { error }),
});
