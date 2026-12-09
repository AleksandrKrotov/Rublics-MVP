// Демо-стенд: «Начать заново» — новый демо-игрок с теми же стартовыми данными, прежний удаляется сразу.
// Только DEMO_MODE=1 и база *_demo (иначе 404); POST с нашего сайта (Origin).
import { db } from "@/lib/db";
import { isSameOrigin, jsonError } from "@/lib/api";
import { deleteDemoPlayer } from "@/lib/demo/cleanup";
import { isDemoMode } from "@/lib/demo/guard";
import { enterDemo, seeOther } from "@/lib/demo/enter";
import { getUserOrNull } from "@/lib/session";

export async function POST(request: Request) {
  if (!isDemoMode()) return new Response("Not found", { status: 404 });
  if (!isSameOrigin(request)) return jsonError(403, "BAD_ORIGIN", "Запрос не с нашего сайта.");
  const previous = await getUserOrNull();
  try {
    const { response, userId } = await enterDemo(request, "/");
    // id прежнего игрока — только из сессии; удаляется лишь демо-игрок (почта @demo.invalid)
    if (userId && previous) await deleteDemoPlayer(db, previous.id);
    return response;
  } catch (error) {
    console.error("Демо: не удалось начать заново:", error instanceof Error ? error.message : error);
    return seeOther("/demo/busy?error=1");
  }
}
