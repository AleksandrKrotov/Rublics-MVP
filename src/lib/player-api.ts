import "server-only";
import { z } from "zod";
import { isSameOrigin, jsonError } from "@/lib/api";
import { ApiError } from "@/lib/api-error";
import { readyPlayerOrResponse } from "@/lib/player";

/**
 * Общая обвязка POST-API игрока (обучение, новости): вход + согласие + тест (401/403), проверка Origin,
 * разбор тела через zod (400), ApiError → понятный JSON. id игрока — только из сессии.
 */
export async function playerHandler<T>(
  request: Request,
  schema: z.ZodType<T> | null,
  run: (userId: string, body: T) => Promise<unknown>,
) {
  const { user, response } = await readyPlayerOrResponse();
  if (response) return response;
  if (!isSameOrigin(request)) return jsonError(403, "FORBIDDEN", "Запрос с чужого сайта.");

  let body = undefined as T;
  if (schema) {
    let raw: unknown;
    try {
      raw = await request.json();
    } catch {
      return jsonError(400, "BAD_REQUEST", "Неверный формат запроса.");
    }
    const parsed = schema.safeParse(raw);
    if (!parsed.success) return jsonError(400, "VALIDATION", "Неверные данные.", { issues: parsed.error.issues });
    body = parsed.data;
  }
  try {
    return Response.json(await run(user.id, body), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof ApiError) return jsonError(error.status, error.code, error.message);
    console.error("Ошибка API", error);
    return jsonError(500, "INTERNAL", "Что-то пошло не так. Попробуй ещё раз.");
  }
}

/** Параметр адреса (slug, id): мусор — 404, а не 500. */
export function param(value: string) {
  if (!/^[\w-]{1,64}$/.test(value)) throw new ApiError("NOT_FOUND", "Не найдено.", 404);
  return value;
}
