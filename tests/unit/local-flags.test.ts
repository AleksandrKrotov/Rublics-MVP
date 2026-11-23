import { describe, expect, it } from "vitest";
import { checkLoginCodeLogging, checkTestHooks, isLocalAddress } from "@/lib/login-code-logging";

describe("локальные флаги (LOG_LOGIN_CODES, E2E_TEST_HOOKS) — только на localhost", () => {
  it("распознаёт локальные адреса", () => {
    for (const a of ["http://localhost", "localhost", "127.0.0.1:8080", "https://app.localhost", "[::1]"]) {
      expect(isLocalAddress(a), a).toBe(true);
    }
    for (const a of ["rublics.ru", "localhost.evil.ru", ":80", "localhost, rublics.ru", ""]) {
      expect(isLocalAddress(a), a).toBe(false);
    }
  });

  it("флаг выключен — проверка не мешает", () => {
    expect(checkLoginCodeLogging({ DOMAIN: "rublics.ru" }).enabled).toBe(false);
    expect(checkTestHooks({ DOMAIN: "rublics.ru" }).enabled).toBe(false);
  });

  it("локально — разрешено", () => {
    const env = { DOMAIN: "http://localhost", BETTER_AUTH_URL: "http://localhost", LOG_LOGIN_CODES: "true", E2E_TEST_HOOKS: "true" };
    expect(checkLoginCodeLogging(env)).toEqual({ enabled: true, ok: true });
    expect(checkTestHooks(env)).toEqual({ enabled: true, ok: true });
  });

  it("на сервере — отказ с причиной", () => {
    const env = { DOMAIN: "rublics.ru", BETTER_AUTH_URL: "https://rublics.ru", LOG_LOGIN_CODES: "true", E2E_TEST_HOOKS: "true" };
    const a = checkLoginCodeLogging(env);
    const b = checkTestHooks(env);
    expect(a.enabled && !a.ok && a.error).toContain("DOMAIN=rublics.ru");
    expect(b.enabled && !b.ok && b.error).toContain("E2E_TEST_HOOKS");
    // DOMAIN локальный, но адрес сайта — нет
    expect(checkTestHooks({ DOMAIN: "http://localhost", BETTER_AUTH_URL: "https://rublics.ru", E2E_TEST_HOOKS: "true" })).toMatchObject({
      ok: false,
    });
  });
});
