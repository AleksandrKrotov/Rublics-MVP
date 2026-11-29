import { expect, test } from "@playwright/test";
import { coins, market } from "../../src/config/economy";
import { formatInt } from "../../src/lib/format";
import { cashOf, ledgerSumOf, loginViaUi, nickSuffix, positionOf, setMarketOpen, sql, uniqueEmail, userIdOf } from "./helpers";
import { answerSurvey, EXPLORER_INTERMEDIATE } from "./survey-helpers";

// Полный путь нового игрока и повторный вход — одним последовательным сценарием.
test.describe.serial("новый игрок", () => {
  const email = uniqueEmail("journey");

  test.afterAll(() => setMarketOpen(null));

  test("слайды → вход по коду → /welcome → опрос → результат → персонаж и ник → Главная → покупка → продажа", async ({ page }) => {
    // ── Глубокая ссылка без входа — сразу на вход с ?next= ──
    await page.goto("/market");
    await expect(page).toHaveURL(/\/login\?next=%2Fmarket/);

    // ── Главная без входа — слайды «00»–«00.3», последний ведёт на вход ──
    await page.goto("/");
    await expect(page).toHaveURL(/\/start$/);
    await expect(page.getByText("Сервис для подростков от 14 лет")).toBeVisible();
    await expect(page.getByTestId("start-slides")).toHaveAttribute("data-ready", "true");
    await page.getByRole("button", { name: "Начать" }).click();
    await expect(page.getByRole("heading", { name: "Учись интересно" })).toBeVisible();
    await page.getByRole("button", { name: "Продолжить" }).click();
    await expect(page.getByRole("heading", { name: "Настоящая биржа" })).toBeVisible();
    await expect(page.getByTestId("slide-start-capital")).toHaveText(formatInt(market.startCapital));
    await page.getByRole("button", { name: "Продолжить" }).click();
    await expect(page.getByRole("heading", { name: "Многопользовательский режим" })).toBeVisible();
    await page.getByRole("button", { name: "Продолжить" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("checkbox")).toHaveCount(2);
    await loginViaUi(page, email, { goto: false });

    // ── Новый игрок → возраст (согласие с документами уже дано на входе) ──
    await expect(page).toHaveURL(/\/welcome/);
    await expect(page.getByRole("heading", { name: "Добро пожаловать!" })).toBeVisible();
    await expect(page.getByRole("checkbox")).toHaveCount(1);
    const continueBtn = page.getByRole("button", { name: "Продолжить" });
    await expect(continueBtn).toBeDisabled();
    await page.getByText("Мне есть 14 лет").click();
    await continueBtn.click();

    // ── Опрос: 7 вопросов, ответы из макета «0.2.1» → Исследователь, Средний ──
    await expect(page).toHaveURL(/\/survey/);
    await answerSurvey(page, EXPLORER_INTERMEDIATE);
    await expect(page).toHaveURL(/\/survey\/result/);
    await expect(page.getByTestId("survey-style")).toContainText("Исследователь");
    await expect(page.getByTestId("survey-level")).toContainText("Средний");
    expect(sql(`select "surveyStyle" || ' ' || "knowledgeLevel" from profiles where "userId" = '${userIdOf(email)}'`)[0]).toBe(
      "EXPLORER INTERMEDIATE",
    );
    await page.getByRole("link", { name: "Начать" }).click();

    // ── Персонаж: образ → свой ник → +монеты ──
    await expect(page).toHaveURL(/\/character/);
    await expect(page.getByRole("heading", { name: "Собери своего персонажа" })).toBeVisible();
    await page.getByRole("radio", { name: "Рыжие волосы" }).click();
    await page.getByRole("button", { name: "Дальше" }).click();
    await page.getByRole("button", { name: "Хочу свой ник" }).click();
    const chosen = `Лис_${nickSuffix()}`;
    await page.getByLabel("Твой ник").fill(chosen);
    await expect(page.getByText("Подходит")).toBeVisible();
    await page.getByRole("button", { name: "Готово" }).click();
    await expect(page.getByRole("heading", { name: `Привет, ${chosen}!` })).toBeVisible();
    await expect(page.getByTestId("character-coins")).toContainText(`+${coins.characterCreated}`);
    await page.getByRole("link", { name: "На главную" }).click();
    await expect(page.getByRole("heading", { name: "Главная" })).toBeVisible();

    // ── Ник из экрана персонажа — в профиле ──
    await page.goto("/profile");
    await expect(page.getByTestId("profile-nickname")).toHaveText(chosen);

    // ── Покупка 2 лотов SBER (биржа открыта) ──
    setMarketOpen(true);
    await page.goto("/market/SBER");
    await page.getByRole("link", { name: "Купить" }).click();
    await page.getByRole("button", { name: "Больше" }).click();
    await page.getByRole("button", { name: "Купить", exact: true }).click();
    await page.getByRole("button", { name: "Подтвердить" }).click();
    await expect(page.getByText("Покупка совершена!")).toBeVisible();
    expect(positionOf(email, "SBER")).toBe(2);

    // ── Продажа 1 лота ──
    await page.goto("/market/SBER/trade?side=SELL");
    await page.getByRole("button", { name: "Продать", exact: true }).click();
    await page.getByRole("button", { name: "Подтвердить" }).click();
    await expect(page.getByText("Продажа совершена!")).toBeVisible();
    expect(positionOf(email, "SBER")).toBe(1);

    // ── Портфель и операции ──
    await page.goto("/market");
    await expect(page.getByRole("link", { name: /Сбербанк/ })).toBeVisible();
    await expect(page.getByText("SBER · 1 шт")).toBeVisible();
    await page.getByRole("link", { name: "Операции" }).click();
    await expect(page.getByText("Покупка · Сбербанк")).toBeVisible();
    await expect(page.getByText("Продажа · Сбербанк")).toBeVisible();
    await expect(page.getByText("Стартовый капитал")).toBeVisible();

    // Кэш сходится с журналом до копейки
    expect(cashOf(email)).toBe(ledgerSumOf(email));
  });

  test("повторный вход — сразу на Главную, без слайдов, /welcome и опроса", async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await loginViaUi(page, email);
    await expect(page.getByRole("heading", { name: "Главная" })).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
    await context.close();
  });
});
