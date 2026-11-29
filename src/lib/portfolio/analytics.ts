// Аналитика портфеля (макет «3 · Аналитика»): загрузка из БД. Расчёты — analytics-math.ts.
// Стоимость сейчас — как на экране Портфеля (котировка, нет её — цена покупки);
// на начало периода — по событиям до него (state.ts, как ночной снимок).

import "server-only";
import type { InstrumentType } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { dayKeyToDbDate, mskDayKey, mskDayStart } from "@/lib/market/time";
import { isStale } from "@/lib/market/queries";
import {
  ANALYTICS_PERIODS,
  incomeBreakdown,
  intradaySeries,
  payoutMonths,
  periodStartKey,
  portfolioStructure,
  STRUCTURE_MODES,
  type AnalyticsPeriod,
  type ClassFlows,
  type StructureItem,
  type StructureMode,
} from "@/lib/portfolio/analytics-math";
import { EXTERNAL_RUBLIK_SOURCES, RESERVE_RUBLIK_SOURCES } from "@/lib/portfolio/flows";
import { receivedPayouts, upcomingPayouts } from "@/lib/portfolio/payouts";
import { portfolioStateAt, type PortfolioState } from "@/lib/portfolio/state";

const M10_MS = 10 * 60_000;

async function sumLedger(portfolioId: string, from: Date, where: object) {
  const r = await db.ledgerEntry.aggregate({
    where: { portfolioId, currency: "RUBLIK", createdAt: { gte: from }, ...where },
    _sum: { amount: true },
  });
  return Number(r._sum.amount ?? 0);
}

export async function getAnalytics(userId: string, now = new Date()) {
  const portfolio = await db.portfolio.findUnique({
    where: { userId },
    select: {
      id: true,
      cash: true,
      reserved: true,
      createdAt: true,
      positions: {
        where: { quantity: { gt: 0 } },
        select: {
          quantity: true,
          avgPrice: true,
          instrument: {
            select: { id: true, name: true, type: true, sector: true, currency: true, accruedInterest: true, quote: true },
          },
        },
      },
    },
  });
  if (!portfolio) return null;
  const pid = portfolio.id;
  const todayKey = mskDayKey(now);

  // ── Сейчас ──
  let anyStale = false;
  let lastSyncedAt: Date | null = null;
  const nowHoldings = portfolio.positions.map((p) => {
    const q = p.instrument.quote;
    if (isStale(q)) anyStale = true;
    if (q && (!lastSyncedAt || q.syncedAt > lastSyncedAt)) lastSyncedAt = q.syncedAt;
    const price = Number(q?.last ?? p.avgPrice);
    // Облигации — с текущим НКД из ISS, как в Портфеле и ночном снимке
    const accrued = p.instrument.type === "BOND" ? Number(p.instrument.accruedInterest ?? 0) : 0;
    return {
      instrumentId: p.instrument.id,
      name: p.instrument.name,
      type: p.instrument.type,
      sector: p.instrument.sector,
      currency: p.instrument.currency,
      value: (price + accrued) * p.quantity,
    };
  });
  // Рублики в заявках — тоже деньги портфеля
  const cash = Number(portfolio.cash) + Number(portfolio.reserved);
  const total = cash + nowHoldings.reduce((s, h) => s + h.value, 0);

  // Первое пополнение — точка «портфель открыт» для периодов, начавшихся раньше
  const first = await db.ledgerEntry.findFirst({
    where: { portfolioId: pid, currency: "RUBLIK" },
    orderBy: { createdAt: "asc" },
    select: { createdAt: true, balanceAfter: true },
  });

  const states = new Map<string, PortfolioState>();
  const stateAt = async (key: string) => {
    if (!states.has(key)) states.set(key, await portfolioStateAt(db, pid, mskDayStart(key), now));
    return states.get(key)!;
  };

  const periods = {} as Record<AnalyticsPeriod, ReturnType<typeof incomeBreakdown> & { points: number[]; dividends: number; coupons: number }>;
  for (const { id } of ANALYTICS_PERIODS) {
    const startKey = periodStartKey(id, todayKey);
    const start = mskDayStart(startKey);
    const s = await stateAt(startKey);

    const [flows, commissions, payouts, trades] = await Promise.all([
      sumLedger(pid, start, { source: { in: EXTERNAL_RUBLIK_SOURCES } }),
      sumLedger(pid, start, { source: "COMMISSION" }),
      receivedPayouts(db, pid, start, now),
      db.trade.findMany({
        where: { portfolioId: pid, executedAt: { gte: start } },
        select: { side: true, amount: true, accruedInterest: true, instrument: { select: { type: true } } },
      }),
    ]);

    const classes = new Map<InstrumentType, ClassFlows>();
    const cls = (type: InstrumentType) => {
      if (!classes.has(type)) classes.set(type, { type, start: 0, end: 0, tradeNet: 0 });
      return classes.get(type)!;
    };
    for (const h of s.holdings) cls(h.type).start += Number(h.value);
    for (const h of nowHoldings) cls(h.type).end += h.value;
    // Деньги от сделок класса — с НКД (облигации); возврат номинала (амортизация) — тоже деньги класса облигаций
    for (const t of trades) {
      cls(t.instrument.type).tradeNet += (t.side === "SELL" ? 1 : -1) * (Number(t.amount) + Number(t.accruedInterest));
    }
    if (payouts.principal) cls("BOND").tradeNet += payouts.principal;

    const breakdown = incomeBreakdown({
      startTotal: Number(s.total),
      endTotal: total,
      flows,
      classes: [...classes.values()],
      commissions,
      dividends: payouts.dividends,
      coupons: payouts.coupons,
    });

    // ── Точки графика ──
    const points: number[] = [];
    const openedBefore = portfolio.createdAt < start;
    if (openedBefore) points.push(Number(s.total));
    else if (first) points.push(Number(first.balanceAfter));
    if (id === "day") {
      const opened = portfolio.createdAt.getTime();
      points.push(...(await dayPoints(pid, s, start, now)).slice(1, -1).filter(([t]) => t >= opened).map(([, v]) => v));
    } else {
      const snaps = await db.dailySnapshot.findMany({
        where: { portfolioId: pid, date: { gte: dayKeyToDbDate(startKey), lt: dayKeyToDbDate(todayKey) } },
        orderBy: { date: "asc" },
        select: { totalValue: true },
      });
      points.push(...snaps.map((x) => Number(x.totalValue)));
    }
    points.push(total);

    periods[id] = { ...breakdown, points, dividends: payouts.dividends, coupons: payouts.coupons };
  }

  // ── Будущие выплаты: 12 месяцев с текущего ──
  const monthStart = `${todayKey.slice(0, 8)}01`;
  const until = mskDayStart(addMonths(monthStart, 12));
  const upcoming = await upcomingPayouts(db, pid, now, until);
  const months = payoutMonths(todayKey, upcoming);

  // ── Структура ──
  const structure = Object.fromEntries(
    STRUCTURE_MODES.map((m) => [m.id, portfolioStructure(m.id, nowHoldings, cash)]),
  ) as Record<StructureMode, StructureItem[]>;

  const hadFutures = (await db.trade.count({ where: { portfolioId: pid, instrument: { type: "FUTURE" } } })) > 0;

  return {
    total,
    anyStale,
    lastSyncedAt: (lastSyncedAt as Date | null)?.toISOString() ?? null,
    periods,
    hadFutures,
    upcoming: { months, total: months.reduce((s, m) => s + m.amount, 0), items: upcoming },
    structure,
  };
}
export type Analytics = NonNullable<Awaited<ReturnType<typeof getAnalytics>>>;

/** Стоимость в течение сегодняшнего дня по 10-минутным свечам бумаг, которые были у игрока. */
async function dayPoints(portfolioId: string, s: PortfolioState, start: Date, now: Date) {
  const [ledger, trades] = await Promise.all([
    db.ledgerEntry.findMany({
      where: { portfolioId, currency: "RUBLIK", createdAt: { gte: start }, source: { notIn: RESERVE_RUBLIK_SOURCES } },
      select: { createdAt: true, amount: true },
    }),
    db.trade.findMany({
      where: { portfolioId, executedAt: { gte: start } },
      select: { executedAt: true, instrumentId: true, side: true, quantity: true, price: true },
    }),
  ]);
  const ids = [...new Set([...s.holdings.map((h) => h.instrumentId), ...trades.map((t) => t.instrumentId)])];
  const bars = ids.length
    ? await db.priceBar.findMany({
        where: { instrumentId: { in: ids }, interval: "M10", ts: { gte: start } },
        orderBy: { ts: "asc" },
        select: { instrumentId: true, ts: true, close: true },
      })
    : [];
  // Облигации — с текущим НКД (за один день он почти не меняется), как стоимость «сейчас»
  const bondsAccrued = ids.length
    ? await db.instrument.findMany({
        where: { id: { in: ids }, type: "BOND" },
        select: { id: true, accruedInterest: true },
      })
    : [];
  const acc: Record<string, number> = Object.fromEntries(bondsAccrued.map((b) => [b.id, Number(b.accruedInterest ?? 0)]));
  const withAcc = (id: string, price: number) => price + (acc[id] ?? 0);
  const byInstrument: Record<string, { at: number; close: number }[]> = {};
  for (const b of bars)
    (byInstrument[b.instrumentId] ??= []).push({ at: b.ts.getTime() + M10_MS, close: withAcc(b.instrumentId, Number(b.close)) });

  return intradaySeries({
    start: start.getTime(),
    now: now.getTime(),
    startCash: Number(s.cash),
    startQty: Object.fromEntries(s.holdings.map((h) => [h.instrumentId, h.qty])),
    startPrice: Object.fromEntries(s.holdings.map((h) => [h.instrumentId, withAcc(h.instrumentId, Number(h.price))])),
    cash: ledger.map((l) => ({ at: l.createdAt.getTime(), amount: Number(l.amount) })),
    trades: trades.map((t) => ({
      at: t.executedAt.getTime(),
      instrumentId: t.instrumentId,
      delta: t.side === "BUY" ? t.quantity : -t.quantity,
      price: withAcc(t.instrumentId, Number(t.price)),
    })),
    bars: byInstrument,
  });
}

/** «2026-11-01» + n месяцев → «2027-…-01». */
function addMonths(monthStartKey: string, n: number) {
  const y = Number(monthStartKey.slice(0, 4));
  const m = Number(monthStartKey.slice(5, 7)) - 1 + n;
  return `${y + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, "0")}-01`;
}
