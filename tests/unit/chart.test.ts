import { describe, expect, it } from "vitest";
import { withLivePrice, type ChartPoint } from "@/lib/market/chart";

const t = (s: string) => new Date(`${s}+03:00`).getTime();
const bars10m: ChartPoint[] = [
  { t: t("2026-11-24T12:00:00"), c: 100 },
  { t: t("2026-11-24T12:10:00"), c: 101 },
];

describe("последняя точка графика — по текущей цене", () => {
  it("цена внутри последней свечи — меняется цена последней точки", () => {
    const pts = withLivePrice(bars10m, { price: 101.7, at: new Date(t("2026-11-24T12:14:00")) }, "M10");
    expect(pts).toHaveLength(2);
    expect(pts.at(-1)).toEqual({ t: t("2026-11-24T12:10:00"), c: 101.7 });
  });

  it("цена новее последней свечи — добавляется точка", () => {
    const pts = withLivePrice(bars10m, { price: 102, at: new Date(t("2026-11-24T12:23:00")) }, "M10");
    expect(pts).toHaveLength(3);
    expect(pts.at(-1)).toEqual({ t: t("2026-11-24T12:23:00"), c: 102 });
  });

  it("дневные свечи: цена того же дня меняет последнюю точку, а не дублирует день", () => {
    const daily: ChartPoint[] = [{ t: t("2026-11-23T00:00:00"), c: 280 }, { t: t("2026-11-24T00:00:00"), c: 285 }];
    const pts = withLivePrice(daily, { price: 288.19, at: new Date(t("2026-11-24T18:59:00")) }, "D1");
    expect(pts).toEqual([{ t: t("2026-11-23T00:00:00"), c: 280 }, { t: t("2026-11-24T00:00:00"), c: 288.19 }]);
  });

  it("последняя точка всегда равна текущей цене, даже если время цены неизвестно", () => {
    for (const at of [null, new Date(t("2026-11-24T12:00:00")), new Date(t("2026-11-25T08:00:00"))]) {
      expect(withLivePrice(bars10m, { price: 99.5, at }, "M10").at(-1)?.c).toBe(99.5);
    }
  });

  it("нет цены или цена некорректна — свечи как есть", () => {
    expect(withLivePrice(bars10m, null, "M10")).toEqual(bars10m);
    expect(withLivePrice(bars10m, { price: 0, at: null }, "M10")).toEqual(bars10m);
    expect(withLivePrice(bars10m, { price: Number.NaN, at: null }, "M10")).toEqual(bars10m);
  });

  it("свечей нет — одна точка по цене", () => {
    expect(withLivePrice([], { price: 50, at: new Date(t("2026-11-24T12:00:00")) }, "M10")).toEqual([
      { t: t("2026-11-24T12:00:00"), c: 50 },
    ]);
  });
});
