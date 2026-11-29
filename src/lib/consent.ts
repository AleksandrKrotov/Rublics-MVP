import "server-only";
import { auth as authConfig } from "@/config/economy";
import { LEGAL_DOC_IDS } from "@/content/legal";
import { db } from "@/lib/db";

/**
 * Фиксирует отметки игрока одной транзакцией, userId — только из сессии:
 * - consent — согласие со всеми документами текущей версии (auth.consentVersion):
 *   журнал ConsentRecord (документ, версия, дата и время; повтор — без дублей) и кэш в профиле;
 * - age — галочка «мне исполнилось 14 лет» (ageConfirmedAt, то же время; только если её ещё нет).
 */
export async function recordConsent(
  userId: string,
  { consent = true, age = false }: { consent?: boolean; age?: boolean } = {},
  now: Date = new Date(),
) {
  const version = authConfig.consentVersion;
  await db.$transaction([
    ...(consent
      ? [
          db.consentRecord.createMany({
            data: LEGAL_DOC_IDS.map((document) => ({ userId, document, version, acceptedAt: now })),
            skipDuplicates: true,
          }),
          db.profile.update({ where: { userId }, data: { consentAcceptedAt: now, consentVersion: version } }),
        ]
      : []),
    ...(age ? [db.profile.updateMany({ where: { userId, ageConfirmedAt: null }, data: { ageConfirmedAt: now } })] : []),
  ]);
}
