import { describe, expect, it } from "vitest";
import { levelForXp, levels, xpForLevel } from "@/config/economy";

describe("пороги уровней", () => {
  it("10 уровней, пороги растут", () => {
    expect(levels.max).toBe(10);
    expect(levels.thresholds).toHaveLength(10);
    for (let l = 2; l <= levels.max; l++) expect(xpForLevel(l)).toBeGreaterThan(xpForLevel(l - 1));
    expect([1, 2, 4, 7, 10].map(xpForLevel)).toEqual([0, 100, 450, 1400, 3200]);
  });

  it("уровень по XP на границах", () => {
    expect(levelForXp(0)).toBe(1);
    expect(levelForXp(99)).toBe(1);
    expect(levelForXp(100)).toBe(2);
    expect(levelForXp(660)).toBe(4); // максимум блока 1
    expect(levelForXp(1440)).toBe(7); // максимум блоков 1 + 2
    expect(levelForXp(3199)).toBe(9);
    expect(levelForXp(3200)).toBe(10);
    expect(levelForXp(100_000)).toBe(10);
  });

  it("8–10-й уровень — за викторины: активный игрок (≈80 XP в день) после блоков 1–2 доходит до 10-го примерно за 3–4 недели", () => {
    const quizDay = 2 * 8 * 5; // 2 раунда по 8 верных × 5 XP
    const days = Math.ceil((xpForLevel(10) - 1440) / quizDay);
    expect(days).toBeGreaterThanOrEqual(18);
    expect(days).toBeLessThanOrEqual(28);
  });

  it("у каждого уровня есть титул", () => {
    expect(levels.titles).toHaveLength(levels.max);
    expect(levels.titles[0]).toBe("Новичок");
    expect(levels.titles[9]).toBe("Легенда биржи");
  });
});
