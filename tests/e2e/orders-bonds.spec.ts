import { expect, test } from "@playwright/test";
import { apiPlayer, BASE, cashOf, ledgerSumOf, order, quoteOf, randomUUID, reservedOf, setMarketOpen, sql, userIdOf } from "./helpers";

const BOND = "SU26238RMFS4";

/** Цена ниже текущей на 10% — лимитная покупка не исполнится сразу. */
function belowMarket(secid: string) {
  return (Number(quoteOf(secid).last) * 0.9).toFixed(2);
}

test.describe.serial("отложенные заявки и выплаты по облигациям", () => {
  test.beforeAll(() => setMarketOpen(true));
  test.afterAll(() => setMarketOpen(null));

  test("выставить лимитную заявку, увидеть резерв, удалить — рублики вернулись", async ({ browser }) => {
    const player = await apiPlayer(browser, "orders");
    const page = await player.context.newPage();
    const level = belowMarket("SBER");

    await page.goto("/market/SBER/trade?side=BUY");
    await page.getByRole("radio", { name: "Лимитная" }).click();
    await page.getByLabel(/Цена за акцию/).fill(level.replace(".", ","));
    await expect(page.getByText("Отложится в заявку")).toBeVisible();
    await page.getByRole("button", { name: "Выставить заявку" }).click();
    await page.getByRole("button", { name: "Подтвердить" }).click();
    await expect(page.getByText("Заявка выставлена")).toBeVisible();

    // Резерв: свободные уменьшились на столько же, сколько «в заявках»; журнал сходится с кэшем
    const reserved = Number(reservedOf(player.email));
    expect(reserved).toBeGreaterThan(0);
    expect(Number(cashOf(player.email))).toBeCloseTo(100_000 - reserved, 2);
    expect(cashOf(player.email)).toBe(ledgerSumOf(player.email));

    // Портфель: стоимость не изменилась, «В заявках» — отдельной строкой
    await page.goto("/market");
    await expect(page.getByText("В заявках")).toBeVisible();

    await page.goto("/market/operations/orders");
    await expect(page.getByRole("heading", { name: "Лимитные" })).toBeVisible();
    const card = page.getByRole("article", { name: /Заявка Сбербанк/ });
    await expect(card).toContainText("Покупка · до конца дня");
    await card.getByRole("button", { name: "Удалить" }).click();
    const dialog = page.getByRole("dialog", { name: "Подтверждение удаления" });
    await expect(dialog).toContainText("Удалить заявку?");
    await dialog.getByRole("button", { name: "Удалить заявку" }).click();
    await expect(page.getByText("Нет активных заявок")).toBeVisible();

    expect(reservedOf(player.email)).toBe("0.00");
    expect(cashOf(player.email)).toBe("100000.00");
    expect(cashOf(player.email)).toBe(ledgerSumOf(player.email));

    await page.goto("/market/operations");
    await expect(page.getByText(/Заявка удалена · Сбербанк/)).toBeVisible();
    await player.context.close();
  });

  test("API заявок: 401 без входа, 403 без согласия, 422/400 на мусор, чужую заявку не удалить, повтор удаления безопасен", async ({
    browser,
    request,
  }) => {
    const anon = await request.post(`${BASE}/api/orders`, {
      headers: { Origin: BASE },
      data: { secid: "SBER", side: "BUY", type: "LIMIT", lots: 1, price: "100", clientOrderId: randomUUID() },
    });
    expect(anon.status()).toBe(401);
    expect((await request.delete(`${BASE}/api/orders/abc`, { headers: { Origin: BASE } })).status()).toBe(401);

    const noConsent = await apiPlayer(browser, "orders-consent", { consent: false });
    expect((await order(noConsent.request, { secid: "SBER", side: "BUY", type: "LIMIT", lots: 1, price: "100" })).status()).toBe(403);
    await noConsent.context.close();

    const a = await apiPlayer(browser, "orders-a");
    const b = await apiPlayer(browser, "orders-b");
    const bad = await order(a.request, { secid: "SBER", side: "BUY", type: "STOP_LOSS", lots: 1, price: "100" });
    expect(bad.status()).toBe(422); // стоп-лосс — только продажа
    expect((await order(a.request, { secid: "SBER", side: "BUY", type: "LIMIT", lots: 1, price: "-5" })).status()).toBe(400);
    const far = await order(a.request, { secid: "SBER", side: "BUY", type: "LIMIT", lots: 1, price: "1" });
    expect(far.status()).toBe(422);
    expect((await far.json()).error.code).toBe("BAD_PRICE");

    const placed = await order(a.request, { secid: "SBER", side: "BUY", type: "LIMIT", lots: 1, price: belowMarket("SBER") });
    expect(placed.status()).toBe(201);
    const { orderId } = await placed.json();
    expect((await b.request.delete(`/api/orders/${orderId}`)).status()).toBe(404);
    // Чужой запрос ничего не изменил: заявка активна, резерв на месте
    expect(sql(`select status from orders where id = '${orderId}'`)[0]).toBe("NEW");
    expect(Number(reservedOf(a.email))).toBeGreaterThan(0);
    const [d1, d2] = await Promise.all([a.request.delete(`/api/orders/${orderId}`), a.request.delete(`/api/orders/${orderId}`)]);
    expect([d1.status(), d2.status()]).toEqual([200, 200]);
    expect([(await d1.json()).changed, (await d2.json()).changed].sort()).toEqual([false, true]);
    expect(cashOf(a.email)).toBe("100000.00");
    expect(sql(`select count(*) from ledger_entries where "refId" = '${orderId}' and source = 'ORDER_RELEASE'`)[0]).toBe("1");
    await a.context.close();
    await b.context.close();
  });

  test("купон по облигации начисляется worker'ом и виден в «Событиях»", async ({ browser }) => {
    test.setTimeout(180_000);
    const player = await apiPlayer(browser, "coupon");
    const uid = userIdOf(player.email);
    sql(`insert into asset_class_unlocks ("userId", "assetClass") values ('${uid}', 'BOND') on conflict do nothing`);
    expect(Number(quoteOf(BOND).last)).toBeGreaterThan(0);

    const buy = await order(player.request, { secid: BOND, side: "BUY", lots: 2 });
    expect(buy.status()).toBe(201);
    const bought = await buy.json();
    expect(Number(bought.accrued)).toBeGreaterThanOrEqual(0); // НКД платит покупатель

    // Выплата: фиксация сегодня (МСК), день выплаты наступил. Секунды — чтобы не пересечься с прошлыми прогонами.
    const offset = Math.floor(Math.random() * 80_000);
    sql(
      `insert into instrument_payouts (id, "instrumentId", type, "recordDate", "payDate", "amountPerUnit")
       select 'e2e-${randomUUID()}', id, 'COUPON',
         date_trunc('day', now() at time zone 'Europe/Moscow') - interval '3 hours' + interval '${offset} seconds',
         (now() at time zone 'UTC') - interval '1 minute', 12.34
       from instruments where secid = '${BOND}'`,
    );

    // Worker проверяет выплаты раз в минуту
    await expect
      .poll(() => sql(`select coalesce(sum(amount), 0) from ledger_entries where "userId" = '${uid}' and source = 'PAYOUT'`)[0], {
        timeout: 150_000,
        intervals: [5_000],
      })
      .toBe("24.68");
    expect(cashOf(player.email)).toBe(ledgerSumOf(player.email));

    const page = await player.context.newPage();
    await page.goto("/market/operations");
    await expect(page.getByText(/Выплата купона · ОФЗ 26238/)).toBeVisible();
    await expect(page.getByText("+24,68 ₽").first()).toBeVisible();

    await page.goto(`/market/${BOND}/events`);
    await expect(page.getByText("Выплата купона")).toBeVisible();
    await page.goto(`/market/${BOND}/coupons`);
    await expect(page.getByText("Тебе выплачено")).toBeVisible();
    await expect(page.getByRole("link", { name: "Купоны" })).toHaveAttribute("aria-current", "page");
    await player.context.close();
  });
});
