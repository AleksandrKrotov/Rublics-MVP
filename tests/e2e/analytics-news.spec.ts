import { expect, test } from "@playwright/test";
import { formatRub } from "../../src/lib/format";
import { apiPlayer, BASE, order, setMarketOpen, sql, userIdOf } from "./helpers";

// Аналитика (макет «3 · Аналитика») и сторис-новости (макет «7.1»): доход без наград,
// структура, выплаты, карточка фьючерсов на тестовых данных; сторис, отметка о просмотре, вкладка бумаги, API.

const NEWS = ["rate-cut-bonds", "dividend-season", "trading-volume"]; // свежие первыми

/** Доход по данным БД: стоимость сейчас (котировка) − игровые пополнения (игрок создан сегодня). */
function expectedIncome(email: string) {
  const uid = userIdOf(email);
  const [row] = sql(
    `select p.cash + coalesce((select sum(pos.quantity * coalesce(q.last, pos."avgPrice")) from positions pos
        left join quotes q on q."instrumentId" = pos."instrumentId" where pos."portfolioId" = p.id), 0)
      - (select sum(amount) from ledger_entries l where l."portfolioId" = p.id
           and l.source in ('START_CAPITAL','EXAM','LEVEL_REWARD','MISTAKES_REVIEW','ADJUSTMENT'))
     from portfolios p where p."userId" = '${uid}'`,
  );
  return Number(row);
}

function giveExamReward(email: string, amount: number) {
  const uid = userIdOf(email);
  sql(`insert into ledger_entries (id, "userId", "portfolioId", currency, amount, "balanceAfter", source, "idempotencyKey")
       select 'e2e-' || md5(random()::text), '${uid}', p.id, 'RUBLIK', ${amount}, p.cash + ${amount}, 'EXAM', 'exam_rubliks:e2e-analytics'
       from portfolios p where p."userId" = '${uid}'`);
  sql(`update portfolios set cash = cash + ${amount} where "userId" = '${uid}'`);
}

test.describe.serial("аналитика", () => {
  test("доход за период — без наград, разбивка, выплат нет, структура", async ({ browser }) => {
    setMarketOpen(true);
    const p = await apiPlayer(browser, "analytics");
    try {
      expect((await order(p.request, { secid: "SBER", side: "BUY", lots: 1 })).status()).toBe(201);
    } finally {
      setMarketOpen(null);
    }
    giveExamReward(p.email, 10_000);
    const commission = Number(sql(`select sum(commission) from trades t join portfolios p on p.id = t."portfolioId" where p."userId" = '${userIdOf(p.email)}'`)[0]);

    const page = await p.context.newPage();
    await page.goto("/market");
    await page.getByRole("link", { name: "Аналитика" }).click();
    await expect(page.getByRole("heading", { name: "Аналитика" })).toBeVisible();

    // Награда за экзамен (+10 000) и стартовый капитал — не доход
    const income = expectedIncome(p.email);
    expect(Math.abs(income)).toBeLessThan(5_000);
    for (const period of ["12 мес.", "Месяц", "Этот год", "6 мес.", "День"]) {
      await page.getByRole("button", { name: period, exact: true }).click();
      await expect(page.getByRole("button", { name: period, exact: true })).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByTestId("analytics-income")).toHaveText(formatRub(income, { decimals: 0, signed: true }));
    }

    await page.getByRole("button", { name: "Посмотреть все" }).click();
    const breakdown = page.getByTestId("analytics-breakdown");
    for (const row of ["Акции", "Дивиденды", "Купоны", "Комиссии"]) await expect(breakdown.getByText(row, { exact: true })).toBeVisible();
    await expect(breakdown.locator("div", { hasText: "Комиссии" }).last()).toContainText(formatRub(-commission, { decimals: "auto", signed: true }));
    await expect(breakdown.locator("div", { hasText: "Игровые пополнения — не доход" }).last()).toContainText(formatRub(110_000, { decimals: "auto", signed: true }));
    await page.getByRole("button", { name: "Свернуть" }).click();
    await expect(breakdown).toBeHidden();

    // Фьючерсов не было — карточки нет; выплат пока нет
    await expect(page.getByTestId("analytics-futures")).toHaveCount(0);
    await expect(page.getByText("Дивиденды", { exact: true })).toBeVisible();
    await expect(page.getByText("Выплат пока нет")).toBeVisible();

    // Структура: акции и деньги; компании; валюты — 100% рубли
    const legend = page.getByTestId("structure-legend");
    await expect(legend.getByText("Акции")).toBeVisible();
    await expect(legend.getByText("Деньги")).toBeVisible();
    await page.getByRole("button", { name: "Компании" }).click();
    await expect(legend.getByText("Сбербанк")).toBeVisible();
    await page.getByRole("button", { name: "Отрасли" }).click();
    await expect(legend.getByText("Финансовый сектор")).toBeVisible(); // сектор — из карточки компании
    await page.getByRole("button", { name: "Валюты" }).click();
    await expect(legend).toHaveText(/Рубли\s*100,0%/);
    await expect(page.getByText(/Рубли — 100,0% портфеля\./)).toBeVisible();

    // Нет горизонтального скролла
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await p.context.close();
  });

  test("карточка «Доход по фьючерсам» — только если фьючерсы были (тестовые данные)", async ({ browser }) => {
    const p = await apiPlayer(browser, "analytics-fut");
    const page = await p.context.newPage();
    await page.goto("/market/analytics");
    await expect(page.getByTestId("analytics-income")).toBeVisible();
    await expect(page.getByTestId("analytics-futures")).toHaveCount(0);

    sql(`insert into instruments (id, secid, board, name, "shortName", type, "lotSize", "updatedAt")
         values ('e2e-fut', 'E2EFUT1', 'SPBFUT', 'Фьючерс тестовый', 'Фьюч тест', 'FUTURE', 1, now()) on conflict do nothing`);
    try {
      // Купил и продал давно (за пределами периодов): позиции нет, но фьючерсы были
      const pid = sql(`select id from portfolios where "userId" = '${userIdOf(p.email)}'`)[0];
      for (const side of ["BUY", "SELL"]) {
        sql(`insert into trades (id, "portfolioId", "instrumentId", side, quantity, price, amount, commission, "executedAt")
             values ('e2e-fut-${side}-${pid}', '${pid}', 'e2e-fut', '${side}', 1, 100, 100, 0, now() - interval '400 days')`);
      }
      await page.reload();
      await expect(page.getByTestId("analytics-futures")).toBeVisible();
      await expect(page.getByTestId("analytics-futures")).toContainText("Доход по фьючерсам");
    } finally {
      sql(`delete from trades where "instrumentId" = 'e2e-fut'`);
      sql(`delete from instruments where id = 'e2e-fut'`);
    }
    await p.context.close();
  });
});

test.describe.serial("сторис-новости", () => {
  test("Главная: кружки, просмотр, тапы, «Читать полностью», короткая новость, отметка о просмотре", async ({ browser }) => {
    const p = await apiPlayer(browser, "stories");
    const uid = userIdOf(p.email);
    const page = await p.context.newPage();
    await page.goto("/");
    const rings = page.getByRole("list", { name: "Новости" }).getByRole("listitem");
    await expect(rings).toHaveCount(3);
    for (let i = 0; i < 3; i++) await expect(rings.nth(i)).toHaveAttribute("data-viewed", "false");

    await rings.first().click();
    const story = page.getByTestId("story");
    await expect(story).toHaveAttribute("data-slug", NEWS[0]);
    await expect(page.getByText("Эксперт объясняет")).toBeVisible();
    await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "1");
    await expect.poll(() => sql(`select count(*) from news_views where "userId" = '${uid}'`)[0]).toBe("1");

    // Тап справа — дальше, слева — назад
    await page.getByRole("button", { name: "Следующая история" }).click();
    await expect(story).toHaveAttribute("data-slug", NEWS[1]);
    await page.getByRole("button", { name: "Предыдущая история" }).click();
    await expect(story).toHaveAttribute("data-slug", NEWS[0]);

    // Полный текст
    await page.getByRole("link", { name: "Читать полностью" }).click();
    await expect(page.getByRole("heading", { name: "Ставка и облигации" })).toBeVisible();
    await page.getByRole("link", { name: "Назад" }).click();
    await expect(story).toHaveAttribute("data-slug", NEWS[0]);

    // Третья — короткая: вместо кнопки подпись
    await page.getByRole("button", { name: "Следующая история" }).click();
    await page.getByRole("button", { name: "Следующая история" }).click();
    await expect(story).toHaveAttribute("data-slug", NEWS[2]);
    await expect(page.getByText("Короткая новость: подробного разбора нет")).toBeVisible();
    await expect(page.getByRole("link", { name: "Читать полностью" })).toHaveCount(0);

    // Закрыть → Главная, все три отмечены
    await page.getByRole("link", { name: "Закрыть" }).click();
    await expect(page).toHaveURL(`${BASE}/`);
    for (let i = 0; i < 3; i++) await expect(rings.nth(i)).toHaveAttribute("data-viewed", "true");
    expect(sql(`select count(*) from news_views where "userId" = '${uid}'`)[0]).toBe("3");
    await p.context.close();
  });

  test("автопереход по таймеру; при «уменьшить движение» — только тапом", async ({ browser }) => {
    const p = await apiPlayer(browser, "stories-auto");
    const page = await p.context.newPage();
    await page.goto(`/news/${NEWS[0]}`);
    const story = page.getByTestId("story");
    await expect(story).toHaveAttribute("data-slug", NEWS[0]);
    await expect(story).toHaveAttribute("data-slug", NEWS[1], { timeout: 12_000 });

    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/news/${NEWS[0]}`);
    await page.waitForTimeout(8_500);
    await expect(story).toHaveAttribute("data-slug", NEWS[0]);
    // Последняя сторис: тап «дальше» закрывает
    await page.goto(`/news/${NEWS[2]}`);
    await page.getByRole("button", { name: "Следующая история" }).click();
    await expect(page).toHaveURL(`${BASE}/`);
    await p.context.close();
  });

  test("вкладка «Новости» бумаги: только связанные новости, сторис по бумаге, закрыть — обратно", async ({ browser }) => {
    const p = await apiPlayer(browser, "stories-secid");
    const page = await p.context.newPage();
    await page.goto("/market/SBER/news");
    const items = page.getByRole("link", { name: /Эксперт объясняет/ });
    await expect(items).toHaveCount(2);
    await expect(page.getByText("Почему у одних бумаг растёт оборот")).toHaveCount(0);
    await items.first().click();
    await expect(page.getByTestId("story")).toHaveAttribute("data-slug", NEWS[0]);
    await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuemax", "2");
    await page.getByRole("link", { name: "Закрыть" }).click();
    await expect(page).toHaveURL(`${BASE}/market/SBER/news`);
    await expect(items).toHaveCount(2); // переход «Закрыть» завершился

    await page.goto("/market/GAZP/news");
    await expect(page.getByText("Почему у одних бумаг растёт оборот")).toBeVisible();
    await page.goto("/market/YDEX/news");
    await expect(page.getByText("Новостей пока нет")).toBeVisible();
    await p.context.close();
  });

  test("API просмотра: повтор и параллельные запросы — одна запись; 401, 403, 404", async ({ browser, playwright }) => {
    test.skip(test.info().project.name !== "mobile", "API не зависит от браузера");
    const p = await apiPlayer(browser, "stories-api");
    const uid = userIdOf(p.email);
    const results = await Promise.all(Array.from({ length: 5 }, () => p.request.post(`/api/news/${NEWS[1]}/view`)));
    expect(results.map((r) => r.status())).toEqual([200, 200, 200, 200, 200]);
    expect((await p.request.post(`/api/news/${NEWS[1]}/view`)).status()).toBe(200);
    expect(sql(`select count(*) from news_views where "userId" = '${uid}'`)[0]).toBe("1");

    expect((await p.request.post("/api/news/no-such-news/view")).status()).toBe(404);
    expect((await p.request.post("/api/news/..%2F..%2Fx/view")).status()).toBe(404);
    expect((await p.request.post(`/api/news/${NEWS[0]}/view`, { headers: { Origin: "https://evil.example" } })).status()).toBe(403);
    const anon = await playwright.request.newContext({ baseURL: BASE, extraHTTPHeaders: { Origin: BASE } });
    expect((await anon.post(`/api/news/${NEWS[0]}/view`)).status()).toBe(401);
    await anon.dispose();
    expect(sql(`select count(*) from news_views where "userId" = '${uid}'`)[0]).toBe("1");
    await p.context.close();
  });
});
