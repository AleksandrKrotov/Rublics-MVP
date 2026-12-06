import { describe, expect, it } from "vitest";
import { checkLoadtestAllowed } from "@/lib/loadtest-guard";

describe("нагрузочный seed (scripts/loadtest-seed.ts) — только стейджинг", () => {
  it("без LOADTEST_ALLOW=1 отказывает даже на стейджинге", () => {
    expect(checkLoadtestAllowed({ DOMAIN: "staging.rublics.com" }).ok).toBe(false);
    expect(checkLoadtestAllowed({ DOMAIN: "staging.rublics.com", LOADTEST_ALLOW: "true" }).ok).toBe(false);
  });

  it("на продакшене отказывает с любым флагом и в любой записи адреса", () => {
    for (const DOMAIN of ["rublics.com", "https://rublics.com/", "RUBLICS.COM", "rublics.com.", "www.rublics.com"]) {
      expect(checkLoadtestAllowed({ DOMAIN, LOADTEST_ALLOW: "1" }).ok, DOMAIN).toBe(false);
    }
    // DOMAIN подменили, а приложение смотрит на продакшен
    expect(
      checkLoadtestAllowed({ DOMAIN: "staging.rublics.com", BETTER_AUTH_URL: "https://rublics.com", LOADTEST_ALLOW: "1" }).ok,
    ).toBe(false);
  });

  it("без DOMAIN отказывает: не понять, где запущен", () => {
    expect(checkLoadtestAllowed({ LOADTEST_ALLOW: "1" }).ok).toBe(false);
  });

  it("стейджинг и localhost с флагом — можно", () => {
    expect(
      checkLoadtestAllowed({ DOMAIN: "staging.rublics.com", BETTER_AUTH_URL: "https://staging.rublics.com", LOADTEST_ALLOW: "1" }).ok,
    ).toBe(true);
    expect(checkLoadtestAllowed({ DOMAIN: "http://localhost", LOADTEST_ALLOW: "1" }).ok).toBe(true);
  });

  it("блокирует только точные rublics.com и www.rublics.com, а не похожие хосты", () => {
    for (const host of ["staging.rublics.com", "api.staging.rublics.com", "notrublics.com", "rublics.com.example", "www2.rublics.com"]) {
      expect(checkLoadtestAllowed({ DOMAIN: host, BETTER_AUTH_URL: `https://${host}`, LOADTEST_ALLOW: "1" }).ok, host).toBe(true);
    }
    for (const host of ["rublics.com", "www.rublics.com"]) {
      expect(checkLoadtestAllowed({ DOMAIN: "staging.rublics.com", BETTER_AUTH_URL: `https://${host}`, LOADTEST_ALLOW: "1" }).ok, host).toBe(false);
      expect(checkLoadtestAllowed({ DOMAIN: host, BETTER_AUTH_URL: "https://staging.rublics.com", LOADTEST_ALLOW: "1" }).ok, host).toBe(false);
    }
  });
});
