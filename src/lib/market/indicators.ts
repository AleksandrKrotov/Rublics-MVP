// Показатели экрана бумаги из наших данных: мини-стакан, диапазон за год, дивиденды.
// Чистые функции — проверяются юнит-тестами.

export type BookInput = {
  bid: number | null;
  offer: number | null;
  bidDepthLots: number | null;
  offerDepthLots: number | null;
};

export type MiniBook = {
  bid: number;
  offer: number;
  spread: number;
  /** Спред к середине между лучшими ценами, %. */
  spreadPct: number;
  bidLots: number | null;
  offerLots: number | null;
  /** Доля покупателей по общему объёму заявок, % (целое); null — объёмов нет. */
  buyPct: number | null;
  sellPct: number | null;
};

/**
 * Мини-стакан из бесплатных данных ISS: лучшие цены и общие объёмы заявок.
 * Нет лучших цен (вне торгов) или они перевёрнуты — null: «Стакан виден во время торгов».
 */
export function miniBook(q: BookInput): MiniBook | null {
  const { bid, offer } = q;
  if (bid == null || offer == null || !(bid > 0) || !(offer > 0) || bid > offer) return null;
  const spread = Math.round((offer - bid) * 1e6) / 1e6;
  const mid = (bid + offer) / 2;
  const b = q.bidDepthLots;
  const o = q.offerDepthLots;
  const total = b != null && o != null ? b + o : 0;
  const buyPct = total > 0 ? Math.round((b! / total) * 100) : null;
  return {
    bid,
    offer,
    spread,
    spreadPct: (spread / mid) * 100,
    bidLots: b,
    offerLots: o,
    buyPct,
    sellPct: buyPct == null ? null : 100 - buyPct,
  };
}

/** Самая низкая и самая высокая цена по дневным свечам. Свечей нет — null. */
export function yearRange(bars: { low: number; high: number }[]) {
  if (bars.length === 0) return null;
  let low = Infinity;
  let high = -Infinity;
  for (const b of bars) {
    if (b.low > 0 && b.low < low) low = b.low;
    if (b.high > high) high = b.high;
  }
  return Number.isFinite(low) && Number.isFinite(high) ? { low, high } : null;
}

export type Payout = { recordDate: string; amount: number };

/**
 * Выплаты на акцию с отсечкой за последние windowDays дней до `today` (YYYY-MM-DD) включительно.
 * Будущие (объявленные, ещё не прошедшие) не входят.
 */
export function paidInWindow(payouts: Payout[], today: string, windowDays: number) {
  const from = new Date(`${today}T00:00:00Z`);
  from.setUTCDate(from.getUTCDate() - windowDays);
  const fromKey = from.toISOString().slice(0, 10);
  return payouts
    .filter((p) => p.recordDate > fromKey && p.recordDate <= today)
    .reduce((s, p) => s + p.amount, 0);
}

/** Доходность выплаты к цене, %. Цены нет — null. */
export function payoutYield(amount: number, price: number | null) {
  return price != null && price > 0 ? (amount / price) * 100 : null;
}

/**
 * Цена закрытия последнего торгового дня строго до даты отсечки — на неё считается доходность выплаты.
 * closes — по возрастанию дня. Нет цены не старше maxGapDays — null.
 */
export function closeBefore(closes: { day: string; close: number }[], recordDate: string, maxGapDays = 10) {
  let found: { day: string; close: number } | null = null;
  for (const c of closes) {
    if (c.day < recordDate) found = c;
    else break;
  }
  if (!found) return null;
  const gap = (Date.parse(`${recordDate}T00:00:00Z`) - Date.parse(`${found.day}T00:00:00Z`)) / 86_400_000;
  return gap <= maxGapDays ? found.close : null;
}
