import { expect, test, type APIRequestContext } from "@playwright/test";
import { learning } from "../../src/config/economy";
import { apiPlayer, BASE, order, setMarketOpen, sql, userIdOf } from "./helpers";

// Обучение: награды через журнал (один раз, в том числе при двойных и параллельных запросах),
// проверка ответов на сервере, доступ к урокам и экзамену, стрик, открытие класса бумаг.

const LESSONS = ["what-is-exchange", "what-is-stock", "where-income-comes-from", "risk-and-diversification"];
const esc = (s: string) => s.replace(/'/g, "''");

/** Верные варианты вопросов (тестовые данные берём из БД: клиенту сервер их не отдаёт). */
function correctOptions(where: string): Map<string, string> {
  const rows = sql(
    `select q.id || '|' || o.id from questions q join question_options o on o."questionId" = q.id
     where o."isCorrect" and ${where}`,
  );
  return new Map(rows.map((r) => r.split("|") as [string, string]));
}
const lessonCorrect = (slug: string) => correctOptions(`q."lessonId" = (select id from lessons where slug = '${esc(slug)}')`);
const examCorrect = (block: string) => correctOptions(`q.kind = 'EXAM' and q."blockId" = (select id from learning_blocks where slug = '${esc(block)}')`);

type Started = { attemptId: string; questions: { id: string; options: { id: string; text: string }[] }[] };

async function start(request: APIRequestContext, kind: "TEST" | "EXAM", slug: string) {
  const res = await request.post("/api/learning/attempts", { data: { kind, slug } });
  return res;
}

/** Пройти попытку: wrong — сколько вопросов ответить неверно (с начала). Без finish. */
async function answerAll(request: APIRequestContext, a: Started, correct: Map<string, string>, wrong = 0) {
  for (const [i, q] of a.questions.entries()) {
    const right = correct.get(q.id)!;
    const optionId = i < wrong ? q.options.find((o) => o.id !== right)!.id : right;
    const res = await request.post(`/api/learning/attempts/${a.attemptId}/answers`, { data: { questionId: q.id, optionId } });
    expect(res.status()).toBe(200);
  }
}

async function passTest(request: APIRequestContext, slug: string, wrong = 0) {
  const res = await start(request, "TEST", slug);
  expect(res.status(), slug).toBe(200);
  const a = (await res.json()) as Started;
  await answerAll(request, a, lessonCorrect(slug), wrong);
  const fin = await request.post(`/api/learning/attempts/${a.attemptId}/finish`);
  expect(fin.status()).toBe(200);
  return fin.json();
}

const learningCoins = { bonus: learning.lessonTest.coinsBonus };
const ledger = (email: string, cond: string) =>
  Number(sql(`select count(*) from ledger_entries where "userId" = '${userIdOf(email)}' and ${cond}`)[0]);
const walletXp = (email: string) => Number(sql(`select xp from wallets where "userId" = '${userIdOf(email)}'`)[0]);

test.describe.serial("обучение", () => {
  test("урок дочитан: +10 XP один раз — и при повторе, и при 5 параллельных запросах", async ({ browser }) => {
    const p = await apiPlayer(browser, "learn-read");
    const results = await Promise.all(Array.from({ length: 5 }, () => p.request.post(`/api/learning/lessons/${LESSONS[0]}/read`)));
    expect(results.map((r) => r.status())).toEqual([200, 200, 200, 200, 200]);
    const xps = await Promise.all(results.map((r) => r.json().then((d) => d.xp as number)));
    expect(xps.sort()).toEqual([0, 0, 0, 0, 10]);
    expect((await (await p.request.post(`/api/learning/lessons/${LESSONS[0]}/read`)).json()).xp).toBe(0);
    expect(ledger(p.email, `"idempotencyKey" like 'lesson_read:%'`)).toBe(1);
    expect(walletXp(p.email)).toBe(10);
    // Кэш кошелька сходится с журналом
    expect(Number(sql(`select coalesce(sum(amount),0) from ledger_entries where "userId" = '${userIdOf(p.email)}' and currency = 'XP'`)[0])).toBe(10);
    await p.context.close();
  });

  test("тест: ответы проверяет сервер, ответ не переписать, XP по лучшему результату", async ({ browser }) => {
    const p = await apiPlayer(browser, "learn-test");
    const res = await start(p.request, "TEST", LESSONS[0]);
    const a = (await res.json()) as Started;
    expect(a.questions).toHaveLength(5);
    // Верные ответы клиенту не отдаются
    expect(JSON.stringify(a)).not.toMatch(/isCorrect|correct/i);

    const correct = lessonCorrect(LESSONS[0]);
    const q0 = a.questions[0];
    const wrong = q0.options.find((o) => o.id !== correct.get(q0.id))!.id;
    const first = await (await p.request.post(`/api/learning/attempts/${a.attemptId}/answers`, { data: { questionId: q0.id, optionId: wrong } })).json();
    expect(first).toMatchObject({ correct: false, correctOptionId: correct.get(q0.id) });
    expect(first.explanation).toBeTruthy();
    // Второй ответ на тот же вопрос — прежний результат
    const again = await (await p.request.post(`/api/learning/attempts/${a.attemptId}/answers`, { data: { questionId: q0.id, optionId: correct.get(q0.id) } })).json();
    expect(again).toMatchObject({ correct: false, optionId: wrong });

    // Не на все ответил — итога нет
    expect((await p.request.post(`/api/learning/attempts/${a.attemptId}/finish`)).status()).toBe(409);
    for (const q of a.questions.slice(1)) {
      await p.request.post(`/api/learning/attempts/${a.attemptId}/answers`, { data: { questionId: q.id, optionId: correct.get(q.id) } });
    }
    const r1 = await (await p.request.post(`/api/learning/attempts/${a.attemptId}/finish`)).json();
    expect(r1).toMatchObject({ correct: 4, total: 5, passed: true, firstAttempt: true, xp: 40, alreadyRewarded: false });
    // Повтор завершения — тот же итог, ничего нового
    expect(await (await p.request.post(`/api/learning/attempts/${a.attemptId}/finish`)).json()).toEqual(r1);

    // Пересдача на 5/5 — доначисляется только разница (+10 XP, бонус монет), без +20 за 5/5: попытка не первая
    const r2 = await passTest(p.request, LESSONS[0]);
    expect(r2).toMatchObject({ correct: 5, passed: true, firstAttempt: false, xp: 10, coins: learningCoins.bonus, alreadyRewarded: false });
    // Ещё одна 5/5 — уже ничего
    const r3 = await passTest(p.request, LESSONS[0]);
    expect(r3).toMatchObject({ correct: 5, firstAttempt: false, xp: 0, coins: 0, alreadyRewarded: true });
    expect(ledger(p.email, `"idempotencyKey" like 'lesson\\_test\\_xp:%'`)).toBe(5);
    expect(ledger(p.email, `"idempotencyKey" like 'lesson\\_test\\_perfect:%'`)).toBe(0);
    expect(walletXp(p.email)).toBe(50);
    await p.context.close();
  });

  test("XP по лучшему результату: 2/5 → 20, потом 5/5 → +30, потом 5/5 → 0; параллельные пересдачи не задваивают", async ({ browser }) => {
    const p = await apiPlayer(browser, "learn-best");
    expect(await passTest(p.request, LESSONS[0], 3)).toMatchObject({ correct: 2, passed: false, xp: 20, coins: 0 });
    // Две пересдачи на 5/5 параллельно: разница +30 начисляется ровно один раз
    const correct = lessonCorrect(LESSONS[0]);
    const attempts: Started[] = [];
    for (let i = 0; i < 2; i++) {
      const a = (await (await start(p.request, "TEST", LESSONS[0])).json()) as Started;
      await answerAll(p.request, a, correct);
      attempts.push(a);
    }
    const results = await Promise.all(attempts.map((a) => p.request.post(`/api/learning/attempts/${a.attemptId}/finish`).then((r) => r.json())));
    expect(results.map((r) => r.xp).sort()).toEqual([0, 30]);
    expect(await passTest(p.request, LESSONS[0])).toMatchObject({ correct: 5, xp: 0, alreadyRewarded: true });
    expect(walletXp(p.email)).toBe(50);
    expect(ledger(p.email, `"idempotencyKey" like 'lesson\\_test\\_xp:%'`)).toBe(5);
    // Монеты — тоже по лучшему: сдача и бонус по разу
    expect(ledger(p.email, `"idempotencyKey" like 'lesson\\_test\\_pass%'`)).toBe(2);
    await p.context.close();
  });

  test("параллельное завершение двух попыток — награда одна", async ({ browser }) => {
    const p = await apiPlayer(browser, "learn-race");
    const correct = lessonCorrect(LESSONS[0]);
    const attempts: Started[] = [];
    for (let i = 0; i < 3; i++) {
      const a = (await (await start(p.request, "TEST", LESSONS[0])).json()) as Started;
      await answerAll(p.request, a, correct);
      attempts.push(a);
    }
    const results = await Promise.all(attempts.map((a) => p.request.post(`/api/learning/attempts/${a.attemptId}/finish`).then((r) => r.json())));
    expect(results.filter((r) => r.xp > 0)).toHaveLength(1);
    expect(results.find((r) => r.xp > 0).xp).toBe(70);
    // 5 ступеней по 10 XP + бонус за 5/5 с первой попытки = 70; монеты — сдача и бонус
    expect(ledger(p.email, `"idempotencyKey" like 'lesson\\_test\\_xp:%'`)).toBe(5);
    expect(ledger(p.email, `"idempotencyKey" like 'lesson\\_test\\_perfect:%'`)).toBe(1);
    expect(ledger(p.email, `"idempotencyKey" like 'lesson\\_test\\_pass%'`)).toBe(2);
    expect(walletXp(p.email)).toBe(70);
    await p.context.close();
  });

  test("доступ: закрытый урок и экзамен — 409, чужая попытка — 404, без входа 401, чужой сайт 403", async ({ browser }) => {
    const p = await apiPlayer(browser, "learn-access");
    const other = await apiPlayer(browser, "learn-access2");
    // Второй урок закрыт, пока нет попытки теста первого
    const locked = await start(p.request, "TEST", LESSONS[1]);
    expect(locked.status()).toBe(409);
    expect((await locked.json()).error.code).toBe("LOCKED");
    expect((await p.request.post(`/api/learning/lessons/${LESSONS[1]}/read`)).status()).toBe(409);
    expect((await start(p.request, "EXAM", "basics")).status()).toBe(409);
    expect((await start(p.request, "TEST", "no-such-lesson")).status()).toBe(404);

    // Чужая попытка выглядит как несуществующая
    const a = (await (await start(p.request, "TEST", LESSONS[0])).json()) as Started;
    const q = a.questions[0];
    expect((await other.request.post(`/api/learning/attempts/${a.attemptId}/answers`, { data: { questionId: q.id, optionId: q.options[0].id } })).status()).toBe(404);
    expect((await other.request.post(`/api/learning/attempts/${a.attemptId}/finish`)).status()).toBe(404);
    // Вариант из другого вопроса — отказ
    const foreign = a.questions[1].options[0].id;
    expect((await p.request.post(`/api/learning/attempts/${a.attemptId}/answers`, { data: { questionId: q.id, optionId: foreign } })).status()).toBe(400);

    const anon = await browser.newContext({ baseURL: BASE, extraHTTPHeaders: { Origin: BASE } });
    expect((await anon.request.post("/api/learning/attempts", { data: { kind: "TEST", slug: LESSONS[0] } })).status()).toBe(401);
    await anon.close();
    const evil = await p.request.post("/api/learning/attempts", { data: { kind: "TEST", slug: LESSONS[0] }, headers: { Origin: "https://evil.example" } });
    expect(evil.status()).toBe(403);
    expect((await p.request.post("/api/learning/attempts", { data: { kind: "HACK", slug: "x" } })).status()).toBe(400);

    const noOnb = await apiPlayer(browser, "learn-noonb", { onboarding: false });
    expect((await noOnb.request.post(`/api/learning/lessons/${LESSONS[0]}/read`)).status()).toBe(403);
    await noOnb.context.close();
    await p.context.close();
    await other.context.close();
  });

  test("экзамен: после сдачи всех тестов; первая сдача — 100 XP и 10 000 ₽ один раз, «Награда за экзамен» в операциях", async ({ browser }) => {
    const p = await apiPlayer(browser, "learn-exam");
    for (const slug of LESSONS) await passTest(p.request, slug, slug === LESSONS[3] ? 2 : 0);
    // Последний тест не сдан (3/5) — экзамен закрыт
    expect((await start(p.request, "EXAM", "basics")).status()).toBe(409);
    await passTest(p.request, LESSONS[3]);

    const cashBefore = Number(sql(`select cash from portfolios where "userId" = '${userIdOf(p.email)}'`)[0]);
    const correct = examCorrect("basics");
    // Провал (6/10) — без награды
    const failed = (await (await start(p.request, "EXAM", "basics")).json()) as Started;
    await answerAll(p.request, failed, correct, 4);
    expect(await (await p.request.post(`/api/learning/attempts/${failed.attemptId}/finish`)).json()).toMatchObject({ passed: false, xp: 0, rubliks: 0 });

    // Две сдачи параллельно — награда одна
    const ok: Started[] = [];
    for (let i = 0; i < 2; i++) {
      const a = (await (await start(p.request, "EXAM", "basics")).json()) as Started;
      await answerAll(p.request, a, correct, 2); // 8/10 = 80% — сдан
      ok.push(a);
    }
    const results = await Promise.all(ok.map((a) => p.request.post(`/api/learning/attempts/${a.attemptId}/finish`).then((r) => r.json())));
    expect(results.every((r) => r.passed)).toBe(true);
    expect(results.filter((r) => r.rubliks === 10_000 && r.xp === 100)).toHaveLength(1);
    expect(ledger(p.email, `source = 'EXAM' and currency = 'RUBLIK'`)).toBe(1);
    expect(ledger(p.email, `source = 'EXAM' and currency = 'XP'`)).toBe(1);
    const cashAfter = Number(sql(`select cash from portfolios where "userId" = '${userIdOf(p.email)}'`)[0]);
    expect(cashAfter - cashBefore).toBe(10_000);

    const page = await p.context.newPage();
    await page.goto("/market/operations");
    await expect(page.getByText("Награда за экзамен")).toBeVisible();
    await page.goto("/learn");
    await expect(page.getByText("Экзамен блока")).toBeVisible();
    await expect(page.getByText("Сдан", { exact: true })).toBeVisible();
    await p.context.close();
  });

  test("стрик: учёба засчитывает день, биржа — нет", async ({ browser }) => {
    setMarketOpen(true);
    try {
      const trader = await apiPlayer(browser, "learn-trader");
      expect((await order(trader.request, { secid: "SBER", side: "BUY", lots: 1 })).status()).toBe(201);
      expect(sql(`select current from streaks where "userId" = '${userIdOf(trader.email)}'`)[0]).toBe("0");
      await trader.context.close();
    } finally {
      setMarketOpen(null);
    }
    const p = await apiPlayer(browser, "learn-streak");
    await p.request.post(`/api/learning/lessons/${LESSONS[0]}/read`);
    await passTest(p.request, LESSONS[0]);
    expect(sql(`select current || '|' || freezes from streaks where "userId" = '${userIdOf(p.email)}'`)[0]).toBe("1|0");
    expect(sql(`select count(*) from activity_days where "userId" = '${userIdOf(p.email)}'`)[0]).toBe("1");
    const page = await p.context.newPage();
    await page.goto("/learn");
    await expect(page.getByText("1 день")).toBeVisible();
    await p.context.close();
  });
});

test.describe.serial("обучение в браузере", () => {
  test("экран «Обучение», урок, тест с разбором, итоги, «Пройти ещё раз», новый уровень", async ({ browser }) => {
    const p = await apiPlayer(browser, "learn-ui");
    // Тестовые данные: почти 2-й уровень, чтобы итоги теста подняли уровень
    sql(`update wallets set xp = 85 where "userId" = '${userIdOf(p.email)}'`);
    const page = await p.context.newPage();
    await page.goto("/learn");
    await expect(page.getByRole("heading", { name: "Обучение", level: 1 })).toBeVisible();
    await expect(page.getByText("Новичок")).toBeVisible();
    await expect(page.getByRole("progressbar", { name: "Опыт до следующего уровня" })).toBeVisible();
    await expect(page.getByText("Челлендж")).toBeVisible();
    await expect(page.getByText("Скоро").first()).toBeVisible();
    await expect(page.getByText("Блок 1 · Основы инвестиций")).toBeVisible();
    // Второй урок закрыт
    await expect(page.getByRole("link", { name: /Акция: кусочек компании/ })).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Основная навигация" }).getByRole("link", { name: "Обучение" })).toHaveAttribute("aria-current", "page");

    await page.getByRole("link", { name: /Что такое биржа/ }).click();
    await expect(page.getByRole("heading", { name: "Что такое биржа" })).toBeVisible();
    await page.getByRole("link", { name: "Пройти тест" }).scrollIntoViewIfNeeded();
    await expect(page.getByText("Урок дочитан: +10 XP")).toBeVisible();
    await page.getByRole("link", { name: "Пройти тест" }).click();

    // Тест: первый ответ неверный, остальные верные → 4/5
    const correct = lessonCorrect(LESSONS[0]);
    const texts = new Map(
      sql(
        `select o.id || '|' || o.text from question_options o join questions q on q.id = o."questionId"
         where q."lessonId" = (select id from lessons where slug = '${LESSONS[0]}')`,
      ).map((r) => r.split("|") as [string, string]),
    );
    const qIds = sql(`select id from questions where "lessonId" = (select id from lessons where slug = '${LESSONS[0]}') order by "order"`);
    for (const [i, qid] of qIds.entries()) {
      await expect(page.getByText(`Вопрос ${i + 1} из 5`)).toBeVisible();
      const right = texts.get(correct.get(qid)!)!;
      if (i === 0) {
        await page.getByRole("radio").filter({ hasNotText: right }).first().click();
      } else {
        await page.getByRole("radio", { name: right }).click();
      }
      await page.getByRole("button", { name: "Ответить" }).click();
      await expect(page.getByText(i === 0 ? "Неверно" : "Верно!")).toBeVisible();
      await page.getByRole("button", { name: i === 4 ? "Итоги" : "Дальше" }).click();
    }
    await expect(page.getByText("Тест пройден!")).toBeVisible();
    await expect(page.getByText("+40 XP")).toBeVisible();
    // 85 + 10 + 40 = 135 XP → 2-й уровень: отдельный экран после итогов
    await page.getByRole("button", { name: "Дальше" }).click();
    await expect(page.getByRole("dialog", { name: "Новый уровень" })).toBeVisible();
    await expect(page.getByText("Любопытный")).toBeVisible();
    await page.getByRole("button", { name: "Продолжить" }).click();
    await expect(page.getByRole("link", { name: "Следующий урок" })).toBeVisible();

    // Повтор с ошибками → «Пройти ещё раз» и «Перечитать урок», XP не даёт
    await page.goto(`/learn/lesson/${LESSONS[0]}/test`);
    for (let i = 0; i < 5; i++) {
      await page.getByRole("radio").filter({ hasNotText: texts.get(correct.get(qIds[i])!)! }).first().click();
      await page.getByRole("button", { name: "Ответить" }).click();
      await page.getByRole("button", { name: i === 4 ? "Итоги" : "Дальше" }).click();
    }
    await expect(page.getByText("0 из 5")).toBeVisible();
    await expect(page.getByRole("button", { name: "Пройти ещё раз" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Перечитать урок" })).toBeVisible();
    await expect(page.getByText(/Результат не лучше прошлого/)).toBeVisible();
    await page.getByRole("button", { name: "Пройти ещё раз" }).click();
    await expect(page.getByText("Вопрос 1 из 5")).toBeVisible();

    // Второй урок теперь открыт
    await page.goto("/learn");
    await expect(page.getByRole("link", { name: /Акция: кусочек компании/ })).toBeVisible();
    await expect(page.getByText("Уровень 2")).toBeVisible();
    await p.context.close();
  });

  test("открытие класса бумаг уроком: сообщение на итогах, облигации в Каталоге (тестовые данные)", async ({ browser }) => {
    const lessonSlug = LESSONS[0];
    const msg = "Поздравляю, теперь ты знаком с облигациями! Тебе открыты облигации.";
    sql(`update lessons set "unlocksAssetClass" = 'BOND', "unlockMessage" = '${esc(msg)}' where slug = '${lessonSlug}'`);
    sql(`insert into instruments (id, secid, board, name, "shortName", type, "lotSize", "updatedAt")
         values ('e2e-bond', 'E2EBOND1', 'TQOB', 'ОФЗ тестовая', 'ОФЗ тест', 'BOND', 1, now()) on conflict do nothing`);
    try {
      const p = await apiPlayer(browser, "learn-unlock");
      const page = await p.context.newPage();
      // До урока облигации закрыты
      await page.goto("/market/catalog");
      await expect(page.getByRole("button", { name: "Облигации" })).toBeDisabled();
      await expect(page.getByRole("button", { name: "Облигации" })).toHaveAttribute("title", /Откроется после урока «Что такое биржа»/);

      const r = await passTest(p.request, lessonSlug, 2); // 3/5 — не сдан, класс не открывается
      expect(r.unlocked).toBeNull();
      const r2 = await passTest(p.request, lessonSlug);
      expect(r2.unlocked).toEqual({ assetClass: "BOND", message: msg });
      expect((await passTest(p.request, lessonSlug)).unlocked).toBeNull(); // сообщение — один раз

      await page.goto("/market/catalog");
      await page.getByRole("button", { name: "Облигации" }).click();
      // В каталоге — ОФЗ из seed и тестовая облигация
      await expect(page.getByText(/^\d+ облигаци/)).toBeVisible();
      await expect(page.getByRole("link", { name: /ОФЗ тестовая/ })).toBeVisible();
      await page.goto("/market/favorites");
      await expect(page.getByRole("button", { name: "Облигации" })).toBeEnabled();
      await expect(page.getByRole("button", { name: "Фьючерсы" })).toBeDisabled();

      // Экран итогов показывает сообщение
      await page.goto(`/learn/lesson/${lessonSlug}/test`);
      sql(`delete from asset_class_unlocks where "userId" = '${userIdOf(p.email)}'`);
      const correct = lessonCorrect(lessonSlug);
      const texts = new Map(sql(`select o.id || '|' || o.text from question_options o join questions q on q.id = o."questionId" where q."lessonId" = (select id from lessons where slug = '${lessonSlug}')`).map((x) => x.split("|") as [string, string]));
      const qIds = sql(`select id from questions where "lessonId" = (select id from lessons where slug = '${lessonSlug}') order by "order"`);
      for (let i = 0; i < 5; i++) {
        await page.getByRole("radio", { name: texts.get(correct.get(qIds[i])!)! }).click();
        await page.getByRole("button", { name: "Ответить" }).click();
        await page.getByRole("button", { name: i === 4 ? "Итоги" : "Дальше" }).click();
      }
      await expect(page.getByText("Открыт новый класс бумаг!")).toBeVisible();
      await expect(page.getByText(msg)).toBeVisible();
      await p.context.close();
    } finally {
      sql(`update lessons set "unlocksAssetClass" = null, "unlockMessage" = null where slug = '${lessonSlug}'`);
      sql(`delete from favorites where "instrumentId" = 'e2e-bond'`);
      sql(`delete from instruments where id = 'e2e-bond'`);
    }
  });
});
