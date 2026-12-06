// Без `server-only`: вызывают приложение (регистрация) и служебные скрипты (scripts/loadtest-seed.ts).
import { market } from "@/config/economy";
import type { Db } from "@/lib/db-client";
import { tempNickname } from "@/lib/public-id";

/**
 * Стартовое состояние нового игрока: профиль с временным ником, кошелёк,
 * портфель со стартовым капиталом (через журнал), стрик.
 * Идемпотентно: повторный вызов ничего не дублирует.
 */
export async function initPlayerState(client: Db, userId: string, publicId: number) {
  const nickname = tempNickname(publicId);
  const startCapital = market.startCapital;

  await client.$transaction(async (tx) => {
    await tx.profile.upsert({
      where: { userId },
      // Новый игрок живёт в первом жилье: переезд — окно «Новое жильё» (src/lib/wardrobe/housing.ts)
      create: { userId, nickname, nicknameLower: nickname.toLowerCase(), housingStage: 1 },
      update: {},
    });
    await tx.wallet.upsert({ where: { userId }, create: { userId }, update: {} });
    await tx.streak.upsert({ where: { userId }, create: { userId }, update: {} });

    const existing = await tx.portfolio.findUnique({ where: { userId }, select: { id: true } });
    if (existing) return;

    const portfolio = await tx.portfolio.create({ data: { userId, cash: startCapital } });
    await tx.ledgerEntry.create({
      data: {
        userId,
        portfolioId: portfolio.id,
        currency: "RUBLIK",
        amount: startCapital,
        balanceAfter: startCapital,
        source: "START_CAPITAL",
        idempotencyKey: "start_capital",
      },
    });
  });
}
