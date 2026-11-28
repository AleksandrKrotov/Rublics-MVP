// Уровень игрока зависит только от XP. Пороги (levels.thresholds в economy.ts) меняются вместе с курсом —
// при каждом seed пересчитываем уровень у тех, у кого он разошёлся с порогами. Идемпотентно.
// Награды за уровни при этом не начисляются и не списываются: рублики за 10-й уровень уже выданы по ключу
// и остаются, рамка вычисляется из уровня.

import type { PrismaClient } from "../../src/generated/prisma/client";
import { levels } from "../../src/config/economy";

export async function syncLevels(db: PrismaClient) {
  const thresholds = [...levels.thresholds];
  // Уровень = число порогов, не превышающих XP (порог 1-го уровня — 0).
  return db.$executeRaw`
    UPDATE "wallets" w SET level = x.level
    FROM (SELECT "userId", (SELECT count(*) FROM unnest(${thresholds}::int[]) t WHERE t <= xp)::int AS level FROM "wallets") x
    WHERE w."userId" = x."userId" AND w.level <> x.level`;
}
