// Расчёт метрик продукта (docs/metrics.md) — чистые функции над фактами игроков.
// На вход — факты без персональных данных (id игрока здесь не нужен), на выход — только агрегаты.
// Загрузка фактов — load.ts, запись в базу metrics — store.ts.

import { metrics as cfg } from "@/config/economy";
import { addDays, mskDayKey, mskWeekStart } from "@/lib/market/time";

export type Level = "BEGINNER" | "INTERMEDIATE" | "ADVANCED" | "NONE";
export type Style = "STRATEGIST" | "EXPLORER" | "EXPERIMENTER" | "NONE";
export type StepKind = "LESSON" | "TEST" | "QUEST";

export type PlayerFacts = {
  registeredAt: Date;
  level: Level;
  style: Style;
  /** Активные дни по Москве ("YYYY-MM-DD"). */
  activeDays: string[];
  /** Шаг входа «опрос» закрыт (пройден или пропущен). */
  surveyClosedAt: Date | null;
  characterCreated: boolean;
  /** Первый урок, за который дали награду (lesson_read). */
  firstLessonAt: Date | null;
  /** Первый пройденный квест. */
  firstQuestAt: Date | null;
  /** Выставленные заявки (рыночная = сделка), без учебных. */
  orders: { at: Date; type: string }[];
  /** Сделки по бумагам (для состава портфеля), без погашений. */
  trades: { at: Date; instrumentId: string; side: "BUY" | "SELL"; quantity: number }[];
  /** Прогресс по шагам курса: stepId → когда завершён (урок дочитан, тест блока сдан, квест пройден). */
  steps: Record<string, { doneAt: Date | null }>;
  /** Первая завершённая попытка теста: ключ теста (stepId или exam:<blockId>) → верных/всего. */
  firstAttempts: Record<string, { correct: number; total: number }>;
  /** Блоки, где была хоть одна попытка финального теста. */
  examTried: string[];
  /** Сданные финальные тесты: blockId → когда впервые. */
  examsPassedAt: Record<string, Date>;
};

export type Course = {
  blocks: {
    id: string;
    order: number;
    title: string;
    hasExam: boolean;
    steps: { id: string; order: number; title: string; kind: StepKind }[];
  }[];
};

export type CounterRow = { day: string; event: string; count: number };

export type SegmentType = "all" | "level" | "style";
export type Segment = { type: SegmentType; name: string };

export const LEVEL_LABELS: Record<Level, string> = {
  BEGINNER: "Новичок",
  INTERMEDIATE: "Средний",
  ADVANCED: "Продвинутый",
  NONE: "Не проходил опрос",
};
export const STYLE_LABELS: Record<Style, string> = {
  STRATEGIST: "Стратег",
  EXPLORER: "Исследователь",
  EXPERIMENTER: "Экспериментатор",
  NONE: "Не проходил опрос",
};
const ALL: Segment = { type: "all", name: "Все" };

/** Все сегменты в постоянном порядке — строки есть даже для пустых сегментов. */
export function allSegments(): Segment[] {
  return [
    ALL,
    ...(Object.keys(LEVEL_LABELS) as Level[]).map((l) => ({ type: "level" as const, name: LEVEL_LABELS[l] })),
    ...(Object.keys(STYLE_LABELS) as Style[]).map((s) => ({ type: "style" as const, name: STYLE_LABELS[s] })),
  ];
}

export function segmentsOf(p: PlayerFacts): Segment[] {
  return [ALL, { type: "level", name: LEVEL_LABELS[p.level] }, { type: "style", name: STYLE_LABELS[p.style] }];
}

const segKey = (s: Segment) => `${s.type}|${s.name}`;

/** Группы игроков по сегментам: ключ сегмента → игроки. */
function bySegment(players: PlayerFacts[]): { segment: Segment; players: PlayerFacts[] }[] {
  const groups = new Map<string, { segment: Segment; players: PlayerFacts[] }>();
  for (const s of allSegments()) groups.set(segKey(s), { segment: s, players: [] });
  for (const p of players) for (const s of segmentsOf(p)) groups.get(segKey(s))!.players.push(p);
  return [...groups.values()];
}

export function ratio(num: number, den: number): number | null {
  return den > 0 ? Math.round((num / den) * 10_000) / 10_000 : null;
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  const m = s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  return Math.round(m * 100) / 100;
}

/** Дни от from до to включительно. */
export function dayRange(from: string, to: string): string[] {
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  return days;
}

/** Первый день, с которого есть данные: регистрация, активность или анонимный счётчик. */
export function firstDataDay(players: PlayerFacts[], counters: CounterRow[], today: string): string {
  let first = today;
  for (const p of players) {
    const reg = mskDayKey(p.registeredAt);
    if (reg < first) first = reg;
    for (const d of p.activeDays) if (d < first) first = d;
  }
  for (const c of counters) if (c.day < first) first = c.day;
  return first;
}

// ── DAU / WAU / MAU / Stickiness ──

export type ActivityRow = {
  day: string;
  segment: Segment;
  dau: number;
  wau: number;
  mau: number;
  stickiness: number | null;
};

export function activityDaily(players: PlayerFacts[], from: string, to: string): ActivityRow[] {
  const rows: ActivityRow[] = [];
  const groups = bySegment(players).map((g) => ({ segment: g.segment, sets: g.players.map((p) => new Set(p.activeDays)) }));
  for (const day of dayRange(from, to)) {
    const weekFrom = addDays(day, -(cfg.wauDays - 1));
    const monthFrom = addDays(day, -(cfg.mauDays - 1));
    for (const g of groups) {
      let dau = 0;
      let wau = 0;
      let mau = 0;
      for (const set of g.sets) {
        if (set.has(day)) dau++;
        let inWeek = false;
        let inMonth = false;
        for (const d of set) {
          if (d > day || d < monthFrom) continue;
          inMonth = true;
          if (d >= weekFrom) {
            inWeek = true;
            break;
          }
        }
        if (inWeek) wau++;
        if (inMonth) mau++;
      }
      rows.push({ day, segment: g.segment, dau, wau, mau, stickiness: ratio(dau, mau) });
    }
  }
  return rows;
}

// ── North Star: сделки + выставленные заявки за неделю на активного игрока недели ──

export type NorthStarRow = { weekStart: string; segment: Segment; actions: number; activePlayers: number; perActive: number | null };

export function northStarWeekly(players: PlayerFacts[], from: string, to: string): NorthStarRow[] {
  const weeks: string[] = [];
  for (let w = mskWeekStart(from); w <= to; w = addDays(w, 7)) weeks.push(w);
  const rows: NorthStarRow[] = [];
  for (const g of bySegment(players)) {
    for (const week of weeks) {
      const end = addDays(week, 6);
      let actions = 0;
      let active = 0;
      for (const p of g.players) {
        if (p.activeDays.some((d) => d >= week && d <= end)) active++;
        for (const o of p.orders) {
          const d = mskDayKey(o.at);
          if (d >= week && d <= end) actions++;
        }
      }
      rows.push({ weekStart: week, segment: g.segment, actions, activePlayers: active, perActive: ratio(actions, active) });
    }
  }
  return rows;
}

// ── Retention D1 / D7 / D30 по когортам дня регистрации ──

export type RetentionRow = {
  cohortDay: string;
  segment: Segment;
  dayN: number;
  cohortSize: number;
  /** null — N-й день ещё не прошёл целиком. */
  retained: number | null;
  rate: number | null;
};

/** lastFullDay — последний завершённый день (вчера): удержание считаем только по прошедшим дням. */
export function retentionCohorts(players: PlayerFacts[], lastFullDay: string): RetentionRow[] {
  const rows: RetentionRow[] = [];
  const cohorts = new Map<string, PlayerFacts[]>();
  for (const p of players) {
    const day = mskDayKey(p.registeredAt);
    if (day > lastFullDay) continue;
    if (!cohorts.has(day)) cohorts.set(day, []);
    cohorts.get(day)!.push(p);
  }
  for (const day of [...cohorts.keys()].sort()) {
    for (const g of bySegment(cohorts.get(day)!)) {
      for (const n of cfg.retentionDays) {
        const target = addDays(day, n);
        const observable = target <= lastFullDay;
        const retained = observable ? g.players.filter((p) => p.activeDays.includes(target)).length : null;
        rows.push({
          cohortDay: day,
          segment: g.segment,
          dayN: n,
          cohortSize: g.players.length,
          retained,
          rate: retained === null ? null : ratio(retained, g.players.length),
        });
      }
    }
  }
  return rows;
}

// ── Воронка по дням ──

export const FUNNEL_STEPS = [
  { key: "start_open", label: "Открыли старт" },
  { key: "login_open", label: "Дошли до входа" },
  { key: "registered", label: "Зарегистрировались" },
  { key: "survey_closed", label: "Прошли или пропустили опрос" },
  { key: "character", label: "Создали персонажа" },
  { key: "first_lesson", label: "Прошли первый урок" },
  { key: "first_order", label: "Первая сделка или заявка" },
  { key: "active_d7", label: `Активны на ${cfg.funnelActiveDay}-й день` },
] as const;

export type FunnelRow = { day: string; stepOrder: number; step: string; players: number | null };

/**
 * Первые два шага — анонимные счётчики дня, остальные — игроки, зарегистрированные в этот день
 * (дошли до шага когда угодно потом). «Активны на 7-й день» — null, пока 7-й день не прошёл.
 */
export function funnelDaily(players: PlayerFacts[], counters: CounterRow[], from: string, to: string, lastFullDay: string): FunnelRow[] {
  const counts = new Map(counters.map((c) => [`${c.day}|${c.event}`, c.count]));
  const cohorts = new Map<string, PlayerFacts[]>();
  for (const p of players) {
    const d = mskDayKey(p.registeredAt);
    if (!cohorts.has(d)) cohorts.set(d, []);
    cohorts.get(d)!.push(p);
  }
  const rows: FunnelRow[] = [];
  for (const day of dayRange(from, to)) {
    const cohort = cohorts.get(day) ?? [];
    const d7 = addDays(day, cfg.funnelActiveDay);
    const values: Record<(typeof FUNNEL_STEPS)[number]["key"], number | null> = {
      start_open: counts.get(`${day}|start_open`) ?? 0,
      login_open: counts.get(`${day}|login_open`) ?? 0,
      registered: cohort.length,
      survey_closed: cohort.filter((p) => p.surveyClosedAt).length,
      character: cohort.filter((p) => p.characterCreated).length,
      first_lesson: cohort.filter((p) => p.firstLessonAt).length,
      first_order: cohort.filter((p) => p.orders.length > 0).length,
      active_d7: d7 <= lastFullDay ? cohort.filter((p) => p.activeDays.includes(d7)).length : null,
    };
    FUNNEL_STEPS.forEach((s, i) => rows.push({ day, stepOrder: i + 1, step: s.label, players: values[s.key] }));
  }
  return rows;
}

// ── Time to First Value ──

export type TtfvEvent = "lesson" | "quest" | "stopOrder";
export const TTFV_EVENT_LABELS: Record<TtfvEvent, string> = {
  lesson: "Первый урок с наградой",
  quest: "Первый пройденный квест",
  stopOrder: "Первая заявка стоп-лосс или тейк-профит",
};
/** Чья это цель: Новичок — урок, Средний — квест, Продвинутый — SL/TP. */
export const TTFV_TARGET_EVENT: Record<Exclude<Level, "NONE">, TtfvEvent> = {
  BEGINNER: "lesson",
  INTERMEDIATE: "quest",
  ADVANCED: "stopOrder",
};

export function firstStopOrderAt(p: PlayerFacts): Date | null {
  let first: Date | null = null;
  for (const o of p.orders) if ((o.type === "STOP_LOSS" || o.type === "TAKE_PROFIT") && (!first || o.at < first)) first = o.at;
  return first;
}

function ttfvEventAt(p: PlayerFacts, event: TtfvEvent): Date | null {
  if (event === "lesson") return p.firstLessonAt;
  if (event === "quest") return p.firstQuestAt;
  return firstStopOrderAt(p);
}

export type TtfvRow = {
  segment: Segment;
  event: string;
  isTarget: boolean;
  targetMinutes: number;
  players: number;
  reached: number;
  medianMinutes: number | null;
  withinTarget: number;
  withinTargetShare: number | null;
};

/** По уровню из опроса: для каждого уровня — все три события, цель уровня помечена isTarget. */
export function timeToFirstValue(players: PlayerFacts[]): TtfvRow[] {
  const rows: TtfvRow[] = [];
  for (const level of Object.keys(LEVEL_LABELS) as Level[]) {
    const group = players.filter((p) => p.level === level);
    for (const event of Object.keys(TTFV_EVENT_LABELS) as TtfvEvent[]) {
      const target = cfg.ttfvTargetMinutes[event];
      const minutes: number[] = [];
      for (const p of group) {
        const at = ttfvEventAt(p, event);
        if (at) minutes.push(Math.max(0, (at.getTime() - p.registeredAt.getTime()) / 60_000));
      }
      const within = minutes.filter((m) => m <= target).length;
      rows.push({
        segment: { type: "level", name: LEVEL_LABELS[level] },
        event: TTFV_EVENT_LABELS[event],
        isTarget: level !== "NONE" && TTFV_TARGET_EVENT[level] === event,
        targetMinutes: target,
        players: group.length,
        reached: minutes.length,
        medianMinutes: median(minutes),
        withinTarget: within,
        withinTargetShare: ratio(within, group.length),
      });
    }
  }
  return rows;
}

// ── Completion Rate ──

/** Шаг открыт игроку: есть прогресс, или завершён предыдущий шаг, или (первый шаг) открыт блок. */
function stepStates(p: PlayerFacts, course: Course) {
  const states: { blockId: string; stepId: string; kind: StepKind; started: boolean; done: boolean }[] = [];
  const blocks = [...course.blocks].sort((a, b) => a.order - b.order);
  blocks.forEach((block, bi) => {
    const blockOpen = bi === 0 ? p.characterCreated : Boolean(p.examsPassedAt[blocks[bi - 1].id]);
    let prevDone = blockOpen;
    for (const step of [...block.steps].sort((a, b) => a.order - b.order)) {
      const progress = p.steps[step.id];
      const done = Boolean(progress?.doneAt);
      const started = Boolean(progress) || prevDone || done;
      states.push({ blockId: block.id, stepId: step.id, kind: step.kind, started, done });
      prevDone = done;
    }
  });
  return states;
}

export type CompletionRow = { kind: string; segment: Segment; started: number; completed: number; rate: number | null };
export type StepCompletionRow = {
  blockOrder: number;
  block: string;
  stepOrder: number;
  step: string;
  kind: string;
  started: number;
  completed: number;
  rate: number | null;
};

export const COMPLETION_KINDS = { lessons: "Уроки", blocks: "Блоки", quests: "Квесты" } as const;

export function completion(players: PlayerFacts[], course: Course): { totals: CompletionRow[]; steps: StepCompletionRow[] } {
  const totals: CompletionRow[] = [];
  for (const g of bySegment(players)) {
    const acc = { lessons: [0, 0], blocks: [0, 0], quests: [0, 0] };
    for (const p of g.players) {
      const states = stepStates(p, course);
      for (const s of states) {
        const bucket = s.kind === "LESSON" ? acc.lessons : s.kind === "QUEST" ? acc.quests : null;
        if (!bucket) continue;
        if (s.started) bucket[0]++;
        if (s.done) bucket[1]++;
      }
      for (const block of course.blocks) {
        if (!block.hasExam) continue;
        const started = states.some((s) => s.blockId === block.id && (s.done || p.steps[s.stepId])) || p.examTried.includes(block.id);
        const done = Boolean(p.examsPassedAt[block.id]);
        if (started || done) acc.blocks[0]++;
        if (done) acc.blocks[1]++;
      }
    }
    for (const [kind, [started, completed]] of Object.entries(acc) as [keyof typeof acc, number[]][]) {
      totals.push({ kind: COMPLETION_KINDS[kind], segment: g.segment, started, completed, rate: ratio(completed, started) });
    }
  }

  const steps: StepCompletionRow[] = [];
  const perPlayer = players.map((p) => new Map(stepStates(p, course).map((s) => [s.stepId, s])));
  for (const block of [...course.blocks].sort((a, b) => a.order - b.order)) {
    for (const step of [...block.steps].sort((a, b) => a.order - b.order)) {
      let started = 0;
      let completed = 0;
      for (const states of perPlayer) {
        const s = states.get(step.id);
        if (s?.started) started++;
        if (s?.done) completed++;
      }
      steps.push({
        blockOrder: block.order,
        block: block.title,
        stepOrder: step.order,
        step: step.title,
        kind: STEP_KIND_LABELS[step.kind],
        started,
        completed,
        rate: ratio(completed, started),
      });
    }
  }
  return { totals, steps };
}

const STEP_KIND_LABELS: Record<StepKind, string> = { LESSON: "Урок", TEST: "Тест блока", QUEST: "Квест" };

// ── Баллы первой попытки тестов ──

export type TestScoreRow = {
  blockOrder: number;
  block: string;
  stepOrder: number;
  step: string;
  segment: Segment;
  attempts: number;
  avgScorePct: number | null;
};

const ALL_TESTS = "Все тесты";
/**
 * Порядок строки «Все тесты». Блоки и шаги в БД нумеруются с 0 (seed: индекс в course.json),
 * поэтому 0 занят первым шагом первого блока — сводной строке нужен порядок вне диапазона курса.
 */
export const TEST_SCORES_TOTAL_ORDER = -1;
/** Порядок финального теста внутри блока — после всех шагов. */
export const TEST_SCORES_EXAM_ORDER = 1000;

/**
 * Средний балл первой завершённой попытки (верных / всего, %) по каждому тесту курса и по сегментам.
 * Строка «Все тесты» (block_order = step_order = -1) — среднее по всем первым попыткам: проверка, верно ли опрос определяет уровень.
 */
export function testScores(players: PlayerFacts[], course: Course): TestScoreRow[] {
  const tests: { key: string; blockOrder: number; block: string; stepOrder: number; step: string }[] = [];
  for (const block of [...course.blocks].sort((a, b) => a.order - b.order)) {
    for (const step of [...block.steps].sort((a, b) => a.order - b.order)) {
      tests.push({ key: step.id, blockOrder: block.order, block: block.title, stepOrder: step.order, step: step.kind === "TEST" ? step.title : `${step.title} — тест урока` });
    }
    if (block.hasExam) tests.push({ key: `exam:${block.id}`, blockOrder: block.order, block: block.title, stepOrder: TEST_SCORES_EXAM_ORDER, step: "Финальный тест блока" });
  }
  const rows: TestScoreRow[] = [];
  for (const g of bySegment(players)) {
    const all: number[] = [];
    const perTest: TestScoreRow[] = [];
    for (const t of tests) {
      const scores: number[] = [];
      for (const p of g.players) {
        const a = p.firstAttempts[t.key];
        if (a && a.total > 0) scores.push((a.correct / a.total) * 100);
      }
      all.push(...scores);
      if (!scores.length && !players.some((p) => p.firstAttempts[t.key])) continue; // у теста ещё нет попыток ни у кого
      perTest.push({ ...t, segment: g.segment, attempts: scores.length, avgScorePct: average(scores) });
    }
    rows.push({ blockOrder: TEST_SCORES_TOTAL_ORDER, block: ALL_TESTS, stepOrder: TEST_SCORES_TOTAL_ORDER, step: ALL_TESTS, segment: g.segment, attempts: all.length, avgScorePct: average(all) });
    rows.push(...perTest);
  }
  return rows;
}

function average(values: number[]): number | null {
  if (!values.length) return null;
  return Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 100) / 100;
}

// ── Conversion to «Pro» Behavior ──

/** Был ли у игрока в какой-то момент не раньше since портфель из minPapers+ бумаг минимум из minSectors отраслей. */
export function hadDiversePortfolioSince(p: PlayerFacts, since: Date, sectors: Record<string, string | null>): boolean {
  const holdings = new Map<string, number>();
  const check = () => {
    const held = [...holdings.entries()].filter(([, q]) => q > 0).map(([id]) => id);
    const sectorSet = new Set(held.map((id) => sectors[id]).filter(Boolean));
    return held.length >= cfg.pro.minPapers && sectorSet.size >= cfg.pro.minSectors;
  };
  const trades = [...p.trades].sort((a, b) => a.at.getTime() - b.at.getTime());
  let checkedAtSince = false;
  for (const t of trades) {
    if (t.at >= since && !checkedAtSince) {
      checkedAtSince = true;
      if (check()) return true;
    }
    holdings.set(t.instrumentId, (holdings.get(t.instrumentId) ?? 0) + (t.side === "BUY" ? t.quantity : -t.quantity));
    if (t.at >= since && check()) return true;
  }
  return !checkedAtSince && check();
}

export type ProRow = {
  segment: Segment;
  block1Passed: number;
  proStopOrders: number;
  proPortfolio: number;
  proAny: number;
  rate: number | null;
};

export function proBehavior(players: PlayerFacts[], course: Course, sectors: Record<string, string | null>): ProRow[] {
  const first = [...course.blocks].sort((a, b) => a.order - b.order)[0];
  return bySegment(players).map((g) => {
    let passed = 0;
    let stop = 0;
    let portfolio = 0;
    let any = 0;
    for (const p of g.players) {
      const since = first ? p.examsPassedAt[first.id] : undefined;
      if (!since) continue;
      passed++;
      const s = p.orders.some((o) => (o.type === "STOP_LOSS" || o.type === "TAKE_PROFIT") && o.at >= since);
      const d = hadDiversePortfolioSince(p, since, sectors);
      if (s) stop++;
      if (d) portfolio++;
      if (s || d) any++;
    }
    return { segment: g.segment, block1Passed: passed, proStopOrders: stop, proPortfolio: portfolio, proAny: any, rate: ratio(any, passed) };
  });
}

// ── Всё вместе ──

export type MetricsResult = ReturnType<typeof computeAll>;

export function computeAll(input: {
  players: PlayerFacts[];
  counters: CounterRow[];
  course: Course;
  sectors: Record<string, string | null>;
  now: Date;
}) {
  const today = mskDayKey(input.now);
  const lastFullDay = addDays(today, -1);
  const from = firstDataDay(input.players, input.counters, today);
  return {
    today,
    activity: activityDaily(input.players, from, today),
    northStar: northStarWeekly(input.players, from, today),
    retention: retentionCohorts(input.players, lastFullDay),
    funnel: funnelDaily(input.players, input.counters, from, today, lastFullDay),
    ttfv: timeToFirstValue(input.players),
    completion: completion(input.players, input.course),
    testScores: testScores(input.players, input.course),
    pro: proBehavior(input.players, input.course, input.sectors),
    playersTotal: input.players.length,
  };
}
