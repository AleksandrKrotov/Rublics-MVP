// Достижения: условия каждого типа (чистые правила), монеты по редкости, витрина, каталог.
import { describe, expect, it } from "vitest";
import { achievements as cfg, coins, learning, levelForXp, levels, profile } from "@/config/economy";
import { loadCourse } from "@/lib/learning/content";
import { lessonTestXp, questXp } from "@/lib/learning/scoring";
import {
  cleanStreak,
  diversification,
  evaluate,
  fixedMistakes,
  longestHoldDays,
  returnedAfterBreak,
  RULES,
  strategistRun,
  type AchievementFacts,
  type TestFact,
} from "@/lib/achievements/rules";
import { showcaseOf } from "@/lib/achievements/showcase";
import { achievements as catalog } from "../../prisma/seed/achievements";

const NOW = new Date("2026-11-28T12:00:00Z");
const day = (n: number) => new Date(NOW.getTime() - n * 86_400_000);
const t = (lessonId: string, correct: number, first: boolean, daysAgo: number, total = 5): TestFact => ({
  lessonId,
  correct,
  total,
  first,
  finishedAt: day(daysAgo),
});

function facts(over: Partial<AchievementFacts> = {}): AchievementFacts {
  return {
    now: NOW,
    tests: [],
    examsPassed: [],
    examBlocks: ["b1", "b2"],
    lessonsRead: 0,
    lessonsTotal: 14,
    buys: [],
    stopLossPlaced: false,
    positions: [],
    snapshots: [],
    streakBest: 0,
    activityDays: [],
    ...over,
  };
}
const result = (code: string, f: AchievementFacts) => evaluate(f, [code]).get(code)!;

describe("каталог достижений", () => {
  it("27 штук, коды уникальны; выключены челленджи, викторина, рейтинг и друзья", () => {
    expect(catalog).toHaveLength(27);
    expect(new Set(catalog.map((a) => a.code)).size).toBe(27);
    const off = catalog.filter((a) => a.enabled === false).map((a) => a.code).sort();
    expect(off).toEqual(["antiscam", "chart_reader", "first_league", "future_sight", "groundhog_day", "no_fun_alone", "quick_shot", "quiz_storm", "time_machine"]);
  });

  it("у каждого включённого достижения есть правило, у выключенных — нет", () => {
    for (const a of catalog) {
      if (a.enabled === false) expect(RULES[a.code], a.code).toBeUndefined();
      else expect(RULES[a.code], a.code).toBeTypeOf("function");
    }
  });

  it("монеты по редкости — из economy.ts", () => {
    expect(coins.achievement).toEqual({ BRONZE: 10, SILVER: 25, GOLD: 50, LEGEND: 100, MEME: 5 });
    expect(coins.characterCreated).toBe(100);
    expect(coins.examFirstPass).toBe(100);
  });

  it("target в каталоге — из economy.ts", () => {
    const target = (code: string) => catalog.find((a) => a.code === code)!.target;
    expect(target("bookworm")).toBeUndefined(); // число уроков курса ставит seed
    expect(target("patient")).toBe(cfg.patientDays);
    expect(target("strategist")).toBe(cfg.strategistDays);
    expect(target("week_in")).toBe(cfg.streakWeek);
  });
});

describe("обучение", () => {
  it("Первый шаг — первый сданный тест (4/5), несданный не считается", () => {
    expect(result("first_step", facts({ tests: [t("a", 3, true, 1)] })).done).toBe(false);
    expect(result("first_step", facts({ tests: [t("a", 4, true, 1)] })).done).toBe(true);
  });

  it("Отличник — 5/5 с первой попытки; 5/5 на пересдаче — нет", () => {
    expect(result("excellent", facts({ tests: [t("a", 5, false, 1)] })).done).toBe(false);
    expect(result("excellent", facts({ tests: [t("a", 5, true, 1)] })).done).toBe(true);
  });

  it("Работа над ошибками — проваленный тест пересдан на 5/5", () => {
    expect(fixedMistakes([t("a", 5, true, 2), t("a", 2, false, 1)])).toBe(false); // порядок важен
    expect(fixedMistakes([t("a", 2, true, 2), t("a", 4, false, 1)])).toBe(false); // сдан, но не 5/5
    expect(fixedMistakes([t("a", 2, true, 2), t("b", 5, true, 1)])).toBe(false); // другой тест
    expect(fixedMistakes([t("a", 2, true, 3), t("a", 5, false, 1)])).toBe(true);
  });

  it("Чистая серия — 5 первых попыток подряд на 5/5; ошибка обнуляет серию", () => {
    const four = [1, 2, 3, 4].map((i) => t(`l${i}`, 5, true, 10 - i));
    expect(cleanStreak(four)).toEqual({ current: 4, max: 4 });
    expect(result("clean_streak", facts({ tests: four }))).toEqual({ progress: 4, done: false });
    const broken = [...four, t("x", 4, true, 5), t("y", 5, true, 4)];
    expect(result("clean_streak", facts({ tests: broken }))).toEqual({ progress: 1, done: false });
    // Пересдачи в серию не входят и не рвут её
    const five = [...four, t("l4", 5, false, 5), t("l5", 5, true, 4)];
    expect(result("clean_streak", facts({ tests: five }))).toEqual({ progress: 5, done: true });
  });

  it("Выпускник, Академик — экзамены блоков", () => {
    expect(result("graduate", facts({ examsPassed: ["b1"] })).done).toBe(true);
    expect(result("academic", facts({ examsPassed: ["b1"] }))).toEqual({ progress: 1, done: false });
    expect(result("academic", facts({ examsPassed: ["b1", "b2"] }))).toEqual({ progress: 2, done: true });
    expect(result("academic", facts({ examBlocks: [], examsPassed: [] })).done).toBe(false);
  });

  it("Книжный червь — прочитаны все уроки курса, прогресс не больше их числа", () => {
    expect(result("bookworm", facts({ lessonsRead: 7 }))).toEqual({ progress: 7, done: false });
    expect(result("bookworm", facts({ lessonsRead: 14 }))).toEqual({ progress: 14, done: true });
    expect(result("bookworm", facts({ lessonsRead: 16 }))).toEqual({ progress: 14, done: true });
    expect(result("bookworm", facts({ lessonsRead: 0, lessonsTotal: 0 })).done).toBe(false);
  });

  it("Тест? Какой тест? — 0 верных в тесте", () => {
    expect(result("what_test", facts({ tests: [t("a", 1, true, 1)] })).done).toBe(false);
    expect(result("what_test", facts({ tests: [t("a", 0, true, 1)] })).done).toBe(true);
  });
});

describe("биржа", () => {
  it("Первая сделка, первая облигация, ОФЗ, стоп-лосс", () => {
    const stock = facts({ buys: [{ type: "STOCK", isOfz: false }] });
    expect(result("first_trade", stock).done).toBe(true);
    expect(result("first_bond", stock).done).toBe(false);
    const corp = facts({ buys: [{ type: "BOND", isOfz: false }] });
    expect(result("first_bond", corp).done).toBe(true);
    expect(result("state_creditor", corp).done).toBe(false);
    expect(result("state_creditor", facts({ buys: [{ type: "BOND", isOfz: true }] })).done).toBe(true);
    expect(result("insurance", facts({ stopLossPlaced: true })).done).toBe(true);
    expect(result("first_trade", facts()).done).toBe(false);
  });

  it("Не в одной корзине — 5 бумаг из 3 отраслей; 5 бумаг из 2 отраслей — ещё нет", () => {
    const pos = (sectors: (string | null)[]) => sectors.map((s, i) => ({ instrumentId: `i${i}`, sector: s, holdingSince: day(1) }));
    expect(diversification(pos(["a", "a", null]))).toEqual({ instruments: 3, sectors: 1 });
    expect(result("not_one_basket", facts({ positions: pos(["a", "a", "b", "b", "b"]) }))).toEqual({ progress: 4, done: false });
    expect(result("not_one_basket", facts({ positions: pos(["a", "b", "c"]) }))).toEqual({ progress: 3, done: false });
    expect(result("not_one_basket", facts({ positions: pos(["a", "b", "c", "c", null]) }))).toEqual({ progress: 5, done: true });
  });

  it("Терпеливый — 30 полных дней без продажи", () => {
    const p = (daysAgo: number) => [{ instrumentId: "x", sector: "a", holdingSince: day(daysAgo) }];
    expect(longestHoldDays(p(29.5), NOW)).toBe(29);
    expect(result("patient", facts({ positions: p(29.5) }))).toEqual({ progress: 29, done: false });
    expect(result("patient", facts({ positions: p(31) }))).toEqual({ progress: 30, done: true });
  });

  it("Стратег — 90 дней подряд с бумагами и без минуса с начала", () => {
    const up = (n: number) => Array.from({ length: n }, () => ({ dayReturn: 0.001, positionsCount: 2 }));
    expect(strategistRun(up(89))).toEqual({ current: 89, max: 89 });
    expect(result("strategist", facts({ snapshots: up(90) }))).toEqual({ progress: 90, done: true });
    // Минус с начала обнуляет серию; пустой портфель не считается
    const dip = [...up(50), { dayReturn: -0.2, positionsCount: 2 }, ...up(10)];
    expect(strategistRun(dip).current).toBe(0);
    const empty = Array.from({ length: 100 }, () => ({ dayReturn: 0, positionsCount: 0 }));
    expect(result("strategist", facts({ snapshots: empty })).done).toBe(false);
  });
});

describe("привычки", () => {
  it("Неделя в деле и Месяц на бирже — лучшая серия", () => {
    expect(result("week_in", facts({ streakBest: 6 }))).toEqual({ progress: 6, done: false });
    expect(result("week_in", facts({ streakBest: 7 })).done).toBe(true);
    expect(result("month_on_exchange", facts({ streakBest: 12 }))).toEqual({ progress: 12, done: false });
    expect(result("month_on_exchange", facts({ streakBest: 30 })).done).toBe(true);
  });

  it("Вернулся — сданный тест после 7+ дней без учёбы", () => {
    const test = t("a", 4, true, 0); // 28.11
    expect(returnedAfterBreak([test], ["2026-11-21", "2026-11-28"])).toBe(false); // 6 дней перерыва
    expect(returnedAfterBreak([test], ["2026-11-20", "2026-11-28"])).toBe(true); // 7 дней
    expect(returnedAfterBreak([t("a", 2, true, 0)], ["2026-11-01", "2026-11-28"])).toBe(false); // не сдан
    expect(returnedAfterBreak([test], ["2026-11-28"])).toBe(false); // первый день — не возвращение
  });
});

describe("витрина", () => {
  it("слоты по номеру, неполученные не показываются", () => {
    const items = [
      { code: "a", unlockedAt: "2026-11-01", showcaseSlot: 2 },
      { code: "b", unlockedAt: null, showcaseSlot: 1 },
      { code: "c", unlockedAt: "2026-11-02", showcaseSlot: null },
    ];
    const s = showcaseOf(items);
    expect(s).toHaveLength(profile.showcaseSlots);
    expect(s.map((x) => x?.code ?? null)).toEqual([null, "a", null]);
  });
});

describe("XP за достижения (временно для кейс-чемпионата)", () => {
  // Достижения, которых не получить в первый же день: нужно ждать
  const WAITING = ["week_in", "month_on_exchange", "patient", "strategist", "returned"];
  const firstDay = catalog.filter((a) => a.enabled !== false && !WAITING.includes(a.code));
  const xpOf = (list: typeof catalog) => list.reduce((sum, a) => sum + cfg.xp[a.rarity], 0);

  it("оба блока «хорошо» + все достижения первого дня = 10-й уровень", () => {
    // Максимум курса — по контенту, как в расчёте порогов уровней (tests/unit/learning.test.ts)
    const course = loadCourse(learning.lessonTest.questions);
    const courseMax = course.reduce(
      (total, b) =>
        total +
        b.steps.reduce<number>((sum, s) => {
          if (s.kind === "lesson") return sum + learning.lessonRead.xp + lessonTestXp(s.questions.length, true);
          if (s.kind === "test") return sum + learning.blockTest.xp;
          const q = s.quest!;
          return sum + questXp(s.slug, q.type === "choice" ? q.rounds.length : q.scenes.length);
        }, learning.exam.xp),
      0,
    );
    const good = Math.round(0.9 * courseMax);
    expect(good).toBe(1260);
    expect(firstDay.map((a) => a.code).sort()).toEqual(
      ["academic", "bookworm", "clean_streak", "excellent", "first_bond", "first_step", "first_trade", "graduate", "insurance", "mistakes_fixed", "not_one_basket", "state_creditor", "what_test"],
    );
    expect(levelForXp(good)).toBe(7);
    expect(levelForXp(good + xpOf(firstDay))).toBe(levels.max);
    // Запас: и без достижений «за ошибки» (мем, «Работа над ошибками») — тоже 10-й
    expect(levelForXp(good + xpOf(firstDay.filter((a) => a.code !== "what_test" && a.code !== "mistakes_fixed")))).toBe(levels.max);
  });

  it("XP по редкости — из economy.ts, пороги уровней прежние", () => {
    expect(cfg.xp).toEqual({ BRONZE: 100, SILVER: 200, GOLD: 300, LEGEND: 500, MEME: 50 });
    expect(levels.thresholds).toEqual([0, 100, 250, 450, 700, 950, 1200, 1600, 2300, 3300]);
  });
});
