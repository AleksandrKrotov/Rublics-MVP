import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { coins, learning } from "../../src/config/economy";
import { questReward } from "../../src/lib/learning/scoring";
import { apiPlayer, BASE, order, setMarketOpen, sql, userIdOf } from "./helpers";

// Обучение (блоки 1 и 2 от методиста): шаги по очереди, XP только за первое прохождение (в том числе при двойных и
// параллельных запросах), проверка ответов на сервере, тест блока, квесты, финальный тест и его открытия, стрик.

const S = {
  l1: "money-and-inflation",
  l2: "why-invest",
  q3: "first-10000",
  l4: "risk-and-return",
  t5: "money-test",
  l6: "where-to-buy",
  l7: "investor-psychology",
  q8: "everyone-buys",
  l9: "strategy-and-rebalancing",
};
const ORDER = Object.values(S);
/** Блок 2 «Акции» по номерам методиста 2.1–2.11. */
const S2 = {
  l1: "what-are-stocks",
  l2: "stock-types",
  l3: "stock-risk-and-return",
  l4: "choosing-stocks",
  t5: "stocks-test",
  l6: "advanced-metrics",
  q7: "choosing-stocks-quest",
  l8: "when-to-sell",
  l9: "economy-and-stocks",
  q10: "rate-change-quest",
  l11: "reports-and-events",
};
const ORDER2 = Object.values(S2);
/** Тестовые данные: финальный тест блока 1 «сдан» (запись награды без суммы) — блок 2 открыт. */
const passBlock1Exam = (email: string) => {
  const uid = userIdOf(email);
  sql(`insert into ledger_entries (id, "userId", currency, amount, "balanceAfter", source, "idempotencyKey", "createdAt")
       select 'e2e-exam-' || '${uid}', '${uid}', 'XP', 0, 0, 'EXAM', 'exam:' || id, now() from learning_blocks where slug = 'money' on conflict do nothing`);
};
const esc = (s: string) => s.replace(/'/g, "''");

/** Верные варианты вопросов (тестовые данные берём из БД: клиенту сервер их не отдаёт). */
function correctOptions(where: string): Map<string, string> {
  const rows = sql(`select q.id || '|' || o.id from questions q join question_options o on o."questionId" = q.id where o."isCorrect" and ${where}`);
  return new Map(rows.map((r) => r.split("|") as [string, string]));
}
const stepCorrect = (slug: string) => correctOptions(`q."lessonId" = (select id from lessons where slug = '${esc(slug)}')`);
const examCorrect = (block: string) => correctOptions(`q.kind = 'EXAM' and q."blockId" = (select id from learning_blocks where slug = '${esc(block)}')`);
const optionTexts = (where: string) =>
  new Map(sql(`select o.id || '|' || o.text from question_options o join questions q on q.id = o."questionId" where ${where}`).map((r) => r.split("|") as [string, string]));

type Started = { attemptId: string; need: number; questions: { id: string; text: string; options: { id: string; text: string }[] }[] };

const start = (request: APIRequestContext, kind: "TEST" | "EXAM", slug: string) => request.post("/api/learning/attempts", { data: { kind, slug } });

/** Ответить на все вопросы: wrong — сколько первых вопросов ответить неверно. Без finish. */
async function answerAll(request: APIRequestContext, a: Started, correct: Map<string, string>, wrong = 0) {
  for (const [i, q] of a.questions.entries()) {
    const right = correct.get(q.id)!;
    const optionId = i < wrong ? q.options.find((o) => o.id !== right)!.id : right;
    expect((await request.post(`/api/learning/attempts/${a.attemptId}/answers`, { data: { questionId: q.id, optionId } })).status()).toBe(200);
  }
}

async function runTest(request: APIRequestContext, kind: "TEST" | "EXAM", slug: string, wrong = 0) {
  const res = await start(request, kind, slug);
  expect(res.status(), slug).toBe(200);
  const a = (await res.json()) as Started;
  await answerAll(request, a, kind === "TEST" ? stepCorrect(slug) : examCorrect(slug), wrong);
  const fin = await request.post(`/api/learning/attempts/${a.attemptId}/finish`);
  expect(fin.status()).toBe(200);
  return fin.json();
}

/** Номера лучших вариантов квеста — из контента в БД. */
function questBest(slug: string): number[] {
  const meta = JSON.parse(sql(`select meta::text from lessons where slug = '${slug}'`)[0]) as {
    quest: { type: string; rounds?: { options: { best?: boolean }[] }[]; scenes?: { options: { verdict: string }[] }[] };
  };
  return meta.quest.type === "choice" ? meta.quest.rounds!.map((r) => r.options.findIndex((o) => o.best)) : meta.quest.scenes!.map((s) => s.options.findIndex((o) => o.verdict === "best"));
}
const finishQuest = (request: APIRequestContext, slug: string, picks: number[]) => request.post(`/api/learning/quests/${slug}/finish`, { data: { picks } });

/** Тестовые данные: шаги блока 1 пройдены (без наград), чтобы быстро дойти до нужного места дорожки. */
function completeSteps(email: string, slugs: string[]) {
  const uid = userIdOf(email);
  for (const s of slugs) {
    sql(`insert into lesson_progress ("userId", "lessonId", "readAt", attempts, "bestScore", "passedAt")
         select '${uid}', id, now(), 1, 10, now() from lessons where slug = '${s}'
         on conflict ("userId", "lessonId") do update set attempts = 1, "bestScore" = 10, "passedAt" = now()`);
  }
}

const ledger = (email: string, cond: string) => Number(sql(`select count(*) from ledger_entries where "userId" = '${userIdOf(email)}' and ${cond}`)[0]);
// XP в кошельке за учёбу: без XP за достижения (временно для кейс-чемпионата они тоже дают XP)
const walletXp = (email: string) =>
  Number(
    sql(
      `select w.xp - coalesce((select sum(amount) from ledger_entries l where l."userId" = w."userId" and l.currency = 'XP' and l.source = 'ACHIEVEMENT'), 0) from wallets w where w."userId" = '${userIdOf(email)}'`,
    )[0],
  );

test.describe.serial("обучение", () => {
  test("урок дочитан: +10 XP один раз — и при повторе, и при 5 параллельных запросах", async ({ browser }) => {
    const p = await apiPlayer(browser, "learn-read");
    const results = await Promise.all(Array.from({ length: 5 }, () => p.request.post(`/api/learning/lessons/${S.l1}/read`)));
    expect(results.map((r) => r.status())).toEqual([200, 200, 200, 200, 200]);
    const xps = await Promise.all(results.map((r) => r.json().then((d) => d.xp as number)));
    expect(xps.sort()).toEqual([0, 0, 0, 0, learning.lessonRead.xp]);
    expect((await (await p.request.post(`/api/learning/lessons/${S.l1}/read`)).json()).xp).toBe(0);
    expect(ledger(p.email, `"idempotencyKey" like 'lesson_read:%'`)).toBe(1);
    expect(walletXp(p.email)).toBe(10);
    expect(Number(sql(`select coalesce(sum(amount),0) from ledger_entries where "userId" = '${userIdOf(p.email)}' and currency = 'XP'`)[0])).toBe(10);
    await p.context.close();
  });

  test("тест урока: ответы проверяет сервер, ответ не переписать, варианты перемешаны, XP — только за первую попытку", async ({ browser }) => {
    const p = await apiPlayer(browser, "learn-test");
    const a = (await (await start(p.request, "TEST", S.l1)).json()) as Started;
    expect(a.questions).toHaveLength(5);
    expect(a.need).toBe(4);
    expect(JSON.stringify(a)).not.toMatch(/isCorrect|correct/i);

    const correct = stepCorrect(S.l1);
    const q0 = a.questions[0];
    const wrong = q0.options.find((o) => o.id !== correct.get(q0.id))!.id;
    const first = await (await p.request.post(`/api/learning/attempts/${a.attemptId}/answers`, { data: { questionId: q0.id, optionId: wrong } })).json();
    expect(first).toMatchObject({ correct: false, correctOptionId: correct.get(q0.id) });
    expect(first.explanation).toBeTruthy();
    const again = await (await p.request.post(`/api/learning/attempts/${a.attemptId}/answers`, { data: { questionId: q0.id, optionId: correct.get(q0.id) } })).json();
    expect(again).toMatchObject({ correct: false, optionId: wrong });
    expect((await p.request.post(`/api/learning/attempts/${a.attemptId}/finish`)).status()).toBe(409);
    for (const q of a.questions.slice(1)) {
      await p.request.post(`/api/learning/attempts/${a.attemptId}/answers`, { data: { questionId: q.id, optionId: correct.get(q.id) } });
    }
    const r1 = await (await p.request.post(`/api/learning/attempts/${a.attemptId}/finish`)).json();
    expect(r1).toMatchObject({ correct: 4, total: 5, need: 4, passed: true, firstAttempt: true, xp: 40, alreadyRewarded: false });
    expect(r1.review).toHaveLength(5);
    expect(await (await p.request.post(`/api/learning/attempts/${a.attemptId}/finish`)).json()).toEqual(r1);

    // Пересдача на 5/5 — XP уже нет
    expect(await runTest(p.request, "TEST", S.l1)).toMatchObject({ correct: 5, passed: true, firstAttempt: false, xp: 0, alreadyRewarded: true });
    expect(ledger(p.email, `"idempotencyKey" like 'lesson\\_test:%'`)).toBe(1);
    expect(walletXp(p.email)).toBe(40);
    expect(Number(sql(`select "bestScore" from lesson_progress where "userId" = '${userIdOf(p.email)}'`)[0])).toBe(5);

    // Порядок вариантов перемешивается между попытками (набор тот же)
    const orders = new Set<string>();
    for (let i = 0; i < 6; i++) {
      const b = (await (await start(p.request, "TEST", S.l1)).json()) as Started;
      expect(b.questions.map((q) => q.id)).toEqual(a.questions.map((q) => q.id));
      orders.add(b.questions.map((q) => q.options.map((o) => o.id).join(",")).join(";"));
    }
    expect(orders.size).toBeGreaterThan(1);
    await p.context.close();
  });

  test("параллельное завершение трёх первых попыток — XP один раз; проваленный первый тест даёт XP за верные и открывает следующий шаг", async ({ browser }) => {
    const p = await apiPlayer(browser, "learn-race");
    const correct = stepCorrect(S.l1);
    const attempts: Started[] = [];
    for (let i = 0; i < 3; i++) {
      const a = (await (await start(p.request, "TEST", S.l1)).json()) as Started;
      await answerAll(p.request, a, correct);
      attempts.push(a);
    }
    const results = await Promise.all(attempts.map((a) => p.request.post(`/api/learning/attempts/${a.attemptId}/finish`).then((r) => r.json())));
    expect(results.filter((r) => r.xp > 0).map((r) => r.xp)).toEqual([50]);
    expect(walletXp(p.email)).toBe(50);

    const f = await apiPlayer(browser, "learn-fail");
    expect(await runTest(f.request, "TEST", S.l1, 3)).toMatchObject({ correct: 2, passed: false, xp: 20 });
    expect((await start(f.request, "TEST", S.l2)).status()).toBe(200);
    await p.context.close();
    await f.context.close();
  });

  test("шаги открываются по очереди; тест блока открывает следующий шаг только после сдачи: +80 XP один раз", async ({ browser }) => {
    const p = await apiPlayer(browser, "learn-order");
    expect((await start(p.request, "TEST", S.l2)).status()).toBe(409);
    expect((await finishQuest(p.request, S.q3, questBest(S.q3))).status()).toBe(409);
    await runTest(p.request, "TEST", S.l1);
    await runTest(p.request, "TEST", S.l2, 4);
    // Квест открыт, урок 1.4 — нет, пока квест не пройден
    expect((await start(p.request, "TEST", S.l4)).status()).toBe(409);
    expect((await finishQuest(p.request, S.q3, [0, 0, 0])).status()).toBe(200);
    await runTest(p.request, "TEST", S.l4);
    // Тест 1.5: 7/10 — не сдан, шаг 1.6 закрыт; подсказки «Что повторить» ведут на шаги
    const failed = await runTest(p.request, "TEST", S.t5, 3);
    expect(failed).toMatchObject({ correct: 7, total: 10, need: 8, passed: false, xp: 0, title: "До проходного балла не хватило совсем немного" });
    expect(failed.text).toContain("у тебя 7");
    expect(failed.hints[0]).toMatchObject({ steps: [{ href: `/learn/lesson/${S.l1}`, title: "Деньги и инфляция" }] });
    expect((await start(p.request, "TEST", S.l6)).status()).toBe(409);
    expect(await runTest(p.request, "TEST", S.t5, 2)).toMatchObject({ passed: true, xp: learning.blockTest.xp, title: "Тест пройден", hints: [] });
    expect(await runTest(p.request, "TEST", S.t5)).toMatchObject({ passed: true, xp: 0, alreadyRewarded: true, title: "Без единой ошибки" });
    expect((await start(p.request, "TEST", S.l6)).status()).toBe(200);
    expect((await start(p.request, "EXAM", "money")).status()).toBe(409);
    await p.context.close();
  });

  test("квесты: XP за прохождение и лучшие решения — только в первый раз, и при параллельных запросах; выбор проверяется", async ({ browser }) => {
    const p = await apiPlayer(browser, "learn-quest");
    completeSteps(p.email, [S.l1, S.l2]);
    expect((await finishQuest(p.request, S.q3, [2, 1])).status()).toBe(422);
    expect((await finishQuest(p.request, S.q3, [2, 1, 9])).status()).toBe(422);
    expect((await p.request.post(`/api/learning/quests/${S.q3}/finish`, { data: { picks: "x" } })).status()).toBe(400);
    const best = questBest(S.q3);
    const results = await Promise.all([0, 1, 2].map(() => finishQuest(p.request, S.q3, best).then((r) => r.json())));
    expect(results.map((r) => r.xp).sort()).toEqual([0, 0, 60]);
    expect(results.every((r) => r.best === 3 && r.total === 3)).toBe(true);
    expect(await (await finishQuest(p.request, S.q3, best)).json()).toMatchObject({ xp: 0, alreadyRewarded: true });
    expect(ledger(p.email, `"idempotencyKey" like 'quest:%'`)).toBe(1);

    completeSteps(p.email, [S.l4, S.t5, S.l6, S.l7]);
    // Квест 1.8: два лучших решения из шести → 30 + 2 × 5
    const picks = questBest(S.q8).map((b, i) => (i < 2 ? b : b === 0 ? 1 : 0));
    expect(await (await finishQuest(p.request, S.q8, picks)).json()).toMatchObject({ best: 2, total: 6, xp: 40 });
    expect(await (await finishQuest(p.request, S.q8, questBest(S.q8))).json()).toMatchObject({ best: 6, xp: 0, alreadyRewarded: true });
    await p.context.close();
  });

  test("доступ: закрытый шаг — 409, «Скоро» — 409, чужая попытка — 404, без входа 401, чужой сайт 403, без теста онбординга 403", async ({ browser }) => {
    const p = await apiPlayer(browser, "learn-access");
    const other = await apiPlayer(browser, "learn-access2");
    const locked = await start(p.request, "TEST", S.l2);
    expect(locked.status()).toBe(409);
    expect((await locked.json()).error.code).toBe("LOCKED");
    expect((await p.request.post(`/api/learning/lessons/${S.l2}/read`)).status()).toBe(409);
    expect((await start(p.request, "EXAM", "money")).status()).toBe(409);
    expect((await start(p.request, "EXAM", "stocks")).status()).toBe(409);
    expect((await start(p.request, "TEST", "stocks-test")).status()).toBe(409);
    expect((await start(p.request, "TEST", "no-such-lesson")).status()).toBe(404);
    expect((await start(p.request, "TEST", S.q3)).status()).toBe(404); // квест — не тест

    const a = (await (await start(p.request, "TEST", S.l1)).json()) as Started;
    const q = a.questions[0];
    expect((await other.request.post(`/api/learning/attempts/${a.attemptId}/answers`, { data: { questionId: q.id, optionId: q.options[0].id } })).status()).toBe(404);
    expect((await other.request.post(`/api/learning/attempts/${a.attemptId}/finish`)).status()).toBe(404);
    expect((await p.request.post(`/api/learning/attempts/${a.attemptId}/answers`, { data: { questionId: q.id, optionId: a.questions[1].options[0].id } })).status()).toBe(400);

    const anon = await browser.newContext({ baseURL: BASE, extraHTTPHeaders: { Origin: BASE } });
    expect((await anon.request.post("/api/learning/attempts", { data: { kind: "TEST", slug: S.l1 } })).status()).toBe(401);
    expect((await anon.request.post(`/api/learning/quests/${S.q3}/finish`, { data: { picks: [0, 0, 0] } })).status()).toBe(401);
    await anon.close();
    expect((await p.request.post("/api/learning/attempts", { data: { kind: "TEST", slug: S.l1 }, headers: { Origin: "https://evil.example" } })).status()).toBe(403);
    expect((await p.request.post(`/api/learning/quests/${S.q3}/finish`, { data: { picks: [0, 0, 0] }, headers: { Origin: "https://evil.example" } })).status()).toBe(403);
    expect((await p.request.post("/api/learning/attempts", { data: { kind: "HACK", slug: "x" } })).status()).toBe(400);

    const noOnb = await apiPlayer(browser, "learn-noonb", { onboarding: false });
    expect((await noOnb.request.post(`/api/learning/lessons/${S.l1}/read`)).status()).toBe(403);
    await noOnb.context.close();
    await p.context.close();
    await other.context.close();
  });

  test("финальный тест: после всех шагов, ответы без подсказок, первая сдача — 100 XP и 10 000 рубликов один раз, открывает блок 2 и практику", async ({ browser }) => {
    const p = await apiPlayer(browser, "learn-exam");
    completeSteps(p.email, ORDER.slice(0, -1));
    expect((await start(p.request, "EXAM", "money")).status()).toBe(409);
    completeSteps(p.email, [S.l9]);

    const cashBefore = Number(sql(`select cash from portfolios where "userId" = '${userIdOf(p.email)}'`)[0]);
    const correct = examCorrect("money");
    const failed = (await (await start(p.request, "EXAM", "money")).json()) as Started;
    expect(failed.questions).toHaveLength(15);
    expect(failed.need).toBe(12);
    // Ответ принят, но верный вариант и разбор не раскрываются до конца теста
    const q = failed.questions[0];
    const ans = await (await p.request.post(`/api/learning/attempts/${failed.attemptId}/answers`, { data: { questionId: q.id, optionId: q.options.find((o) => o.id !== correct.get(q.id))!.id } })).json();
    expect(Object.keys(ans)).toEqual(["optionId"]);
    for (const x of failed.questions.slice(1, 6)) await p.request.post(`/api/learning/attempts/${failed.attemptId}/answers`, { data: { questionId: x.id, optionId: x.options.find((o) => o.id !== correct.get(x.id))!.id } });
    for (const x of failed.questions.slice(6)) await p.request.post(`/api/learning/attempts/${failed.attemptId}/answers`, { data: { questionId: x.id, optionId: correct.get(x.id) } });
    const r0 = await (await p.request.post(`/api/learning/attempts/${failed.attemptId}/finish`)).json();
    expect(r0).toMatchObject({ correct: 9, passed: false, xp: 0, rubliks: 0, opened: [], title: "Почти. Нужно 12 из 15" });
    expect(r0.hints.length).toBeGreaterThan(0);
    expect(r0.hints.length).toBeLessThanOrEqual(2);
    expect(r0.review.filter((x: { correct: boolean }) => !x.correct)).toHaveLength(6);

    // Две сдачи параллельно — награда одна
    const ok: Started[] = [];
    for (let i = 0; i < 2; i++) {
      const a = (await (await start(p.request, "EXAM", "money")).json()) as Started;
      await answerAll(p.request, a, correct, 3); // 12/15 = 80% — сдан
      ok.push(a);
    }
    const results = await Promise.all(ok.map((a) => p.request.post(`/api/learning/attempts/${a.attemptId}/finish`).then((r) => r.json())));
    expect(results.every((r) => r.passed && r.title === "Блок 1 пройден")).toBe(true);
    expect(results.filter((r) => r.rubliks === learning.exam.rubliks && r.xp === learning.exam.xp && r.coins === coins.examFirstPass)).toHaveLength(1);
    expect(ledger(p.email, `source = 'EXAM' and currency = 'COIN'`)).toBe(1);
    // «Выпускник» — за первый сданный экзамен; монеты — экзамен + достижения
    expect(sql(`select count(*) from user_achievements ua join achievements a on a.id = ua."achievementId"
      where ua."userId" = '${userIdOf(p.email)}' and a.code = 'graduate' and ua."unlockedAt" is not null`)[0]).toBe("1");
    expect(results[0].opened.map((u: { type: string }) => u.type)).toEqual(["block", "practice"]);
    expect(ledger(p.email, `source = 'EXAM' and currency = 'RUBLIK'`)).toBe(1);
    expect(ledger(p.email, `source = 'EXAM' and currency = 'XP'`)).toBe(1);
    expect(Number(sql(`select cash from portfolios where "userId" = '${userIdOf(p.email)}'`)[0]) - cashBefore).toBe(10_000);
    // Облигации открывает финальный тест блока 2, а не блока 1
    expect(sql(`select count(*) from asset_class_unlocks where "userId" = '${userIdOf(p.email)}'`)[0]).toBe("0");

    const page = await p.context.newPage();
    await page.goto("/market/operations");
    await expect(page.getByText("Награда за экзамен")).toBeVisible();
    await page.goto("/learn");
    await expect(page.getByTestId("block-stocks")).toBeVisible();
    await expect(page.getByText("финальный тест сдан на 80%")).toBeVisible(); // блок 1 свёрнут
    await expect(page.getByTestId("current-step")).toHaveAccessibleName(/Что такое акции/);
    await expect(page.getByText("Откроется после финального теста блока 1")).toHaveCount(0);
    await p.context.close();
  });

  test("облигации открывает финальный тест блока 2 «Акции» (2.12): 15 вопросов, 12 верных — сдан", async ({ browser }) => {
    const p = await apiPlayer(browser, "learn-bonds");
    const uid = userIdOf(p.email);
    const page = await p.context.newPage();
    await page.goto("/market/catalog");
    await expect(page.getByRole("button", { name: "Облигации" })).toHaveAttribute("title", "Откроется после финального теста блока «Акции»");

    passBlock1Exam(p.email);
    completeSteps(p.email, ORDER2.slice(0, -1));
    expect((await start(p.request, "EXAM", "stocks")).status()).toBe(409); // не все шаги
    completeSteps(p.email, [S2.l11]);
    const failed = await runTest(p.request, "EXAM", "stocks", 4);
    expect(failed).toMatchObject({ correct: 11, total: 15, passed: false, opened: [], title: "Совсем немного не хватило" });
    expect(sql(`select count(*) from asset_class_unlocks where "userId" = '${uid}'`)[0]).toBe("0");
    const r = await runTest(p.request, "EXAM", "stocks", 3);
    expect(r).toMatchObject({ correct: 12, passed: true, xp: learning.exam.xp, rubliks: learning.exam.rubliks, title: "Блок «Акции» пройден", opened: [{ type: "assetClass", assetClass: "BOND" }] });
    expect(sql(`select "assetClass" from asset_class_unlocks where "userId" = '${uid}'`)).toEqual(["BOND"]);
    await page.goto("/market/catalog");
    await expect(page.getByRole("button", { name: "Облигации" })).toBeEnabled();
    await p.context.close();
  });

  test("блок 2: шаги по номерам методиста, тест 2.5 открывает урок 2.6 после сдачи, квесты блока — по паспорту (+15 и +5)", async ({ browser }) => {
    const p = await apiPlayer(browser, "learn-block2");
    expect((await start(p.request, "TEST", S2.l1)).status()).toBe(409); // блок 2 закрыт до финального теста блока 1
    passBlock1Exam(p.email);
    await runTest(p.request, "TEST", S2.l1);
    expect((await start(p.request, "TEST", S2.l3)).status()).toBe(409);
    completeSteps(p.email, [S2.l2, S2.l3, S2.l4]);
    const failed = await runTest(p.request, "TEST", S2.t5, 3);
    expect(failed).toMatchObject({ correct: 7, need: 8, passed: false, title: "Совсем чуть-чуть" });
    expect(failed.hints.length).toBeGreaterThan(0);
    expect((await start(p.request, "TEST", S2.l6)).status()).toBe(409);
    expect(await runTest(p.request, "TEST", S2.t5)).toMatchObject({ passed: true, xp: learning.blockTest.xp, title: "Без единой ошибки" });
    await runTest(p.request, "TEST", S2.l6);
    // Квест 2.7: все лучшие → 15 + 5 × 5; урок 2.8 открывается после квеста
    expect((await start(p.request, "TEST", S2.l8)).status()).toBe(409);
    const r7 = questReward(S2.q7);
    expect(await (await finishQuest(p.request, S2.q7, questBest(S2.q7))).json()).toMatchObject({ best: 5, total: 5, xp: r7.completeXp + 5 * r7.bestXp });
    expect(r7.completeXp + 5 * r7.bestXp).toBe(40);
    expect((await start(p.request, "TEST", S2.l8)).status()).toBe(200);
    completeSteps(p.email, [S2.l8, S2.l9]);
    // Квест 2.10: одно лучшее решение → 15 + 5
    const picks = questBest(S2.q10).map((b, i) => (i < 1 ? b : b === 0 ? 1 : 0));
    expect(await (await finishQuest(p.request, S2.q10, picks)).json()).toMatchObject({ best: 1, total: 5, xp: 20 });
    expect((await finishQuest(p.request, S2.q10, [0, 0])).status()).toBe(422);
    await p.context.close();
  });

  test("стрик: учёба и квест засчитывают день, биржа — нет", async ({ browser }) => {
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
    await p.request.post(`/api/learning/lessons/${S.l1}/read`);
    await runTest(p.request, "TEST", S.l1);
    expect(sql(`select current || '|' || freezes from streaks where "userId" = '${userIdOf(p.email)}'`)[0]).toBe("1|0");
    expect(sql(`select count(*) from activity_days where "userId" = '${userIdOf(p.email)}'`)[0]).toBe("1");
    const q = await apiPlayer(browser, "learn-streak-quest");
    completeSteps(q.email, [S.l1, S.l2]);
    await finishQuest(q.request, S.q3, [0, 0, 0]);
    expect(sql(`select current from streaks where "userId" = '${userIdOf(q.email)}'`)[0]).toBe("1");
    await p.context.close();
    await q.context.close();
  });
});

async function pickAndAnswer(page: Page, text: string) {
  await page.getByRole("radio", { name: text, exact: true }).click();
  await page.getByRole("button", { name: "Ответить" }).click();
}

test.describe.serial("обучение в браузере", () => {
  test("дорожка, урок с рисунками и карточками, тест с разбором, итоги, разбор ошибок, новый уровень", async ({ browser }) => {
    const p = await apiPlayer(browser, "learn-ui");
    sql(`update wallets set xp = 60, level = 1 where "userId" = '${userIdOf(p.email)}'`); // почти 2-й уровень
    const page = await p.context.newPage();
    await page.goto("/learn");
    await expect(page.getByRole("heading", { name: "Обучение", level: 1 })).toBeVisible();
    await expect(page.getByText("Новичок")).toBeVisible();
    await expect(page.getByText("Дорожка уроков")).toBeVisible();
    await expect(page.getByTestId("trail-why-invest")).toHaveAttribute("data-locked", "true");
    await expect(page.getByTestId("block-stocks")).toContainText("откроется после финального теста блока 1");
    await expect(page.getByRole("region", { name: "Практика" })).toContainText("Скоро");
    await expect(page.getByRole("navigation", { name: "Основная навигация" }).getByRole("link", { name: "Обучение" })).toHaveAttribute("aria-current", "page");

    await page.getByTestId("current-step").click();
    await page.getByTestId("trail-card").getByRole("link", { name: "Начать" }).click();
    await expect(page.getByRole("heading", { name: "Деньги и инфляция", level: 1 })).toBeVisible();
    await expect(page.getByText("Деньги и инвестиции · урок 1 из 6")).toBeVisible();
    await expect(page.getByRole("region", { name: "Лайфхак" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Словарик" })).toBeVisible();
    await expect(page.getByText("Обучение, не инвестиционная рекомендация")).toBeVisible();
    await expect(page.getByText(/Паспорт|Заметки редактор|Визуал/)).toHaveCount(0);
    await page.getByRole("link", { name: "Пройти тест" }).scrollIntoViewIfNeeded();
    await expect(page.getByText(`Урок дочитан: +${learning.lessonRead.xp} XP`)).toBeVisible();
    await page.getByRole("link", { name: "Пройти тест" }).click();

    const correct = stepCorrect(S.l1);
    const texts = optionTexts(`q."lessonId" = (select id from lessons where slug = '${S.l1}')`);
    const questions = new Map(sql(`select text || '|' || id from questions where "lessonId" = (select id from lessons where slug = '${S.l1}')`).map((r) => r.split("|") as [string, string]));
    for (let i = 0; i < 5; i++) {
      await expect(page.getByText(`Вопрос ${i + 1} из 5`)).toBeVisible();
      const qText = await page.getByRole("heading", { level: 1 }).innerText();
      const right = texts.get(correct.get(questions.get(qText)!)!)!;
      if (i === 0) {
        await page.getByRole("radio").filter({ hasNotText: right }).first().click();
        await page.getByRole("button", { name: "Ответить" }).click();
        await expect(page.getByText("Не совсем")).toBeVisible();
      } else {
        await pickAndAnswer(page, right);
        await expect(page.getByText("Верно!")).toBeVisible();
      }
      await page.getByRole("button", { name: i === 4 ? "Узнать результат" : "Дальше" }).click();
    }
    await expect(page.getByRole("heading", { name: "Тест пройден" })).toBeVisible();
    await expect(page.getByText("+40 XP").first()).toBeVisible();
    await expect(page.getByText("Верные ответы · 4 × 10")).toBeVisible();
    await page.getByRole("button", { name: "Разобрать ошибки" }).click();
    await expect(page.getByTestId("review-item")).toHaveCount(1);
    await page.getByRole("button", { name: "К итогам" }).click();
    // 60 + 10 + 40 = 110 XP → 2-й уровень
    await page.getByRole("button", { name: "Дальше" }).click();
    await expect(page.getByRole("dialog", { name: "Новый уровень" })).toBeVisible();
    await expect(page.getByText("Любопытный")).toBeVisible();
    await page.getByRole("button", { name: "Продолжить" }).click();
    await expect(page.getByText("Дальше: Зачем инвестировать")).toBeVisible();

    // Пересдача с ошибками — «без XP», «Пройти ещё раз», «Перечитать урок»
    await page.goto(`/learn/lesson/${S.l1}/test`);
    for (let i = 0; i < 5; i++) {
      const qText = await page.getByRole("heading", { level: 1 }).innerText();
      await page.getByRole("radio").filter({ hasNotText: texts.get(correct.get(questions.get(qText)!)!)! }).first().click();
      await page.getByRole("button", { name: "Ответить" }).click();
      await page.getByRole("button", { name: i === 4 ? "Узнать результат" : "Дальше" }).click();
    }
    await expect(page.getByRole("heading", { name: "Почти получилось" })).toBeVisible();
    await expect(page.getByText("без XP")).toBeVisible();
    await expect(page.getByRole("link", { name: "Перечитать урок" })).toBeVisible();
    await page.getByRole("button", { name: "Пройти ещё раз" }).click();
    await expect(page.getByText("Вопрос 1 из 5")).toBeVisible();

    await page.goto("/learn");
    await expect(page.getByTestId("trail-why-invest")).toHaveAttribute("data-locked", "false");
    // + XP за достижения (временно для кейс-чемпионата): «Первый шаг» и мем за 0 верных → 260 XP, 3-й уровень
    await expect(page.getByText("Уровень 3")).toBeVisible();
    await p.context.close();
  });

  test("квест 1.3 «Первые 10 000» проходится до конца: обложка, три раунда, итог, перемотка, разбор, награда", async ({ browser }) => {
    const p = await apiPlayer(browser, "learn-ui-q3");
    completeSteps(p.email, [S.l1, S.l2]);
    const page = await p.context.newPage();
    await page.goto(`/learn/quest/${S.q3}`);
    await expect(page.getByRole("heading", { name: "Первые 10 000" })).toBeVisible();
    await expect(page.getByText(`+${questReward(S.q3).completeXp} XP за прохождение`)).toBeVisible();
    await expect(page.getByText(`+${questReward(S.q3).bestXp} XP за каждый лучший вариант`)).toBeVisible();
    await page.getByRole("button", { name: "Начать" }).click();
    const answers = [/Отложу 3 000 ₽/, /Вложу на десять лет/, /Начну сейчас с небольшой суммы/];
    for (const [i, a] of answers.entries()) {
      await expect(page.getByText(`Раунд ${i + 1} из 3`)).toBeVisible();
      await page.getByRole("radio", { name: a }).click();
      await page.getByRole("button", { name: i === 2 ? "Смотреть итоги" : "Ответить" }).click();
    }
    await expect(page.getByRole("heading", { name: "Почти идеально" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Перемотка во времени" })).toContainText("8 410 ₽");
    await expect(page.getByRole("region", { name: "Разбор раундов" })).toContainText("Не по сроку");
    await expect(page.getByRole("region", { name: "Заработано" })).toContainText("+50 XP");
    await expect(page.getByRole("link", { name: "Дальше: Риск и доходность" })).toBeVisible();
    await page.getByRole("button", { name: /Пройти ещё раз/ }).click();
    await expect(page.getByRole("button", { name: "Начать" })).toBeVisible();
    await p.context.close();
  });

  test("квест 1.8 «Все покупают» проходится до конца: 6 сцен, «Хладнокровие», итоговый счёт, «А если бы…»", async ({ browser }) => {
    const p = await apiPlayer(browser, "learn-ui-q8");
    completeSteps(p.email, ORDER.slice(0, 7));
    const best = questBest(S.q8);
    const meta = JSON.parse(sql(`select meta::text from lessons where slug = '${S.q8}'`)[0]) as { quest: { scenes: { options: { text: string }[] }[] } };
    const page = await p.context.newPage();
    await page.goto(`/learn/quest/${S.q8}`);
    await expect(page.getByRole("heading", { name: "Все покупают" })).toBeVisible();
    await page.getByRole("button", { name: "Начать" }).click();
    for (let i = 0; i < 6; i++) {
      await expect(page.getByText(`Сцена ${i + 1} из 6`)).toBeVisible();
      await page.getByRole("radio", { name: meta.quest.scenes[i].options[best[i]].text }).click();
      await page.getByRole("button", { name: "Ответить" }).click();
      await expect(page.getByText("Хладнокровие +1")).toBeVisible();
      await page.getByRole("button", { name: i === 5 ? "Смотреть итоги" : "Дальше" }).click();
    }
    await expect(page.getByRole("heading", { name: "Холодная голова" })).toBeVisible();
    await expect(page.getByText("Хладнокровие 6/6")).toBeVisible();
    await expect(page.getByText("А если бы Лупа пошла иначе?")).toBeVisible();
    await expect(page.getByRole("region", { name: "Заработано" })).toContainText("+60 XP");
    await p.context.close();
  });

  for (const q of [
    { slug: S2.q7, title: "Инвест-клуб", before: ORDER2.slice(0, 6), tier: "Выбор по цифрам", total: /^29\s400 ₽$/, goal: /Да: деньги лежат отдельно от акций/, advice: "Твой совет Артёму" },
    { slug: S2.q10, title: "Ставка выросла", before: ORDER2.slice(0, 9), tier: "Новость по делу", total: /^28\s455 ₽$/, goal: /Да: вклад вернёт 10\s727 ₽/, advice: "Твоё решение про взнос" },
  ]) {
    test(`квест «${q.title}» проходится до конца: 5 сцен, «Расчёт», учебный портфель, итоги и «А если бы…»`, async ({ browser }) => {
      const p = await apiPlayer(browser, `learn-ui-${q.slug.slice(0, 10)}`);
      passBlock1Exam(p.email);
      completeSteps(p.email, q.before);
      const best = questBest(q.slug);
      const meta = JSON.parse(sql(`select meta::text from lessons where slug = '${q.slug}'`)[0]) as { quest: { scenes: { options: { text: string }[] }[] } };
      const page = await p.context.newPage();
      await page.goto(`/learn/quest/${q.slug}`);
      await expect(page.getByRole("heading", { name: q.title })).toBeVisible();
      await expect(page.getByText("+15 XP за прохождение")).toBeVisible();
      await page.getByRole("button", { name: "Начать" }).click();
      for (let i = 0; i < 5; i++) {
        await expect(page.getByText(`Сцена ${i + 1} из 5`)).toBeVisible();
        await expect(page.getByRole("table", { name: "Цены акций до сегодняшнего дня, ₽" })).toBeVisible();
        await page.getByRole("radio", { name: meta.quest.scenes[i].options[best[i]].text }).click();
        await page.getByRole("button", { name: "Ответить" }).click();
        await expect(page.getByText("Расчёт +1")).toBeVisible();
        await page.getByRole("button", { name: i === 4 ? "Смотреть итоги" : "Дальше" }).click();
      }
      await expect(page.getByRole("heading", { name: q.tier })).toBeVisible();
      await expect(page.getByText("Расчёт 5/5")).toBeVisible();
      await expect(page.getByText(q.total)).toBeVisible();
      await expect(page.getByText(q.goal)).toBeVisible();
      await expect(page.getByText(q.advice)).toBeVisible();
      await expect(page.getByRole("columnheader", { name: "Так вышло" })).toBeVisible();
      await expect(page.getByRole("region", { name: "Заработано" })).toContainText("+40 XP");
      await p.context.close();
    });
  }

  test("финальный тест в браузере: обложка, вопросы без подсказок, итоги с «Что открылось»", async ({ browser }) => {
    test.setTimeout(120_000); // 15 вопросов через интерфейс
    const p = await apiPlayer(browser, "learn-ui-exam");
    completeSteps(p.email, ORDER);
    const correct = examCorrect("money");
    const texts = optionTexts(`q.kind = 'EXAM' and q."blockId" = (select id from learning_blocks where slug = 'money')`);
    const questions = new Map(sql(`select text || '|' || id from questions where kind = 'EXAM' and "blockId" = (select id from learning_blocks where slug = 'money')`).map((r) => r.split("|") as [string, string]));
    const page = await p.context.newPage();
    await page.goto("/learn/exam/money");
    await expect(page.getByRole("heading", { name: "Финальный тест блока" })).toBeVisible();
    await page.getByRole("link", { name: "Начать" }).click();
    for (let i = 0; i < 15; i++) {
      await expect(page.getByText(`${i + 1} из 15`)).toBeVisible();
      const qText = await page.getByRole("heading", { level: 1 }).innerText();
      await page.getByRole("radio", { name: texts.get(correct.get(questions.get(qText)!)!)!, exact: true }).click();
      await page.getByRole("button", { name: i === 14 ? "Завершить тест" : "Ответить" }).click();
      if (i < 14) await expect(page.getByText("Верно!")).toHaveCount(0);
    }
    await expect(page.getByRole("heading", { name: "Блок 1 пройден без ошибок" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Что открылось" })).toContainText("Блок 2 «Акции»");
    await expect(page.getByText("+10 000")).toBeVisible();
    await page.getByRole("button", { name: "Разобрать ответы" }).click();
    await expect(page.getByTestId("review-item")).toHaveCount(15);
    await p.context.close();
  });
});
