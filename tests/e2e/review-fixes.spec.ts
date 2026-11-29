// Регрессионные сценарии на находки код-ревью (номера — из отчёта ревью).
import { expect, test } from "@playwright/test";
import {
  apiPlayer,
  BASE,
  callAction,
  captureAction,
  checkLegalConsent,
  otpBody,
  nickSuffix,
  order,
  randomUUID,
  setMarketOpen,
  sql,
  uniqueEmail,
  userIdOf,
} from "./helpers";

test.describe("исправления по ревью", () => {
  test.beforeAll(() => setMarketOpen(true));
  test.afterAll(() => setMarketOpen(null));

  test("№6: профиль не создался при регистрации — игрок не застревает, всё восстанавливается", async ({ browser }) => {
    const player = await apiPlayer(browser, "noprofile", { consent: false, onboarding: false });
    const id = userIdOf(player.email);
    // Имитируем упавший хук регистрации: нет профиля, кошелька, стрика и портфеля
    sql(`delete from portfolios where "userId" = '${id}'`);
    sql(`delete from profiles where "userId" = '${id}'`);
    sql(`delete from wallets where "userId" = '${id}'`);
    sql(`delete from streaks where "userId" = '${id}'`);

    const page = await player.context.newPage();
    await page.goto("/");
    await expect(page).toHaveURL(/\/welcome/);
    await expect(page.getByRole("heading", { name: "Добро пожаловать!" })).toBeVisible();
    await page.getByText("Мне исполнилось 14 лет").click();
    await checkLegalConsent(page);
    await page.getByRole("button", { name: "Продолжить" }).click();
    // Профиль создан заново — следующий шаг входа: вступительный опрос
    await expect(page).toHaveURL(/\/survey/);

    expect(sql(`select count(*) from profiles where "userId" = '${id}'`)[0]).toBe("1");
    expect(sql(`select cash from portfolios where "userId" = '${id}'`)[0]).toBe("100000.00");
    expect(sql(`select count(*) from ledger_entries where "userId" = '${id}' and source = 'START_CAPITAL'`)[0]).toBe("1");
    await player.context.close();
  });

  test("№8: повтор clientOrderId с другими параметрами — 409, с теми же — та же сделка", async ({ browser }) => {
    const player = await apiPlayer(browser, "replay");
    const clientOrderId = randomUUID();
    expect((await order(player.request, { secid: "SBER", side: "BUY", lots: 1, clientOrderId })).status()).toBe(201);

    for (const changed of [{ lots: 2 }, { side: "SELL" }, { secid: "GAZP" }]) {
      const res = await order(player.request, { secid: "SBER", side: "BUY", lots: 1, clientOrderId, ...changed });
      expect(res.status(), JSON.stringify(changed)).toBe(409);
      expect((await res.json()).error.code).toBe("ORDER_KEY_REUSED");
    }
    const same = await order(player.request, { secid: "SBER", side: "BUY", lots: 1, clientOrderId });
    expect(same.status()).toBe(200);
    expect((await same.json()).replayed).toBe(true);
    await player.context.close();
  });

  test("№9: без согласия доступен только /welcome — сделки, графики, ник, избранное закрыты", async ({ browser }) => {
    // Шаблон действия «избранное» берём у обычного игрока (id действия общий для всех)
    const ready = await apiPlayer(browser, "ready-fav");
    const readyPage = await ready.context.newPage();
    await readyPage.goto("/market/SBER");
    const favorite = await captureAction(readyPage, () =>
      readyPage.getByRole("button", { name: "Добавить в избранное" }).click(),
    );
    await ready.context.close();

    const player = await apiPlayer(browser, "noconsent", { consent: false, onboarding: false });
    const id = userIdOf(player.email);

    const res = await order(player.request, { secid: "SBER", side: "BUY", lots: 1 });
    expect(res.status()).toBe(403);
    expect((await res.json()).error.code).toBe("CONSENT_REQUIRED");
    expect((await player.request.get("/api/market/SBER/bars?tf=day")).status()).toBe(403);

    const page = await player.context.newPage();
    await page.goto("/profile/settings/nickname");
    await expect(page).toHaveURL(/\/welcome/);

    await callAction(player.request, favorite, [{ secid: "SBER", favorite: true }]);
    expect(sql(`select count(*) from favorites where "userId" = '${id}'`)[0]).toBe("0");
    expect(sql(`select count(*) from trades t join portfolios p on p.id = t."portfolioId" where p."userId" = '${id}'`)[0]).toBe("0");
    await player.context.close();
  });

  test("№9: согласие есть, опрос не закрыт — сделки и ник закрыты до опроса", async ({ browser }) => {
    const player = await apiPlayer(browser, "notest", { consent: true, onboarding: false });
    const res = await order(player.request, { secid: "SBER", side: "BUY", lots: 1 });
    expect(res.status()).toBe(403);
    expect((await res.json()).error.code).toBe("ONBOARDING_REQUIRED");
    const page = await player.context.newPage();
    await page.goto("/profile/settings/nickname");
    await expect(page).toHaveURL(/\/survey/);
    await player.context.close();
  });

  test("№10: «%» в адресе бумаги — 404, а не ошибка сервера", async ({ browser }) => {
    const player = await apiPlayer(browser, "baduri");
    const page = await player.context.newPage();
    // Next.js уже раскодирует %25 → «%», повторный decodeURIComponent("%") падал с URIError
    // Страница отдаётся потоком (Suspense), поэтому код ответа 200 — проверяем содержимое
    for (const url of ["/market/%25", "/market/50%25off", "/market/%25/trade"]) {
      await page.goto(url);
      await expect(page.getByRole("heading", { name: "Такой страницы нет" }), url).toBeVisible();
    }
    await player.context.close();
  });

  test("№10: подделанные данные в действии — понятная ошибка, а не 500", async ({ browser }) => {
    const player = await apiPlayer(browser, "tamper", { consent: false, onboarding: false });
    const page = await player.context.newPage();
    await page.goto("/welcome");
    await page.route("**/welcome", async (route) => {
      const req = route.request();
      if (req.method() === "POST" && req.headers()["next-action"]) {
        await route.continue({ postData: JSON.stringify(["мусор"]) });
      } else {
        await route.continue();
      }
    });
    await page.getByText("Мне исполнилось 14 лет").click();
    await checkLegalConsent(page);
    const [response] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === "POST" && Boolean(r.request().headers()["next-action"])),
      page.getByRole("button", { name: "Продолжить" }).click(),
    ]);
    expect(response.status()).toBe(200);
    await expect(page.getByText("Неверные данные. Обнови страницу и попробуй ещё раз.")).toBeVisible();
    await player.context.close();
  });

  test("№11: два параллельных запроса смены ника — меняется только один раз", async ({ browser }) => {
    const player = await apiPlayer(browser, "nickrace");
    const id = userIdOf(player.email);
    // Ник уже выбран, с прошлой смены прошло больше 30 дней — менять можно один раз
    sql(`update profiles set "nicknameStatus" = 'APPROVED', nickname = 'Старый_Ник', "nicknameLower" = 'старый_ник',
         "nicknameChangedAt" = now() - interval '31 days' where "userId" = '${id}'`);
    const page = await player.context.newPage();
    await page.goto("/profile/settings/nickname");
    await page.getByLabel("Новый ник").fill(`Пробный_${nickSuffix()}`);
    const action = await captureAction(page, () => page.getByRole("button", { name: "Сохранить ник" }).click());

    const results = await Promise.all([
      callAction(player.request, action, [`Тихий_${nickSuffix()}`]),
      callAction(player.request, action, [`Смелый_${nickSuffix()}`]),
    ]);
    const bodies = await Promise.all(results.map((r) => r.text()));
    // Ответ успешной смены — страница настроек (там тоже «Ник можно сменить …»), поэтому ищем именно ошибку действия
    const rejected = bodies.filter((b) => /"error":"Ник (можно сменить|только что изменился)/.test(b)).length;
    expect(rejected).toBe(1);
    await player.context.close();
  });

  test("№12: параллельные запросы кода на одну почту — отправляется один", async () => {
    // Настоящий параллелизм: отдельные соединения через fetch. Гонка плавающая,
    // поэтому несколько залпов — на старом коде хотя бы в одном уходило несколько кодов.
    // Всего 30 запросов: лимит Better Auth по IP — 100 в минуту на весь прогон тестов.
    for (let burst = 0; burst < 3; burst++) {
      const email = uniqueEmail(`otp-race${burst}`);
      const statuses = await Promise.all(
        Array.from({ length: 10 }, () =>
          fetch(`${BASE}/api/auth/email-otp/send-verification-otp`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Origin: BASE },
            body: JSON.stringify(otpBody(email)),
          }).then((r) => r.status),
        ),
      );
      expect(statuses.filter((s) => s === 200), `залп ${burst + 1}`).toHaveLength(1);
      expect(statuses.filter((s) => s === 429), `залп ${burst + 1}`).toHaveLength(9);
    }
  });
});
