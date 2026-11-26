import { expect, test } from "@playwright/test";
import { apiPlayer, cashOf, ledgerSumOf, order, positionOf, quoteOf, reservedOf, setMarketOpen } from "./helpers";

test.describe.serial("закрытая биржа", () => {
  test.afterAll(() => setMarketOpen(null));

  test("рыночная недоступна, отложенную заявку можно выставить и удалить", async ({ browser }) => {
    const player = await apiPlayer(browser, "closed");
    setMarketOpen(false);

    const page = await player.context.newPage();
    await page.goto("/market/SBER");
    await expect(page.getByText(/Биржа закрыта, откроется/)).toBeVisible();

    // Форма открыта, но только для отложенных заявок
    await page.getByRole("link", { name: "Купить" }).click();
    await expect(page).toHaveURL(/\/market\/SBER\/trade\?side=BUY/);
    await expect(page.getByText("Биржа сейчас закрыта.")).toBeVisible();
    await expect(page.getByText(/Заявка исполнится после открытия торгов\. Торги откроются .+, в \d{2}:\d{2}\./)).toBeVisible();
    await expect(page.getByRole("radio", { name: "Рыночная" })).toHaveCount(0);
    await expect(page.getByRole("radio", { name: "Лимитная" })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByText("Заявка исполнится по рыночной цене в момент срабатывания, она может отличаться от указанной.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Купить", exact: true })).toHaveCount(0);

    // Рыночная через API — отказ
    const res = await order(player.request, { secid: "SBER", side: "BUY", lots: 1 });
    expect(res.status()).toBe(409);
    const body = await res.json();
    expect(body.error.code).toBe("MARKET_CLOSED");
    expect(body.error.message).toMatch(/^Биржа закрыта, откроется /);
    expect(positionOf(player.email, "SBER")).toBe(0);

    // Лимитная ниже рынка — выставляется в интерфейсе, рублики уходят в резерв
    const level = (Number(quoteOf("SBER").last) * 0.9).toFixed(2);
    await page.getByLabel(/Цена за акцию/).fill(level.replace(".", ","));
    await page.getByRole("button", { name: "Выставить заявку" }).click();
    await page.getByRole("button", { name: "Подтвердить" }).click();
    await expect(page.getByText("Заявка выставлена")).toBeVisible();
    expect(Number(reservedOf(player.email))).toBeGreaterThan(0);
    expect(cashOf(player.email)).toBe(ledgerSumOf(player.email));

    // Удалить можно и при закрытой бирже. Исполнение после открытия — tests/integration/orders-db.test.ts
    // (worker в Docker живёт по настоящему расписанию, тестовый переключатель видит только app).
    await page.goto("/market/operations/orders");
    const card = page.getByRole("article", { name: /Заявка Сбербанк/ });
    await card.getByRole("button", { name: "Удалить" }).click();
    await page.getByRole("dialog", { name: "Подтверждение удаления" }).getByRole("button", { name: "Удалить заявку" }).click();
    await expect(page.getByText("Нет активных заявок")).toBeVisible();
    expect(reservedOf(player.email)).toBe("0.00");

    // Открылась — рыночная проходит
    setMarketOpen(true);
    const ok = await order(player.request, { secid: "SBER", side: "BUY", lots: 1 });
    expect(ok.status()).toBe(201);
    await player.context.close();
  });
});
