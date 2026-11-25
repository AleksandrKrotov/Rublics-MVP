// Стрик: дни подряд с учёбой (урок, тест, экзамен; позже челлендж и викторина). Биржа не засчитывается.
// За каждые freezeEveryDays дней подряд — «заморозка» (максимум maxFreezes): она закрывает пропущенный день.
// Чистые функции — проверяются юнит-тестами. Дни — ключи YYYY-MM-DD по Москве.

import { streak as cfg } from "@/config/economy";

export type StreakState = { current: number; best: number; lastActiveDay: string | null; freezes: number };

/** Сколько полных дней между днями-ключами (b − a). */
export function daysBetween(a: string, b: string) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/**
 * Учебная активность в день `today`. Тот же день — без изменений. Вчера — +1.
 * Пропуск: если заморозок хватает на все пропущенные дни — они тратятся и стрик продолжается, иначе стрик заново с 1.
 * Каждый полный 7-й день подряд даёт заморозку (не больше maxFreezes).
 */
export function applyActivity(s: StreakState, today: string, c: { freezeEveryDays: number; maxFreezes: number } = cfg): StreakState {
  if (s.lastActiveDay === today) return s;
  let { current, freezes } = s;
  const gap = s.lastActiveDay ? daysBetween(s.lastActiveDay, today) : null;
  if (gap == null || gap < 0 || current === 0) {
    current = 1;
  } else if (gap === 1) {
    current += 1;
  } else {
    const missed = gap - 1;
    if (freezes >= missed) {
      freezes -= missed;
      current += 1;
    } else {
      current = 1;
      freezes = 0;
    }
  }
  if (current % c.freezeEveryDays === 0) freezes = Math.min(freezes + 1, c.maxFreezes);
  return { current, best: Math.max(s.best, current), lastActiveDay: today, freezes };
}

/**
 * Что показать сейчас (без записи): пропуск, который не покрыть заморозками, — стрик 0.
 * todayDone — сегодня уже было занятие.
 */
export function streakView(s: StreakState, today: string) {
  if (!s.lastActiveDay || s.current === 0) return { current: 0, freezes: s.freezes, todayDone: false };
  const gap = daysBetween(s.lastActiveDay, today);
  if (gap <= 1) return { current: s.current, freezes: s.freezes, todayDone: gap === 0 };
  const missed = gap - 1;
  if (s.freezes >= missed) return { current: s.current, freezes: s.freezes - missed, todayDone: false };
  return { current: 0, freezes: 0, todayDone: false };
}

