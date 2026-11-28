// Выдача достижений. Без `server-only`: вызывают приложение (после события), worker (ночная проверка
// «длительных» — «Терпеливый», «Стратег») и seed (заслуженное существующим игрокам одним проходом).
//
// checkAchievements: факты игрока → правила (rules.ts) → в одной транзакции под блокировкой кошелька:
//  - прогресс неполученных («3/5»);
//  - получено: unlockedAt ставится только если был NULL (повтор и параллельный вызов не выдадут второй раз),
//    монеты — grantRewards с ключом achievement:<code>, XP — achievement_xp:<code> (уникальность в БД;
//    уровень пересчитывает grantRewards), уведомление для тоста.
// XP за достижения — временно для кейс-чемпионата (achievements.xp в economy.ts).

import { achievements as achievementCfg, coins } from "@/config/economy";
import { Prisma } from "@/generated/prisma/client";
import type { AchievementRarity } from "@/generated/prisma/enums";
import type { Db } from "@/lib/db-client";
import { grantRewards, type Reward } from "@/lib/learning/rewards";
import { testPassed } from "@/lib/learning/scoring";
import { evaluate, RULES, type AchievementFacts } from "@/lib/achievements/rules";

export type UnlockedAchievement = { code: string; title: string; rarity: AchievementRarity; coins: number; xp: number };

/** Уроки курса для «Книжного червя»: активные, не «Скоро». */
export const COURSE_LESSONS_WHERE = { isActive: true, comingSoon: false, kind: "LESSON" } as const;

const xpReward = (code: string, rarity: AchievementRarity): Reward => ({
  currency: "XP",
  amount: achievementCfg.xp[rarity],
  source: "ACHIEVEMENT",
  key: `achievement_xp:${code}`,
  refType: "achievement",
  refId: code,
});

/** Payload уведомления ACHIEVEMENT (тост «Новая ачивка»). */
export type AchievementNotice = UnlockedAchievement;

type BlockMeta = { examSoon?: boolean } | null;

/** Всё, что нужно правилам, — одним набором запросов. */
export async function loadFacts(db: Db, userId: string, now = new Date()): Promise<AchievementFacts> {
  const portfolio = await db.portfolio.findUnique({ where: { userId }, select: { id: true } });
  const pid = portfolio?.id ?? "";
  const [tests, exams, blocks, lessonsRead, lessonsTotal, buys, stopLoss, positions, snapshots, streak, days] = await Promise.all([
    db.testAttempt.findMany({
      where: { userId, kind: "TEST", finishedAt: { not: null }, lessonId: { not: null } },
      select: { lessonId: true, correct: true, total: true, isFirstAttempt: true, finishedAt: true },
    }),
    db.testAttempt.findMany({ where: { userId, kind: "EXAM", finishedAt: { not: null } }, select: { blockId: true, correct: true, total: true } }),
    db.learningBlock.findMany({
      where: { isActive: true, questions: { some: { kind: "EXAM" } } },
      select: { id: true, meta: true },
    }),
    db.lessonProgress.count({ where: { userId, readAt: { not: null }, lesson: COURSE_LESSONS_WHERE } }),
    db.lesson.count({ where: COURSE_LESSONS_WHERE }),
    db.trade.findMany({
      where: { portfolioId: pid, side: "BUY" },
      select: { instrument: { select: { type: true, isOfz: true } } },
      distinct: ["instrumentId"],
    }),
    db.order.count({ where: { portfolioId: pid, type: "STOP_LOSS" }, take: 1 }),
    db.position.findMany({
      where: { portfolioId: pid, quantity: { gt: 0 } },
      select: { instrumentId: true, openedAt: true, lastSellAt: true, instrument: { select: { sector: true } } },
    }),
    db.dailySnapshot.findMany({ where: { portfolioId: pid }, orderBy: { date: "asc" }, select: { dayReturn: true, positionsCount: true } }),
    db.streak.findUnique({ where: { userId }, select: { best: true, current: true } }),
    db.activityDay.findMany({ where: { userId }, select: { day: true } }),
  ]);
  return {
    now,
    tests: tests.map((t) => ({ lessonId: t.lessonId!, correct: t.correct, total: t.total, first: t.isFirstAttempt, finishedAt: t.finishedAt! })),
    examsPassed: [...new Set(exams.filter((e) => e.blockId && testPassed(e.correct, e.total)).map((e) => e.blockId!))],
    examBlocks: blocks.filter((b) => !(b.meta as BlockMeta)?.examSoon).map((b) => b.id),
    lessonsRead,
    lessonsTotal,
    buys: buys.map((b) => ({ type: b.instrument.type, isOfz: b.instrument.isOfz })),
    stopLossPlaced: stopLoss > 0,
    positions: positions.map((p) => ({ instrumentId: p.instrumentId, sector: p.instrument.sector, holdingSince: p.lastSellAt ?? p.openedAt })),
    snapshots: snapshots.map((s) => ({ dayReturn: s.dayReturn == null ? null : Number(s.dayReturn), positionsCount: s.positionsCount })),
    streakBest: Math.max(streak?.best ?? 0, streak?.current ?? 0),
    activityDays: days.map((d) => d.day.toISOString().slice(0, 10)),
  };
}

/**
 * Проверить и выдать достижения игрока. Возвращает только выданные сейчас.
 * notify — создать уведомление для тоста (seed выдаёт заслуженное раньше без тостов).
 */
export async function checkAchievements(
  db: Db,
  userId: string,
  opts: { notify?: boolean; now?: Date } = {},
): Promise<UnlockedAchievement[]> {
  const notify = opts.notify ?? true;
  const now = opts.now ?? new Date();
  const [catalog, mine] = await Promise.all([
    db.achievement.findMany({ where: { enabled: true }, select: { id: true, code: true, title: true, rarity: true } }),
    db.userAchievement.findMany({ where: { userId }, select: { achievementId: true, progress: true, unlockedAt: true } }),
  ]);
  const own = new Map(mine.map((m) => [m.achievementId, m]));
  const pending = catalog.filter((a) => RULES[a.code] && !own.get(a.id)?.unlockedAt);
  if (pending.length === 0) return [];

  const results = evaluate(await loadFacts(db, userId, now), pending.map((a) => a.code));
  const changed = pending.filter((a) => {
    const r = results.get(a.code)!;
    return r.done || r.progress !== (own.get(a.id)?.progress ?? 0);
  });
  if (changed.length === 0) return [];

  return db.$transaction(async (tx) => {
    // Все начисления игрока — по одной (как в обучении)
    const [wallet] = await tx.$queryRaw<{ userId: string }[]>`SELECT "userId" FROM wallets WHERE "userId" = ${userId} FOR UPDATE`;
    if (!wallet) return [];
    const unlocked: UnlockedAchievement[] = [];
    for (const a of changed) {
      const r = results.get(a.code)!;
      const unlockedAt = r.done ? now : null;
      // unlockedAt и прогресс меняем только у неполученных: полученное не «забирается» и не выдаётся второй раз
      const rows = await tx.$queryRaw<{ unlockedAt: Date | null }[]>`
        INSERT INTO user_achievements ("userId", "achievementId", progress, "unlockedAt")
        VALUES (${userId}, ${a.id}, ${r.progress}, ${unlockedAt})
        ON CONFLICT ("userId", "achievementId") DO UPDATE
          SET progress = EXCLUDED.progress, "unlockedAt" = EXCLUDED."unlockedAt"
          WHERE user_achievements."unlockedAt" IS NULL
        RETURNING "unlockedAt"`;
      if (r.done && rows[0]?.unlockedAt) unlocked.push({ code: a.code, title: a.title, rarity: a.rarity, coins: coins.achievement[a.rarity], xp: achievementCfg.xp[a.rarity] });
    }
    if (unlocked.length === 0) return [];
    const rewards: Reward[] = unlocked.flatMap((u): Reward[] => [
      { currency: "COIN", amount: u.coins, source: "ACHIEVEMENT", key: `achievement:${u.code}`, refType: "achievement", refId: u.code },
      xpReward(u.code, u.rarity),
    ]);
    await grantRewards(tx, userId, rewards);
    if (notify) {
      await tx.notification.createMany({
        data: unlocked.map((u) => ({ userId, type: "ACHIEVEMENT" as const, payload: u as unknown as Prisma.InputJsonValue, createdAt: now })),
      });
    }
    return unlocked;
  });
}

/** То же после события в приложении: сбой проверки не должен ломать сам урок, тест или сделку. */
export async function checkAchievementsSafe(db: Db, userId: string) {
  try {
    return await checkAchievements(db, userId);
  } catch (error) {
    console.error("Ошибка проверки достижений", error instanceof Error ? error.message : error);
    return [];
  }
}

/** Все игроки (worker ночью, seed — заслуженное раньше). Возвращает, сколько достижений выдано. */
export async function checkAllPlayers(db: Db, opts: { notify?: boolean; now?: Date } = {}) {
  const users = await db.user.findMany({ where: { kind: "PLAYER", wallet: { isNot: null } }, select: { id: true } });
  let awarded = 0;
  for (const u of users) {
    try {
      awarded += (await checkAchievements(db, u.id, opts)).length;
    } catch (error) {
      console.error(`Достижения игрока ${u.id}:`, error instanceof Error ? error.message : error);
    }
  }
  return awarded;
}

/**
 * Доначисление XP за достижения, полученные до того, как достижения стали давать XP (seed).
 * Один раз: ключ achievement_xp:<code> — тот же, что при выдаче, повтор ничего не начислит.
 * Уровень (и награды за новые уровни) пересчитывает grantRewards. Возвращает, сколько XP начислено.
 */
export async function backfillAchievementXp(db: Db, opts: { userIds?: string[] } = {}) {
  const rows = await db.userAchievement.findMany({
    where: {
      unlockedAt: { not: null },
      user: { kind: "PLAYER", wallet: { isNot: null } },
      ...(opts.userIds ? { userId: { in: opts.userIds } } : {}),
    },
    select: { userId: true, achievement: { select: { code: true, rarity: true } } },
  });
  const byUser = new Map<string, Reward[]>();
  for (const r of rows) {
    const list = byUser.get(r.userId) ?? [];
    list.push(xpReward(r.achievement.code, r.achievement.rarity));
    byUser.set(r.userId, list);
  }
  let xp = 0;
  for (const [userId, rewards] of byUser) {
    try {
      xp += (await db.$transaction((tx) => grantRewards(tx, userId, rewards))).xp;
    } catch (error) {
      console.error(`XP за достижения игрока ${userId}:`, error instanceof Error ? error.message : error);
    }
  }
  return xp;
}
