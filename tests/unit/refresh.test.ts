import { describe, expect, it } from "vitest";
import { marketData } from "@/config/economy";
import { dueTasks, isDue, refreshIntervals } from "@/lib/market/refresh";
import type { MarketCalendar } from "@/lib/market/schedule";

const msk = (s: string) => new Date(`${s}+03:00`);
const minutesAgo = (now: Date, m: number) => new Date(now.getTime() - m * 60_000);

const calendar: MarketCalendar = {
  weekly: { "1": true, "2": true, "3": true, "4": true, "5": true, "6": true, "7": true },
  exceptions: { "2026-11-28": false, "2026-11-29": false },
  fetchedAt: "2026-11-24T00:00:00Z",
};

describe("интервалы обновления worker", () => {
  it("значения из economy.ts: торги — цены 1 мин, свечи 5; вне торгов — 15 и 15; порог задержки 30", () => {
    expect(marketData.refresh.open).toEqual({ quotesMinutes: 1, barsMinutes: 5 });
    expect(marketData.refresh.closed).toEqual({ quotesMinutes: 15, barsMinutes: 15 });
    expect(marketData.staleAfterMinutes).toBe(30);
  });

  it("торговое время: основная, вечерняя сессия и торги выходного дня", () => {
    for (const t of ["2026-11-24T12:00:00", "2026-11-24T21:00:00", "2026-11-21T12:00:00"]) {
      expect(refreshIntervals(msk(t), calendar), t).toEqual({ open: true, quotesMinutes: 1, barsMinutes: 5 });
    }
  });

  it("неторговое время: ночь, перерыв между сессиями, выходные без торгов", () => {
    for (const t of ["2026-11-24T03:00:00", "2026-11-24T18:50:00", "2026-11-28T12:00:00"]) {
      expect(refreshIntervals(msk(t), calendar), t).toEqual({ open: false, quotesMinutes: 15, barsMinutes: 15 });
    }
  });

  it("пора ли: с допуском на таймер, но не раньше времени", () => {
    const now = msk("2026-11-24T12:00:00");
    expect(isDue(null, 1, now)).toBe(true);
    expect(isDue(minutesAgo(now, 1), 1, now)).toBe(true);
    expect(isDue(new Date(now.getTime() - 59_990), 1, now)).toBe(true); // таймер сработал на 10 мс раньше
    expect(isDue(minutesAgo(now, 0.5), 1, now)).toBe(false);
    expect(isDue(minutesAgo(now, 14), 15, now)).toBe(false);
  });

  it("во время торгов: цены каждую минуту, свечи раз в 5", () => {
    const now = msk("2026-11-24T12:00:00");
    expect(dueTasks(now, calendar, { quotes: minutesAgo(now, 1), bars: minutesAgo(now, 1) })).toMatchObject({
      quotes: true,
      bars: false,
    });
    expect(dueTasks(now, calendar, { quotes: minutesAgo(now, 1), bars: minutesAgo(now, 5) })).toMatchObject({
      quotes: true,
      bars: true,
    });
  });

  it("вне торгов: обе задачи раз в 15 минут", () => {
    const now = msk("2026-11-24T03:00:00");
    expect(dueTasks(now, calendar, { quotes: minutesAgo(now, 5), bars: minutesAgo(now, 5) })).toMatchObject({
      quotes: false,
      bars: false,
    });
    expect(dueTasks(now, calendar, { quotes: minutesAgo(now, 15), bars: minutesAgo(now, 15) })).toMatchObject({
      quotes: true,
      bars: true,
    });
  });

  it("биржа открылась — после редкого режима цены обновляются сразу", () => {
    const opened = msk("2026-11-24T07:00:30");
    // Последнее обновление было ночью, 10 минут назад (в ночном режиме ждали бы 15)
    expect(dueTasks(opened, calendar, { quotes: minutesAgo(opened, 10), bars: minutesAgo(opened, 10) })).toMatchObject({
      quotes: true,
      bars: true,
    });
  });
});
