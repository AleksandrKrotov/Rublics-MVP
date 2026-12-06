// Без `server-only`: вызывают worker и тесты.
// Минимизация данных входа (docs/data-map.md, «Cookie и логи»): сроки — auth.retention в economy.ts.
// Better Auth сам удаляет сессию, только когда к нему приходят с просроченной cookie, а паузы между письмами
// остаются, если человек запросил код и не вошёл, — поэтому worker чистит это раз в сутки.
import { auth } from "@/config/economy";
import type { Db } from "@/lib/db-client";

const DAY_MS = 24 * 60 * 60 * 1000;

export type AuthCleanupResult = { sessions: number; verifications: number; cooldowns: number; counters: number };

/** Удалить устаревшие данные входа. Активные сессии, живые коды и текущие окна счётчиков не трогает. */
export async function cleanupAuthData(db: Db, now = new Date()): Promise<AuthCleanupResult> {
  const sessionCutoff = new Date(now.getTime() - auth.retention.sessionKeepDays * DAY_MS);
  const otpCutoff = new Date(now.getTime() - auth.retention.otpKeepDays * DAY_MS);
  const [sessions, verifications, cooldowns, counters] = await db.$transaction([
    db.session.deleteMany({ where: { expiresAt: { lt: sessionCutoff } } }),
    // Код живёт минуты: и создан, и истёк раньше срока хранения
    db.verification.deleteMany({ where: { createdAt: { lt: otpCutoff }, expiresAt: { lt: otpCutoff } } }),
    db.otpCooldown.deleteMany({ where: { lastSentAt: { lt: otpCutoff } } }),
    db.otpSendCounter.deleteMany({ where: { expiresAt: { lte: now } } }),
  ]);
  return {
    sessions: sessions.count,
    verifications: verifications.count,
    cooldowns: cooldowns.count,
    counters: counters.count,
  };
}
