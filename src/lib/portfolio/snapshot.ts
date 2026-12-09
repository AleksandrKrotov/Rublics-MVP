// Ежедневный снимок портфеля (rating_profile_attributes.pdf, 1.4 и 1.9). Математика — returns.ts.
// Состояние на конец дня считается ТОЛЬКО по событиям до конца дня (журнал рубликов, сделки),
// а не от «текущего» остатка — поэтому сделки во время расчёта и поздний запуск его не портят.

import { Prisma } from "@/generated/prisma/client";
import type { Db } from "@/lib/db-client";
import { addDays, dayKeyToDbDate, mskDayStart, mskWeekStart } from "@/lib/market/time";
import { EXTERNAL_RUBLIK_SOURCES } from "@/lib/portfolio/flows";
import { dayReturn, drawdowns } from "@/lib/portfolio/returns";
import { portfolioStateAt } from "@/lib/portfolio/state";

const D = (v: string | number | Prisma.Decimal) => new Prisma.Decimal(v.toString());
const ZERO = D(0);

/**
 * Снимки за день dayKey (МСК) для всех портфелей, открытых до конца дня, у которых его ещё нет.
 * Идемпотентно (уникальность portfolioId+date в БД).
 * portfolioIds — только эти портфели (история демо-игрока, src/lib/demo/seed-player.ts); worker не передаёт.
 */
export async function createDailySnapshots(db: Db, dayKey: string, opts: { portfolioIds?: string[] } = {}) {
  const dayStart = mskDayStart(dayKey);
  const dayEnd = mskDayStart(addDays(dayKey, 1));
  const date = dayKeyToDbDate(dayKey);

  const portfolios = await db.portfolio.findMany({
    where: { createdAt: { lt: dayEnd }, snapshots: { none: { date } }, ...(opts.portfolioIds && { id: { in: opts.portfolioIds } }) },
    select: { id: true },
  });
  if (portfolios.length === 0) return 0;

  const weekStart = dayKeyToDbDate(mskWeekStart(dayKey));
  let created = 0;

  for (const p of portfolios) {
    // ── Состояние на конец дня: журнал рубликов и сделки до конца дня (state.ts) ──
    const state = await portfolioStateAt(db, p.id, dayEnd);
    const { cash, positionsValue } = state;
    let maxValue = ZERO;
    const sectors = new Set<string>();
    for (const h of state.holdings) {
      if (h.value.gt(maxValue)) maxValue = h.value;
      if (h.sector) sectors.add(h.sector);
    }
    const positionsCount = state.holdings.length;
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
