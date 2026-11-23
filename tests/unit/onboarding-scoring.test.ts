import { describe, expect, it } from "vitest";
import { computeLevel, computeRoute, validateAnswers } from "@/lib/onboarding/scoring";

/** Ответы на вопросы уровня: опыт (2), практика (6), уверенность (3); a=0 … d=3. */
const level = (q2: string, q6: string, q3: string) => computeLevel({ q2: `q2_${q2}`, q6: `q6_${q6}`, q3: `q3_${q3}` });

describe("уровень знаний", () => {
  it("всё по нулям — новичок", () => {
    expect(level("a", "a", "a")).toBe("BEGINNER");
  });

  it("одна уверенность без опыта уровень не поднимает", () => {
    expect(level("a", "a", "d")).toBe("BEGINNER");
  });

  it("один ответ не решает: большой опыт при нулевой практике и уверенности — новичок", () => {
    expect(level("d", "a", "a")).toBe("BEGINNER");
  });

  it("ровные базовые ответы — средний", () => {
    expect(level("b", "b", "b")).toBe("INTERMEDIATE");
    expect(level("c", "c", "b")).toBe("INTERMEDIATE");
  });

  it("опыт и практика высокие — продвинутый", () => {
    expect(level("d", "c", "c")).toBe("ADVANCED");
    expect(level("d", "d", "a")).toBe("ADVANCED");
  });

  it("высокий балл, но ответы расходятся — не выше среднего", () => {
    expect(level("c", "a", "d")).toBe("INTERMEDIATE");
  });

  it("пропущенные вопросы уровня считаются как 0", () => {
    expect(computeLevel({})).toBe("BEGINNER");
  });
});

describe("маршрут", () => {
  it("только вопрос 7", () => {
    expect(computeRoute({ q7: "q7_a" })).toBe("CALM");
    expect(computeRoute({ q7: "q7_b" })).toBe("FAST");
    expect(computeRoute({ q7: "q7_c" })).toBe("DEEP");
  });

  it("у вопроса 7 вес 2: два голоса против трёх", () => {
    // CALM: q1, q4, q5 = 3 голоса; DEEP: q7 = 2 голоса
    expect(computeRoute({ q1: "q1_a", q4: "q4_b", q5: "q5_a", q7: "q7_c" })).toBe("CALM");
    // FAST: q7 = 2; DEEP: q4 = 1
    expect(computeRoute({ q4: "q4_a", q7: "q7_b" })).toBe("FAST");
  });

  it("ничья решается вопросом 7", () => {
    // DEEP (q1) 1 + FAST (q5) 1 + CALM (q7) 2 → CALM
    expect(computeRoute({ q1: "q1_c", q5: "q5_b", q7: "q7_a" })).toBe("CALM");
    // FAST: q1 + q5 = 2, DEEP: q7 = 2 → ничья → по q7 → DEEP
    expect(computeRoute({ q1: "q1_b", q5: "q5_b", q7: "q7_c" })).toBe("DEEP");
  });

  it("без ответов — мягкий вариант по умолчанию", () => {
    expect(computeRoute({})).toBe("CALM");
  });
});

describe("проверка ответов", () => {
  const full = { q2: "q2_a", q3: "q3_a", q6: "q6_a", q7: "q7_a" };

  it("обязательные 2, 3, 6, 7 — необязательные можно пропустить", () => {
    expect(validateAnswers(full)).toBe(true);
    expect(validateAnswers({ ...full, q1: null, q4: null, q5: null })).toBe(true);
  });

  it("без обязательного — отказ", () => {
    expect(validateAnswers({ q2: "q2_a", q3: "q3_a", q6: "q6_a" })).toBe(false);
    expect(validateAnswers({ ...full, q7: null })).toBe(false);
  });

  it("чужой вариант или неизвестный вопрос — отказ", () => {
    expect(validateAnswers({ ...full, q2: "q2_z" })).toBe(false);
    expect(validateAnswers({ ...full, q2: "q3_a" })).toBe(false);
    expect(validateAnswers({ ...full, q99: "x" })).toBe(false);
  });
});
