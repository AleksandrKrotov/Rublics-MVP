import "server-only";
import { marketData } from "@/config/economy";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { getMarketState } from "@/lib/market/calendar-store";
import { addDays, dayKeyToDbDate, mskDayKey, mskDayStart } from "@/lib/market/time";
import { EXTERNAL_RUBLIK_SOURCES } from "@/lib/portfolio/flows";

const ZERO = new Prisma.Decimal(0);

type QuoteLike = { syncedAt: Date } | null | undefined;

/** Котировки не обновлялись дольше допустимого — показываем «данные задерживаются». */
export function isStale(quote: QuoteLike) {
  return !quote || Date.now() - quote.syncedAt.getTime() > marketData.staleAfterMinutes * 60_000;
}

/** Состояние биржи по расписанию — для экранов (даты строками). */
export async function getMarketView() {
  const now = new Date();
  const s = await getMarketState(db, now);
  return {
    open: s.open,
    opensAt: s.opensAt?.toISOString() ?? null,
    closesAt: s.closesAt?.toISOString() ?? null,
    calendarKnown: s.calendarKnown,
    now: now.toISOString(),
  };
}
export type MarketView = Awaited<ReturnType<typeof getMarketView>>;

/** Данные котировки для клиента (числа строками — без потери точности). */
function quoteDto(q: {
  last: Prisma.Decimal;
  prevClose: Prisma.Decimal | null;
  changePct: Prisma.Decimal | null;
  tradingStatus: string | null;
  priceAt: Date | null;
  syncedAt: Date;
}) {
  return {
    last: q.last.toString(),
    prevClose: q.prevClose?.toString() ?? null,
    changePct: q.changePct ? Number(q.changePct) : null,
    tradingStatus: q.tradingStatus,
    priceAt: q.priceAt,
    stale: isStale(q),
  };
}
export type QuoteDto = ReturnType<typeof quoteDto>;

/** Акции для списка биржи. userId — только из сессии. */
export async function getStockList(userId: string) {
  const [instruments, favorites] = await Promise.all([
    db.instrument.findMany({
      where: { type: "STOCK", isActive: true },
      orderBy: { shortName: "asc" },
      include: { quote: true },
    }),
    db.favorite.findMany({ where: { userId }, select: { instrumentId: true } }),
  ]);
  const fav = new Set(favorites.map((f) => f.instrumentId));
  return instruments.map((i) => ({
    secid: i.secid,
    name: i.name,
    shortName: i.shortName,
    sector: i.sector,
    favorite: fav.has(i.id),
    quote: i.quote ? quoteDto(i.quote) : null,
  }));
}
export type StockListItem = Awaited<ReturnType<typeof getStockList>>[number];

/** Экран бумаги и экран сделки. */
export async function getInstrumentView(userId: string, secid: string) {
  const instrument = await db.instrument.findUnique({ where: { secid }, include: { quote: true } });
  if (!instrument || !instrument.isActive) return null;
  const portfolio = await db.portfolio.findUnique({
    where: { userId },
    select: {
      cash: true,
      positions: { where: { instrumentId: instrument.id }, select: { quantity: true, avgPrice: true } },
    },
  });
  const favorite = await db.favorite.findUnique({
    where: { userId_instrumentId: { userId, instrumentId: instrument.id } },
    select: { userId: true },
  });
  const pos = portfolio?.positions[0];
  return {
    secid: instrument.secid,
    name: instrument.name,
    shortName: instrument.shortName,
    sector: instrument.sector,
    description: instrument.description,
    lotSize: instrument.lotSize,
    favorite: Boolean(favorite),
    quote: instrument.quote ? quoteDto(instrument.quote) : null,
    cash: portfolio?.cash.toString() ?? "0",
    position: pos ? { quantity: pos.quantity, avgPrice: pos.avgPrice.toString() } : null,
  };
}

/** Портфель: стоимость, изменения, позиции. */
export async function getPortfolioView(userId: string) {
  const portfolio = await db.portfolio.findUnique({
    where: { userId },
    include: {
      positions: {
        include: { instrument: { include: { quote: true } } },
        orderBy: { openedAt: "asc" },
      },
    },
  });
  if (!portfolio) return null;

  const deposits =
    (
      await db.ledgerEntry.aggregate({
        where: { portfolioId: portfolio.id, currency: "RUBLIK", source: { in: EXTERNAL_RUBLIK_SOURCES } },
        _sum: { amount: true },
      })
    )._sum.amount ?? ZERO;

  const todayKey = mskDayKey(new Date());
  const todayStart = mskDayStart(todayKey);

  let positionsValue = ZERO;
  let positionsDay = ZERO;
  let anyStale = false;
  const positions = portfolio.positions.map((p) => {
    const q = p.instrument.quote;
    if (isStale(q)) anyStale = true;
    const price = q?.last ?? p.avgPrice; // нет котировки — оцениваем по цене покупки
    const value = price.mul(p.quantity);
    positionsValue = positionsValue.plus(value);
    // Бумага куплена сегодня — изменение за день от цены покупки, иначе от вчерашнего закрытия
    const prev = p.openedAt >= todayStart ? p.avgPrice : (q?.prevClose ?? null);
    const posDay = prev ? price.minus(prev).mul(p.quantity) : ZERO;
    positionsDay = positionsDay.plus(posDay);
    const cost = p.avgPrice.mul(p.quantity);
    const allTime = value.minus(cost);
    return {
      secid: p.instrument.secid,
      shortName: p.instrument.shortName,
      name: p.instrument.name,
      quantity: p.quantity,
      price: price.toString(),
      hasQuote: Boolean(q),
      value: value.toFixed(2),
      day: { abs: posDay.toFixed(2), pct: prev && prev.gt(0) ? Number(price.div(prev).minus(1).mul(100)) : null },
      allTime: { abs: allTime.toFixed(2), pct: cost.gt(0) ? Number(value.div(cost).minus(1).mul(100)) : null },
    };
  });

  const total = portfolio.cash.plus(positionsValue);
  const allTime = total.minus(deposits);

  // Изменение портфеля за день: от вчерашнего снимка + пополнения сегодня (учитывает и комиссии).
  // Портфель открыт сегодня — от внесённого. Снимка нет по другой причине — сумма по бумагам.
  const flowsToday =
    (
      await db.ledgerEntry.aggregate({
        where: {
          portfolioId: portfolio.id,
          currency: "RUBLIK",
          source: { in: EXTERNAL_RUBLIK_SOURCES },
          createdAt: { gte: todayStart },
        },
        _sum: { amount: true },
      })
    )._sum.amount ?? ZERO;
  const yesterday = await db.dailySnapshot.findUnique({
    where: { portfolioId_date: { portfolioId: portfolio.id, date: dayKeyToDbDate(addDays(todayKey, -1)) } },
    select: { totalValue: true },
  });
  const dayBase = yesterday
    ? yesterday.totalValue.plus(flowsToday)
    : portfolio.createdAt >= todayStart
      ? deposits
      : total.minus(positionsDay);
  const dayChange = total.minus(dayBase);

  return {
    cash: portfolio.cash.toFixed(2),
    positionsValue: positionsValue.toFixed(2),
    total: total.toFixed(2),
    day: { abs: dayChange.toFixed(2), pct: dayBase.gt(0) ? Number(dayChange.div(dayBase).mul(100)) : 0 },
    allTime: { abs: allTime.toFixed(2), pct: deposits.gt(0) ? Number(allTime.div(deposits).mul(100)) : 0 },
    anyStale,
    positions,
  };
}
export type PortfolioView = NonNullable<Awaited<ReturnType<typeof getPortfolioView>>>;

/** История сделок. */
export async function getOperations(userId: string, take = 200) {
  const trades = await db.trade.findMany({
    where: { portfolio: { userId } },
    orderBy: { executedAt: "desc" },
    take,
    include: { instrument: { select: { secid: true, shortName: true } } },
  });
  return trades.map((t) => ({
    id: t.id,
    secid: t.instrument.secid,
    shortName: t.instrument.shortName,
    side: t.side,
    quantity: t.quantity,
    price: t.price.toString(),
    amount: t.amount.toString(),
    commission: t.commission.toString(),
    executedAt: t.executedAt,
  }));
}
