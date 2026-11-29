import { expect, test, type Page } from "@playwright/test";
import { apiPlayer, BASE, nickSuffix, order, setMarketOpen, sql, userIdOf } from "./helpers";

// Профиль другого игрока (макеты «14»–«14.3») и состояние «Нет сети» (макет «16»).

/** Выбранный ник игрока (уникален без учёта регистра). */
function setNick(userId: string, nick: string) {
  sql(`update profiles set nickname = '${nick}', "nicknameLower" = lower('${nick}'), "nicknameKey" = lower('${nick}'),
         "nicknameStatus" = 'APPROVED' where "userId" = '${userId}'`);
}

/** На экране чужого профиля нет ничего, что видно только владельцу. */
async function expectNothingPrivate(page: Page, email: string) {
  const body = page.locator("body");
  await expect(body).not.toContainText("₽");
  await expect(body).not.toContainText(/рублик/i);
  await expect(body).not.toContainText("XP");
  await expect(body).not.toContainText("777"); // монеты владельца
  await expect(body).not.toContainText(email);
  await expect(body).not.toContainText("Сбербанк"); // названия бумаг игрок не открывал
  await expect(page.getByTestId("coin-balance")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Настройки" })).toHaveCount(0);
  await expect(page.getByText("Пожаловаться")).toHaveCount(0);
}

test.describe.serial("профиль другого игрока", () => {
  test.afterAll(() => setMarketOpen(null));

  test("виден только разрешённый минимум: без сумм, прибыли, монет и почты; вкладки 14–14.3", async ({ browser }) => {
    setMarketOpen(true);
    const owner = await apiPlayer(browser, "pp-owner");
    const ownerId = userIdOf(owner.email);
    const nick = `Ёж_${nickSuffix()}`;
    setNick(ownerId, nick);
    expect((await order(owner.request, { secid: "SBER", side: "BUY", lots: 2 })).status()).toBe(201);
    // Монеты владельца и скрытое достижение — их видно только ему
    sql(`update wallets set coins = 777 where "userId" = '${ownerId}'`);
    sql(`insert into user_achievements ("userId", "achievementId", progress, "unlockedAt")
         select '${ownerId}', id, 1, now() from achievements where code = 'what_test' on conflict do nothing`);

    const viewer = await apiPlayer(browser, "pp-viewer");
    const page = await viewer.context.newPage();

    // Ник — без учёта регистра
    await page.goto(`/players/${encodeURIComponent(nick.toUpperCase())}`);
    await expect(page.getByTestId("profile-nickname")).toHaveText(nick);
    await expect(page.getByTestId("profile-level")).toHaveText(/^Уровень \d+$/); // XP за достижение сделки поднимает уровень
    await expect(page.getByTestId("profile-streak")).toBeVisible();
    await expect(page.getByText(/^С нами с \d\d\.\d\d\.\d{4}$/)).toBeVisible();
    await expect(page.getByTestId("profile-home")).toBeVisible();
    const tabs = page.getByRole("navigation", { name: "Разделы профиля" });
    await expect(tabs.getByRole("link")).toHaveText(["Обзор", "Достижения", "Портфель", "Обучение"]);
    await expect(page.getByTestId("profile-stats")).toContainText("рекорд серии");
    await expect(page.getByTestId("profile-strength")).toContainText("1 направление в портфеле");
    await expect(page.getByTestId("profile-events")).toContainText("Покупка акций");
    await expect(page.getByTestId("profile-events")).not.toContainText("шт");
    await expect(page.getByText("до уровня", { exact: false })).toHaveCount(0);
    await expectNothingPrivate(page, owner.email);

    await tabs.getByRole("link", { name: "Достижения" }).click();
    await expect(page).toHaveURL(`${BASE}/players/${encodeURIComponent(nick)}/achievements`);
    await expect(page.getByTestId("player-achievements")).toContainText("Первая сделка");
    await expect(page.getByTestId("player-achievements")).not.toContainText("Тест? Какой тест?");
    await expect(page.getByTestId("player-achievements")).not.toContainText("???");
    await expectNothingPrivate(page, owner.email);

    await tabs.getByRole("link", { name: "Портфель" }).click();
    await expect(page.getByTestId("profile-structure")).toContainText("Финансовый сектор");
    await expect(page.getByTestId("profile-structure")).toContainText("100%");
    await expect(page.getByTestId("player-top")).toContainText("Бумага 1");
    await expect(page.getByTestId("profile-dynamics")).toHaveCount(0);
    await expect(page.getByText("SBER")).toHaveCount(0);
    await expectNothingPrivate(page, owner.email);

    await tabs.getByRole("link", { name: "Обучение" }).click();
    await expect(page.getByTestId("profile-path")).toContainText("Деньги и инвестиции");
    await expect(page.getByRole("heading", { name: "Результаты тестов" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Темы для повторения" })).toHaveCount(0);
    await expectNothingPrivate(page, owner.email);

    // Ждёт удаления аккаунта — «Профиль недоступен»
    sql(`update profiles set "deletionRequestedAt" = now() where "userId" = '${ownerId}'`);
    await page.goto(`/players/${encodeURIComponent(nick)}/portfolio`);
    await expect(page.getByTestId("player-unavailable")).toContainText("Профиль недоступен");
    await expect(page.getByTestId("profile-structure")).toHaveCount(0);
    sql(`update profiles set "deletionRequestedAt" = null where "userId" = '${ownerId}'`);

    await owner.context.close();
    await viewer.context.close();
  });

  test("несуществующий ник — 404, свой ник — свой профиль, без входа — на /login", async ({ browser }) => {
    const me = await apiPlayer(browser, "pp-self");
    const meId = userIdOf(me.email);
    const nick = `Лис_${nickSuffix()}`;
    setNick(meId, nick);
    const page = await me.context.newPage();

    const missing = await page.goto(`/players/Нет_такого_${nickSuffix()}`);
    expect(missing?.status()).toBe(404);
    await expect(page.getByTestId("profile-nickname")).toHaveCount(0);
    // Не дошёл до разделов (опрос не пройден и не пропущен) — тоже как будто нет
    const fresh = await apiPlayer(browser, "pp-fresh", { onboarding: false });
    const freshNick = `Кот_${nickSuffix()}`;
    setNick(userIdOf(fresh.email), freshNick);
    expect((await page.goto(`/players/${encodeURIComponent(freshNick)}`))?.status()).toBe(404);
    await fresh.context.close();

    await page.goto(`/players/${encodeURIComponent(nick.toLowerCase())}/learning`);
    await expect(page).toHaveURL(`${BASE}/profile/learning`);
    await page.goto(`/players/${encodeURIComponent(nick)}`);
    await expect(page).toHaveURL(`${BASE}/profile`);
    await expect(page.getByTestId("coin-balance").filter({ visible: true })).toBeVisible();

    const anon = await browser.newContext({ baseURL: BASE });
    const res = await anon.request.get(`/players/${encodeURIComponent(nick)}`, { maxRedirects: 0 });
    expect(res.status()).toBeGreaterThanOrEqual(300);
    expect(res.headers().location).toContain("/login");
    await anon.close();
    await me.context.close();
  });
});

test.describe.serial("нет сети", () => {
  test.afterAll(() => setMarketOpen(null));

  test("плашка «Нет связи…», покупка и сделки неактивны с подписью; сеть вернулась — снова можно", async ({ browser }) => {
    setMarketOpen(true);
    const player = await apiPlayer(browser, "offline");
    const page = await player.context.newPage();

    await page.goto("/market/SBER");
    await expect(page.getByRole("link", { name: "Купить" })).toBeVisible();
    await player.context.setOffline(true);
    await expect(page.getByTestId("offline-banner")).toHaveText(/^Нет связи\. Показаны последние данные от \d\d:\d\d$/);
    await expect(page.getByRole("link", { name: "Купить" })).toHaveCount(0);
    await expect(page.getByTestId("offline-hint")).toHaveText("Недоступно без сети");
    // Цены не прячем
    await expect(page.getByText("₽").first()).toBeVisible();
    await player.context.setOffline(false);
    await expect(page.getByTestId("offline-banner")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Купить" })).toBeVisible();

    await page.goto("/market/SBER/trade?side=BUY");
    const buy = page.getByRole("button", { name: "Купить", exact: true });
    await expect(buy).toBeEnabled();
    await player.context.setOffline(true);
    await expect(buy).toBeDisabled();
    await expect(page.getByTestId("offline-hint")).toBeVisible();
    await player.context.setOffline(false);
    await expect(buy).toBeEnabled();

    // Гардероб: «Купить за …» неактивна
    await page.goto("/profile/wardrobe");
    await player.context.setOffline(true);
    await expect(page.getByTestId("offline-banner")).toBeVisible();
    await player.context.setOffline(false);
    await player.context.close();
  });
});
