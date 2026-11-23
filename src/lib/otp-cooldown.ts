import "server-only";
import { auth as authConfig } from "@/config/economy";
import { db } from "@/lib/db";

/**
 * Атомарная «бронь» отправки кода: одна строка на (тип, почта).
 * Одним SQL-запросом: вставить, если брони нет, или обновить, если пауза прошла.
 * Вернулась строка — можно отправлять; нет — пауза ещё идёт (возвращаем, сколько ждать).
 * Два одновременных запроса не могут оба получить бронь: строку держит транзакция Postgres.
 */
export async function reserveOtpSend(type: string, email: string): Promise<{ ok: true } | { ok: false; waitSeconds: number }> {
  const key = `${type}:${email}`;
  const cooldown = authConfig.otpResendCooldownSeconds;
  const reserved = await db.$queryRaw<{ key: string }[]>`
    INSERT INTO otp_cooldowns (key, "lastSentAt") VALUES (${key}, now())
    ON CONFLICT (key) DO UPDATE SET "lastSentAt" = now()
      WHERE otp_cooldowns."lastSentAt" <= now() - make_interval(secs => ${cooldown})
    RETURNING key`;
  if (reserved.length > 0) return { ok: true };

  const row = await db.otpCooldown.findUnique({ where: { key }, select: { lastSentAt: true } });
  const waitMs = row ? cooldown * 1000 - (Date.now() - row.lastSentAt.getTime()) : cooldown * 1000;
  return { ok: false, waitSeconds: Math.max(1, Math.ceil(waitMs / 1000)) };
}

/** Код использован (вход успешен) — бронь больше не нужна: выйти и войти снова можно сразу. */
export async function clearOtpCooldown(type: string, email: string) {
  await db.otpCooldown.deleteMany({ where: { key: `${type}:${email}` } });
}
