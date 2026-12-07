// Персонаж (макет «15.3»), настройки («15»), смена ника («15.1», «16»), удаление аккаунта («15.2»).
import { expect, test } from "@playwright/test";
import { coins, profile } from "../../src/config/economy";
import { apiPlayer, BASE, callAction, captureAction, nickSuffix, order, sql, userIdOf } from "./helpers";

test.describe("персонаж и ник", () => {
  test("после опроса — создание персонажа: образ, ник, +монеты один раз; потом Главная", async ({ browser }) => {
    const player = await apiPlayer(browser, "char-new", { character: false });
    const id = userIdOf(player.email);
    // Без персонажа игра закрыта: страницы → /character, API → 403
    const res = await order(player.request, { secid: "SBER", side: "BUY", lots: 1 });
    expect(res.status()).toBe(403);
    expect((await res.json()).error.code).toBe("CHARACTER_REQUIRED");
    const page = await player.context.newPage();
    await page.goto("/market");
    await expect(page).toHaveURL(/\/character/);

    await page.getByRole("radio", { name: "Синяя толстовка" }).click();
    await expect(page.getByRole("radio", { name: "Синяя толстовка" })).toHaveAttribute("aria-checked", "true");
    await page.getByRole("button", { name: "Дальше" }).click();
    await expect(page.getByRole("heading", { name: "Выбери ник" })).toBeVisible();
    const first = await page.getByTestId("suggested-nickname").textContent();
    await page.getByRole("button", { name: "Другой вариант" }).click();
    await expect(page.getByTestId("suggested-nickname")).not.toHaveText(first ?? "");

    // Свой ник: правила видны сразу
    await page.getByRole("button", { name: "Хочу свой ник" }).click();
    const own = page.getByLabel("Твой ник");
    await own.fill("ab");
    await expect(page.getByText(`Ник должен быть от ${profile.nickname.minLength}`)).toBeVisible();
    await expect(page.getByRole("button", { name: "Готово" })).toBeDisabled();
    await own.fill("Тихий Лис");
    await expect(page.getByText("Можно только буквы, цифры и «_».")).toBeVisible();

    // Занятый ник (без учёта регистра) — ошибка сервера
    const other = await apiPlayer(browser, "char-other");
    const taken = `Занят_${nickSuffix()}`;
    sql(`update profiles set nickname = '${taken}', "nicknameLower" = lower('${taken}'), "nicknameKey" = lower('${taken}'),
         "nicknameStatus" = 'APPROVED' where "userId" = '${userIdOf(other.email)}'`);
    await other.context.close();
    await own.fill(taken.toUpperCase());
    await page.getByRole("button", { name: "Готово" }).click();
    await expect(page.getByText("Этот ник уже занят. Выбери другой.")).toBeVisible();

    const nick = `Енот_${nickSuffix()}`;
    await own.fill(nick);
    await page.getByRole("button", { name: "Готово" }).click();
    await expect(page.getByRole("heading", { name: `Привет, ${nick}!` })).toBeVisible();
    await expect(page.getByTestId("character-coins")).toContainText(`+${coins.characterCreated}`);
    await page.getByRole("link", { name: "На главную" }).click();
    await expect(page).toHaveURL(`${BASE}/`);

    expect(sql(`select coins from wallets where "userId" = '${id}'`)[0]).toBe(String(coins.characterCreated));
    expect(sql(`select "baseLook"->>'top' from profiles where "userId" = '${id}'`)[0]).toBe("blue");
    expect(sql(`select "nicknameKey" from profiles where "userId" = '${id}'`)[0]).toBe(nick.toLowerCase());
    // Повторный заход на /character — уже создан, дальше по шагам
    await page.goto("/character");
    await expect(page).toHaveURL(`${BASE}/`);
    await player.context.close();
  });

  test("повторный вызов создания и параллельные запросы — монеты один раз", async ({ browser }) => {
    const player = await apiPlayer(browser, "char-race", { character: false });
    const id = userIdOf(player.email);
    const page = await player.context.newPage();
    await page.goto("/character");
    await page.getByRole("button", { name: "Дальше" }).click();
    const action = await captureAction(page, () => page.getByRole("button", { name: "Готово" }).click());
    const look = { skin: "dark", hair: "black", top: "red" };
    const results = await Promise.all(
      [1, 2, 3].map(() => callAction(player.request, action, [{ look, nickname: `Гонка_${nickSuffix()}` }])),
    );
    for (const r of results) expect(r.status()).toBe(200);
    expect(sql(`select coins from wallets where "userId" = '${id}'`)[0]).toBe(String(coins.characterCreated));
    expect(sql(`select count(*) from ledger_entries where "userId" = '${id}' and "idempotencyKey" = 'character_created'`)[0]).toBe("1");
    // Подделанный образ — понятная ошибка, ничего не меняется
    const bad = await callAction(player.request, action, [{ look: { skin: "#000", hair: "black", top: "red" }, nickname: "Хакер_1" }]);
    expect(await bad.text()).toContain("Неверные данные");
    await player.context.close();
  });

  test("профиль: персонаж в шапке, «Изменить образ» без ника и монет", async ({ browser }) => {
    const player = await apiPlayer(browser, "char-edit");
    const id = userIdOf(player.email);
    const page = await player.context.newPage();
    await page.goto("/profile");
    await expect(page.getByTestId("profile-hero").getByTestId("character-figure")).toBeVisible();
    await page.getByRole("link", { name: "Изменить образ" }).click();
    await expect(page.getByRole("heading", { name: "Изменить образ" })).toBeVisible();
    await expect(page.getByText("Выбери ник")).toHaveCount(0);
    await page.getByRole("radio", { name: "Светлые волосы" }).click();
    await page.getByRole("button", { name: "Сохранить образ" }).click();
    await expect(page).toHaveURL(/\/profile$/);
    expect(sql(`select "baseLook"->>'hair' from profiles where "userId" = '${id}'`)[0]).toBe("blond");
    expect(sql(`select coins from wallets where "userId" = '${id}'`)[0]).toBe("0");
    await player.context.close();
  });

  test("помощник: на Главной персонажа нет, режим «Скрыть» сохраняется; API образа — только свой", async ({ browser, request }) => {
    expect((await request.get("/api/character")).status()).toBe(401);
    const player = await apiPlayer(browser, "char-buddy");
    const own = await player.request.get("/api/character");
    expect(own.status()).toBe(200);
    expect((await own.json()).look).toMatchObject({ skin: "beige", hairStyle: "short", topStyle: "hoodie" });

    const page = await player.context.newPage();
    await page.goto("/");
    await expect(page.getByTestId("streak-card")).toBeVisible();
    await expect(page.getByTestId("character-figure")).toHaveCount(0);
    await expect(page.getByTestId("companion")).toHaveCount(0);

    await page.goto("/profile/settings");
    const hide = page.getByTestId("companion-mode").getByRole("radio", { name: "Скрыть" });
    await hide.click();
    await expect(hide).toHaveAttribute("aria-checked", "true");
    await page.reload();
    await expect(page.getByTestId("companion-mode").getByRole("radio", { name: "Скрыть" })).toHaveAttribute("aria-checked", "true");
    await player.context.close();
  });
});

test.describe("настройки", () => {
  test("ник: смена, потом «Ник можно сменить <дата>»", async ({ browser }) => {
    const player = await apiPlayer(browser, "settings-nick");
    const page = await player.context.newPage();
    await page.goto("/profile");
    await page.getByRole("link", { name: "Настройки" }).click();
    await expect(page.getByRole("heading", { name: "Настройки" })).toBeVisible();
    await expect(page.getByText("Москва, UTC+3")).toBeVisible();
    for (const soon of ["Приватность", "Безопасность", "Мой маршрут", "Родитель"]) {
      await expect(page.getByRole("heading", { name: soon })).toBeVisible();
    }
    await expect(page.getByText("Копия моих данных")).toBeVisible();

    await page.getByTestId("nickname-row").click();
    await expect(page.getByRole("heading", { name: "Смена ника" })).toBeVisible();
    const nick = `Сова_${nickSuffix()}`;
    await page.getByLabel("Новый ник").fill(nick);
    await page.getByRole("button", { name: "Сохранить ник" }).click();
    await expect(page).toHaveURL(/\/profile\/settings$/);
    await expect(page.getByTestId("nickname-row")).toContainText(nick);
    await expect(page.getByTestId("nickname-row")).toContainText("Ник можно сменить");
    // Прямой переход на смену — тоже только дата
    await page.goto("/profile/settings/nickname");
    await expect(page.getByRole("status")).toContainText("Ник можно сменить");
    await expect(page.getByRole("button", { name: "Сохранить ник" })).toHaveCount(0);
    await player.context.close();
  });

  test("удаление: подтверждение → экран с датой при входе → отмена", async ({ browser }) => {
    const player = await apiPlayer(browser, "delete-undo");
    const id = userIdOf(player.email);
    const page = await player.context.newPage();
    await page.goto("/profile/settings");
    await page.getByRole("link", { name: /Удалить аккаунт/ }).click();
    await expect(page.getByRole("heading", { name: "Удалить аккаунт?" })).toBeVisible();
    await page.getByRole("button", { name: "Удалить аккаунт" }).click();
    await expect(page).toHaveURL(/\/account-deletion/);
    await expect(page.getByTestId("deletion-date")).toContainText("Аккаунт будет удалён");

    // Пока удаление не отменено — любая страница ведёт сюда, API закрыт
    await page.goto("/market");
    await expect(page).toHaveURL(/\/account-deletion/);
    const res = await order(player.request, { secid: "SBER", side: "BUY", lots: 1 });
    expect(res.status()).toBe(403);
    expect((await res.json()).error.code).toBe("ACCOUNT_DELETION_PENDING");

    await page.getByRole("button", { name: "Отменить удаление" }).click();
    await expect(page.getByRole("heading", { name: "Главная" })).toBeVisible();
    expect(sql(`select "deletionRequestedAt" is null from profiles where "userId" = '${id}'`)[0]).toBe("t");
    await player.context.close();
  });

  test("без входа настройки и экран удаления закрыты", async ({ browser }) => {
    const anon = await browser.newContext({ baseURL: BASE });
    for (const path of ["/profile/settings", "/profile/settings/nickname", "/profile/look", "/character", "/account-deletion"]) {
      const res = await anon.request.get(path, { maxRedirects: 0 });
      expect(res.status(), path).toBeGreaterThanOrEqual(300);
      expect(res.headers().location, path).toContain("/login");
    }
    await anon.close();
  });
});
