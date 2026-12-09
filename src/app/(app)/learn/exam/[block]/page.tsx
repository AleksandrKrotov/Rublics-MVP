import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { QuizRunner } from "@/components/learning/quiz-runner";
import { TestCover } from "@/components/learning/test-cover";
import { learning } from "@/config/economy";
import { formatInt, plural } from "@/lib/format";
import { passNeed } from "@/lib/learning/scoring";
import { isDemoMode } from "@/lib/demo/guard";
import { getExam } from "@/lib/learning/service";
import { requireReadyPlayer } from "@/lib/player";
import { safeDecode } from "@/lib/safe-redirect";

async function Exam({ params, searchParams }: { params: Promise<{ block: string }>; searchParams: Promise<{ start?: string }> }) {
  const user = await requireReadyPlayer();
  const [{ block: raw }, sp] = await Promise.all([params, searchParams]);
  const data = await getExam(user.id, safeDecode(raw));
  if (!data) notFound();
  const { block, exam, questions: n, stepCount } = data;
  if (exam.status === "locked" || exam.status === "soon") redirect("/learn");
  if (sp.start === "1") return <QuizRunner kind="EXAM" slug={block.slug} caption={`${exam.title} · ${block.title}`} hideRating={isDemoMode()} />;
  const opens = block.unlocks.map((u) => u.title).join(", ");
  return (
    <TestCover
      badge={`${block.title} · шаг ${stepCount} из ${stepCount}`}
      title={`${exam.title} блока`}
      text={`Вопросы по всем шагам блока «${block.title}». Правильные ответы и разбор покажем после теста.${opens ? ` Сдашь — откроется: ${opens}.` : ""}`}
      chips={[
        `${n} ${plural(n, ["вопрос", "вопроса", "вопросов"])}`,
        `сдан от ${passNeed(n)} верных`,
        `+${learning.exam.xp} XP и ${formatInt(learning.exam.rubliks)} рубликов`,
      ]}
      note="Награда — только за первую сдачу. Пересдавать можно сколько угодно: вопросы и варианты каждый раз в новом порядке."
      best={exam.best != null ? `Лучший результат: ${Math.round(exam.best * 100)}%` : null}
      startHref={`/learn/exam/${block.slug}?start=1`}
    />
  );
}

/** Финальный тест блока (макеты «9 · Экзамен блока» и «9.1 · Итоги экзамена»). */
export default function ExamPage({ params, searchParams }: PageProps<"/learn/exam/[block]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-3xl bg-white" />}>
      <Exam params={params} searchParams={searchParams as Promise<{ start?: string }>} />
    </Suspense>
  );
}
