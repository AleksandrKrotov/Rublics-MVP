import { expect, request as playwrightRequest, test } from "@playwright/test";
import { market } from "../../src/config/economy";
import { calcTrade, maxBuyLots } from "../../src/lib/trading/calc";
import { apiPlayer, BASE, cashOf, ledgerSumOf, order, positionOf, quoteOf, randomUUID, setMarketOpen, sql } from "./helpers";

test.describe.serial("безопасность API сделок", () => {
  test.beforeAll(() => setMarketOpen(true));
  test.afterAll(() => setMarketOpen(null));

  test("без сессии — 401; чужой Origin и без Origin — 403", async ({ browser }) => {
    const anon = await playwrightRequest.newContext({ baseURL: BASE, extraHTTPHeaders: { Origin: BASE } });
    const res = await anon.post("/api/orders", { data: { secid: "SBER", side: "BUY", lots: 1, clientOrderId: randomUUID() } });
    expect(res.status()).toBe(401);
    expect((await anon.get("/api/market/SBER/bars?tf=day")).status()).toBe(401);
    await anon.dispose();

    const player = await apiPlayer(browser, "origin");
    const body = { secid: "SBER", side: "BUY", lots: 1, clientOrderId: randomUUID() };
    const evil = await player.request.post("/api/orders", { data: body, headers: { Origin: "https://evil.ru" } });
    expect(evil.status()).toBe(403);
    const noOrigin = await player.request.post("/api/orders", { data: body, headers: { Origin: "" } });
    expect(noOrigin.status()).toBe(403);
    expect(positionOf(player.email, "SBER")).toBe(0);
    await player.context.close();
  });

  test("неверные данные — 400, цена клиента игнорируется", async ({ browser }) => {
    const player = await apiPlayer(browser, "input");
    for (const lots of [0, -5, 1.5, "3", 1_000_000_000]) {
      const res = await order(player.request, { secid: "SBER", side: "BUY", lots });
      expect(res.status(), `lots=${lots}`).toBe(400);
    }
    expect((await order(player.request, { secid: "SBER", side: "HOLD", lots: 1 })).status()).toBe(400);
    expect((await order(player.request, { secid: "SBER", side: "BUY", lots: 1, clientOrderId: "1" })).status()).toBe(400);
    expect((await order(player.request, { secid: "XXXX", side: "BUY", lots: 1 })).status()).toBe(404);

    // «Своя» цена в теле не влияет; несовпадение expectedPrice — 409 с настоящей ценой
    const res = await order(player.request, { secid: "SBER", side: "BUY", lots: 1, price: "0.01", expectedPrice: "0.01" });
    expect(res.status()).toBe(409);
    expect((await res.json()).error.details.price).toBe(String(Number(quoteOf("SBER").last)));
    await player.context.close();
  });

  test("покупка сверх баланса и продажа лишнего — 422, ничего не меняется", async ({ browser }) => {
    const player = await apiPlayer(browser, "limits");
    const before = cashOf(player.email);

    const tooMuch = await order(player.request, { secid: "LKOH", side: "BUY", lots: 1000 });
    expect(tooMuch.status()).toBe(422);
    expect((await tooMuch.json()).error.code).toBe("INSUFFICIENT_FUNDS");

    const nothing = await order(player.request, { secid: "GAZP", side: "SELL", lots: 1 });
    expect(nothing.status()).toBe(422);
    expect((await nothing.json()).error.code).toBe("INSUFFICIENT_SHARES");

    expect((await order(player.request, { secid: "SBER", side: "BUY", lots: 2 })).status()).toBe(201);
    const oversell = await order(player.request, { secid: "SBER", side: "SELL", lots: 3 });
    expect(oversell.status()).toBe(422);
    expect(positionOf(player.email, "SBER")).toBe(2);
    expect(cashOf(player.email)).not.toBe(before);
    expect(cashOf(player.email)).toBe(ledgerSumOf(player.email));
    await player.context.close();
  });

  test("двойное нажатие: один clientOrderId параллельно — одна сделка", async ({ browser }) => {
    const player = await apiPlayer(browser, "double");
    const clientOrderId = randomUUID();
    const results = await Promise.all(
      Array.from({ length: 5 }, () => order(player.request, { secid: "SBER", side: "BUY", lots: 1, clientOrderId })),
    );
    const statuses = results.map((r) => r.status()).sort();
    expect(statuses).toEqual([200, 200, 200, 200, 201]);
    expect(sql(`select count(*) from orders where "clientOrderId" = '${clientOrderId}'`)[0]).toBe("1");
    expect(positionOf(player.email, "SBER")).toBe(1);
    await player.context.close();
  });

  test("параллельные покупки: проходит ровно столько, на сколько хватает денег", async ({ browser }) => {
    const player = await apiPlayer(browser, "parallel-buy");
    const { last, lotSize } = quoteOf("LKOH");
    const cash = cashOf(player.email);
    // Заявка на ~28% капитала: хватит на 3, остальные 17 должны получить отказ
    const one = calcTrade({ price: last, lots: 1, lotSize, commissionRate: market.commissionRate, side: "BUY" });
    const lots = Math.max(1, Math.floor((Number(cash) * 0.28) / one.total.toNumber()));
    const per = calcTrade({ price: last, lots, lotSize, commissionRate: market.commissionRate, side: "BUY" }).total;
    const affordable = Math.floor(Number(cash) / per.toNumber());

    const results = await Promise.all(
      Array.from({ length: 20 }, () => order(player.request, { secid: "LKOH", side: "BUY", lots })),
    );
    const ok = results.filter((r) => r.status() === 201).length;
    const rejected = results.filter((r) => r.status() === 422).length;
    expect(ok).toBe(affordable);
    expect(rejected).toBe(20 - affordable);
    expect(positionOf(player.email, "LKOH")).toBe(affordable * lots * lotSize);
    expect(Number(cashOf(player.email))).toBeGreaterThanOrEqual(0);
    expect(cashOf(player.email)).toBe(ledgerSumOf(player.email));
    // Последующие покупки «на максимум» не превышают остаток
    expect(maxBuyLots({ cash: cashOf(player.email), price: last, lotSize, commissionRate: market.commissionRate, limit: lots })).toBeLessThan(lots);
    await player.context.close();
  });

  test("параллельные продажи: нельзя продать больше, чем есть", async ({ browser }) => {
    const player = await apiPlayer(browser, "parallel-sell");
    expect((await order(player.request, { secid: "SBER", side: "BUY", lots: 3 })).status()).toBe(201);
    const results = await Promise.all(
      Array.from({ length: 10 }, () => order(player.request, { secid: "SBER", side: "SELL", lots: 1 })),
    );
    expect(results.filter((r) => r.status() === 201)).toHaveLength(3);
    expect(results.filter((r) => r.status() === 422)).toHaveLength(7);
    expect(positionOf(player.email, "SBER")).toBe(0);
    expect(cashOf(player.email)).toBe(ledgerSumOf(player.email));
    await player.context.close();
  });
});
