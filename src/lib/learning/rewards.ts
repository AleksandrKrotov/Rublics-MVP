// Начисление наград за учёбу: XP, монеты, рублики — только через журнал LedgerEntry с ключом идемпотентности.
//
// Внутри транзакции вызывающего кода:
//  1. блокируем кошелёк игрока (SELECT … FOR UPDATE) — все начисления игрока идут по одной;
//  2. каждая награда — INSERT … ON CONFLICT ("userId", "idempotencyKey") DO NOTHING: повторный или
//     параллельный запрос с тем же ключом ничего не начислит (и не уронит транзакцию ошибкой уникальности);
//  3. начисленное сразу попадает в кэш (Wallet.xp / coins, Portfolio.cash), уровень пересчитывается,
//     награды за новые уровни (рублики на 10-м) выдаются тем же способом.
// Рублики за учёбу — внешнее пополнение (EXTERNAL_RUBLIK_SOURCES): в доходность рейтинга не входят.

import { randomUUID } from "node:crypto";
import { levelForXp } from "@/config/economy";
import type { LedgerSource } from "@/generated/prisma/enums";
import { Prisma } from "@/generated/prisma/client";
import { levelUps } from "@/lib/learning/scoring";

type Tx = Prisma.TransactionClient;

export type Reward = {
  currency: "XP" | "COIN" | "RUBLIK";
  amount: number;
  source: LedgerSource;
  /** Ключ «награда один раз», например lesson_read:<lessonId>. */
  key: string;
  refType?: string;
  refId?: string;
};

export type GrantResult = {
  /** Что реально начислено сейчас (без уже выданного раньше). */
  xp: number;
  coins: number;
  rubliks: number;
  xpBefore: number;
  xpAfter: number;
  levelBefore: number;
  levelAfter: number;
  /** Новые уровни с наградами — для экрана «Новый уровень». */
  levelUps: ReturnType<typeof levelUps>;
};

/** Запись журнала с ключом (ON CONFLICT DO NOTHING): true — записано сейчас. Кэш обновляет вызывающий. */
export async function insertLedger(
  tx: Tx,
  userId: string,
  portfolioId: string | null,
  r: Reward,
  balanceAfter: Prisma.Decimal | number,
): Promise<boolean> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    INSERT INTO ledger_entries (id, "userId", "portfolioId", currency, amount, "balanceAfter", source, "refType", "refId", "idempotencyKey", "createdAt")
    VALUES (${randomUUID()}, ${userId}, ${portfolioId}, ${r.currency}::"Currency", ${r.amount}, ${balanceAfter},
            ${r.source}::"LedgerSource", ${r.refType ?? null}, ${r.refId ?? null}, ${r.key}, now())
    ON CONFLICT ("userId", "idempotencyKey") DO NOTHING
    RETURNING id`;
  return rows.length > 0;
}

/** Начислить награды (каждую — не больше одного раза за всё время). Вызывать внутри db.$transaction. */
export async function grantRewards(tx: Tx, userId: string, rewards: Reward[]): Promise<GrantResult> {
  const [wallet] = await tx.$queryRaw<{ xp: number; coins: number; level: number }[]>`
    SELECT xp, coins, level FROM wallets WHERE "userId" = ${userId} FOR UPDATE`;
  if (!wallet) throw new Error(`Нет кошелька у игрока ${userId}`);

  let portfolio: { id: string; cash: Prisma.Decimal } | null = null;
  const lockPortfolio = async () => {
    if (!portfolio) {
      [portfolio] = await tx.$queryRaw<{ id: string; cash: Prisma.Decimal }[]>`
        SELECT id, cash FROM portfolios WHERE "userId" = ${userId} FOR UPDATE`;
      if (!portfolio) throw new Error(`Нет портфеля у игрока ${userId}`);
    }
    return portfolio;
  };

  let xp = wallet.xp;
  let coins = wallet.coins;
  const granted = { xp: 0, coins: 0, rubliks: 0 };

  const apply = async (r: Reward) => {
    if (!(r.amount > 0)) return;
    if (r.currency === "RUBLIK") {
      const p = await lockPortfolio();
      const after = p.cash.plus(r.amount);
      if (await insertLedger(tx, userId, p.id, r, after)) {
        p.cash = after;
        granted.rubliks += r.amount;
      }
    } else if (r.currency === "XP") {
      if (await insertLedger(tx, userId, null, r, xp + r.amount)) {
        xp += r.amount;
        granted.xp += r.amount;
      }
    } else if (await insertLedger(tx, userId, null, r, coins + r.amount)) {
      coins += r.amount;
      granted.coins += r.amount;
    }
  };

  for (const r of rewards) await apply(r);

  // Новые уровни: награда рубликами (например, 10-й уровень) — тоже один раз
  const ups = levelUps(wallet.xp, xp);
  for (const u of ups) {
    if (u.rubliks > 0) {
      await apply({ currency: "RUBLIK", amount: u.rubliks, source: "LEVEL_REWARD", key: `level_reward:${u.level}`, refType: "level", refId: String(u.level) });
    }
  }

  const levelAfter = levelForXp(xp);
  if (granted.xp || granted.coins || levelAfter !== wallet.level) {
    await tx.wallet.update({ where: { userId }, data: { xp, coins, level: levelAfter } });
  }
  if (granted.rubliks) {
    const p = portfolio as { id: string; cash: Prisma.Decimal } | null;
    if (p) await tx.portfolio.update({ where: { id: p.id }, data: { cash: p.cash } });
  }

  return {
    ...granted,
    xpBefore: wallet.xp,
    xpAfter: xp,
    levelBefore: wallet.level,
    levelAfter,
    levelUps: ups,
  };
}
