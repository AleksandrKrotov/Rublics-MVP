import { expect, test, type Browser } from "@playwright/test";
import { apiPlayer, BASE, checkLoginConsent, loginCode, loginViaUi, sql, userIdOf } from "./helpers";

// Стартовая страница — Главная; дорожка «Тропа»: плашка шага открывается только по нажатию.

/** Игрок, который входит через экран входа в новом контексте (как с телефона). */
async function uiLogin(browser: Browser, tag: string, opts: { consent?: boolean; onboarding?: boolean } = {}) {
  const player = await apiPlayer(browser, tag, opts);
  await player.context.close();
  const context = await browser.newContext({ ...test.info().project.use, baseURL: BASE });
  const page = await context.newPage();
  await loginViaUi(page, player.email);
  return { context, page, email: player.email };
}

test.describe("стартовая страница", () => {
  test("после входа — Главная, в меню активна «Главная»; /login с сессией — на Главную", async ({ browser }) => {
    const { context, page } = await uiLogin(browser, "start-ready");
    await expect(page).toHaveURL(`${BASE}/`);
    await expect(page.getByRole("heading", { name: "Главная" })).toBeVisible();
    const nav = page.getByRole("navigation", { name: "Основная навигация" });
    await expect(nav.getByRole("link", { name: "Главная" })).toHaveAttribute("aria-current", "page");
    await page.goto("/login");
    await expect(page).toHaveURL(`${BASE}/`);
    await context.close();
  });

  test("старый игрок без отметок: вход с тремя галочками — сразу Главная, без /welcome", async ({ browser }) => {
    // Опрос и персонаж есть, возраст и согласие не записаны (до галочки 14+ на входе)
    const { context, page } = await uiLogin(browser, "start-welcome", { consent: false });
    await expect(page).toHaveURL(`${BASE}/`);
    await expect(page.getByRole("heading", { name: "Главная" })).toBeVisible();
    await context.close();
  });

  test("старый игрок с сессией, но без отметки 14+: /welcome спрашивает только возраст — и не зацикливается", async ({ browser }) => {
    const player = await apiPlayer(browser, "start-old-age");
    sql(`update profiles set "ageConfirmedAt" = null where "userId" = '${userIdOf(player.email)}'`);
    const page = await player.context.newPage();
    await page.goto("/");
    await expect(page).toHaveURL(/\/welcome$/);
    await expect(page.getByRole("checkbox")).toHaveCount(1);
    await page.getByRole("checkbox", { name: "Мне исполнилось 14 лет" }).click();
    await page.getByRole("button", { name: "Продолжить" }).click();
    await expect(page).toHaveURL(`${BASE}/`);
    await expect(page.getByRole("heading", { name: "Главная" })).toBeVisible();
    // Повторно /welcome не держит: сразу на Главную
    await page.goto("/welcome");
    await expect(page).toHaveURL(`${BASE}/`);
    await player.context.close();
  });

  test("ссылка, открытая до входа, — после входа игрок на ней", async ({ browser }) => {
    const player = await apiPlayer(browser, "start-next", { consent: false });
    await player.context.close();
    const context = await browser.newContext({ ...test.info().project.use, baseURL: BASE });
    const page = await context.newPage();
    await page.goto("/learn");
    await expect(page).toHaveURL(/\/login\?next=%2Flearn$/);
    await page.getByLabel("Электронная почта").fill(player.email);
    await checkLoginConsent(page);
    await page.getByRole("button", { name: "Получить код" }).click();
    await expect(page.getByText("Введи код из письма")).toBeVisible();
    await page.getByRole("textbox", { name: "Код из письма" }).fill(await loginCode(player.email));
    await expect(page).toHaveURL(`${BASE}/learn`);
    await expect(page.getByRole("heading", { name: "Обучение", level: 1 })).toBeVisible();
    await context.close();
  });
});

test.describe("дорожка: плашки шагов", () => {
  test("плашка открывается по нажатию и закрывается повторным нажатием или вне неё", async ({ browser }) => {
    const p = await apiPlayer(browser, "trail-cards");
    // Первый урок пройден → текущий — второй, дальше — закрытые
    const uid = userIdOf(p.email);
    sql(`insert into lesson_progress ("userId", "lessonId", "readAt", attempts, "bestScore", "passedAt")
         select '${uid}', id, now(), 1, 5, now() from lessons where slug = 'money-and-inflation'`);
    const page = await p.context.newPage();
    await page.goto("/learn");
    const card = page.getByTestId("trail-card");

    // При заходе ни одна плашка не открыта
    await expect(page.getByTestId("current-step")).toBeVisible();
    await expect(card).toHaveCount(0);

    // Пройденный: результат и «Повторить»; повторное нажатие закрывает
    const passed = page.getByTestId("trail-money-and-inflation").getByRole("button");
    await passed.click();
    await expect(passed).toHaveAttribute("aria-expanded", "true");
    await expect(card).toHaveAttribute("data-state", "passed");
    await expect(card.getByRole("link", { name: "Повторить" })).toHaveAttribute("href", /money-and-inflation/);
    await passed.click();
    await expect(card).toHaveCount(0);

    // Текущий: «Начать»; нажатие вне плашки закрывает
    await page.getByTestId("current-step").click();
    await expect(card).toHaveAttribute("data-state", "open");
    await expect(card.getByRole("link", { name: "Начать" })).toHaveAttribute("href", /why-invest/);
    await page.getByRole("heading", { name: "Обучение", level: 1 }).click();
    await expect(card).toHaveCount(0);

    // Будущий: серая плашка без кнопки; нажатие на другой шаг переключает плашку
    await page.getByTestId("current-step").click();
    await page.getByTestId("trail-first-10000").getByRole("button").click();
    await expect(card).toHaveCount(1);
    await expect(card).toHaveAttribute("data-state", "locked");
    await expect(card).toContainText("Откроется после предыдущего шага");
    await expect(card).toContainText("XP");
    await expect(card.getByRole("link")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(card).toHaveCount(0);
    await p.context.close();
  });
});
