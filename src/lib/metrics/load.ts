// Факты для метрик из основной базы (только чтение). id игроков живут только в памяти этого процесса
// и в агрегаты не попадают: compute.ts получает факты без идентификаторов.

import type { Db } from "@/lib/db-client";
import type { CounterRow, Course, Level, PlayerFacts, StepKind, Style } from "./compute";

const dbDay = (d: Date) => d.toISOString().slice(0, 10); // поле @db.Date приходит полуночью UTC

export async function loadFacts(db: Db): Promise<{
  players: PlayerFacts[];
  counters: CounterRow[];
  course: Course;
  sectors: Record<string, string | null>;
}> {
  const [users, activeDays, firsts, orders, trades, progress, attempts, blocks, instruments, counters] = await Promise.all([
    db.user.findMany({
      where: { kind: "PLAYER" },
      select: {
        id: true,
        createdAt: true,
        profile: { select: { knowledgeLevel: true, surveyStyle: true, onboardingDoneAt: true, baseLook: true } },
      },
    }),
    db.playerActiveDay.findMany({ select: { userId: true, day: true } }),
    // Первые награды: урок дочитан, квест пройден, финальный тест сдан (ключи идемпотентности журнала)
    db.$queryRaw<{ userId: string; key: string; at: Date }[]>`
      SELECT "userId", "idempotencyKey" AS key, "createdAt" AS at FROM ledger_entries
      WHERE "idempotencyKey" LIKE 'lesson_read:%' OR "idempotencyKey" LIKE 'quest:%' OR "idempotencyKey" LIKE 'exam:%'`,
    db.$queryRaw<{ userId: string; at: Date; type: string }[]>`
      SELECT p."userId", o."createdAt" AS at, o.type::text AS type FROM orders o JOIN portfolios p ON p.id = o."portfolioId"
      WHERE o."trainingNote" IS NULL`,
    db.$queryRaw<{ userId: string; at: Date; instrumentId: string; side: "BUY" | "SELL"; quantity: number }[]>`
      SELECT p."userId", t."executedAt" AS at, t."instrumentId", t.side::text AS side, t.quantity FROM trades t
      JOIN portfolios p ON p.id = t."portfolioId" WHERE t.note IS NULL`,
    db.lessonProgress.findMany({ select: { userId: true, lessonId: true, readAt: true, passedAt: true } }),
    db.testAttempt.findMany({
      where: { finishedAt: { not: null } },
      select: { userId: true, kind: true, lessonId: true, blockId: true, correct: true, total: true, isFirstAttempt: true, finishedAt: true },
      orderBy: { finishedAt: "asc" },
    }),
    db.learningBlock.findMany({
      where: { isActive: true },
      select: {
        id: true,
        order: true,
        title: true,
        hasExam: true,
        meta: true,
        lessons: { where: { isActive: true, comingSoon: false }, select: { id: true, order: true, title: true, kind: true } },
      },
    }),
    db.instrument.findMany({ select: { id: true, sector: true } }),
    db.anonymousDailyCounter.findMany(),
  ]);

  const course: Course = {
    blocks: blocks
      .filter((b) => b.lessons.length > 0)
      .map((b) => ({
        id: b.id,
        order: b.order,
        title: b.title,
        hasExam: b.hasExam && !(b.meta as { examSoon?: boolean } | null)?.examSoon,
        steps: b.lessons.map((l) => ({ id: l.id, order: l.order, title: l.title, kind: l.kind as StepKind })),
      })),
  };
  const stepKind = new Map(course.blocks.flatMap((b) => b.steps.map((s) => [s.id, s.kind] as const)));

  const facts = new Map<string, PlayerFacts>();
  for (const u of users) {
    facts.set(u.id, {
      registeredAt: u.createdAt,
      level: (u.profile?.knowledgeLevel ?? "NONE") as Level,
      style: (u.profile?.surveyStyle ?? "NONE") as Style,
      activeDays: [],
      surveyClosedAt: u.profile?.onboardingDoneAt ?? null,
      characterCreated: Boolean(u.profile?.baseLook),
      firstLessonAt: null,
      firstQuestAt: null,
      orders: [],
      trades: [],
      steps: {},
      firstAttempts: {},
      examTried: [],
      examsPassedAt: {},
    });
  }

  for (const a of activeDays) facts.get(a.userId)?.activeDays.push(dbDay(a.day));
  for (const f of firsts) {
    const p = facts.get(f.userId);
    if (!p) continue;
    if (f.key.startsWith("lesson_read:")) p.firstLessonAt = earliest(p.firstLessonAt, f.at);
    else if (f.key.startsWith("quest:")) p.firstQuestAt = earliest(p.firstQuestAt, f.at);
    else if (f.key.startsWith("exam:")) p.examsPassedAt[f.key.slice("exam:".length)] = f.at;
  }
  for (const o of orders) facts.get(o.userId)?.orders.push({ at: o.at, type: o.type });
  for (const t of trades) facts.get(t.userId)?.trades.push({ at: t.at, instrumentId: t.instrumentId, side: t.side, quantity: Number(t.quantity) });
  for (const pr of progress) {
    const p = facts.get(pr.userId);
    const kind = stepKind.get(pr.lessonId);
    if (!p || !kind) continue;
    p.steps[pr.lessonId] = { doneAt: kind === "LESSON" ? pr.readAt : pr.passedAt };
  }
  for (const a of attempts) {
    const p = facts.get(a.userId);
    if (!p) continue;
    if (a.kind === "EXAM" && a.blockId && !p.examTried.includes(a.blockId)) p.examTried.push(a.blockId);
    if (!a.isFirstAttempt) continue;
    const key = a.kind === "EXAM" ? (a.blockId ? `exam:${a.blockId}` : null) : a.lessonId;
    if (key && !p.firstAttempts[key]) p.firstAttempts[key] = { correct: a.correct, total: a.total };
  }

  return {
    players: [...facts.values()],
    counters: counters.map((c) => ({ day: dbDay(c.day), event: c.event, count: c.count })),
    course,
    sectors: Object.fromEntries(instruments.map((i) => [i.id, i.sector])),
  };
}

function earliest(a: Date | null, b: Date): Date {
  return a && a < b ? a : b;
}
