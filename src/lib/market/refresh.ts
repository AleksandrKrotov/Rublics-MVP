// Когда worker обновляет цены и свечи. Чистые функции — проверяются тестами.
// «Идут торги или нет» решает marketState — та же функция расписания, что и для сделок.

import { marketData } from "@/config/economy";
import { marketState, type MarketCalendar } from "@/lib/market/schedule";

export type RefreshIntervals = { open: boolean; quotesMinutes: number; barsMinutes: number };

/** Интервалы обновления на момент now: во время торгов чаще, вне торгов реже. */
export function refreshIntervals(now: Date, calendar: MarketCalendar | null): RefreshIntervals {
  const open = marketState(now, calendar).open;
  const r = open ? marketData.refresh.open : marketData.refresh.closed;
  return { open, quotesMinutes: r.quotesMinutes, barsMinutes: r.barsMinutes };
}

/**
 * Допуск: worker проверяет раз в минуту, таймер может сработать на миллисекунды раньше —
 * без допуска минутное обновление «съезжало» бы через раз на две минуты.
 */
const SLACK_MS = 5_000;

/** Пора ли запускать задачу: ещё не запускалась или с прошлого запуска прошло ≥ интервала. */
export function isDue(lastRunAt: Date | null, intervalMinutes: number, now: Date): boolean {
  return lastRunAt == null || now.getTime() - lastRunAt.getTime() >= intervalMinutes * 60_000 - SLACK_MS;
}

/** Что обновить на этом тике worker'а. */
export function dueTasks(
  now: Date,
  calendar: MarketCalendar | null,
  last: { quotes: Date | null; bars: Date | null },
): { quotes: boolean; bars: boolean; intervals: RefreshIntervals } {
  const intervals = refreshIntervals(now, calendar);
  return {
    quotes: isDue(last.quotes, intervals.quotesMinutes, now),
    bars: isDue(last.bars, intervals.barsMinutes, now),
    intervals,
  };
}
