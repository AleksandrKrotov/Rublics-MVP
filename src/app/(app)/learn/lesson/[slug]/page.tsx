import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Markdown } from "@/components/learning/markdown";
import { ReadTracker } from "@/components/learning/read-tracker";
import { CloseLink, Disclaimer, Segments, primaryBtn } from "@/components/learning/ui";
import { learning } from "@/config/economy";
import { plural } from "@/lib/format";
import { stepHref } from "@/lib/learning/path";
import { lessonTestMaxXp } from "@/lib/learning/scoring";
import { getStep } from "@/lib/learning/service";
import { requireReadyPlayer } from "@/lib/player";
import { safeDecode } from "@/lib/safe-redirect";

// Экран урока (макета «8.2 · Урок» нет — в стиле остальных: фон страницы, белые карточки r24–28, красный акцент).

async function Lesson({ params }: { params: Promise<{ slug: string }> }) {
  const user = await requireReadyPlayer();
  const { slug } = await params;
  const lesson = await getStep(user.id, safeDecode(slug));
  if (!lesson) notFound();
  if (lesson.status === "locked" || lesson.status === "soon") redirect("/learn");
  if (lesson.kind !== "LESSON") redirect(stepHref(lesson));
  const maxXp = lessonTestMaxXp(lesson.questions);

  return (
    <article className="-mt-2 flex flex-col gap-[18px]">
      <div className="flex items-center gap-3">
        <CloseLink label="Закрыть урок" />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span className="truncate text-[13px] font-medium text-t2">
            {lesson.blockTitle} · урок {lesson.lessonNumber} из {lesson.lessonCount}
          </span>
          <Segments total={lesson.lessonCount} done={lesson.lessonNumber ?? 1} />
        </div>
      </div>
      <div className="mt-2 flex flex-col gap-2">
        <h1 className="m-0 text-[32px] leading-[1.12] font-bold">{lesson.title}</h1>
        {lesson.minutes && <span className="text-[13px] text-t2">{lesson.minutes} мин чтения</span>}
      </div>
      <Markdown source={lesson.body} visuals={lesson.visuals} />
      <ReadTracker slug={lesson.slug} alreadyRead={lesson.read} />
      <section className="mt-1 flex flex-col gap-3.5 rounded-3xl bg-white px-4 py-5" aria-label="Тест по уроку">
        <div className="flex flex-col gap-1">
          <span className="text-[20px] font-bold">Дочитал? Проверим себя</span>
          <span className="text-[14px] text-t2">
            {lesson.questions} {plural(lesson.questions, ["вопрос", "вопроса", "вопросов"])} · до +{maxXp} XP
          </span>
        </div>
        <span className="flex h-9 items-center gap-2 self-start rounded-[18px] bg-[#fce2e1] px-3 text-[14px] font-semibold text-brand">
          +{learning.lessonRead.xp} XP за дочитанный урок
        </span>
        <Link href={`/learn/lesson/${lesson.slug}/test`} className={primaryBtn}>
          Пройти тест
        </Link>
      </section>
      <Disclaimer />
    </article>
  );
}

/** Экран урока: шапка с прогрессом блока, текст с рисунками и карточками, переход к тесту. */
export default function LessonPage({ params }: PageProps<"/learn/lesson/[slug]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-[28px] bg-white" />}>
      <Lesson params={params} />
    </Suspense>
  );
}
