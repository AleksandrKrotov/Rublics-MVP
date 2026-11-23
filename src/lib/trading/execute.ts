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
import { getMarketState } from "@/lib/market/calendar-store";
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
  | "ASSET_LOCKED"
  | "NO_PRICE"
  | "DATA_STALE"
  | "MARKET_CLOSED"
  | "PRICE_CHANGED"
  | "INSUFFICIENT_FUNDS"
  | "INSUFFICIENT_SHARES"
  | "ORDER_KEY_REUSED"
  | "NO_PORTFOLIO";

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
    if (!(market.initiallyUnlocked as readonly string[]).includes(instrument.type)) {
      const unlock = await tx.assetClassUnlock.findUnique({
        where: { userId_assetClass: { userId, assetClass: instrument.type } },
      });
      if (!unlock) throw new TradeError("ASSET_LOCKED", "Эти бумаги откроются после урока по теме.", 403);
    }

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

    // 4. Суммы: сделка в штуках = лоты × размер лота; округление до копеек
    const calc = calcTrade({
      price: price.toString(),
      lots: input.lots,
      lotSize: instrument.lotSize,
      commissionRate: market.commissionRate,
      side: input.side,
    });
    const quantity = calc.quantity;
    const amount = D(calc.amount.toString());
    const commission = D(calc.commission.toString());

    const position = await tx.position.findUnique({
      where: { portfolioId_instrumentId: { portfolioId: portfolio.id, instrumentId: instrument.id } },
    });

    let cashAfter: Prisma.Decimal;
    let positionAfter: number;
    let pnl: Prisma.Decimal | null = null;

    if (input.side === "BUY") {
      const total = D(calc.total.toString());
      if (total.gt(portfolio.cash)) {
        throw new TradeError("INSUFFICIENT_FUNDS", "Не хватает рубликов на эту покупку.", 422, {
          need: total.toString(),
          available: portfolio.cash.toString(),
        });
      }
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
      const have = position?.quantity ?? 0;
      if (!position || quantity > have) {
        throw new TradeError("INSUFFICIENT_SHARES", "Столько бумаг в портфеле нет.", 422, {
          need: quantity,
          available: have,
        });
      }
      cashAfter = portfolio.cash.plus(D(calc.total.toString()));
      positionAfter = have - quantity;
      pnl = D(realizedPnl(price.toString(), position.avgPrice.toString(), quantity, calc.commission).toString());
      if (positionAfter === 0) {
        await tx.position.delete({ where: { id: position.id } });
      } else {
        await tx.position.update({
          where: { id: position.id },
          data: { quantity: positionAfter, lastSellAt: now },
        });
      }
    }

    // 5. Заявка, сделка, кэш и журнал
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
    await tx.trade.create({
      data: {
        orderId: order.id,
        portfolioId: portfolio.id,
        instrumentId: instrument.id,
        side: input.side,
        quantity,
        price,
        amount,
        commission,
        realizedPnl: pnl,
        executedAt: now,
      },
    });
    await tx.portfolio.update({ where: { id: portfolio.id }, data: { cash: cashAfter } });

    const tradeDelta = input.side === "BUY" ? amount.neg() : amount;
    const afterTrade = portfolio.cash.plus(tradeDelta);
    await tx.ledgerEntry.createMany({
      data: [
        {
          userId,
          portfolioId: portfolio.id,
          currency: "RUBLIK",
          amount: tradeDelta,
          balanceAfter: afterTrade,
          source: "TRADE",
          refType: "order",
          refId: order.id,
          idempotencyKey: `order:${order.id}:trade`,
          createdAt: now,
        },
        {
          userId,
          portfolioId: portfolio.id,
          currency: "RUBLIK",
          amount: commission.neg(),
          balanceAfter: cashAfter,
          source: "COMMISSION",
          refType: "order",
          refId: order.id,
          idempotencyKey: `order:${order.id}:commission`,
          createdAt: now,
        },
      ],
    });

    return {
      orderId: order.id,
      replayed: false,
      side: input.side,
      secid: instrument.secid,
      lots: input.lots,
      quantity,
      price: price.toString(),
      amount: amount.toString(),
      commission: commission.toString(),
      cashAfter: cashAfter.toString(),
      positionAfter,
      trainingNote,
    };
  });
}
