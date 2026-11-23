import { expect, test } from "@playwright/test";
import { apiPlayer, order, positionOf, setMarketOpen } from "./helpers";

test.describe.serial("закрытая биржа", () => {
  test.afterAll(() => setMarketOpen(null));

  test("экран показывает «Биржа закрыта», кнопки недоступны, API отказывает", async ({ browser }) => {
    const player = await apiPlayer(browser, "closed");
    setMarketOpen(false);

    const page = await player.context.newPage();
    await page.goto("/market/SBER");
    await expect(page.getByText(/Биржа закрыта, откроется/)).toBeVisible();
    // Вместо ссылок — неактивные кнопки
    await expect(page.getByRole("link", { name: "Купить" })).toHaveCount(0);
    await expect(page.getByText("Купить", { exact: true })).toHaveAttribute("aria-disabled", "true");

    await page.goto("/market/SBER/trade?side=BUY");
    await expect(page.getByText(/Биржа закрыта/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Купить", exact: true })).toHaveCount(0);

    const res = await order(player.request, { secid: "SBER", side: "BUY", lots: 1 });
    expect(res.status()).toBe(409);
    const body = await res.json();
    expect(body.error.code).toBe("MARKET_CLOSED");
    expect(body.error.message).toMatch(/^Биржа закрыта, откроется /);
    expect(positionOf(player.email, "SBER")).toBe(0);

    // Открылась — та же заявка проходит
    setMarketOpen(true);
    const ok = await order(player.request, { secid: "SBER", side: "BUY", lots: 1 });
    expect(ok.status()).toBe(201);
    await player.context.close();
  });
});
