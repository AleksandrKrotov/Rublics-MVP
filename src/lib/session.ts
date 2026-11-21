import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";

/** Сессия текущего запроса или null. Один запрос к БД на рендер. */
export const getSession = cache(async () => {
  return auth.api.getSession({ headers: await headers() });
});

/**
 * Настоящая проверка входа. Вызывать в КАЖДОМ server action, route handler
 * и серверном компоненте, который читает или меняет данные игрока.
 * proxy.ts — только перенаправление, не защита.
 *
 * Без сессии перенаправляет на /login (в server action и на странице).
 */
export async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session.user;
}

/** Для route handler: пользователь или null (ответить 401 самому). */
export async function getUserOrNull() {
  const session = await getSession();
  return session?.user ?? null;
}
