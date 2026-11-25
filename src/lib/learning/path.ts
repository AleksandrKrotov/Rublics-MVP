// Дорожка уроков: что открыто, что пройдено, когда открывается экзамен. Чистая функция — проверяется тестами.
//
// Правила:
//  - блоки с экзаменом идут цепочкой: следующий урок открывается после любой завершённой попытки теста
//    предыдущего (к следующему уроку можно идти сразу, даже если тест не сдан);
//    первый урок блока — после попытки теста последнего урока предыдущего блока;
//  - блоки без экзамена («Отдельные уроки») открыты сразу;
//  - экзамен блока открывается, когда тесты всех уроков блока сданы (passCorrect верных и больше).

export type LessonProgressView = { readAt: Date | null; attempts: number; passedAt: Date | null; bestScore: number };
export type PathInput = {
  blocks: {
    id: string;
    slug: string;
    title: string;
    subtitle: string | null;
    hasExam: boolean;
    examPassed: boolean;
    lessons: { id: string; slug: string; title: string; minutes: number | null }[];
  }[];
  progress: Map<string, LessonProgressView>;
};

export type LessonStatus = "locked" | "open" | "read" | "attempted" | "passed";

export function buildPath({ blocks, progress }: PathInput) {
  let chainOpen = true; // открыт ли следующий урок цепочки
  return blocks.map((b) => {
    const lessons = b.lessons.map((l) => {
      const p = progress.get(l.id);
      const open = b.hasExam ? chainOpen : true;
      const status: LessonStatus = !open
        ? "locked"
        : p?.passedAt
          ? "passed"
          : p && p.attempts > 0
            ? "attempted"
            : p?.readAt
              ? "read"
              : "open";
      if (b.hasExam) chainOpen = open && Boolean(p && p.attempts > 0);
      return { ...l, status, bestScore: p?.bestScore ?? 0, read: Boolean(p?.readAt) };
    });
    const allPassed = lessons.every((l) => l.status === "passed");
    const exam = b.hasExam
      ? { status: b.examPassed ? ("passed" as const) : allPassed ? ("open" as const) : ("locked" as const) }
      : null;
    return { id: b.id, slug: b.slug, title: b.title, subtitle: b.subtitle, lessons, exam };
  });
}
export type LearningPath = ReturnType<typeof buildPath>;

/** Текущий шаг для подсветки: первый открытый и не сданный урок или открытый экзамен. */
export function currentStep(path: LearningPath): string | null {
  for (const b of path) {
    for (const l of b.lessons) if (l.status !== "locked" && l.status !== "passed") return `lesson:${l.slug}`;
    if (b.exam?.status === "open") return `exam:${b.slug}`;
  }
  return null;
}
