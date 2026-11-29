"use client";

import { useState } from "react";
import Link from "next/link";
import { IconAnalytics, IconCatalog, IconOperations, IconStar } from "@/components/icons";
import { EmptyCard, ListCard, SectionTitle, SecurityRow, toneClass } from "@/components/market/ui";
import { formatInt, formatPct1, formatRub } from "@/lib/format";
import type { PortfolioView as View } from "@/lib/market/queries";
import { StaleDataNotice } from "@/components/market/stale-notice";
import { cn } from "@/lib/utils";

type Period = "day" | "allTime";

const ACTIONS = [
  { href: "/market/operations", label: "Операции", icon: IconOperations },
  { href: "/market/analytics", label: "Аналитика", icon: IconAnalytics },
  { href: "/market/catalog", label: "Каталог", icon: IconCatalog },
  { href: "/market/favorites", label: "Избранное", icon: IconStar },
];

/** «+6 297 ₽ · +0,51% за сутки» */
function changeText(abs: number, pct: number | null, suffix: string) {
  const money = formatRub(abs, { decimals: 0, signed: true });
  return `${money}${pct != null ? ` · ${formatPct1(pct, { decimals: 2 })}` : ""} ${suffix}`;
}

export function PortfolioView({ view }: { view: View }) {
  const [period, setPeriod] = useState<Period>("allTime"); // по умолчанию — «Всё время»
  const total = view[period];
  const totalAbs = Number(total.abs);

  return (
    <>
      <div className="flex flex-col gap-4 rounded-3xl bg-white px-4 pt-5 pb-4">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-t2">Текущий баланс</span>
          <div className="flex rounded-xl bg-page p-0.5" role="group" aria-label="Период изменения">
            {(
              [
                ["day", "Сутки"],
                ["allTime", "Всё время"],
              ] as const
            ).map(([p, label]) => (
              <button
                key={p}
                type="button"
                aria-pressed={period === p}
                onClick={() => setPeriod(p)}
                className={cn(
                  "h-8 rounded-[10px] px-3.5 text-[13px] font-medium",
                  period === p ? "bg-white text-ink shadow-[0_1px_2px_rgba(0,0,0,.1)]" : "text-t2",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <div className="text-[36px] leading-[1.1] font-bold">{formatRub(view.total, { decimals: 0 })}</div>
          <div className={cn("text-[15px] font-semibold", toneClass(totalAbs))}>
            {changeText(totalAbs, total.pct, period === "day" ? "за сутки" : "за всё время")}
          </div>
          {view.anyStale && <StaleDataNotice syncedAt={view.lastSyncedAt} className="mt-1" />}
        </div>
        <div className="flex pt-1">
          {ACTIONS.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} className="flex flex-1 flex-col items-center gap-2 text-xs font-medium">
              <i className="flex size-12 items-center justify-center rounded-2xl bg-page not-italic">
                <Icon />
              </i>
              {label}
            </Link>
          ))}
        </div>
      </div>

      <PositionsSection
        title="Акции"
        items={view.positions.filter((p) => p.type !== "BOND")}
        period={period}
        empty={
          <EmptyCard title="Пока нет акций" text="Выбери компанию в каталоге и купи первую акцию">
            <Link href="/market/catalog" className="mx-auto mt-2 text-[15px] font-semibold text-brand">
              Открыть каталог
            </Link>
          </EmptyCard>
        }
      />
      {view.positions.some((p) => p.type === "BOND") && (
        <PositionsSection title="Облигации" items={view.positions.filter((p) => p.type === "BOND")} period={period} />
      )}

      <div className="flex flex-col gap-2">
        <SectionTitle>Рублики</SectionTitle>
        <ListCard>
          <div className="flex min-h-16 items-center gap-3 px-4 py-3">
            <span
              aria-hidden
              className="flex size-10 items-center justify-center rounded-full bg-violet-soft text-[15px] font-bold text-violet"
            >
              ₽
            </span>
            <div className="flex flex-1 flex-col gap-0.5">
              <span className="text-[15px] font-semibold">Свободные рублики</span>
              <span className="text-[13px] text-t2">Игровая валюта</span>
            </div>
            <span className="text-[15px] font-semibold">{formatRub(view.cash)}</span>
          </div>
          {Number(view.reserved) > 0 && (
            <Link href="/market/operations/orders" className="flex min-h-16 items-center gap-3 border-t border-line px-4 py-3">
              <span
                aria-hidden
                className="flex size-10 items-center justify-center rounded-full bg-page text-[15px] font-bold text-t2"
              >
                ₽
              </span>
              <div className="flex flex-1 flex-col gap-0.5">
                <span className="text-[15px] font-semibold">В заявках</span>
                <span className="text-[13px] text-t2">Отложены под заявки на покупку</span>
              </div>
              <span className="text-[15px] font-semibold">{formatRub(view.reserved)}</span>
            </Link>
          )}
        </ListCard>
      </div>
    </>
  );
}

function PositionsSection({
  title,
  items,
  period,
  empty,
}: {
  title: string;
  items: View["positions"];
  period: Period;
  empty?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <SectionTitle>{title}</SectionTitle>
      {items.length === 0 ? (
        empty
      ) : (
        <ListCard>
          {items.map((p, i) => {
            const c = p[period];
            const abs = Number(c.abs);
            return (
              <SecurityRow
                key={p.secid}
                href={`/market/${p.secid}`}
                secid={p.secid}
                name={p.name}
                sub={`${p.secid} · ${formatInt(p.quantity)} шт${Number(p.accrued) > 0 ? ` · НКД ${formatRub(p.accrued)}` : ""}${p.hasQuote ? "" : " · нет данных"}`}
                right={formatRub(p.price)}
                rightSub={`${c.pct != null ? `${formatPct1(c.pct)} · ` : ""}${formatRub(abs, { decimals: 0, signed: true })}`}
                rightSubClass={toneClass(abs)}
                divider={i > 0}
              />
            );
          })}
        </ListCard>
      )}
    </div>
  );
}
