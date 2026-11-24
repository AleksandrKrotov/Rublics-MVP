// Бета бумаги к индексу: насколько сильно бумага в среднем двигается вместе с рынком.
// beta = cov(доходности бумаги, доходности индекса) / var(доходности индекса)
// по дневным доходностям общих торговых дней. Чистая функция — проверяется тестами.

export type DailyClose = { day: string; close: number };

/** Дневные доходности между соседними общими днями (день → доходность). */
function returnsByDay(closes: DailyClose[], days: Set<string>) {
  const list = closes.filter((c) => days.has(c.day) && Number.isFinite(c.close) && c.close > 0);
  list.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  const out = new Map<string, number>();
  for (let i = 1; i < list.length; i++) out.set(list[i].day, list[i].close / list[i - 1].close - 1);
  return out;
}

/**
 * Бета по закрытиям бумаги и индекса. Дни сопоставляются по дате (МСК); дни, когда торговалось
 * что-то одно, пропускаются. Меньше minObservations общих доходностей или индекс стоял на месте — null.
 */
export function calcBeta(stock: DailyClose[], index: DailyClose[], minObservations: number): number | null {
  const common = new Set(stock.map((s) => s.day).filter((d) => index.some((i) => i.day === d)));
  const rs = returnsByDay(stock, common);
  const ri = returnsByDay(index, common);
  const pairs: [number, number][] = [];
  for (const [day, r] of rs) {
    const m = ri.get(day);
    if (m != null) pairs.push([r, m]);
  }
  if (pairs.length < Math.max(minObservations, 2)) return null;
  const n = pairs.length;
  const meanS = pairs.reduce((s, p) => s + p[0], 0) / n;
  const meanI = pairs.reduce((s, p) => s + p[1], 0) / n;
  let cov = 0;
  let varI = 0;
  for (const [s, i] of pairs) {
    cov += (s - meanS) * (i - meanI);
    varI += (i - meanI) ** 2;
  }
  if (varI === 0) return null;
  const beta = cov / varI;
  return Number.isFinite(beta) ? beta : null;
}
