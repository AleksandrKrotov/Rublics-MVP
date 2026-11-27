import { expect, test } from "@playwright/test";
import { auth } from "../../src/config/economy";
import { BASE, checkLegalConsent, loginCode, loginViaUi, sql, uniqueEmail, userIdOf } from "./helpers";

const SEND_PATH = "/api/auth/email-otp/send-verification-otp";

// Экран входа (макет «0 · Вход по почте»): обязательные галочки, запись согласия, таймер повторной отправки, лимиты.
test.describe("вход: отправка кода", () => {
  test("без обеих галочек код не отправляется", async ({ page }) => {
    const email = uniqueEmail("login-consent-required");
    let sent = 0;
    page.on("request", (r) => {
      if (r.url().includes(SEND_PATH)) sent++;
    });
    await page.goto("/login");
    await page.getByLabel("Электронная почта").fill(email);
    const submit = page.getByRole("button", { name: "Получить код" });
    await expect(submit).toHaveAttribute("aria-disabled", "true");
    await submit.click({ force: true }); // aria-disabled: кнопка нажимается, но показывает подсказку
    await expect(page.getByText("Отметь оба пункта, чтобы получить код")).toBeVisible();

    // Одной галочки мало — и любой из двух
    const terms = page.getByRole("checkbox", { name: "Принимаю Пользовательское соглашение и Политику конфиденциальности" });
    const pd = page.getByRole("checkbox", { name: "Даю согласие на обработку персональных данных" });
    await terms.click();
    await expect(terms).toHaveAttribute("aria-checked", "true");
    await submit.click({ force: true }); // aria-disabled: кнопка нажимается, но показывает подсказку
    await terms.click();
    await pd.click();
    await submit.click({ force: true }); // aria-disabled: кнопка нажимается, но показывает подсказку
    await expect(page.getByText("Отметь оба пункта, чтобы получить код")).toBeVisible();
    expect(sent).toBe(0);
    expect(sql(`select count(*) from users where email = '${email}'`)[0]).toBe("0");

    // Ссылки ведут на документы
    await expect(page.getByRole("link", { name: "Пользовательское соглашение" })).toHaveAttribute("href", "/legal/terms");
    await expect(page.getByRole("link", { name: "Политику конфиденциальности" })).toHaveAttribute("href", "/legal/privacy");
    await expect(page.getByRole("link", { name: "согласие на обработку персональных данных" })).toHaveAttribute("href", "/legal/consent");

    await terms.click();
    await expect(submit).not.toHaveAttribute("aria-disabled", "true");
    await submit.click();
    await expect(page.getByText("Введи код из письма")).toBeVisible();
    expect(sent).toBe(1);
  });

  test("после входа в БД — согласие с тремя документами: дата, время и версия", async ({ page }) => {
    const email = uniqueEmail("login-consent-saved");
    const before = Date.now();
    await loginViaUi(page, email);
    await expect(page).toHaveURL(/\/welcome/);
    const id = userIdOf(email);
    await expect
      .poll(() => sql(`select document || ':' || version from consent_records where "userId" = '${id}' order by document::text`))
      .toEqual([`PERSONAL_DATA:${auth.consentVersion}`, `PRIVACY:${auth.consentVersion}`, `TERMS:${auth.consentVersion}`]);
    const acceptedAt = Number(sql(`select extract(epoch from min("acceptedAt")) * 1000 from consent_records where "userId" = '${id}'`)[0]);
    expect(acceptedAt).toBeGreaterThanOrEqual(before - 60_000);
    expect(sql(`select "consentVersion", "consentAcceptedAt" is not null from profiles where "userId" = '${id}'`)[0]).toBe(`${auth.consentVersion}|t`);
    // /welcome спрашивает только возраст
    await expect(page.getByRole("checkbox")).toHaveCount(1);
    await expect(page.getByRole("checkbox", { name: "Мне есть 14 лет" })).toBeVisible();
  });

  test("действие согласия без галочек — отказ, в БД ничего", async ({ page }) => {
    const email = uniqueEmail("login-consent-tamper");
    await page.goto("/login");
    await page.getByLabel("Электронная почта").fill(email);
    await checkLegalConsent(page);
    // Подменяем аргументы действия: галочки «не отмечены»
    await page.route("**/login**", async (route) => {
      const req = route.request();
      if (req.method() === "POST" && req.headers()["next-action"]) {
        await route.continue({ postData: JSON.stringify([{ termsAccepted: false, personalDataAccepted: true }]) });
      } else {
        await route.continue();
      }
    });
    await page.getByRole("button", { name: "Получить код" }).click();
    await page.getByRole("textbox", { name: "Код из письма" }).fill(await loginCode(email));
    await expect(page).toHaveURL(/\/welcome/);
    const id = userIdOf(email);
    expect(sql(`select count(*) from consent_records where "userId" = '${id}'`)[0]).toBe("0");
    // Согласие спросит /welcome
    await expect(page.getByRole("checkbox", { name: "Даю согласие на обработку персональных данных" })).toBeVisible();
  });

  test("экран кода: таймер повторной отправки по настоящей паузе, подсказка про «Спам»", async ({ page }) => {
    const email = uniqueEmail("login-screen");
    await page.clock.install(); // часы идут как обычно, но их можно перемотать
    await page.goto("/login");
    await page.getByLabel("Электронная почта").fill(email);
    await checkLegalConsent(page);
    await page.getByRole("button", { name: "Получить код" }).click();
    await expect(page.getByText("Введи код из письма")).toBeVisible();
    await expect(page.getByText("Письма нет? Проверь папку «Спам».")).toBeVisible();
    await expect(page.getByText(/Отправили 6 цифр на e•••@rublics\.test/)).toBeVisible();

    const timer = page.getByTestId("resend-timer");
    await expect(timer).toHaveText(/^Отправить ещё раз можно через [01]:\d\d$/);
    const first = await timer.textContent();
    await expect(timer).not.toHaveText(first!, { timeout: 3_000 }); // тикает
    await expect(page.getByRole("button", { name: "Отправить ещё раз" })).toHaveCount(0);

    // Пауза закончилась — вместо таймера кнопка
    await page.clock.fastForward(auth.otpResendCooldownSeconds * 1000 + 2000);
    await expect(page.getByRole("button", { name: "Отправить ещё раз" })).toBeVisible();
  });

  test("документы открываются без входа", async ({ page }) => {
    for (const [slug, title] of [
      ["terms", "Пользовательское соглашение"],
      ["privacy", "Политика конфиденциальности"],
      ["consent", "Согласие на обработку персональных данных"],
    ]) {
      await page.goto(`/legal/${slug}`);
      await expect(page).toHaveURL(new RegExp(`/legal/${slug}$`));
      await expect(page.getByRole("heading", { name: title })).toBeVisible();
      await expect(page.getByText("Документ готовится и появится здесь до начала пилота")).toBeVisible();
    }
  });

  test("лимит по почте: 429 с понятным текстом, одинаковым для любой почты", async ({ request }) => {
    const email = uniqueEmail("login-limit");
    const [first] = auth.otpSendLimits.perEmail;
    // Исчерпанный час для этой почты (паузу в минуту здесь не ждём)
    const hour = first.windowSeconds;
    sql(
      `insert into otp_send_counters (key, "windowStart", count, "expiresAt")
       values ('email:${email}:${hour}', to_timestamp(floor(extract(epoch from now()) / ${hour}) * ${hour}),
               ${first.max}, now() + interval '${hour} seconds')`,
    );
    const res = await request.post(`${BASE}/api/auth/email-otp/send-verification-otp`, {
      data: { email, type: "sign-in" },
      headers: { Origin: BASE },
    });
    expect(res.status()).toBe(429);
    const body = await res.json();
    expect(body.code).toBe("SEND_LIMIT");
    expect(body.message).toBe("Слишком много запросов кода. Попробуй позже.");
    expect(JSON.stringify(body)).not.toContain(email);
  });

  test("повторный запрос на ту же почту в течение минуты — пауза", async ({ request }) => {
    const email = uniqueEmail("login-cooldown");
    const send = () =>
      request.post(`${BASE}/api/auth/email-otp/send-verification-otp`, {
        data: { email, type: "sign-in" },
        headers: { Origin: BASE },
      });
    expect((await send()).ok()).toBeTruthy();
    const again = await send();
    expect(again.status()).toBe(429);
    expect((await again.json()).message).toBe("Можно запросить новый код через минуту.");
  });

  test("вход по коду после всех проверок работает", async ({ page }) => {
    await loginViaUi(page, uniqueEmail("login-ok"));
    await expect(page).toHaveURL(/\/welcome/);
  });
});
