// Доходность и просадка по ежедневным снимкам (rating_profile_attributes.pdf, 1.4). Чистые функции.
//  Доходность дня = (стоимость на конец дня − пополнения за день) ÷ стоимость на конец прошлого дня − 1.
//  Доходность недели (TWR) = ∏(1 + доходность дня) − 1 — пополнения не искажают результат.
//  Просадка — падение индекса TWR от пика внутри недели.

import Decimal from "decimal.js";

const ZERO = new Decimal(0);
const ONE = new Decimal(1);

/**
 * Доходность дня. prevTotal — стоимость на конец прошлого дня (null — снимка не было).
 * Первый день: база — то, что внесено до этого дня; если портфель открыт в этот день —
 * пополнения дня считаем внесёнными в начале дня.
 */
export function dayReturn(args: {
  total: Decimal.Value;
  flowsDay: Decimal.Value;
  prevTotal: Decimal.Value | null;
  flowsBefore: Decimal.Value;
}): Decimal | null {
  const total = new Decimal(args.total);
  const flowsDay = new Decimal(args.flowsDay);
  if (args.prevTotal != null && new Decimal(args.prevTotal).gt(0)) {
    return total.minus(flowsDay).div(args.prevTotal).minus(1);
  }
  const before = new Decimal(args.flowsBefore);
  if (before.gt(0)) return total.minus(flowsDay).div(before).minus(1);
  if (flowsDay.gt(0)) return total.div(flowsDay).minus(1);
  return null;
}

/** TWR за период по доходностям дней (null — день без данных, считаем 0). */
export function twr(returns: (Decimal.Value | null)[]): Decimal {
  return returns.reduce<Decimal>((acc, r) => acc.mul(ONE.plus(r ?? ZERO)), ONE).minus(1);
}

/**
 * Просадка на конец последнего дня: 1 − индекс / пик (≥ 0), и максимальная за период.
 * Индекс TWR начинается с 1 в начале недели.
 */
export function drawdowns(returns: (Decimal.Value | null)[]): { current: Decimal; max: Decimal } {
  let index = ONE;
  let peak = ONE;
  let max = ZERO;
  let current = ZERO;
  for (const r of returns) {
    index = index.mul(ONE.plus(r ?? ZERO));
    if (index.gt(peak)) peak = index;
    current = ONE.minus(index.div(peak));
    if (current.gt(max)) max = current;
  }
  return { current, max };
}

/** Балл недели для вкладки «Портфель»: TWR% − k × макс. просадка%. */
export function weeklyScore(returns: (Decimal.Value | null)[], drawdownPenalty: Decimal.Value): Decimal {
  return twr(returns).mul(100).minus(drawdowns(returns).max.mul(100).mul(drawdownPenalty));
}
