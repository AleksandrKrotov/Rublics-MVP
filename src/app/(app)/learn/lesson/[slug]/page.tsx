import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Markdown } from "@/components/learning/markdown";
import { ReadTracker } from "@/components/learning/read-tracker";
import { BackButton } from "@/components/market/ui";
import { getLesson } from "@/lib/learning/service";
import { requireReadyPlayer } from "@/lib/player";
import { safeDecode } from "@/lib/safe-redirect";

async function Lesson({ params }: { params: Promise<{ slug: string }> }) {
  const user = await requireReadyPlayer();
  const { slug } = await params;
  const lesson = await getLesson(user.id, safeDecode(slug));
  if (!lesson) notFound();
  if (lesson.status === "locked") redirect("/learn");

  return (
    <article className="-mt-2 flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <BackButton href="/learn" />
        <span className="text-[13px] text-t2">
          Урок {lesson.position} из {lesson.blockSize} · {lesson.blockTitle}
        </span>
      </div>
      <div className="flex flex-col gap-1 px-1">
        <h1 className="m-0 text-[28px] leading-tight font-bold">{lesson.title}</h1>
        {lesson.minutes && <span className="text-[13px] text-t2">{lesson.minutes} мин чтения</span>}
      </div>
      <div className="rounded-[20px] bg-white p-4">
        <Markdown source={lesson.body} />
      </div>
      <ReadTracker slug={lesson.slug} alreadyRead={lesson.read} />
      <Link
        href={`/learn/lesson/${lesson.slug}/test`}
        className="flex h-[52px] items-center justify-center rounded-2xl bg-ink text-base font-bold text-white"
      >
        Пройти тест
      </Link>
    </article>
  );
}

/** Экран урока: заголовок, материал, «Пройти тест». */
export default function LessonPage({ params }: PageProps<"/learn/lesson/[slug]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-[20px] bg-white" />}>
      <Lesson params={params} />
    </Suspense>
  );
}
