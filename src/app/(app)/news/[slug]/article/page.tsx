import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { marketData } from "@/config/economy";
import { AutoRefresh } from "@/components/auto-refresh";
import { IconChevronRight } from "@/components/icons";
import { Markdown } from "@/components/learning/markdown";
import { BackButton, SecurityRow, toneClass } from "@/components/market/ui";
import { ShareButton } from "@/components/news/share-button";
import { formatDateMsk, formatDateNumeric, formatPct1, formatRub } from "@/lib/format";
import { getMarketView } from "@/lib/market/queries";
import { listStories, readingMinutes, storyInstruments } from "@/lib/news/queries";
import { storyScope } from "@/lib/news/scope";
import { requireReadyPlayer } from "@/lib/player";

// Автор материалов — редакция (экспертов пока нет)
const AUTHOR = { name: "Редакция Рубликс", role: "Финансовая грамотность для подростков", initials: "РР" };

async function Article({ params, searchParams }: PageProps<"/news/[slug]/article">) {
  const user = await requireReadyPlayer();
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const scope = storyScope(sp.secid);
  const story = (await listStories(user.id, scope.secid)).find((s) => s.slug === slug);
  if (!story?.body) notFound();
  const [instruments, market] = await Promise.all([storyInstruments(slug), getMarketView()]);

  return (
    <article className="-mx-4 -mt-2 flex flex-col">
      {/* Живая цена в карточках бумаг: во время торгов страница сама обновляется */}
      {market.open && instruments.length > 0 && <AutoRefresh seconds={marketData.clientRefreshSeconds} />}
      <div className="flex items-center gap-3 p-4">
        <BackButton href={`/news/${slug}${scope.query}`} />
        <span className="flex-1" />
        <ShareButton title={story.title} />
      </div>

      <div className="relative mx-4 flex h-[200px] items-end overflow-hidden rounded-3xl p-5 text-white" style={{ background: story.bg }}>
        <svg
          viewBox="0 0 24 24"
          aria-hidden
          className="absolute -top-5 -right-4 size-60 fill-none stroke-white stroke-[0.8] opacity-30"
        >
          <path d="M3 17l6-6 4 4 8-8M15 7h6v6" />
        </svg>
        <span className="relative flex h-7 items-center rounded-[14px] bg-white px-3 text-[13px] font-semibold" style={{ color: story.bg }}>
          {story.label}
        </span>
      </div>

      <div className="flex flex-col gap-4 px-5 pt-5 pb-6">
        <div className="flex flex-col gap-2.5">
          <span className="text-[13px] font-medium text-t2">
            {formatDateMsk(story.publishedAt)} · {readingMinutes(`${story.story} ${story.body}`)} мин чтения
          </span>
          <h1 className="m-0 text-[28px] leading-[1.15] font-bold">{story.title}</h1>
        </div>

        <div className="flex items-center gap-3">
          <span aria-hidden className="flex size-10 flex-none items-center justify-center rounded-full bg-[#fce2e1] text-[13px] font-bold text-brand">
            {AUTHOR.initials}
          </span>
          <div className="flex flex-col gap-0.5">
            <span className="text-[15px] font-semibold">{AUTHOR.name}</span>
            <span className="text-[13px] text-t2">{AUTHOR.role}</span>
          </div>
        </div>

        <p className="m-0 text-lg leading-[1.45] font-medium">{story.story}</p>

        <Markdown source={story.body} variant="article" />

        {instruments.length > 0 && (
          <div className="flex flex-col gap-2" aria-label="Бумаги из статьи" role="list">
            {instruments.map((i) => (
              <div key={i.secid} role="listitem" className="overflow-hidden rounded-[20px] bg-white">
                <SecurityRow
                  href={`/market/${i.secid}`}
                  secid={i.secid}
                  name={i.name}
                  sub={i.type === "BOND" && i.maturityDate ? `до ${formatDateNumeric(i.maturityDate)}` : i.secid}
                  right={i.last != null ? formatRub(i.last, { decimals: i.last < 1000 ? 2 : 0 }) : "нет данных"}
                  rightSub={i.changePct != null ? formatPct1(i.changePct) : undefined}
                  rightSubClass={toneClass(i.changePct)}
                />
              </div>
            ))}
          </div>
        )}

        <Link
          href="/learn"
          className="flex items-center gap-4 rounded-3xl bg-violet py-[18px] pr-4 pl-5 text-white outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div className="flex flex-1 flex-col gap-1">
            {/* Награда монетами за урок появится вместе с монетами */}
            <span className="text-[13px] font-medium opacity-85">Закрепи знания</span>
            <span className="text-lg leading-[1.25] font-bold">Пройти урок в разделе «Обучение»</span>
          </div>
          <span className="flex size-11 flex-none items-center justify-center rounded-full bg-white text-violet">
            <IconChevronRight />
          </span>
        </Link>

        <span className="text-xs leading-[1.4] text-t2">
          Материал носит образовательный характер и не является индивидуальной инвестиционной рекомендацией.
        </span>
      </div>
    </article>
  );
}

/** Полный текст новости («Читать полностью» в сторис) — макет «7.2 · Новость — статья (блог)». */
export default function ArticlePage(props: PageProps<"/news/[slug]/article">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-3xl bg-white" />}>
      <Article {...props} />
    </Suspense>
  );
}
