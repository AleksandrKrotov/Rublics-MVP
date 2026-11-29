import { expect, test } from "@playwright/test";
import { housing, levels, wardrobe } from "../../src/config/economy";
import { apiPlayer, BASE, callAction, captureAction, sql, userIdOf } from "./helpers";

// Гардероб (макеты «13.4», «13.6», «13.7»), жильё и окно переезда («15.4»).
function giveCoins(userId: string, amount: number) {
  sql(`insert into ledger_entries (id, "userId", currency, amount, "balanceAfter", source, "idempotencyKey")
       values (gen_random_uuid()::text, '${userId}', 'COIN', ${amount}, ${amount}, 'ADJUSTMENT', 'e2e_coins_${amount}');
       update wallets set coins = coins + ${amount} where "userId" = '${userId}'`);
}
const coinsOf = (id: string) => Number(sql(`select coins from wallets where "userId" = '${id}'`)[0]);

test.describe("гардероб", () => {
  test("покупка, предмет надет на персонаже, возврат; монеты списываются один раз", async ({ browser }) => {
    const player = await apiPlayer(browser, "wardrobe-buy");
    const id = userIdOf(player.email);
    giveCoins(id, 200);
    const page = await player.context.newPage();
    await page.goto("/profile");
    await page.getByRole("navigation", { name: "Разделы профиля" }).getByRole("link", { name: "Гардероб" }).click();
    await expect(page).toHaveURL(`${BASE}/profile/wardrobe`);

    // Образ по слотам: стартовые вещи
    const slots = page.getByTestId("outfit-slots");
    await expect(slots).toContainText("Худи серое");
    await expect(slots).toContainText("Джинсы тёмные");
    await expect(slots).toContainText("Кеды белые");
    await expect(page.getByTestId("wardrobe-shop")).toContainText("Кепка красная");
    await expect(page.locator("body")).not.toContainText("рубликс");

    // Покупка (13.6)
    await page.getByTestId("item-cap_red").click();
    const sheet = page.getByTestId("item-sheet");
    await expect(sheet).toContainText("Слот: Голова");
    await expect(sheet).toContainText(`Вернуть можно в течение ${wardrobe.refundMinutes} минут`);
    await sheet.getByRole("button", { name: `Купить за ${wardrobe.prices.cap_red}` }).click();
    await expect(sheet.getByTestId("item-note")).toHaveText("Куплено! Предмет уже в инвентаре.");
    expect(coinsOf(id)).toBe(200 - wardrobe.prices.cap_red);
    await sheet.getByRole("button", { name: "Готово" }).click();
    await expect(slots).toContainText("Кепка красная");
    await expect(page.getByTestId("profile-hero").getByTestId("wear-cap_red")).toBeVisible();

    // Инвентарь → возврат
    await page.getByRole("button", { name: "Инвентарь" }).click();
    await page.getByTestId("wardrobe-inventory").getByTestId("item-cap_red").click();
    await sheet.getByRole("button", { name: /^Вернуть и получить/ }).click();
    await expect(sheet).toBeHidden();
    expect(coinsOf(id)).toBe(200);
    await expect(page.getByTestId("profile-hero").getByTestId("wear-cap_red")).toHaveCount(0);

    // Параллельные покупки в обход интерфейса — списание одно
    await page.getByRole("button", { name: "Магазин" }).click();
    await page.getByTestId("item-glasses_round").click();
    const action = await captureAction(page, () => sheet.getByRole("button", { name: /^Купить за/ }).click());
    const results = await Promise.all([1, 2, 3].map(() => callAction(player.request, action, [{ action: "buy", code: "glasses_round" }])));
    for (const r of results) expect(r.status()).toBe(200);
    expect(coinsOf(id)).toBe(200 - wardrobe.prices.glasses_round);
    expect(sql(`select count(*) from ledger_entries where "userId" = '${id}' and source = 'PURCHASE'`)[0]).toBe("2");
    // Подделанный код — понятная ошибка
    expect(await (await callAction(player.request, action, [{ action: "buy", code: "<script>" }])).text()).toContain("Неверные данные");
    await player.context.close();
  });

  test("не хватает монет (13.7): закрепить цель, прогресс копилки", async ({ browser }) => {
    const player = await apiPlayer(browser, "wardrobe-goal");
    const id = userIdOf(player.email);
    giveCoins(id, 120);
    const page = await player.context.newPage();
    await page.goto("/profile/wardrobe");
    await page.getByTestId("item-sofa_loft").click();
    const sheet = page.getByTestId("item-sheet");
    const short = wardrobe.prices.sofa_loft - 120;
    await expect(sheet.getByTestId("not-enough")).toHaveText(`Не хватает ${short} монет`);
    await expect(sheet.getByRole("button", { name: /^Купить/ })).toHaveCount(0);
    await sheet.getByRole("button", { name: "Закрепить как цель" }).click();
    await expect(sheet).toBeHidden();
    const goal = page.getByTestId("wardrobe-goal");
    await expect(goal).toContainText("Диван-лофт");
    await expect(goal.getByTestId("goal-progress")).toHaveText(`120 / ${wardrobe.prices.sofa_loft}`);
    await expect(goal).toContainText(`осталось ${short}`);
    await expect(goal.getByRole("link", { name: "К обучению, чтобы заработать" })).toHaveAttribute("href", "/learn");
    expect(coinsOf(id)).toBe(120);
    await player.context.close();
  });

  test("надеть и снять предмет", async ({ browser }) => {
    const player = await apiPlayer(browser, "wardrobe-wear");
    const id = userIdOf(player.email);
    giveCoins(id, 200);
    const page = await player.context.newPage();
    await page.goto("/profile/wardrobe");
    await page.getByTestId("item-hoodie_violet").click();
    const sheet = page.getByTestId("item-sheet");
    await sheet.getByRole("button", { name: /^Купить за/ }).click();
    await sheet.getByRole("button", { name: "Готово" }).click();
    const slots = page.getByTestId("outfit-slots");
    await expect(slots).toContainText("Худи «Фиолетовое»");
    await slots.getByTestId("slot-Верх").click();
    await sheet.getByRole("button", { name: "Снять" }).click();
    await sheet.getByRole("button", { name: "Закрыть", exact: true }).last().click();
    await expect(slots).toContainText("Худи серое");
    await page.getByRole("button", { name: "Инвентарь" }).click();
    await page.getByTestId("wardrobe-inventory").getByTestId("item-hoodie_violet").click();
    await sheet.getByRole("button", { name: "Надеть" }).click();
    await sheet.getByRole("button", { name: "Закрыть", exact: true }).last().click();
    await expect(slots).toContainText("Худи «Фиолетовое»");
    expect(sql(`select equipped from user_items where "userId" = '${id}' and "itemCode" = 'hoodie_violet'`)[0]).toBe("t");
    await player.context.close();
  });

  test("переезд по уровню: окно «Новое жильё» один раз, жильё в шапке профиля", async ({ browser }) => {
    const player = await apiPlayer(browser, "wardrobe-move", { housingMove: true });
    const id = userIdOf(player.email);
    const next = housing.stages[1];
    const page = await player.context.newPage();
    await page.goto("/profile");
    await expect(page.getByTestId("profile-home")).toHaveText(housing.stages[0].name);
    await expect(page.getByTestId("housing-move")).toHaveCount(0);

    sql(`update wallets set level = ${next.minLevel}, xp = ${levels.thresholds[next.minLevel - 1]} where "userId" = '${id}'`);
    await page.goto("/");
    const dialog = page.getByTestId("housing-move");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId("move-from")).toHaveText(housing.stages[0].name);
    await expect(dialog.getByTestId("move-to")).toHaveText(next.name);
    await expect(dialog).toContainText(levels.titles[next.minLevel - 1]);
    await expect(dialog).not.toContainText("фонды");
    await dialog.getByRole("button", { name: "Посмотреть дом" }).click();
    await expect(page).toHaveURL(`${BASE}/profile`);
    await expect(page.getByTestId("profile-home")).toHaveText(next.name);
    await page.reload();
    await expect(page.getByTestId("profile-home")).toHaveText(next.name);
    await expect(page.getByTestId("housing-move")).toHaveCount(0);
    // API окна — только своё, без входа — 401
    const anon = await browser.newContext({ baseURL: BASE });
    expect((await anon.request.get("/api/housing/move")).status()).toBe(401);
    await anon.close();
    await player.context.close();
  });
});
