// Сколько дают шаги дорожки и когда тест сдан. Числа — из economy.ts (learning, levels). Чистые функции.
// XP за шаг — только за первое прохождение (ключ идемпотентности в журнале, см. service.ts):
//  - тест урока: xpPerCorrect за каждый верный ответ первой завершённой попытки (до +50);
//  - тест блока: blockTest.xp за первую сдачу;
//  - финальный тест: exam.xp и exam.rubliks за первую сдачу;
//  - квест: completeXp + bestXp за каждое лучшее решение (свои числа у каждого квеста) — за первое прохождение до конца.

import { learning, levelForXp, levels } from "@/config/economy";

/** Сколько верных нужно для сдачи (80% с округлением вверх: 4 из 5, 8 из 10, 12 из 15). */
export function passNeed(total: number) {
  return Math.ceil(total * learning.passShare - 1e-9);
}

export function testPassed(correct: number, total: number) {
  return total > 0 && correct >= passNeed(total);
}

/** XP за тест урока: только за первую завершённую попытку. */
export function lessonTestXp(correct: number, firstAttempt: boolean) {
  return firstAttempt ? Math.max(0, correct) * learning.lessonTest.xpPerCorrect : 0;
}

/** Максимум XP за тест урока (для подписей «до +50 XP»). */
export function lessonTestMaxXp(questions: number = learning.lessonTest.questions) {
  return questions * learning.lessonTest.xpPerCorrect;
}

/** Награда квеста (slug шага): XP за прохождение и за каждое лучшее решение. */
export function questReward(slug: string) {
  return learning.quest.rewards[slug] ?? learning.quest.default;
}

/** XP за квест: за прохождение и за каждое лучшее решение. */
export function questXp(slug: string, best: number) {
  const r = questReward(slug);
  return r.completeXp + Math.max(0, best) * r.bestXp;
}

/** Награды за уровни, пройденные при переходе с `from` на `to` (рамки и рублики). */
export function levelUps(xpBefore: number, xpAfter: number) {
  const from = levelForXp(xpBefore);
  const to = levelForXp(xpAfter);
  const out: { level: number; title: string; frame: string | null; rubliks: number }[] = [];
  for (let l = from + 1; l <= to; l++) {
    out.push({
      level: l,
      title: levels.titles[l - 1],
      frame: (levels.frames as Record<number, string>)[l] ?? null,
      rubliks: levels.rublikRewards[l] ?? 0,
    });
  }
  return out;
}
