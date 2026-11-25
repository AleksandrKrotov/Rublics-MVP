// Сколько дают тест и экзамен. Числа — из economy.ts (learning). Чистые функции.

import { learning, levelForXp, levels } from "@/config/economy";

/**
 * Ступени награды за тест урока — по лучшему результату. Каждая ступень — своя запись журнала
 * с ключом идемпотентности, поэтому пересдача доначисляет только недостающие ступени,
 * а параллельные запросы их не задваивают.
 *  - `xp:<n>` — 10 XP за n-й верный ответ (n = 1…total);
 *  - `perfect` — +20 XP, только за 5/5 с первой попытки;
 *  - `pass` — монеты за сдачу (верных ≥ порога), `pass_bonus` — бонус монет за долю верных ≥ порога.
 * Ключ в журнале: `lesson_test_<step>:<lessonId>` (см. service.ts).
 */
export type TestRewardStep = { step: string; currency: "XP" | "COIN"; amount: number };

export function lessonTestRewardSteps(correct: number, total: number, firstAttempt: boolean): TestRewardStep[] {
  const t = learning.lessonTest;
  const steps: TestRewardStep[] = [];
  for (let n = 1; n <= correct; n++) steps.push({ step: `xp:${n}`, currency: "XP", amount: t.xpPerCorrect });
  if (firstAttempt && total > 0 && correct === total) steps.push({ step: "perfect", currency: "XP", amount: t.perfectFirstTryBonusXp });
  if (lessonTestPassed(correct)) {
    steps.push({ step: "pass", currency: "COIN", amount: t.coinsOnPass });
    if (total > 0 && correct / total >= t.coinsBonusThreshold) steps.push({ step: "pass_bonus", currency: "COIN", amount: t.coinsBonus });
  }
  return steps;
}

/** Сколько XP за тест положено всего при таком лучшем результате (максимум — 70 за 5/5 с первой попытки). */
export function lessonTestXp(correct: number, total: number, firstAttempt: boolean) {
  return lessonTestRewardSteps(correct, total, firstAttempt)
    .filter((s) => s.currency === "XP")
    .reduce((sum, s) => sum + s.amount, 0);
}

export function lessonTestPassed(correct: number) {
  return correct >= learning.lessonTest.passCorrect;
}

/** Монеты за сдачу теста (+бонус при доле верных ≥ порога). */
export function lessonTestPassCoins(correct: number, total: number) {
  return lessonTestRewardSteps(correct, total, false)
    .filter((s) => s.currency === "COIN")
    .reduce((sum, s) => sum + s.amount, 0);
}

export function examPassed(correct: number, total: number) {
  return total > 0 && correct / total >= learning.exam.passShare;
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
