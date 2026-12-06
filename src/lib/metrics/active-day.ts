import { dayKeyToDbDate, mskDayKey } from "@/lib/market/time";

/**
 * Активный день игрока (docs/metrics.md): одна строка (игрок, день по Москве) в player_active_days.
 * Дёшево: в памяти процесса помним, кого уже отметили сегодня, — в БД идёт только первый запрос игрока за день
 * (после перезапуска — ещё один, ON CONFLICT DO NOTHING). Сбой записи не мешает запросу.
 */
type RawDb = { $executeRaw: (query: TemplateStringsArray, ...values: unknown[]) => Promise<number> };

const MAX_REMEMBERED = 50_000;
const seen = new Map<string, string>(); // userId → день, за который уже записано

export function shouldRecord(userId: string, day: string, memory: Map<string, string> = seen): boolean {
  if (memory.get(userId) === day) return false;
  if (memory.size >= MAX_REMEMBERED) memory.clear();
  memory.set(userId, day);
  return true;
}

export function touchActiveDay(db: RawDb, userId: string, now = new Date()): void {
  const day = mskDayKey(now);
  if (!shouldRecord(userId, day)) return;
  db.$executeRaw`INSERT INTO player_active_days ("userId", day) VALUES (${userId}, ${dayKeyToDbDate(day)}) ON CONFLICT DO NOTHING`.catch(
    () => {
      seen.delete(userId); // попробуем на следующем запросе
    },
  );
}
