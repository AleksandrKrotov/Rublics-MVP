/**
 * Лимит создания демо-игроков (demo.playersPerIpPerHour, demo.playersPerHour) — в памяти процесса app-demo.
 * IP никуда не пишется: в памяти лежит только его SHA-256 с солью процесса и время заходов за последний час;
 * после перезапуска всё забывается. Фиксированное скользящее окно: отказ ничего не расходует.
 */
import { createHash, randomBytes } from "node:crypto";

const HOUR_MS = 60 * 60 * 1000;

export type DemoLimits = { perIp: number; total: number; windowMs?: number };
export type DemoLimitResult = { ok: true } | { ok: false; retryAfterSeconds: number };

export function createDemoRateLimiter(limits: DemoLimits) {
  const windowMs = limits.windowMs ?? HOUR_MS;
  const salt = randomBytes(16);
  const byIp = new Map<string, number[]>();
  let all: number[] = [];

  const keyOf = (ip: string | null) => createHash("sha256").update(salt).update(ip ?? "unknown").digest("base64url");
  const fresh = (list: number[], now: number) => list.filter((t) => t > now - windowMs);
  const waitFor = (list: number[], now: number) => Math.max(1, Math.ceil((list[0] + windowMs - now) / 1000));

  return {
    /** Можно ли создать ещё одного игрока сейчас; если да — заход засчитан. */
    take(ip: string | null, now = Date.now()): DemoLimitResult {
      all = fresh(all, now);
      const key = keyOf(ip);
      const mine = fresh(byIp.get(key) ?? [], now);
      if (mine.length >= limits.perIp) return { ok: false, retryAfterSeconds: waitFor(mine, now) };
      if (all.length >= limits.total) return { ok: false, retryAfterSeconds: waitFor(all, now) };
      mine.push(now);
      all.push(now);
      byIp.set(key, mine);
      // Не копим пустые записи: старые IP выпадают из памяти
      if (byIp.size > 10_000) for (const [k, v] of byIp) if (!fresh(v, now).length) byIp.delete(k);
      return { ok: true };
    },
  };
}
