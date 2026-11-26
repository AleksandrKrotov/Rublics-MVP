/**
 * Защита флага LOG_LOGIN_CODES (печать кодов входа в логи вместо письма).
 * Флаг допустим только для локальной проверки: DOMAIN (и BETTER_AUTH_URL, если задан)
 * должны указывать на localhost. Иначе сервер отказывается стартовать (src/instrumentation.ts),
 * а отправка кода не печатает его в лог (src/lib/mailer.ts).
 */

type Env = Record<string, string | undefined>;

export type LoginCodeLoggingCheck =
  | { enabled: false }
  | { enabled: true; ok: true }
  | { enabled: true; ok: false; error: string };

function isLocalHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return (
    h === "localhost" ||
    h.endsWith(".localhost") ||
    h === "::1" ||
    /^127(\.\d{1,3}){3}$/.test(h)
  );
}

/**
 * true, если адрес (или все адреса через запятую, как в Caddy) — локальные.
 * Адрес без хоста (например ":80") обслуживает любой домен — это не локально.
 */
export function isLocalAddress(raw: string): boolean {
  const parts = raw.split(/[\s,]+/).filter(Boolean);
  if (parts.length === 0) return false;
  return parts.every((part) => {
    try {
      const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(part) ? part : `http://${part}`);
      return url.hostname !== "" && isLocalHostname(url.hostname);
    } catch {
      return false;
    }
  });
}

/** Почему окружение не локальное (пусто — локальное). */
function nonLocalProblems(env: Env): string[] {
  const domain = env.DOMAIN?.trim();
  const authUrl = env.BETTER_AUTH_URL?.trim();
  const problems: string[] = [];
  if (!domain) problems.push("DOMAIN не задан");
  else if (!isLocalAddress(domain)) problems.push(`DOMAIN=${domain} — не localhost`);
  if (authUrl && !isLocalAddress(authUrl)) problems.push(`BETTER_AUTH_URL=${authUrl} — не localhost`);
  return problems;
}

export function checkLoginCodeLogging(env: Env = process.env): LoginCodeLoggingCheck {
  if (env.LOG_LOGIN_CODES !== "true") return { enabled: false };
  const problems = nonLocalProblems(env);
  if (problems.length === 0) return { enabled: true, ok: true };
  return {
    enabled: true,
    ok: false,
    error: [
      "LOG_LOGIN_CODES=true разрешён только для локального запуска: коды входа попадут в логи.",
      `Причина: ${problems.join("; ")}.`,
      "На сервере уберите LOG_LOGIN_CODES и настройте SMTP_*; локально задайте DOMAIN=http://localhost.",
    ].join("\n"),
  };
}

/**
 * E2E_TEST_HOOKS=true — тестовые переключатели для автотестов (например, «биржа открыта/закрыта»).
 * Только локально: на сервере с этим флагом приложение не стартует.
 */
export function checkTestHooks(env: Env = process.env): LoginCodeLoggingCheck {
  if (env.E2E_TEST_HOOKS !== "true") return { enabled: false };
  const problems = nonLocalProblems(env);
  if (problems.length === 0) return { enabled: true, ok: true };
  return {
    enabled: true,
    ok: false,
    error: [
      "E2E_TEST_HOOKS=true разрешён только для локального запуска автотестов.",
      `Причина: ${problems.join("; ")}.`,
      "На сервере уберите E2E_TEST_HOOKS.",
    ].join("\n"),
  };
}

/**
 * DEV_UNLOCK_BONDS=true — облигации открыты без урока (для локальной проверки).
 * Только локально: на сервере с этим флагом приложение не стартует.
 */
export function checkDevUnlockBonds(env: Env = process.env): LoginCodeLoggingCheck {
  if (env.DEV_UNLOCK_BONDS !== "true") return { enabled: false };
  const problems = nonLocalProblems(env);
  if (problems.length === 0) return { enabled: true, ok: true };
  return {
    enabled: true,
    ok: false,
    error: [
      "DEV_UNLOCK_BONDS=true разрешён только для локального запуска: облигации откроются всем без урока.",
      `Причина: ${problems.join("; ")}.`,
      "На сервере уберите DEV_UNLOCK_BONDS.",
    ].join("\n"),
  };
}

/** Облигации открыты без урока: флаг задан и окружение локальное (повторная проверка, как у LOG_LOGIN_CODES). */
export function devBondsUnlocked(env: Env = process.env): boolean {
  const check = checkDevUnlockBonds(env);
  return check.enabled && check.ok;
}

export type SmtpCheck = { mode: "smtp" } | { mode: "local" } | { mode: "error"; error: string };

/**
 * Почта для кодов входа (Yandex Cloud Postbox, src/lib/mail/smtp.ts).
 * - SMTP_USER и SMTP_PASSWORD заданы — письма уходят через SMTP;
 * - задана только одна из переменных — ошибка конфигурации;
 * - не заданы: локально (DOMAIN / BETTER_AUTH_URL — localhost; в `pnpm dev` они могут быть не заданы) —
 *   как раньше: код в консоли dev-сервера или в логах с LOG_LOGIN_CODES=true;
 *   не на localhost — сервер не стартует: войти никто не сможет.
 */
export function checkSmtp(env: Env = process.env): SmtpCheck {
  const user = env.SMTP_USER?.trim();
  const pass = env.SMTP_PASSWORD?.trim();
  if (user && pass) return { mode: "smtp" };
  if (user || pass) {
    return {
      mode: "error",
      error: `SMTP настроен не полностью: задайте и SMTP_USER, и SMTP_PASSWORD (сейчас нет ${user ? "SMTP_PASSWORD" : "SMTP_USER"}).`,
    };
  }

  // В `pnpm dev` DOMAIN обычно не задан (он нужен только Caddy) — это не повод считать запуск серверным
  const dev = env.NODE_ENV !== "production";
  const problems = nonLocalProblems(env).filter((p) => !(dev && p === "DOMAIN не задан"));
  if (problems.length === 0) return { mode: "local" };
  return {
    mode: "error",
    error: [
      "SMTP не настроен: коды входа некуда отправлять, войти никто не сможет.",
      `Причина: SMTP_USER и SMTP_PASSWORD пустые, а адрес не локальный (${problems.join("; ")}).`,
      "Задайте SMTP_USER (идентификатор API-ключа Postbox) и SMTP_PASSWORD (секретная часть ключа) в .env.",
    ].join("\n"),
  };
}
