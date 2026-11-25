import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { QuizRunner } from "@/components/learning/quiz-runner";
import { BackButton } from "@/components/market/ui";
import { learning } from "@/config/economy";
import { getLesson } from "@/lib/learning/service";
import { requireReadyPlayer } from "@/lib/player";
import { safeDecode } from "@/lib/safe-redirect";

async function Test({ params }: { params: Promise<{ slug: string }> }) {
  const user = await requireReadyPlayer();
  const { slug } = await params;
  const lesson = await getLesson(user.id, safeDecode(slug));
  if (!lesson) notFound();
  if (lesson.status === "locked") redirect("/learn");
  return (
    <section className="-mt-2 flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <BackButton href={`/learn/lesson/${lesson.slug}`} />
        <div className="flex min-w-0 flex-col gap-0.5">
          <h1 className="m-0 truncate text-[17px] font-bold">Тест · {lesson.title}</h1>
          <span className="text-[13px] text-t2">
            {learning.lessonTest.xpPerCorrect} XP за верный ответ, +{learning.lessonTest.perfectFirstTryBonusXp} за все верные с первой попытки
          </span>
        </div>
      </div>
      <QuizRunner
        kind="TEST"
        slug={lesson.slug}
        lessonHref={`/learn/lesson/${lesson.slug}`}
        nextLessonHref={lesson.next ? `/learn/lesson/${lesson.next}` : null}
        passCorrect={learning.lessonTest.passCorrect}
        passShare={learning.exam.passShare}
      />
    </section>
  );
}

/** Тест урока: 5 вопросов, разбор после каждого ответа, итоги. */
export default function TestPage({ params }: PageProps<"/learn/lesson/[slug]/test">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-[20px] bg-white" />}>
      <Test params={params} />
    </Suspense>
  );
}
