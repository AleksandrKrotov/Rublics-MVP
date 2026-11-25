import { learningHandler, param } from "@/lib/learning/api";
import { markLessonRead } from "@/lib/learning/service";

/** Урок дочитан: +XP один раз, день — в стрик. */
export async function POST(request: Request, ctx: RouteContext<"/api/learning/lessons/[slug]/read">) {
  const { slug } = await ctx.params;
  return learningHandler(request, null, (userId) => markLessonRead(userId, param(slug)));
}
