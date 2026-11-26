// Исполнение рыночной заявки. Всё в одной транзакции БД:
//  - строка портфеля блокируется (SELECT … FOR UPDATE) — параллельные заявки игрока идут по очереди,
//    поэтому нельзя потратить больше cash и продать больше, чем есть;
//  - повтор с тем же clientOrderId возвращает уже исполненную заявку (двойное нажатие, повтор сети);
//  - цена берётся только из БД (последняя котировка), клиенту не доверяем;
//  - сделки только во время торгов по расписанию (исключение — учебная сделка Миссии №1).

import { z } from "zod";
import { market, marketData } from "@/config/economy";
import { Prisma } from "@/generated/prisma/client";
import type { Db } from "@/lib/db-client";
import { formatOpensAt } from "@/lib/format";
import { isMatured, MATURED_TEXT } from "@/lib/bonds/maturity";
import { getMarketState } from "@/lib/market/calendar-store";
import type { InstrumentType } from "@/generated/prisma/enums";
import { devBondsUnlocked } from "@/lib/login-code-logging";
import { calcTrade, newAvgPrice, realizedPnl } from "@/lib/trading/calc";

const D = (v: string | number | Prisma.Decimal) => new Prisma.Decimal(v.toString());

export const marketOrderInput = z.object({
  secid: z.string().min(1).max(20),
  side: z.enum(["BUY", "SELL"]),
  lots: z.number().int().min(1).max(market.maxLotsPerOrder),
  /** Уникальный ключ заявки от клиента (UUID), один на подтверждение. */
  clientOrderId: z.string().uuid(),
  /** Цена, которую игрок видел при подтверждении. Если цена обновилась — попросим подтвердить заново. */
  expectedPrice: z.string().regex(/^\d+(\.\d+)?$/).max(30).optional(),
});
export type MarketOrderInput = z.infer<typeof marketOrderInput>;

/**
 * Параметры, которые может передать ТОЛЬКО серверный код (не из тела запроса).
 * training: "MISSION_1" — учебная покупка первой миссии: исполняется и при закрытой бирже
 * по цене закрытия, заявка получает пометку trainingNote.
 */
export type ExecuteOptions = { training?: "MISSION_1"; now?: Date };

export type TradeErrorCode =
  | "INSTRUMENT_NOT_FOUND"
  | "INSTRUMENT_MATURED"
  | "ASSET_LOCKED"
  | "NO_PRICE"
  | "DATA_STALE"
  | "MARKET_CLOSED"
  | "PRICE_CHANGED"
  | "INSUFFICIENT_FUNDS"
  | "INSUFFICIENT_SHARES"
  | "ORDER_KEY_REUSED"
  | "NO_PORTFOLIO"
  | "BAD_PRICE"
  | "TOO_MANY_ORDERS"
  | "ORDER_NOT_FOUND";

export class TradeError extends Error {
  constructor(
    public code: TradeErrorCode,
    message: string,
    public status: number,
    public details?: Record<string, string | number>,
  ) {
    super(message);
  }
}

export type TradeResult = {
  orderId: string;
  replayed: boolean;
  side: "BUY" | "SELL";
  secid: string;
  lots: number;
  quantity: number;
  price: string;
  amount: string;
  /** НКД (облигации), ₽ за все бумаги. */
  accrued: string;
  commission: string;
  cashAfter: string;
  positionAfter: number;
  trainingNote: string | null;
};

export async function executeMarketOrder(
  db: Db,
  userId: string,
  input: MarketOrderInput,
  options: ExecuteOptions = {},
): Promise<TradeResult> {
  const now = options.now ?? new Date();
  return db.$transaction(async (tx) => {
    // 1. Блокируем портфель: все заявки игрока дальше выполняются строго по одной
    const locked = await tx.$queryRaw<{ id: string; cash: Prisma.Decimal }[]>`
      SELECT id, cash FROM portfolios WHERE "userId" = ${userId} FOR UPDATE`;
    const portfolio = locked[0];
    if (!portfolio) throw new TradeError("NO_PORTFOLIO", "Портфель не найден.", 404);

    // 2. Повтор той же заявки — отдаём результат первой, ничего не исполняем
    const existing = await tx.order.findUnique({
      where: { portfolioId_clientOrderId: { portfolioId: portfolio.id, clientOrderId: input.clientOrderId } },
      include: { trades: true, instrument: { select: { secid: true } } },
    });
    if (existing) {
      // Тот же ключ, но другая заявка — не делаем вид, что она исполнена
      if (
        existing.type !== "MARKET" ||
        existing.instrument.secid !== input.secid ||
        existing.side !== input.side ||
        existing.lots !== input.lots
      ) {
        throw new TradeError(
          "ORDER_KEY_REUSED",
          "Эта заявка уже была отправлена с другими параметрами. Обнови страницу и попробуй ещё раз.",
          409,
        );
      }
      const t = existing.trades[0];
      const pos = await tx.position.findUnique({
        where: { portfolioId_instrumentId: { portfolioId: portfolio.id, instrumentId: existing.instrumentId } },
      });
      return {
        orderId: existing.id,
        replayed: true,
        side: existing.side,
        secid: existing.instrument.secid,
        lots: existing.lots,
        quantity: t?.quantity ?? 0,
        price: t?.price.toString() ?? "0",
        amount: t?.amount.toString() ?? "0",
        accrued: t?.accruedInterest.toString() ?? "0",
        commission: t?.commission.toString() ?? "0",
        cashAfter: portfolio.cash.toString(), // текущий остаток
        positionAfter: pos?.quantity ?? 0,
        trainingNote: existing.trainingNote,
      };
    }

    // 3. Бумага, расписание и цена
    const instrument = await tx.instrument.findUnique({
      where: { secid: input.secid },
      include: { quote: true },
    });
    if (!instrument || !instrument.isActive) {
      throw new TradeError("INSTRUMENT_NOT_FOUND", "Такой бумаги нет.", 404);
    }
    if (isMatured(instrument, now)) throw new TradeError("INSTRUMENT_MATURED", MATURED_TEXT, 409);
    await assertUnlocked(tx, userId, instrument.type);

    const state = await getMarketState(tx, now);
    let trainingNote: string | null = null;
    if (!state.open && !market.allowTradingWhenClosed) {
      if (options.training === "MISSION_1" && input.side === "BUY") {
        trainingNote = "MISSION_1_CLOSED_MARKET"; // учебная покупка по цене закрытия
      } else {
        const when = state.opensAt ? `, откроется ${formatOpensAt(state.opensAt, now)}` : "";
        throw new TradeError("MARKET_CLOSED", `Биржа закрыта${when}.`, 409, {
          ...(state.opensAt && { opensAt: state.opensAt.toISOString() }),
        });
      }
    }

    const quote = instrument.quote;
    if (!quote || quote.last.lte(0)) {
      throw new TradeError("NO_PRICE", "Нет данных с биржи по этой бумаге — сделка недоступна.", 409);
    }
    if (now.getTime() - quote.syncedAt.getTime() > marketData.staleAfterMinutes * 60_000) {
      throw new TradeError("DATA_STALE", "Данные биржи задерживаются — сделки временно недоступны.", 409);
    }
    const price = quote.last;
    if (input.expectedPrice && !price.eq(D(input.expectedPrice))) {
      throw new TradeError("PRICE_CHANGED", "Цена обновилась — проверь сумму и подтверди ещё раз.", 409, {
        price: price.toString(),
      });
    }

    // 4. Заявка, затем исполнение (проверки денег и бумаг — до записей; не хватает — откат всей транзакции)
    const order = await tx.order.create({
      data: {
        portfolioId: portfolio.id,
        instrumentId: instrument.id,
        side: input.side,
        type: "MARKET",
        lots: input.lots,
        status: "FILLED",
        clientOrderId: input.clientOrderId,
        trainingNote,
        closedAt: now,
      },
    });
    const fill = await applyFill(tx, {
      userId,
      portfolio,
      instrument,
      side: input.side,
      lots: input.lots,
      price,
      orderId: order.id,
      now,
    });

    return {
      orderId: order.id,
      replayed: false,
      side: input.side,
      secid: instrument.secid,
      lots: input.lots,
      quantity: fill.quantity,
      price: price.toString(),
      amount: fill.amount.toString(),
      accrued: fill.accrued.toString(),
      commission: fill.commission.toString(),
      cashAfter: fill.cashAfter.toString(),
      positionAfter: fill.positionAfter,
      trainingNote,
    };
  });
}

type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0];

/** Классы бумаг без урока: акции; облигации — ещё и с DEV_UNLOCK_BONDS (только localhost). */
export async function assertUnlocked(tx: Tx, userId: string, type: InstrumentType) {
  if ((market.initiallyUnlocked as readonly string[]).includes(type)) return;
  if (type === "BOND" && devBondsUnlocked()) return;
  const unlock = await tx.assetClassUnlock.findUnique({
    where: { userId_assetClass: { userId, assetClass: type } },
  });
  if (!unlock) throw new TradeError("ASSET_LOCKED", "Эти бумаги откроются после урока по теме.", 403);
}

export type FillResult = {
  quantity: number;
  amount: Prisma.Decimal;
  accrued: Prisma.Decimal;
  commission: Prisma.Decimal;
  cashAfter: Prisma.Decimal;
  positionAfter: number;
};

/**
 * Исполнение заявки по цене `price` (общая часть рыночной и отложенной заявки).
 * Вызывать внутри транзакции, где портфель уже заблокирован (FOR UPDATE), а резерв заявки уже возвращён.
 * Сначала все проверки (TradeError — до любой записи), затем позиция, сделка, кэш и журнал
 * с ключами order:<id>:trade / :commission — повторно та же заявка не исполнится.
 * Продать можно только незарезервированные бумаги (quantity − reservedQty).
 */
export async function applyFill(
  tx: Tx,
  a: {
    userId: string;
    portfolio: { id: string; cash: Prisma.Decimal };
    instrument: { id: string; lotSize: number; accruedInterest: Prisma.Decimal | null; type: InstrumentType };
    side: "BUY" | "SELL";
    lots: number;
    price: Prisma.Decimal;
    orderId: string;
    now: Date;
  },
): Promise<FillResult> {
  const { portfolio, instrument, price, now } = a;
  const calc = calcTrade({
    price: price.toString(),
    lots: a.lots,
    lotSize: instrument.lotSize,
    commissionRate: market.commissionRate,
    side: a.side,
    accruedPerUnit: instrument.type === "BOND" ? instrument.accruedInterest?.toString() : null,
  });
  const quantity = calc.quantity;
  const amount = D(calc.amount.toString());
  const accrued = D(calc.accrued.toString());
  const commission = D(calc.commission.toString());
  const total = D(calc.total.toString());

  const position = await tx.position.findUnique({
    where: { portfolioId_instrumentId: { portfolioId: portfolio.id, instrumentId: instrument.id } },
  });

  // Проверки — до записей
  if (a.side === "BUY") {
    if (total.gt(portfolio.cash)) {
      throw new TradeError("INSUFFICIENT_FUNDS", "Не хватает рубликов на эту покупку.", 422, {
        need: total.toString(),
        available: portfolio.cash.toString(),
      });
    }
  } else {
    const free = (position?.quantity ?? 0) - (position?.reservedQty ?? 0);
    if (!position || quantity > free) {
      throw new TradeError(
        "INSUFFICIENT_SHARES",
        position?.reservedQty ? "Столько свободных бумаг нет: часть уже в заявках на продажу." : "Столько бумаг в портфеле нет.",
        422,
        { need: quantity, available: Math.max(0, free) },
      );
    }
  }

  let cashAfter: Prisma.Decimal;
  let positionAfter: number;
  let pnl: Prisma.Decimal | null = null;
  if (a.side === "BUY") {
    cashAfter = portfolio.cash.minus(total);
    positionAfter = (position?.quantity ?? 0) + quantity;
    const avgPrice = D(
      newAvgPrice(position?.quantity ?? 0, (position?.avgPrice ?? price).toString(), quantity, price.toString()).toString(),
    );
    await tx.position.upsert({
      where: { portfolioId_instrumentId: { portfolioId: portfolio.id, instrumentId: instrument.id } },
      create: { portfolioId: portfolio.id, instrumentId: instrument.id, quantity, avgPrice },
      update: { quantity: positionAfter, avgPrice },
    });
  } else {
    const pos = position!;
    cashAfter = portfolio.cash.plus(total);
    positionAfter = pos.quantity - quantity;
    pnl = D(realizedPnl(price.toString(), pos.avgPrice.toString(), quantity, calc.commission).toString());
    if (positionAfter === 0) {
      await tx.position.delete({ where: { id: pos.id } });
    } else {
      await tx.position.update({ where: { id: pos.id }, data: { quantity: positionAfter, lastSellAt: now } });
    }
  }

  await tx.trade.create({
    data: {
      orderId: a.orderId,
      portfolioId: portfolio.id,
      instrumentId: instrument.id,
      side: a.side,
      quantity,
      price,
      amount,
      accruedInterest: accrued,
      commission,
      realizedPnl: pnl,
      executedAt: now,
    },
  });
  await tx.portfolio.update({ where: { id: portfolio.id }, data: { cash: cashAfter } });

  // Сделка в журнале — вместе с НКД (покупатель платит, продавец получает), комиссия — отдельно
  const gross = amount.plus(accrued);
  const tradeDelta = a.side === "BUY" ? gross.neg() : gross;
  await tx.ledgerEntry.createMany({
    data: [
      {
        userId: a.userId,
        portfolioId: portfolio.id,
        currency: "RUBLIK",
        amount: tradeDelta,
        balanceAfter: portfolio.cash.plus(tradeDelta),
        source: "TRADE",
        refType: "order",
        refId: a.orderId,
        idempotencyKey: `order:${a.orderId}:trade`,
        createdAt: now,
      },
      {
        userId: a.userId,
        portfolioId: portfolio.id,
        currency: "RUBLIK",
        amount: commission.neg(),
        balanceAfter: cashAfter,
        source: "COMMISSION",
        refType: "order",
        refId: a.orderId,
        idempotencyKey: `order:${a.orderId}:commission`,
        createdAt: now,
      },
    ],
  });
  return { quantity, amount, accrued, commission, cashAfter, positionAfter };
}
