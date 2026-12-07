import { defineConfig } from "vitest/config";

// One test run for every package. Renderer component tests opt into jsdom per file; everything
// else runs in Node, which is where the core, gateway, flow and agent code runs in the app.
export default defineConfig({
  assetsInclude: ["**/*.glb"],
  test: {
    include: ["packages/*/test/**/*.test.ts", "apps/desktop/test/unit/**/*.test.ts"],
    environment: "node",
    testTimeout: 20_000,
    pool: "forks",
  },
});
