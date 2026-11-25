import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { instruments } from "../../prisma/seed/instruments";
import {
  chartPoints,
  conicStops,
  incomeBreakdown,
  intradaySeries,
  payoutMonths,
  periodStartKey,
  portfolioStructure,
  sharePct,
  structureExplainer,
  type StructureHolding,
} from "@/lib/portfolio/analytics-math";
import { ContentError, loadNews, parseNewsMarkdown } from "@/lib/news/content";

describe("аналитика: периоды и доход", () => {
  it("начало периода", () => {
    expect(periodStartKey("day", "2026-11-25")).toBe("2026-11-25");
    expect(periodStartKey("month", "2026-11-25")).toBe("2026-10-26");
    expect(periodStartKey("12m", "2026-11-25")).toBe("2025-11-25");
    expect(periodStartKey("ytd", "2026-11-25")).toBe("2026-01-01");
  });

  it("награды и стартовый капитал — не доход; строки разбивки в сумме дают доход", () => {
    const r = incomeBreakdown({
      startTotal: 0,
      endTotal: 110_000 - 20.55,
      flows: 110_000, // старт 100 000 + экзамен 10 000
      classes: [{ type: "STOCK", start: 0, end: 30_000, tradeNet: -30_000 }],
      commissions: -20.55,
      dividends: 0,
      coupons: 0,
    });
    expect(r.income).toBe(-20.55);
    expect(r.flows).toBe(110_000);
    expect(r.rows.map((x) => x.label)).toEqual(["Акции", "Дивиденды", "Купоны", "Комиссии"]);
    expect(r.rows.reduce((s, x) => s + x.value, 0)).toBeCloseTo(r.income, 2);
    expect(r.futures).toBe(0);
  });

  it("рост цены, продажа, фьючерсы, дивиденды; остаток — «Прочее»", () => {
    const r = incomeBreakdown({
      startTotal: 100_000,
      endTotal: 106_000,
      flows: 0,
      classes: [
        { type: "STOCK", start: 50_000, end: 52_000, tradeNet: 1_000 }, // +3 000
        { type: "FUTURE", start: 0, end: 0, tradeNet: 800 },
      ],
      commissions: -100,
      dividends: 1_500,
      coupons: 0,
    });
    expect(r.income).toBe(6_000);
    expect(r.pct).toBeCloseTo(6, 6);
    expect(r.futures).toBe(800);
    expect(r.rows.find((x) => x.key === "other")?.value).toBe(800);
    expect(r.rows.reduce((s, x) => s + x.value, 0)).toBeCloseTo(6_000, 2);
  });
});

describe("аналитика: структура", () => {
  const h = (name: string, value: number, sector = "Финансы"): StructureHolding => ({ name, type: "STOCK", sector, currency: "RUB", value });

  it("доли с деньгами, деньги — в конце; валюты — 100% рубли", () => {
    const items = portfolioStructure("companies", [h("Сбербанк", 300), h("Лукойл", 600, "Нефть и газ")], 100);
    expect(items.map((i) => [i.label, i.share])).toEqual([["Лукойл", 0.6], ["Сбербанк", 0.3], ["Деньги", 0.1]]);
    expect(portfolioStructure("assets", [h("Сбербанк", 300)], 100).map((i) => i.label)).toEqual(["Акции", "Деньги"]);
    expect(portfolioStructure("currency", [h("Сбербанк", 300)], 100)).toMatchObject([{ label: "Рубли", share: 1 }]);
  });

  it("больше 6 компаний — «Другие»", () => {
    const items = portfolioStructure("companies", Array.from({ length: 8 }, (_, i) => h(`К${i}`, 100 - i)), 0);
    expect(items).toHaveLength(6);
    expect(items.at(-1)!.label).toBe("Другие");
    expect(items.reduce((s, i) => s + i.share, 0)).toBeCloseTo(1, 10);
  });

  it("пояснение: крупнейшая часть и текст по случаю", () => {
    expect(structureExplainer("assets", portfolioStructure("assets", [], 100))).toMatch(/^Деньги — 100,0% портфеля\. Пока все рублики свободны/);
    expect(structureExplainer("companies", portfolioStructure("companies", [h("Сбербанк", 400)], 600))).toMatch(/треть портфеля/);
    expect(sharePct(1, true)).toBe("100%");
    expect(sharePct(0.818)).toBe("81,8%");
    expect(conicStops([0.5, 0.5], ["#a", "#b"])).toEqual(["#a 0.00% 50.00%", "#b 50.00% 100.00%"]);
  });
});

describe("аналитика: линия «День», выплаты, график", () => {
  it("стоимость по свечам с учётом сделки в течение дня", () => {
    const pts = intradaySeries({
      start: 0,
      now: 100,
      startCash: 1_000,
      startQty: { A: 10 },
      startPrice: { A: 50 },
      cash: [{ at: 40, amount: -200 }],
      trades: [{ at: 40, instrumentId: "A", delta: 4, price: 50 }],
      bars: { A: [{ at: 30, close: 55 }, { at: 60, close: 60 }] },
    });
    expect(pts).toEqual([
      [0, 1_500],
      [30, 1_550],
      [40, 1_570], // −200 рубликов, +4 бумаги по 55
      [60, 1_640],
      [100, 1_640],
    ]);
  });

  it("12 месяцев с текущего; пустые — нули", () => {
    const m = payoutMonths("2026-11-25", [{ dayKey: "2027-07-17", amount: 41_808 }]);
    expect(m.map((x) => x.label)).toEqual(["Ноя", "Дек", "Янв", "Фев", "Мар", "Апр", "Май", "Июн", "Июл", "Авг", "Сен", "Окт"]);
    expect(m[8].amount).toBe(41_808);
    expect(payoutMonths("2026-11-25", []).every((x) => x.amount === 0)).toBe(true);
  });

  it("крошечное изменение не растягивается на всю высоту графика", () => {
    const { line } = chartPoints([100_000, 99_979], 329, 134, 8);
    const ys = line.split(" ").map((p) => Number(p.split(",")[1]));
    expect(Math.abs(ys[1] - ys[0])).toBeLessThan(5);
    expect(chartPoints([5], 329, 134, 8).line.split(" ")).toHaveLength(2);
  });
});

describe("новости: контент", () => {
  const secids = new Set(instruments.map((i) => i.secid));

  it("настоящие файлы проходят проверку, свежие первыми", () => {
    const news = loadNews(undefined, secids);
    expect(news.length).toBeGreaterThanOrEqual(3);
    expect([...news].sort((a, b) => (a.date < b.date ? 1 : -1)).map((n) => n.date)).toEqual(news.map((n) => n.date));
    expect(news.find((n) => n.slug === "trading-volume")!.body).toBeNull();
  });

  it("ошибки — с именем файла", () => {
    const bad = (s: string) => () => parseNewsMarkdown(s, "x.md");
    expect(bad("без шапки")).toThrow(/x\.md/);
    expect(bad("---\ntitle: T\ndate: 2026-13-45\nstory: s\n---\n")).toThrow(ContentError);
    expect(bad("---\ntitle: T\ndate: 24.11.2026\nstory: s\n---\n")).toThrow(/ГГГГ-ММ-ДД/);
    expect(bad("---\ntitle: T\ndate: 2026-11-24\nstory: s\ncolor: pink\n---\n")).toThrow(ContentError);
    expect(parseNewsMarkdown("---\ntitle: T\ndate: 2026-11-24\nstory: s\ninstruments: sber, lkoh\n---\n", "x.md")).toMatchObject({
      instruments: ["SBER", "LKOH"],
      color: "violet",
      label: "Эксперт объясняет",
      body: null,
    });

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "news-"));
    fs.writeFileSync(path.join(dir, "a.md"), "---\ntitle: T\ndate: 2026-11-24\nstory: s\ninstruments: NOPE\n---\n");
    expect(() => loadNews(dir, secids)).toThrow(/a\.md: бумаги «NOPE»/);
    fs.writeFileSync(path.join(dir, "a.md"), "---\ntitle: T\ndate: 2026-11-24\nstory: s\n---\n");
    fs.writeFileSync(path.join(dir, "Bad_Name.md"), "---\ntitle: T\ndate: 2026-11-24\nstory: s\n---\n");
    expect(() => loadNews(dir, secids)).toThrow(/Bad_Name\.md/);
  });
});
