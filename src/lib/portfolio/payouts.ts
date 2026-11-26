// Выплаты по бумагам для Аналитики. Начисляет движок облигаций (src/lib/bonds/payouts.ts); дивиденды пока не начисляются.
//  - начисление игроку — запись журнала source = PAYOUT, refType = тип выплаты ("COUPON" | "AMORTIZATION" |
//    "REDEMPTION", как PayoutType), refId = InstrumentPayout.id, idempotencyKey = `payout:<payoutId>`;
//  - расписание выплат — InstrumentPayout (recordDate — фиксация, payDate — день выплаты, amountPerUnit — на 1 бумагу).

import type { Db } from "@/lib/db-client";
import { mskDayKey } from "@/lib/market/time";

/** Полученные выплаты за период [from, to). */
export async function receivedPayouts(db: Db, portfolioId: string, from: Date, to: Date) {
  const rows = await db.ledgerEntry.groupBy({
    by: ["refType"],
    where: { portfolioId, currency: "RUBLIK", source: "PAYOUT", createdAt: { gte: from, lt: to } },
    _sum: { amount: true },
  });
  const sum = (type: string) => Number(rows.find((r) => r.refType === type)?._sum.amount ?? 0);
  // Погашение и амортизация — возврат номинала, не доход: они идут в «деньги от сделок» класса облигаций (analytics.ts)
  return { dividends: sum("DIVIDEND"), coupons: sum("COUPON"), principal: sum("AMORTIZATION") };
}

export type UpcomingPayout = {
  secid: string;
  name: string;
  type: "DIVIDEND" | "COUPON";
  dayKey: string;
  amount: number;
};

/**
 * Ожидаемые выплаты по бумагам, которые сейчас в портфеле: InstrumentPayout с днём выплаты
 * (или отсечки) в окне [now, until) × количество бумаг.
 */
export async function upcomingPayouts(db: Db, portfolioId: string, now: Date, until: Date): Promise<UpcomingPayout[]> {
  const positions = await db.position.findMany({
    where: { portfolioId, quantity: { gt: 0 } },
    select: { instrumentId: true, quantity: true, instrument: { select: { secid: true, name: true } } },
  });
  if (positions.length === 0) return [];
  const qty = new Map(positions.map((p) => [p.instrumentId, p]));
  const payouts = await db.instrumentPayout.findMany({
    where: {
      instrumentId: { in: [...qty.keys()] },
      type: { in: ["DIVIDEND", "COUPON"] },
      OR: [{ payDate: { gte: now, lt: until } }, { payDate: null, recordDate: { gte: now, lt: until } }],
    },
    orderBy: { recordDate: "asc" },
  });
  return payouts.map((p) => {
    const pos = qty.get(p.instrumentId)!;
    return {
      secid: pos.instrument.secid,
      name: pos.instrument.name,
      type: p.type as "DIVIDEND" | "COUPON",
      dayKey: mskDayKey(p.payDate ?? p.recordDate),
      amount: Number(p.amountPerUnit.mul(pos.quantity).toDecimalPlaces(2)),
    };
  });
}
