import "server-only";
import { demo } from "@/config/economy";
import type { Db } from "@/lib/db-client";
import { assertDemoMode } from "@/lib/demo/guard";
import { authSecret, newSessionToken, sessionCookieName, sessionCookieSecure, signSessionToken } from "@/lib/session-token";

/**
 * Сессия демо-игрока — как у Better Auth после входа: строка в `sessions` и подписанная cookie.
 * Живёт столько же, сколько сам демо-игрок (demo.sessionHours).
 */
export async function createDemoSession(db: Db, userId: string, now = new Date()) {
  assertDemoMode();
  const token = newSessionToken();
  const expiresAt = new Date(now.getTime() + demo.sessionHours * 60 * 60 * 1000);
  // Ни IP, ни User-Agent не храним (минимум данных)
  await db.session.create({ data: { token, userId, expiresAt } });
  return {
    name: sessionCookieName(),
    // cookies.set сам кодирует значение (encodeURIComponent) — отдаём подпись без кодирования
    value: decodeURIComponent(signSessionToken(token, authSecret())),
    options: {
      httpOnly: true,
      secure: sessionCookieSecure(),
      sameSite: "lax" as const,
      path: "/",
      expires: expiresAt,
    },
  };
}
