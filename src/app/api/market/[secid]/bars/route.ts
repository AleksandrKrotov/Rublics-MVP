import { z } from "zod";
import { marketData } from "@/config/economy";
import { jsonError } from "@/lib/api";
import { db } from "@/lib/db";
import { withLivePrice } from "@/lib/market/chart";
import { mskDayKey, mskDayStart } from "@/lib/market/time";
import { readyPlayerOrResponse } from "@/lib/player";

const DAY_MS = 24 * 60 * 60 * 1000;
// Экран бумаги перезапрашивает график раз в минуту — кеш браузера не должен отдавать старое
const NO_STORE = { "Cache-Control": "private, no-store" };
const timeframe = z.enum(["day", "week", "month", "halfYear", "year", "all"]);

/** Точки графика из нашей БД (свечи от worker). Браузер к Мосбирже не ходит. */
export async function GET(request: Request, ctx: RouteContext<"/api/market/[secid]/bars">) {
  const { response } = await readyPlayerOrResponse();
  if (response) return response;

  const tf = timeframe.safeParse(new URL(request.url).searchParams.get("tf") ?? "day");
  if (!tf.success) return jsonError(400, "BAD_REQUEST", "Неизвестный период.");
  const { secid } = await ctx.params;

  const instrument = await db.instrument.findUnique({
    where: { secid },
    select: { id: true, quote: { select: { last: true, priceAt: true } } },
  });
  if (!instrument) return jsonError(404, "NOT_FOUND", "Такой бумаги нет.");

  const { interval, days } = marketData.chart[tf.data];
  const latest = await db.priceBar.findFirst({
    where: { instrumentId: instrument.id, interval },
    orderBy: { ts: "desc" },
    select: { ts: true },
  });
  if (!latest) return Response.json({ points: [] }, { headers: NO_STORE });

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

  // Хвост графика — по текущей цене: Quote обновляется чаще свечей
  const q = instrument.quote;
  const points = withLivePrice(
    bars.map((b) => ({ t: b.ts.getTime(), c: Number(b.close) })),
    q ? { price: Number(q.last), at: q.priceAt } : null,
    interval,
  );
  return Response.json({ points }, { headers: NO_STORE });
}
