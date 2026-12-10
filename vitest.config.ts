import { defineConfig } from "vitest/config";

// `apixa`, `apixa/react` and `apixa/validation` resolve to the pinned package in node_modules.
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
