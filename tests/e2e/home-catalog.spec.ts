import { expect, test } from "@playwright/test";
import { apiPlayer, sql, userIdOf } from "./helpers";

// Главная (макет «7 · Главная»), Каталог инструментов («7.3») и статья новости («7.2»).
test.describe("Главная, Каталог и статья по макетам", () => {
  test("Главная: новости, серия с таймером, уровень, обучение, лидеры, секторы, каталог", async ({ browser }) => {
    const p = await apiPlayer(browser, "home");
    const id = userIdOf(p.email);
    const page = await p.context.newPage();
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Главная" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Актуальные новости" })).toBeVisible();
    await expect(page.getByRole("list", { name: "Новости" }).getByRole("listitem")).toHaveCount(3);

    // Серия: новый игрок — 0 дней, таймер до конца дня по Москве, неделя из 7 дней
    const streak = page.getByTestId("streak-card");
    await expect(streak.getByTestId("streak-count")).toHaveText("0");
    await expect(streak.getByTestId("streak-timer")).toHaveText(/^(\d+ ч \d+ мин|\d+ мин|меньше минуты)$/);
    await expect(streak.getByRole("list", { name: "Серия за неделю" }).getByRole("listitem")).toHaveCount(7);
    await expect(streak.getByText("Пройди урок или тест сегодня, чтобы продлить серию")).toBeVisible();
    await expect(streak.getByText(/XP$/)).toBeVisible();
    // Заморозки и место в рейтинге пока не показываем, монет в шапке нет
    await expect(page.getByText(/заморозк/i)).toHaveCount(0);
    await expect(page.getByText(/место/)).toHaveCount(0);
    await expect(page.getByText(/рубликс/i)).toHaveCount(0);

    // Продолжить обучение — текущий блок и прогресс
    await expect(page.getByRole("link", { name: /Продолжить обучение/ })).toContainText(/Пройдено 0 из \d+ урок/);

    // Квесты и викторина — «Скоро», мини-игры нет
    await expect(page.getByText("Квесты", { exact: true })).toBeVisible();
    await expect(page.getByText("Викторина", { exact: true })).toBeVisible();
    await expect(page.getByText("Что-то третье")).toHaveCount(0);

    // Лидеры торгов: вкладки переключаются
    const tabs = page.getByRole("group", { name: "Лидеры торгов" });
    await expect(tabs.getByRole("button", { name: "Оборот" })).toHaveAttribute("aria-pressed", "true");
    await tabs.getByRole("button", { name: "Падение" }).click();
    await expect(tabs.getByRole("button", { name: "Падение" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("link", { name: "Смотреть ещё" })).toHaveAttribute("href", "/market/catalog");

    // Каталог инструментов: акции и облигации — ссылки, остальное — «Скоро»
    for (const name of ["Фонды", "Фьючерсы", "Валюта и металлы"]) {
      await expect(page.getByRole("link", { name })).toHaveCount(0);
      await expect(page.getByText(name, { exact: true })).toBeVisible();
    }
    await expect(page.getByRole("link", { name: "Облигации" })).toHaveAttribute("href", "/market/catalog?class=bond");

    // Сектор → Каталог с фильтром
    await page.getByTestId("sectors").getByRole("link", { name: /Нефть и газ/ }).click();
    await expect(page).toHaveURL(/\/market\/catalog\?sector=oilgas/);
    await expect(page.getByRole("heading", { name: "Каталог акций" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Нефть и газ" })).toBeVisible();
    await expect(page.getByTestId("catalog-count")).toHaveText("3 акции");
    await page.getByRole("link", { name: "Назад" }).click();
    await expect(page).toHaveURL(/\/$/);

    // Учёба сегодня → серия продлена, сегодняшний день отмечен
    sql(`insert into activity_days ("userId", day) values ('${id}', (now() at time zone 'Europe/Moscow')::date) on conflict do nothing`);
    sql(`update streaks set current = 3, best = 3, "lastActiveDay" = (now() at time zone 'Europe/Moscow')::date where "userId" = '${id}'`);
    await page.reload();
    await expect(streak.getByTestId("streak-count")).toHaveText("3");
    await expect(streak.getByText("Серия продлена")).toBeVisible();
    await expect(streak.getByTestId("streak-timer")).toHaveCount(0);
    await expect(streak.getByRole("listitem").last().getByLabel("выполнено")).toBeVisible();
    await p.context.close();
  });

  test("Каталог: по популярности, сортировка, фильтр по сектору, число бумаг, закрытые облигации", async ({ browser }) => {
    const p = await apiPlayer(browser, "catalog");
    const page = await p.context.newPage();
    await page.goto("/market/catalog");
    await expect(page.getByRole("heading", { name: "Каталог акций" })).toBeVisible();
    await expect(page.getByTestId("catalog-count")).toHaveText("10 акций");
    const sort = page.getByRole("button", { name: "По популярности" });
    await expect(sort).toBeVisible();

    await sort.click();
    const options = page.getByRole("listbox", { name: "Сортировка" }).getByRole("option");
    await expect(options).toHaveText([/По популярности/, "Сначала дороже", "Сначала дешёвые", "Рост за день", "Падение за день", "По алфавиту"]);
    await options.filter({ hasText: "По алфавиту" }).click();
    const names = page.locator("a[href^='/market/'] span.font-semibold.truncate");
    const shown = await names.allTextContents();
    expect(shown).toEqual([...shown].sort((a, b) => a.localeCompare(b, "ru")));

    await page.getByRole("button", { name: "Фильтры" }).click();
    await page.getByRole("listbox", { name: "Сектор" }).getByRole("option", { name: "ИТ-сектор" }).click();
    await expect(page.getByTestId("catalog-count")).toHaveText("2 акции");
    await expect(page.getByRole("link", { name: /Яндекс/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Ozon/ })).toBeVisible();

    await page.getByRole("searchbox", { name: "Поиск по каталогу" }).fill("сбер");
    await expect(page.getByText("Ничего не нашлось")).toBeVisible();

    // Облигации без урока закрыты
    await page.goto("/market/catalog?class=bond");
    await expect(page.getByRole("heading", { name: "Каталог облигаций" })).toBeVisible();
    await expect(page.getByText("Облигации пока закрыты")).toBeVisible();
    await p.context.close();
  });

  test("статья: редакция вместо эксперта, живая карточка бумаги, без наград монетами", async ({ browser }) => {
    const p = await apiPlayer(browser, "article");
    const page = await p.context.newPage();
    await page.goto("/news/rate-cut-bonds/article");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText(/· \d+ мин чтения$/)).toBeVisible();
    await expect(page.getByText("Редакция Рубликс")).toBeVisible();
    await expect(page.getByText("Финансовая грамотность для подростков")).toBeVisible();
    await expect(page.getByText("РР", { exact: true })).toBeVisible();
    await expect(page.getByText(/ИМЯ ЭКСПЕРТА/)).toHaveCount(0);
    const card = page.getByRole("list", { name: "Бумаги из статьи" }).getByRole("link", { name: /Сбербанк/ });
    await expect(card).toHaveAttribute("href", "/market/SBER");
    await expect(card).toContainText(/₽|нет данных/);
    await expect(page.getByRole("button", { name: "Поделиться" })).toBeVisible();
    await expect(page.getByText(/рубликс[а-я]* за|монет/i)).toHaveCount(0);
    await expect(page.getByText(/не является индивидуальной инвестиционной рекомендацией/)).toBeVisible();
    await p.context.close();
  });
});
