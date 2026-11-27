import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseMarkdown } from "@/components/learning/markdown";
import { learning, levelForXp } from "@/config/economy";
import { ContentError, loadCourse, parseLessonMarkdown, visualRefs, type ChoiceQuest, type StoryQuest } from "@/lib/learning/content";
import { buildPath, currentStep, nextAfter, practiceUnlocked, type PathBlockInput, type StepProgress } from "@/lib/learning/path";
import { accountStates, storySummary, storyTier, valueAt } from "@/lib/learning/quest-story";
import { lessonTestXp, passNeed, questXp, testPassed, levelUps } from "@/lib/learning/scoring";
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
    expect(questXp("choice", 3)).toBe(60); // 30 + 3 × 10
    expect(questXp("story", 6)).toBe(60); // 30 + 6 × 5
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

  it("максимум блока 1 — 660 XP, блоков 1+2 — 1 440 XP; уровни 4 и 7", () => {
    const lesson = learning.lessonRead.xp + lessonTestXp(5, true);
    const block1 = 6 * lesson + learning.blockTest.xp + questXp("choice", 3) + questXp("story", 6) + learning.exam.xp;
    expect(block1).toBe(660);
    expect(levelForXp(block1)).toBe(4);
    const block2 = 8 * lesson + learning.blockTest.xp + 2 * questXp("choice", 3) + learning.exam.xp;
    expect(block1 + block2).toBe(1440);
    expect(levelForXp(block1 + block2)).toBe(7);
  });

  it("новые уровни: титул, рамка на 4/7/10, рублики на 10-м", () => {
    const ups = levelUps(0, 3200);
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

  it("блок 1 — шаги 1.1–1.9 и финальный тест, блок 2 — 11 шагов «Скоро» и финальный тест «Скоро»", () => {
    expect(course.map((b) => b.slug)).toEqual(["money", "stocks"]);
    expect(course[0].steps.map((s) => s.kind)).toEqual(["lesson", "lesson", "quest", "lesson", "test", "lesson", "lesson", "quest", "lesson"]);
    expect(course[0].steps.every((s) => !s.soon)).toBe(true);
    expect(course[0].exam?.questions).toHaveLength(15);
    expect(course[0].unlocks.map((u) => u.type)).toEqual(["block", "practice"]);
    expect(course[1].steps).toHaveLength(11);
    expect(course[1].steps.every((s) => s.soon)).toBe(true);
    expect(course[1].exam?.soon).toBe(true);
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
    for (const s of course[0].steps.filter((x) => x.kind === "lesson")) {
      expect(s.body, s.slug).not.toMatch(/Паспорт|Заметки редактор|Визуал|Источники|Карточка внизу|Подпись над/);
      for (const n of visualRefs(s.body)) expect(s.visuals[n], `${s.slug} ::visual ${n}`).toBeDefined();
    }
    for (const f of fs.readdirSync(path.resolve("src/content/learning/notes"))) expect(f).toMatch(/^1\.\d+-[a-z0-9-]+\.md$/);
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
  const quest = (slug: string) => course[0].steps.find((s) => s.slug === slug)!.quest!;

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

  it("1.8 «Все покупают»: 6 сцен, счёт как в прототипе, «Хладнокровие» и «А если бы…»", () => {
    const q = quest("everyone-buys") as StoryQuest;
    expect(q.scenes).toHaveLength(6);
    const allBest = q.scenes.map((s) => s.options.findIndex((o) => o.verdict === "best"));
    const sum = storySummary(q, allBest);
    expect(sum.cold).toBe(6);
    expect(storyTier(q, 6).name).toBe("Холодная голова");
    expect(storyTier(q, 2).name).toBe("Все покупают, и ты тоже");
    // Лучший путь: только 2 000 ₽ после отчёта (16 акций по 120), остальное свободно
    expect(sum.fin).toMatchObject({ sh: 16, cash: 8080, debt: 0, extra: 0 });
    expect(Math.round(sum.finalValue)).toBe(16 * 95 + 8080);
    expect(sum.whatIf[0].values).toEqual(sum.whatIf[2].values); // «Ты» = «2 000 ₽ после отчёта, и держал»
    // Худший путь: на всё в первый день, Олег, брат — долг и плата учтены
    const traps = [0, 0, 0, 0, 0, 0];
    const s = accountStates(q, traps).at(-1)!;
    expect(s.sh).toBe(100);
    expect(s.extra).toBe(990);
    expect(valueAt(s, 95)).toBe(100 * 95 + s.cash - 990);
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
