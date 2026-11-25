import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { QuizRunner } from "@/components/learning/quiz-runner";
import { BackButton } from "@/components/market/ui";
import { learning } from "@/config/economy";
import { formatRub } from "@/lib/format";
import { getLearningOverview } from "@/lib/learning/service";
import { requireReadyPlayer } from "@/lib/player";
import { safeDecode } from "@/lib/safe-redirect";

async function Exam({ params }: { params: Promise<{ block: string }> }) {
  const user = await requireReadyPlayer();
  const { block: raw } = await params;
  const { path } = await getLearningOverview(user.id);
  const block = path.find((b) => b.slug === safeDecode(raw));
  if (!block?.exam) notFound();
  if (block.exam.status === "locked") redirect("/learn");
  return (
    <section className="-mt-2 flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <BackButton href="/learn" />
        <div className="flex min-w-0 flex-col gap-0.5">
          <h1 className="m-0 truncate text-[17px] font-bold">Экзамен · {block.title}</h1>
          <span className="text-[13px] text-t2">
            Сдан от {Math.round(learning.exam.passShare * 100)}% верных · за первую сдачу +{learning.exam.xp} XP и{" "}
            {formatRub(learning.exam.rubliks, { decimals: 0 })}
          </span>
        </div>
      </div>
      <QuizRunner
        kind="EXAM"
        slug={block.slug}
        passCorrect={learning.lessonTest.passCorrect}
        passShare={learning.exam.passShare}
      />
    </section>
  );
}

/** Экзамен блока: открывается после сдачи тестов всех уроков блока. */
export default function ExamPage({ params }: PageProps<"/learn/exam/[block]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-[20px] bg-white" />}>
      <Exam params={params} />
    </Suspense>
  );
}
