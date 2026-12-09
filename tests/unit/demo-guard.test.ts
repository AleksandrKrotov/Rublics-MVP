import { describe, expect, it } from "vitest";
import { assertDemoMode, checkDemoMode, databaseNameOf, isDemoMode } from "@/lib/demo/guard";
import { createDemoRateLimiter } from "@/lib/demo/rate-limit";

const DEMO_DB = "postgresql://rublics_demo:x@db:5432/rublics_demo";
const PROD_DB = "postgresql://rublics:x@db:5432/rublics";
const demoEnv = { DEMO_MODE: "1", DOMAIN: "demo.rublics.com", BETTER_AUTH_URL: "https://demo.rublics.com", DATABASE_URL: DEMO_DB };

describe("демо-стенд: защита (src/lib/demo/guard.ts)", () => {
  it("без DEMO_MODE=1 демо выключено — и на продакшене, и на демо-адресе", () => {
    expect(checkDemoMode({ ...demoEnv, DEMO_MODE: undefined })).toEqual({ enabled: false });
    expect(checkDemoMode({ ...demoEnv, DEMO_MODE: "true" })).toEqual({ enabled: false });
    expect(isDemoMode({ DOMAIN: "rublics.com", BETTER_AUTH_URL: "https://rublics.com", DATABASE_URL: PROD_DB })).toBe(false);
    expect(() => assertDemoMode({ DOMAIN: "rublics.com", DATABASE_URL: PROD_DB })).toThrow();
  });

  it("демо-сервис: демо-адрес и база *_demo — можно", () => {
    expect(checkDemoMode(demoEnv)).toEqual({ enabled: true, ok: true });
    expect(isDemoMode({ ...demoEnv, DOMAIN: "http://localhost", BETTER_AUTH_URL: "http://localhost:3100" })).toBe(true);
    expect(() => assertDemoMode(demoEnv)).not.toThrow();
  });

  it("DEMO_MODE=1 на адресе продакшена — отказ в любой записи адреса", () => {
    for (const host of ["rublics.com", "https://rublics.com/", "RUBLICS.COM", "rublics.com.", "www.rublics.com"]) {
      expect(isDemoMode({ ...demoEnv, DOMAIN: host }), host).toBe(false);
      expect(isDemoMode({ ...demoEnv, BETTER_AUTH_URL: `https://${host.replace(/^https?:\/\//, "")}` }), host).toBe(false);
    }
    expect(() => assertDemoMode({ ...demoEnv, BETTER_AUTH_URL: "https://rublics.com" })).toThrow(/продакшена/);
  });

  it("DEMO_MODE=1 с продовой базой — отказ, даже на демо-адресе", () => {
    expect(isDemoMode({ ...demoEnv, DATABASE_URL: PROD_DB })).toBe(false);
    expect(isDemoMode({ ...demoEnv, DATABASE_URL: "postgresql://u:p@db:5432/rublics_metrics" })).toBe(false);
    expect(isDemoMode({ ...demoEnv, DATABASE_URL: "postgresql://u:p@db:5432/rublics_demo_copy" })).toBe(false);
    expect(isDemoMode({ ...demoEnv, DATABASE_URL: undefined })).toBe(false);
  });

  it("без адреса — отказ: не понять, где запущено", () => {
    expect(isDemoMode({ ...demoEnv, DOMAIN: undefined })).toBe(false);
    expect(isDemoMode({ ...demoEnv, BETTER_AUTH_URL: "" })).toBe(false);
  });

  it("имя базы из строки подключения", () => {
    expect(databaseNameOf(DEMO_DB)).toBe("rublics_demo");
    expect(databaseNameOf("postgresql://u:p@db:5432/rublics_demo?schema=public")).toBe("rublics_demo");
    expect(databaseNameOf("не адрес")).toBeNull();
    expect(databaseNameOf(undefined)).toBeNull();
  });
});

describe("демо-стенд: лимит новых демо-игроков (src/lib/demo/rate-limit.ts)", () => {
  it("не больше perIp в час с одного IP, другой IP — свой счёт", () => {
    const limiter = createDemoRateLimiter({ perIp: 3, total: 100 });
    const t = 1_000_000;
    for (let i = 0; i < 3; i++) expect(limiter.take("10.0.0.1", t + i).ok).toBe(true);
    const denied = limiter.take("10.0.0.1", t + 10);
    expect(denied.ok).toBe(false);
    expect(denied.ok === false && denied.retryAfterSeconds).toBeGreaterThan(3500);
    expect(limiter.take("10.0.0.2", t + 10).ok).toBe(true);
  });

  it("через час окно освобождается; отказ ничего не расходует", () => {
    const limiter = createDemoRateLimiter({ perIp: 2, total: 100 });
    const t = 5_000_000;
    limiter.take("ip", t);
    limiter.take("ip", t + 1000);
    for (let i = 0; i < 5; i++) expect(limiter.take("ip", t + 2000 + i).ok).toBe(false);
    expect(limiter.take("ip", t + 60 * 60 * 1000 + 1).ok).toBe(true); // первый заход вышел из окна
    expect(limiter.take("ip", t + 60 * 60 * 1000 + 2).ok).toBe(false);
  });

  it("общий лимит со всех IP", () => {
    const limiter = createDemoRateLimiter({ perIp: 50, total: 3 });
    expect(limiter.take("a", 1).ok).toBe(true);
    expect(limiter.take("b", 2).ok).toBe(true);
    expect(limiter.take("c", 3).ok).toBe(true);
    expect(limiter.take("d", 4).ok).toBe(false);
  });

  it("без IP — общий счёт «неизвестных», а не обход лимита", () => {
    const limiter = createDemoRateLimiter({ perIp: 1, total: 100 });
    expect(limiter.take(null, 1).ok).toBe(true);
    expect(limiter.take(null, 2).ok).toBe(false);
  });
});
