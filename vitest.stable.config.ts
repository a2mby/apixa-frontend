import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const website = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/stable.test.ts"],
  },
  resolve: {
    alias: [
      {
        find: /^apixa$/,
        replacement: resolve(website, ".cache/apixa-2.0.0/package/dist/index.js"),
      },
    ],
  },
});
