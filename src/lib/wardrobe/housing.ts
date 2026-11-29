// Жильё по уровню и переезд (макет «15.4»). Стадия — из уровня (housingStageForLevel), в профиле —
// последняя применённая (housingStage). Если уровень вырос до новой стадии, при первом расчёте:
//  - интерьер, которому нет места в новом жилье, снимается и остаётся в инвентаре (housingDisplaced, макет «16»);
//  - housingMovedFrom = прежняя стадия → окно «Новое жильё» (один раз, пока игрок его не закроет).
// housingStage = NULL (игрок был до жилья) — ставится по уровню без окна переезда.
// Показываем всегда жильё по текущему уровню; housingStage нужен только, чтобы заметить переезд.
import { housingStageForLevel } from "@/config/economy";
import type { Db } from "@/lib/db-client";
import { displacedBy } from "@/lib/wardrobe/rules";

export type HousingState = { stage: number; movedFrom: number | null; displaced: string[]; level: number };

export async function syncHousing(db: Db, userId: string): Promise<HousingState> {
  const [p, w] = await Promise.all([
    db.profile.findUnique({ where: { userId }, select: { housingStage: true, housingMovedFrom: true, housingDisplaced: true } }),
    db.wallet.findUnique({ where: { userId }, select: { level: true } }),
  ]);
  const level = w?.level ?? 1;
  const stage = housingStageForLevel(level);
  if (!p) return { stage, movedFrom: null, displaced: [], level };
  if (p.housingStage != null && p.housingStage >= stage) {
    return { stage, movedFrom: p.housingMovedFrom, displaced: p.housingDisplaced, level };
  }

  return db.$transaction(async (tx) => {
    // Под блокировкой профиля: параллельные запросы переезжают один раз
    const [row] = await tx.$queryRaw<{ housingStage: number | null; housingMovedFrom: number | null; housingDisplaced: string[] }[]>`
      SELECT "housingStage", "housingMovedFrom", "housingDisplaced" FROM profiles WHERE "userId" = ${userId} FOR UPDATE`;
    if (row.housingStage != null && row.housingStage >= stage) {
      return { stage, movedFrom: row.housingMovedFrom, displaced: row.housingDisplaced, level };
    }
    if (row.housingStage == null) {
      await tx.profile.update({ where: { userId }, data: { housingStage: stage } });
      return { stage, movedFrom: null, displaced: row.housingDisplaced, level };
    }
    const equipped = await tx.userItem.findMany({ where: { userId, equipped: true }, select: { itemCode: true } });
    const moved = displacedBy(
      equipped.map((e) => e.itemCode),
      stage,
    );
    if (moved.length) await tx.userItem.updateMany({ where: { userId, itemCode: { in: moved } }, data: { equipped: false } });
    const displaced = [...new Set([...row.housingDisplaced, ...moved])];
    const movedFrom = row.housingMovedFrom ?? row.housingStage;
    await tx.profile.update({ where: { userId }, data: { housingStage: stage, housingMovedFrom: movedFrom, housingDisplaced: displaced } });
    return { stage, movedFrom, displaced, level };
  });
}

/** Окно «Новое жильё» закрыто — больше не показываем. */
export async function acknowledgeMove(db: Db, userId: string) {
  await db.profile.update({ where: { userId }, data: { housingMovedFrom: null } });
}

/** Карточка «Предмет не помещается в новое жильё» закрыта. */
export async function dismissDisplaced(db: Db, userId: string) {
  await db.profile.update({ where: { userId }, data: { housingDisplaced: [] } });
}
