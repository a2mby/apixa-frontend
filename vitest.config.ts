import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    exclude: ["tests/stable.test.ts"],
  },
  resolve: {
    alias: [
      { find: /^apixa\/validation$/, replacement: resolve(root, "src/validation.ts") },
      { find: /^apixa\/react$/, replacement: resolve(root, "src/react/index.ts") },
      { find: /^apixa$/, replacement: resolve(root, "src/index.ts") },
      { find: "@apixa/core", replacement: resolve(root, "packages/core/src/index.ts") },
      {
        find: "@apixa/validation",
        replacement: resolve(root, "packages/validation/src/index.ts"),
      },
      {
        find: "@apixa/internal-shared",
        replacement: resolve(root, "packages/internal/shared/src/index.ts"),
      },
      { find: "@apixa/mocking", replacement: resolve(root, "packages/mocking/src/index.ts") },
      { find: "@apixa/react", replacement: resolve(root, "packages/react/src/index.ts") },
    ],
  },
});
