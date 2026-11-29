import { describe, expect, it } from "vitest";
import { hasLoginConsent, LOGIN_CONSENT } from "@/lib/login-consent";

describe("hasLoginConsent: три галочки экрана входа", () => {
  it("все три true — можно отправить код", () => {
    expect(hasLoginConsent({ email: "a@b.ru", type: "sign-in", ...LOGIN_CONSENT })).toBe(true);
  });

  it("без галочки 14+ или любой другой — нельзя", () => {
    for (const key of Object.keys(LOGIN_CONSENT)) {
      expect(hasLoginConsent({ ...LOGIN_CONSENT, [key]: false }), key).toBe(false);
      const rest: Record<string, unknown> = { ...LOGIN_CONSENT };
      delete rest[key];
      expect(hasLoginConsent(rest), key).toBe(false);
    }
  });

  it("только строгое true: строки, числа и пустое тело не считаются", () => {
    expect(hasLoginConsent({ ...LOGIN_CONSENT, ageConfirmed: "true" })).toBe(false);
    expect(hasLoginConsent({ ...LOGIN_CONSENT, ageConfirmed: 1 })).toBe(false);
    expect(hasLoginConsent(undefined)).toBe(false);
    expect(hasLoginConsent(null)).toBe(false);
    expect(hasLoginConsent("x")).toBe(false);
  });
});
