/**
 * Лимиты отправки кодов входа по почте и по IP (числа — `auth.otpSendLimits` в economy.ts).
 * Встроенный лимит Better Auth считает только по IP и хранит счётчики в памяти, поэтому
 * здесь — фиксированные окна в PostgreSQL. Без `server-only`: db передаётся параметром (тесты на БД).
 *
 * Все счётчики увеличиваются в одной транзакции: каждый — одним атомарным
 * `INSERT … ON CONFLICT DO UPDATE … WHERE count < max`. Хоть один упёрся в предел — транзакция
 * откатывается, отказ не расходует остальные лимиты. Параллельные запросы предел не превысят:
 * строку счётчика держит транзакция Postgres.
 */
import { auth as authConfig } from "@/config/economy";
import type { Db } from "@/lib/db-client";

type Window = { readonly windowSeconds: number; readonly max: number };
type Limits = { readonly perEmail: readonly Window[]; readonly perIp: readonly Window[] };

export type LimitSlot = { key: string; windowStart: Date; expiresAt: Date; max: number };

/** Почта для ключа лимита: регистр и пробелы не дают обойти лимит. */
export function normalizeEmail(email: string) {
  return email.trim().toLowerCase().slice(0, 320);
}

/** Первый адрес из X-Forwarded-For (Caddy перезаписывает его реальным IP клиента). */
export function clientIpFromHeaders(headers: Headers | undefined | null): string | null {
  const raw = headers?.get("x-forwarded-for")?.split(",")[0]?.trim() || headers?.get("x-real-ip")?.trim();
  return raw ? raw.slice(0, 64) : null;
}

function windowStart(now: Date, seconds: number) {
  const ms = seconds * 1000;
  return new Date(Math.floor(now.getTime() / ms) * ms);
}

/** Какие счётчики увеличить для этой отправки. Чистая функция. */
export function otpSendSlots(email: string, ip: string | null, now: Date, limits: Limits = authConfig.otpSendLimits): LimitSlot[] {
  const slot = (prefix: string, w: Window): LimitSlot => {
    const start = windowStart(now, w.windowSeconds);
    return {
      key: `${prefix}:${w.windowSeconds}`,
      windowStart: start,
      expiresAt: new Date(start.getTime() + w.windowSeconds * 1000),
      max: w.max,
    };
  };
  const slots = limits.perEmail.map((w) => slot(`email:${normalizeEmail(email)}`, w));
  if (ip) slots.push(...limits.perIp.map((w) => slot(`ip:${ip}`, w)));
  return slots;
}

class LimitReached extends Error {}

/** true — отправлять можно (счётчики увеличены); false — лимит исчерпан, ничего не изменилось. */
export async function reserveOtpSendQuota(
  db: Db,
  email: string,
  ip: string | null,
  now: Date = new Date(),
  limits: Limits = authConfig.otpSendLimits,
): Promise<boolean> {
  const slots = otpSendSlots(email, ip, now, limits);
  try {
    await db.$transaction(async (tx) => {
      for (const s of slots) {
        const rows = await tx.$queryRaw<{ count: number }[]>`
          INSERT INTO otp_send_counters (key, "windowStart", count, "expiresAt")
          VALUES (${s.key}, ${s.windowStart}, 1, ${s.expiresAt})
          ON CONFLICT (key, "windowStart") DO UPDATE SET count = otp_send_counters.count + 1
            WHERE otp_send_counters.count < ${s.max}
          RETURNING count`;
        if (rows.length === 0) throw new LimitReached();
      }
    });
  } catch (error) {
    if (error instanceof LimitReached) return false;
    throw error;
  }
  // Истёкшие окна больше не нужны (индекс по expiresAt — дёшево)
  await db.otpSendCounter.deleteMany({ where: { expiresAt: { lt: now } } });
  return true;
}
