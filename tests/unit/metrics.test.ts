// Метрики продукта (docs/metrics.md): расчёт каждой метрики на фикстурах.
import { describe, expect, it } from "vitest";
import { metrics as cfg } from "@/config/economy";
import { shouldRecord } from "@/lib/metrics/active-day";
import { assertUniqueKeys } from "@/lib/metrics/store";
import {
  activityDaily,
  completion,
  computeAll,
  funnelDaily,
  hadDiversePortfolioSince,
  median,
  northStarWeekly,
  proBehavior,
  retentionCohorts,
  TEST_SCORES_TOTAL_ORDER,
  testScores,
  timeToFirstValue,
  type Course,
  type PlayerFacts,
} from "@/lib/metrics/compute";

const at = (iso: string) => new Date(`${iso}+03:00`); // время по Москве
const MIN = 60_000;

function player(o: Partial<PlayerFacts> = {}): PlayerFacts {
  return {
    registeredAt: at("2026-11-02T10:00:00"),
    level: "NONE",
    style: "NONE",
    activeDays: [],
    surveyClosedAt: null,
    characterCreated: false,
    firstLessonAt: null,
    firstQuestAt: null,
    orders: [],
    trades: [],
    steps: {},
    firstAttempts: {},
    examTried: [],
    examsPassedAt: {},
    ...o,
  };
}

const course: Course = {
  blocks: [
    {
      id: "b1",
      order: 1,
      title: "Деньги",
      hasExam: true,
      steps: [
        { id: "l1", order: 1, title: "Урок 1", kind: "LESSON" },
        { id: "q1", order: 2, title: "Квест 1", kind: "QUEST" },
        { id: "t1", order: 3, title: "Тест блока", kind: "TEST" },
      ],
    },
    { id: "b2", order: 2, title: "Акции", hasExam: true, steps: [{ id: "l2", order: 1, title: "Урок 2", kind: "LESSON" }] },
  ],
};

const row = <T extends { segment: { type: string; name: string } }>(rows: T[], type: string, name: string) =>
  rows.find((r) => r.segment.type === type && r.segment.name === name)!;

describe("активный день", () => {
  it("в БД — только первый запрос игрока за день", () => {
    const mem = new Map<string, string>();
    expect(shouldRecord("u1", "2026-12-01", mem)).toBe(true);
    expect(shouldRecord("u1", "2026-12-01", mem)).toBe(false);
    expect(shouldRecord("u2", "2026-12-01", mem)).toBe(true);
    expect(shouldRecord("u1", "2026-12-02", mem)).toBe(true);
  });
});

describe("DAU / WAU / MAU / Stickiness", () => {
  it("окна 7 и 30 дней включают текущий день, сегменты считаются отдельно", () => {
    const a = player({ level: "BEGINNER", activeDays: ["2026-11-30"] });
    const b = player({ level: "ADVANCED", activeDays: ["2026-11-24", "2026-11-05"] });
    const c = player({ activeDays: ["2026-10-31"] }); // 31 день назад — вне MAU
    const rows = activityDaily([a, b, c], "2026-11-30", "2026-11-30");
    const all = row(rows, "all", "Все");
    expect([all.dau, all.wau, all.mau]).toEqual([1, 2, 2]);
    expect(all.stickiness).toBe(0.5);
    expect(row(rows, "level", "Новичок")).toMatchObject({ dau: 1, wau: 1, mau: 1, stickiness: 1 });
    expect(row(rows, "level", "Продвинутый")).toMatchObject({ dau: 0, wau: 1, mau: 1, stickiness: 0 });
    expect(row(rows, "level", "Средний")).toMatchObject({ dau: 0, mau: 0, stickiness: null });
    expect(rows).toHaveLength(9); // все + 4 уровня + 4 стиля
    expect(cfg.wauDays).toBe(7);
  });
});

describe("North Star", () => {
  it("заявки недели (пн–вс МСК) на активного игрока недели", () => {
    const a = player({
      activeDays: ["2026-11-30", "2026-12-02"],
      orders: [
        { at: at("2026-11-30T12:00:00"), type: "MARKET" },
        { at: at("2026-12-06T23:30:00"), type: "STOP_LOSS" }, // воскресенье по Москве — та же неделя
        { at: at("2026-12-07T00:10:00"), type: "LIMIT" }, // следующая неделя
      ],
    });
    const b = player({ activeDays: ["2026-12-01"] });
    const rows = northStarWeekly([a, b], "2026-11-30", "2026-12-07");
    const w1 = rows.find((r) => r.weekStart === "2026-11-30" && r.segment.type === "all")!;
    expect(w1).toMatchObject({ actions: 2, activePlayers: 2, perActive: 1 });
    const w2 = rows.find((r) => r.weekStart === "2026-12-07" && r.segment.type === "all")!;
    expect(w2).toMatchObject({ actions: 1, activePlayers: 0, perActive: null });
  });
});

describe("Retention", () => {
  it("D1 / D7 по когорте дня регистрации; будущий день — null", () => {
    const reg = at("2026-11-20T09:00:00");
    const a = player({ registeredAt: reg, activeDays: ["2026-11-20", "2026-11-21", "2026-11-27"] });
    const b = player({ registeredAt: reg, activeDays: ["2026-11-20", "2026-11-27"] });
    const rows = retentionCohorts([a, b], "2026-11-30");
    const all = rows.filter((r) => r.segment.type === "all");
    expect(all.find((r) => r.dayN === 1)).toMatchObject({ cohortSize: 2, retained: 1, rate: 0.5 });
    expect(all.find((r) => r.dayN === 7)).toMatchObject({ retained: 2, rate: 1 });
    expect(all.find((r) => r.dayN === 30)).toMatchObject({ retained: null, rate: null });
  });

  it("когорта сегодняшнего дня не попадает", () => {
    expect(retentionCohorts([player({ registeredAt: at("2026-12-01T10:00:00") })], "2026-11-30")).toEqual([]);
  });
});

describe("Воронка", () => {
  it("анонимные счётчики дня + когорта регистраций дня", () => {
    const day = "2026-11-20";
    const reg = at(`${day}T09:00:00`);
    const players = [
      player({
        registeredAt: reg,
        surveyClosedAt: reg,
        characterCreated: true,
        firstLessonAt: reg,
        orders: [{ at: reg, type: "MARKET" }],
        activeDays: ["2026-11-27"],
      }),
      player({ registeredAt: reg, surveyClosedAt: reg }),
    ];
    const counters = [
      { day, event: "start_open", count: 10 },
      { day, event: "login_open", count: 6 },
    ];
    const rows = funnelDaily(players, counters, day, day, "2026-11-30");
    expect(rows.map((r) => r.players)).toEqual([10, 6, 2, 2, 1, 1, 1, 1]);
    expect(rows[0].step).toBe("Открыли старт");
    // 7-й день ещё не прошёл
    const fresh = funnelDaily(players, counters, day, day, "2026-11-25");
    expect(fresh[7].players).toBeNull();
  });
});

describe("Time to First Value", () => {
  it("медиана и доля уложившихся в цель уровня; «не проходил» — все три события", () => {
    const reg = at("2026-11-20T09:00:00");
    const t = (m: number) => new Date(reg.getTime() + m * MIN);
    const players = [
      player({ level: "BEGINNER", registeredAt: reg, firstLessonAt: t(3) }),
      player({ level: "BEGINNER", registeredAt: reg, firstLessonAt: t(9) }),
      player({ level: "BEGINNER", registeredAt: reg }),
      player({ level: "ADVANCED", registeredAt: reg, orders: [{ at: t(4), type: "TAKE_PROFIT" }, { at: t(1), type: "MARKET" }] }),
      player({ level: "NONE", registeredAt: reg, firstQuestAt: t(20) }),
    ];
    const rows = timeToFirstValue(players);
    const beg = rows.find((r) => r.segment.name === "Новичок" && r.isTarget)!;
    expect(beg).toMatchObject({ players: 3, reached: 2, medianMinutes: 6, withinTarget: 1, targetMinutes: cfg.ttfvTargetMinutes.lesson });
    expect(beg.withinTargetShare).toBeCloseTo(1 / 3, 3);
    const adv = rows.find((r) => r.segment.name === "Продвинутый" && r.isTarget)!;
    expect(adv).toMatchObject({ reached: 1, medianMinutes: 4, withinTarget: 1, withinTargetShare: 1 });
    const none = rows.filter((r) => r.segment.name === "Не проходил опрос");
    expect(none).toHaveLength(3);
    expect(none.every((r) => !r.isTarget)).toBe(true);
    expect(none.find((r) => r.event.includes("квест"))).toMatchObject({ reached: 1, medianMinutes: 20, withinTarget: 0 });
    expect(rows.filter((r) => r.isTarget)).toHaveLength(3);
  });

  it("медиана", () => {
    expect(median([])).toBeNull();
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });
});

describe("Completion Rate", () => {
  it("шаг начат, когда открылся (завершён предыдущий) или есть прогресс; блок — сдан финальный тест", () => {
    const done = at("2026-11-20T10:00:00");
    const a = player({
      characterCreated: true,
      steps: { l1: { doneAt: done }, q1: { doneAt: done }, t1: { doneAt: done } },
      examsPassedAt: { b1: done },
    });
    const b = player({ characterCreated: true, steps: { l1: { doneAt: done } } }); // квест открыт, не пройден
    const c = player({ characterCreated: false }); // до курса не дошёл
    const { totals, steps } = completion([a, b, c], course);
    const all = (kind: string) => totals.find((r) => r.kind === kind && r.segment.type === "all")!;
    // уроки: l1 — начали a, b; завершили a, b. l2 — открыт a (сдан b1), не завершён
    expect(all("Уроки")).toMatchObject({ started: 3, completed: 2 });
    expect(all("Квесты")).toMatchObject({ started: 2, completed: 1, rate: 0.5 });
    expect(all("Блоки")).toMatchObject({ started: 2, completed: 1, rate: 0.5 });
    expect(steps.find((s) => s.step === "Урок 2")).toMatchObject({ started: 1, completed: 0, rate: 0 });
    expect(steps.find((s) => s.step === "Тест блока")).toMatchObject({ started: 1, completed: 1, kind: "Тест блока" });
  });
});

describe("Баллы первой попытки", () => {
  it("по тестам и сегментам + строка «Все тесты»", () => {
    const players = [
      player({ level: "BEGINNER", firstAttempts: { l1: { correct: 3, total: 5 }, "exam:b1": { correct: 6, total: 10 } } }),
      player({ level: "ADVANCED", firstAttempts: { l1: { correct: 5, total: 5 } } }),
    ];
    const rows = testScores(players, course);
    const total = (name: string) => rows.find((r) => r.step === "Все тесты" && r.segment.name === name)!;
    expect(total("Новичок")).toMatchObject({ attempts: 2, avgScorePct: 60 });
    expect(total("Продвинутый")).toMatchObject({ attempts: 1, avgScorePct: 100 });
    expect(total("Все")).toMatchObject({ attempts: 3, avgScorePct: 73.33 });
    const l1 = rows.find((r) => r.step === "Урок 1 — тест урока" && r.segment.type === "all")!;
    expect(l1).toMatchObject({ attempts: 2, avgScorePct: 80 });
    expect(rows.some((r) => r.step === "Финальный тест блока" && r.segment.name === "Новичок" && r.avgScorePct === 60)).toBe(true);
    expect(rows.some((r) => r.step.startsWith("Квест 1"))).toBe(false); // попыток нет ни у кого
  });
});

describe("Ключи таблиц метрик", () => {
  // Как в seed: блоки и шаги нумеруются с 0 (индекс в course.json)
  const seeded: Course = {
    blocks: [
      {
        id: "b1",
        order: 0,
        title: "Деньги",
        hasExam: true,
        steps: [
          { id: "l1", order: 0, title: "Урок 1", kind: "LESSON" },
          { id: "t1", order: 1, title: "Тест блока", kind: "TEST" },
        ],
      },
      { id: "b2", order: 1, title: "Акции", hasExam: true, steps: [{ id: "l2", order: 0, title: "Урок 2", kind: "LESSON" }] },
    ],
  };

  it("test_scores: тест первого урока (0, 0) не совпадает со строкой «Все тесты»", () => {
    const players = [
      player({ level: "BEGINNER", style: "EXPLORER", firstAttempts: { l1: { correct: 4, total: 5 }, l2: { correct: 5, total: 5 }, "exam:b1": { correct: 8, total: 10 } } }),
      player({ firstAttempts: { l1: { correct: 2, total: 5 } } }), // без опроса: «Не проходил опрос» и в уровне, и в стиле
    ];
    const rows = testScores(players, seeded);
    const cols = ["block_order", "step_order", "segment_type", "segment"];
    expect(() => assertUniqueKeys("test_scores", cols, rows.map((r) => [r.blockOrder, r.stepOrder, r.segment.type, r.segment.name]))).not.toThrow();
    const total = rows.filter((r) => r.step === "Все тесты");
    expect(total.every((r) => r.blockOrder === TEST_SCORES_TOTAL_ORDER && r.stepOrder === TEST_SCORES_TOTAL_ORDER)).toBe(true);
    expect(rows.find((r) => r.step === "Урок 1 — тест урока" && r.segment.type === "all")).toMatchObject({ blockOrder: 0, stepOrder: 0, attempts: 2, avgScorePct: 60 });
  });

  it("все таблицы computeAll — без повторов ключа на курсе с нумерацией с 0", () => {
    const players = [
      player({ level: "ADVANCED", activeDays: ["2026-11-02", "2026-11-03"], steps: { l1: { doneAt: at("2026-11-02T11:00:00") } }, firstAttempts: { l1: { correct: 5, total: 5 } } }),
      player({ registeredAt: at("2026-11-03T09:00:00"), activeDays: ["2026-11-03"], firstAttempts: { l1: { correct: 1, total: 5 } } }),
    ];
    const r = computeAll({ players, counters: [{ day: "2026-11-02", event: "start_open", count: 3 }], course: seeded, sectors: {}, now: at("2026-11-10T12:00:00") });
    const s = (x: { segment: { type: string; name: string } }) => [x.segment.type, x.segment.name];
    const check: [Parameters<typeof assertUniqueKeys>[0], string[], unknown[][]][] = [
      ["activity_daily", ["day", "segment_type", "segment"], r.activity.map((x) => [x.day, ...s(x)])],
      ["north_star_weekly", ["week_start", "segment_type", "segment"], r.northStar.map((x) => [x.weekStart, ...s(x)])],
      ["retention_cohorts", ["cohort_day", "segment_type", "segment", "day_n"], r.retention.map((x) => [x.cohortDay, ...s(x), x.dayN])],
      ["funnel_daily", ["day", "step_order"], r.funnel.map((x) => [x.day, x.stepOrder])],
      ["ttfv", ["segment_type", "segment", "event"], r.ttfv.map((x) => [...s(x), x.event])],
      ["completion", ["kind", "segment_type", "segment"], r.completion.totals.map((x) => [x.kind, ...s(x)])],
      ["completion_steps", ["block_order", "step_order"], r.completion.steps.map((x) => [x.blockOrder, x.stepOrder])],
      ["test_scores", ["block_order", "step_order", "segment_type", "segment"], r.testScores.map((x) => [x.blockOrder, x.stepOrder, ...s(x)])],
      ["pro_behavior", ["segment_type", "segment"], r.pro.map((x) => s(x))],
    ];
    for (const [table, cols, rows] of check) {
      expect(rows.length, table).toBeGreaterThan(0);
      expect(() => assertUniqueKeys(table, cols, rows), table).not.toThrow();
    }
  });

  it("повтор или пустое поле ключа — ошибка с именем таблицы до записи", () => {
    const cols = ["block_order", "step_order", "segment_type", "segment"];
    expect(() => assertUniqueKeys("test_scores", cols, [[0, 0, "all", "Все"], [0, 0, "all", "Все"]])).toThrow(/test_scores — повтор ключа/);
    expect(() => assertUniqueKeys("test_scores", cols, [[0, 0, "level", null]])).toThrow(/test_scores — пустое поле ключа/);
  });
});

describe("Pro Behavior", () => {
  const passed = at("2026-11-20T10:00:00");
  const after = (h: number) => new Date(passed.getTime() + h * 3_600_000);
  const sectors = { A: "Финансы", B: "Финансы", C: "Нефть", D: "Нефть", E: "IT", F: "IT" };
  const buy = (id: string, when: Date) => ({ at: when, instrumentId: id, side: "BUY" as const, quantity: 10 });

  it("портфель 5+ бумаг из 3+ отраслей после блока 1", () => {
    const p = player({ trades: ["A", "B", "C", "D", "E"].map((id, i) => buy(id, after(i + 1))) });
    expect(hadDiversePortfolioSince(p, passed, sectors)).toBe(true);
    const twoSectors = player({ trades: ["A", "B", "C", "D", "D"].map((id, i) => buy(id, after(i + 1))) });
    expect(hadDiversePortfolioSince(twoSectors, passed, sectors)).toBe(false);
    // Собран до блока и продан до сдачи — не считается
    const sold = player({
      trades: [
        ...["A", "B", "C", "D", "E"].map((id, i) => buy(id, after(-10 + i))),
        { at: after(-1), instrumentId: "E", side: "SELL" as const, quantity: 10 },
      ],
    });
    expect(hadDiversePortfolioSince(sold, passed, sectors)).toBe(false);
    // Собран до блока и держится — считается
    const held = player({ trades: ["A", "B", "C", "D", "E"].map((id, i) => buy(id, after(-10 + i))) });
    expect(hadDiversePortfolioSince(held, passed, sectors)).toBe(true);
  });

  it("доля прошедших блок 1 со стопом или диверсификацией, по сегментам", () => {
    const players = [
      player({ level: "BEGINNER", examsPassedAt: { b1: passed }, orders: [{ at: after(1), type: "STOP_LOSS" }] }),
      player({ level: "BEGINNER", examsPassedAt: { b1: passed }, orders: [{ at: after(-1), type: "TAKE_PROFIT" }] }), // до блока
      player({ level: "ADVANCED", examsPassedAt: { b1: passed }, trades: ["A", "B", "C", "D", "E"].map((id, i) => buy(id, after(i + 1))) }),
      player({ level: "ADVANCED", orders: [{ at: after(1), type: "STOP_LOSS" }] }), // блок не пройден
    ];
    const rows = proBehavior(players, course, sectors);
    expect(row(rows, "all", "Все")).toMatchObject({ block1Passed: 3, proStopOrders: 1, proPortfolio: 1, proAny: 2 });
    expect(row(rows, "level", "Новичок")).toMatchObject({ block1Passed: 2, proAny: 1, rate: 0.5 });
    expect(row(rows, "level", "Продвинутый")).toMatchObject({ block1Passed: 1, proAny: 1, rate: 1 });
  });
});

describe("computeAll", () => {
  it("детерминирован: одинаковый вход — одинаковый результат", () => {
    const input = {
      players: [player({ activeDays: ["2026-11-02", "2026-11-03"], characterCreated: true })],
      counters: [{ day: "2026-11-01", event: "start_open", count: 3 }],
      course,
      sectors: {},
      now: at("2026-11-10T12:00:00"),
    };
    const a = computeAll(input);
    expect(computeAll(input)).toEqual(a);
    expect(a.activity[0].day).toBe("2026-11-01"); // с первого дня данных
    expect(a.activity.at(-1)!.day).toBe("2026-11-10");
    expect(JSON.stringify(a)).not.toMatch(/userId|email|nickname/);
  });
});
