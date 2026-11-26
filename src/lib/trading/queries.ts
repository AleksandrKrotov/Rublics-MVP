import "server-only";
import { db } from "@/lib/db";
import type { PendingType } from "@/lib/trading/orders-math";

/** Активные заявки игрока (userId — только из сессии). */
export async function getActiveOrders(userId: string) {
  const list = await db.order.findMany({
    where: { portfolio: { userId }, status: "NEW", type: { not: "MARKET" } },
    orderBy: { createdAt: "desc" },
    include: { instrument: { select: { secid: true, name: true, lotSize: true } } },
  });
  return list.map((o) => {
    const level = (o.type === "LIMIT" ? o.limitPrice : o.triggerPrice)!;
    const quantity = o.lots * o.instrument.lotSize;
    return {
      id: o.id,
      secid: o.instrument.secid,
      name: o.instrument.name,
      type: o.type as PendingType,
      side: o.side,
      quantity,
      level: level.toString(),
      sum: level.mul(quantity).toFixed(2),
      reservedCash: o.reservedCash.toString(),
      expiresAt: o.expiresAt?.toISOString() ?? null,
    };
  });
}
export type ActiveOrder = Awaited<ReturnType<typeof getActiveOrders>>[number];

/** Закрытые без сделки заявки (отменена, истекла, отклонена) — для «Событий». */
export async function getClosedOrderEvents(userId: string, take = 200, secid?: string) {
  const list = await db.order.findMany({
    where: {
      portfolio: { userId },
      status: { in: ["CANCELLED", "EXPIRED", "REJECTED"] },
      closedAt: { not: null },
      ...(secid && { instrument: { secid } }),
    },
    orderBy: { closedAt: "desc" },
    take,
    include: { instrument: { select: { secid: true, name: true, lotSize: true } } },
  });
  return list.map((o) => ({
    id: o.id,
    at: o.closedAt!,
    secid: o.instrument.secid,
    name: o.instrument.name,
    type: o.type as PendingType,
    side: o.side,
    status: o.status as "CANCELLED" | "EXPIRED" | "REJECTED",
    quantity: o.lots * o.instrument.lotSize,
    level: (o.type === "LIMIT" ? o.limitPrice : o.triggerPrice)?.toString() ?? "0",
    reason: o.rejectReason,
  }));
}
export type ClosedOrderEvent = Awaited<ReturnType<typeof getClosedOrderEvents>>[number];

export const PAYOUT_TITLE: Record<string, string> = {
  COUPON: "Выплата купона",
  AMORTIZATION: "Частичное погашение номинала",
  REDEMPTION: "Погашение облигации",
  DIVIDEND: "Выплата дивидендов",
};

/** Начисленные выплаты (купоны, амортизация, погашение). */
export async function getPayoutEvents(userId: string, take = 200, secid?: string) {
  let payoutIds: string[] | undefined;
  if (secid) {
    const rows = await db.instrumentPayout.findMany({ where: { instrument: { secid } }, select: { id: true } });
    payoutIds = rows.map((r) => r.id);
  }
  const entries = await db.ledgerEntry.findMany({
    where: { userId, currency: "RUBLIK", source: "PAYOUT", ...(payoutIds && { refId: { in: payoutIds } }) },
    orderBy: { createdAt: "desc" },
    take,
    select: { id: true, amount: true, refType: true, refId: true, createdAt: true },
  });
  const payouts = await db.instrumentPayout.findMany({
    where: { id: { in: entries.map((e) => e.refId).filter((x): x is string => !!x) } },
    select: { id: true, amountPerUnit: true, instrument: { select: { secid: true, name: true } } },
  });
  const byId = new Map(payouts.map((p) => [p.id, p]));
  return entries.map((e) => {
    const p = e.refId ? byId.get(e.refId) : undefined;
    const quantity = p && p.amountPerUnit.gt(0) ? Math.round(Number(e.amount.div(p.amountPerUnit))) : null;
    return {
      id: e.id,
      at: e.createdAt,
      secid: p?.instrument.secid ?? null,
      name: p?.instrument.name ?? "Облигация",
      title: PAYOUT_TITLE[e.refType ?? ""] ?? "Выплата",
      quantity,
      amount: e.amount.toString(),
    };
  });
}
export type PayoutEvent = Awaited<ReturnType<typeof getPayoutEvents>>[number];

/** Вкладка «Купоны» (макет 2.3): график выплат, сколько выплачено, сколько получил игрок. */
export async function getCouponSchedule(userId: string, secid: string, now = new Date()) {
  const instrument = await db.instrument.findUnique({
    where: { secid },
    select: { id: true, faceValue: true, maturityDate: true, quote: { select: { last: true } } },
  });
  if (!instrument) return null;
  const [payouts, received] = await Promise.all([
    db.instrumentPayout.findMany({
      where: { instrumentId: instrument.id, type: { in: ["COUPON", "AMORTIZATION", "REDEMPTION"] } },
      orderBy: { recordDate: "asc" },
    }),
    db.ledgerEntry.findMany({
      where: { userId, source: "PAYOUT", refType: { in: ["COUPON", "AMORTIZATION", "REDEMPTION"] } },
      select: { refId: true, amount: true },
    }),
  ]);
  const mine = new Map(received.map((r) => [r.refId, r.amount]));
  const coupons = payouts.filter((p) => p.type === "COUPON");
  const isPaid = (p: (typeof payouts)[number]) => (p.payDate ?? p.recordDate) <= now;
  const face = instrument.faceValue ? Number(instrument.faceValue) : null;
  const next = coupons.find((p) => !isPaid(p));
  const periodDays =
    coupons.length >= 2
      ? Math.round(
          ((coupons.at(-1)!.payDate ?? coupons.at(-1)!.recordDate).getTime() -
            (coupons.at(-2)!.payDate ?? coupons.at(-2)!.recordDate).getTime()) /
            86_400_000,
        )
      : null;
  let receivedTotal = 0;
  for (const p of payouts) {
    const a = mine.get(p.id);
    if (a && p.type === "COUPON") receivedTotal += Number(a);
  }
  return {
    faceValue: face,
    maturityDate: instrument.maturityDate,
    couponAmount: (next ?? coupons.at(-1))?.amountPerUnit.toString() ?? null,
    periodDays,
    nextPayDate: next ? (next.payDate ?? next.recordDate) : null,
    total: coupons.length,
    paid: coupons.filter(isPaid).length,
    receivedTotal,
    cells: coupons.map((p) => (mine.has(p.id) ? "mine" : isPaid(p) ? "paid" : "ahead") as "mine" | "paid" | "ahead"),
    rows: [...payouts].reverse().map((p) => ({
      id: p.id,
      type: p.type,
      date: p.payDate ?? p.recordDate,
      amount: p.amountPerUnit.toString(),
      /** Доходность выплаты к номиналу, %. */
      pct: face ? (Number(p.amountPerUnit) / face) * 100 : null,
      status: mine.has(p.id) ? ("mine" as const) : isPaid(p) ? ("paid" as const) : ("ahead" as const),
    })),
  };
}
export type CouponSchedule = NonNullable<Awaited<ReturnType<typeof getCouponSchedule>>>;
