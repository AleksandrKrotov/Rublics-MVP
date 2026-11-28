import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { ChoiceQuestRunner } from "@/components/learning/quest-choice";
import { ScenesQuestRunner } from "@/components/learning/quest-scenes";
import { stepHref } from "@/lib/learning/path";
import { getStep } from "@/lib/learning/service";
import { requireReadyPlayer } from "@/lib/player";
import { safeDecode } from "@/lib/safe-redirect";

async function Quest({ params }: { params: Promise<{ slug: string }> }) {
  const user = await requireReadyPlayer();
  const { slug } = await params;
  const step = await getStep(user.id, safeDecode(slug));
  if (!step) notFound();
  if (step.status === "locked" || step.status === "soon") redirect("/learn");
  if (step.kind !== "QUEST") redirect(stepHref(step));
  if (!step.quest) notFound();
  const caption = `${step.blockTitle} · шаг ${step.stepNumber} из ${step.stepCount}`;
  return step.quest.type === "choice" ? (
    <ChoiceQuestRunner slug={step.slug} quest={step.quest} caption={caption} next={step.next} />
  ) : (
    <ScenesQuestRunner slug={step.slug} quest={step.quest} caption={caption} next={step.next} />
  );
}

/** Квест: обложка (макет «10 · Челлендж — правила»), раунды/сцены, итоги с наградой. */
export default function QuestPage({ params }: PageProps<"/learn/quest/[slug]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-[28px] bg-white" />}>
      <Quest params={params} />
    </Suspense>
  );
}
