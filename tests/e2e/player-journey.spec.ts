import { expect, test } from "@playwright/test";
import { coins } from "../../src/config/economy";
import { cashOf, ledgerSumOf, loginViaUi, nickSuffix, positionOf, setMarketOpen, uniqueEmail } from "./helpers";

// Полный путь нового игрока и повторный вход — одним последовательным сценарием.
test.describe.serial("новый игрок", () => {
  const email = uniqueEmail("journey");

  test.afterAll(() => setMarketOpen(null));

  test("вход по коду → /welcome → персонаж и ник → тест → покупка → продажа → портфель и операции", async ({ page }) => {
    // ── Вход: почта, две обязательные галочки и код ──
    await page.goto("/market");
    await expect(page).toHaveURL(/\/login\?next=%2Fmarket/);
    await expect(page.getByRole("checkbox")).toHaveCount(2);
    await loginViaUi(page, email);

    // ── Новый игрок → возраст (согласие с документами уже дано на входе) ──
    await expect(page).toHaveURL(/\/welcome/);
    await expect(page.getByRole("heading", { name: "Добро пожаловать!" })).toBeVisible();
    await expect(page.getByRole("checkbox")).toHaveCount(1);
    const continueBtn = page.getByRole("button", { name: "Продолжить" });
    await expect(continueBtn).toBeDisabled();
    await page.getByText("Мне есть 14 лет").click();
    await continueBtn.click();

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
    await page.getByRole("link", { name: "Дальше" }).click();

    // ── Тест: 7 вопросов, необязательные пропускаем ──
    await expect(page).toHaveURL(/\/onboarding/);
    const answers: (string | null)[] = [
      null, // 1 — пропустить
      "Пробовал(а) биржевой симулятор или учебные сделки",
      "Понимаю базовые слова и идеи",
      "Сначала разобраться, почему это произошло",
      null, // 5 — пропустить
      "Составлял(а) виртуальный портфель",
      "С выбора компании и самостоятельной пробы",
    ];
    for (const [i, answer] of answers.entries()) {
      await expect(page.getByText(`Вопрос ${i + 1} из 7`)).toBeVisible();
      if (answer === null) {
        await page.getByRole("button", { name: "Пропустить" }).click();
      } else {
        await page.getByRole("radio", { name: answer }).click();
        await page.getByRole("button", { name: "Продолжить" }).click();
      }
    }
    // Ожидаемый результат: «Быстрый старт» (q7 весит 2 против q4) и «Средний»
    await expect(page.getByText("Быстрый старт").first()).toBeVisible();
    await expect(page.getByText("Ты уже кое-что знаешь об инвестициях")).toBeVisible();
    await page.getByRole("button", { name: "Начать" }).click();
    // loginViaUi открывает /login без ссылки — после теста Главная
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

  test("повторный вход — сразу на Главную, без /welcome и теста", async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await loginViaUi(page, email);
    await expect(page.getByRole("heading", { name: "Главная" })).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
    await context.close();
  });
});
