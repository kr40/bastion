import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // server-only throws outside a React Server environment; tests are plain Node.
      "server-only": fileURLToPath(new URL("./src/test/empty.ts", import.meta.url)),
    },
  },
  test: {
    // Keep the module cache out of node_modules: a running `next dev` watches it,
    // and test runs writing there sent the dev server into a reload loop.
    fsModuleCachePath: path.join(os.tmpdir(), "outpost-vitest-cache"),
    include: ["src/**/*.test.ts"],
    testTimeout: 30_000,
  },
});
