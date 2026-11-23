// Регрессионные тесты на находки код-ревью (номера — из отчёта ревью).
import { describe, expect, it } from "vitest";
import { profile } from "@/config/economy";
import { onboardingQuestions } from "@/content/onboarding-test";
import { nicknameInput } from "@/lib/nickname/input";
import { onboardingInput } from "@/lib/onboarding/input";
import { safeNextPath } from "@/lib/safe-redirect";

describe("№5: ?next= после входа не уводит на чужой сайт", () => {
  it("внутренние пути сохраняются", () => {
    expect(safeNextPath("/market")).toBe("/market");
    expect(safeNextPath("/market/SBER?side=BUY")).toBe("/market/SBER?side=BUY");
    expect(safeNextPath(null)).toBe("/");
    expect(safeNextPath("")).toBe("/");
  });

  it("всё, что браузер поймёт как другой сайт, — на Главную", () => {
    for (const bad of [
      "//evil.com",
      "/\\evil.com", // браузер считает «\» за «/» → //evil.com
      "/\\/evil.com",
      "\\\\evil.com",
      "https://evil.com",
      "javascript:alert(1)",
      "/\t/evil.com", // табуляция вырезается из URL
      "/\n/evil.com",
      " //evil.com",
    ]) {
      expect(safeNextPath(bad), JSON.stringify(bad)).toBe("/");
    }
  });
});

describe("№10: входные данные действий ограничены", () => {
  const ok = { answers: { q2: "q2_a" }, chosenLevel: "BEGINNER", chosenRoute: "CALM" };

  it("ответы теста: не больше, чем вопросов, и короткие строки", () => {
    expect(onboardingInput.safeParse(ok).success).toBe(true);
    const huge = Object.fromEntries(Array.from({ length: 10_000 }, (_, i) => [`k${i}`, "x"]));
    expect(onboardingInput.safeParse({ ...ok, answers: huge }).success).toBe(false);
    const tooMany = Object.fromEntries(Array.from({ length: onboardingQuestions.length + 1 }, (_, i) => [`q${i}`, null]));
    expect(onboardingInput.safeParse({ ...ok, answers: tooMany }).success).toBe(false);
    expect(onboardingInput.safeParse({ ...ok, answers: { q2: "x".repeat(10_000) } }).success).toBe(false);
  });

  it("лимит сырого ника — из economy.ts, а не число в коде", () => {
    const limit = profile.nickname.maxRawInputLength;
    expect(typeof limit).toBe("number");
    expect(nicknameInput.safeParse("a".repeat(limit)).success).toBe(true);
    expect(nicknameInput.safeParse("a".repeat(limit + 1)).success).toBe(false);
  });
});
