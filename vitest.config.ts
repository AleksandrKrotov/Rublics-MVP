import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Юнит-тесты чистой логики (без БД и сети). Сценарные тесты — Playwright, tests/e2e.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    environment: "node",
  },
});
