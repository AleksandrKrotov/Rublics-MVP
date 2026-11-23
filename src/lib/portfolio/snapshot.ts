// Ежедневный снимок портфеля (rating_profile_attributes.pdf, 1.4 и 1.9). Математика — returns.ts.
// Состояние на конец дня считается ТОЛЬКО по событиям до конца дня (журнал рубликов, сделки),
// а не от «текущего» остатка — поэтому сделки во время расчёта и поздний запуск его не портят.

import { Prisma } from "@/generated/prisma/client";
import type { Db } from "@/lib/db-client";
import { addDays, dayKeyToDbDate, mskDayStart, mskWeekStart } from "@/lib/market/time";
import { EXTERNAL_RUBLIK_SOURCES } from "@/lib/portfolio/flows";
import { dayReturn, drawdowns } from "@/lib/portfolio/returns";

const D = (v: string | number | Prisma.Decimal) => new Prisma.Decimal(v.toString());
const ZERO = D(0);

/**
 * Цена бумаги на конец дня: закрытие дневной свечи; нет свечи — последняя котировка;
 * нет и её — цена последней сделки игрока (лучше, чем ноль).
 */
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
    const candidate = bar?.close ?? inst.quote?.last ?? null;
    prices.set(inst.id, { price: candidate && candidate.gt(0) ? candidate : null, sector: inst.sector });
  }
  return prices;
}

/**
 * Снимки за день dayKey (МСК) для всех портфелей, открытых до конца дня, у которых его ещё нет.
 * Идемпотентно (уникальность portfolioId+date в БД).
 */
export async function createDailySnapshots(db: Db, dayKey: string) {
  const dayStart = mskDayStart(dayKey);
  const dayEnd = mskDayStart(addDays(dayKey, 1));
  const date = dayKeyToDbDate(dayKey);

  const portfolios = await db.portfolio.findMany({
    where: { createdAt: { lt: dayEnd }, snapshots: { none: { date } } },
    select: { id: true },
  });
  if (portfolios.length === 0) return 0;

  const prices = await closingPrices(db, dayEnd);
  const weekStart = dayKeyToDbDate(mskWeekStart(dayKey));
  let created = 0;

  for (const p of portfolios) {
    // ── Кэш на конец дня: сумма журнала рубликов до конца дня ──
    const cash =
      (
        await db.ledgerEntry.aggregate({
          where: { portfolioId: p.id, currency: "RUBLIK", createdAt: { lt: dayEnd } },
          _sum: { amount: true },
        })
      )._sum.amount ?? ZERO;

    // ── Бумаги на конец дня: сумма сделок до конца дня ──
    const trades = await db.trade.findMany({
      where: { portfolioId: p.id, executedAt: { lt: dayEnd } },
      orderBy: { executedAt: "asc" },
      select: { instrumentId: true, side: true, quantity: true, price: true },
    });
    const holdings = new Map<string, { qty: number; lastPrice: Prisma.Decimal }>();
    for (const t of trades) {
      const h = holdings.get(t.instrumentId) ?? { qty: 0, lastPrice: t.price };
      h.qty += t.side === "BUY" ? t.quantity : -t.quantity;
      h.lastPrice = t.price;
      holdings.set(t.instrumentId, h);
    }

    let positionsValue = ZERO;
    let maxValue = ZERO;
    let positionsCount = 0;
    const sectors = new Set<string>();
    for (const [instrumentId, h] of holdings) {
      if (h.qty <= 0) continue;
      const info = prices.get(instrumentId);
      const value = (info?.price ?? h.lastPrice).mul(h.qty);
      positionsValue = positionsValue.plus(value);
      if (value.gt(maxValue)) maxValue = value;
      positionsCount++;
      if (info?.sector) sectors.add(info.sector);
    }
    const totalValue = cash.plus(positionsValue);

    // ── Доходность дня ──
    const sumFlows = async (createdAt: Prisma.DateTimeFilter) =>
      (
        await db.ledgerEntry.aggregate({
          where: { portfolioId: p.id, currency: "RUBLIK", source: { in: EXTERNAL_RUBLIK_SOURCES }, createdAt },
          _sum: { amount: true },
        })
      )._sum.amount ?? ZERO;
    const flowsDay = await sumFlows({ gte: dayStart, lt: dayEnd });
    const prev = await db.dailySnapshot.findFirst({
      where: { portfolioId: p.id, date: { lt: date } },
      orderBy: { date: "desc" },
      select: { totalValue: true },
    });
    const r = dayReturn({
      total: totalValue.toString(),
      flowsDay: flowsDay.toString(),
      prevTotal: prev?.totalValue.toString() ?? null,
      flowsBefore: prev ? "0" : (await sumFlows({ lt: dayStart })).toString(),
    });

    // ── Просадка от пика внутри недели (по индексу TWR) ──
    const week = await db.dailySnapshot.findMany({
      where: { portfolioId: p.id, date: { gte: weekStart, lt: date } },
      orderBy: { date: "asc" },
      select: { dayReturn: true },
    });
    const dd = drawdowns([...week.map((w) => w.dayReturn?.toString() ?? null), r?.toString() ?? null]);

    try {
      await db.dailySnapshot.create({
        data: {
          portfolioId: p.id,
          date,
          totalValue: totalValue.toDecimalPlaces(2),
          cash: cash.toDecimalPlaces(2),
          positionsValue: positionsValue.toDecimalPlaces(2),
          externalFlows: flowsDay.toDecimalPlaces(2),
          dayReturn: r ? D(r.toDecimalPlaces(8).toString()) : null,
          // Текущая просадка на конец дня; для балла недели берётся максимум за неделю
          drawdown: D(dd.current.toDecimalPlaces(8).toString()),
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
