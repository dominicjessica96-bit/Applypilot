import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(
        new URL("./tests/stubs/server-only.ts", import.meta.url),
      ),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    setupFiles: ["./tests/setup.ts"],
    // Each worker applies migrations to its own embedded database, which can
    // take longer than the default timeout when several start at once. The
    // project often lives on a synced folder, so allow a generous window.
    hookTimeout: 90_000,
    testTimeout: 30_000,
    // Each file gets a clean module registry and its own embedded database.
    isolate: true,
    restoreMocks: true,
  },
});
