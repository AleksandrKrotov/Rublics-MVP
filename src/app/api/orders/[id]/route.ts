import { isSameOrigin, jsonError } from "@/lib/api";
import { db } from "@/lib/db";
import { readyPlayerOrResponse } from "@/lib/player";
import { TradeError } from "@/lib/trading/execute";
import { cancelOrder } from "@/lib/trading/orders";

/** Удалить свою активную заявку: резерв возвращается. Чужая или несуществующая — 404. Повтор — то же состояние. */
export async function DELETE(request: Request, ctx: RouteContext<"/api/orders/[id]">) {
  const { user, response } = await readyPlayerOrResponse();
  if (response) return response;
  if (!isSameOrigin(request)) return jsonError(403, "FORBIDDEN", "Запрос с чужого сайта.");
  const { id } = await ctx.params;
  if (!/^[\w-]{1,64}$/.test(id)) return jsonError(404, "ORDER_NOT_FOUND", "Заявка не найдена.");
  try {
    const result = await cancelOrder(db, user.id, id);
    return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof TradeError) return jsonError(error.status, error.code, error.message, error.details);
    console.error("Ошибка отмены заявки", error);
    return jsonError(500, "INTERNAL", "Не получилось удалить заявку. Попробуй ещё раз.");
  }
}
