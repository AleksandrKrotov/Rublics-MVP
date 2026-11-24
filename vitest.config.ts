import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Юнит-тесты чистой логики (без БД и сети). Сценарные тесты — Playwright, tests/e2e.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    // unit — без сети; integration — с сетью (iss.moex.com)
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],
    testTimeout: 30_000,
    environment: "node",
  },
});
