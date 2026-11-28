// Обучение: дорожка, урок, тесты (урока, блока, финальный) и квесты. id игрока — только из сессии (передаёт вызывающий код).
// Ответы проверяет сервер: вопросы уходят клиенту без верных вариантов (порядок вариантов перемешан), каждый ответ
// фиксируется с первого раза, итог считается по сохранённым ответам. Награды — grantRewards (журнал с ключом):
// XP за шаг — только за первое прохождение.

import { randomInt } from "node:crypto";
import { ApiError } from "@/lib/api-error";
import "server-only";
import { coins, learning, levels, levelForXp, xpForLevel } from "@/config/economy";
import type { InstrumentType } from "@/generated/prisma/enums";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { checkAchievementsSafe } from "@/lib/achievements/service";
import type { CourseUnlock, Quest, TestScreen, Visual } from "@/lib/learning/content";
import { buildPath, currentStep, examHref, nextAfter, stepHref, type LearningPath, type StepKind } from "@/lib/learning/path";
import { optionOrder, relabelExplanation } from "@/lib/learning/option-letters";
import { grantRewards, type GrantResult, type Reward } from "@/lib/learning/rewards";
import { lessonTestXp, passNeed, questXp, testPassed } from "@/lib/learning/scoring";
import { applyActivity, streakView, type StreakState } from "@/lib/learning/streak";
import { devBondsUnlocked } from "@/lib/login-code-logging";
import { streakWeek } from "@/lib/learning/streak-week";
import { addDays, dayKeyToDbDate, mskDayKey } from "@/lib/market/time";

type Tx = Prisma.TransactionClient;

export class LearningError extends ApiError {}

/** Данные шага из контента (Lesson.meta). */
export type StepMeta = { visuals?: Record<string, Visual>; bridge?: string | null; screen?: TestScreen | null; quest?: Quest | null };
/** Данные блока из course.json (LearningBlock.meta). */
type BlockMeta = { unlocks?: CourseUnlock[]; examTitle?: string | null; examSoon?: boolean; screen?: TestScreen | null };

const blockMeta = (m: unknown) => (m ?? {}) as BlockMeta;
const stepMeta = (m: unknown) => (m ?? {}) as StepMeta;

// ── Дорожка и шапка экрана «Обучение» ──

async function loadPath(userId: string): Promise<LearningPath> {
  const [blocks, progress, examsPassed, examAttempts] = await Promise.all([
    db.learningBlock.findMany({
      where: { isActive: true },
      orderBy: { order: "asc" },
      include: {
        lessons: {
          where: { isActive: true },
          orderBy: { order: "asc" },
          select: { id: true, slug: true, title: true, minutes: true, kind: true, comingSoon: true, _count: { select: { questions: true } } },
        },
      },
    }),
    db.lessonProgress.findMany({ where: { userId } }),
    db.ledgerEntry.findMany({
      where: { userId, idempotencyKey: { startsWith: "exam:" } },
      select: { idempotencyKey: true },
    }),
    db.testAttempt.findMany({
      where: { userId, kind: "EXAM", finishedAt: { not: null } },
      select: { blockId: true, correct: true, total: true },
    }),
  ]);
  const passed = new Set(examsPassed.map((e) => e.idempotencyKey!.slice("exam:".length)));
  const best = new Map<string, number>();
  for (const a of examAttempts) {
    if (!a.blockId || a.total === 0) continue;
    best.set(a.blockId, Math.max(best.get(a.blockId) ?? 0, a.correct / a.total));
  }
  return buildPath({
    blocks: blocks.map((b) => {
      const m = blockMeta(b.meta);
      return {
        id: b.id,
        slug: b.slug,
        title: b.title,
        subtitle: b.subtitle,
        hasExam: b.hasExam,
        examSoon: Boolean(m.examSoon),
        examTitle: m.examTitle ?? null,
        examPassed: passed.has(b.id),
        examBest: best.get(b.id) ?? null,
        unlocks: m.unlocks ?? [],
        steps: b.lessons.map((l) => ({ ...l, questions: l._count.questions })),
      };
    }),
    progress: new Map(progress.map((p) => [p.lessonId, p])),
  });
}

function streakState(s: { current: number; best: number; lastActiveDay: Date | null; freezes: number } | null): StreakState {
  return {
    current: s?.current ?? 0,
    best: s?.best ?? 0,
    lastActiveDay: s?.lastActiveDay ? s.lastActiveDay.toISOString().slice(0, 10) : null,
    freezes: s?.freezes ?? 0,
  };
}

/** Уровень, титул и прогресс XP до следующего уровня. */
export function levelInfo(xp: number) {
  const level = levelForXp(xp);
  const from = xpForLevel(level);
  const next = level < levels.max ? xpForLevel(level + 1) : null;
  return {
    level,
    title: levels.titles[level - 1],
    xp,
    levelXp: xp - from,
    levelNeed: next != null ? next - from : null,
    nextLevelXp: next,
  };
}

export async function getLearningOverview(userId: string) {
  const [path, wallet, streak] = await Promise.all([
    loadPath(userId),
    db.wallet.findUnique({ where: { userId }, select: { xp: true } }),
    db.streak.findUnique({ where: { userId } }),
  ]);
  return {
    path,
    current: currentStep(path),
    level: levelInfo(wallet?.xp ?? 0),
    streak: streakView(streakState(streak), mskDayKey(new Date())),
  };
}

/** Неделя серии для Главной: последние 7 дней по Москве с отметкой учебной активности. */
export async function getStreakWeek(userId: string, now: Date = new Date()) {
  const today = mskDayKey(now);
  const rows = await db.activityDay.findMany({
    where: { userId, day: { gte: dayKeyToDbDate(addDays(today, -6)), lte: dayKeyToDbDate(today) } },
    select: { day: true },
  });
  return { today, days: streakWeek(today, rows.map((r) => r.day.toISOString().slice(0, 10))) };
}

// ── Шаг дорожки ──

function findStep(path: LearningPath, slug: string) {
  for (const b of path) {
    const i = b.steps.findIndex((s) => s.slug === slug);
    if (i >= 0) return { block: b, step: b.steps[i], index: i };
  }
  return null;
}

/** Шаг для экрана: null — нет такого; status locked/soon — ещё закрыт. */
export async function getStep(userId: string, slug: string) {
  const path = await loadPath(userId);
  const found = findStep(path, slug);
  if (!found) return null;
  const row = await db.lesson.findUnique({ where: { slug }, select: { id: true, body: true, meta: true } });
  if (!row) return null;
  const { block, step, index } = found;
  const lessons = block.steps.filter((s) => s.kind === "LESSON");
  const meta = stepMeta(row.meta);
  return {
    id: row.id,
    slug,
    kind: step.kind,
    title: step.title,
    minutes: step.minutes,
    body: row.body,
    status: step.status,
    read: step.read,
    bestScore: step.bestScore,
    questions: step.questions,
    visuals: meta.visuals ?? {},
    bridge: meta.bridge ?? null,
    quest: meta.quest ?? null,
    blockTitle: block.title,
    blockSlug: block.slug,
    /** «урок 2 из 6» */
    lessonNumber: step.kind === "LESSON" ? lessons.findIndex((s) => s.slug === slug) + 1 : null,
    lessonCount: lessons.length,
    /** «шаг 8 из 10» (финальный тест — последний шаг) */
    stepNumber: index + 1,
    stepCount: block.steps.length + (block.exam ? 1 : 0),
    next: nextAfter(path, slug),
  };
}

/** Финальный тест блока для экрана. */
export async function getExam(userId: string, blockSlug: string) {
  const path = await loadPath(userId);
  const block = path.find((b) => b.slug === blockSlug);
  if (!block?.exam) return null;
  const questions = await db.question.count({ where: { blockId: block.id, kind: "EXAM" } });
  return { block, exam: block.exam, questions, stepCount: block.steps.length + 1 };
}

async function requireOpenStep(userId: string, slug: string, kinds: StepKind[]) {
  const path = await loadPath(userId);
  const found = findStep(path, slug);
  if (!found || !kinds.includes(found.step.kind)) throw new LearningError("NOT_FOUND", "Такого шага нет.", 404);
  if (found.step.status === "soon") throw new LearningError("LOCKED", "Этот шаг скоро появится.");
  if (found.step.status === "locked") throw new LearningError("LOCKED", "Сначала пройди предыдущий шаг.");
  return { ...found, path };
}

/** Учебная активность в день (МСК): стрик и «дни в приложении». Внутри транзакции. */
async function touchStreak(tx: Tx, userId: string, now: Date) {
  const today = mskDayKey(now);
  const [row] = await tx.$queryRaw<{ current: number; best: number; lastActiveDay: Date | null; freezes: number }[]>`
    SELECT current, best, "lastActiveDay", freezes FROM streaks WHERE "userId" = ${userId} FOR UPDATE`;
  const next = applyActivity(streakState(row ?? null), today);
  const data = { current: next.current, best: next.best, freezes: next.freezes, lastActiveDay: dayKeyToDbDate(today) };
  await tx.streak.upsert({ where: { userId }, create: { userId, ...data }, update: data });
  await tx.$executeRaw`INSERT INTO activity_days ("userId", day) VALUES (${userId}, ${dayKeyToDbDate(today)}) ON CONFLICT DO NOTHING`;
}

/** «Урок дочитан»: +XP один раз, день засчитывается в стрик. */
export async function markLessonRead(userId: string, slug: string, now = new Date()) {
  const found = await requireOpenStep(userId, slug, ["LESSON"]);
  const lessonId = found.step.id;
  const result = await db.$transaction(async (tx) => {
    // Начисления игрока — по одной (параллельные «дочитал» не столкнутся)
    await tx.$queryRaw`SELECT 1 FROM wallets WHERE "userId" = ${userId} FOR UPDATE`;
    await tx.lessonProgress.upsert({
      where: { userId_lessonId: { userId, lessonId } },
      create: { userId, lessonId, readAt: now },
      update: {},
    });
    await tx.lessonProgress.updateMany({ where: { userId, lessonId, readAt: null }, data: { readAt: now } });
    const r = learning.lessonRead;
    const granted = await grantRewards(tx, userId, [
      { currency: "XP", amount: r.xp, source: "LESSON", key: `lesson_read:${lessonId}`, refType: "lesson", refId: lessonId },
    ]);
    await touchStreak(tx, userId, now);
    return { xp: granted.xp, levelUps: granted.levelUps };
  });
  await checkAchievementsSafe(db, userId);
  return result;
}

// ── Тесты: урока, блока и финальный ──

/** TEST — тест шага (урока или блока), EXAM — финальный тест блока. */
export type AttemptTarget = { kind: "TEST"; slug: string } | { kind: "EXAM"; slug: string };

function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

async function resolveTarget(userId: string, target: AttemptTarget) {
  if (target.kind === "TEST") {
    const found = await requireOpenStep(userId, target.slug, ["LESSON", "TEST"]);
    const row = await db.lesson.findUnique({ where: { id: found.step.id }, select: { meta: true } });
    return { lessonId: found.step.id, blockId: null, title: found.step.title, screen: stepMeta(row?.meta).screen ?? null };
  }
  const path = await loadPath(userId);
  const block = path.find((b) => b.slug === target.slug);
  if (!block?.exam) throw new LearningError("NOT_FOUND", "Такого теста нет.", 404);
  if (block.exam.status === "soon") throw new LearningError("LOCKED", "Финальный тест скоро появится.");
  if (block.exam.status === "locked") throw new LearningError("LOCKED", "Финальный тест откроется после всех шагов блока.");
  const row = await db.learningBlock.findUnique({ where: { id: block.id }, select: { meta: true } });
  return { lessonId: null, blockId: block.id, title: block.exam.title, screen: blockMeta(row?.meta).screen ?? null };
}

function questionsWhere(a: { lessonId: string | null; blockId: string | null }) {
  return a.lessonId ? { lessonId: a.lessonId, kind: "LESSON_TEST" as const } : { blockId: a.blockId!, kind: "EXAM" as const };
}

/** Начать попытку: вопросы без верных ответов, варианты перемешаны (в финальном тесте — и вопросы). */
export async function startAttempt(userId: string, target: AttemptTarget) {
  const t = await resolveTarget(userId, target);
  const rows = await db.question.findMany({
    where: questionsWhere(t),
    orderBy: { order: "asc" },
    select: {
      id: true,
      text: true,
      image: true,
      options: { orderBy: { order: "asc" }, select: { id: true, text: true } },
    },
  });
  if (rows.length === 0) throw new LearningError("NO_QUESTIONS", "Вопросы ещё готовятся.", 404);
  const ordered = t.screen?.shuffleQuestions ? shuffle(rows) : rows;
  const attempt = await db.testAttempt.create({
    data: {
      userId,
      kind: target.kind,
      lessonId: t.lessonId,
      blockId: t.blockId,
      correct: 0,
      total: ordered.length,
      isFirstAttempt: false, // уточняется при завершении
    },
    select: { id: true },
  });
  // Порядок вариантов выводится из id попытки — его же видят разбор при ответе и после теста
  const questions = ordered.map((q) => ({ ...q, options: shownOptions(attempt.id, q.id, q.options) }));
  return { attemptId: attempt.id, kind: target.kind, slug: target.slug, title: t.title, need: passNeed(questions.length), questions };
}

/** Варианты в том порядке, в каком их видит игрок в этой попытке (options — в исходном порядке). */
function shownOptions<T>(attemptId: string, questionId: string, options: T[]): T[] {
  return optionOrder(`${attemptId}:${questionId}`, options.length).map((i) => options[i]);
}

/** Разбор с буквами вариантов, как они показаны в этой попытке. */
function shownExplanation(attemptId: string, questionId: string, explanation: string | null, optionCount: number) {
  return explanation && relabelExplanation(explanation, optionOrder(`${attemptId}:${questionId}`, optionCount));
}

type StoredAnswer = { questionId: string; optionId: string; correct: boolean };

async function lockAttempt(tx: Tx, userId: string, attemptId: string) {
  const [a] = await tx.$queryRaw<
    { id: string; kind: "TEST" | "EXAM"; lessonId: string | null; blockId: string | null; answers: StoredAnswer[]; finishedAt: Date | null; result: unknown }[]
  >`SELECT id, kind, "lessonId", "blockId", answers, "finishedAt", result FROM test_attempts
    WHERE id = ${attemptId} AND "userId" = ${userId} FOR UPDATE`;
  // Чужая попытка выглядит так же, как несуществующая
  if (!a) throw new LearningError("NOT_FOUND", "Попытка не найдена.", 404);
  return a;
}

export type AnswerResult = { optionId: string; correct?: boolean; correctOptionId?: string; explanation?: string | null };

/**
 * Ответ на вопрос: фиксируется с первого раза. В тесте шага в ответ — верный вариант и разбор,
 * в финальном тесте — только «ответ принят» (верные ответы — после теста).
 */
export async function answerQuestion(userId: string, attemptId: string, questionId: string, optionId: string): Promise<AnswerResult> {
  return db.$transaction(async (tx) => {
    const a = await lockAttempt(tx, userId, attemptId);
    if (a.finishedAt) throw new LearningError("FINISHED", "Попытка уже завершена.");
    const question = await tx.question.findFirst({
      where: { id: questionId, ...questionsWhere(a) },
      select: { explanation: true, options: { orderBy: { order: "asc" }, select: { id: true, isCorrect: true } } },
    });
    if (!question) throw new LearningError("NOT_FOUND", "Такого вопроса нет в этом тесте.", 404);
    const correctOption = question.options.find((o) => o.isCorrect)!;
    let answer = a.answers.find((x) => x.questionId === questionId);
    if (!answer) {
      if (!question.options.some((o) => o.id === optionId)) {
        throw new LearningError("BAD_OPTION", "Такого варианта нет.", 400);
      }
      answer = { questionId, optionId, correct: optionId === correctOption.id };
      await tx.testAttempt.update({ where: { id: a.id }, data: { answers: [...a.answers, answer] } });
    }
    // Повтор (двойное нажатие) — тот же результат, ответ не меняется
    if (a.kind === "EXAM") return { optionId: answer.optionId };
    return { optionId: answer.optionId, correct: answer.correct, correctOptionId: correctOption.id, explanation: shownExplanation(a.id, questionId, question.explanation, question.options.length) };
  });
}

export type ReviewItem = {
  questionId: string;
  text: string;
  options: { id: string; text: string }[];
  picked: string | null;
  correctOptionId: string;
  correct: boolean;
  explanation: string | null;
};

export type AttemptResult = {
  kind: "TEST" | "EXAM";
  stepKind: StepKind | null;
  correct: number;
  total: number;
  need: number;
  passed: boolean;
  firstAttempt: boolean;
  /** Заголовок и текст экрана итогов (тексты методиста или общие). */
  title: string;
  text: string;
  xp: number;
  rubliks: number;
  /** Монеты за первую сдачу экзамена (в старых сохранённых итогах поля нет). */
  coins?: number;
  /** XP за этот шаг уже был получен раньше — повторное прохождение ничего не даёт. */
  alreadyRewarded: boolean;
  /** Класс бумаг, открытый сданным тестом урока (unlocks в шапке урока). */
  unlocked: { assetClass: InstrumentType; message: string } | null;
  /** «Что открылось» — из course.json, когда финальный тест сдан. */
  opened: CourseUnlock[];
  /** «Что повторить» — темы с ошибками (только если не сдан). */
  hints: { text: string; steps: { title: string; href: string }[] }[];
  review: ReviewItem[];
  levelUps: GrantResult["levelUps"];
  /** Уровень и XP после начисления — полоска «410 / 500 XP до уровня N». */
  level: ReturnType<typeof levelInfo>;
};

function fill(text: string, v: { correct: number; total: number; need: number }) {
  return text.replace(/\{(correct|total|need)\}/g, (_, k: "correct" | "total" | "need") => String(v[k]));
}

function resultTexts(screen: TestScreen | null, v: { correct: number; total: number; need: number; passed: boolean }) {
  const r = screen?.result;
  const pick =
    v.passed && v.correct === v.total && r?.perfect
      ? r.perfect
      : v.passed
        ? (r?.passed ?? { title: "Тест пройден", text: "Отличная работа: разбери вопросы, где ошибся, и иди дальше." })
        : (r?.failed ?? {
            title: "Почти получилось",
            text: "Нужно {need} верных из {total}, у тебя {correct}. Перечитай урок и попробуй ещё раз — попыток сколько угодно.",
          });
  return { title: fill(pick.title, v), text: fill(pick.text, v) };
}

/** Завершить попытку: итог по сохранённым ответам, XP за первое прохождение. Повторный вызов — тот же итог. */
export async function finishAttempt(userId: string, attemptId: string, now = new Date()): Promise<AttemptResult> {
  const path = await loadPath(userId);
  const finished = await db.$transaction(async (tx) => {
    // Кошелёк — первым: завершения попыток одного игрока идут по очереди (и «первая попытка» считается честно)
    await tx.$queryRaw`SELECT 1 FROM wallets WHERE "userId" = ${userId} FOR UPDATE`;
    const a = await lockAttempt(tx, userId, attemptId);
    if (a.finishedAt) return a.result as AttemptResult;

    const questions = await tx.question.findMany({
      where: questionsWhere(a),
      orderBy: { order: "asc" },
      select: {
        id: true,
        text: true,
        explanation: true,
        options: { orderBy: { order: "asc" }, select: { id: true, text: true, isCorrect: true } },
      },
    });
    const total = questions.length;
    if (a.answers.length < total) throw new LearningError("NOT_COMPLETE", "Ответь на все вопросы.");
    const answers = new Map(a.answers.map((x) => [x.questionId, x]));
    const correct = questions.filter((q) => answers.get(q.id)?.correct).length;
    const need = passNeed(total);
    const passed = testPassed(correct, total);

    const earlier = await tx.testAttempt.count({
      where: { userId, kind: a.kind, lessonId: a.lessonId, blockId: a.blockId, finishedAt: { not: null }, id: { not: a.id } },
    });
    const firstAttempt = earlier === 0;
    const rewards: Reward[] = [];
    let rewardKey: string;
    let stepKind: StepKind | null = null;
    let screen: TestScreen | null = null;
    let unlocked: AttemptResult["unlocked"] = null;
    let opened: CourseUnlock[] = [];

    if (a.kind === "TEST") {
      const lessonId = a.lessonId!;
      const lesson = await tx.lesson.findUnique({
        where: { id: lessonId },
        select: { kind: true, meta: true, unlocksAssetClass: true, unlockMessage: true },
      });
      stepKind = lesson?.kind ?? "LESSON";
      screen = stepMeta(lesson?.meta).screen ?? null;
      if (stepKind === "TEST") {
        rewardKey = `block_test:${lessonId}`;
        if (passed) rewards.push({ currency: "XP", amount: learning.blockTest.xp, source: "TEST", key: rewardKey, refType: "lesson", refId: lessonId });
      } else {
        rewardKey = `lesson_test:${lessonId}`;
        const xp = lessonTestXp(correct, firstAttempt);
        if (xp > 0) rewards.push({ currency: "XP", amount: xp, source: "TEST", key: rewardKey, refType: "lesson", refId: lessonId });
      }
      const prev = await tx.lessonProgress.findUnique({ where: { userId_lessonId: { userId, lessonId } } });
      await tx.lessonProgress.upsert({
        where: { userId_lessonId: { userId, lessonId } },
        create: { userId, lessonId, attempts: 1, bestScore: correct, passedAt: passed ? now : null },
        update: {
          attempts: { increment: 1 },
          bestScore: Math.max(prev?.bestScore ?? 0, correct),
          ...(passed && !prev?.passedAt && { passedAt: now }),
        },
      });
      // Открытие класса бумаг сданным тестом урока — один раз
      if (passed && lesson?.unlocksAssetClass) {
        const rows = await tx.$queryRaw<{ userId: string }[]>`
          INSERT INTO asset_class_unlocks ("userId", "assetClass", "lessonId", "unlockedAt")
          VALUES (${userId}, ${lesson.unlocksAssetClass}::"InstrumentType", ${lessonId}, now())
          ON CONFLICT DO NOTHING RETURNING "userId"`;
        if (rows.length > 0) unlocked = { assetClass: lesson.unlocksAssetClass, message: lesson.unlockMessage ?? "" };
      }
    } else {
      const blockId = a.blockId!;
      const block = await tx.learningBlock.findUnique({ where: { id: blockId }, select: { meta: true } });
      const m = blockMeta(block?.meta);
      screen = m.screen ?? null;
      rewardKey = `exam:${blockId}`;
      if (passed) {
        const e = learning.exam;
        rewards.push(
          { currency: "XP", amount: e.xp, source: "EXAM", key: rewardKey, refType: "block", refId: blockId },
          { currency: "RUBLIK", amount: e.rubliks, source: "EXAM", key: `exam_rubliks:${blockId}`, refType: "block", refId: blockId },
          { currency: "COIN", amount: coins.examFirstPass, source: "EXAM", key: `exam_coins:${blockId}`, refType: "block", refId: blockId },
        );
        opened = m.unlocks ?? [];
        // Классы бумаг из «Что открылось» — один раз
        for (const u of opened) {
          if (u.type !== "assetClass") continue;
          await tx.$executeRaw`
            INSERT INTO asset_class_unlocks ("userId", "assetClass", "lessonId", "unlockedAt")
            VALUES (${userId}, ${u.assetClass}::"InstrumentType", NULL, now())
            ON CONFLICT DO NOTHING`;
        }
      }
    }

    const hadReward = Boolean(
      await tx.ledgerEntry.findUnique({ where: { userId_idempotencyKey: { userId, idempotencyKey: rewardKey } }, select: { id: true } }),
    );
    const granted = await grantRewards(tx, userId, rewards);
    await touchStreak(tx, userId, now);

    // «Что повторить»: темы с ошибками, больше ошибок — выше
    const wrong = new Set(questions.filter((q) => !answers.get(q.id)?.correct).map((q) => q.id.slice(q.id.lastIndexOf(":") + 1)));
    const titles = new Map(path.flatMap((b) => b.steps.map((s) => [s.slug, { title: s.title, href: stepHref(s) }] as const)));
    const hints = passed
      ? []
      : (screen?.hints ?? [])
          .map((h) => ({ h, errors: h.questions.filter((q) => wrong.has(q)).length }))
          .filter((x) => x.errors > 0)
          .sort((x, y) => y.errors - x.errors)
          .slice(0, screen?.maxHints ?? Infinity)
          .map(({ h }) => ({ text: h.text, steps: h.steps.flatMap((s) => (titles.has(s) ? [titles.get(s)!] : [])) }));

    const review: ReviewItem[] = questions.map((q) => {
      const ans = answers.get(q.id);
      return {
        questionId: q.id,
        text: q.text,
        options: shownOptions(a.id, q.id, q.options).map((o) => ({ id: o.id, text: o.text })),
        picked: ans?.optionId ?? null,
        correctOptionId: q.options.find((o) => o.isCorrect)!.id,
        correct: Boolean(ans?.correct),
        explanation: shownExplanation(a.id, q.id, q.explanation, q.options.length),
      };
    });

    const result: AttemptResult = {
      kind: a.kind,
      stepKind,
      correct,
      total,
      need,
      passed,
      firstAttempt,
      ...resultTexts(screen, { correct, total, need, passed }),
      xp: granted.xp,
      rubliks: granted.rubliks,
      coins: granted.coins,
      alreadyRewarded: granted.xp === 0 && (hadReward || (stepKind === "LESSON" && !firstAttempt)),
      unlocked,
      opened,
      hints,
      review,
      levelUps: granted.levelUps,
      level: levelInfo(granted.xpAfter),
    };
    await tx.testAttempt.update({
      where: { id: a.id },
      data: { finishedAt: now, correct, total, isFirstAttempt: firstAttempt, xpAwarded: granted.xp, result: result as unknown as Prisma.InputJsonValue },
    });
    return result;
  });
  await checkAchievementsSafe(db, userId);
  return finished;
}

// ── Квесты ──

export type QuestResult = {
  best: number;
  total: number;
  xp: number;
  alreadyRewarded: boolean;
  levelUps: GrantResult["levelUps"];
  level: ReturnType<typeof levelInfo>;
};

/** Сколько лучших решений в выборе игрока. picks[i] — номер варианта (из файла квеста) в раунде/сцене i. */
export function questBest(quest: Quest, picks: number[]) {
  const rounds = quest.type === "choice" ? quest.rounds.map((r) => r.options.map((o) => o.best)) : quest.scenes.map((s) => s.options.map((o) => o.verdict === "best"));
  if (picks.length !== rounds.length) throw new LearningError("BAD_PICKS", "Ответь на все раунды квеста.", 422);
  let best = 0;
  for (const [i, p] of picks.entries()) {
    if (!Number.isInteger(p) || p < 0 || p >= rounds[i].length) throw new LearningError("BAD_PICKS", "Такого варианта нет.", 422);
    if (rounds[i][p]) best++;
  }
  return { best, total: rounds.length };
}

/** Квест пройден до конца: XP за прохождение и лучшие решения — только в первый раз. */
export async function finishQuest(userId: string, slug: string, picks: number[], now = new Date()): Promise<QuestResult> {
  const found = await requireOpenStep(userId, slug, ["QUEST"]);
  const lessonId = found.step.id;
  const row = await db.lesson.findUnique({ where: { id: lessonId }, select: { meta: true } });
  const quest = stepMeta(row?.meta).quest;
  if (!quest) throw new LearningError("NOT_FOUND", "Квест ещё готовится.", 404);
  const { best, total } = questBest(quest, picks);
  const result = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM wallets WHERE "userId" = ${userId} FOR UPDATE`;
    const key = `quest:${lessonId}`;
    const hadReward = Boolean(
      await tx.ledgerEntry.findUnique({ where: { userId_idempotencyKey: { userId, idempotencyKey: key } }, select: { id: true } }),
    );
    // Одна запись на всю награду: повтор с лучшим результатом ничего не доначислит
    const granted = await grantRewards(tx, userId, [
      { currency: "XP", amount: questXp(slug, best), source: "CHALLENGE", key, refType: "lesson", refId: lessonId },
    ]);
    const prev = await tx.lessonProgress.findUnique({ where: { userId_lessonId: { userId, lessonId } } });
    await tx.lessonProgress.upsert({
      where: { userId_lessonId: { userId, lessonId } },
      create: { userId, lessonId, attempts: 1, bestScore: best, passedAt: now },
      update: { attempts: { increment: 1 }, bestScore: Math.max(prev?.bestScore ?? 0, best), ...(!prev?.passedAt && { passedAt: now }) },
    });
    await touchStreak(tx, userId, now);
    return { best, total, xp: granted.xp, alreadyRewarded: hadReward, levelUps: granted.levelUps, level: levelInfo(granted.xpAfter) };
  });
  await checkAchievementsSafe(db, userId);
  return result;
}

// ── Классы бумаг ──

/** Открытые игроку классы бумаг (акции — всегда) и чем открываются остальные («после урока «…»»). */
export async function getAssetClassAccess(userId: string) {
  const [unlocks, lessons, blocks] = await Promise.all([
    db.assetClassUnlock.findMany({ where: { userId }, select: { assetClass: true } }),
    db.lesson.findMany({
      where: { isActive: true, unlocksAssetClass: { not: null } },
      select: { unlocksAssetClass: true, title: true },
    }),
    db.learningBlock.findMany({ where: { isActive: true }, select: { title: true, meta: true } }),
  ]);
  const unlocked = new Set<InstrumentType>(["STOCK", ...unlocks.map((u) => u.assetClass)]);
  if (devBondsUnlocked()) unlocked.add("BOND"); // DEV_UNLOCK_BONDS — только localhost
  const unlockHint: Partial<Record<InstrumentType, string>> = {};
  for (const b of blocks) {
    for (const u of blockMeta(b.meta).unlocks ?? []) {
      if (u.type === "assetClass") unlockHint[u.assetClass] = `после финального теста блока «${b.title}»`;
    }
  }
  for (const l of lessons) unlockHint[l.unlocksAssetClass!] = `после урока «${l.title}»`;
  return { unlocked: [...unlocked], unlockHint };
}

export { examHref };
