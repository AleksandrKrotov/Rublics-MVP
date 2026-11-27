"use client";

// «Лидеры торгов за день» (макет «7 · Главная»): Оборот · Рост · Падение по нашим акциям (данные ISS).

import { useState } from "react";
import Link from "next/link";
import { ListCard, SecurityRow, toneClass } from "@/components/market/ui";
import { formatCompactRub, formatPct1, formatRub } from "@/lib/format";
import { LEADER_KINDS, type CatalogItem, type LeaderKind } from "@/lib/market/catalog";
import { cn } from "@/lib/utils";

export function TradeLeaders({ leaders }: { leaders: Record<LeaderKind, CatalogItem[]> }) {
  const [kind, setKind] = useState<LeaderKind>("turnover");
  const list = leaders[kind];
  return (
    <>
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4" role="group" aria-label="Лидеры торгов">
        {LEADER_KINDS.map((k) => (
          <button
            key={k.id}
            type="button"
            aria-pressed={kind === k.id}
            onClick={() => setKind(k.id)}
            className={cn("h-9 flex-none rounded-[18px] px-3.5 text-sm font-medium whitespace-nowrap", kind === k.id ? "bg-ink text-white" : "bg-white")}
          >
            {k.label}
          </button>
        ))}
      </div>
      <ListCard>
        {list.length === 0 ? (
          <p className="m-0 px-4 pt-5 pb-3 text-center text-sm text-t2">
            {kind === "turnover" ? "Торгов сегодня ещё не было" : kind === "up" ? "Сегодня никто не вырос" : "Сегодня никто не упал"}
          </p>
        ) : (
          list.map((i, idx) => {
            const price = i.quote ? Number(i.quote.last) : null;
            return (
              <SecurityRow
                key={i.secid}
                href={`/market/${i.secid}`}
                secid={i.secid}
                name={i.name}
                sub={kind === "turnover" && i.quote?.valueToday ? `Оборот ${formatCompactRub(i.quote.valueToday)}` : i.secid}
                right={price != null ? formatRub(price, { decimals: price < 1000 ? 2 : 0 }) : "нет данных"}
                rightSub={i.quote?.changePct != null ? formatPct1(i.quote.changePct) : undefined}
                rightSubClass={toneClass(i.quote?.changePct)}
                divider={idx > 0}
              />
            );
          })
        )}
        <div className="px-4 pt-1 pb-4">
          <Link href="/market/catalog" className="flex h-11 items-center justify-center rounded-[14px] bg-page text-[15px] font-semibold">
            Смотреть ещё
          </Link>
        </div>
      </ListCard>
    </>
  );
}
