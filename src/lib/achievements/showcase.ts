// Витрина профиля: до profile.showcaseSlots полученных достижений, игрок выбирает слот сам.
// Без `server-only` — проверяется интеграционным тестом на БД.
import { profile } from "@/config/economy";
import type { Db } from "@/lib/db-client";

type Slotted = { unlockedAt: string | null; showcaseSlot: number | null };

/** Слоты 1…N: в каждом — полученное достижение или null. */
export function showcaseOf<T extends Slotted>(items: T[]): (T | null)[] {
  return Array.from({ length: profile.showcaseSlots }, (_, i) => items.find((a) => a.unlockedAt && a.showcaseSlot === i + 1) ?? null);
}

/**
 * Поставить полученное достижение в слот (slot = null — убрать). Слот занят — прежнее уходит из витрины,
 * то же достижение в другом слоте — переезжает. Не полученное, выключенное или чужое — отказ.
 */
export async function setShowcase(db: Db, userId: string, code: string, slot: number | null) {
  if (slot != null && (!Number.isInteger(slot) || slot < 1 || slot > profile.showcaseSlots)) {
    return { ok: false as const, error: "Такого слота нет." };
  }
  const a = await db.achievement.findUnique({ where: { code }, select: { id: true, enabled: true } });
  if (!a?.enabled) return { ok: false as const, error: "Такого достижения нет." };
  return db.$transaction(async (tx) => {
    // Витрина игрока меняется по одной (параллельные нажатия не столкнутся на уникальности слота)
    await tx.$queryRaw`SELECT 1 FROM wallets WHERE "userId" = ${userId} FOR UPDATE`;
    const mine = await tx.userAchievement.findUnique({ where: { userId_achievementId: { userId, achievementId: a.id } } });
    if (!mine?.unlockedAt) return { ok: false as const, error: "В витрину можно поставить только полученное достижение." };
    await tx.userAchievement.update({ where: { userId_achievementId: { userId, achievementId: a.id } }, data: { showcaseSlot: null } });
    if (slot != null) {
      await tx.userAchievement.updateMany({ where: { userId, showcaseSlot: slot }, data: { showcaseSlot: null } });
      await tx.userAchievement.update({ where: { userId_achievementId: { userId, achievementId: a.id } }, data: { showcaseSlot: slot } });
    }
    return { ok: true as const, slot };
  });
}
