import { describe, expect, it } from "vitest";
import { formatCompactRub, formatPct1, formatRub } from "@/lib/format";
import { dayTitle, groupByDay } from "@/lib/market/operations";

const nb = (s: string) => s.replace(/ /g, " ");

describe("числа как в макетах", () => {
  it("рубли: разряды, копейки, знак и типографский минус", () => {
    expect(formatRub(312.4)).toBe(nb("312,40 ₽"));
    expect(formatRub(1248560, { decimals: 0 })).toBe(nb("1 248 560 ₽"));
    expect(formatRub(6297, { decimals: 0, signed: true })).toBe(nb("+6 297 ₽"));
    expect(formatRub(-3124, { decimals: "auto", signed: true })).toBe(nb("−3 124 ₽"));
    expect(formatRub(-3125.56, { decimals: "auto", signed: true })).toBe(nb("−3 125,56 ₽"));
    expect(formatRub(0, { signed: true })).toBe(nb("0,00 ₽"));
  });

  it("ноль после округления — без знака: не «−0,0%» и не «−0 ₽»", () => {
    expect(formatPct1(-0.04)).toBe("0,0%");
    expect(formatPct1(0.04)).toBe("0,0%");
    expect(formatPct1(-0.004, { decimals: 2 })).toBe("0,00%");
    expect(formatRub(-0.3, { decimals: 0, signed: true })).toBe(nb("0 ₽"));
    expect(formatRub(-0.004, { signed: true })).toBe(nb("0,00 ₽"));
    expect(formatRub(-0.6, { decimals: 0, signed: true })).toBe(nb("−1 ₽"));
  });

  it("проценты с одним знаком", () => {
    expect(formatPct1(1.2)).toBe("+1,2%");
    expect(formatPct1(-0.84)).toBe("−0,8%");
    expect(formatPct1(11.84, { signed: false })).toBe("11,8%");
  });

  it("крупные суммы коротко", () => {
    expect(formatCompactRub(6_164_368_870_880)).toBe(nb("6,2 трлн ₽"));
    expect(formatCompactRub(5_707_754_508)).toBe(nb("5,7 млрд ₽"));
    expect(formatCompactRub(820_000_000)).toBe(nb("820 млн ₽"));
    expect(formatCompactRub(3_000_000_000_000)).toBe(nb("3 трлн ₽"));
  });
});

describe("операции по дням", () => {
  it("заголовки «Сегодня», «Вчера», дата; прошлый год — с годом", () => {
    expect(dayTitle("2026-11-24", "2026-11-24")).toBe("Сегодня, 24 ноября");
    expect(dayTitle("2026-11-23", "2026-11-24")).toBe("Вчера, 23 ноября");
    expect(dayTitle("2026-11-20", "2026-11-24")).toBe("20 ноября");
    expect(dayTitle("2025-12-31", "2026-01-02")).toMatch(/^31 декабря 2025/);
  });

  it("группы по дню МСК: 23:30 МСК и 00:30 МСК — разные дни", () => {
    const at = (s: string) => ({ at: new Date(`${s}+03:00`) });
    const groups = groupByDay([at("2026-11-24T00:30:00"), at("2026-11-23T23:30:00"), at("2026-11-23T10:00:00")]);
    expect(groups.map((g) => [g.day, g.items.length])).toEqual([
      ["2026-11-24", 1],
      ["2026-11-23", 2],
    ]);
  });
});
