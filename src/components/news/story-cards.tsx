// «Актуальные новости» на Главной (макет «7 · Главная»): цветные карточки 112×90 с датой и заголовком.
// Просмотренные — приглушены (data-viewed для тестов и стилей).

import Link from "next/link";
import { HScroller } from "@/components/h-scroller";
import { formatDateMsk } from "@/lib/format";
import { cn } from "@/lib/utils";

export type StoryCard = { slug: string; title: string; bg: string; viewed: boolean; publishedAt: Date };

const ICON = "M7 3h8l4 4v14H7zM15 3v4h4M10 12h6M10 16h6";

export function StoryCards({ stories }: { stories: StoryCard[] }) {
  if (stories.length === 0) return null;
  return (
    <HScroller className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4" role="list" aria-label="Новости">
      {stories.map((s) => (
        <Link
          key={s.slug}
          href={`/news/${s.slug}`}
          role="listitem"
          aria-label={`${s.title}${s.viewed ? " — просмотрено" : ""}`}
          data-viewed={s.viewed}
          className={cn(
            "relative flex h-[90px] w-28 flex-none flex-col justify-between overflow-hidden rounded-2xl p-2.5 text-white outline-none focus-visible:ring-2 focus-visible:ring-ring",
            s.viewed && "opacity-60",
          )}
          style={{ background: s.bg }}
        >
          <svg
            viewBox="0 0 24 24"
            aria-hidden
            className="absolute -top-3.5 -right-3.5 size-[84px] fill-none stroke-white stroke-1 opacity-25 [stroke-linecap:round] [stroke-linejoin:round]"
          >
            <path d={ICON} />
          </svg>
          <span className="relative text-[11px] font-medium opacity-90">{formatDateMsk(s.publishedAt)}</span>
          <span className="relative line-clamp-2 text-xs leading-[1.2] font-bold">{s.title}</span>
        </Link>
      ))}
    </HScroller>
  );
}
