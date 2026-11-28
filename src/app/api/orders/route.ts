import { isSameOrigin, jsonError } from "@/lib/api";
import { checkAchievementsSafe } from "@/lib/achievements/service";
import { db } from "@/lib/db";
import { readyPlayerOrResponse } from "@/lib/player";
import { executeMarketOrder, marketOrderInput, TradeError } from "@/lib/trading/execute";
import { placeOrder, pendingOrderInput } from "@/lib/trading/orders";

/**
 * Заявка. Без `type` (или MARKET) — рыночная: покупка или продажа по последней цене сразу.
 * `type` = LIMIT | STOP_LOSS | TAKE_PROFIT | STOP_BUY — отложенная: резерв сейчас, исполнение — worker во время торгов.
 */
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
  const type = body && typeof body === "object" ? (body as { type?: unknown }).type : undefined;
  const pending = type !== undefined && type !== "MARKET";
  // Лишние поля zod отбрасывает: type: "MARKET" рыночной заявке не мешает
  const parsed = pending ? pendingOrderInput.safeParse(body) : marketOrderInput.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "VALIDATION", pending ? "Проверь тип заявки, цену и количество лотов." : "Проверь количество лотов.", {
      issues: parsed.error.issues,
    });
  }

  try {
    const result = pending
      ? await placeOrder(db, user.id, pendingOrderInput.parse(body))
      : await executeMarketOrder(db, user.id, marketOrderInput.parse(body));
    // «Первая сделка», «Страховка», «Не в одной корзине»… — сразу после сделки или заявки
    if (!result.replayed) await checkAchievementsSafe(db, user.id);
    return Response.json(result, { status: result.replayed ? 200 : 201 });
  } catch (error) {
    if (error instanceof TradeError) {
      return jsonError(error.status, error.code, error.message, error.details);
    }
    console.error("Ошибка исполнения заявки", error);
    return jsonError(500, "INTERNAL", "Не получилось выполнить сделку. Попробуй ещё раз.");
  }
}
