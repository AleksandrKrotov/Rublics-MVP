import Link from "next/link";
import { OfflineHint, OnlineOnly } from "@/components/offline";
import { FavoriteButton } from "@/components/market/favorite-button";
import { BackButton, toneClass } from "@/components/market/ui";
import { formatPct1, formatRub } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { LoadedSecurity } from "./load";
import { TabsScroller } from "./tabs-scroller";

export type SecurityTab = "overview" | "book" | "dividends" | "coupons" | "news" | "events";

/** Вкладки бумаги: у облигаций вместо «Дивидендов» — «Купоны» (макет 2.3). */
function tabsFor(type: string): { id: SecurityTab; label: string; path: string }[] {
  return [
    { id: "overview", label: "Обзор", path: "" },
    { id: "book", label: "Стакан", path: "/book" },
    type === "BOND"
      ? { id: "coupons", label: "Купоны", path: "/coupons" }
      : { id: "dividends", label: "Дивиденды", path: "/dividends" },
    { id: "news", label: "Новости", path: "/news" },
    { id: "events", label: "События", path: "/events" },
  ];
}

/** «акции» / «облигация» — подпись класса под названием. */
export function classLabel(type: string) {
  return type === "BOND" ? "облигация" : "акции";
}

/** Кнопки «Купить / Продать» внизу экрана бумаги (вместо нижнего меню). */
export function TradeBar({ data }: { data: LoadedSecurity }) {
  const { view, canTrade } = data;
  const base = "flex h-[52px] flex-1 items-center justify-center rounded-2xl text-base font-bold";
  const buy = cn(base, "bg-buy text-ink");
  const sell = cn(base, "bg-neg text-white");
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-hair bg-white">
      <OnlineOnly
        offline={
          <div className="mx-auto flex max-w-md flex-col gap-2 px-4 pt-3 pb-[max(28px,env(safe-area-inset-bottom))]">
            <div className="flex gap-3">
              <span className={cn(buy, "opacity-40")} aria-disabled="true">
                Купить
              </span>
              <span className={cn(sell, "opacity-40")} aria-disabled="true">
                Продать
              </span>
            </div>
            <OfflineHint />
          </div>
        }
      >
        <div className="mx-auto flex max-w-md gap-3 px-4 pt-3 pb-[max(28px,env(safe-area-inset-bottom))]">
          {canTrade ? (
            <Link href={`/market/${view.secid}/trade?side=BUY`} className={buy}>
              Купить
            </Link>
          ) : (
            <span className={cn(buy, "opacity-40")} aria-disabled="true">
              Купить
            </span>
          )}
          {canTrade && view.position ? (
            <Link href={`/market/${view.secid}/trade?side=SELL`} className={sell}>
              Продать
            </Link>
          ) : (
            <span className={cn(sell, "opacity-40")} aria-disabled="true">
              Продать
            </span>
          )}
        </div>
      </OnlineOnly>
    </div>
  );
}

/** Шапка, вкладки и кнопки сделки — общие для всех вкладок бумаги (макеты 2.1–2.5). */
export function SecurityShell({
  data,
  tab,
  children,
}: {
  data: LoadedSecurity;
  tab: SecurityTab;
  children: React.ReactNode;
}) {
  const { view } = data;
  const q = view.quote;
  return (
    <div className="-mt-2 flex flex-col gap-4 pb-[60px]">
      <div className="flex items-center gap-3">
        <BackButton href="/market" />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h1 className="m-0 truncate text-[17px] font-bold">{view.name}</h1>
          <span className="text-[13px] text-t2">
            {view.secid} · {classLabel(view.type)}
          </span>
        </div>
        {tab === "overview" ? (
          <FavoriteButton secid={view.secid} initial={view.favorite} />
        ) : (
          q && (
            <div className="flex flex-col items-end gap-0.5">
              <span className="text-[17px] font-bold whitespace-nowrap">{formatRub(q.last)}</span>
              {q.changePct != null && (
                <span className={cn("text-[13px] font-semibold", toneClass(q.changePct))}>{formatPct1(q.changePct)}</span>
              )}
            </div>
          )
        )}
      </div>

      <TabsScroller className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto border-b border-tabline px-4">
        {tabsFor(view.type).map((t) => (
          <Link
            key={t.id}
            href={`/market/${view.secid}${t.path}`}
            aria-current={t.id === tab ? "page" : undefined}
            className={cn(
              "-mb-px flex h-11 items-center border-b-2 px-3 text-[15px] whitespace-nowrap",
              t.id === tab ? "border-brand font-semibold text-ink" : "border-transparent font-medium text-t2",
            )}
          >
            {t.label}
          </Link>
        ))}
      </TabsScroller>

      {children}
      <TradeBar data={data} />
    </div>
  );
}
