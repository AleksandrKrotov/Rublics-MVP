// Демо-стенд: вход без регистрации (только DEMO_MODE=1 и база *_demo — src/lib/demo/guard.ts, иначе 404).
// Сюда ведёт proxy.ts любой заход без сессии. Есть рабочая сессия — сразу дальше, нет — новый демо-игрок.
import { connection } from "next/server";
import { isDemoMode } from "@/lib/demo/guard";
import { enterDemo, seeOther } from "@/lib/demo/enter";
import { safeNextPath } from "@/lib/safe-redirect";
import { getSession } from "@/lib/session";

export async function GET(request: Request) {
  // Только во время запроса: иначе Cache Components пререндерит ответ на сборке, где DEMO_MODE нет (вечный 404)
  await connection();
  if (!isDemoMode()) return new Response("Not found", { status: 404 });
  const next = safeNextPath(new URL(request.url).searchParams.get("next"));
  if (await getSession()) return seeOther(next);
  try {
    return (await enterDemo(request, next)).response;
  } catch (error) {
    console.error("Демо: не удалось создать игрока:", error instanceof Error ? error.message : error);
    return seeOther("/demo/busy?error=1");
  }
}
