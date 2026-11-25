// Ряд кружков-превью сторис (Главная). Непросмотренные — в цветном кольце, просмотренные — в сером.
// Макета Главной пока нет: стиль — по макетам design/* (токены globals.css).

import Link from "next/link";
import { IconCards } from "@/components/icons";
import { cn } from "@/lib/utils";

export type StoryRing = { slug: string; title: string; bg: string; viewed: boolean };

export function StoryRings({ stories }: { stories: StoryRing[] }) {
  if (stories.length === 0) return null;
  return (
    <div className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 pb-1" role="list" aria-label="Новости">
      {stories.map((s) => (
        <Link
          key={s.slug}
          href={`/news/${s.slug}`}
          role="listitem"
          aria-label={`${s.title}${s.viewed ? " — просмотрено" : ""}`}
          data-viewed={s.viewed}
          className="flex w-[76px] flex-none flex-col items-center gap-1.5 outline-none focus-visible:[&>span:first-child]:ring-2 focus-visible:[&>span:first-child]:ring-ring"
        >
          <span
            className={cn("flex size-[68px] items-center justify-center rounded-full p-[2.5px]", s.viewed ? "bg-chip-off" : "bg-[linear-gradient(135deg,#e9110b,#522c80)]")}
          >
            <span className="flex size-full items-center justify-center rounded-full bg-page p-[2.5px]">
              <span className="flex size-full items-center justify-center rounded-full text-white" style={{ background: s.bg, opacity: s.viewed ? 0.55 : 1 }}>
                <IconCards size={26} />
              </span>
            </span>
          </span>
          <span className={cn("line-clamp-2 text-center text-xs leading-[1.25] font-medium", s.viewed ? "text-t2" : "text-ink")}>{s.title}</span>
        </Link>
      ))}
    </div>
  );
}
