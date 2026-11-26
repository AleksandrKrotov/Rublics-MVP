import { expect, test } from "@playwright/test";
import { auth } from "../../src/config/economy";
import { BASE, loginViaUi, sql, uniqueEmail } from "./helpers";

// Экран входа: подсказка про «Спам», кнопка повторной отправки во время паузы и лимиты отправки кодов.
test.describe("вход: отправка кода", () => {
  test("экран кода: подсказка про «Спам», «Отправить ещё раз» недоступна без отсчёта", async ({ page }) => {
    const email = uniqueEmail("login-screen");
    await page.goto("/login");
    await page.getByLabel("Почта").fill(email);
    await page.getByRole("button", { name: "Получить код" }).click();
    await expect(page.getByText("Введи код из письма")).toBeVisible();
    await expect(page.getByText("Проверьте папку „Спам“")).toBeVisible();

    const resend = page.getByRole("button", { name: "Отправить ещё раз" });
    await expect(resend).toBeDisabled();
    await expect(page.getByText("Можно запросить новый код через минуту")).toBeVisible();
    await expect(page.getByText(/\d+ сек/)).toHaveCount(0);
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
