import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));

/** React Refresh injects an inline preamble in dev; the packaged page keeps the strict policy. */
const devCsp = (): Plugin => ({
  name: "dx-dev-csp",
  apply: "serve",
  transformIndexHtml: (html) => html.replace("script-src 'self'", "script-src 'self' 'unsafe-inline' http://localhost:5173"),
});

// The renderer: React + React Flow, built into out/renderer and loaded from file:// by Electron.
export default defineConfig({
  root: `${here}src/renderer`,
  base: "./",
  assetsInclude: ["**/*.glb"],
  plugins: [react(), devCsp()],
  build: { outDir: `${here}out/renderer`, emptyOutDir: true, target: "chrome130", sourcemap: true,
    rollupOptions: { input: { app: `${here}src/renderer/index.html`, previs: `${here}src/renderer/previs-render.html` } } },
  server: { port: 5173, strictPort: true },
});
