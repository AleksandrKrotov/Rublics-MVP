import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { rating } from "@/config/economy";
import { dayReturn, drawdowns, twr, weeklyScore } from "@/lib/portfolio/returns";

const pct = (d: Decimal | null) => (d == null ? null : Number(d.mul(100).toFixed(4)));

describe("доходность дня", () => {
  it("обычный день: от вчерашней стоимости", () => {
    expect(pct(dayReturn({ total: "101000", flowsDay: "0", prevTotal: "100000", flowsBefore: "0" }))).toBe(1);
    expect(pct(dayReturn({ total: "98000", flowsDay: "0", prevTotal: "100000", flowsBefore: "0" }))).toBe(-2);
  });

  it("пополнение не считается доходом (TWR)", () => {
    // Было 100 000, пришла награда 10 000, рынок не двигался → 0%
    expect(pct(dayReturn({ total: "110000", flowsDay: "10000", prevTotal: "100000", flowsBefore: "0" }))).toBe(0);
    // + рост на 1% от старой суммы
    expect(pct(dayReturn({ total: "111000", flowsDay: "10000", prevTotal: "100000", flowsBefore: "0" }))).toBe(1);
  });

  it("первый день нового портфеля: база — стартовый капитал", () => {
    // Портфель открыт сегодня: 100 000 внесено, потеряли 44,61 на комиссиях
    expect(pct(dayReturn({ total: "99955.39", flowsDay: "100000", prevTotal: null, flowsBefore: "0" }))).toBe(-0.0446);
  });

  it("первый снимок старого портфеля: база — внесённое раньше", () => {
    expect(pct(dayReturn({ total: "105000", flowsDay: "0", prevTotal: null, flowsBefore: "100000" }))).toBe(5);
  });

  it("нечего считать — null", () => {
    expect(dayReturn({ total: "0", flowsDay: "0", prevTotal: null, flowsBefore: "0" })).toBeNull();
  });
});

describe("TWR и просадка за неделю", () => {
  it("TWR — произведение (1 + r) − 1, размер капитала не важен", () => {
    expect(pct(twr(["0.1", "-0.1"]))).toBe(-1); // 1,1 × 0,9 = 0,99
    expect(pct(twr([null, "0.05"]))).toBe(5);
    expect(pct(twr([]))).toBe(0);
  });

  it("просадка — от пика, максимум сохраняется после восстановления", () => {
    // 1 → 1,2 (пик) → 1,104 (−8%) → 1,12
    const r = ["0.2", "-0.08", new Decimal("1.12").div("1.104").minus(1)];
    const dd = drawdowns(r);
    expect(pct(dd.max)).toBe(8);
    expect(pct(dd.current)).toBeCloseTo(6.6667, 3); // 1 − 1,12/1,2
  });

  it("рост без падений — просадка 0", () => {
    const dd = drawdowns(["0.01", "0.02", "0.03"]);
    expect(dd.max.toNumber()).toBe(0);
    expect(dd.current.toNumber()).toBe(0);
  });

  it("падение с первого дня считается от старта недели", () => {
    expect(pct(drawdowns(["-0.05"]).max)).toBe(5);
  });

  it("пример из спецификации: +12% при просадке 8% → 8 баллов", () => {
    const r = ["0.2", "-0.08", new Decimal("1.12").div("1.104").minus(1)];
    expect(pct(twr(r))).toBe(12);
    expect(rating.drawdownPenalty).toBe(0.5);
    expect(Number(weeklyScore(r, rating.drawdownPenalty).toFixed(4))).toBe(8);
  });
});
