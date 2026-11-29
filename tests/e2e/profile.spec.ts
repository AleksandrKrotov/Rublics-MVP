import { expect, test, type Page } from "@playwright/test";
import { portfolioStrength } from "../../src/config/economy";
import { apiPlayer, BASE, order, setMarketOpen, sql } from "./helpers";

const nav = (page: Page) => page.getByRole("navigation", { name: "Основная навигация" });

// Профиль (макеты «13», «13.2», «13.3», «15.5»), нижнее меню и рамка телефона на компьютере (макет «19»).
test.describe.serial("профиль", () => {
  test.afterAll(() => setMarketOpen(null));

  test("новый игрок: шапка, вкладки, подсказки вместо пустых блоков; в меню — Профиль, Рейтинг «Скоро»", async ({ browser }) => {
    const player = await apiPlayer(browser, "profile-new");
    const page = await player.context.newPage();
    await page.goto("/");
    await nav(page).getByRole("link", { name: "Профиль" }).click();
    await expect(page).toHaveURL(`${BASE}/profile`);
    await expect(nav(page).getByRole("link", { name: "Профиль" })).toHaveAttribute("aria-current", "page");
    await expect(nav(page).getByRole("link", { name: /Рейтинг/ })).toHaveAccessibleName("Рейтинг — скоро");
    await expect(nav(page).getByTestId("nav-soon")).toHaveText("Скоро");

    await expect(page.getByTestId("profile-nickname")).toHaveText(/^Игрок_\d+$/);
    await expect(page.getByTestId("profile-level")).toHaveText("Уровень 1");
    await expect(page.getByText("до уровня 2 нужно ещё", { exact: false })).toBeVisible();
    await expect(page.getByText(/^С нами с \d\d\.\d\d\.\d{4}$/)).toBeVisible();
    // Вкладки, жильё нового игрока — комната
    const tabs = page.getByRole("navigation", { name: "Разделы профиля" });
    await expect(tabs.getByRole("link")).toHaveText(["Обзор", "Достижения", "Портфель", "Обучение", "Гардероб"]);
    await expect(page.getByTestId("profile-home")).toHaveText("Комната");
    // Монеты — число в шапке, витрина пустая
    await expect(page.getByTestId("coin-balance").filter({ visible: true })).toHaveText("0");
    await expect(page.getByTestId("profile-showcase")).toContainText("0 из 3 слотов");
    // Подсказки нового игрока
    await expect(page.getByTestId("profile-start").getByText("Пройди первый урок")).toBeVisible();
    await expect(page.getByTestId("profile-start").getByText("Сделай первую покупку")).toBeVisible();
    await expect(page.getByTestId("profile-strength")).toContainText("Купи первые бумаги");
    await expect(page.getByTestId("profile-events")).toContainText("Здесь появятся");
    await expect(page.getByTestId("profile-stats")).toContainText("рекорд серии");
    // Никаких «рубликсов» и чисел монет
    await expect(page.locator("body")).not.toContainText("рубликс");

    await page.getByRole("link", { name: "Обучение", exact: true }).first().click();
    await expect(page).toHaveURL(`${BASE}/profile/learning`);
    await expect(page.getByTestId("profile-path")).toContainText("Деньги и инвестиции");
    await expect(page.getByTestId("profile-tests")).toContainText("Тестов пока не было");
    await expect(page.getByTestId("profile-learning-current")).toContainText("Пройдено 0 из");

    await page.goto("/profile/portfolio");
    await expect(page.getByTestId("profile-dynamics")).toContainText("за всё время");
    await expect(page.getByTestId("profile-structure")).toContainText("Пока все рублики свободны");
    await player.context.close();
  });

  test("после покупки: прочность, структура и позиции, события", async ({ browser }) => {
    setMarketOpen(true);
    const player = await apiPlayer(browser, "profile-trader");
    expect((await order(player.request, { secid: "SBER", side: "BUY", lots: 2 })).status()).toBe(201);
    const page = await player.context.newPage();

    await page.goto("/profile");
    await expect(page.getByTestId("profile-strength").getByRole("img")).toHaveAccessibleName(`Прочность портфеля: 1 из ${portfolioStrength.maxStars}`);
    await expect(page.getByTestId("profile-strength")).toContainText("одном направлении");
    await expect(page.getByTestId("profile-events")).toContainText("Покупка: Сбербанк");
    await expect(page.getByTestId("profile-start")).not.toContainText("Сделай первую покупку");

    await page.goto("/profile/portfolio");
    await expect(page.getByTestId("profile-structure")).toContainText("Финансовый сектор");
    await expect(page.getByTestId("profile-structure")).toContainText("100%");
    await expect(page.getByTestId("profile-strength")).toContainText("Всё в одном направлении");
    await expect(page.getByText("SBER · 2 шт")).toBeVisible();
    await page.getByRole("button", { name: "Месяц" }).click();
    await expect(page.getByTestId("profile-dynamics")).toContainText("за месяц");
    await player.context.close();
  });

  test("вкладки профиля — только для вошедшего игрока, прошедшего тест", async ({ browser }) => {
    const anon = await browser.newContext({ baseURL: BASE });
    const res = await anon.request.get("/profile/portfolio", { maxRedirects: 0 });
    expect(res.status()).toBeGreaterThanOrEqual(300);
    expect(res.headers().location).toContain("/login");
    await anon.close();

    const player = await apiPlayer(browser, "profile-noonb", { onboarding: false });
    const page = await player.context.newPage();
    await page.goto("/profile/learning");
    await expect(page).toHaveURL(/\/onboarding/);
    await player.context.close();
  });
});

test.describe("рамка телефона на компьютере", () => {
  test("1920×1080: приложение в рамке по центру, меню и сторис внутри экрана; на телефоне рамки нет", async ({ browser, browserName }) => {
    const player = await apiPlayer(browser, "desktop-frame");
    // На телефоне обёртки рамки не создают блоков
    const phone = await player.context.newPage();
    await phone.goto("/profile");
    await expect(phone.getByTestId("profile-nickname")).toBeVisible();
    expect(await phone.getByTestId("device-stage").evaluate((el) => getComputedStyle(el).display)).toBe("contents");
    expect(await phone.getByTestId("device-screen").evaluate((el) => getComputedStyle(el).display)).toBe("contents");
    await expect(phone.locator(".device-island")).toBeHidden();

    const desktop = await browser.newContext({
      baseURL: BASE,
      viewport: { width: 1920, height: 1080 },
      storageState: await player.context.storageState(),
    });
    const page = await desktop.newPage();
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Главная" })).toBeVisible();
    const screen = (await page.getByTestId("device-screen").boundingBox())!;
    expect(screen.width).toBe(393);
    expect(Math.abs(screen.x + screen.width / 2 - 960)).toBeLessThanOrEqual(1);
    expect(screen.height).toBeLessThanOrEqual(1080);
    await expect(page.locator(".device-island")).toBeVisible();
    // Фон вокруг — тёмный, как в макете
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(18, 14, 26)");

    const inside = async (testIdOrLocator: ReturnType<Page["locator"]>) => {
      const b = (await testIdOrLocator.boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(screen.x - 0.5);
      expect(b.x + b.width).toBeLessThanOrEqual(screen.x + screen.width + 0.5);
      expect(b.y).toBeGreaterThanOrEqual(screen.y - 0.5);
      expect(b.y + b.height).toBeLessThanOrEqual(screen.y + screen.height + 0.5);
    };
    // Нижнее меню — у нижнего края экрана телефона, а не окна
    await inside(nav(page));
    const navBox = (await nav(page).boundingBox())!;
    expect(screen.y + screen.height - (navBox.y + navBox.height)).toBeLessThanOrEqual(1);

    // Прокрутка — внутри экрана, страница целиком не прокручивается
    await page.mouse.move(960, 540);
    if (browserName === "webkit") await page.locator("[data-app-scroll]").evaluate((el) => el.scrollBy(0, 800));
    else await page.mouse.wheel(0, 800); // колесо мыши в WebKit Playwright не поддерживает
    await expect.poll(() => page.locator("[data-app-scroll]").evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await inside(nav(page));

    // Профиль и сторис — тоже внутри рамки
    await page.goto("/profile");
    await expect(page.getByTestId("profile-nickname")).toBeVisible();
    await inside(page.getByTestId("profile-hero"));
    const slug = sql(`select slug from news_articles where "isActive" order by "publishedAt" desc limit 1`)[0];
    await page.goto(`/news/${slug}`);
    await expect(page.getByTestId("story")).toBeVisible();
    await inside(page.getByTestId("story"));

    await desktop.close();
    await player.context.close();
  });
});
