// Расчёт сделки — одна формула для сервера, предпросмотра на экране и тестов.
// Деньги — decimal.js, без ошибок плавающей точки; округление до копеек «половина вверх».

import Decimal from "decimal.js";

export type Side = "BUY" | "SELL";

export type TradeCalc = {
  quantity: number;
  amount: Decimal;
  /** НКД облигаций (за все бумаги): покупатель платит продавцу. У акций 0. */
  accrued: Decimal;
  commission: Decimal;
  /**
   * Покупка — сколько спишется (сумма + НКД + комиссия); продажа — сколько придёт (сумма + НКД − комиссия).
   * Комиссия — от суммы без НКД.
   */
  total: Decimal;
};

export function calcTrade(args: {
  price: Decimal.Value;
  lots: number;
  lotSize: number;
  commissionRate: Decimal.Value;
  side: Side;
  /** НКД на одну облигацию, ₽ (у акций не задаётся). */
  accruedPerUnit?: Decimal.Value | null;
}): TradeCalc {
  const quantity = args.lots * args.lotSize;
  const amount = new Decimal(args.price).mul(quantity).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const accrued = new Decimal(args.accruedPerUnit ?? 0).mul(quantity).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const commission = amount.mul(args.commissionRate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const total = args.side === "BUY" ? amount.plus(accrued).plus(commission) : amount.plus(accrued).minus(commission);
  return { quantity, amount, accrued, commission, total };
}

/** Цена облигации: ISS даёт % от номинала, у нас — ₽ за штуку (6 знаков, как в БД). */
export function bondPriceRub(pct: Decimal.Value, faceValue: Decimal.Value): Decimal {
  return new Decimal(pct).mul(faceValue).div(100).toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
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
  accruedPerUnit?: Decimal.Value | null;
}): number {
  const cash = new Decimal(args.cash);
  const perLot = new Decimal(args.price).plus(args.accruedPerUnit ?? 0).mul(args.lotSize);
  if (perLot.lte(0)) return 0;
  // Оценка сверху, затем уменьшаем, пока покупка не влезет точно по формуле сделки
  let lots = Math.min(args.limit, cash.div(perLot).floor().toNumber());
  while (
    lots > 0 &&
    calcTrade({
      price: args.price,
      lots,
      lotSize: args.lotSize,
      commissionRate: args.commissionRate,
      side: "BUY",
      accruedPerUnit: args.accruedPerUnit,
    }).total.gt(cash)
  ) {
    lots--;
  }
  return Math.max(0, lots);
}
