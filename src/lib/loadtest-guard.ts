/**
 * Защита нагрузочного теста (loadtest/README.md): scripts/loadtest-seed.ts создаёт игроков `lt_*`
 * с готовыми сессиями в обход входа по коду. Это допустимо только на стейджинге:
 * нужен явный LOADTEST_ALLOW=1, а адрес продакшена (DOMAIN или BETTER_AUTH_URL = rublics.com) — отказ.
 * Без `server-only` и без зависимостей: вызывается из скрипта и проверяется юнит-тестом.
 */

type Env = Record<string, string | undefined>;

/** Хосты продакшена: здесь нагрузочный seed не работает ни с каким флагом. */
export const PRODUCTION_HOSTS = ["rublics.com", "www.rublics.com"] as const;

export type LoadtestCheck = { ok: true } | { ok: false; error: string };

/** Хост из DOMAIN («rublics.com», «https://rublics.com/», «RUBLICS.COM.») или null, если не разобрать. */
export function hostOf(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `http://${value}`);
    return url.hostname.toLowerCase().replace(/\.$/, "") || null;
  } catch {
    return null;
  }
}

export function checkLoadtestAllowed(env: Env = process.env): LoadtestCheck {
  if (env.LOADTEST_ALLOW?.trim() !== "1") {
    return { ok: false, error: "Нагрузочный seed выключен: задайте LOADTEST_ALLOW=1 (только на стейджинге)." };
  }
  const domain = env.DOMAIN?.trim();
  if (!domain) return { ok: false, error: "DOMAIN не задан: не понять, стейджинг это или продакшен." };

  for (const [name, raw] of [
    ["DOMAIN", domain],
    ["BETTER_AUTH_URL", env.BETTER_AUTH_URL?.trim()],
  ] as const) {
    if (!raw) continue;
    const host = hostOf(raw);
    if (!host) return { ok: false, error: `${name}=${raw} — не разобрать адрес.` };
    if ((PRODUCTION_HOSTS as readonly string[]).includes(host)) {
      return { ok: false, error: `${name}=${raw} — это продакшен. Нагрузочный seed запрещён, LOADTEST_ALLOW не действует.` };
    }
  }
  return { ok: true };
}
