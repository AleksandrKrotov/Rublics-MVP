// Расписание торгов акциями. Чистые функции: время и календарь на входе — состояние на выходе.
// Торговые дни — из календаря ISS (engines/stock: timetable + dailytable),
// часы сессий — marketData.sessions (в ISS их нет).

import { marketData } from "@/config/economy";
import { addDays, mskDayKey, mskDayStart } from "@/lib/market/time";

export type MarketCalendar = {
  /** День недели ISS (1 — понедельник … 7 — воскресенье) → идут ли торги. */
  weekly: Record<string, boolean>;
  /** Исключения по датам "YYYY-MM-DD": праздники, выходные без торгов. */
  exceptions: Record<string, boolean>;
  fetchedAt: string;
};

export type MarketState = {
  open: boolean;
  /** Когда закроется текущая сессия (если открыта). */
  closesAt: Date | null;
  /** Когда откроется следующая сессия (если закрыта); null — не нашли в ближайшие 2 недели. */
  opensAt: Date | null;
  /** false — календаря из ISS ещё нет, считаем по будням. */
  calendarKnown: boolean;
};

type Session = { from: string; to: string };

/** 1 — понедельник … 7 — воскресенье. */
export function isoWeekday(dayKey: string): number {
  const d = new Date(`${dayKey}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

export function isTradingDay(dayKey: string, calendar: MarketCalendar | null): boolean {
  const wd = isoWeekday(dayKey);
  if (!calendar) return wd <= 5;
  return calendar.exceptions[dayKey] ?? calendar.weekly[String(wd)] ?? wd <= 5;
}

export function sessionsFor(
  dayKey: string,
  sessions: { weekday: readonly Session[]; weekend: readonly Session[] } = marketData.sessions,
): readonly Session[] {
  return isoWeekday(dayKey) >= 6 ? sessions.weekend : sessions.weekday;
}

/** "HH:MM" в московском дне → Date. */
function at(dayKey: string, hhmm: string): Date {
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(mskDayStart(dayKey).getTime() + (h * 60 + m) * 60_000);
}

export function marketState(
  now: Date,
  calendar: MarketCalendar | null,
  sessions: { weekday: readonly Session[]; weekend: readonly Session[] } = marketData.sessions,
): MarketState {
  const calendarKnown = calendar != null;
  const today = mskDayKey(now);

  for (let i = 0; i <= 14; i++) {
    const day = addDays(today, i);
    if (!isTradingDay(day, calendar)) continue;
    for (const s of sessionsFor(day, sessions)) {
      const from = at(day, s.from);
      const to = at(day, s.to);
      if (i === 0 && now >= from && now < to) {
        return { open: true, closesAt: to, opensAt: null, calendarKnown };
      }
      if (from > now) {
        return { open: false, closesAt: null, opensAt: from, calendarKnown };
      }
    }
  }
  return { open: false, closesAt: null, opensAt: null, calendarKnown };
}
