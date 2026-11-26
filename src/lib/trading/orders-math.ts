// Отложенные заявки: чистые функции (условия срабатывания, резерв, срок) — общие для сервера, экрана и тестов.
// Числа — только из economy.ts (orders, market).

import Decimal from "decimal.js";
import { market, orders } from "@/config/economy";
import { calcTrade, type Side } from "@/lib/trading/calc";
import { addDays, mskDayKey, mskDayStart } from "@/lib/market/time";

export type PendingType = "LIMIT" | "STOP_LOSS" | "TAKE_PROFIT" | "STOP_BUY";
export const PENDING_TYPES = ["LIMIT", "STOP_LOSS", "TAKE_PROFIT", "STOP_BUY"] as const;

/** Какую сторону допускает тип: стоп-лосс и тейк-профит — продажа, стоп на покупку — покупка. */
export function sideAllowed(type: PendingType, side: Side): boolean {
  if (type === "STOP_LOSS" || type === "TAKE_PROFIT") return side === "SELL";
  if (type === "STOP_BUY") return side === "BUY";
  return true;
}

/**
 * Пора ли исполнять при последней цене `last`:
 *  - лимитная покупка — цена не выше лимита, продажа — не ниже;
 *  - стоп-лосс — цена опустилась до уровня или ниже; тейк-профит — поднялась до уровня или выше;
 *  - стоп на покупку — поднялась до уровня или выше.
 */
export function shouldTrigger(type: PendingType, side: Side, level: Decimal.Value, last: Decimal.Value): boolean {
  const p = new Decimal(last);
  if (p.lte(0)) return false;
  const l = new Decimal(level);
  switch (type) {
    case "LIMIT":
      return side === "BUY" ? p.lte(l) : p.gte(l);
    case "STOP_LOSS":
      return p.lte(l);
    case "TAKE_PROFIT":
    case "STOP_BUY":
      return p.gte(l);
  }
}

export type PriceProblem = "OUT_OF_BAND" | "STOP_LOSS_ABOVE" | "TAKE_PROFIT_BELOW" | "STOP_BUY_BELOW";

/**
 * Проверка уровня при выставлении: не дальше orders.priceBand от текущей цены (опечатка),
 * стоп-заявка не должна срабатывать сразу (иначе это рыночная заявка).
 */
export function priceProblem(type: PendingType, level: Decimal.Value, last: Decimal.Value): PriceProblem | null {
  const l = new Decimal(level);
  const p = new Decimal(last);
  if (l.lt(p.mul(1 - orders.priceBand)) || l.gt(p.mul(1 + orders.priceBand))) return "OUT_OF_BAND";
  if (type === "STOP_LOSS" && l.gte(p)) return "STOP_LOSS_ABOVE";
  if (type === "TAKE_PROFIT" && l.lte(p)) return "TAKE_PROFIT_BELOW";
  if (type === "STOP_BUY" && l.lte(p)) return "STOP_BUY_BELOW";
  return null;
}

export const PRICE_PROBLEM_TEXT: Record<PriceProblem, string> = {
  OUT_OF_BAND: `Цена слишком далеко от текущей — больше чем на ${orders.priceBand * 100}%. Проверь, нет ли опечатки.`,
  STOP_LOSS_ABOVE: "Стоп-лосс ставят ниже текущей цены: он продаст, если цена упадёт.",
  TAKE_PROFIT_BELOW: "Тейк-профит ставят выше текущей цены: он продаст, если цена вырастет.",
  STOP_BUY_BELOW: "Стоп на покупку ставят выше текущей цены: он купит, если цена вырастет.",
};

/**
 * Резерв рубликов под заявку на покупку: сумма по цене заявки + НКД + комиссия.
 * Для стопа на покупку цена исполнения может оказаться выше уровня — к уровню добавляем orders.stopBuyReserveBuffer.
 * Продажа рубликов не резервирует (резервируются бумаги).
 */
export function buyReserve(args: {
  type: PendingType;
  level: Decimal.Value;
  lots: number;
  lotSize: number;
  accruedPerUnit?: Decimal.Value | null;
}): Decimal {
  const price =
    args.type === "STOP_BUY"
      ? new Decimal(args.level).mul(1 + orders.stopBuyReserveBuffer).toDecimalPlaces(6, Decimal.ROUND_UP)
      : new Decimal(args.level);
  return calcTrade({
    price,
    lots: args.lots,
    lotSize: args.lotSize,
    commissionRate: market.commissionRate,
    side: "BUY",
    accruedPerUnit: args.accruedPerUnit,
  }).total;
}

/**
 * Срок заявки: лимитная — до конца календарного дня МСК, стоп-заявки — orders.pendingDays.
 * Лимитная, выставленная при закрытой бирже (opensAt — ближайшее открытие торгов), действует
 * до конца дня открытия: иначе заявка, выставленная вечером или в выходной, истекла бы без торгов.
 */
export function orderExpiresAt(type: PendingType, now: Date, opensAt?: Date | null): Date {
  if (type === "LIMIT") {
    const from = opensAt && opensAt > now ? opensAt : now;
    return mskDayStart(addDays(mskDayKey(from), 1));
  }
  return new Date(now.getTime() + orders.pendingDays * 24 * 60 * 60_000);
}

/** Подписи типов для экранов: плашка и описание условия. */
export const ORDER_TAG: Record<Exclude<PendingType, "LIMIT">, string> = {
  STOP_LOSS: "SL · Стоп-лосс",
  TAKE_PROFIT: "TP · Тейк-профит",
  STOP_BUY: "SB · Стоп на покупку",
};

/** «Продажа 5 шт при цене 6 500 ₽ или ниже» / «10 шт по 320 ₽». */
export function orderDescription(type: PendingType, side: Side, qty: string, level: string): string {
  if (type === "LIMIT") return `${qty} шт по ${level}`;
  const verb = side === "BUY" ? "Покупка" : "Продажа";
  const dir = type === "STOP_LOSS" ? "или ниже" : "или выше";
  return `${verb} ${qty} шт при цене ${level} ${dir}`;
}
