import "server-only";
import { marketData } from "@/config/economy";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { isMatured } from "@/lib/bonds/maturity";
import { getMarketState } from "@/lib/market/calendar-store";
import { addDays, dayKeyToDbDate, mskDayKey, mskDayStart } from "@/lib/market/time";
import { getCompanyCard } from "@/content/companies";
import { closeBefore, paidInWindow, payoutYield, yearRange } from "@/lib/market/indicators";
import { EXTERNAL_RUBLIK_SOURCES, rublikSourceLabel } from "@/lib/portfolio/flows";
import { getClosedOrderEvents, getPayoutEvents, type ClosedOrderEvent, type PayoutEvent } from "@/lib/trading/queries";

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
  bid?: Prisma.Decimal | null;
  offer?: Prisma.Decimal | null;
  bidDepthLots?: bigint | null;
  offerDepthLots?: bigint | null;
  valueToday?: Prisma.Decimal | null;
  capitalization?: Prisma.Decimal | null;
}) {
  const n = (v: Prisma.Decimal | bigint | null | undefined) => (v == null ? null : Number(v));
  return {
    bid: n(q.bid),
    offer: n(q.offer),
    bidDepthLots: n(q.bidDepthLots),
    offerDepthLots: n(q.offerDepthLots),
    valueToday: n(q.valueToday),
    capitalization: n(q.capitalization),
    last: q.last.toString(),
    prevClose: q.prevClose?.toString() ?? null,
    changePct: q.changePct ? Number(q.changePct) : null,
    tradingStatus: q.tradingStatus,
    priceAt: q.priceAt,
    stale: isStale(q),
    /** Когда биржа отвечала по бумаге в последний раз — для плашки «данные задерживаются». */
    syncedAt: q.syncedAt.toISOString(),
  };
}
export type QuoteDto = ReturnType<typeof quoteDto>;

/** Бумаги для Каталога и Избранного (все классы; какие показать — решает открытый класс). userId — только из сессии. */
export async function getStockList(userId: string) {
  const [instruments, favorites] = await Promise.all([
    db.instrument.findMany({
      where: { isActive: true },
      orderBy: { shortName: "asc" },
      include: { quote: true },
    }),
    db.favorite.findMany({ where: { userId }, select: { instrumentId: true } }),
  ]);
  const fav = new Set(favorites.map((f) => f.instrumentId));
  const now = new Date();
  // Погашенные облигации в Каталоге и Избранном не показываем: купить или продать их уже нельзя
  return instruments.filter((i) => !isMatured(i, now)).map((i) => ({
    secid: i.secid,
    type: i.type,
    name: i.name,
    shortName: i.shortName,
    sector: i.sector,
    maturityDate: i.maturityDate,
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
      positions: { where: { instrumentId: instrument.id }, select: { quantity: true, reservedQty: true, avgPrice: true } },
    },
  });
  const favorite = await db.favorite.findUnique({
    where: { userId_instrumentId: { userId, instrumentId: instrument.id } },
    select: { userId: true },
  });
  const pos = portfolio?.positions[0];
  return {
    secid: instrument.secid,
    type: instrument.type,
    name: instrument.name,
    shortName: instrument.shortName,
    sector: instrument.sector,
    description: instrument.description,
    bond:
      instrument.type === "BOND"
        ? {
            faceValue: instrument.faceValue?.toString() ?? null,
            accruedInterest: instrument.accruedInterest?.toString() ?? null,
            couponRate: instrument.couponRate == null ? null : Number(instrument.couponRate),
            maturityDate: instrument.maturityDate,
          }
        : null,
    /** Облигация погашена: заявки не принимаются, кнопок «Купить / Продать» нет. */
    matured: isMatured(instrument),
    lotSize: instrument.lotSize,
    beta: instrument.beta == null ? null : Number(instrument.beta),
    favorite: Boolean(favorite),
    quote: instrument.quote ? quoteDto(instrument.quote) : null,
    cash: portfolio?.cash.toString() ?? "0",
    position: pos
      ? { quantity: pos.quantity, freeQuantity: pos.quantity - pos.reservedQty, avgPrice: pos.avgPrice.toString() }
      : null,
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
  let lastSyncedAt: Date | null = null;
  const positions = portfolio.positions.map((p) => {
    const q = p.instrument.quote;
    if (isStale(q)) anyStale = true;
    if (q && (!lastSyncedAt || q.syncedAt > lastSyncedAt)) lastSyncedAt = q.syncedAt;
    const price = q?.last ?? p.avgPrice; // нет котировки — оцениваем по цене покупки
    // Стоимость облигации — с текущим НКД из ISS (как у брокера); акции — без НКД
    const accrued = p.instrument.type === "BOND" ? (p.instrument.accruedInterest ?? ZERO) : ZERO;
    const cleanValue = price.mul(p.quantity);
    const value = price.plus(accrued).mul(p.quantity);
    positionsValue = positionsValue.plus(value);
    // Бумага куплена сегодня — изменение за день от цены покупки, иначе от вчерашнего закрытия
    const prev = p.openedAt >= todayStart ? p.avgPrice : (q?.prevClose ?? null);
    const posDay = prev ? price.minus(prev).mul(p.quantity) : ZERO;
    positionsDay = positionsDay.plus(posDay);
    const cost = p.avgPrice.mul(p.quantity);
    // Средняя цена покупки — чистая, поэтому результат позиции — по чистой цене (уплаченный НКД в неё не входит)
    const allTime = cleanValue.minus(cost);
    return {
      secid: p.instrument.secid,
      type: p.instrument.type,
      shortName: p.instrument.shortName,
      name: p.instrument.name,
      quantity: p.quantity,
      price: price.toString(),
      hasQuote: Boolean(q),
      value: value.toFixed(2),
      day: { abs: posDay.toFixed(2), pct: prev && prev.gt(0) ? Number(price.div(prev).minus(1).mul(100)) : null },
      accrued: accrued.mul(p.quantity).toFixed(2),
      allTime: { abs: allTime.toFixed(2), pct: cost.gt(0) ? Number(cleanValue.div(cost).minus(1).mul(100)) : null },
    };
  });

  // Рублики в заявках на покупку — тоже стоимость портфеля
  const total = portfolio.cash.plus(portfolio.reserved).plus(positionsValue);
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
    reserved: portfolio.reserved.toFixed(2),
    positionsValue: positionsValue.toFixed(2),
    total: total.toFixed(2),
    day: { abs: dayChange.toFixed(2), pct: dayBase.gt(0) ? Number(dayChange.div(dayBase).mul(100)) : 0 },
    allTime: { abs: allTime.toFixed(2), pct: deposits.gt(0) ? Number(allTime.div(deposits).mul(100)) : 0 },
    anyStale,
    lastSyncedAt: (lastSyncedAt as Date | null)?.toISOString() ?? null,
    positions,
  };
}
export type PortfolioView = NonNullable<Awaited<ReturnType<typeof getPortfolioView>>>;

/**
 * Показатели экрана бумаги: диапазон за год (дневные свечи), дивиденды из контента
 * с доходностью к цене закрытия перед отсечкой, выплата за 12 месяцев.
 */
export async function getSecurityStats(secid: string, lastPrice: number | null) {
  const instrument = await db.instrument.findUnique({ where: { secid }, select: { id: true } });
  if (!instrument) return null;
  const card = getCompanyCard(secid);
  const now = new Date();
  const today = mskDayKey(now);
  const yearAgo = new Date(now.getTime() - 365 * 24 * 60 * 60_000);
  // Игроку — только выплаты, проверенные контентом (verified)
  const verified = (card?.dividends ?? []).filter((d) => d.verified);
  const oldestRecord = verified.reduce((m, d) => (d.recordDate < m ? d.recordDate : m), today);
  const bars = await db.priceBar.findMany({
    where: { instrumentId: instrument.id, interval: "D1", ts: { gte: mskDayStart(addDays(oldestRecord < mskDayKey(yearAgo) ? oldestRecord : mskDayKey(yearAgo), -15)) } },
    orderBy: { ts: "asc" },
    select: { ts: true, low: true, high: true, close: true },
  });
  const range = yearRange(bars.filter((b) => b.ts >= yearAgo).map((b) => ({ low: Number(b.low), high: Number(b.high) })));
  const closes = bars.map((b) => ({ day: mskDayKey(b.ts), close: Number(b.close) }));

  const dividends = [...verified]
    .sort((a, b) => (a.recordDate < b.recordDate ? 1 : -1))
    .map((d) => {
      const upcoming = d.recordDate > today;
      // Будущая выплата — доходность к текущей цене, прошедшая — к цене перед отсечкой
      const base = upcoming ? lastPrice : closeBefore(closes, d.recordDate);
      return { ...d, upcoming, yieldPct: payoutYield(d.amount, base) };
    });
  const paid12m = paidInWindow(
    verified.map((d) => ({ recordDate: d.recordDate, amount: d.amount })),
    today,
    marketData.dividendWindowDays,
  );
  return {
    card,
    range,
    dividends,
    paid12m,
    dividendYield: verified.length > 0 ? payoutYield(paid12m, lastPrice) : null,
    /** Выплаты в контенте есть, но ещё не проверены — на экране «данные проверяются». */
    unverifiedDividends: (card?.dividends.length ?? 0) - verified.length,
  };
}
export type SecurityStats = NonNullable<Awaited<ReturnType<typeof getSecurityStats>>>;

/** Лента «Операций»: сделки и игровые пополнения рубликов, новые сверху. */
export async function getOperationsFeed(userId: string, take = 200) {
  const [trades, deposits, closedOrders, payouts] = await Promise.all([
    getOperations(userId, take),
    db.ledgerEntry.findMany({
      where: { userId, currency: "RUBLIK", source: { in: EXTERNAL_RUBLIK_SOURCES } },
      orderBy: { createdAt: "desc" },
      take,
      select: { id: true, amount: true, source: true, createdAt: true },
    }),
    getClosedOrderEvents(userId, take),
    getPayoutEvents(userId, take),
  ]);
  type Item =
    | ({ kind: "trade"; at: Date } & Awaited<ReturnType<typeof getOperations>>[number])
    | { kind: "deposit"; at: Date; id: string; amount: string; label: string }
    | ({ kind: "order" } & ClosedOrderEvent)
    | ({ kind: "payout" } & PayoutEvent);
  const items: Item[] = [
    ...trades.map((t) => ({ kind: "trade" as const, at: t.executedAt, ...t })),
    ...deposits.map((d) => ({
      kind: "deposit" as const,
      at: d.createdAt,
      id: d.id,
      amount: d.amount.toString(),
      label: rublikSourceLabel(d.source),
    })),
    ...closedOrders.map((o) => ({ kind: "order" as const, ...o })),
    ...payouts.map((p) => ({ kind: "payout" as const, ...p })),
  ];
  return items.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, take);
}
export type OperationsFeedItem = Awaited<ReturnType<typeof getOperationsFeed>>[number];

/** История сделок. */
export async function getOperations(userId: string, take = 200, secid?: string) {
  const trades = await db.trade.findMany({
    // Погашение облигации показываем выплатой (журнал PAYOUT), а не продажей
    where: { portfolio: { userId }, note: null, ...(secid && { instrument: { secid } }) },
    orderBy: { executedAt: "desc" },
    take,
    include: { instrument: { select: { secid: true, shortName: true, name: true } } },
  });
  return trades.map((t) => ({
    id: t.id,
    secid: t.instrument.secid,
    shortName: t.instrument.shortName,
    name: t.instrument.name,
    side: t.side,
    quantity: t.quantity,
    price: t.price.toString(),
    amount: t.amount.toString(),
    accrued: t.accruedInterest.toString(),
    commission: t.commission.toString(),
    executedAt: t.executedAt,
  }));
}
