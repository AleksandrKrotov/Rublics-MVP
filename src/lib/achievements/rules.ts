// Условия достижений — чистые функции над «фактами» игрока (их собирает facts.ts). Проверяются юнит-тестами.
// Каталог (названия, редкость, target) — prisma/seed/achievements.ts, числа — achievements в economy.ts.
// Достижение без правила здесь не выдаётся (выключенные: челленджи, викторина, рейтинг, друзья).

import { achievements as cfg } from "@/config/economy";
import { testPassed } from "@/lib/learning/scoring";
import { daysBetween } from "@/lib/learning/streak";
import { mskDayKey } from "@/lib/market/time";

const DAY_MS = 86_400_000;

/** Завершённая попытка теста шага (урока или блока). */
export type TestFact = { lessonId: string; correct: number; total: number; first: boolean; finishedAt: Date };

export type AchievementFacts = {
  now: Date;
  /** Завершённые попытки тестов шагов (TEST), в любом порядке. */
  tests: TestFact[];
  /** Сданные финальные тесты: id блоков. */
  examsPassed: string[];
  /** Блоки, у которых есть финальный тест (не «Скоро»). */
  examBlocks: string[];
  /** Прочитанные уроки курса (активные, не «Скоро») и сколько их всего. */
  lessonsRead: number;
  lessonsTotal: number;
  /** Покупки (без погашений). */
  buys: { type: string; isOfz: boolean }[];
  /** Хоть раз выставлен стоп-лосс. */
  stopLossPlaced: boolean;
  /** Открытые позиции: сектор (null — нет) и с какого момента бумагу не продавали. */
  positions: { instrumentId: string; sector: string | null; holdingSince: Date }[];
  /** Ночные снимки по порядку дат: доходность дня и были ли бумаги. */
  snapshots: { dayReturn: number | null; positionsCount: number }[];
  streakBest: number;
  /** Дни с учёбой (МСК, YYYY-MM-DD). */
  activityDays: string[];
};

export type RuleResult = { progress: number; done: boolean };
type Rule = (f: AchievementFacts) => RuleResult;

const flag = (done: boolean): RuleResult => ({ progress: done ? 1 : 0, done });
const count = (value: number, target: number): RuleResult => ({ progress: Math.min(Math.max(0, value), target), done: value >= target });
const sortTests = (tests: TestFact[]) => [...tests].sort((a, b) => a.finishedAt.getTime() - b.finishedAt.getTime());
const perfect = (t: TestFact) => t.total > 0 && t.correct === t.total;

/** «Чистая серия»: первые попытки по порядку — текущая и лучшая серия подряд без ошибок. */
export function cleanStreak(tests: TestFact[]) {
  let current = 0;
  let max = 0;
  for (const t of sortTests(tests).filter((x) => x.first)) {
    current = perfect(t) ? current + 1 : 0;
    max = Math.max(max, current);
  }
  return { current, max };
}

/** «Работа над ошибками»: тест, который сначала не сдан, потом пересдан без ошибок. */
export function fixedMistakes(tests: TestFact[]) {
  const failed = new Set<string>();
  for (const t of sortTests(tests)) {
    if (perfect(t) && failed.has(t.lessonId)) return true;
    if (!testPassed(t.correct, t.total)) failed.add(t.lessonId);
  }
  return false;
}

/** «Вернулся»: тест сдан в день, перед которым было ≥ breakDays полных дней без учёбы. */
export function returnedAfterBreak(tests: TestFact[], activityDays: string[], breakDays = cfg.returnedBreakDays) {
  const days = [...new Set(activityDays)].sort();
  for (const t of tests) {
    if (!testPassed(t.correct, t.total)) continue;
    const day = mskDayKey(t.finishedAt);
    const prev = days.filter((d) => d < day).at(-1);
    if (prev && daysBetween(prev, day) - 1 >= breakDays) return true;
  }
  return false;
}

/** «Терпеливый»: сколько полных дней самую «старую» бумагу не продавали. */
export function longestHoldDays(positions: AchievementFacts["positions"], now: Date) {
  return positions.reduce((max, p) => Math.max(max, Math.floor((now.getTime() - p.holdingSince.getTime()) / DAY_MS)), 0);
}

/**
 * «Стратег»: дни подряд, когда в портфеле были бумаги и доходность с начала (TWR по снимкам) ≥ 0.
 * Пустой портфель или минус — серия заново.
 */
export function strategistRun(snapshots: AchievementFacts["snapshots"]) {
  let index = 1;
  let current = 0;
  let max = 0;
  for (const s of snapshots) {
    index *= 1 + (s.dayReturn ?? 0);
    current = s.positionsCount > 0 && index >= 1 - 1e-9 ? current + 1 : 0;
    max = Math.max(max, current);
  }
  return { current, max };
}

/** «Не в одной корзине»: бумаг в портфеле и отраслей среди них. */
export function diversification(positions: AchievementFacts["positions"]) {
  const instruments = new Set(positions.map((p) => p.instrumentId)).size;
  const sectors = new Set(positions.map((p) => p.sector).filter(Boolean)).size;
  return { instruments, sectors };
}

export const RULES: Record<string, Rule> = {
  first_step: (f) => flag(f.tests.some((t) => testPassed(t.correct, t.total))),
  excellent: (f) => flag(f.tests.some((t) => t.first && perfect(t))),
  mistakes_fixed: (f) => flag(fixedMistakes(f.tests)),
  clean_streak: (f) => {
    const s = cleanStreak(f.tests);
    return s.max >= cfg.cleanStreakTests ? count(s.max, cfg.cleanStreakTests) : count(s.current, cfg.cleanStreakTests);
  },
  graduate: (f) => flag(f.examsPassed.length > 0),
  // «Книжный червь»: прочитаны все уроки курса (прогресс — до числа уроков)
  bookworm: (f) => ({ progress: Math.min(f.lessonsRead, f.lessonsTotal), done: f.lessonsTotal > 0 && f.lessonsRead >= f.lessonsTotal }),
  academic: (f) => {
    const passed = new Set(f.examsPassed);
    const done = f.examBlocks.length > 0 && f.examBlocks.every((b) => passed.has(b));
    return { progress: f.examBlocks.filter((b) => passed.has(b)).length, done };
  },
  what_test: (f) => flag(f.tests.some((t) => t.total > 0 && t.correct === 0)),

  first_trade: (f) => flag(f.buys.length > 0),
  first_bond: (f) => flag(f.buys.some((b) => b.type === "BOND")),
  state_creditor: (f) => flag(f.buys.some((b) => b.type === "BOND" && b.isOfz)),
  insurance: (f) => flag(f.stopLossPlaced),
  not_one_basket: (f) => {
    const d = diversification(f.positions);
    const done = d.instruments >= cfg.diversified.instruments && d.sectors >= cfg.diversified.sectors;
    // 5 бумаг из одной-двух отраслей — ещё не готово: прогресс не дойдёт до конца
    const target = cfg.diversified.instruments;
    return { progress: done ? target : Math.min(d.instruments, target - 1), done };
  },
  patient: (f) => count(longestHoldDays(f.positions, f.now), cfg.patientDays),
  strategist: (f) => {
    const r = strategistRun(f.snapshots);
    return r.max >= cfg.strategistDays ? count(r.max, cfg.strategistDays) : count(r.current, cfg.strategistDays);
  },

  week_in: (f) => count(f.streakBest, cfg.streakWeek),
  month_on_exchange: (f) => count(f.streakBest, cfg.streakMonth),
  returned: (f) => flag(returnedAfterBreak(f.tests, f.activityDays)),
};

/** Итог по всем правилам (codes — только эти). */
export function evaluate(facts: AchievementFacts, codes?: Iterable<string>) {
  const out = new Map<string, RuleResult>();
  for (const code of codes ?? Object.keys(RULES)) {
    const rule = RULES[code];
    if (rule) out.set(code, rule(facts));
  }
  return out;
}
