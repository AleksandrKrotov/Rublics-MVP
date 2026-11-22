"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, History } from "lucide-react";
import { MoneyChange } from "@/components/market/change";
import { InstrumentAvatar } from "@/components/market/instrument-avatar";
import { buttonVariants } from "@/components/ui/button";
import { formatInt, formatMoney, formatPrice, plural } from "@/lib/format";
import type { PortfolioView as View } from "@/lib/market/queries";
import { cn } from "@/lib/utils";

type Period = "day" | "allTime";

export function PortfolioView({ view }: { view: View }) {
  const [period, setPeriod] = useState<Period>("day");
  const change = view[period];

  return (
    <div className="space-y-6">
      <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
        <div>
          <p className="text-sm text-muted-foreground">Стоимость портфеля</p>
          <p className="text-3xl font-semibold tracking-tight">{formatMoney(view.total)}</p>
          <p className="text-sm">
            <MoneyChange abs={change.abs} pct={change.pct} />{" "}
            <span className="text-muted-foreground">{period === "day" ? "за день" : "за всё время"}</span>
          </p>
        </div>

        <div role="tablist" aria-label="Период изменения" className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
          {(
            [
              ["day", "За день"],
              ["allTime", "За всё время"],
            ] as const
          ).map(([p, label]) => (
            <button
              key={p}
              type="button"
              role="tab"
              aria-selected={period === p}
              onClick={() => setPeriod(p)}
              className={cn(
                "rounded-lg py-1.5 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                period === p ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-muted-foreground">Свободные рублики</dt>
            <dd className="font-medium">{formatMoney(view.cash)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">В бумагах</dt>
            <dd className="font-medium">{formatMoney(view.positionsValue)}</dd>
          </div>
        </dl>

        {view.anyStale && (
          <p className="flex items-center gap-1.5 text-sm text-loss">
            <AlertTriangle className="size-4" aria-hidden />
            Данные биржи задерживаются — стоимость может быть неточной
          </p>
        )}

        <Link href="/market/operations" className={cn(buttonVariants({ variant: "outline" }), "h-11 w-full gap-2")}>
          <History className="size-4" aria-hidden />
          Операции
        </Link>
      </div>

      <section className="space-y-3">
        <h2 className="font-semibold">Бумаги</h2>
        {view.positions.length === 0 ? (
          <div className="space-y-3 rounded-2xl bg-muted/50 px-4 py-8 text-center">
            <p className="text-sm text-muted-foreground">Пока здесь пусто. Выбери компанию на бирже и купи первую акцию.</p>
            <Link href="/market" className={cn(buttonVariants(), "h-11")}>
              На биржу
            </Link>
          </div>
        ) : (
          <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
            {view.positions.map((p) => {
              const c = p[period];
              return (
                <li key={p.secid}>
                  <Link
                    href={`/market/${p.secid}`}
                    className="flex items-center gap-3 px-4 py-3 outline-none hover:bg-muted/50 focus-visible:bg-muted/50"
                  >
                    <InstrumentAvatar secid={p.secid} name={p.shortName} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{p.shortName}</p>
                      <p className="text-sm text-muted-foreground">
                        {formatInt(p.quantity)} {plural(p.quantity, ["шт.", "шт.", "шт."])} · {formatPrice(p.price)}
                        {!p.hasQuote && " (нет данных)"}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-medium">{formatMoney(p.value)}</p>
                      <MoneyChange abs={c.abs} pct={c.pct} className="text-xs" />
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
