import "server-only";
import { db } from "@/lib/db";
import { generatePublicId, tempNickname } from "@/lib/public-id";
import { market, profile } from "@/config/economy";

/**
 * Случайный publicId, которого ещё нет в базе.
 * Окончательную уникальность гарантирует @unique в БД (на случай гонки двух регистраций).
 */
export async function generateUniquePublicId(): Promise<number> {
  for (let attempt = 0; attempt < profile.publicIdMaxAttempts; attempt++) {
    const publicId = generatePublicId();
    const taken = await db.user.findUnique({ where: { publicId }, select: { id: true } });
    if (!taken) return publicId;
  }
  throw new Error("Не удалось подобрать свободный publicId");
}

/**
 * Стартовое состояние нового игрока: профиль с временным ником, кошелёк,
 * портфель со стартовым капиталом (через журнал), стрик.
 * Идемпотентно: повторный вызов ничего не дублирует.
 */
export async function initNewUser(userId: string, publicId: number) {
  const nickname = tempNickname(publicId);
  const startCapital = market.startCapital;

  await db.$transaction(async (tx) => {
    await tx.profile.upsert({
      where: { userId },
      create: { userId, nickname, nicknameLower: nickname.toLowerCase() },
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
