// Группировка ленты «Операций» по дням (МСК) и заголовки дней. Чистые функции — проверяются тестами.

import { formatDateMsk } from "@/lib/format";
import { addDays, mskDayKey, mskDayStart } from "@/lib/market/time";

/** «Сегодня, 24 ноября», «Вчера, 23 ноября», «20 ноября», в прошлом году — «20 ноября 2025 г.». */
export function dayTitle(dayKey: string, todayKey: string) {
  const date = formatDateMsk(mskDayStart(dayKey), dayKey.slice(0, 4) !== todayKey.slice(0, 4));
  if (dayKey === todayKey) return `Сегодня, ${date}`;
  if (dayKey === addDays(todayKey, -1)) return `Вчера, ${date}`;
  return date;
}

/** Элементы (уже отсортированные от новых к старым) → группы по дню МСК в том же порядке. */
export function groupByDay<T extends { at: Date }>(items: T[]) {
  const groups: { day: string; items: T[] }[] = [];
  for (const item of items) {
    const day = mskDayKey(item.at);
    const last = groups.at(-1);
    if (last?.day === day) last.items.push(item);
    else groups.push({ day, items: [item] });
  }
  return groups;
}
