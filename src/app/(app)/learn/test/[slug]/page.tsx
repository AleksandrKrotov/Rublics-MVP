import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { QuizRunner } from "@/components/learning/quiz-runner";
import { TestCover } from "@/components/learning/test-cover";
import { learning } from "@/config/economy";
import { plural } from "@/lib/format";
import { stepHref } from "@/lib/learning/path";
import { passNeed } from "@/lib/learning/scoring";
import { getStep } from "@/lib/learning/service";
import { requireReadyPlayer } from "@/lib/player";
import { safeDecode } from "@/lib/safe-redirect";

async function BlockTest({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ start?: string }> }) {
  const user = await requireReadyPlayer();
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const step = await getStep(user.id, safeDecode(slug));
  if (!step) notFound();
  if (step.status === "locked" || step.status === "soon") redirect("/learn");
  if (step.kind !== "TEST") redirect(stepHref(step));
  if (sp.start === "1") return <QuizRunner kind="TEST" slug={step.slug} caption={step.title} next={step.next} />;
  const n = step.questions;
  return (
    <TestCover
      badge={`${step.blockTitle} · шаг ${step.stepNumber} из ${step.stepCount}`}
      title={step.title}
      text={`Проверим всё, что было в блоке «${step.blockTitle}» до этого шага. После каждого ответа — разбор, в конце — подсказки, что повторить.`}
      chips={[`${n} ${plural(n, ["вопрос", "вопроса", "вопросов"])}`, `сдан от ${passNeed(n)} верных`, `+${learning.blockTest.xp} XP за первую сдачу`]}
      note="Пересдавать можно сколько угодно: вопросы те же, порядок вариантов меняется. XP — только за первую сдачу."
      best={step.bestScore > 0 ? `Лучший результат: ${step.bestScore} из ${n}` : null}
      startHref={`/learn/test/${step.slug}?start=1`}
    />
  );
}

/** Тест блока (шаг 1.5): обложка, затем вопросы с разбором и экран итогов с подсказками «Что повторить». */
export default function BlockTestPage({ params, searchParams }: PageProps<"/learn/test/[slug]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-3xl bg-white" />}>
      <BlockTest params={params} searchParams={searchParams as Promise<{ start?: string }>} />
    </Suspense>
  );
}
