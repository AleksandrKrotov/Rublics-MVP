// Расчёт сделки — одна формула для сервера, предпросмотра на экране и тестов.
// Деньги — decimal.js, без ошибок плавающей точки; округление до копеек «половина вверх».

import Decimal from "decimal.js";

export type Side = "BUY" | "SELL";

export type TradeCalc = {
  quantity: number;
  amount: Decimal;
  commission: Decimal;
  /** Покупка — сколько спишется (сумма + комиссия); продажа — сколько придёт (сумма − комиссия). */
  total: Decimal;
};

export function calcTrade(args: {
  price: Decimal.Value;
  lots: number;
  lotSize: number;
  commissionRate: Decimal.Value;
  side: Side;
}): TradeCalc {
  const quantity = args.lots * args.lotSize;
  const amount = new Decimal(args.price).mul(quantity).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const commission = amount.mul(args.commissionRate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const total = args.side === "BUY" ? amount.plus(commission) : amount.minus(commission);
  return { quantity, amount, commission, total };
}

/** Средняя цена после докупки. */
export function newAvgPrice(oldQty: number, oldAvg: Decimal.Value, addQty: number, price: Decimal.Value): Decimal {
  if (oldQty <= 0) return new Decimal(price);
  return new Decimal(oldAvg)
    .mul(oldQty)
    .plus(new Decimal(price).mul(addQty))
    .div(oldQty + addQty)
    .toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
}

/** Результат продажи: (цена − средняя) × количество − комиссия. */
export function realizedPnl(price: Decimal.Value, avgPrice: Decimal.Value, quantity: number, commission: Decimal.Value) {
  return new Decimal(price).minus(avgPrice).mul(quantity).minus(commission).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

/** Сколько лотов можно купить на cash с учётом комиссии (точно, без ошибок округления). */
export function maxBuyLots(args: {
  cash: Decimal.Value;
  price: Decimal.Value;
  lotSize: number;
  commissionRate: Decimal.Value;
  limit: number;
}): number {
  const cash = new Decimal(args.cash);
  const perLot = new Decimal(args.price).mul(args.lotSize);
  if (perLot.lte(0)) return 0;
  // Оценка сверху, затем уменьшаем, пока покупка не влезет точно по формуле сделки
  let lots = Math.min(args.limit, cash.div(perLot).floor().toNumber());
  while (
    lots > 0 &&
    calcTrade({ price: args.price, lots, lotSize: args.lotSize, commissionRate: args.commissionRate, side: "BUY" }).total.gt(cash)
  ) {
    lots--;
  }
  return Math.max(0, lots);
}
