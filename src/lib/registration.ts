import "server-only";
import { db } from "@/lib/db";
import { initPlayerState } from "@/lib/player-init";
import { pickUniquePublicId } from "@/lib/public-id";

/**
 * Случайный publicId, которого ещё нет в базе.
 * Окончательную уникальность гарантирует @unique в БД (на случай гонки двух регистраций).
 */
export async function generateUniquePublicId(): Promise<number> {
  return pickUniquePublicId(
    async (publicId) => Boolean(await db.user.findUnique({ where: { publicId }, select: { id: true } })),
  );
}

/**
 * Стартовое состояние нового игрока (src/lib/player-init.ts): профиль с временным ником, кошелёк,
 * портфель со стартовым капиталом (через журнал), стрик. Идемпотентно.
 */
export async function initNewUser(userId: string, publicId: number) {
  await initPlayerState(db, userId, publicId);
}
