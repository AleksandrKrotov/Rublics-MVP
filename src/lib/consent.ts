import "server-only";
import { auth as authConfig } from "@/config/economy";
import { LEGAL_DOC_IDS } from "@/content/legal";
import { db } from "@/lib/db";

/**
 * Фиксирует согласие игрока со всеми документами текущей версии (auth.consentVersion):
 * журнал ConsentRecord (документ, версия, дата и время; повтор — без дублей)
 * и кэш в профиле — в одной транзакции. userId — только из сессии.
 */
export async function recordConsent(userId: string, now: Date = new Date()) {
  const version = authConfig.consentVersion;
  await db.$transaction([
    db.consentRecord.createMany({
      data: LEGAL_DOC_IDS.map((document) => ({ userId, document, version, acceptedAt: now })),
      skipDuplicates: true,
    }),
    db.profile.update({ where: { userId }, data: { consentAcceptedAt: now, consentVersion: version } }),
  ]);
}
