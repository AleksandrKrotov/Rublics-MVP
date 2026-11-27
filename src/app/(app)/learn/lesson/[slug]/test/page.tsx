import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { QuizRunner } from "@/components/learning/quiz-runner";
import { stepHref } from "@/lib/learning/path";
import { getStep } from "@/lib/learning/service";
import { requireReadyPlayer } from "@/lib/player";
import { safeDecode } from "@/lib/safe-redirect";

async function Test({ params }: { params: Promise<{ slug: string }> }) {
  const user = await requireReadyPlayer();
  const { slug } = await params;
  const lesson = await getStep(user.id, safeDecode(slug));
  if (!lesson) notFound();
  if (lesson.status === "locked" || lesson.status === "soon") redirect("/learn");
  if (lesson.kind !== "LESSON") redirect(stepHref(lesson));
  return (
    <QuizRunner
      kind="TEST"
      slug={lesson.slug}
      caption={`Тест · ${lesson.title}`}
      lessonHref={`/learn/lesson/${lesson.slug}`}
      next={lesson.next}
      bridge={lesson.bridge}
    />
  );
}

/** Тест урока (макета «8.3 · Тест» нет — в стиле «9 · Экзамен блока»): разбор после каждого ответа, итоги. */
export default function TestPage({ params }: PageProps<"/learn/lesson/[slug]/test">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-3xl bg-white" />}>
      <Test params={params} />
    </Suspense>
  );
}
