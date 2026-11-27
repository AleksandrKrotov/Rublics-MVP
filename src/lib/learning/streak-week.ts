// Неделя серии на Главной (макет «7 · Главная»): последние 7 дней по Москве и время до конца сегодняшнего дня.
// Чистые функции — проверяются юнит-тестами.

import { addDays, mskDayStart } from "@/lib/market/time";

const WEEKDAYS = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"] as const;

export type StreakDay = { key: string; label: string; done: boolean; today: boolean };

/** 7 дней, последний — сегодня. done — в этот день была учебная активность (ActivityDay). */
export function streakWeek(todayKey: string, activeDays: Iterable<string>): StreakDay[] {
  const active = new Set(activeDays);
  return Array.from({ length: 7 }, (_, i) => {
    const key = addDays(todayKey, i - 6);
    return {
      key,
      label: WEEKDAYS[new Date(`${key}T00:00:00Z`).getUTCDay()],
      done: active.has(key),
      today: i === 6,
    };
  });
}

/** Сколько миллисекунд осталось до конца московского дня `todayKey` (не меньше 0). */
export function msLeftInMskDay(todayKey: string, now: Date): number {
  return Math.max(0, mskDayStart(addDays(todayKey, 1)).getTime() - now.getTime());
}

/** «7 ч 46 мин» / «12 мин»; меньше минуты — «меньше минуты». */
export function formatTimeLeft(ms: number): string {
  const totalMin = Math.floor(ms / 60_000);
  if (totalMin < 1) return "меньше минуты";
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? `${h} ч ${m} мин` : `${m} мин`;
}
