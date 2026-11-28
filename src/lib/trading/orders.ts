// Отложенные заявки: лимитная, стоп-лосс (SL), тейк-профит (TP), стоп на покупку (SB).
//
// Резерв:
//  - покупка — рублики: при выставлении запись журнала ORDER_RESERVE (−) уменьшает свободные (Portfolio.cash)
//    и увеличивает Portfolio.reserved; при отмене, истечении, исполнении или отклонении — ORDER_RELEASE (+).
//    Ключи order:<id>:reserve / order:<id>:release — каждый ровно один раз. Стоимость портфеля считает резерв своим;
//  - продажа — бумаги: Position.reservedQty (продать их второй раз, в том числе рыночной заявкой, нельзя).
//
// Всё под блокировкой портфеля (SELECT … FOR UPDATE), заявка перед изменением — тоже FOR UPDATE и только из NEW:
// повторный запуск worker'а, параллельная отмена и исполнение не сделают дело дважды.
// Исполнение — worker, по последней цене ISS, только во время торгов (marketState) и при свежих данных.

import { z } from "zod";
import { marketData, orders as ordersConfig } from "@/config/economy";
import { Prisma } from "@/generated/prisma/client";
import type { Db } from "@/lib/db-client";
import { isMatured, MATURED_TEXT } from "@/lib/bonds/maturity";
import { getMarketState } from "@/lib/market/calendar-store";
import { applyFill, assertUnlocked, TradeError } from "@/lib/trading/execute";
import {
  buyReserve,
  orderExpiresAt,
  PENDING_TYPES,
  PRICE_PROBLEM_TEXT,
  priceProblem,
  shouldTrigger,
  sideAllowed,
  type PendingType,
} from "@/lib/trading/orders-math";

type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0];
const D = (v: string | number | Prisma.Decimal) => new Prisma.Decimal(v.toString());

export const pendingOrderInput = z.object({
  secid: z.string().min(1).max(20),
  side: z.enum(["BUY", "SELL"]),
  type: z.enum(PENDING_TYPES),
  lots: z.number().int().min(1).max(1_000_000),
  /** Лимит (лимитная) или уровень срабатывания (SL, TP, SB), ₽ за штуку. */
  price: z.string().regex(/^\d{1,12}(\.\d{1,6})?$/),
  clientOrderId: z.string().uuid(),
});
export type PendingOrderInput = z.infer<typeof pendingOrderInput>;

export type PlacedOrder = { orderId: string; replayed: boolean; status: string; reservedCash: string; reservedQty: number };

async function lockPortfolioByUser(tx: Tx, userId: string) {
  const rows = await tx.$queryRaw<{ id: string; cash: Prisma.Decimal; reserved: Prisma.Decimal }[]>`
    SELECT id, cash, reserved FROM portfolios WHERE "userId" = ${userId} FOR UPDATE`;
  if (!rows[0]) throw new TradeError("NO_PORTFOLIO", "Портфель не найден.", 404);
  return rows[0];
}

async function lockPortfolioById(tx: Tx, id: string) {
  const rows = await tx.$queryRaw<{ id: string; userId: string; cash: Prisma.Decimal; reserved: Prisma.Decimal }[]>`
    SELECT id, "userId", cash, reserved FROM portfolios WHERE id = ${id} FOR UPDATE`;
  return rows[0] ?? null;
}

/** Заявка под блокировкой; null — её нет или она уже не активна. */
async function lockActiveOrder(tx: Tx, orderId: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM orders WHERE id = ${orderId} AND status = 'NEW' FOR UPDATE`;
  if (!rows[0]) return null;
  return tx.order.findUnique({ where: { id: orderId }, include: { instrument: { include: { quote: true } } } });
}

/**
 * Вернуть резерв заявки (вызывать под блокировкой портфеля и заявки).
 * Возвращает свободные рублики после возврата.
 */
async function releaseReserve(
  tx: Tx,
  portfolio: { id: string; userId: string; cash: Prisma.Decimal },
  order: { id: string; side: "BUY" | "SELL"; instrumentId: string; reservedCash: Prisma.Decimal; reservedQty: number },
  now: Date,
): Promise<Prisma.Decimal> {
  let cash = portfolio.cash;
  if (order.side === "BUY" && order.reservedCash.gt(0)) {
    cash = cash.plus(order.reservedCash);
    await tx.ledgerEntry.create({
      data: {
        userId: portfolio.userId,
        portfolioId: portfolio.id,
        currency: "RUBLIK",
        amount: order.reservedCash,
        balanceAfter: cash,
        source: "ORDER_RELEASE",
        refType: "order",
        refId: order.id,
        idempotencyKey: `order:${order.id}:release`,
        createdAt: now,
      },
    });
    await tx.portfolio.update({
      where: { id: portfolio.id },
      data: { cash, reserved: { decrement: order.reservedCash } },
    });
  }
  if (order.side === "SELL" && order.reservedQty > 0) {
    const pos = await tx.position.findUnique({
      where: { portfolioId_instrumentId: { portfolioId: portfolio.id, instrumentId: order.instrumentId } },
    });
    if (pos) {
      await tx.position.update({
        where: { id: pos.id },
        data: { reservedQty: Math.max(0, pos.reservedQty - order.reservedQty) },
      });
    }
  }
  await tx.order.update({ where: { id: order.id }, data: { reservedCash: 0, reservedQty: 0 } });
  return cash;
}

/** Выставить отложенную заявку. Биржа может быть закрыта: исполнится, когда начнутся торги и сработает условие. */
export async function placeOrder(db: Db, userId: string, input: PendingOrderInput, now = new Date()): Promise<PlacedOrder> {
  if (!sideAllowed(input.type, input.side)) {
    throw new TradeError("BAD_PRICE", "Такой тип заявки не подходит для этой стороны сделки.", 422);
  }
  return db.$transaction(async (tx) => {
    const portfolio = await lockPortfolioByUser(tx, userId);

    // Повтор того же нажатия — та же заявка
    const existing = await tx.order.findUnique({
      where: { portfolioId_clientOrderId: { portfolioId: portfolio.id, clientOrderId: input.clientOrderId } },
      include: { instrument: { select: { secid: true } } },
    });
    if (existing) {
      const level = existing.type === "LIMIT" ? existing.limitPrice : existing.triggerPrice;
      if (
        existing.type !== input.type ||
        existing.side !== input.side ||
        existing.lots !== input.lots ||
        existing.instrument.secid !== input.secid ||
        !level?.eq(D(input.price))
      ) {
        throw new TradeError(
          "ORDER_KEY_REUSED",
          "Эта заявка уже была отправлена с другими параметрами. Обнови страницу и попробуй ещё раз.",
          409,
        );
      }
      return {
        orderId: existing.id,
        replayed: true,
        status: existing.status,
        reservedCash: existing.reservedCash.toString(),
        reservedQty: existing.reservedQty,
      };
    }

    const instrument = await tx.instrument.findUnique({ where: { secid: input.secid }, include: { quote: true } });
    if (!instrument || !instrument.isActive) throw new TradeError("INSTRUMENT_NOT_FOUND", "Такой бумаги нет.", 404);
    if (isMatured(instrument, now)) throw new TradeError("INSTRUMENT_MATURED", MATURED_TEXT, 409);
    await assertUnlocked(tx, userId, instrument.type);
    if (!instrument.quote || instrument.quote.last.lte(0)) {
      throw new TradeError("NO_PRICE", "Нет данных с биржи по этой бумаге — заявка недоступна.", 409);
    }
    const level = D(input.price);
    if (level.lte(0)) throw new TradeError("BAD_PRICE", "Цена должна быть больше нуля.", 422);
    const problem = priceProblem(input.type, level.toString(), instrument.quote.last.toString());
    if (problem) throw new TradeError("BAD_PRICE", PRICE_PROBLEM_TEXT[problem], 422, { price: instrument.quote.last.toString() });

    const active = await tx.order.count({ where: { portfolioId: portfolio.id, status: "NEW" } });
    if (active >= ordersConfig.maxActive) {
      throw new TradeError("TOO_MANY_ORDERS", `Активных заявок может быть не больше ${ordersConfig.maxActive}.`, 422);
    }

    const quantity = input.lots * instrument.lotSize;
    let reservedCash = D(0);
    let reservedQty = 0;
    if (input.side === "BUY") {
      reservedCash = D(
        buyReserve({
          type: input.type,
          level: level.toString(),
          lots: input.lots,
          lotSize: instrument.lotSize,
          accruedPerUnit: instrument.type === "BOND" ? instrument.accruedInterest?.toString() : null,
        }).toString(),
      );
      if (reservedCash.gt(portfolio.cash)) {
        throw new TradeError("INSUFFICIENT_FUNDS", "Не хватает свободных рубликов на эту заявку.", 422, {
          need: reservedCash.toString(),
          available: portfolio.cash.toString(),
        });
      }
    } else {
      const pos = await tx.position.findUnique({
        where: { portfolioId_instrumentId: { portfolioId: portfolio.id, instrumentId: instrument.id } },
      });
      const free = (pos?.quantity ?? 0) - (pos?.reservedQty ?? 0);
      if (!pos || quantity > free) {
        throw new TradeError("INSUFFICIENT_SHARES", "Столько свободных бумаг нет: часть может быть уже в заявках.", 422, {
          need: quantity,
          available: Math.max(0, free),
        });
      }
      reservedQty = quantity;
      await tx.position.update({ where: { id: pos.id }, data: { reservedQty: pos.reservedQty + quantity } });
    }

    const order = await tx.order.create({
      data: {
        portfolioId: portfolio.id,
        instrumentId: instrument.id,
        side: input.side,
        type: input.type,
        lots: input.lots,
        ...(input.type === "LIMIT" ? { limitPrice: level } : { triggerPrice: level }),
        status: "NEW",
        clientOrderId: input.clientOrderId,
        reservedCash,
        reservedQty,
        // Биржа закрыта — лимитная доживёт до конца дня, в который торги откроются
        expiresAt: orderExpiresAt(input.type, now, (await getMarketState(tx, now)).opensAt),
        createdAt: now,
      },
    });

    if (reservedCash.gt(0)) {
      const cashAfter = portfolio.cash.minus(reservedCash);
      await tx.ledgerEntry.create({
        data: {
          userId,
          portfolioId: portfolio.id,
          currency: "RUBLIK",
          amount: reservedCash.neg(),
          balanceAfter: cashAfter,
          source: "ORDER_RESERVE",
          refType: "order",
          refId: order.id,
          idempotencyKey: `order:${order.id}:reserve`,
          createdAt: now,
        },
      });
      await tx.portfolio.update({
        where: { id: portfolio.id },
        data: { cash: cashAfter, reserved: portfolio.reserved.plus(reservedCash) },
      });
    }
    return { orderId: order.id, replayed: false, status: "NEW", reservedCash: reservedCash.toString(), reservedQty };
  });
}

/** Удалить (отменить) свою заявку. Уже не активная — возвращаем её состояние без изменений. */
export async function cancelOrder(db: Db, userId: string, orderId: string, now = new Date()) {
  return db.$transaction(async (tx) => {
    const portfolio = await lockPortfolioByUser(tx, userId);
    const own = await tx.order.findFirst({ where: { id: orderId, portfolioId: portfolio.id }, select: { status: true } });
    if (!own) throw new TradeError("ORDER_NOT_FOUND", "Заявка не найдена.", 404);
    const order = await lockActiveOrder(tx, orderId);
    if (!order) return { orderId, status: own.status, changed: false };
    await releaseReserve(tx, { ...portfolio, userId }, order, now);
    await tx.order.update({ where: { id: orderId }, data: { status: "CANCELLED", closedAt: now } });
    return { orderId, status: "CANCELLED", changed: true };
  });
}

/** Истёкшие заявки → EXPIRED с возвратом резерва. Работает и вне торгов. Возвращает, сколько закрыто. */
export async function expireOrders(db: Db, now = new Date()): Promise<number> {
  const due = await db.order.findMany({
    where: { status: "NEW", expiresAt: { lte: now } },
    select: { id: true, portfolioId: true },
    take: 500,
  });
  let n = 0;
  for (const { id, portfolioId } of due) {
    const done = await db.$transaction(async (tx) => {
      const portfolio = await lockPortfolioById(tx, portfolioId);
      if (!portfolio) return false;
      const order = await lockActiveOrder(tx, id);
      if (!order || !order.expiresAt || order.expiresAt > now) return false;
      await releaseReserve(tx, portfolio, order, now);
      await tx.order.update({ where: { id }, data: { status: "EXPIRED", closedAt: now } });
      return true;
    });
    if (done) n++;
  }
  return n;
}

export type ExecutionOutcome = "FILLED" | "REJECTED" | "SKIPPED";

/**
 * Исполнить одну заявку, если сработало условие (под блокировками). Цена — последняя из БД (ISS),
 * свежая (не старше staleAfterMinutes). Не хватило денег или бумаг — REJECTED, резерв возвращён.
 */
export async function executeOrder(db: Db, orderId: string, now = new Date()): Promise<ExecutionOutcome> {
  return db.$transaction(async (tx) => {
    const head = await tx.order.findUnique({ where: { id: orderId }, select: { portfolioId: true } });
    if (!head) return "SKIPPED";
    const portfolio = await lockPortfolioById(tx, head.portfolioId);
    if (!portfolio) return "SKIPPED";
    const order = await lockActiveOrder(tx, orderId);
    if (!order) return "SKIPPED"; // уже исполнена, отменена или истекла
    if (order.expiresAt && order.expiresAt <= now) return "SKIPPED"; // закроет expireOrders
    if (isMatured(order.instrument, now)) {
      await releaseReserve(tx, portfolio, order, now);
      await tx.order.update({ where: { id: order.id }, data: { status: "REJECTED", rejectReason: MATURED_TEXT, closedAt: now } });
      return "REJECTED";
    }
    const quote = order.instrument.quote;
    if (!quote || quote.last.lte(0)) return "SKIPPED";
    if (now.getTime() - quote.syncedAt.getTime() > marketData.staleAfterMinutes * 60_000) return "SKIPPED";
    const level = order.type === "LIMIT" ? order.limitPrice : order.triggerPrice;
    if (!level || order.type === "MARKET") return "SKIPPED";
    if (!shouldTrigger(order.type as PendingType, order.side, level.toString(), quote.last.toString())) return "SKIPPED";

    // Резерв возвращаем, затем исполняем из свободных (рубликов или бумаг)
    const cash = await releaseReserve(tx, portfolio, order, now);
    try {
      await applyFill(tx, {
        userId: portfolio.userId,
        portfolio: { id: portfolio.id, cash },
        instrument: order.instrument,
        side: order.side,
        lots: order.lots,
        price: quote.last,
        orderId: order.id,
        now,
      });
    } catch (error) {
      if (!(error instanceof TradeError)) throw error;
      // applyFill бросает TradeError до любых записей — транзакция цела, резерв уже возвращён
      await tx.order.update({
        where: { id: order.id },
        data: { status: "REJECTED", rejectReason: error.message, closedAt: now },
      });
      return "REJECTED";
    }
    await tx.order.update({ where: { id: order.id }, data: { status: "FILLED", closedAt: now } });
    return "FILLED";
  });
}

/**
 * Проход worker'а: только во время торгов (календарь ISS + часы сессий). Кандидаты отбираются по текущей цене,
 * окончательная проверка — внутри executeOrder под блокировкой.
 */
export async function executePendingOrders(db: Db, now = new Date()) {
  const result = { filled: 0, rejected: 0, filledUserIds: [] as string[] };
  const state = await getMarketState(db, now);
  if (!state.open) return result;
  const candidates = await db.order.findMany({
    where: { status: "NEW", type: { not: "MARKET" }, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
    select: {
      id: true,
      type: true,
      side: true,
      limitPrice: true,
      triggerPrice: true,
      portfolio: { select: { userId: true } },
      instrument: { select: { quote: { select: { last: true } } } },
    },
    orderBy: { createdAt: "asc" },
    take: 2000,
  });
  for (const o of candidates) {
    const last = o.instrument.quote?.last;
    const level = o.type === "LIMIT" ? o.limitPrice : o.triggerPrice;
    if (!last || !level || !shouldTrigger(o.type as PendingType, o.side, level.toString(), last.toString())) continue;
    const outcome = await executeOrder(db, o.id, now);
    if (outcome === "FILLED") {
      result.filled++;
      if (!result.filledUserIds.includes(o.portfolio.userId)) result.filledUserIds.push(o.portfolio.userId);
    }
    if (outcome === "REJECTED") result.rejected++;
  }
  return result;
}
