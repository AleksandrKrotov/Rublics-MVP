// Дорожка «Тропа»: что открыто, что пройдено, какой шаг текущий. Чистая функция — проверяется тестами.
//
// Правила:
//  - шаги блока открываются по очереди: следующий — после того, как пройден предыдущий:
//      урок — после любой завершённой попытки его теста (проваленный тест не держит),
//      тест блока — после сдачи (от 80%), квест — после прохождения до конца;
//  - финальный тест блока открывается после последнего шага блока;
//  - блок, который открывает финальный тест другого блока (course.json: unlocks), закрыт до его сдачи;
//    первый шаг такого блока открывается вместе с блоком;
//  - шаги и финальный тест «Скоро» (контента ещё нет) не открываются и останавливают цепочку.

import type { CourseUnlock } from "@/lib/learning/content";

export type StepKind = "LESSON" | "TEST" | "QUEST";
export type StepProgress = { readAt: Date | null; attempts: number; passedAt: Date | null; bestScore: number };

export type PathBlockInput = {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  hasExam: boolean;
  examSoon: boolean;
  examTitle: string | null;
  examPassed: boolean;
  /** Лучший результат финального теста, доля верных (0…1); null — попыток не было. */
  examBest: number | null;
  unlocks: CourseUnlock[];
  steps: { id: string; slug: string; title: string; kind: StepKind; minutes: number | null; comingSoon: boolean; questions: number }[];
};
export type PathInput = { blocks: PathBlockInput[]; progress: Map<string, StepProgress> };

export type StepStatus = "soon" | "locked" | "open" | "read" | "attempted" | "passed";
export type ExamStatus = "soon" | "locked" | "open" | "passed";

/** Пройден ли шаг настолько, чтобы открыть следующий. */
function stepDone(kind: StepKind, p: StepProgress | undefined) {
  if (!p) return false;
  return kind === "LESSON" ? p.attempts > 0 : Boolean(p.passedAt);
}

function stepStatus(kind: StepKind, p: StepProgress | undefined): StepStatus {
  if (p?.passedAt) return "passed";
  if (p && p.attempts > 0) return "attempted";
  if (kind === "LESSON" && p?.readAt) return "read";
  return "open";
}

export function buildPath({ blocks, progress }: PathInput) {
  // Кто какой блок открывает
  const unlockedBy = new Map<string, PathBlockInput>();
  for (const b of blocks) for (const u of b.unlocks) if (u.type === "block") unlockedBy.set(u.block, b);

  return blocks.map((b) => {
    const opener = unlockedBy.get(b.slug);
    const unlocked = opener ? opener.examPassed : true;
    let chainOpen = unlocked;
    const steps = b.steps.map((s) => {
      const p = progress.get(s.id);
      const status: StepStatus = s.comingSoon ? "soon" : chainOpen ? stepStatus(s.kind, p) : "locked";
      chainOpen = chainOpen && !s.comingSoon && stepDone(s.kind, p);
      return { ...s, status, bestScore: p?.bestScore ?? 0, read: Boolean(p?.readAt) };
    });
    const exam = b.hasExam
      ? {
          title: b.examTitle ?? "Финальный тест",
          status: (b.examSoon ? "soon" : b.examPassed ? "passed" : chainOpen ? "open" : "locked") as ExamStatus,
          best: b.examBest,
        }
      : null;
    return {
      id: b.id,
      slug: b.slug,
      title: b.title,
      subtitle: b.subtitle,
      unlocked,
      /** Чей финальный тест открывает этот блок. */
      lockedBy: opener && !unlocked ? opener.title : null,
      done: b.hasExam ? b.examPassed : steps.every((s) => s.status === "passed"),
      steps,
      exam,
      unlocks: b.unlocks,
    };
  });
}
export type LearningPath = ReturnType<typeof buildPath>;
export type PathBlock = LearningPath[number];
export type PathStep = PathBlock["steps"][number];

/** Адрес шага на экране. */
export function stepHref(step: { kind: StepKind; slug: string }) {
  if (step.kind === "QUEST") return `/learn/quest/${step.slug}`;
  if (step.kind === "TEST") return `/learn/test/${step.slug}`;
  return `/learn/lesson/${step.slug}`;
}
export const examHref = (blockSlug: string) => `/learn/exam/${blockSlug}`;

/** Текущий шаг: первый открытый и ещё не пройденный шаг (урок с несданным тестом уже открыл следующий — его пропускаем)
 *  или открытый финальный тест. */
export function currentStep(path: LearningPath): { block: PathBlock; step: PathStep | null; href: string } | null {
  for (const b of path) {
    for (const s of b.steps) {
      const waiting = s.status === "open" || s.status === "read" || (s.status === "attempted" && s.kind !== "LESSON");
      if (waiting) return { block: b, step: s, href: stepHref(s) };
    }
    if (b.exam?.status === "open") return { block: b, step: null, href: examHref(b.slug) };
  }
  return null;
}

/** Блок, который показывать развёрнутым: с текущим шагом, иначе первый открытый и не завершённый, иначе последний. */
export function activeBlock(path: LearningPath) {
  return currentStep(path)?.block ?? path.find((b) => b.unlocked && !b.done) ?? path.at(-1) ?? null;
}

/** Открыты ли викторины и квесты вне дорожки (финальный тест с unlocks: practice сдан). */
export function practiceUnlocked(path: LearningPath) {
  return path.some((b) => b.exam?.status === "passed" && b.unlocks.some((u) => u.type === "practice"));
}

/** Следующий шаг после данного (через границу блока — первый шаг следующего блока или его финальный тест). */
export function nextAfter(path: LearningPath, slug: string): { href: string; title: string } | null {
  const flat: { href: string; title: string; key: string }[] = [];
  for (const b of path) {
    for (const s of b.steps) if (!s.comingSoon) flat.push({ href: stepHref(s), title: s.title, key: s.slug });
    if (b.exam && b.exam.status !== "soon") flat.push({ href: examHref(b.slug), title: b.exam.title, key: `exam:${b.slug}` });
  }
  const i = flat.findIndex((x) => x.key === slug);
  return i >= 0 && flat[i + 1] ? { href: flat[i + 1].href, title: flat[i + 1].title } : null;
}
