// Точки графика: свечи + текущая цена из Quote в хвосте. Чистая функция — проверяется тестами.

export type ChartPoint = { t: number; c: number };
export type ChartInterval = "M10" | "H1" | "D1";

const INTERVAL_MS: Record<ChartInterval, number> = {
  M10: 10 * 60_000,
  H1: 60 * 60_000,
  D1: 24 * 60 * 60_000,
};

/**
 * Последняя точка графика — по текущей цене (Quote обновляется чаще свечей).
 * Время цены внутри последней свечи (или раньше неё) — меняем цену последней точки;
 * позже — добавляем новую точку. Свечи (t) — начало свечи, мс.
 */
export function withLivePrice(
  points: ChartPoint[],
  live: { price: number; at: Date | null } | null,
  interval: ChartInterval,
): ChartPoint[] {
  if (!live || !Number.isFinite(live.price) || live.price <= 0) return points;
  const last = points.at(-1);
  if (!last) return live.at ? [{ t: live.at.getTime(), c: live.price }] : points;

  const liveT = live.at?.getTime() ?? null;
  if (liveT == null || liveT < last.t + INTERVAL_MS[interval]) {
    return [...points.slice(0, -1), { t: last.t, c: live.price }];
  }
  return [...points, { t: liveT, c: live.price }];
}
