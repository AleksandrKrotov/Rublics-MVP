import { expect, test, type Page } from "@playwright/test";
import { apiPlayer, BASE } from "./helpers";

// Экран загрузки: в любой момент видна ровно одна надпись — в Chromium и WebKit (Safari),
// с анимацией и с «уменьшить движение». Страница /e2e/splash — тестовая (E2E_TEST_HOOKS, только localhost).

const FIRST = "Покупай акции";

/** Какие надписи видны сейчас (opacity > 0 и visibility: visible). */
function visibleCaptions(page: Page) {
  return page.locator(".splash-caption").evaluateAll((els) =>
    els
      .filter((e) => {
        const cs = getComputedStyle(e);
        return Number(cs.opacity) > 0 && cs.visibility === "visible";
      })
      .map((e) => e.textContent ?? ""),
  );
}

for (const width of [393, 440]) {
  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    test(`ширина ${width}, движение: ${reducedMotion} — видна ровно одна надпись`, async ({ browser }, testInfo) => {
      const player = await apiPlayer(browser, "splash");
      const storageState = await player.context.storageState();
      await player.context.close();

      // Устройство проекта (Pixel 7 / iPhone 17 Pro Max) + нужная ширина и настройка движения
      const context = await browser.newContext({
        ...testInfo.project.use,
        baseURL: BASE,
        storageState,
        viewport: { width, height: 900 },
        reducedMotion,
      });
      const page = await context.newPage();
      await page.goto("/e2e/splash");
      await expect(page.locator(".splash-caption")).toHaveCount(5);

      const seen = new Set<string>();
      // Цикл надписей — 8 с; смотрим чуть больше одного цикла
      for (let t = 0; t < 9_000; t += 250) {
        const visible = await visibleCaptions(page);
        expect(visible, `через ${t} мс: ${visible.join(" / ")}`).toHaveLength(1);
        seen.add(visible[0]);
        await page.waitForTimeout(250);
      }

      if (reducedMotion === "reduce") {
        // Без анимации — всё время первая надпись
        expect([...seen]).toEqual([FIRST]);
        const animation = await page.locator(".splash-caption").first().evaluate((e) => getComputedStyle(e).animationName);
        expect(animation).toBe("none");
      } else {
        // Анимация действительно идёт: надписи сменяют друг друга
        expect(seen.size).toBeGreaterThanOrEqual(4);
      }
      await context.close();
    });
  }
}
