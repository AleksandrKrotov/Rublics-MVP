import { expect, test } from "@playwright/test";
import { demo } from "../../src/config/economy";

// Демо-стенд: заход без сессии → готовый демо-игрок «середина пути» → портфель → покупка.
test("демо: вход без регистрации, данные середины пути, покупка", async ({ page }) => {
  // ── Заход без сессии: сразу Главная демо-игрока, без слайдов и почты ──
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Главная" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("demo-banner")).toContainText(`Демо-версия · данные удаляются через ${demo.playerTtlHours} часа`);
  await expect(page.getByRole("button", { name: "Начать заново" })).toBeVisible();
  // Конец 3-го уровня (до 4-го — чуть-чуть) и серия; рейтинга (с 5-го уровня) в меню нет
  await expect(page.getByText(/ур\. 3$/)).toBeVisible();
  await expect(page.getByTestId("streak-count")).not.toHaveText("0");
  await expect(page.getByRole("navigation", { name: "Основная навигация" })).not.toContainText("Рейтинг");

  // ── Портфель: акции разных отраслей, ОФЗ и свободные рублики ──
  await page.goto("/market");
  await expect(page.getByText("Свободные рублики")).toBeVisible();
  await expect(page.getByRole("link", { name: /Сбербанк/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /ОФЗ/ }).first()).toBeVisible();
  await page.getByRole("link", { name: "Операции" }).click();
  await expect(page.getByText("Покупка · Сбербанк")).toBeVisible();
  await expect(page.getByText("Стартовый капитал")).toBeVisible();

  // ── Покупка: как в проде — во время торгов исполняется, вне торгов «биржа закрыта» ──
  await page.goto("/market/LKOH");
  const closed = page.getByText(/Биржа закрыта, откроется/);
  const buy = page.getByRole("link", { name: "Купить" });
  await expect(buy.or(closed).first()).toBeVisible();
  if (await closed.isVisible()) {
    await expect(closed).toBeVisible();
    return;
  }
  await buy.click();
  await page.getByRole("button", { name: "Купить", exact: true }).click();
  await page.getByRole("button", { name: "Подтвердить" }).click();
  await expect(page.getByText("Покупка совершена!")).toBeVisible();
});
