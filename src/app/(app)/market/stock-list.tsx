"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { InstrumentAvatar } from "@/components/market/instrument-avatar";
import { PctChange } from "@/components/market/change";
import { formatPrice, plural } from "@/lib/format";
import type { StockListItem } from "@/lib/market/queries";
import { cn } from "@/lib/utils";

type View = "all" | "favorites";
type Sort = "name" | "price_desc" | "price_asc" | "change_desc" | "change_asc";

const SORTS: { value: Sort; label: string }[] = [
  { value: "name", label: "По названию" },
  { value: "change_desc", label: "Рост за день" },
  { value: "change_asc", label: "Падение за день" },
  { value: "price_desc", label: "Сначала дороже" },
  { value: "price_asc", label: "Сначала дешевле" },
];

// Классы бумаг из ТЗ. Пока доступны только акции, остальные откроются по очереди.
const CLASSES = [
  { id: "stocks", label: "Акции", enabled: true },
  { id: "bonds", label: "Облигации", enabled: false },
  { id: "futures", label: "Фьючерсы", enabled: false },
  { id: "fx", label: "Валюта и металлы", enabled: false },
];

export function StockList({ items }: { items: StockListItem[] }) {
  const [query, setQuery] = useState("");
  const [view, setView] = useState<View>("all");
  const [sort, setSort] = useState<Sort>("name");

  const favoritesCount = items.filter((i) => i.favorite).length;

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = items.filter(
      (i) =>
        (view === "all" || i.favorite) &&
        (!q || i.secid.toLowerCase().includes(q) || i.name.toLowerCase().includes(q) || i.shortName.toLowerCase().includes(q)),
    );
    const price = (i: StockListItem) => (i.quote ? Number(i.quote.last) : -Infinity);
    const change = (i: StockListItem) => i.quote?.changePct ?? -Infinity;
    const cmp: Record<Sort, (a: StockListItem, b: StockListItem) => number> = {
      name: (a, b) => a.shortName.localeCompare(b.shortName, "ru"),
      price_desc: (a, b) => price(b) - price(a),
      price_asc: (a, b) => price(a) - price(b),
      change_desc: (a, b) => change(b) - change(a),
      change_asc: (a, b) => change(a) - change(b),
    };
    return [...list].sort(cmp[sort]);
  }, [items, query, view, sort]);

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          type="search"
          placeholder="Название или тикер"
          aria-label="Поиск бумаг"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="h-11 pl-9 text-base"
        />
      </div>

      <div role="tablist" aria-label="Список" className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
        {(
          [
            ["all", "Все"],
            ["favorites", `Избранное${favoritesCount ? ` · ${favoritesCount}` : ""}`],
          ] as const
        ).map(([v, label]) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={view === v}
            onClick={() => setView(v)}
            className={cn(
              "rounded-lg py-2 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
              view === v ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" aria-label="Тип бумаг">
        {CLASSES.map((c) => (
          <span
            key={c.id}
            aria-disabled={!c.enabled}
            className={cn(
              "shrink-0 rounded-full border px-3 py-1.5 text-sm whitespace-nowrap",
              c.enabled ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground/70",
            )}
          >
            {c.label}
            {!c.enabled && " · скоро"}
          </span>
        ))}
      </div>

      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="text-muted-foreground">
          {shown.length} {plural(shown.length, ["акция", "акции", "акций"])}
        </span>
        <label className="flex items-center gap-2">
          <span className="sr-only">Сортировка</span>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as Sort)}
            className="h-9 rounded-lg border border-input bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {shown.length === 0 ? (
        <p className="rounded-2xl bg-muted/50 px-4 py-8 text-center text-sm text-muted-foreground">
          {view === "favorites" && !query
            ? "В избранном пока пусто. Отмечай бумаги звёздочкой на их странице."
            : "Ничего не нашлось. Попробуй другое название или тикер."}
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
          {shown.map((i) => (
            <li key={i.secid}>
              <Link
                href={`/market/${i.secid}`}
                className="flex items-center gap-3 px-4 py-3 outline-none hover:bg-muted/50 focus-visible:bg-muted/50"
              >
                <InstrumentAvatar secid={i.secid} name={i.shortName} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{i.shortName}</p>
                  <p className="text-sm text-muted-foreground">{i.secid}</p>
                </div>
                <div className="text-right">
                  {i.quote ? (
                    <>
                      <p className="font-medium">{formatPrice(i.quote.last)}</p>
                      <PctChange value={i.quote.changePct} className="text-sm" />
                    </>
                  ) : (
                    <p className="text-sm text-muted-foreground">нет данных</p>
                  )}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
