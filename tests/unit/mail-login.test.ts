import { describe, expect, it } from "vitest";
import { auth as authConfig } from "@/config/economy";
import { checkSmtp } from "@/lib/login-code-logging";
import { loginCodeEmail } from "@/lib/mail/login-code-email";
import { smtpErrorSummary } from "@/lib/mail/smtp";
import { clientIpFromHeaders, normalizeEmail, otpSendSlots } from "@/lib/otp-send-limit";

describe("SMTP: отказ старта без почты не на localhost", () => {
  const creds = { SMTP_USER: "ajeabc", SMTP_PASSWORD: "secret" };

  it("логин и пароль заданы — SMTP", () => {
    expect(checkSmtp({ ...creds, DOMAIN: "rublics.com", NODE_ENV: "production" })).toEqual({ mode: "smtp" });
  });

  it("задана только одна переменная — ошибка", () => {
    const r = checkSmtp({ SMTP_USER: "ajeabc", DOMAIN: "http://localhost" });
    expect(r.mode).toBe("error");
    expect(r.mode === "error" && r.error).toContain("SMTP_PASSWORD");
  });

  it("без SMTP на сервере — сервер не стартует, причина понятна", () => {
    for (const env of [
      { DOMAIN: "rublics.com", BETTER_AUTH_URL: "https://rublics.com", NODE_ENV: "production" },
      { DOMAIN: "http://localhost", BETTER_AUTH_URL: "https://rublics.com", NODE_ENV: "production" },
      { NODE_ENV: "production" }, // адреса не заданы — локальность не доказана
      { BETTER_AUTH_URL: "https://rublics.com", NODE_ENV: "development" },
    ]) {
      const r = checkSmtp(env);
      expect(r.mode, JSON.stringify(env)).toBe("error");
      expect(r.mode === "error" && r.error).toContain("SMTP_USER");
    }
  });

  it("без SMTP локально — как раньше (консоль / LOG_LOGIN_CODES)", () => {
    expect(checkSmtp({ DOMAIN: "http://localhost", BETTER_AUTH_URL: "http://localhost", NODE_ENV: "production" })).toEqual({ mode: "local" });
    expect(checkSmtp({ BETTER_AUTH_URL: "http://localhost:3000", NODE_ENV: "development" })).toEqual({ mode: "local" });
    expect(checkSmtp({ NODE_ENV: "development" })).toEqual({ mode: "local" });
  });

  it("ошибка SMTP в логе — без адреса получателя", () => {
    const err = Object.assign(new Error("550 recipient kid@school.ru rejected"), { code: "EENVELOPE", responseCode: 550, command: "RCPT TO" });
    const s = smtpErrorSummary(err);
    expect(s).toBe("EENVELOPE 550 RCPT TO");
    expect(s).not.toContain("@");
  });
});

describe("письмо с кодом", () => {
  it("тема, код, срок и фраза — в тексте и HTML", () => {
    const m = loginCodeEmail("042917", authConfig.otpTtlSeconds);
    expect(m.subject).toBe("Код для входа в Рубликс");
    for (const body of [m.text, m.html]) {
      expect(body).toContain("042917");
      expect(body).toContain("Код действует 10 минут.");
      expect(body).toContain("Если вы не запрашивали код, просто проигнорируйте письмо.");
    }
    expect(loginCodeEmail("1", 60).text).toContain("1 минуту");
    expect(loginCodeEmail("1", 180).text).toContain("3 минуты");
  });

  it("в HTML попадают только цифры", () => {
    expect(() => loginCodeEmail("<b>1</b>", 600)).toThrow();
  });
});

describe("лимиты отправки кодов", () => {
  const limits = {
    perEmail: [{ windowSeconds: 3600, max: 5 }, { windowSeconds: 86400, max: 10 }],
    perIp: [{ windowSeconds: 3600, max: 100 }],
  };

  it("числа — в конфиге, разумные", () => {
    const { perEmail, perIp } = authConfig.otpSendLimits;
    expect(perEmail.length).toBeGreaterThan(0);
    expect(perIp.length).toBeGreaterThan(0);
    // Класс из 30 человек через один IP должен войти
    expect(Math.min(...perIp.map((w) => w.max))).toBeGreaterThanOrEqual(30);
    // Пауза между письмами не позволит превысить часовой лимит почты быстрее, чем за минуты
    expect(perEmail[0].max * authConfig.otpResendCooldownSeconds).toBeLessThanOrEqual(perEmail[0].windowSeconds);
  });

  it("счётчики по почте и IP, фиксированные окна", () => {
    const now = new Date("2026-11-26T10:37:12.345Z");
    const slots = otpSendSlots(" Kid@School.RU ", "203.0.113.7", now, limits);
    expect(slots.map((s) => s.key)).toEqual([
      "email:kid@school.ru:3600",
      "email:kid@school.ru:86400",
      "ip:203.0.113.7:3600",
    ]);
    expect(slots[0].windowStart.toISOString()).toBe("2026-11-26T10:00:00.000Z");
    expect(slots[0].expiresAt.toISOString()).toBe("2026-11-26T11:00:00.000Z");
    expect(slots[1].windowStart.toISOString()).toBe("2026-11-26T00:00:00.000Z");
    expect(slots.map((s) => s.max)).toEqual([5, 10, 100]);
  });

  it("без IP — только лимиты почты", () => {
    expect(otpSendSlots("a@b.ru", null, new Date(), limits)).toHaveLength(2);
  });

  it("почта нормализуется, IP — первый из X-Forwarded-For", () => {
    expect(normalizeEmail("  A@B.Ru ")).toBe("a@b.ru");
    expect(clientIpFromHeaders(new Headers({ "x-forwarded-for": "198.51.100.1, 10.0.0.1" }))).toBe("198.51.100.1");
    expect(clientIpFromHeaders(new Headers())).toBeNull();
    expect(clientIpFromHeaders(undefined)).toBeNull();
  });
});
