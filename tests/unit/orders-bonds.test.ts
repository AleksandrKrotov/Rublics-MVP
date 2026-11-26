import { describe, expect, it } from "vitest";
import { bonds, market, orders } from "@/config/economy";
import { accruedFromSchedule, accruedPerUnitAt } from "@/lib/bonds/accrued";
import { isMatured } from "@/lib/bonds/maturity";
import { formatOpensAtFull } from "@/lib/format";
import { parseBondization } from "@/lib/bonds/schedule";
import { payoutAmount, recordCutoff } from "@/lib/bonds/payouts";
import { checkDevUnlockBonds, devBondsUnlocked } from "@/lib/login-code-logging";
import { bondQuoteToRub, parseQuotes } from "@/lib/market/moex";
import { mskDayStart } from "@/lib/market/time";
import { bondPriceRub, calcTrade, maxBuyLots } from "@/lib/trading/calc";
import { buyReserve, orderDescription, orderExpiresAt, priceProblem, shouldTrigger, sideAllowed } from "@/lib/trading/orders-math";

describe("облигации: цена и НКД", () => {
  it("цена ISS в % от номинала → ₽ за штуку", () => {
    expect(bondPriceRub("50.599", 1000).toFixed(2)).toBe("505.99");
    expect(bondPriceRub("99.07", 700).toFixed(3)).toBe("693.490"); // номинал после амортизации
  });

  it("котировка облигации: last, закрытие, стакан — в ₽; без номинала цены нет", () => {
    const [q] = parseQuotes({
      securities: {
        columns: ["SECID", "BOARDID", "PREVPRICE", "LOTSIZE", "FACEVALUE", "ACCRUEDINT", "COUPONPERCENT", "MATDATE"],
        data: [["SU26238RMFS4", "TQOB", 50.554, 1, 1000, 34.43, 7.1, "2041-05-15"]],
      },
      marketdata: { columns: ["SECID", "LAST", "BID", "OFFER"], data: [["SU26238RMFS4", 50.599, 50.58, 50.6]] },
    });
    const rub = bondQuoteToRub(q);
    expect(rub.last).toBe(505.99);
    expect(rub.prevClose).toBe(505.54);
    expect(rub.bid).toBe(505.8);
    expect(q.accruedInt).toBe(34.43);
    expect(q.matDate).toBe("2041-05-15");
    expect(bondQuoteToRub({ ...q, faceValue: null }).last).toBeNull();
  });

  it("покупатель платит НКД, продавец получает; комиссия — без НКД", () => {
    const buy = calcTrade({ price: "505.99", lots: 2, lotSize: 1, commissionRate: market.commissionRate, side: "BUY", accruedPerUnit: "34.43" });
    expect(buy.amount.toFixed(2)).toBe("1011.98");
    expect(buy.accrued.toFixed(2)).toBe("68.86");
    expect(buy.commission.toFixed(2)).toBe("0.51");
    expect(buy.total.toFixed(2)).toBe("1081.35");
    const sell = calcTrade({ price: "505.99", lots: 2, lotSize: 1, commissionRate: market.commissionRate, side: "SELL", accruedPerUnit: "34.43" });
    expect(sell.total.toFixed(2)).toBe("1080.33");
  });

  it("акции — НКД 0, как раньше", () => {
    const c = calcTrade({ price: "100", lots: 1, lotSize: 10, commissionRate: market.commissionRate, side: "BUY" });
    expect(c.accrued.toFixed(2)).toBe("0.00");
    expect(c.total.toFixed(2)).toBe("1000.50");
  });

  it("максимум лотов учитывает НКД", () => {
    const lots = maxBuyLots({ cash: "1081.35", price: "505.99", lotSize: 1, commissionRate: market.commissionRate, limit: 100, accruedPerUnit: "34.43" });
    expect(lots).toBe(2);
    expect(maxBuyLots({ cash: "1081.34", price: "505.99", lotSize: 1, commissionRate: market.commissionRate, limit: 100, accruedPerUnit: "34.43" })).toBe(1);
  });
});

describe("заявки: условия срабатывания (цена — последняя ISS)", () => {
  it("лимитная покупка — по цене не выше лимита", () => {
    expect(shouldTrigger("LIMIT", "BUY", "100", "100")).toBe(true);
    expect(shouldTrigger("LIMIT", "BUY", "100", "99.5")).toBe(true);
    expect(shouldTrigger("LIMIT", "BUY", "100", "100.01")).toBe(false);
  });
  it("лимитная продажа — по цене не ниже лимита", () => {
    expect(shouldTrigger("LIMIT", "SELL", "100", "100")).toBe(true);
    expect(shouldTrigger("LIMIT", "SELL", "100", "99.99")).toBe(false);
  });
  it("стоп-лосс — цена упала до уровня или ниже", () => {
    expect(shouldTrigger("STOP_LOSS", "SELL", "90", "90")).toBe(true);
    expect(shouldTrigger("STOP_LOSS", "SELL", "90", "89")).toBe(true);
    expect(shouldTrigger("STOP_LOSS", "SELL", "90", "90.1")).toBe(false);
  });
  it("тейк-профит — цена выросла до уровня или выше", () => {
    expect(shouldTrigger("TAKE_PROFIT", "SELL", "110", "110")).toBe(true);
    expect(shouldTrigger("TAKE_PROFIT", "SELL", "110", "109.9")).toBe(false);
  });
  it("стоп на покупку — цена выросла до уровня или выше", () => {
    expect(shouldTrigger("STOP_BUY", "BUY", "110", "111")).toBe(true);
    expect(shouldTrigger("STOP_BUY", "BUY", "110", "109")).toBe(false);
  });
  it("нулевая или отрицательная цена — никогда", () => {
    expect(shouldTrigger("STOP_LOSS", "SELL", "90", "0")).toBe(false);
  });
  it("тип и сторона: SL и TP — продажа, SB — покупка", () => {
    expect(sideAllowed("STOP_LOSS", "BUY")).toBe(false);
    expect(sideAllowed("TAKE_PROFIT", "SELL")).toBe(true);
    expect(sideAllowed("STOP_BUY", "SELL")).toBe(false);
    expect(sideAllowed("LIMIT", "BUY")).toBe(true);
  });
});

describe("заявки: проверка уровня при выставлении", () => {
  it("стоп не должен срабатывать сразу", () => {
    expect(priceProblem("STOP_LOSS", "100", "100")).toBe("STOP_LOSS_ABOVE");
    expect(priceProblem("TAKE_PROFIT", "99", "100")).toBe("TAKE_PROFIT_BELOW");
    expect(priceProblem("STOP_BUY", "100", "100")).toBe("STOP_BUY_BELOW");
    expect(priceProblem("STOP_BUY", "105", "100")).toBeNull();
  });
  it("опечатка: дальше priceBand от текущей цены", () => {
    expect(priceProblem("LIMIT", String(100 * (1 + orders.priceBand) + 1), "100")).toBe("OUT_OF_BAND");
    expect(priceProblem("LIMIT", "120", "100")).toBeNull(); // лимитная может быть «рыночной» — исполнится сразу на торгах
  });
});

describe("заявки: резерв и срок", () => {
  it("лимитная покупка: сумма по лимиту + комиссия", () => {
    expect(buyReserve({ type: "LIMIT", level: "100", lots: 10, lotSize: 1 }).toFixed(2)).toBe("1000.50");
  });
  it("стоп на покупку: уровень + 5% (economy.ts) + комиссия", () => {
    expect(orders.stopBuyReserveBuffer).toBe(0.05);
    expect(buyReserve({ type: "STOP_BUY", level: "100", lots: 10, lotSize: 1 }).toFixed(2)).toBe("1050.53");
  });
  it("облигация: резерв с НКД", () => {
    expect(buyReserve({ type: "LIMIT", level: "500", lots: 1, lotSize: 1, accruedPerUnit: "30" }).toFixed(2)).toBe("530.25");
  });
  it("лимитная — до конца календарного дня МСК", () => {
    // 23:30 МСК 25.11 = 20:30 UTC
    expect(orderExpiresAt("LIMIT", new Date("2026-11-25T20:30:00Z")).toISOString()).toBe(mskDayStart("2026-11-26").toISOString());
    // 01:00 МСК 26.11 = 22:00 UTC 25.11 — уже следующий день
    expect(orderExpiresAt("LIMIT", new Date("2026-11-25T22:00:00Z")).toISOString()).toBe(mskDayStart("2026-11-27").toISOString());
  });
  it("стоп-заявки — orders.pendingDays", () => {
    const now = new Date("2026-11-25T10:00:00Z");
    expect(orderExpiresAt("STOP_LOSS", now).getTime() - now.getTime()).toBe(orders.pendingDays * 86_400_000);
  });
  it("подписи заявок", () => {
    expect(orderDescription("STOP_BUY", "BUY", "100", "135 ₽")).toBe("Покупка 100 шт при цене 135 ₽ или выше");
    expect(orderDescription("STOP_LOSS", "SELL", "5", "6 500 ₽")).toBe("Продажа 5 шт при цене 6 500 ₽ или ниже");
    expect(orderDescription("LIMIT", "SELL", "10", "320 ₽")).toBe("10 шт по 320 ₽");
  });
});

describe("расписание выплат (ISS bondization)", () => {
  const cCols = ["isin", "coupondate", "recorddate", "startdate", "value", "value_rub"];
  const aCols = ["isin", "amortdate", "value", "value_rub", "data_source"];
  it("купоны с датой фиксации, амортизация и погашение", () => {
    const { rows, skipped } = parseBondization({
      coupons: {
        columns: cCols,
        data: [
          ["X", "2026-12-02", "2026-12-01", "2026-06-03", 35.4, 35.4],
          ["X", "2027-06-02", "2027-06-01", "2026-12-02", null, null], // сумма ещё не объявлена — пропуск, не ошибка
          ["X", "кривая", "2026-12-01", "", 1, 1],
        ],
      },
      amortizations: {
        columns: aCols,
        data: [
          ["X", "2030-05-15", 700, 700, "amortization"], // у амортизируемых ОФЗ и последняя помечена так
          ["X", "2026-12-02", 300, 300, "amortization"],
        ],
      },
    });
    expect(skipped).toBe(1);
    expect(rows).toEqual([
      { type: "COUPON", recordDay: "2026-12-01", payDay: "2026-12-02", amount: 35.4 },
      { type: "AMORTIZATION", recordDay: "2026-12-01", payDay: "2026-12-02", amount: 300 }, // фиксация — как у купона в тот же день
      { type: "REDEMPTION", recordDay: "2030-05-14", payDay: "2030-05-15", amount: 700 }, // последняя по дате; купона нет — день до выплаты
    ]);
  });
  it("мусор вместо таблиц — пусто", () => {
    expect(parseBondization({ coupons: "x", amortizations: null }).rows).toEqual([]);
  });
  it("начисление: конец дня фиксации МСК и сумма до копеек", () => {
    expect(recordCutoff(mskDayStart("2026-12-01")).toISOString()).toBe(mskDayStart("2026-12-02").toISOString());
    expect(payoutAmount("35.4", 3).toFixed(2)).toBe("106.20");
    expect(payoutAmount("0.005", 1).toFixed(2)).toBe("0.01");
  });
});

describe("DEV_UNLOCK_BONDS — только localhost", () => {
  it("без флага выключено", () => {
    expect(checkDevUnlockBonds({ DOMAIN: "http://localhost" })).toEqual({ enabled: false });
  });
  it("на localhost — открывает облигации", () => {
    expect(devBondsUnlocked({ DEV_UNLOCK_BONDS: "true", DOMAIN: "http://localhost" })).toBe(true);
  });
  it("не на localhost — ошибка старта и облигации не открываются", () => {
    const env = { DEV_UNLOCK_BONDS: "true", DOMAIN: "rublics.ru" };
    const c = checkDevUnlockBonds(env);
    expect(c.enabled && !c.ok).toBe(true);
    expect(devBondsUnlocked(env)).toBe(false);
  });
});

describe("НКД в стоимости, погашение, срок лимитной при закрытой бирже", () => {
  const coupons = [
    { date: mskDayStart("2026-10-01"), amount: 40 },
    { date: mskDayStart("2026-12-31"), amount: 40 },
  ];

  it("НКД по расписанию купонов — доля прошедшего купонного периода", () => {
    // 15.11 00:00 МСК: 45 из 91 дня
    expect(accruedFromSchedule(coupons, mskDayStart("2026-11-15"))!.toFixed(4)).toBe(((40 * 45) / 91).toFixed(4));
    expect(accruedFromSchedule(coupons, mskDayStart("2026-10-01"))!.toFixed(2)).toBe("0.00"); // день выплаты купона
    expect(accruedFromSchedule(coupons, mskDayStart("2026-09-01"))).toBeNull(); // начало периода неизвестно
    expect(accruedFromSchedule(coupons, mskDayStart("2027-01-10"))).toBeNull(); // следующего купона нет
  });

  it(`недавний момент (≤ ${bonds.accruedLiveHours} ч) — НКД из ISS, давний — по расписанию, нет расписания — из ISS`, () => {
    const now = mskDayStart("2026-11-26");
    const recent = new Date(now.getTime() - 60 * 60_000);
    expect(accruedPerUnitAt({ at: recent, now, current: "12.5", coupons }).toFixed(2)).toBe("12.50");
    const old = mskDayStart("2026-11-15");
    expect(accruedPerUnitAt({ at: old, now, current: "12.5", coupons }).toFixed(2)).toBe(((40 * 45) / 91).toFixed(2));
    expect(accruedPerUnitAt({ at: old, now, current: "12.5", coupons: [] }).toFixed(2)).toBe("12.50");
    expect(accruedPerUnitAt({ at: old, now, current: null, coupons: [] }).toFixed(2)).toBe("0.00");
  });

  it("погашенная — облигация с наступившей датой погашения; акции не погашаются", () => {
    const now = new Date("2026-11-26T09:00:00Z");
    expect(isMatured({ type: "BOND", maturityDate: mskDayStart("2026-11-26") }, now)).toBe(true);
    expect(isMatured({ type: "BOND", maturityDate: mskDayStart("2026-11-27") }, now)).toBe(false);
    expect(isMatured({ type: "BOND", maturityDate: null }, now)).toBe(false);
    expect(isMatured({ type: "STOCK", maturityDate: mskDayStart("2020-01-01") }, now)).toBe(false);
  });

  it("лимитная при закрытой бирже — до конца дня открытия торгов", () => {
    const sat = new Date("2026-11-28T00:00:00Z"); // суббота, 03:00 МСК
    const mon = new Date("2026-11-30T04:00:00Z"); // понедельник, 07:00 МСК
    expect(orderExpiresAt("LIMIT", sat, mon).toISOString()).toBe(mskDayStart("2026-12-01").toISOString());
    // Открытие сегодня — до конца сегодняшнего дня; opensAt в прошлом — как без него
    expect(orderExpiresAt("LIMIT", sat, new Date("2026-11-28T07:00:00Z")).toISOString()).toBe(mskDayStart("2026-11-29").toISOString());
    expect(orderExpiresAt("LIMIT", sat, new Date(sat.getTime() - 1)).toISOString()).toBe(mskDayStart("2026-11-29").toISOString());
    // Стоп-заявки — свой срок
    expect(orderExpiresAt("STOP_LOSS", sat, mon).getTime() - sat.getTime()).toBe(orders.pendingDays * 86_400_000);
  });

  it("время открытия торгов — дата и время, без обратного отсчёта", () => {
    const now = new Date("2026-11-26T21:00:00Z"); // 27.11, 00:00 МСК
    expect(formatOpensAtFull(new Date("2026-11-27T04:00:00Z"), now)).toBe("сегодня, 27 ноября, в 07:00");
    expect(formatOpensAtFull(new Date("2026-11-28T07:00:00Z"), now)).toBe("завтра, 28 ноября, в 10:00");
    expect(formatOpensAtFull(new Date("2026-11-30T04:00:00Z"), now)).toBe("в понедельник, 30 ноября, в 07:00");
  });
});
