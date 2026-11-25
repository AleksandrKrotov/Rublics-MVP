import { learningHandler, param } from "@/lib/learning/api";
import { finishAttempt } from "@/lib/learning/service";

/** Завершить попытку: итог и награды (один раз). Повторный вызов отдаёт тот же итог. */
export async function POST(request: Request, ctx: RouteContext<"/api/learning/attempts/[id]/finish">) {
  const { id } = await ctx.params;
  return learningHandler(request, null, (userId) => finishAttempt(userId, param(id)));
}
