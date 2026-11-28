import { describe, expect, it } from "vitest";
import { portfolioStrength as cfg } from "@/config/economy";
import { BONDS_DIRECTION, portfolioDirections, portfolioStrengthOf, strengthStars } from "@/lib/profile/strength";

const stock = (sector: string | null, value: number) => ({ type: "STOCK" as const, sector, value });
const bond = (value: number) => ({ type: "BOND" as const, sector: null, value });

describe("прочность портфеля", () => {
  it("нет бумаг — оценки нет", () => {
    expect(portfolioStrengthOf([])).toBeNull();
    expect(portfolioStrengthOf([stock("Финансовый сектор", 0)])).toBeNull();
  });

  it("звёзды по числу направлений: 1 → 1 … 4 и больше → 4", () => {
    expect(strengthStars(1, 1)).toBe(1);
    expect(strengthStars(2, 0.5)).toBe(2);
    expect(strengthStars(3, 0.4)).toBe(3);
    expect(strengthStars(4, 0.4)).toBe(cfg.maxStarsByDirections);
    expect(strengthStars(7, 0.4)).toBe(cfg.maxStarsByDirections);
  });

  it("пятая звезда — от 4 направлений и не больше трети в крупнейшем", () => {
    expect(strengthStars(4, 1 / 3)).toBe(5);
    expect(strengthStars(4, 0.34)).toBe(4);
    expect(strengthStars(3, 1 / 3)).toBe(3);
    expect(strengthStars(6, 0.2)).toBe(5);
  });

  it("больше половины в одном направлении — не выше двух звёзд", () => {
    expect(strengthStars(5, 0.51)).toBe(cfg.concentratedMaxStars);
    expect(strengthStars(3, 0.6)).toBe(2);
    expect(strengthStars(4, 0.5)).toBe(4);
  });

  it("направления: отрасль акций, облигации — одно направление, свободные рублики не считаются", () => {
    const d = portfolioDirections([stock("Финансовый сектор", 300), stock("Финансовый сектор", 100), bond(200), bond(200), stock(null, 200)]);
    expect(d.map((x) => x.label)).toEqual(["Финансовый сектор", BONDS_DIRECTION, "Без отрасли"]);
    expect(d[0].share).toBeCloseTo(0.4);
  });

  it("пример из макета: 4 направления, в крупнейшем больше трети → 4 из 5 и подсказка", () => {
    const s = portfolioStrengthOf([stock("Финансовый сектор", 35), stock("Нефть и газ", 31), stock("ИТ-сектор", 13), bond(21)])!;
    expect(s.stars).toBe(4);
    expect(s.summary).toContain("четырём направлениям");
    expect(s.summary).toContain("больше трети");
    expect(s.hint).toContain("Финансовый сектор");
  });

  it("ровный портфель — 5 из 5 без подсказки", () => {
    const s = portfolioStrengthOf([stock("Финансовый сектор", 25), stock("Нефть и газ", 25), stock("ИТ-сектор", 25), bond(25)])!;
    expect(s.stars).toBe(5);
    expect(s.hint).toBeNull();
  });

  it("одна бумага — 1 звезда, совет добавить другие отрасли", () => {
    const s = portfolioStrengthOf([stock("ИТ-сектор", 1000)])!;
    expect(s.stars).toBe(1);
    expect(s.summary).toContain("одном направлении");
  });
});
