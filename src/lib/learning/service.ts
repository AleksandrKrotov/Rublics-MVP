// Обучение: дорожка, урок, тест и экзамен. id игрока — только из сессии (передаёт вызывающий код).
// Ответы проверяет сервер: вопросы уходят клиенту без верных вариантов, каждый ответ фиксируется
// с первого раза, итог считается по сохранённым ответам. Награды — grantRewards (журнал с ключом).

import { ApiError } from "@/lib/api-error";
import "server-only";
import { learning, levels, levelForXp, xpForLevel } from "@/config/economy";
import type { InstrumentType } from "@/generated/prisma/enums";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { buildPath, currentStep } from "@/lib/learning/path";
import { grantRewards, type GrantResult, type Reward } from "@/lib/learning/rewards";
import { examPassed, lessonTestPassed, lessonTestRewardSteps } from "@/lib/learning/scoring";
import { applyActivity, streakView, type StreakState } from "@/lib/learning/streak";
import { devBondsUnlocked } from "@/lib/login-code-logging";
import { dayKeyToDbDate, mskDayKey } from "@/lib/market/time";

type Tx = Prisma.TransactionClient;

export class LearningError extends ApiError {}

// ── Дорожка и шапка экрана «Обучение» ──

async function loadPath(userId: string) {
  const [blocks, progress, examsPassed] = await Promise.all([
    db.learningBlock.findMany({
      where: { isActive: true },
      orderBy: { order: "asc" },
      include: {
        lessons: {
          where: { isActive: true },
          orderBy: { order: "asc" },
          select: { id: true, slug: true, title: true, minutes: true },
        },
      },
    }),
    db.lessonProgress.findMany({ where: { userId } }),
    db.ledgerEntry.findMany({
      where: { userId, idempotencyKey: { startsWith: "exam:" } },
      select: { idempotencyKey: true },
    }),
  ]);
  const passed = new Set(examsPassed.map((e) => e.idempotencyKey!.slice("exam:".length)));
  return buildPath({
    blocks: blocks.map((b) => ({ ...b, examPassed: passed.has(b.id) })),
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

// ── Урок ──

async function findLessonStatus(userId: string, slug: string) {
  const path = await loadPath(userId);
  for (const [bi, b] of path.entries()) {
    const i = b.lessons.findIndex((l) => l.slug === slug);
    if (i >= 0) {
      const next = b.lessons[i + 1] ?? path[bi + 1]?.lessons[0] ?? null;
      return { block: b, lesson: b.lessons[i], index: i, next: next && next.slug };
    }
  }
  return null;
}

/** Урок для экрана: null — нет такого; locked — ещё закрыт. */
export async function getLesson(userId: string, slug: string) {
  const found = await findLessonStatus(userId, slug);
  if (!found) return null;
  const lesson = await db.lesson.findUnique({
    where: { slug },
    select: { id: true, slug: true, title: true, body: true, minutes: true },
  });
  if (!lesson) return null;
  return {
    ...lesson,
    status: found.lesson.status,
    read: found.lesson.read,
    blockTitle: found.block.title,
    blockSlug: found.block.slug,
    position: found.index + 1,
    blockSize: found.block.lessons.length,
    next: found.next,
  };
}

async function requireOpenLesson(userId: string, slug: string) {
  const found = await findLessonStatus(userId, slug);
  if (!found) throw new LearningError("NOT_FOUND", "Такого урока нет.", 404);
  if (found.lesson.status === "locked") throw new LearningError("LOCKED", "Сначала пройди тест предыдущего урока.");
  return found;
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

/** «Урок дочитан»: +XP и монеты один раз, день засчитывается в стрик. */
export async function markLessonRead(userId: string, slug: string, now = new Date()) {
  const found = await requireOpenLesson(userId, slug);
  const lessonId = found.lesson.id;
  return db.$transaction(async (tx) => {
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
      { currency: "COIN", amount: r.coins, source: "LESSON", key: `lesson_read_coins:${lessonId}`, refType: "lesson", refId: lessonId },
    ]);
    await touchStreak(tx, userId, now);
    return { xp: granted.xp, coins: granted.coins, levelUps: granted.levelUps };
  });
}

// ── Тест урока и экзамен ──

export type AttemptTarget = { kind: "TEST"; slug: string } | { kind: "EXAM"; slug: string };

async function resolveTarget(userId: string, target: AttemptTarget) {
  if (target.kind === "TEST") {
    const found = await requireOpenLesson(userId, target.slug);
    return { lessonId: found.lesson.id, blockId: null, title: found.lesson.title };
  }
  const path = await loadPath(userId);
  const block = path.find((b) => b.slug === target.slug);
  if (!block?.exam) throw new LearningError("NOT_FOUND", "Такого экзамена нет.", 404);
  if (block.exam.status === "locked") {
    throw new LearningError("LOCKED", "Экзамен откроется, когда сдашь тесты всех уроков блока.");
  }
  return { lessonId: null, blockId: block.id, title: block.title };
}

function questionsWhere(a: { lessonId: string | null; blockId: string | null }) {
  return a.lessonId ? { lessonId: a.lessonId, kind: "LESSON_TEST" as const } : { blockId: a.blockId!, kind: "EXAM" as const };
}

/** Начать попытку: вопросы без верных ответов. */
export async function startAttempt(userId: string, target: AttemptTarget) {
  const t = await resolveTarget(userId, target);
  const questions = await db.question.findMany({
    where: questionsWhere(t),
    orderBy: { order: "asc" },
    select: {
      id: true,
      text: true,
      image: true,
      options: { orderBy: { order: "asc" }, select: { id: true, text: true } },
    },
  });
  if (questions.length === 0) throw new LearningError("NO_QUESTIONS", "Вопросы ещё готовятся.", 404);
  const attempt = await db.testAttempt.create({
    data: {
      userId,
      kind: target.kind,
      lessonId: t.lessonId,
      blockId: t.blockId,
      correct: 0,
      total: questions.length,
      isFirstAttempt: false, // уточняется при завершении
    },
    select: { id: true },
  });
  return { attemptId: attempt.id, kind: target.kind, slug: target.slug, title: t.title, questions };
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

/** Ответ на вопрос: фиксируется с первого раза, в ответ — верный вариант и объяснение. */
export async function answerQuestion(userId: string, attemptId: string, questionId: string, optionId: string) {
  return db.$transaction(async (tx) => {
    const a = await lockAttempt(tx, userId, attemptId);
    if (a.finishedAt) throw new LearningError("FINISHED", "Попытка уже завершена.");
    const question = await tx.question.findFirst({
      where: { id: questionId, ...questionsWhere(a) },
      select: { explanation: true, options: { select: { id: true, isCorrect: true } } },
    });
    if (!question) throw new LearningError("NOT_FOUND", "Такого вопроса нет в этом тесте.", 404);
    const correctOption = question.options.find((o) => o.isCorrect)!;
    const prev = a.answers.find((x) => x.questionId === questionId);
    if (!prev) {
      if (!question.options.some((o) => o.id === optionId)) {
        throw new LearningError("BAD_OPTION", "Такого варианта нет.", 400);
      }
      const answers = [...a.answers, { questionId, optionId, correct: optionId === correctOption.id }];
      await tx.testAttempt.update({ where: { id: a.id }, data: { answers } });
      return { optionId, correct: optionId === correctOption.id, correctOptionId: correctOption.id, explanation: question.explanation };
    }
    // Повтор (двойное нажатие) — тот же результат, ответ не меняется
    return { optionId: prev.optionId, correct: prev.correct, correctOptionId: correctOption.id, explanation: question.explanation };
  });
}

export type AttemptResult = {
  kind: "TEST" | "EXAM";
  correct: number;
  total: number;
  passed: boolean;
  firstAttempt: boolean;
  xp: number;
  coins: number;
  rubliks: number;
  /** Награда за это уже была получена раньше — повторное прохождение ничего не даёт. */
  alreadyRewarded: boolean;
  unlocked: { assetClass: InstrumentType; message: string } | null;
  levelUps: GrantResult["levelUps"];
};

/** Завершить попытку: итог по сохранённым ответам, награды один раз. Повторный вызов — тот же итог. */
export async function finishAttempt(userId: string, attemptId: string, now = new Date()): Promise<AttemptResult> {
  return db.$transaction(async (tx) => {
    // Кошелёк — первым: завершения попыток одного игрока идут по очереди (и «первая попытка» считается честно)
    await tx.$queryRaw`SELECT 1 FROM wallets WHERE "userId" = ${userId} FOR UPDATE`;
    const a = await lockAttempt(tx, userId, attemptId);
    if (a.finishedAt) return a.result as AttemptResult;

    const total = await tx.question.count({ where: questionsWhere(a) });
    if (a.answers.length < total) throw new LearningError("NOT_COMPLETE", "Ответь на все вопросы.");
    const correct = a.answers.filter((x) => x.correct).length;

    const earlier = await tx.testAttempt.count({
      where: { userId, kind: a.kind, lessonId: a.lessonId, blockId: a.blockId, finishedAt: { not: null }, id: { not: a.id } },
    });
    const firstAttempt = earlier === 0;
    const rewards: Reward[] = [];
    let passed: boolean;
    let rewardKey: string;
    let unlocked: AttemptResult["unlocked"] = null;

    if (a.kind === "TEST") {
      const lessonId = a.lessonId!;
      passed = lessonTestPassed(correct);
      rewardKey = `lesson_test_xp:1:${lessonId}`;
      // Ступени по лучшему результату: уже начисленные журнал пропустит (ON CONFLICT), новые — доначислит
      for (const s of lessonTestRewardSteps(correct, total, firstAttempt)) {
        rewards.push({ currency: s.currency, amount: s.amount, source: "TEST", key: `lesson_test_${s.step}:${lessonId}`, refType: "lesson", refId: lessonId });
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
      // Открытие класса бумаг пройденным уроком — один раз
      if (passed) {
        const lesson = await tx.lesson.findUnique({ where: { id: lessonId }, select: { unlocksAssetClass: true, unlockMessage: true } });
        if (lesson?.unlocksAssetClass) {
          const rows = await tx.$queryRaw<{ userId: string }[]>`
            INSERT INTO asset_class_unlocks ("userId", "assetClass", "lessonId", "unlockedAt")
            VALUES (${userId}, ${lesson.unlocksAssetClass}::"InstrumentType", ${lessonId}, now())
            ON CONFLICT DO NOTHING RETURNING "userId"`;
          if (rows.length > 0) unlocked = { assetClass: lesson.unlocksAssetClass, message: lesson.unlockMessage ?? "" };
        }
      }
    } else {
      const blockId = a.blockId!;
      passed = examPassed(correct, total);
      rewardKey = `exam:${blockId}`;
      if (passed) {
        const e = learning.exam;
        rewards.push(
          { currency: "XP", amount: e.xp, source: "EXAM", key: rewardKey, refType: "block", refId: blockId },
          { currency: "RUBLIK", amount: e.rubliks, source: "EXAM", key: `exam_rubliks:${blockId}`, refType: "block", refId: blockId },
        );
      }
    }

    const granted = await grantRewards(tx, userId, rewards);
    await touchStreak(tx, userId, now);
    // Ничего не доначислено, хотя награда за этот тест/экзамен уже была: результат не лучше прошлого
    const alreadyRewarded =
      granted.xp + granted.coins + granted.rubliks === 0 &&
      Boolean(await tx.ledgerEntry.findUnique({ where: { userId_idempotencyKey: { userId, idempotencyKey: rewardKey } }, select: { id: true } }));

    const result: AttemptResult = {
      kind: a.kind,
      correct,
      total,
      passed,
      firstAttempt,
      xp: granted.xp,
      coins: granted.coins,
      rubliks: granted.rubliks,
      alreadyRewarded,
      unlocked,
      levelUps: granted.levelUps,
    };
    await tx.testAttempt.update({
      where: { id: a.id },
      data: { finishedAt: now, correct, total, isFirstAttempt: firstAttempt, xpAwarded: granted.xp, result: result as unknown as Prisma.InputJsonValue },
    });
    return result;
  });
}

/** Открытые игроку классы бумаг (акции — всегда) и уроки, которые открывают остальные. */
export async function getAssetClassAccess(userId: string) {
  const [unlocks, lessons] = await Promise.all([
    db.assetClassUnlock.findMany({ where: { userId }, select: { assetClass: true } }),
    db.lesson.findMany({
      where: { isActive: true, unlocksAssetClass: { not: null } },
      select: { unlocksAssetClass: true, title: true },
    }),
  ]);
  const unlocked = new Set<InstrumentType>(["STOCK", ...unlocks.map((u) => u.assetClass)]);
  if (devBondsUnlocked()) unlocked.add("BOND"); // DEV_UNLOCK_BONDS — только localhost
  const byLesson = new Map(lessons.map((l) => [l.unlocksAssetClass!, l.title]));
  return { unlocked: [...unlocked], lessonFor: Object.fromEntries(byLesson) as Partial<Record<InstrumentType, string>> };
}
