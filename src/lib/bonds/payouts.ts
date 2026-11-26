// Начисление выплат по облигациям: купон, амортизация, погашение. Дивиденды не начисляем (их нет в бесплатном ISS).
//
// Когда: в день выплаты (payDate) и позже — worker проверяет раз в bonds.payoutCheckMinutes.
// Кому и сколько: бумаги в портфеле на конец дня фиксации (recordDate) — по сделкам до этого момента.
// Погашение: выплата номинала за бумаги в портфеле, позиция закрывается (сделка с note = "REDEMPTION",
// чтобы состав портфеля «по сделкам» в снимках и Аналитике тоже обнулился), её заявки на продажу отменяются.
// Амортизация: выплата части номинала, позиция остаётся; уменьшенный номинал (и цену в ₽) приносит ISS.
//
// Один раз на игрока: запись журнала с ключом payout:<payoutId> (уникальна в БД) под блокировкой портфеля.
// Когда все держатели обработаны — InstrumentPayout.paidAt. Повторный запуск и сбой посередине безопасны.

import { Prisma } from "@/generated/prisma/client";
import type { Db } from "@/lib/db-client";
import { addDays, mskDayKey, mskDayStart } from "@/lib/market/time";

const D = (v: string | number | Prisma.Decimal) => new Prisma.Decimal(v.toString());

/** Конец дня фиксации (МСК): сделки строго раньше считаются. */
export function recordCutoff(recordDate: Date): Date {
  return mskDayStart(addDays(mskDayKey(recordDate), 1));
}

/** Сколько начислить: на штуку × штук, до копеек. */
export function payoutAmount(perUnit: Prisma.Decimal | string | number, qty: number): Prisma.Decimal {
  return D(new Prisma.Decimal(perUnit).mul(qty).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toString());
}

/** Держатели на конец дня фиксации: портфель → штук (> 0). */
async function holdersAt(db: Db, instrumentId: string, cutoff: Date) {
  const rows = await db.$queryRaw<{ portfolioId: string; qty: bigint }[]>`
    SELECT "portfolioId", SUM(CASE WHEN side = 'BUY' THEN quantity ELSE -quantity END)::bigint AS qty
    FROM trades WHERE "instrumentId" = ${instrumentId} AND "executedAt" < ${cutoff}
    GROUP BY "portfolioId" HAVING SUM(CASE WHEN side = 'BUY' THEN quantity ELSE -quantity END) > 0`;
  return rows.map((r) => ({ portfolioId: r.portfolioId, qty: Number(r.qty) }));
}

type Payout = {
  id: string;
  instrumentId: string;
  type: "DIVIDEND" | "COUPON" | "AMORTIZATION" | "REDEMPTION";
  amountPerUnit: Prisma.Decimal;
};

/** Начислить одну выплату одному портфелю. false — уже начислено (или нечего). */
export async function creditPayout(db: Db, payout: Payout, portfolioId: string, recordQty: number, now: Date) {
  return db.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string; userId: string; cash: Prisma.Decimal }[]>`
      SELECT id, "userId", cash FROM portfolios WHERE id = ${portfolioId} FOR UPDATE`;
    const p = locked[0];
    if (!p) return false;
    const key = `payout:${payout.id}`;
    const done = await tx.ledgerEntry.findUnique({ where: { userId_idempotencyKey: { userId: p.userId, idempotencyKey: key } } });
    if (done) return false;

    let qty = recordQty;
    if (payout.type === "REDEMPTION") {
      // Погашение: за бумаги, которые сейчас в портфеле (торги бумагой к этому дню уже остановлены)
      const pos = await tx.position.findUnique({
        where: { portfolioId_instrumentId: { portfolioId: p.id, instrumentId: payout.instrumentId } },
      });
      qty = pos?.quantity ?? 0;
      if (pos) {
        // Заявки на продажу этой бумаги больше не исполнить — отменяем (резерв бумаг уходит вместе с позицией)
        await tx.order.updateMany({
          where: { portfolioId: p.id, instrumentId: payout.instrumentId, status: "NEW", side: "SELL" },
          data: { status: "CANCELLED", rejectReason: "Облигация погашена", reservedQty: 0, closedAt: now },
        });
        await tx.trade.create({
          data: {
            portfolioId: p.id,
            instrumentId: payout.instrumentId,
            side: "SELL",
            quantity: pos.quantity,
            price: payout.amountPerUnit,
            amount: payoutAmount(payout.amountPerUnit, pos.quantity),
            commission: 0,
            note: "REDEMPTION",
            realizedPnl: payout.amountPerUnit.minus(pos.avgPrice).mul(pos.quantity).toDecimalPlaces(2),
            executedAt: now,
          },
        });
        await tx.position.delete({ where: { id: pos.id } });
      }
    }
    if (qty <= 0) return false;

    const amount = payoutAmount(payout.amountPerUnit, qty);
    const cash = p.cash.plus(amount);
    await tx.ledgerEntry.create({
      data: {
        userId: p.userId,
        portfolioId: p.id,
        currency: "RUBLIK",
        amount,
        balanceAfter: cash,
        source: "PAYOUT",
        refType: payout.type,
        refId: payout.id,
        idempotencyKey: key,
        createdAt: now,
      },
    });
    await tx.portfolio.update({ where: { id: p.id }, data: { cash } });
    return true;
  });
}

/** Все выплаты, день которых наступил и которые ещё не закрыты. Возвращает число начислений. */
export async function processPayouts(db: Db, now = new Date()): Promise<number> {
  const due = await db.instrumentPayout.findMany({
    where: { paidAt: null, payDate: { lte: now }, type: { in: ["COUPON", "AMORTIZATION", "REDEMPTION"] } },
    orderBy: [{ payDate: "asc" }, { recordDate: "asc" }],
    take: 200,
  });
  let credited = 0;
  for (const payout of due) {
    // Погашение закрывает все текущие позиции; купон и амортизация — по бумагам на дату фиксации
    const holders =
      payout.type === "REDEMPTION"
        ? (
            await db.position.findMany({
              where: { instrumentId: payout.instrumentId, quantity: { gt: 0 } },
              select: { portfolioId: true, quantity: true },
            })
          ).map((p) => ({ portfolioId: p.portfolioId, qty: p.quantity }))
        : await holdersAt(db, payout.instrumentId, recordCutoff(payout.recordDate));
    for (const h of holders) {
      if (await creditPayout(db, payout, h.portfolioId, h.qty, now)) credited++;
    }
    await db.instrumentPayout.update({ where: { id: payout.id }, data: { paidAt: now } });
  }
  return credited;
}
