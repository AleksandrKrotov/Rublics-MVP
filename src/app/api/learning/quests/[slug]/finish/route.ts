import { z } from "zod";
import { learningHandler, param } from "@/lib/learning/api";
import { finishQuest } from "@/lib/learning/service";

/** Выбор в каждом раунде/сцене — номер варианта из файла квеста. Сервер сам считает лучшие решения и XP. */
const body = z.object({ picks: z.array(z.number().int().min(0).max(9)).min(1).max(12) });

/** Квест пройден до конца: XP за прохождение и лучшие решения — только в первый раз. */
export async function POST(request: Request, ctx: RouteContext<"/api/learning/quests/[slug]/finish">) {
  const { slug } = await ctx.params;
  return learningHandler(request, body, (userId, b) => finishQuest(userId, param(slug), b.picks));
}
