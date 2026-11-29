// Слайды до входа («00»–«00.3»), вступительный опрос («0.1»), результат («0.2»–«0.2.2»), «Мой маршрут».
import { expect, test } from "@playwright/test";
import { surveyQuestions } from "../../src/content/onboarding-survey";
import { apiPlayer, BASE, callAction, captureAction, DEFAULT_LOOK, order, sql, userIdOf } from "./helpers";
import { answerSurvey, EXPERIMENTER_ADVANCED, STRATEGIST_BEGINNER } from "./survey-helpers";

const HOME = `${BASE}/`;
const profileOf = (id: string) =>
  sql(
    `select coalesce("surveyStyle"::text, '-') || '|' || coalesce("knowledgeLevel"::text, '-') || '|' ||
       coalesce(extract(epoch from "onboardingDoneAt")::text, '-') from profiles where "userId" = '${id}'`,
  )[0].split("|");

test.describe("слайды до входа", () => {
  test("видит только незалогиненный; свайп листает; вошедшего — на Главную", async ({ browser }) => {
    const anon = await browser.newContext({ ...test.info().project.use, baseURL: BASE });
    const page = await anon.newPage();
    await page.goto("/");
    await expect(page).toHaveURL(/\/start$/);
    // Пролистывание: прокрутка ленты слайдов (свайп на телефоне)
    const slides = page.getByTestId("start-slides");
    await expect(slides).toHaveAttribute("data-ready", "true");
    await page.evaluate(() => {
      const el = document.querySelector('[data-testid="start-slides"] > div') as HTMLElement;
      el.scrollTo({ left: el.clientWidth * 2 });
    });
    await expect(slides).toHaveAttribute("data-slide", "2");
    await expect(page.getByRole("heading", { name: "Настоящая биржа" })).toBeVisible();
    await anon.close();

    const player = await apiPlayer(browser, "slides-in");
    const p = await player.context.newPage();
    await p.goto("/start");
    await expect(p).toHaveURL(HOME);
    await expect(p.getByRole("heading", { name: "Главная" })).toBeVisible();
    await player.context.close();
  });
});

test.describe("вступительный опрос", () => {
  test("«Пропустить»: дальше персонаж, результата нет, опрос больше не навязывается", async ({ browser }) => {
    const player = await apiPlayer(browser, "survey-skip", { character: false, onboarding: false });
    const id = userIdOf(player.email);
    const page = await player.context.newPage();
    // Новый игрок после /welcome: персонаж закрыт до опроса
    await page.goto("/character");
    await expect(page).toHaveURL(/\/survey$/);
    await expect(page.getByRole("button", { name: "Продолжить" })).toBeDisabled();
    await page.getByRole("button", { name: "Пропустить" }).click();
    await expect(page).toHaveURL(/\/character$/);
    const [style, , done] = profileOf(id);
    expect(style).toBe("-");
    expect(done).not.toBe("-");

    // Опрос и результат больше не открываются — без циклов, дальше по шагам
    await page.goto("/survey");
    await expect(page).toHaveURL(/\/character$/);
    await page.goto("/survey/result");
    await expect(page).toHaveURL(/\/character$/);

    // Персонаж создан → Главная; опрос доступен только из «Мой маршрут»
    sql(`update profiles set "baseLook" = '${DEFAULT_LOOK}' where "userId" = '${id}'`);
    await page.goto("/survey");
    await expect(page).toHaveURL(HOME);
    await page.goto("/profile/settings");
    await expect(page.getByTestId("route-row")).toContainText("Опрос не пройден");
    await page.getByTestId("route-row").click();
    await expect(page.getByTestId("route-empty")).toBeVisible();
    await expect(page.getByRole("link", { name: "Пройти опрос" })).toBeVisible();
    await player.context.close();
  });

  test("старый игрок (прошёл прежний тест): опрос не навязывается — с персонажем и без", async ({ browser }) => {
    const withChar = await apiPlayer(browser, "survey-old");
    const page = await withChar.context.newPage();
    for (const path of ["/", "/survey", "/survey/result"]) {
      await page.goto(path);
      await expect(page, path).toHaveURL(HOME);
    }
    await expect(page.getByRole("heading", { name: "Главная" })).toBeVisible();
    await withChar.context.close();

    const noChar = await apiPlayer(browser, "survey-old-nochar", { character: false });
    const p2 = await noChar.context.newPage();
    for (const path of ["/", "/market", "/survey", "/survey/result"]) {
      await p2.goto(path);
      await expect(p2, path).toHaveURL(/\/character$/);
    }
    await noChar.context.close();
  });

  test("новый игрок без опроса: игра закрыта (страницы → /survey, API → 403)", async ({ browser }) => {
    const player = await apiPlayer(browser, "survey-gate", { onboarding: false });
    const res = await order(player.request, { secid: "SBER", side: "BUY", lots: 1 });
    expect(res.status()).toBe(403);
    expect((await res.json()).error.code).toBe("ONBOARDING_REQUIRED");
    const page = await player.context.newPage();
    for (const path of ["/", "/profile/settings/route", "/survey/result"]) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/survey$/);
    }
    await player.context.close();
  });

  test("«Мой маршрут» → «Пройти опрос заново»: новый результат, шаг входа не трогается", async ({ browser }) => {
    const player = await apiPlayer(browser, "survey-again");
    const id = userIdOf(player.email);
    const doneBefore = profileOf(id)[2];
    const page = await player.context.newPage();
    // Прошлые экраны остаются в DOM скрытыми (Cache Components) — смотрим только видимый
    const visible = (id: string) => page.getByTestId(id).filter({ visible: true });

    await page.goto("/profile/settings/route");
    await page.getByRole("link", { name: "Пройти опрос" }).click();
    await expect(page).toHaveURL(/\/survey\?again=1/);
    // «Пропустить» при повторе — обратно в маршрут, ничего не меняется
    await page.getByRole("button", { name: "Пропустить" }).click();
    await expect(page).toHaveURL(/\/profile\/settings\/route$/);
    expect(profileOf(id)[0]).toBe("-");

    await page.getByRole("link", { name: "Пройти опрос" }).click();
    await answerSurvey(page, STRATEGIST_BEGINNER);
    await expect(visible("survey-style")).toContainText("Стратег");
    await expect(visible("survey-level")).toContainText("Новичок");
    await page.getByRole("link", { name: "Готово" }).click();
    await expect(page).toHaveURL(/\/profile\/settings\/route$/);
    await expect(visible("survey-style")).toContainText("Стратег");

    await page.getByRole("link", { name: "Пройти опрос заново" }).click();
    await answerSurvey(page, EXPERIMENTER_ADVANCED);
    await expect(visible("survey-style")).toContainText("Экспериментатор");
    await expect(visible("survey-level")).toContainText("Продвинутый");
    expect(profileOf(id)).toEqual(["EXPERIMENTER", "ADVANCED", doneBefore]);

    await page.goto("/profile/settings");
    await expect(page.getByTestId("route-row")).toContainText("Экспериментатор");
    await expect(page.getByTestId("route-row")).toContainText("Продвинутый");
    await player.context.close();
  });

  test("ответы считает сервер: подменённые и неполные — отказ", async ({ browser }) => {
    const player = await apiPlayer(browser, "survey-tamper", { onboarding: false });
    const id = userIdOf(player.email);
    const page = await player.context.newPage();
    await page.goto("/survey");
    // Доходим до последнего вопроса и перехватываем отправку
    for (const [i, q] of surveyQuestions.entries()) {
      await page.getByRole("button", { name: q.options[0] }).click();
      if (i < surveyQuestions.length - 1) await page.getByRole("button", { name: "Продолжить" }).click();
    }
    const action = await captureAction(page, () => page.getByRole("button", { name: "Узнать результат" }).click());

    const bad = [
      [[0], [0, 9], [0], [0], [0], [0], [0]], // исключающий вариант вместе с другим
      [[0, 1], [0], [0], [0], [0], [0], [0]], // два ответа в одиночном вопросе
      [[7], [0], [0], [0], [0], [0], [0]], // нет такого варианта
      [[0], [0], [0]], // не все вопросы
    ];
    for (const picks of bad) {
      const res = await callAction(player.request, action, [{ picks, next: null }]);
      expect(res.status()).toBeLessThan(500);
    }
    expect(profileOf(id)).toEqual(["-", "-", "-"]);
    await player.context.close();
  });
});
