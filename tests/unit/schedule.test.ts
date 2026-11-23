import { describe, expect, it } from "vitest";
import { formatOpensAt } from "@/lib/format";
import { isoWeekday, isTradingDay, marketState, type MarketCalendar } from "@/lib/market/schedule";

const msk = (s: string) => new Date(`${s}+03:00`);

// Как в ISS: все 7 дней недели рабочие (торги выходного дня), исключения — праздники и выходные без торгов
const calendar: MarketCalendar = {
  weekly: { "1": true, "2": true, "3": true, "4": true, "5": true, "6": true, "7": true },
  exceptions: { "2026-11-28": false, "2026-11-29": false, "2026-12-31": false },
  fetchedAt: "2026-11-23T00:00:00Z",
};

describe("расписание торгов", () => {
  it("день недели: 23.11.2026 — понедельник, 22.11 — воскресенье", () => {
    expect(isoWeekday("2026-11-23")).toBe(1);
    expect(isoWeekday("2026-11-22")).toBe(7);
  });

  it("будни: основная сессия открыта", () => {
    const s = marketState(msk("2026-11-23T12:00:00"), calendar);
    expect(s.open).toBe(true);
    expect(s.closesAt?.toISOString()).toBe(msk("2026-11-23T18:40:00").toISOString());
  });

  it("перерыв между основной и вечерней сессией — закрыто до 19:05", () => {
    const s = marketState(msk("2026-11-23T18:50:00"), calendar);
    expect(s.open).toBe(false);
    expect(s.opensAt?.toISOString()).toBe(msk("2026-11-23T19:05:00").toISOString());
  });

  it("вечерняя сессия открыта, после 23:50 — закрыто до утра", () => {
    expect(marketState(msk("2026-11-23T21:00:00"), calendar).open).toBe(true);
    const night = marketState(msk("2026-11-23T23:55:00"), calendar);
    expect(night.open).toBe(false);
    expect(night.opensAt?.toISOString()).toBe(msk("2026-11-24T07:00:00").toISOString());
  });

  it("до утренней сессии — закрыто", () => {
    const s = marketState(msk("2026-11-24T06:30:00"), calendar);
    expect(s.open).toBe(false);
    expect(s.opensAt?.toISOString()).toBe(msk("2026-11-24T07:00:00").toISOString());
  });

  it("торги выходного дня: суббота 10:00–19:00", () => {
    expect(marketState(msk("2026-11-21T12:00:00"), calendar).open).toBe(true);
    expect(marketState(msk("2026-11-21T19:30:00"), calendar).open).toBe(false);
    // Пятница вечером после закрытия → откроется в субботу в 10:00
    const fri = marketState(msk("2026-11-20T23:55:00"), calendar);
    expect(fri.opensAt?.toISOString()).toBe(msk("2026-11-21T10:00:00").toISOString());
  });

  it("выходные без торгов по календарю ISS — откроется в понедельник", () => {
    expect(isTradingDay("2026-11-28", calendar)).toBe(false);
    const s = marketState(msk("2026-11-27T23:55:00"), calendar);
    expect(s.open).toBe(false);
    expect(s.opensAt?.toISOString()).toBe(msk("2026-11-30T07:00:00").toISOString());
  });

  it("праздник закрыт весь день", () => {
    expect(marketState(msk("2026-12-31T12:00:00"), calendar).open).toBe(false);
  });

  it("календаря ещё нет — торгуем только по будням", () => {
    const s = marketState(msk("2026-11-21T12:00:00"), null);
    expect(s.calendarKnown).toBe(false);
    expect(s.open).toBe(false);
    expect(s.opensAt?.toISOString()).toBe(msk("2026-11-23T07:00:00").toISOString());
  });

  it("текст «откроется …»", () => {
    const now = msk("2026-11-23T18:50:00");
    expect(formatOpensAt(msk("2026-11-23T19:05:00"), now)).toBe("сегодня в 19:05");
    expect(formatOpensAt(msk("2026-11-24T07:00:00"), now)).toBe("завтра в 07:00");
    expect(formatOpensAt(msk("2026-11-30T07:00:00"), now)).toBe("в понедельник, 30 ноября, в 07:00");
  });
});
