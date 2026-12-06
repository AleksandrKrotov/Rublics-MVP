import { isSameOrigin, jsonError } from "@/lib/api";
import { db } from "@/lib/db";
import { bumpCounter, counterEventSchema } from "@/lib/metrics/counters";

/**
 * Анонимный счётчик дня (docs/metrics.md): «открыт старт», «дошёл до экрана входа».
 * Без входа; ни IP, ни cookie, ни идентификаторов не читаем и не храним — только +1 к числу за день.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403, "BAD_ORIGIN", "Запрос не с нашего сайта.");
  const text = await request.text();
  if (text.length > 200) return jsonError(422, "VALIDATION", "Неверный запрос.");
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return jsonError(422, "VALIDATION", "Неверный запрос.");
  }
  const parsed = counterEventSchema.safeParse(body);
  if (!parsed.success) return jsonError(422, "VALIDATION", "Неверный запрос.");
  await bumpCounter(db, parsed.data.event);
  return new Response(null, { status: 204 });
}
