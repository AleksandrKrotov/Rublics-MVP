import { describe, expect, it } from "vitest";
import { levelForXp, levels, xpForLevel } from "@/config/economy";

describe("пороги уровней", () => {
  it("переход на 2-й — 100 XP, каждый следующий на 50 дороже", () => {
    expect(xpForLevel(1)).toBe(0);
    expect(xpForLevel(2)).toBe(100);
    expect(xpForLevel(3)).toBe(250); // 100 + 150
    expect(xpForLevel(4)).toBe(450); // + 200
    for (let l = 2; l < levels.max; l++) {
      expect(xpForLevel(l + 1) - xpForLevel(l)).toBe(100 + 50 * (l - 1));
    }
  });

  it("для 15-го уровня нужно 5 950 XP, уровней 15", () => {
    expect(levels.max).toBe(15);
    expect(xpForLevel(15)).toBe(5950);
    expect(xpForLevel(99)).toBe(5950); // выше максимума не растёт
  });

  it("уровень по XP на границах", () => {
    expect(levelForXp(0)).toBe(1);
    expect(levelForXp(99)).toBe(1);
    expect(levelForXp(100)).toBe(2);
    expect(levelForXp(249)).toBe(2);
    expect(levelForXp(250)).toBe(3);
    expect(levelForXp(5949)).toBe(14);
    expect(levelForXp(5950)).toBe(15);
    expect(levelForXp(1_000_000)).toBe(15);
  });

  it("у каждого уровня есть титул", () => {
    expect(levels.titles).toHaveLength(levels.max);
    expect(levels.titles[0]).toBe("Новичок");
    expect(levels.titles[14]).toBe("Легенда биржи");
  });
});
