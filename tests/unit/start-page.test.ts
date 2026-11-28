import { describe, expect, it } from "vitest";
import { stepWithNext } from "@/lib/safe-redirect";

describe("stepWithNext: ссылка до входа переживает /welcome и тест", () => {
  it("Главная — без параметра", () => {
    expect(stepWithNext("/welcome", null)).toBe("/welcome");
    expect(stepWithNext("/welcome", "/")).toBe("/welcome");
  });
  it("внутренняя ссылка — в next", () => {
    expect(stepWithNext("/onboarding", "/market/SBER?tab=1")).toBe("/onboarding?next=%2Fmarket%2FSBER%3Ftab%3D1");
  });
  it("чужие адреса отбрасываются", () => {
    expect(stepWithNext("/welcome", "//evil.com")).toBe("/welcome");
    expect(stepWithNext("/welcome", "https://evil.com")).toBe("/welcome");
    expect(stepWithNext("/welcome", "/\\evil.com")).toBe("/welcome");
  });
});
