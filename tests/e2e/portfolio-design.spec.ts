import { expect, test } from "@playwright/test";
import { apiPlayer, BASE, order, setMarketOpen, sql } from "./helpers";

// Экраны Портфеля по макетам design/*: меню, Портфель, Каталог, Избранное, Операции, вкладки бумаги.
test.describe.serial("экраны Портфеля", () => {
  test.beforeAll(() => setMarketOpen(true));
  test.afterAll(() => setMarketOpen(null));

  test("меню, Портфель, Каталог с поиском, Избранное с сортировкой, Аналитика", async ({ browser }) => {
    const player = await apiPlayer(browser, "design");
    expect((await order(player.request, { secid: "SBER", side: "BUY", lots: 3 })).status()).toBe(201);
    const page = await player.context.newPage();

    await page.goto("/market");
    const nav = page.getByRole("navigation", { name: "Основная навигация" });
    // У «Рейтинга» — метка «Скоро»
    await expect(nav.getByRole("link")).toHaveText(["Портфель", "Обучение", "Главная", "РейтингСкоро", "Профиль"]);
    await expect(nav.getByRole("link", { name: "Портфель" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByText("Текущий баланс")).toBeVisible();
    await expect(page.getByText("SBER · 3 шт")).toBeVisible();
    // По умолчанию — «Всё время»
    await expect(page.getByRole("button", { name: "Всё время" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText(/за всё время$/)).toBeVisible();
    await page.getByRole("button", { name: "Сутки" }).click();
    await expect(page.getByText(/за сутки$/)).toBeVisible();
    await expect(page.getByText("Свободные рублики")).toBeVisible();

    // Поиск на Портфеле ведёт в Каталог с запросом; на вложенных экранах меню нет
    await page.getByRole("searchbox", { name: "Поиск ценных бумаг" }).fill("газ");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/market\/catalog\?q=/);
    await expect(page.getByText("1 акция")).toBeVisible();
    await expect(page.getByRole("link", { name: /Газпром/ })).toBeVisible();
    await expect(nav).toHaveCount(0);

    // Избранное: пусто → отметили две бумаги → сортировка по цене в обе стороны
    await page.goto("/market/favorites");
    await expect(page.getByText("В избранном пусто")).toBeVisible();
    for (const secid of ["SBER", "LKOH"]) {
      await page.goto(`/market/${secid}`);
      // Звезда меняется сразу (оптимистично) — ждём ответ сервера, прежде чем уйти со страницы
      const saved = page.waitForResponse((r) => r.request().method() === "POST" && Boolean(r.request().headers()["next-action"]));
      await page.getByRole("button", { name: "Добавить в избранное" }).click();
      await saved;
      await expect(page.getByRole("button", { name: "Убрать из избранного" })).toBeVisible();
    }
    await page.goto("/market/favorites");
    await expect(page.getByText("2 акции")).toBeVisible();
    const names = page.locator("a[href^='/market/'] span.font-semibold.truncate");
    await expect(names).toHaveText(["Лукойл", "Сбербанк"]); // по цене, дороже — выше
    await page.getByRole("button", { name: "По убыванию" }).click();
    await expect(names).toHaveText(["Сбербанк", "Лукойл"]);
    await page.getByRole("button", { name: "За день" }).click();
    await expect(page.getByRole("button", { name: "За день" })).toHaveAttribute("aria-pressed", "true");

    await page.goto("/market/analytics");
    await expect(page.getByTestId("analytics-income")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Структура портфеля" })).toBeVisible();

    // Старый адрес портфеля ведёт на новый
    await page.goto("/market/portfolio");
    await expect(page).toHaveURL(/\/market$/);
    await player.context.close();
  });

  test("Операции: сделки и игровые пополнения по дням, активных заявок нет", async ({ browser }) => {
    const player = await apiPlayer(browser, "ops");
    expect((await order(player.request, { secid: "SBER", side: "BUY", lots: 2 })).status()).toBe(201);
    const page = await player.context.newPage();
    await page.goto("/market/operations");
    await expect(page.getByRole("heading", { name: /^Сегодня, / })).toBeVisible();
    await expect(page.getByText("Покупка · Сбербанк")).toBeVisible();
    await expect(page.getByText("Пополнение счёта")).toBeVisible();
    await expect(page.getByText("Стартовый капитал")).toBeVisible();
    await expect(page.getByText(/Банковский перевод/)).toHaveCount(0);
    await page.getByRole("link", { name: "Активные заявки" }).click();
    await expect(page.getByText("Нет активных заявок")).toBeVisible();
    await player.context.close();
  });

  test("бумага: вкладки, все показатели с подсказкой, дивиденды, новости", async ({ browser }) => {
    const player = await apiPlayer(browser, "tabs");
    const page = await player.context.newPage();
    await page.goto("/market/SBER");
    const tabs = page.getByRole("navigation", { name: "Разделы бумаги" });
    await expect(tabs.getByRole("link")).toHaveText(["Обзор", "Стакан", "Дивиденды", "Новости", "События"]);
    await expect(page.getByRole("button", { name: "Поделиться" })).toHaveCount(0);
    await expect(page.getByText("Эмитент")).toBeVisible();
    await expect(page.getByText("ПАО Сбербанк")).toBeVisible();
    await expect(page.getByText(/Отчётность: данные на \d\d\.\d\d\.\d{4}/)).toBeVisible();
    await expect(page.getByText("Капитализация")).toBeVisible();
    await page.getByRole("button", { name: "Все показатели" }).click();
    // Непроверенные показатели из контента — прочерк; данные ISS (лот) — есть
    await expect(page.getByText("P/E").locator("xpath=../..")).toContainText("—");
    await expect(page.getByText("Размер лота").locator("xpath=../..")).toContainText("1 акция");
    await expect(page.getByText("Размер лота")).toBeVisible();
    await expect(page.getByText("Бета")).toBeVisible();
    await page.getByRole("button", { name: "Что такое P/E" }).click();
    await expect(page.getByRole("note")).toContainText("Цена акции, делённая на прибыль");
    await page.getByRole("button", { name: "Свернуть" }).click();
    await expect(page.getByText("Размер лота")).toHaveCount(0);

    // Периоды графика из макета, API отдаёт все
    for (const tf of ["day", "week", "month", "halfYear", "year", "all"]) {
      expect((await player.request.get(`/api/market/SBER/bars?tf=${tf}`)).status(), tf).toBe(200);
    }

    await tabs.getByRole("link", { name: "Дивиденды" }).click();
    await expect(page).toHaveURL(/\/market\/SBER\/dividends$/);
    await expect(page.getByText("История выплат")).toBeVisible();
    // Выплаты в контенте ещё не проверены (verified: false) — игроку не показываем
    await expect(page.getByText("Данные о выплатах проверяются — скоро появятся")).toBeVisible();
    await expect(page.getByText("20.07.2026")).toHaveCount(0);

    await tabs.getByRole("link", { name: "Новости" }).click();
    await expect(page.getByRole("link", { name: /Дивидендный сезон/ })).toBeVisible();
    await player.context.close();
  });

  test("Стакан: во время торгов — лучшие цены, спред и «Покупатели / Продавцы»; вне торгов — заглушка", async ({ browser }) => {
    const player = await apiPlayer(browser, "book");
    const page = await player.context.newPage();
    const [backup] = sql(
      `select coalesce(bid::text,'null')||'|'||coalesce(offer::text,'null')||'|'||coalesce("bidDepthLots"::text,'null')||'|'||coalesce("offerDepthLots"::text,'null')
       from quotes where "instrumentId" = (select id from instruments where secid = 'SBER')`,
    );
    const [bid, offer, bd, od] = backup.split("|");
    try {
      // Фиксированный стакан — тест не зависит от времени суток
      sql(`update quotes set bid = 100.10, offer = 100.12, "bidDepthLots" = 3000, "offerDepthLots" = 1000
           where "instrumentId" = (select id from instruments where secid = 'SBER')`);
      await page.goto("/market/SBER/book");
      await expect(page.getByLabel("Лучшая цена продажи 100,12")).toBeVisible();
      await expect(page.getByLabel("Лучшая цена покупки 100,10")).toBeVisible();
      await expect(page.getByText("Спред")).toBeVisible();
      await expect(page.getByText("всего заявок на продажу")).toBeVisible();
      await expect(page.getByText("всего заявок на покупку")).toBeVisible();
      await expect(page.getByText("Покупатели 75%")).toBeVisible();
      await expect(page.getByText("Продавцы 25%")).toBeVisible();
      await expect(page.getByText(/с задержкой 15 минут/)).toBeVisible();

      setMarketOpen(false);
      await page.reload();
      await expect(page.getByText("Стакан виден во время торгов")).toBeVisible();
      await expect(page.getByText("Покупатели 75%")).toHaveCount(0);
    } finally {
      setMarketOpen(true);
      sql(`update quotes set bid = ${bid}, offer = ${offer}, "bidDepthLots" = ${bd}, "offerDepthLots" = ${od}
           where "instrumentId" = (select id from instruments where secid = 'SBER')`);
      await player.context.close();
    }
  });

  test("События бумаги — только свои события по этой бумаге", async ({ browser }) => {
    const me = await apiPlayer(browser, "events-me");
    const other = await apiPlayer(browser, "events-other");
    expect((await order(me.request, { secid: "SBER", side: "BUY", lots: 2 })).status()).toBe(201);
    expect((await order(me.request, { secid: "GAZP", side: "BUY", lots: 1 })).status()).toBe(201);
    expect((await order(other.request, { secid: "SBER", side: "BUY", lots: 1 })).status()).toBe(201);

    const page = await me.context.newPage();
    await page.goto("/market/SBER/events");
    await expect(page.getByText("Покупка", { exact: true })).toHaveCount(1);
    await expect(page.getByText(/ · 2 шт по /)).toBeVisible();

    const otherPage = await other.context.newPage();
    await otherPage.goto("/market/GAZP/events");
    await expect(otherPage.getByText("Событий пока не было")).toBeVisible();
    await me.context.close();
    await other.context.close();
  });

  test("без входа новые экраны недоступны", async ({ browser }) => {
    const context = await browser.newContext({ baseURL: BASE });
    const page = await context.newPage();
    for (const path of ["/market/catalog", "/market/favorites", "/market/operations/orders", "/market/SBER/book", "/market/SBER/events"]) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/login\?next=/);
    }
    await context.close();

    // Вошёл, но тест не пройден — экраны бумаги проверяют игрока сами (не только proxy)
    const fresh = await apiPlayer(browser, "design-noonb", { onboarding: false });
    const p2 = await fresh.context.newPage();
    for (const path of ["/market/SBER/events", "/market/operations"]) {
      await p2.goto(path);
      await expect(p2, path).toHaveURL(/\/onboarding/);
    }
    await fresh.context.close();
  });
});
