// НКД облигации в стоимости позиции. Стоимость = чистая цена + НКД (как у брокера).
// Сейчас — НКД из ISS (Instrument.accruedInterest). Для прошлых моментов ISS историю НКД не отдаёт —
// оцениваем по расписанию купонов: купон × доля прошедшего купонного периода.

import Decimal from "decimal.js";

import { bonds } from "@/config/economy";

export type CouponPoint = { date: Date; amount: Decimal.Value };

/** НКД на момент `at` по расписанию купонов; нет начала или конца купонного периода — null. */
export function accruedFromSchedule(coupons: CouponPoint[], at: Date): Decimal | null {
  const t = at.getTime();
  const sorted = [...coupons].sort((a, b) => a.date.getTime() - b.date.getTime());
  const next = sorted.find((c) => c.date.getTime() > t);
  const prev = [...sorted].reverse().find((c) => c.date.getTime() <= t);
  if (!next || !prev) return null;
  const span = next.date.getTime() - prev.date.getTime();
  if (span <= 0) return null;
  return new Decimal(next.amount)
    .mul(t - prev.date.getTime())
    .div(span)
    .toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
}

/**
 * НКД на штуку на момент `at`: недавний момент — текущий из ISS; давний — по расписанию купонов,
 * не получилось — текущий из ISS (лучше, чем ноль).
 */
export function accruedPerUnitAt(args: {
  at: Date;
  now: Date;
  current: Decimal.Value | null;
  coupons: CouponPoint[];
}): Decimal {
  const current = new Decimal(args.current ?? 0);
  if (args.now.getTime() - args.at.getTime() <= bonds.accruedLiveHours * 3_600_000) return current;
  return accruedFromSchedule(args.coupons, args.at) ?? current;
}
