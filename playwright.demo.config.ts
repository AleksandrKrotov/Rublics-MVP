import { defineConfig, devices } from "@playwright/test";

/**
 * Сценарий демо-стенда (deploy/DEPLOY.md, «Демо-стенд») — на запущенном app-demo:
 * DEMO_MODE=1, база *_demo с котировками и свечами (worker-demo). Адрес — DEMO_BASE_URL (по умолчанию localhost:3100).
 *   pnpm test:e2e:demo
 */
export default defineConfig({
  testDir: "tests/e2e-demo",
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: {
    baseURL: process.env.DEMO_BASE_URL ?? "http://localhost:3100",
    locale: "ru-RU",
    timezoneId: "Europe/Moscow",
    trace: "retain-on-failure",
  },
  projects: [{ name: "mobile", use: { ...devices["Pixel 7"] } }],
});
