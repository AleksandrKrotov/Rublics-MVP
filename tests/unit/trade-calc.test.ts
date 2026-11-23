import { describe, expect, it } from "vitest";
import { market } from "@/config/economy";
import { calcTrade, maxBuyLots, newAvgPrice, realizedPnl } from "@/lib/trading/calc";

const rate = market.commissionRate;

describe("расчёт сделки", () => {
  it("комиссия 0,05% из economy.ts", () => {
    expect(rate).toBe(0.0005);
  });

  it("покупка: 3 акции по 288,19 — пример из проверки в браузере", () => {
    const c = calcTrade({ price: "288.19", lots: 3, lotSize: 1, commissionRate: rate, side: "BUY" });
    expect(c.quantity).toBe(3);
    expect(c.amount.toFixed(2)).toBe("864.57");
    expect(c.commission.toFixed(2)).toBe("0.43"); // 0,432285 → 0,43
    expect(c.total.toFixed(2)).toBe("865.00");
  });

  it("учитывает размер лота", () => {
    const c = calcTrade({ price: "106.4", lots: 1, lotSize: 10, commissionRate: rate, side: "BUY" });
    expect(c.quantity).toBe(10);
    expect(c.amount.toFixed(2)).toBe("1064.00");
    expect(c.commission.toFixed(2)).toBe("0.53"); // 0,532
  });

  it("продажа: приходит сумма минус комиссия", () => {
    const c = calcTrade({ price: "288.19", lots: 1, lotSize: 1, commissionRate: rate, side: "SELL" });
    expect(c.total.toFixed(2)).toBe("288.05"); // 288,19 − 0,14
  });

  it("округление до копеек «половина вверх», без ошибок плавающей точки", () => {
    // 0,1 × 3 = 0,30000000000000004 во float
    expect(calcTrade({ price: "0.1", lots: 3, lotSize: 1, commissionRate: rate, side: "BUY" }).amount.toFixed(2)).toBe(
      "0.30",
    );
    // комиссия ровно 0,005 → 0,01
    expect(calcTrade({ price: "10", lots: 1, lotSize: 1, commissionRate: rate, side: "BUY" }).commission.toFixed(2)).toBe(
      "0.01",
    );
    // дешёвая бумага с 4 знаками: 0,0234 × 1000 = 23,40
    expect(
      calcTrade({ price: "0.0234", lots: 1, lotSize: 1000, commissionRate: rate, side: "BUY" }).amount.toFixed(2),
    ).toBe("23.40");
  });

  it("средняя цена после докупки и результат продажи", () => {
    expect(newAvgPrice(0, "0", 3, "100").toString()).toBe("100");
    expect(newAvgPrice(3, "100", 1, "120").toFixed(2)).toBe("105.00"); // (300 + 120) / 4
    expect(realizedPnl("120", "100", 2, "0.12").toFixed(2)).toBe("39.88"); // 40 − 0,12
    expect(realizedPnl("90", "100", 1, "0.05").toFixed(2)).toBe("-10.05");
  });

  it("максимум лотов на покупку — с учётом комиссии, ровно на границе", () => {
    // 1 лот 288,19: итого 288,33 (комиссия 0,14)
    expect(maxBuyLots({ cash: "288.33", price: "288.19", lotSize: 1, commissionRate: rate, limit: 1000 })).toBe(1);
    expect(maxBuyLots({ cash: "288.32", price: "288.19", lotSize: 1, commissionRate: rate, limit: 1000 })).toBe(0);
    expect(maxBuyLots({ cash: "100000", price: "288.19", lotSize: 1, commissionRate: rate, limit: 1000 })).toBe(346);
    expect(maxBuyLots({ cash: "100000", price: "1", lotSize: 1, commissionRate: rate, limit: 50 })).toBe(50);
    expect(maxBuyLots({ cash: "0", price: "288.19", lotSize: 1, commissionRate: rate, limit: 1000 })).toBe(0);
  });
});
