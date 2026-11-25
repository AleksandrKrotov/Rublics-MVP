import { Suspense } from "react";
import Link from "next/link";
import { IconChevronRight } from "@/components/icons";
import { ListCard } from "@/components/market/ui";
import { loadSecurity } from "@/components/security/load";
import { SecurityShell } from "@/components/security/shell";
import { formatDateMsk } from "@/lib/format";
import { listStories } from "@/lib/news/queries";
import { cn } from "@/lib/utils";

async function News({ params }: { params: Promise<{ secid: string }> }) {
  const data = await loadSecurity(params);
  const secid = data.view.secid;
  const news = await listStories(data.user.id, secid);
  return (
    <SecurityShell data={data} tab="news">
      {news.length === 0 ? (
        <div className="flex flex-col gap-1.5 rounded-[20px] bg-white px-4 py-8 text-center">
          <span className="text-[17px] font-bold">Новостей пока нет</span>
          <span className="text-sm text-t2">Скоро здесь появятся главные новости компании простыми словами</span>
        </div>
      ) : (
        <ListCard>
          {news.map((n, i) => (
            <Link
              key={n.slug}
              href={`/news/${n.slug}?secid=${encodeURIComponent(secid)}`}
              className={cn("flex items-center gap-3 px-4 py-3.5 outline-none hover:bg-page/60 focus-visible:bg-page", i > 0 && "border-t border-line")}
              data-viewed={n.viewed}
            >
              <span aria-hidden className="size-10 flex-none rounded-full" style={{ background: n.bg, opacity: n.viewed ? 0.55 : 1 }} />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-[13px] text-t2">
                  {formatDateMsk(n.publishedAt)} · {n.label}
                </span>
                <span className="text-[15px] leading-snug font-semibold">{n.title}</span>
                <span className="line-clamp-2 text-[13px] text-t2">{n.story}</span>
              </div>
              <IconChevronRight className="text-t3" />
            </Link>
          ))}
        </ListCard>
      )}
    </SecurityShell>
  );
}

/** Вкладка «Новости»: новости, связанные с бумагой (связь — в src/content/news). */
export default function NewsPage({ params }: PageProps<"/market/[secid]/news">) {
  return (
    <Suspense fallback={<div className="h-48 animate-pulse rounded-[20px] bg-white" />}>
      <News params={params} />
    </Suspense>
  );
}
