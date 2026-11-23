import { isSameOrigin, jsonError } from "@/lib/api";
import { db } from "@/lib/db";
import { readyPlayerOrResponse } from "@/lib/player";
import { executeMarketOrder, marketOrderInput, TradeError } from "@/lib/trading/execute";

/** Рыночная заявка: покупка или продажа по последней цене. */
export async function POST(request: Request) {
  // Вход, согласие и пройденный тест — иначе 401 / 403
  const { user, response } = await readyPlayerOrResponse();
  if (response) return response;
  if (!isSameOrigin(request)) return jsonError(403, "FORBIDDEN", "Запрос с чужого сайта.");

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "BAD_REQUEST", "Неверный формат запроса.");
  }
  const parsed = marketOrderInput.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "VALIDATION", "Проверь количество лотов.", { issues: parsed.error.issues });
  }

  try {
    const result = await executeMarketOrder(db, user.id, parsed.data);
    return Response.json(result, { status: result.replayed ? 200 : 201 });
  } catch (error) {
    if (error instanceof TradeError) {
      return jsonError(error.status, error.code, error.message, error.details);
    }
    console.error("Ошибка исполнения заявки", error);
    return jsonError(500, "INTERNAL", "Не получилось выполнить сделку. Попробуй ещё раз.");
  }
}
