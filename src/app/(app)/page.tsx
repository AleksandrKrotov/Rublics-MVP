import { Suspense } from "react";
import Link from "next/link";
import { IconChevronRight } from "@/components/icons";
import { toneClass } from "@/components/market/ui";
import { StoryRings } from "@/components/news/story-rings";
import { formatPct1, formatRub } from "@/lib/format";
import { getLearningOverview } from "@/lib/learning/service";
import { getPortfolioView } from "@/lib/market/queries";
import { listStories } from "@/lib/news/queries";
import { requireReadyPlayer } from "@/lib/player";
import { cn } from "@/lib/utils";

const card = "flex items-center gap-3 rounded-3xl bg-white p-4 outline-none focus-visible:ring-2 focus-visible:ring-ring";

async function Home() {
  const user = await requireReadyPlayer();
  const [stories, portfolio, learning] = await Promise.all([
    listStories(user.id),
    getPortfolioView(user.id),
    getLearningOverview(user.id),
  ]);
  const step = learning.current;
  const stepTitle = step?.startsWith("lesson:")
    ? learning.path.flatMap((b) => b.lessons).find((l) => `lesson:${l.slug}` === step)?.title
    : step?.startsWith("exam:")
      ? `Экзамен: ${learning.path.find((b) => `exam:${b.slug}` === step)?.title ?? ""}`
      : null;
  const dayAbs = Number(portfolio?.day.abs ?? 0);

  return (
    <>
      <StoryRings stories={stories.map((s) => ({ slug: s.slug, title: s.title, bg: s.bg, viewed: s.viewed }))} />
      {portfolio && (
        <Link href="/market" className={card}>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-sm font-medium text-t2">Портфель</span>
            <span className="text-[28px] leading-[1.1] font-bold">{formatRub(portfolio.total, { decimals: 0 })}</span>
            <span className={cn("text-sm font-semibold", toneClass(dayAbs))}>
              {formatRub(dayAbs, { decimals: 0, signed: true })} · {formatPct1(portfolio.day.pct, { decimals: 2 })} за сутки
            </span>
          </div>
          <IconChevronRight className="text-t3" />
        </Link>
      )}
      <Link href={step?.startsWith("lesson:") ? `/learn/lesson/${step.slice(7)}` : step?.startsWith("exam:") ? `/learn/exam/${step.slice(5)}` : "/learn"} className={card}>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-sm font-medium text-t2">Обучение</span>
          <span className="text-[17px] font-bold">
            Уровень {learning.level.level} · {learning.level.title}
          </span>
          <span className="truncate text-sm text-t2">{stepTitle ? `Дальше: ${stepTitle}` : "Все уроки пройдены"}</span>
        </div>
        <IconChevronRight className="text-t3" />
      </Link>
    </>
  );
}

/** Главная — временная: макета ещё нет. Сторис-новости, портфель и следующий шаг в обучении. */
export default function HomePage() {
  return (
    <section className="flex flex-col gap-4">
      <h1 className="m-0 pt-2 text-[28px] font-bold">Главная</h1>
      <Suspense
        fallback={
          <>
            <div className="h-24 animate-pulse rounded-3xl bg-white" />
            <div className="h-28 animate-pulse rounded-3xl bg-white" />
          </>
        }
      >
        <Home />
      </Suspense>
    </section>
  );
}
