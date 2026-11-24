import { describe, expect, it } from "vitest";
import { calcBeta, type DailyClose } from "@/lib/market/beta";
import { indicatorValues, NO_VALUE } from "@/lib/market/indicator-values";
import { closeBefore, miniBook, paidInWindow, payoutYield, yearRange } from "@/lib/market/indicators";

/** Ряд закрытий по дням от 2026-01-01 с заданными дневными доходностями. */
function series(returns: number[], start = 100): DailyClose[] {
  const out: DailyClose[] = [{ day: "2026-01-01", close: start }];
  returns.forEach((r, i) => {
    const d = new Date(Date.UTC(2026, 0, 2 + i)).toISOString().slice(0, 10);
    out.push({ day: d, close: out.at(-1)!.close * (1 + r) });
  });
  return out;
}
const marketReturns = Array.from({ length: 120 }, (_, i) => Math.sin(i * 1.7) * 0.02);

describe("бета к индексу", () => {
  it("бумага ходит вдвое сильнее рынка — 2, ровно как рынок — 1, против рынка — −1", () => {
    const index = series(marketReturns);
    expect(calcBeta(series(marketReturns.map((r) => r * 2)), index, 60)).toBeCloseTo(2, 6);
    expect(calcBeta(series(marketReturns), index, 60)).toBeCloseTo(1, 6);
    expect(calcBeta(series(marketReturns.map((r) => -r)), index, 60)).toBeCloseTo(-1, 6);
  });

  it("дни, когда торговалось что-то одно, пропускаются (доходность — между общими днями)", () => {
    const index = series(marketReturns);
    const stock = series(marketReturns.map((r) => r * 1.5)).filter((_, i) => i % 7 !== 3);
    const b = calcBeta(stock, index, 60);
    expect(b).not.toBeNull();
    expect(b!).toBeGreaterThan(1.3);
    expect(b!).toBeLessThan(1.7);
  });

  it("мало общих дней или индекс стоял — бету не показываем", () => {
    const index = series(marketReturns);
    expect(calcBeta(series(marketReturns).slice(0, 30), index, 60)).toBeNull();
    expect(calcBeta(series(marketReturns), series(marketReturns.map(() => 0)), 60)).toBeNull();
    expect(calcBeta([], [], 60)).toBeNull();
  });
});

describe("мини-стакан", () => {
  it("спред, % спреда и доля покупателей по общим объёмам", () => {
    const b = miniBook({ bid: 285.59, offer: 285.6, bidDepthLots: 4_000, offerDepthLots: 6_000 })!;
    expect(b.spread).toBe(0.01);
    expect(b.spreadPct).toBeCloseTo(0.0035, 4);
    expect(b.buyPct).toBe(40);
    expect(b.sellPct).toBe(60);
  });

  it("вне торгов, перевёрнутые или нулевые цены — стакана нет", () => {
    expect(miniBook({ bid: null, offer: null, bidDepthLots: null, offerDepthLots: null })).toBeNull();
    expect(miniBook({ bid: 300, offer: 290, bidDepthLots: 1, offerDepthLots: 1 })).toBeNull();
    expect(miniBook({ bid: 0, offer: 290, bidDepthLots: 1, offerDepthLots: 1 })).toBeNull();
  });

  it("нет объёмов — цены есть, полоски «Покупатели / Продавцы» нет", () => {
    const b = miniBook({ bid: 10, offer: 10.02, bidDepthLots: null, offerDepthLots: 5 })!;
    expect(b.buyPct).toBeNull();
    expect(b.sellPct).toBeNull();
  });
});

describe("диапазон за год и дивиденды", () => {
  it("диапазон — минимум low и максимум high, нули отбрасываются", () => {
    expect(yearRange([{ low: 255, high: 300 }, { low: 0, high: 338 }, { low: 260, high: 310 }])).toEqual({ low: 255, high: 338 });
    expect(yearRange([])).toBeNull();
  });

  it("выплаты за 12 месяцев: прошедшие отсечки в окне, будущие и старые — нет", () => {
    const p = [
      { recordDate: "2026-07-20", amount: 37.64 },
      { recordDate: "2025-11-25", amount: 10 }, // ровно 364 дня назад — входит
      { recordDate: "2025-11-24", amount: 99 }, // ровно 365 дней — уже нет
      { recordDate: "2026-12-09", amount: 535 }, // будущая — нет
    ];
    expect(paidInWindow(p, "2026-11-24", 365)).toBeCloseTo(47.64, 6);
  });

  it("цена перед отсечкой — последний день строго раньше, не старше 10 дней", () => {
    const closes = [
      { day: "2026-07-16", close: 300 },
      { day: "2026-07-17", close: 310 },
      { day: "2026-07-20", close: 320 },
    ];
    expect(closeBefore(closes, "2026-07-20")).toBe(310);
    expect(closeBefore(closes, "2026-07-16")).toBeNull();
    expect(closeBefore(closes, "2026-09-01")).toBeNull(); // история оборвалась
    expect(payoutYield(31, 310)).toBeCloseTo(10, 6);
    expect(payoutYield(31, null)).toBeNull();
  });
});

describe("строки «Финансовых показателей»", () => {
  it("непроверенное контентом число (verified: false) — прочерк, даже если значение есть", () => {
    const src = "https://x";
    const v = indicatorValues({
      capitalization: 1e12,
      valueToday: null,
      range: null,
      dividendYield: null,
      beta: null,
      lotSize: 1,
      fundamentals: {
        asOf: "2026-02-26",
        period: "МСФО за 2025 год",
        pe: { value: 4.1, source: src, verified: false },
        pb: { value: 0.9, source: src, verified: true },
        ps: null,
        revenue: { value: 3.4e12, source: src, verified: false },
        netIncome: { value: 92.5e9, source: src, verified: false, needsReview: "убыток?" },
        eps: null,
        roe: null,
        dividendPerYear: { value: 36.9, source: src, verified: false },
        payoutRatio: null,
      },
    });
    expect([v.pe, v.revenue, v.netIncome, v.divYear]).toEqual([NO_VALUE, NO_VALUE, NO_VALUE, NO_VALUE]);
    expect(v.pb).toBe("0,9");
    expect(v.cap).not.toBe(NO_VALUE); // данные ISS проверки не требуют
  });

  const empty = { capitalization: null, valueToday: null, range: null, dividendYield: null, beta: null, lotSize: 10, fundamentals: null };

  it("нет данных — прочерк, а лот есть всегда", () => {
    const v = indicatorValues(empty);
    expect(v.cap).toBe(NO_VALUE);
    expect(v.pe).toBe(NO_VALUE);
    expect(v.divYield).toBe(NO_VALUE);
    expect(v.lot).toBe("10 акций");
  });

  it("формат как в макете", () => {
    const v = indicatorValues({
      ...empty,
      capitalization: 6.7e12,
      valueToday: 5.2e9,
      range: { low: 255.4, high: 338.2 },
      dividendYield: 11.84,
      beta: 0.912,
      lotSize: 1,
      fundamentals: {
        asOf: "2026-02-26",
        period: "МСФО за 2025 год",
        pe: { value: 4.1, source: "https://x", verified: true },
        pb: { value: 0.9, source: "https://x", verified: true },
        ps: null,
        revenue: { value: 3.4e12, source: "https://x", verified: true },
        netIncome: { value: 1.6e12, source: "https://x", verified: true },
        eps: { value: 76, source: "https://x", verified: true },
        roe: { value: 22, source: "https://x", verified: true },
        dividendPerYear: { value: 36.9, source: "https://x", verified: true },
        payoutRatio: { value: 49, source: "https://x", verified: true },
      },
    });
    expect(v).toMatchObject({
      cap: "6,7 трлн ₽",
      pe: "4,1",
      pb: "0,9",
      ps: NO_VALUE,
      revenue: "3,4 трлн ₽",
      eps: "76 ₽",
      roe: "22,0%",
      divYield: "11,8%",
      divYear: "36,90 ₽ на акцию",
      payout: "49%",
      volume: "5,2 млрд ₽",
      range: "255 – 338 ₽",
      beta: "0,9",
      lot: "1 акция",
    });
  });
});
