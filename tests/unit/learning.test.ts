import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseMarkdown } from "@/components/learning/markdown";
import { learning, levelForXp, levels } from "@/config/economy";
import { ContentError, loadCourse, parseLessonMarkdown, visualRefs, type ChoiceQuest, type ScenesQuest } from "@/lib/learning/content";
import { buildPath, currentStep, nextAfter, practiceUnlocked, type PathBlockInput, type StepProgress } from "@/lib/learning/path";
import { accountStates, sceneTier, scenesSummary, valueAt } from "@/lib/learning/quest-scenes";
import { lessonTestXp, passNeed, questReward, questXp, testPassed, levelUps } from "@/lib/learning/scoring";
import { applyActivity, streakView, type StreakState } from "@/lib/learning/streak";

const empty: StreakState = { current: 0, best: 0, lastActiveDay: null, freezes: 0 };
/** Занятия по дням подряд с day1 по dayN (ключи 2026-11-01…). */
function days(n: number, start = 1) {
  return Array.from({ length: n }, (_, i) => `2026-11-${String(start + i).padStart(2, "0")}`);
}
const run = (list: string[], s = empty) => list.reduce((acc, d) => applyActivity(acc, d), s);

describe("стрик", () => {
  it("день подряд +1, тот же день — без изменений", () => {
    const s = run(["2026-11-01", "2026-11-02", "2026-11-02", "2026-11-03"]);
    expect(s).toMatchObject({ current: 3, best: 3, lastActiveDay: "2026-11-03", freezes: 0 });
  });

  it("за каждые 7 дней подряд — заморозка, максимум 2", () => {
    expect(run(days(7)).freezes).toBe(1);
    expect(run(days(14)).freezes).toBe(2);
    expect(run(days(21)).freezes).toBe(2);
  });

  it("пропуск закрывается заморозкой, без неё — стрик заново", () => {
    const week = run(days(7)); // 1 заморозка
    const saved = applyActivity(week, "2026-11-09"); // пропущено 8-е
    expect(saved).toMatchObject({ current: 8, freezes: 0 });
    const broken = applyActivity(week, "2026-11-10"); // пропущено 2 дня, заморозка одна
    expect(broken).toMatchObject({ current: 1, freezes: 0, best: 7 });
  });

  it("что видно сейчас: пропуск без заморозок — 0, с заморозкой — стрик держится", () => {
    const s = run(days(3)); // до 3-го
    expect(streakView(s, "2026-11-03")).toEqual({ current: 3, freezes: 0, todayDone: true });
    expect(streakView(s, "2026-11-04")).toEqual({ current: 3, freezes: 0, todayDone: false });
    expect(streakView(s, "2026-11-05").current).toBe(0);
    const w = run(days(7));
    expect(streakView(w, "2026-11-09")).toEqual({ current: 7, freezes: 0, todayDone: false });
  });
});

describe("награды за шаги (XP — только за первое прохождение)", () => {
  it("числа XP из документов методиста", () => {
    expect(learning.lessonRead.xp).toBe(10);
    expect(lessonTestXp(5, true)).toBe(50);
    expect(learning.blockTest.xp).toBe(80);
    expect(learning.exam.xp).toBe(100);
    expect(questXp("first-10000", 3)).toBe(60); // 1.3: 30 + 3 × 10
    expect(questXp("everyone-buys", 6)).toBe(60); // 1.8: 30 + 6 × 5
    expect(questXp("choosing-stocks-quest", 5)).toBe(40); // 2.7: 15 + 5 × 5
    expect(questXp("rate-change-quest", 0)).toBe(15); // 2.10: только за прохождение
  });

  it("у каждого квеста курса — своя строка наград в economy.ts", () => {
    const quests = loadCourse(learning.lessonTest.questions).flatMap((b) => b.steps.filter((s) => s.kind === "quest" && !s.soon));
    expect(quests.map((s) => s.slug).filter((slug) => !(slug in learning.quest.rewards))).toEqual([]);
    expect(questReward("new-quest")).toEqual(learning.quest.default);
  });

  it("тест урока: XP за верные ответы первой попытки, пересдача — 0", () => {
    expect(lessonTestXp(3, true)).toBe(30);
    expect(lessonTestXp(5, false)).toBe(0);
    expect(lessonTestXp(0, true)).toBe(0);
  });

  it("порог 80%: 4 из 5, 8 из 10, 12 из 15", () => {
    expect([passNeed(5), passNeed(10), passNeed(15)]).toEqual([4, 8, 12]);
    expect(testPassed(4, 5)).toBe(true);
    expect(testPassed(3, 5)).toBe(false);
    expect(testPassed(11, 15)).toBe(false);
    expect(testPassed(12, 15)).toBe(true);
    expect(testPassed(0, 0)).toBe(false);
  });

  it("пороги уровней: блок 1 «хорошо» (≈90%) — 4-й, оба блока «хорошо» — 7-й, 8–10 — викторины, до 10-го ≈ 4 недели", () => {
    // Максимум по курсу: считаем по контенту, чтобы пороги не разошлись с уроками и квестами
    const course = loadCourse(learning.lessonTest.questions);
    const maxXp = (b: (typeof course)[number]) =>
      b.steps.reduce<number>((sum, s) => {
        if (s.kind === "lesson") return sum + learning.lessonRead.xp + lessonTestXp(s.questions.length, true);
        if (s.kind === "test") return sum + learning.blockTest.xp;
        const q = s.quest!;
        return sum + questXp(s.slug, q.type === "choice" ? q.rounds.length : q.scenes.length);
      }, learning.exam.xp);
    const [b1, b2] = course.map(maxXp);
    expect(b1).toBe(660);
    expect(b2).toBe(740); // 8 уроков × 60 + тест 80 + квесты 2 × 40 + финальный 100
    // «Хорошо» — 90% максимума: уровень 4 и 7; максимум блоков не дотягивает до следующего
    expect(levelForXp(Math.round(0.9 * b1))).toBe(4);
    expect(levelForXp(b1)).toBe(4);
    expect(levelForXp(Math.round(0.9 * (b1 + b2)))).toBe(7);
    expect(levelForXp(b1 + b2)).toBe(7);
    // Викторины: ≈ 2 раунда в день по 8 верных (в пределах rewardedRoundsPerDay) — от «хорошо» до 10-го ≈ 4 недели
    const perDay = 2 * 8 * learning.quiz.xpPerCorrect;
    expect(2).toBeLessThanOrEqual(learning.quiz.rewardedRoundsPerDay);
    const days = (levels.thresholds[9] - Math.round(0.9 * (b1 + b2))) / perDay;
    expect(days).toBeGreaterThan(21);
    expect(days).toBeLessThan(32);
    // Переходы между уровнями не уменьшаются
    const steps = levels.thresholds.slice(1).map((t, i) => t - levels.thresholds[i]);
    expect(steps.every((d, i) => i === 0 || d >= steps[i - 1])).toBe(true);
  });

  it("новые уровни: титул, рамка на 4/7/10, рублики на 10-м", () => {
    const ups = levelUps(0, levels.thresholds[9]);
    expect(ups.map((u) => u.level)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(ups.filter((u) => u.frame).map((u) => [u.level, u.frame])).toEqual([[4, "bronze"], [7, "silver"], [10, "gold"]]);
    expect(ups.at(-1)?.rubliks).toBe(10_000);
    expect(levelUps(100, 120)).toEqual([]);
  });
});

describe("дорожка «Тропа»", () => {
  const unlocksB2 = [{ type: "block" as const, block: "b2", title: "Блок 2", text: "t" }, { type: "practice" as const, title: "П", text: "t" }];
  const block = (slug: string, steps: [string, PathBlockInput["steps"][number]["kind"], boolean?][], o: Partial<PathBlockInput> = {}): PathBlockInput => ({
    id: slug,
    slug,
    title: slug.toUpperCase(),
    subtitle: null,
    hasExam: true,
    examSoon: false,
    examTitle: "Финальный тест",
    examPassed: false,
    examBest: null,
    unlocks: [],
    steps: steps.map(([s, kind, soon]) => ({ id: s, slug: s, title: s, kind, minutes: null, comingSoon: Boolean(soon), questions: kind === "QUEST" ? 0 : 5 })),
    ...o,
  });
  const course = (o1: Partial<PathBlockInput> = {}) => [
    block("b1", [["l1", "LESSON"], ["q1", "QUEST"], ["t1", "TEST"], ["l2", "LESSON"]], { unlocks: unlocksB2, ...o1 }),
    block("b2", [["s1", "LESSON", true], ["s2", "QUEST", true]], { examSoon: true }),
  ];
  const p = (o: Partial<StepProgress>): StepProgress => ({ readAt: null, attempts: 0, passedAt: null, bestScore: 0, ...o });
  const at = new Date("2026-11-28T10:00:00Z");

  it("новый игрок: открыт только первый шаг, блок 2 закрыт, практика закрыта", () => {
    const path = buildPath({ blocks: course(), progress: new Map() });
    expect(path[0].steps.map((s) => s.status)).toEqual(["open", "locked", "locked", "locked"]);
    expect(path[0].exam?.status).toBe("locked");
    expect(path[1].unlocked).toBe(false);
    expect(path[1].lockedBy).toBe("B1");
    expect(path[1].steps.map((s) => s.status)).toEqual(["soon", "soon"]);
    expect(currentStep(path)?.href).toBe("/learn/lesson/l1");
    expect(practiceUnlocked(path)).toBe(false);
  });

  it("шаги открываются по очереди: урок — после любой попытки теста, квест — после прохождения, тест блока — после сдачи", () => {
    const progress = new Map([["l1", p({ attempts: 1, bestScore: 2 })]]);
    let path = buildPath({ blocks: course(), progress });
    expect(path[0].steps.map((s) => s.status)).toEqual(["attempted", "open", "locked", "locked"]);
    progress.set("q1", p({ attempts: 1, passedAt: at }));
    progress.set("t1", p({ attempts: 2, bestScore: 6 }));
    path = buildPath({ blocks: course(), progress });
    expect(path[0].steps.map((s) => s.status)).toEqual(["attempted", "passed", "attempted", "locked"]); // 6/10 — не сдан, l2 закрыт
    progress.set("t1", p({ attempts: 3, bestScore: 8, passedAt: at }));
    progress.set("l2", p({ attempts: 1, bestScore: 5, passedAt: at }));
    path = buildPath({ blocks: course(), progress });
    expect(path[0].steps.at(-1)?.status).toBe("passed");
    expect(path[0].exam?.status).toBe("open");
    expect(currentStep(path)?.href).toBe("/learn/exam/b1");
    expect(nextAfter(path, "l2")?.href).toBe("/learn/exam/b1");
    expect(nextAfter(path, "l1")?.href).toBe("/learn/quest/q1");
  });

  it("финальный тест блока 1 открывает блок 2 и практику; шаги «Скоро» не открываются", () => {
    const path = buildPath({ blocks: course({ examPassed: true, examBest: 0.8 }), progress: new Map() });
    expect(path[0].exam?.status).toBe("passed");
    expect(path[0].done).toBe(true);
    expect(path[1].unlocked).toBe(true);
    expect(path[1].steps.map((s) => s.status)).toEqual(["soon", "soon"]);
    expect(path[1].exam?.status).toBe("soon");
    expect(practiceUnlocked(path)).toBe(true);
  });
});

describe("учебный контент (src/content/learning)", () => {
  const course = loadCourse(learning.lessonTest.questions);

  it("блок 1 — шаги 1.1–1.9 и финальный тест, блок 2 — шаги 2.1–2.11 по номерам методиста и финальный тест 2.12", () => {
    expect(course.map((b) => b.slug)).toEqual(["money", "stocks"]);
    expect(course[0].steps.map((s) => s.kind)).toEqual(["lesson", "lesson", "quest", "lesson", "test", "lesson", "lesson", "quest", "lesson"]);
    expect(course[0].steps.every((s) => !s.soon)).toBe(true);
    expect(course[0].exam?.questions).toHaveLength(15);
    expect(course[0].unlocks.map((u) => u.type)).toEqual(["block", "practice"]);
    expect(course[1].steps.map((s) => s.kind)).toEqual(["lesson", "lesson", "lesson", "lesson", "test", "lesson", "quest", "lesson", "lesson", "quest", "lesson"]);
    expect(course[1].steps.every((s) => !s.soon)).toBe(true);
    expect(course[1].steps.find((s) => s.slug === "stocks-test")?.questions).toHaveLength(10);
    expect(course[1].exam).toMatchObject({ soon: false });
    expect(course[1].exam?.questions).toHaveLength(15);
    expect(course[1].unlocks).toEqual([expect.objectContaining({ type: "assetClass", assetClass: "BOND" })]);
  });

  it("в каждом вопросе один верный ответ и разбор; тест урока — 5 вопросов, тест 1.5 — 10", () => {
    for (const b of course) {
      for (const s of b.steps.filter((x) => !x.soon && x.kind !== "quest")) {
        if (s.kind === "lesson") expect(s.questions, s.slug).toHaveLength(5);
        for (const q of s.questions) {
          expect(q.correct, `${s.slug}/${q.id}`).toBeLessThan(q.options.length);
          expect(q.explanation.length, `${s.slug}/${q.id}`).toBeGreaterThan(10);
        }
      }
    }
    expect(course[0].steps.find((s) => s.slug === "money-test")?.questions).toHaveLength(10);
  });

  it("ученику не попадают паспорт, заметки, источники и пометки «Визуал»; у каждого визуала есть рисунок", () => {
    for (const s of course.flatMap((b) => b.steps).filter((x) => x.kind === "lesson")) {
      expect(s.body, s.slug).not.toMatch(/Паспорт|Заметки редактор|Визуал|Источники|Карточка внизу|Подпись над|Подпись шага|Начать тест/);
      for (const n of visualRefs(s.body)) expect(s.visuals[n], `${s.slug} ::visual ${n}`).toBeDefined();
    }
    for (const f of fs.readdirSync(path.resolve("src/content/learning/notes"))) expect(f).toMatch(/^[12]\.\d+-[a-z0-9-]+\.md$/);
  });

  function tmpCourse(files: Record<string, string>) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "learning-"));
    for (const [f, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
      fs.writeFileSync(path.join(dir, f), text);
    }
    return dir;
  }
  const q = (correct: number) => ({ id: `q${Math.random().toString(36).slice(2, 6)}`, text: "?", options: ["a", "b", "c"], correct, explanation: "e" });
  const courseJson = JSON.stringify({ blocks: [{ slug: "b", title: "B", steps: [{ slug: "l", kind: "lesson" }] }] });
  const lesson = "---\ntitle: Урок\n---\n\nТекст";

  it("ошибки контента — понятный текст с именем файла", () => {
    const bad = (files: Record<string, string>) => () => loadCourse(5, tmpCourse(files));
    expect(bad({ "course.json": courseJson, "lessons/l.md": lesson, "tests/l.json": JSON.stringify({ questions: [q(0)] }) })).toThrow(
      /tests\/l\.json: в тесте урока должно быть 5 вопросов/,
    );
    expect(
      bad({ "course.json": courseJson, "lessons/l.md": lesson, "tests/l.json": JSON.stringify({ questions: Array.from({ length: 5 }, () => q(7)) }) }),
    ).toThrow(/correct — номер варианта/);
    expect(bad({ "course.json": courseJson, "tests/l.json": "{}" })).toThrow(/нет файла урока lessons\/l\.md/);
    expect(bad({ "course.json": JSON.stringify({ blocks: [{ slug: "b", title: "B", steps: [{ slug: "x", kind: "quest" }] }] }) })).toThrow(/нет квеста quests\/x\.json/);
    expect(bad({ "course.json": "{oops" })).toThrow(ContentError);
  });

  it("шапка урока: unlocks требует unlockMessage, класс — только из списка", () => {
    expect(() => parseLessonMarkdown("---\ntitle: X\nunlocks: BOND\n---\nТекст", "x.md")).toThrow(/unlockMessage/);
    expect(() => parseLessonMarkdown("---\ntitle: X\nunlocks: CRYPTO\nunlockMessage: m\n---\nТекст", "x.md")).toThrow(ContentError);
    expect(parseLessonMarkdown("---\ntitle: X\nminutes: 4\n---\nТекст", "x.md")).toMatchObject({ title: "X", minutes: 4, body: "Текст" });
  });
});

describe("квесты проходятся до конца", () => {
  const course = loadCourse(learning.lessonTest.questions);
  const quest = (slug: string) => course.flatMap((b) => b.steps).find((s) => s.slug === slug)!.quest!;

  it("1.3 «Первые 10 000»: три раунда, по одному лучшему варианту, итог по трём уровням", () => {
    const q = quest("first-10000") as ChoiceQuest;
    expect(q.type).toBe("choice");
    expect(q.rounds).toHaveLength(3);
    const best = q.rounds.map((r) => r.options.findIndex((o) => o.best));
    expect(best).toEqual([2, 1, 3]); // В, Б, Г по документу
    const tier = (n: number) => q.results.find((r) => n >= r.min)!.medal;
    expect([tier(3), tier(2), tier(1), tier(0)]).toEqual(["gold", "silver", "bronze", "bronze"]);
    expect(q.rewind?.rows.at(-1)?.values).toEqual([3240, 8410]);
  });

  it("1.8 «Все покупают» на движке квест-сцен: 6 сцен, счёт как в прототипе, «Хладнокровие» и «А если бы…»", () => {
    const q = quest("everyone-buys") as ScenesQuest;
    expect(q.type).toBe("scenes");
    expect(q.scenes).toHaveLength(6);
    expect(q.counter.name).toBe("Хладнокровие");
    const allBest = q.scenes.map((s) => s.options.findIndex((o) => o.verdict === "best"));
    const sum = scenesSummary(q, allBest);
    expect(sum.best).toBe(6);
    expect(sceneTier(q, 6).name).toBe("Холодная голова");
    expect(sceneTier(q, 2).name).toBe("Все покупают, и ты тоже");
    // Лучший путь: только 2 000 ₽ после отчёта (16 акций по 120), остальное свободно
    expect(sum.fin).toMatchObject({ sh: [16], cash: 8080, debt: 0, extra: 0 });
    expect(Math.round(sum.finalValue)).toBe(16 * 95 + 8080);
    expect(sum.whatIf[0].values).toEqual(sum.whatIf[2].values); // «Ты» = «2 000 ₽ после отчёта, и держал»
    expect(sum.goal).toBeNull();
    // Худший путь: на всё в первый день, Олег, брат — долг и плата учтены
    const traps = [0, 0, 0, 0, 0, 0];
    const s = accountStates(q, traps).at(-1)!;
    expect(s.sh).toEqual([100]);
    expect(s.extra).toBe(990);
    expect(valueAt(s, [95])).toBe(100 * 95 + s.cash - 990);
  });

  it("2.7 «Инвест-клуб»: три компании, сумма → раскладка, совет Артёму, падение рынка — числа из документа", () => {
    const q = quest("choosing-stocks-quest") as ScenesQuest;
    expect(q.scenes).toHaveLength(5);
    const best = q.scenes.map((s) => s.options.findIndex((o) => o.verdict === "best"));
    expect(best).toEqual([2, 0, 3, 1, 2]); // В, А, Г, Б, В по документу
    // Основной путь: 20 000 ₽ поровну в «Хлебницу» и «Лайк-Софт», 10 000 ₽ на поездку
    const sum = scenesSummary(q, best);
    expect(sum.fin).toMatchObject({ sh: [200, 100, 0], cash: 10000, budget: 0 });
    expect(sum.finalValue).toBe(29400);
    expect(sum.worst).toBe(-2700); // день 60
    expect(sum.goal).toMatchObject({ ok: true });
    expect(sceneTier(q, sum.best).name).toBe("Выбор по цифрам");
    expect(sum.whatIf.map((r) => r.values)).toEqual([
      [-5000, -600, 6000],
      [0, 0, 0],
      [-2500, -300, 3000],
      [-5000, -600, 6000],
      [-4000, -800, 4000],
      [-10000, -6250, 7500],
      [-9000, -600, 12000],
    ]);
    // Сцена 4 «Продам всё»: 200 × 44 + 100 × 85 = 17 300 ₽ + 10 000
    const sold = scenesSummary(q, [2, 0, 3, 0, 2]);
    expect(sold.fin).toMatchObject({ sh: [0, 0, 0], cash: 27300 });
    // Сцена 4 «Докуплю на все свободные»: 113 «Хлебницы» и 58 «Лайк-Софта», свободно 98 → 30 606 ₽
    const added = scenesSummary(q, [2, 0, 3, 2, 2]);
    expect(added.fin).toMatchObject({ sh: [313, 158, 0], cash: 98 });
    expect(added.finalValue).toBe(30606);
    expect(added.goal).toMatchObject({ ok: false });
    // Всё в «Модный Ряд» из 30 000: 375 акций, докупить на падении нечем
    const mr = accountStates(q, [0, 2, 0, 2, 0]);
    expect(mr[2].sh).toEqual([0, 0, 375]);
    expect(mr[4].noCash).toBe(true);
    // 25 000 ₽ в «Модный Ряд» по 80 ₽ — 312 акций, остаток 40 ₽ (заметки методиста)
    expect(accountStates(q, [1, 2, 0, 1, 2])[2]).toMatchObject({ sh: [0, 0, 312], cash: 5040 });
  });

  it("2.10 «Ставка выросла»: стартовый портфель, вклад, долг брату, квартальный отчёт — числа из документа", () => {
    const q = quest("rate-change-quest") as ScenesQuest;
    const best = q.scenes.map((s) => s.options.findIndex((o) => o.verdict === "best"));
    expect(best).toEqual([1, 0, 3, 2, 1]); // Б, А, Г, В, Б по документу
    const sum = scenesSummary(q, best);
    expect(sum.worst).toBe(-2400); // день 1: 27 600 ₽
    expect(sum.fin).toMatchObject({ sh: [190, 95], cash: 0, deposit: 10120 });
    expect(sum.finalValue).toBe(28455);
    expect(sum.interest).toBe(607);
    expect(sum.goal).toMatchObject({ ok: true, text: expect.stringMatching(/^Да: вклад вернёт 10\s727 ₽$/) });
    expect(sum.whatIf.map((r) => r.values)).toEqual([
      [-4680, -1545, 1210],
      [-6000, -1050, 3300],
      [-2400, -2400, -2400],
      [-4680, -1545, 1210],
      [-6185, -1330, 3145],
    ]);
    // Сцена 4 «Докуплю»: вклад 10 120 → 215 акций по 47, свободно 15 → 28 670 ₽
    const added = scenesSummary(q, [1, 0, 3, 3, 1]);
    expect(added.fin).toMatchObject({ sh: [405, 95], cash: 15, deposit: 0 });
    expect(added.finalValue).toBe(28670);
    // Сцена 3 «Всё во вклад»: 27 600 ₽ → +1 656 ₽
    const all = scenesSummary(q, [1, 0, 0, 2, 1]);
    expect(all.fin).toMatchObject({ sh: [0, 0], deposit: 27600 });
    expect(all.interest).toBe(1656);
    // Сцена 3 «Займу у брата»: 108 и 54 акции, свободно 64, долг 10 000
    const debt = accountStates(q, [1, 0, 2])[3];
    expect(debt).toMatchObject({ sh: [408, 204], cash: 64, debt: 10000 });
    // Продал всё в день 1 и потом «часть во вклад»: 10 000 из свободных
    const soldFirst = accountStates(q, [0, 0, 3])[3];
    expect(soldFirst).toMatchObject({ sh: [0, 0], cash: 17600, deposit: 10000 });
    // Взнос в акциях — «зависит от цены»
    expect(scenesSummary(q, [1, 0, 1, 2, 1]).goal).toMatchObject({ ok: false, text: expect.stringContaining("гарантий нет") });
  });
});

describe("markdown урока", () => {
  it("заголовки, списки, врезка, картинка; чужие адреса картинок — обычный текст", () => {
    const blocks = parseMarkdown(
      ["## Раз", "", "Абзац **жирный**", "строка дальше", "", "- a", "- b", "", "> **Важно:** x", "", "![Подпись](/learning/a.svg)", "![x](https://evil.example/a.png)"].join("\n"),
    );
    expect(blocks.map((b) => b.t)).toEqual(["h2", "p", "ul", "quote", "img", "p"]);
    expect(blocks[1]).toEqual({ t: "p", text: "Абзац **жирный** строка дальше" });
    expect(blocks[2]).toEqual({ t: "ul", items: ["a", "b"] });
  });

  it("карточка, таблица и рисунок", () => {
    const blocks = parseMarkdown(["::: card Лайфхак", "Текст **важно**", "- пункт", ":::", "", "| A | B |", "| --- | --- |", "| 1 | 2 |", "", "::visual 3"].join("\n"));
    expect(blocks).toEqual([
      { t: "card", title: "Лайфхак", blocks: [{ t: "p", text: "Текст **важно**" }, { t: "ul", items: ["пункт"] }] },
      { t: "table", head: ["A", "B"], rows: [["1", "2"]] },
      { t: "visual", n: "3" },
    ]);
  });
});
