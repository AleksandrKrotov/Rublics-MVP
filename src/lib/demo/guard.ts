/**
 * Защита демо-стенда (deploy/DEPLOY.md, «Демо-стенд»). Демо создаёт игроков с готовыми сессиями в обход входа
 * по коду, поэтому этот код работает только когда ВСЁ сразу:
 *  - DEMO_MODE=1 (явный флаг сервисов app-demo и worker-demo);
 *  - адрес — не продакшен: DOMAIN и BETTER_AUTH_URL не rublics.com / www.rublics.com (демо живёт на demo.<домен>);
 *  - база — демо: имя базы в DATABASE_URL оканчивается на `_demo` (продовая `rublics` не подойдёт).
 * Иначе: сервер с DEMO_MODE=1 не стартует (src/instrumentation.ts, worker), маршруты демо отвечают 404,
 * создание и удаление демо-игроков бросают ошибку.
 * Без `server-only` и без зависимостей: вызывается из приложения, worker, seed и проверяется юнит-тестом.
 */
import { hostOf, PRODUCTION_HOSTS } from "@/lib/loadtest-guard";

type Env = Record<string, string | undefined>;

export type DemoCheck = { enabled: false } | { enabled: true; ok: true } | { enabled: true; ok: false; error: string };

/** Суффикс имени базы демо: rublics_demo. */
export const DEMO_DB_SUFFIX = "_demo";

/** Имя базы из строки подключения или null. */
export function databaseNameOf(url: string | undefined): string | null {
  if (!url?.trim()) return null;
  try {
    const name = decodeURIComponent(new URL(url.trim()).pathname.replace(/^\//, ""));
    return name || null;
  } catch {
    return null;
  }
}

export function checkDemoMode(env: Env = process.env): DemoCheck {
  if (env.DEMO_MODE?.trim() !== "1") return { enabled: false };
  const fail = (reason: string): DemoCheck => ({
    enabled: true,
    ok: false,
    error: `DEMO_MODE=1 не действует: ${reason} Демо — только сервисы app-demo и worker-demo с базой *${DEMO_DB_SUFFIX}.`,
  });

  const domain = env.DOMAIN?.trim();
  const authUrl = env.BETTER_AUTH_URL?.trim();
  if (!domain) return fail("DOMAIN не задан.");
  if (!authUrl) return fail("BETTER_AUTH_URL не задан.");
  for (const [name, raw] of [
    ["DOMAIN", domain],
    ["BETTER_AUTH_URL", authUrl],
  ] as const) {
    const host = hostOf(raw);
    if (!host) return fail(`${name}=${raw} — не разобрать адрес.`);
    if ((PRODUCTION_HOSTS as readonly string[]).includes(host)) return fail(`${name}=${raw} — это адрес продакшена.`);
  }

  const dbName = databaseNameOf(env.DATABASE_URL);
  if (!dbName) return fail("DATABASE_URL не задан или не разобрать имя базы.");
  if (!dbName.endsWith(DEMO_DB_SUFFIX)) return fail(`база «${dbName}» — не демо (имя должно оканчиваться на ${DEMO_DB_SUFFIX}).`);
  return { enabled: true, ok: true };
}

/** Демо включено и окружение прошло проверку. */
export function isDemoMode(env: Env = process.env): boolean {
  const check = checkDemoMode(env);
  return check.enabled && check.ok;
}

/** Для кода, который создаёт или удаляет демо-игроков: без демо-окружения — ошибка, а не тихий пропуск. */
export function assertDemoMode(env: Env = process.env) {
  const check = checkDemoMode(env);
  if (!check.enabled) throw new Error("Демо выключено: DEMO_MODE не равен 1.");
  if (!check.ok) throw new Error(check.error);
}
