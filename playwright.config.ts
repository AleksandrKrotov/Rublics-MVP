import { defineConfig, devices } from "@playwright/test";

/**
 * Сценарные тесты на запущенном Docker-стеке (docker compose up -d --build).
 * Нужны в .env: DOMAIN=http://localhost, LOG_LOGIN_CODES=true (код входа из логов app),
 * E2E_TEST_HOOKS=true (переключатель «биржа открыта/закрыта»).
 * Тесты создают новых игроков e2e-…@rublics.test в локальной базе.
 */
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1, // сценарии меняют общее состояние (переключатель биржи)
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  globalSetup: "./tests/e2e/global-setup.ts",
  globalTeardown: "./tests/e2e/global-teardown.ts",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost",
    locale: "ru-RU",
    timezoneId: "Europe/Moscow",
    trace: "retain-on-failure",
  },
  projects: [{ name: "mobile", use: { ...devices["Pixel 7"] } }],
});
