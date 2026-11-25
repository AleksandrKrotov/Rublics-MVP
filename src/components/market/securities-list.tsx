"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { IconSearch, IconSortAsc, IconSortDesc, IconStar } from "@/components/icons";
import { ASSET_CLASSES, ClassChips, EmptyCard, ListCard, SecurityRow, toneClass, type AssetClassId, type ClassAccess } from "@/components/market/ui";
import { formatPct1, formatRub, plural } from "@/lib/format";
import type { StockListItem } from "@/lib/market/queries";
import { cn } from "@/lib/utils";

type SortKey = "name" | "price" | "chg";

/** Сортировка списка бумаг (чистая — проверяется тестом). Бумаги без цены — в конце. */
export function sortSecurities(items: StockListItem[], key: SortKey, desc: boolean) {
  const val = (i: StockListItem) => (key === "price" ? (i.quote ? Number(i.quote.last) : null) : (i.quote?.changePct ?? null));
  return [...items].sort((a, b) => {
    if (key === "name") return a.name.localeCompare(b.name, "ru");
    const x = val(a);
    const y = val(b);
    if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
    return desc ? y - x : x - y;
  });
}

/** Цена в списке — как в макете «Избранное»: до 1 000 ₽ с копейками, дороже — целыми. */
function listPrice(v: number) {
  return formatRub(v, { decimals: v < 1000 ? 2 : 0 });
}

export function SecuritiesList({
  items,
  mode,
  access,
  initialQuery = "",
}: {
  items: StockListItem[];
  mode: "catalog" | "favorites";
  /** Открытые игроку классы бумаг (акции — всегда). */
  access: ClassAccess;
  initialQuery?: string;
}) {
  const [cls, setCls] = useState<AssetClassId>("STOCK");
  const klass = ASSET_CLASSES.find((c) => c.id === cls)!;
  const [query, setQuery] = useState(initialQuery);
  const [key, setKey] = useState<SortKey>(mode === "favorites" ? "price" : "name");
  const [desc, setDesc] = useState(true);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = items.filter(
      (i) =>
        (klass.types as readonly string[]).includes(i.type) &&
        (mode === "catalog" || i.favorite) &&
        (!q || i.secid.toLowerCase().includes(q) || i.name.toLowerCase().includes(q) || i.shortName.toLowerCase().includes(q)),
    );
    return sortSecurities(list, key, desc);
  }, [items, query, mode, key, desc, klass]);

  const pick = (k: SortKey) => setKey((cur) => (cur === k && mode === "catalog" ? "name" : k));

  return (
    <>
      {mode === "catalog" && (
        <label className="flex h-12 items-center gap-2.5 rounded-2xl bg-white px-4 text-t2">
          <IconSearch size={20} />
          <input
            type="search"
            placeholder="Название или тикер"
            aria-label="Поиск ценных бумаг"
            value={query}
            maxLength={40}
            onChange={(e) => setQuery(e.target.value)}
            className="min-w-0 flex-1 border-0 bg-transparent text-[15px] text-ink outline-none placeholder:text-t2"
          />
        </label>
      )}

      <ClassChips
        access={access}
        selected={cls}
        onSelect={setCls}
        extra={mode === "favorites" ? [{ label: "Группы" }] : undefined}
      />

      <div className="flex items-center justify-between gap-2 px-1">
        <span className="text-[15px] font-semibold">
          {shown.length} {plural(shown.length, [...klass.forms])}
        </span>
        <div className="flex items-center gap-1.5" role="group" aria-label="Сортировка">
          {(
            [
              ["price", "Цена"],
              ["chg", "За день"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              aria-pressed={key === k}
              onClick={() => pick(k)}
              className={cn(
                "h-8 rounded-2xl px-3 text-[13px] font-medium whitespace-nowrap",
                key === k ? "bg-ink text-white" : "bg-hair",
              )}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setDesc((d) => !d)}
            aria-label={desc ? "По убыванию" : "По возрастанию"}
            disabled={key === "name"}
            className="flex size-8 items-center justify-center rounded-2xl bg-hair disabled:opacity-40"
          >
            {desc ? <IconSortDesc size={16} /> : <IconSortAsc size={16} />}
          </button>
        </div>
      </div>

      {shown.length === 0 ? (
        cls !== "STOCK" && !items.some((i) => (klass.types as readonly string[]).includes(i.type)) ? (
          <EmptyCard title={`${klass.label} открыты`} text="Бумаги этого класса скоро появятся в каталоге" />
        ) : mode === "favorites" && !query ? (
          <EmptyCard title="В избранном пусто" text="Отмечай бумаги звёздочкой на их странице">
            <Link href="/market/catalog" className="mx-auto mt-2 text-[15px] font-semibold text-brand">
              Открыть каталог
            </Link>
          </EmptyCard>
        ) : (
          <EmptyCard title="Ничего не нашлось" text="Попробуй другое название или тикер" />
        )
      ) : (
        <ListCard>
          {shown.map((i, idx) => (
            <SecurityRow
              key={i.secid}
              href={`/market/${i.secid}`}
              secid={i.secid}
              name={i.name}
              sub={
                <span className="inline-flex items-center gap-1">
                  {i.secid}
                  {mode === "catalog" && i.favorite && (
                    <span className="text-brand" aria-label="в избранном">
                      <IconStar size={12} filled />
                    </span>
                  )}
                </span>
              }
              right={i.quote ? listPrice(Number(i.quote.last)) : "нет данных"}
              rightSub={i.quote?.changePct != null ? formatPct1(i.quote.changePct) : undefined}
              rightSubClass={toneClass(i.quote?.changePct)}
              divider={idx > 0}
            />
          ))}
        </ListCard>
      )}
    </>
  );
}
