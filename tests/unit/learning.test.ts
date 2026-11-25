import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseMarkdown } from "@/components/learning/markdown";
import { learning, levelForXp } from "@/config/economy";
import { ContentError, loadCourse, parseLessonMarkdown } from "@/lib/learning/content";
import { buildPath, currentStep, type PathInput } from "@/lib/learning/path";
import { examPassed, lessonTestPassCoins, lessonTestPassed, lessonTestRewardSteps, lessonTestXp, levelUps } from "@/lib/learning/scoring";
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

describe("подсчёт наград за тест и экзамен", () => {
  it("тест: 10 XP за верный, +20 за 5/5 только с первой попытки; максимум 70", () => {
    expect(lessonTestXp(5, 5, true)).toBe(70);
    expect(lessonTestXp(3, 5, true)).toBe(30);
    expect(lessonTestXp(5, 5, false)).toBe(50);
    expect(lessonTestXp(0, 5, true)).toBe(0);
  });

  it("ступени по лучшему результату: 2/5 → 20, потом 5/5 → +30, потом 5/5 → 0", () => {
    const granted = new Set<string>();
    const award = (correct: number, first: boolean) => {
      let xp = 0;
      for (const s of lessonTestRewardSteps(correct, 5, first)) {
        if (granted.has(s.step)) continue; // уже в журнале — ON CONFLICT DO NOTHING
        granted.add(s.step);
        if (s.currency === "XP") xp += s.amount;
      }
      return xp;
    };
    expect([award(2, true), award(5, false), award(5, false)]).toEqual([20, 30, 0]);
    // Бонус за 5/5 — только с первой попытки, ступени не повторяются
    expect(lessonTestRewardSteps(5, 5, true).map((s) => s.step)).toEqual(["xp:1", "xp:2", "xp:3", "xp:4", "xp:5", "perfect", "pass", "pass_bonus"]);
    expect(lessonTestRewardSteps(3, 5, false).map((s) => s.step)).toEqual(["xp:1", "xp:2", "xp:3"]);
  });

  it("тест сдан от 4 верных; экзамен — от 80%", () => {
    expect([lessonTestPassed(3), lessonTestPassed(4)]).toEqual([false, true]);
    expect([examPassed(7, 10), examPassed(8, 10), examPassed(0, 0)]).toEqual([false, true, false]);
  });

  it("монеты за сдачу теста: база и бонус от 90% верных", () => {
    const t = learning.lessonTest;
    expect(lessonTestPassCoins(4, 5)).toBe(t.coinsOnPass);
    expect(lessonTestPassCoins(5, 5)).toBe(t.coinsOnPass + t.coinsBonus);
  });

  it("новые уровни: титул, рамка на 5/10/15, рублики на 10-м", () => {
    expect(levelForXp(99)).toBe(1);
    expect(levelUps(90, 260).map((u) => u.level)).toEqual([2, 3]);
    const five = levelUps(0, 1_000).find((u) => u.level === 5)!;
    expect(five).toMatchObject({ title: "Начинающий инвестор", frame: "bronze", rubliks: 0 });
    const ten = levelUps(2_000, 2_700).find((u) => u.level === 10)!;
    expect(ten).toMatchObject({ frame: "silver", rubliks: 10_000 });
    expect(levelUps(500, 500)).toEqual([]);
  });
});

describe("дорожка уроков", () => {
  const block = (slug: string, hasExam: boolean, lessons: string[], examPassed = false) => ({
    id: slug,
    slug,
    title: slug,
    subtitle: null,
    hasExam,
    examPassed,
    lessons: lessons.map((l) => ({ id: l, slug: l, title: l, minutes: null })),
  });
  const p = (attempts: number, passed = false, read = false) => ({
    readAt: read ? new Date() : null,
    attempts,
    passedAt: passed ? new Date() : null,
    bestScore: passed ? 5 : attempts ? 2 : 0,
  });

  it("новый игрок: открыт только первый урок, экзамен закрыт, отдельные уроки открыты", () => {
    const input: PathInput = {
      blocks: [block("b1", true, ["a", "b"]), block("b2", true, ["c"]), block("extra", false, ["bonds"])],
      progress: new Map(),
    };
    const path = buildPath(input);
    expect(path[0].lessons.map((l) => l.status)).toEqual(["open", "locked"]);
    expect(path[0].exam?.status).toBe("locked");
    expect(path[1].lessons[0].status).toBe("locked");
    expect(path[2].lessons[0].status).toBe("open");
    expect(path[2].exam).toBeNull();
    expect(currentStep(path)).toBe("lesson:a");
  });

  it("проваленный тест открывает следующий урок, экзамен — только когда все тесты сданы", () => {
    const path = buildPath({
      blocks: [block("b1", true, ["a", "b"]), block("b2", true, ["c"])],
      progress: new Map([["a", p(1)], ["b", p(1, true)]]),
    });
    expect(path[0].lessons.map((l) => l.status)).toEqual(["attempted", "passed"]);
    expect(path[0].exam?.status).toBe("locked");
    expect(path[1].lessons[0].status).toBe("open"); // следующий блок — после попытки последнего урока
  });

  it("все тесты блока сданы — экзамен открыт; сдан — отмечен", () => {
    const progress = new Map([["a", p(2, true)], ["b", p(1, true)]]);
    expect(buildPath({ blocks: [block("b1", true, ["a", "b"])], progress })[0].exam?.status).toBe("open");
    expect(buildPath({ blocks: [block("b1", true, ["a", "b"], true)], progress })[0].exam?.status).toBe("passed");
  });
});

describe("учебный контент (src/content/learning)", () => {
  it("весь контент проходит проверку: в тесте урока ровно 5 вопросов, один верный, объяснения есть", () => {
    const course = loadCourse(learning.lessonTest.questions);
    expect(course.length).toBeGreaterThanOrEqual(1);
    for (const b of course) {
      for (const l of b.lessons) {
        expect(l.questions, l.slug).toHaveLength(learning.lessonTest.questions);
        for (const q of l.questions) {
          expect(q.options.length, `${l.slug}/${q.id}`).toBeGreaterThanOrEqual(3);
          expect(q.correct, `${l.slug}/${q.id}`).toBeLessThan(q.options.length);
        }
      }
    }
    expect(course[0].exam?.length).toBeGreaterThanOrEqual(5);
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
  const course = JSON.stringify({ blocks: [{ slug: "b", title: "B", exam: false, lessons: ["l"] }] });
  const lesson = "---\ntitle: Урок\n---\n\nТекст";

  it("ошибки контента — понятный текст с именем файла", () => {
    const bad = (files: Record<string, string>) => () => loadCourse(5, tmpCourse(files));
    expect(bad({ "course.json": course, "lessons/l.md": lesson, "tests/l.json": JSON.stringify({ questions: [q(0)] }) })).toThrow(
      /tests\/l\.json: в тесте урока должно быть 5 вопросов/,
    );
    expect(
      bad({ "course.json": course, "lessons/l.md": lesson, "tests/l.json": JSON.stringify({ questions: Array.from({ length: 5 }, () => q(7)) }) }),
    ).toThrow(/correct — номер варианта/);
    expect(bad({ "course.json": course, "tests/l.json": "{}" })).toThrow(/нет файла урока lessons\/l\.md/);
    expect(bad({ "course.json": "{oops" })).toThrow(ContentError);
  });

  it("шапка урока: unlocks требует unlockMessage, класс — только из списка", () => {
    expect(() => parseLessonMarkdown("---\ntitle: X\nunlocks: BOND\n---\nТекст", "x.md")).toThrow(/unlockMessage/);
    expect(() => parseLessonMarkdown("---\ntitle: X\nunlocks: CRYPTO\nunlockMessage: m\n---\nТекст", "x.md")).toThrow(ContentError);
    expect(parseLessonMarkdown("---\ntitle: X\nminutes: 4\n---\nТекст", "x.md")).toMatchObject({ title: "X", minutes: 4, body: "Текст" });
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
});
