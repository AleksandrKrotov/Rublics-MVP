/**
 * Сессия Better Auth, выданная напрямую в БД (нагрузочный тест scripts/loadtest-seed.ts, демо-стенд):
 * случайный токен в `sessions`, cookie `<токен>.<HMAC-SHA256>` с секретом BETTER_AUTH_SECRET — так же,
 * как подписывает Better Auth (better-call signCookieValue). Без `server-only`: нужен и скриптам.
 */
import { createHmac, randomBytes } from "node:crypto";

type Env = Record<string, string | undefined>;

/** Секрет подписи cookie — тот же выбор, что у Better Auth: первый из BETTER_AUTH_SECRETS, иначе BETTER_AUTH_SECRET / AUTH_SECRET. */
export function authSecret(env: Env = process.env): string {
  const list = env.BETTER_AUTH_SECRETS?.trim();
  if (list) {
    const first = list.split(",")[0]?.trim() ?? "";
    const value = first.slice(first.indexOf(":") + 1).trim();
    if (value) return value;
  }
  const secret = env.BETTER_AUTH_SECRET || env.AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET не задан: cookie не подписать");
  return secret;
}

/** На https Better Auth ставит cookie с префиксом __Secure- и флагом Secure. */
export function sessionCookieSecure(env: Env = process.env): boolean {
  const baseUrl = env.BETTER_AUTH_URL?.trim();
  return baseUrl ? baseUrl.startsWith("https://") : env.NODE_ENV === "production";
}

/** Имя cookie сессии. */
export function sessionCookieName(env: Env = process.env): string {
  return `${sessionCookieSecure(env) ? "__Secure-" : ""}better-auth.session_token`;
}

/** Подписанное значение cookie, как better-call signCookieValue: encodeURIComponent(`${token}.${base64(HMAC-SHA256)}`). */
export function signSessionToken(token: string, secret: string): string {
  const signature = createHmac("sha256", secret).update(token).digest("base64");
  return encodeURIComponent(`${token}.${signature}`);
}

/** Токен сессии: 32 буквы и цифры, как generateId(32) у Better Auth. */
export function newSessionToken(): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = randomBytes(32);
  let token = "";
  for (const b of bytes) token += alphabet[b % alphabet.length];
  return token;
}
