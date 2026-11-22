// Ежедневный снимок портфеля (rating_profile_attributes.pdf, 1.4 и 1.9).
// Доходность дня = (стоимость на конец дня − пополнения за день) ÷ стоимость на конец прошлого дня − 1.
// Доходность недели (TWR) = произведение (1 + доходность дня) − 1. Просадка — от пика внутри недели.

import { Prisma } from "@/generated/prisma/client";
import type { Db } from "@/lib/db-client";
import { addDays, dayKeyToDbDate, mskDayStart, mskWeekStart } from "@/lib/market/time";
import { EXTERNAL_RUBLIK_SOURCES } from "@/lib/portfolio/flows";

const D = (v: string | number | Prisma.Decimal) => new Prisma.Decimal(v);
const ZERO = D(0);

/** Цена бумаги на конец дня: закрытие дневной свечи; если её нет — последняя котировка. */
async function closingPrices(db: Db, dayEnd: Date) {
  const instruments = await db.instrument.findMany({
    select: { id: true, sector: true, quote: { select: { last: true } } },
  });
  const prices = new Map<string, { price: Prisma.Decimal | null; sector: string | null }>();
  for (const inst of instruments) {
    const bar = await db.priceBar.findFirst({
      where: { instrumentId: inst.id, interval: "D1", ts: { lt: dayEnd } },
      orderBy: { ts: "desc" },
      select: { close: true },
    });
    prices.set(inst.id, { price: bar?.close ?? inst.quote?.last ?? null, sector: inst.sector });
  }
  return prices;
}

/**
 * Снимки за день dayKey (МСК) для всех портфелей, у которых его ещё нет.
 * Идемпотентно. Состояние на конец дня восстанавливается откатом того, что случилось позже,
 * поэтому снимок можно сделать и с опозданием (если worker не работал в 00:30).
 */
export async function createDailySnapshots(db: Db, dayKey: string) {
  const dayStart = mskDayStart(dayKey);
  const dayEnd = mskDayStart(addDays(dayKey, 1));
  const date = dayKeyToDbDate(dayKey);

  const portfolios = await db.portfolio.findMany({
    where: { createdAt: { lt: dayEnd }, snapshots: { none: { date } } },
    select: {
      id: true,
      cash: true,
      positions: { select: { instrumentId: true, quantity: true, avgPrice: true } },
    },
  });
  if (portfolios.length === 0) return 0;

  const prices = await closingPrices(db, dayEnd);
  const weekStart = dayKeyToDbDate(mskWeekStart(dayKey));
  let created = 0;

  for (const p of portfolios) {
    // ── Откат событий после конца дня ──
    const laterCash = await db.ledgerEntry.aggregate({
      where: { portfolioId: p.id, currency: "RUBLIK", createdAt: { gte: dayEnd } },
      _sum: { amount: true },
    });
    const cash = p.cash.minus(laterCash._sum.amount ?? ZERO);

    const holdings = new Map<string, { qty: number; avg: Prisma.Decimal }>();
    for (const pos of p.positions) holdings.set(pos.instrumentId, { qty: pos.quantity, avg: pos.avgPrice });
    const laterTrades = await db.trade.findMany({
      where: { portfolioId: p.id, executedAt: { gte: dayEnd } },
      select: { instrumentId: true, side: true, quantity: true, price: true },
    });
    for (const t of laterTrades) {
      const h = holdings.get(t.instrumentId) ?? { qty: 0, avg: t.price };
      h.qty += t.side === "BUY" ? -t.quantity : t.quantity;
      holdings.set(t.instrumentId, h);
    }

    // ── Стоимость ──
    let positionsValue = ZERO;
    let maxValue = ZERO;
    let positionsCount = 0;
    const sectors = new Set<string>();
    for (const [instrumentId, h] of holdings) {
      if (h.qty <= 0) continue;
      const info = prices.get(instrumentId);
      const value = (info?.price ?? h.avg).mul(h.qty);
      positionsValue = positionsValue.plus(value);
      if (value.gt(maxValue)) maxValue = value;
      positionsCount++;
      if (info?.sector) sectors.add(info.sector);
    }
    const totalValue = cash.plus(positionsValue);

    // ── Доходность дня ──
    const flowsDay =
      (
        await db.ledgerEntry.aggregate({
          where: {
            portfolioId: p.id,
            currency: "RUBLIK",
            source: { in: EXTERNAL_RUBLIK_SOURCES },
            createdAt: { gte: dayStart, lt: dayEnd },
          },
          _sum: { amount: true },
        })
      )._sum.amount ?? ZERO;

    const prev = await db.dailySnapshot.findFirst({
      where: { portfolioId: p.id, date: { lt: date } },
      orderBy: { date: "desc" },
      select: { totalValue: true },
    });

    let dayReturn: Prisma.Decimal | null = null;
    if (prev && prev.totalValue.gt(0)) {
      dayReturn = totalValue.minus(flowsDay).div(prev.totalValue).minus(1);
    } else {
      // Первый снимок: база — всё, что было внесено до этого дня; если портфель открыт
      // в этот день — считаем стартовый капитал внесённым в начале дня.
      const flowsBefore =
        (
          await db.ledgerEntry.aggregate({
            where: {
              portfolioId: p.id,
              currency: "RUBLIK",
              source: { in: EXTERNAL_RUBLIK_SOURCES },
              createdAt: { lt: dayStart },
            },
            _sum: { amount: true },
          })
        )._sum.amount ?? ZERO;
      if (flowsBefore.gt(0)) dayReturn = totalValue.minus(flowsDay).div(flowsBefore).minus(1);
      else if (flowsDay.gt(0)) dayReturn = totalValue.div(flowsDay).minus(1);
    }

    // ── Просадка от пика внутри недели (по индексу TWR) ──
    const weekSnapshots = await db.dailySnapshot.findMany({
      where: { portfolioId: p.id, date: { gte: weekStart, lt: date } },
      orderBy: { date: "asc" },
      select: { dayReturn: true },
    });
    let index = D(1);
    let peak = D(1);
    for (const s of [...weekSnapshots.map((w) => w.dayReturn), dayReturn]) {
      index = index.mul(D(1).plus(s ?? ZERO));
      if (index.gt(peak)) peak = index;
    }
    const drawdown = D(1).minus(index.div(peak));

    try {
      await db.dailySnapshot.create({
        data: {
          portfolioId: p.id,
          date,
          totalValue: totalValue.toDecimalPlaces(2),
          cash: cash.toDecimalPlaces(2),
          positionsValue: positionsValue.toDecimalPlaces(2),
          externalFlows: flowsDay.toDecimalPlaces(2),
          dayReturn: dayReturn?.toDecimalPlaces(8) ?? null,
          drawdown: drawdown.toDecimalPlaces(8),
          positionsCount,
          // Доля самой крупной бумаги среди вложенного в бумаги (не считая свободные рублики)
          maxPositionShare: positionsValue.gt(0) ? maxValue.div(positionsValue).toDecimalPlaces(6) : null,
          sectorsCount: sectors.size,
        },
      });
      created++;
    } catch (error) {
      // Параллельный запуск уже создал снимок — это нормально
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) throw error;
    }
  }
  return created;
}
