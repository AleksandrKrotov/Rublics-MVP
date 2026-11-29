// Регрессионные тесты на находки код-ревью (номера — из отчёта ревью).
import { describe, expect, it } from "vitest";
import { profile } from "@/config/economy";
import { surveyQuestions } from "@/content/onboarding-survey";
import { nicknameInput } from "@/lib/nickname/input";
import { surveyPicksInput } from "@/lib/onboarding/survey";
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
  it("ответы опроса: ровно по вопросам и короткие списки", () => {
    const ok = surveyQuestions.map(() => [0]);
    expect(surveyPicksInput.safeParse(ok).success).toBe(true);
    expect(surveyPicksInput.safeParse([...ok, [0]]).success).toBe(false);
    expect(surveyPicksInput.safeParse(ok.map(() => Array.from({ length: 10_000 }, () => 0))).success).toBe(false);
  });

  it("лимит сырого ника — из economy.ts, а не число в коде", () => {
    const limit = profile.nickname.maxRawInputLength;
    expect(typeof limit).toBe("number");
    expect(nicknameInput.safeParse("a".repeat(limit)).success).toBe(true);
    expect(nicknameInput.safeParse("a".repeat(limit + 1)).success).toBe(false);
  });
});
