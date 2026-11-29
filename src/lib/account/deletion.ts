// Без `server-only`: вызывают приложение и worker.
// Удаление аккаунта (макет «15.2»): игрок запрашивает, profile.accountDeletionGraceDays дней можно отменить,
// потом worker удаляет пользователя целиком. Все таблицы игрока ссылаются на users с ON DELETE CASCADE
// (профиль, кошелёк, журнал, портфель, сделки, заявки, снимки, прогресс, достижения, уведомления, согласия, сессии…).
// Отдельно чистим то, что хранится по почте без связи с users: коды входа и счётчики отправки.
import type { Db } from "@/lib/db-client";
import { deletionCutoff } from "@/lib/account/deletion-rules";

/** Запросить удаление. Повтор не сдвигает дату. */
export async function requestAccountDeletion(db: Db, userId: string, now = new Date()) {
  await db.profile.updateMany({ where: { userId, deletionRequestedAt: null }, data: { deletionRequestedAt: now } });
}

/** Отменить удаление (пока worker его не выполнил). */
export async function cancelAccountDeletion(db: Db, userId: string) {
  await db.profile.updateMany({ where: { userId }, data: { deletionRequestedAt: null } });
}

/** Удалить всех, у кого срок отмены истёк. Возвращает, сколько аккаунтов удалено. */
export async function purgeExpiredAccounts(db: Db, now = new Date()): Promise<number> {
  const cutoff = deletionCutoff(now);
  const due = await db.profile.findMany({
    where: { deletionRequestedAt: { lte: cutoff } },
    select: { userId: true, user: { select: { email: true } } },
  });
  let deleted = 0;
  for (const { userId, user } of due) {
    const email = user.email.toLowerCase();
    deleted += await db.$transaction(async (tx) => {
      // Условие повторяем в самом удалении: игрок мог отменить удаление, пока мы шли по списку
      const res = await tx.user.deleteMany({ where: { id: userId, profile: { deletionRequestedAt: { lte: cutoff } } } });
      if (res.count === 0) return 0;
      await tx.verification.deleteMany({ where: { identifier: { endsWith: `-otp-${email}` } } });
      await tx.otpCooldown.deleteMany({ where: { key: { endsWith: `:${email}` } } });
      await tx.otpSendCounter.deleteMany({ where: { key: { startsWith: `email:${email}:` } } });
      return 1;
    });
  }
  return deleted;
}
