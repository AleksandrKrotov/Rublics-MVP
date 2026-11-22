// Московское время: UTC+3 круглый год (перехода на летнее нет). ISS отдаёт время по Москве без зоны.

const MSK_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** "2026-11-22 18:59:56" (МСК) → Date. */
export function parseMsk(value: string): Date {
  return new Date(`${value.replace(" ", "T")}+03:00`);
}

/** Календарный день по Москве: "YYYY-MM-DD". */
export function mskDayKey(date: Date): string {
  return new Date(date.getTime() + MSK_OFFSET_MS).toISOString().slice(0, 10);
}

/** Начало московского дня "YYYY-MM-DD" как Date. */
export function mskDayStart(dayKey: string): Date {
  return new Date(`${dayKey}T00:00:00+03:00`);
}

/** Сдвиг московского дня на n дней. */
export function addDays(dayKey: string, n: number): string {
  return mskDayKey(new Date(mskDayStart(dayKey).getTime() + n * DAY_MS));
}

/** Понедельник недели (по Москве), в которую попадает день. */
export function mskWeekStart(dayKey: string): string {
  const weekday = new Date(`${dayKey}T00:00:00Z`).getUTCDay(); // 0 — воскресенье
  return addDays(dayKey, -((weekday + 6) % 7));
}

/** Часы и минуты по Москве. */
export function mskTimeOfDay(date: Date): { hours: number; minutes: number } {
  const msk = new Date(date.getTime() + MSK_OFFSET_MS);
  return { hours: msk.getUTCHours(), minutes: msk.getUTCMinutes() };
}

/** Для поля @db.Date: полночь UTC нужного календарного дня. */
export function dayKeyToDbDate(dayKey: string): Date {
  return new Date(`${dayKey}T00:00:00Z`);
}
