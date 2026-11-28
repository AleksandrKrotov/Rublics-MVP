import { expect, request as playwrightRequest, test } from "@playwright/test";
import { coins } from "../../src/config/economy";
import { apiPlayer, BASE, order, setMarketOpen, sql, userIdOf } from "./helpers";

// Достижения и монеты: тост «Новая ачивка» (макет «8»), «Прогресс» (8.1), вкладка профиля (13.1),
// карточка (13.5), витрина (13), монеты в шапке Главной и профиля. Безопасность API уведомлений.
test.describe.serial("достижения и монеты", () => {
  test.afterAll(() => setMarketOpen(null));

  test("первая покупка: тост, монеты, карточка, витрина", async ({ browser }) => {
    setMarketOpen(true);
    const player = await apiPlayer(browser, "ach-trade");
    const page = await player.context.newPage();
    await page.goto("/");
    await expect(page.getByTestId("coin-balance").filter({ visible: true })).toHaveText("0");

    expect((await order(player.request, { secid: "SBER", side: "BUY", lots: 1 })).status()).toBe(201);
    // Повтор проверки не выдаёт второй раз
    expect((await order(player.request, { secid: "SBER", side: "BUY", lots: 1 })).status()).toBe(201);
    expect(sql(`select count(*) from ledger_entries where "userId" = '${userIdOf(player.email)}' and currency = 'COIN'`)[0]).toBe("1");

    // Тост — при переходе на другой экран; нажатие ведёт на карточку в «Прогрессе»
    await page.goto("/learn");
    const toast = page.getByTestId("achievement-toast");
    await expect(toast).toContainText("Новая ачивка");
    await expect(toast).toContainText("Первая сделка");
    await toast.getByRole("link").click();
    await expect(page).toHaveURL(`${BASE}/learn/achievements?a=first_trade`);
    const sheet = page.getByTestId("achievement-sheet");
    await expect(sheet.getByRole("dialog")).toContainText("Первая сделка");
    await expect(sheet).toContainText("Обычная");
    await expect(sheet).toContainText(/Получено \d+ /);
    await expect(sheet.getByTestId("achievement-share")).toContainText("Получили");
    await sheet.getByRole("button", { name: "Закрыть" }).last().click();
    await expect(sheet).toBeHidden();
    // Тост показан один раз
    await page.reload();
    await expect(page.getByTestId("achievement-toast")).toBeHidden();

    // Монеты в шапке Главной
    await page.goto("/");
    await expect(page.getByTestId("coin-balance").filter({ visible: true })).toHaveText(String(coins.achievement.BRONZE));

    // Профиль → Достижения: 1 из N, фильтр «Редкие» не показывает «Первую сделку»
    await page.goto("/profile/achievements");
    await expect(page.getByTestId("coin-balance").filter({ visible: true })).toHaveText(String(coins.achievement.BRONZE));
    await expect(page.getByTestId("achievements-count")).toHaveText(/^1 из \d+$/);
    await expect(page.getByTestId("achievement-first_trade")).toHaveAttribute("data-got", "1");
    await expect(page.getByTestId("achievement-insurance")).toHaveAttribute("data-got", "0");
    // Скрытый мем — «???», выключенные не показываются
    await expect(page.getByTestId("achievement-what_test")).toContainText("???");
    await expect(page.getByTestId("achievement-time_machine")).toHaveCount(0);
    await page.getByRole("button", { name: "Редкие" }).click();
    await expect(page.getByTestId("achievement-first_trade")).toHaveCount(0);
    await expect(page.getByTestId("achievement-week_in")).toBeVisible();
    await expect(page.getByTestId("achievement-what_test")).toHaveCount(0); // мемы — только во «Все»
    await page.getByRole("button", { name: "Все" }).click();

    // Витрина: ставим в слот 2
    await page.getByTestId("achievement-first_trade").click();
    await page.getByTestId("showcase-picker").getByRole("button", { name: "Слот 2" }).click();
    await expect(page.getByTestId("achievement-sheet")).toContainText("В витрине, слот 2");
    await page.goto("/profile");
    await expect(page.getByTestId("profile-showcase")).toContainText("1 из 3 слотов");
    await expect(page.getByTestId("showcase-slot-2")).toContainText("Первая сделка");
    await expect(page.getByTestId("showcase-slot-1")).toContainText("Добавить");
    await player.context.close();
  });

  test("Обучение → «Прогресс»: уровни и достижения", async ({ browser }) => {
    const player = await apiPlayer(browser, "ach-progress");
    const page = await player.context.newPage();
    await page.goto("/learn");
    await page.getByTestId("level-card").click();
    await expect(page).toHaveURL(`${BASE}/learn/achievements`);
    await expect(page.getByRole("heading", { name: "Прогресс" })).toBeVisible();
    await expect(page.getByTestId("progress-level")).toContainText("Уровень 1 из 10");
    await expect(page.getByTestId("achievements-grid")).toBeVisible();
    await page.getByRole("link", { name: /Уровни/ }).click();
    await expect(page.getByTestId("levels-list")).toContainText("Сейчас");
    await expect(page.getByTestId("levels-list")).toContainText("Золотая рамка аватара");
    // Не полученное: прогресс в карточке
    await page.getByRole("link", { name: /Достижения/ }).click();
    await page.getByTestId("achievement-bookworm").click();
    await expect(page.getByTestId("achievement-sheet")).toContainText(`Прогресс: 0/${sql(`select target from achievements where code = 'bookworm'`)[0]}`);
    await expect(page.getByTestId("achievement-sheet")).not.toContainText("Витрина в профиле");
    await player.context.close();
  });

  test("API уведомлений: 401 без входа, 400 на мусор, чужие не отмечаются, в витрину — только своё полученное", async ({ browser }) => {
    const anon = await playwrightRequest.newContext({ baseURL: BASE, extraHTTPHeaders: { Origin: BASE } });
    expect((await anon.get("/api/achievements/notifications")).status()).toBe(401);
    expect((await anon.post("/api/achievements/notifications", { data: { ids: ["x"] } })).status()).toBe(401);
    await anon.dispose();

    const a = await apiPlayer(browser, "ach-api-a");
    const b = await apiPlayer(browser, "ach-api-b");
    const aId = userIdOf(a.email);
    sql(`insert into notifications (id, "userId", type, payload, "createdAt") values ('ach-e2e-${aId}', '${aId}', 'ACHIEVEMENT', '{"code":"first_trade","title":"Первая сделка","coins":10}', now())`);

    for (const data of [{}, { ids: [] }, { ids: "x" }, { ids: Array.from({ length: 50 }, (_, i) => `n${i}`) }]) {
      expect((await b.request.post("/api/achievements/notifications", { data })).status()).toBe(400);
    }
    expect((await b.request.post("/api/achievements/notifications", { data: { ids: ["x"] }, headers: { Origin: "https://evil.ru" } })).status()).toBe(403);
    // Чужое уведомление не видно и не отмечается
    expect((await (await b.request.get("/api/achievements/notifications")).json()).items).toEqual([]);
    expect(await (await b.request.post("/api/achievements/notifications", { data: { ids: [`ach-e2e-${aId}`] } })).json()).toMatchObject({ count: 0 });
    const mine = await (await a.request.get("/api/achievements/notifications")).json();
    expect(mine.items.map((n: { title: string }) => n.title)).toEqual(["Первая сделка"]);
    // Параллельные отметки — одна запись
    const marks = await Promise.all(
      [1, 2, 3].map(() => a.request.post("/api/achievements/notifications", { data: { ids: [`ach-e2e-${aId}`] } }).then((r) => r.json())),
    );
    expect(marks.reduce((s, m) => s + m.count, 0)).toBe(1);
    await a.context.close();
    await b.context.close();
  });
});
