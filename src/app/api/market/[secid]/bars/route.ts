import { z } from "zod";
import { marketData } from "@/config/economy";
import { jsonError } from "@/lib/api";
import { db } from "@/lib/db";
import { mskDayKey, mskDayStart } from "@/lib/market/time";
import { getUserOrNull } from "@/lib/session";

const DAY_MS = 24 * 60 * 60 * 1000;
const timeframe = z.enum(["day", "week", "month", "year"]);

/** Точки графика из нашей БД (свечи от worker). Браузер к Мосбирже не ходит. */
export async function GET(request: Request, ctx: RouteContext<"/api/market/[secid]/bars">) {
  const user = await getUserOrNull();
  if (!user) return jsonError(401, "UNAUTHORIZED", "Нужно войти.");

  const tf = timeframe.safeParse(new URL(request.url).searchParams.get("tf") ?? "day");
  if (!tf.success) return jsonError(400, "BAD_REQUEST", "Неизвестный период.");
  const { secid } = await ctx.params;

  const instrument = await db.instrument.findUnique({ where: { secid }, select: { id: true } });
  if (!instrument) return jsonError(404, "NOT_FOUND", "Такой бумаги нет.");

  const { interval, days } = marketData.chart[tf.data];
  const latest = await db.priceBar.findFirst({
    where: { instrumentId: instrument.id, interval },
    orderBy: { ts: "desc" },
    select: { ts: true },
  });
  if (!latest) return Response.json({ points: [] });

  // «День» — последний торговый день целиком; остальное — N дней от последней свечи
  const since =
    tf.data === "day"
      ? mskDayStart(mskDayKey(latest.ts))
      : new Date(latest.ts.getTime() - days * DAY_MS);

  const bars = await db.priceBar.findMany({
    where: { instrumentId: instrument.id, interval, ts: { gte: since } },
    orderBy: { ts: "asc" },
    select: { ts: true, close: true },
  });

  return Response.json(
    { points: bars.map((b) => ({ t: b.ts.getTime(), c: Number(b.close) })) },
    { headers: { "Cache-Control": "private, max-age=60" } },
  );
}
