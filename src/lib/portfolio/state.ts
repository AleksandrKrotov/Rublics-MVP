// Состав и стоимость портфеля на момент `at` — только по событиям до него (журнал рубликов, сделки).
// Общая основа ночного снимка (snapshot.ts) и Аналитики (analytics.ts): числа не расходятся.

import { Prisma } from "@/generated/prisma/client";
import type { InstrumentType } from "@/generated/prisma/enums";
import type { Db } from "@/lib/db-client";
import { accruedPerUnitAt } from "@/lib/bonds/accrued";
import { RESERVE_RUBLIK_SOURCES } from "@/lib/portfolio/flows";

const ZERO = new Prisma.Decimal(0);

export type HoldingState = {
  instrumentId: string;
  secid: string;
  name: string;
  type: InstrumentType;
  sector: string | null;
  currency: string;
  qty: number;
  /** Чистая цена за штуку (без НКД). */
  price: Prisma.Decimal;
  /** НКД за штуку (у облигаций; у акций — 0). */
  accrued: Prisma.Decimal;
  /** Стоимость позиции: (цена + НКД) × штук. */
  value: Prisma.Decimal;
};

export type PortfolioState = {
  /** Рублики: свободные + в заявках на покупку. */
  cash: Prisma.Decimal;
  holdings: HoldingState[];
  positionsValue: Prisma.Decimal;
  total: Prisma.Decimal;
};

/**
 * Цена бумаги на момент `at`: закрытие последней дневной свечи до него; нет свечи — последняя котировка;
 * нет и её — цена последней сделки игрока (лучше, чем ноль).
 */
export async function closingPrice(db: Db, instrumentId: string, at: Date): Promise<Prisma.Decimal | null> {
  const bar = await db.priceBar.findFirst({
    where: { instrumentId, interval: "D1", ts: { lt: at } },
    orderBy: { ts: "desc" },
    select: { close: true },
  });
  if (bar && bar.close.gt(0)) return bar.close;
  const quote = await db.quote.findUnique({ where: { instrumentId }, select: { last: true } });
  return quote?.last && quote.last.gt(0) ? quote.last : null;
}

/** Количество бумаг по сделкам (до `at`, если задан): instrumentId → штук и цена последней сделки. */
export function holdingsFromTrades(trades: { instrumentId: string; side: "BUY" | "SELL"; quantity: number; price: Prisma.Decimal }[]) {
  const holdings = new Map<string, { qty: number; lastPrice: Prisma.Decimal }>();
  for (const t of trades) {
    const h = holdings.get(t.instrumentId) ?? { qty: 0, lastPrice: t.price };
    h.qty += t.side === "BUY" ? t.quantity : -t.quantity;
    h.lastPrice = t.price;
    holdings.set(t.instrumentId, h);
  }
  return holdings;
}

/** НКД за штуку на момент `at` для облигаций (instrumentId → НКД); акций в ответе нет. */
export async function accruedAt(
  db: Db,
  bonds: { id: string; accruedInterest: Prisma.Decimal | null }[],
  at: Date,
  now = new Date(),
): Promise<Map<string, Prisma.Decimal>> {
  const result = new Map<string, Prisma.Decimal>();
  if (!bonds.length) return result;
  const coupons = await db.instrumentPayout.findMany({
    where: { instrumentId: { in: bonds.map((b) => b.id) }, type: "COUPON" },
    select: { instrumentId: true, recordDate: true, payDate: true, amountPerUnit: true },
  });
  for (const b of bonds) {
    const own = coupons
      .filter((c) => c.instrumentId === b.id)
      .map((c) => ({ date: c.payDate ?? c.recordDate, amount: c.amountPerUnit.toString() }));
    const v = accruedPerUnitAt({ at, now, current: b.accruedInterest?.toString() ?? null, coupons: own });
    result.set(b.id, new Prisma.Decimal(v.toString()));
  }
  return result;
}

export async function portfolioStateAt(db: Db, portfolioId: string, at: Date, now = new Date()): Promise<PortfolioState> {
  const cash =
    (
      await db.ledgerEntry.aggregate({
        // Рублики портфеля = свободные + в заявках: записи резерва не уменьшают стоимость
        where: { portfolioId, currency: "RUBLIK", createdAt: { lt: at }, source: { notIn: RESERVE_RUBLIK_SOURCES } },
        _sum: { amount: true },
      })
    )._sum.amount ?? ZERO;

  const trades = await db.trade.findMany({
    where: { portfolioId, executedAt: { lt: at } },
    orderBy: { executedAt: "asc" },
    select: { instrumentId: true, side: true, quantity: true, price: true },
  });
  const raw = [...holdingsFromTrades(trades)].filter(([, h]) => h.qty > 0);
  const instruments = await db.instrument.findMany({
    where: { id: { in: raw.map(([id]) => id) } },
    select: { id: true, secid: true, name: true, type: true, sector: true, currency: true, accruedInterest: true },
  });
  const byId = new Map(instruments.map((i) => [i.id, i]));
  const accruedById = await accruedAt(
    db,
    instruments.filter((i) => i.type === "BOND"),
    at,
    now,
  );

  const holdings: HoldingState[] = [];
  let positionsValue = ZERO;
  for (const [instrumentId, h] of raw) {
    const inst = byId.get(instrumentId);
    if (!inst) continue;
    const price = (await closingPrice(db, instrumentId, at)) ?? h.lastPrice;
    const accrued = accruedById.get(instrumentId) ?? ZERO;
    const value = price.plus(accrued).mul(h.qty);
    positionsValue = positionsValue.plus(value);
    holdings.push({ instrumentId, secid: inst.secid, name: inst.name, type: inst.type, sector: inst.sector, currency: inst.currency, qty: h.qty, price, accrued, value });
  }
  return { cash, holdings, positionsValue, total: cash.plus(positionsValue) };
}
