import { markStoryViewed } from "@/lib/news/queries";
import { param, playerHandler } from "@/lib/player-api";

/** Сторис просмотрена: кружок на Главной станет серым. Повтор — без новых записей. */
export async function POST(request: Request, ctx: RouteContext<"/api/news/[slug]/view">) {
  const { slug } = await ctx.params;
  return playerHandler(request, null, (userId) => markStoryViewed(userId, param(slug)));
}
