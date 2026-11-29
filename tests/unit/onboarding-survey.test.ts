import { describe, expect, it } from "vitest";
import { surveyQuestions } from "@/content/onboarding-survey";
import { scoreSurvey, surveyPicksInput, togglePick, validatePicks } from "@/lib/onboarding/survey";

/** Ответы в формате прототипа: "0;2,6;1" — вопросы через «;», варианты через «,». */
const picks = (s: string) => s.split(";").map((g) => g.split(",").map(Number));

describe("вступительный опрос: примеры из макетов «0.2»–«0.2.2»", () => {
  it("0.2 — Стратег, Новичок", () => {
    const r = scoreSurvey(picks("0;0;0;0;0;0;0"));
    expect(r).toMatchObject({ style: "STRATEGIST", level: "BEGINNER", totals: [6, 0, 1], levelPoints: 0 });
  });

  it("0.2.1 — Исследователь, Средний", () => {
    const r = scoreSurvey(picks("1;2,6;2;1,3;1;1;2"));
    expect(r).toMatchObject({ style: "EXPLORER", level: "INTERMEDIATE", totals: [3, 7, 0], levelPoints: 5 });
  });

  it("0.2.2 — Экспериментатор, Продвинутый", () => {
    const r = scoreSurvey(picks("3;9;1;2,3;3;2;1"));
    expect(r).toMatchObject({ style: "EXPERIMENTER", level: "ADVANCED", totals: [0, 2, 7], levelPoints: 9 });
  });
});

describe("подсчёт по правилам прототипа", () => {
  it("потолок мультивыбора — 2 на стиль", () => {
    // «Что знакомо»: варианты 0, 1, 6 дают по +1 Стратегу — суммарно не больше 2
    const r = scoreSurvey(picks("0;0,1,6;1;0;0;1;2"));
    expect(r.totals[0]).toBe(2 + 0 + 0 + 1);
  });

  it("ничья решается ответом про цену", () => {
    // Без вопроса 6 стили равны; ответ «Подождать» (С+1, И+1) и интерес «Собрать портфель» (И+1, Э+1)
    const r = scoreSurvey(picks("0;3;1;0;0;1;0"));
    expect(r.totals[0]).toBe(r.totals[1]);
    expect(r.style).toBe("EXPLORER");
  });

  it("продвинутый — только при уверенности от 2, иначе средний", () => {
    expect(scoreSurvey(picks("3;9;0;3;1;0;0")).level).toBe("INTERMEDIATE"); // 3 + 1 + 3 = 7, уверенность 1
    expect(scoreSurvey(picks("3;9;0;3;2;0;0")).level).toBe("ADVANCED");
  });

  it("пороги уровня: 3 — средний, 2 — новичок", () => {
    expect(scoreSurvey(picks("1;9;0;2;0;0;0")).level).toBe("INTERMEDIATE");
    expect(scoreSurvey(picks("1;9;0;0;1;0;0")).level).toBe("BEGINNER");
  });
});

describe("выбор вариантов", () => {
  it("«Ничего не пугает» снимает остальные и снимается другим вариантом", () => {
    expect(togglePick(1, [0, 2], 9)).toEqual([9]);
    expect(togglePick(1, [9], 3)).toEqual([3]);
    expect(togglePick(1, [3], 3)).toEqual([]);
    expect(togglePick(0, [1], 2)).toEqual([2]);
  });

  it("проверка ответов", () => {
    expect(validatePicks(picks("0;0;0;0;0;0;0"))).toBe(true);
    expect(validatePicks(picks("0;0,9;0;0;0;0;0"))).toBe(false); // исключающий с другим
    expect(validatePicks(picks("0,1;0;0;0;0;0;0"))).toBe(false); // два ответа в одиночном
    expect(validatePicks(picks("4;0;0;0;0;0;0"))).toBe(false); // нет такого варианта
    expect(validatePicks([[0], [], [0], [0], [0], [0], [0]])).toBe(false); // пустой ответ
    expect(validatePicks(picks("0;1,1;0;0;0;0;0"))).toBe(false); // повтор
  });

  it("вход ограничен по размеру", () => {
    expect(surveyPicksInput.safeParse(picks("0;0;0;0;0;0;0")).success).toBe(true);
    expect(surveyPicksInput.safeParse(picks("0;0;0")).success).toBe(false);
    expect(surveyPicksInput.safeParse(Array(surveyQuestions.length).fill(Array(100).fill(0))).success).toBe(false);
  });
});
