"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { IconSortAsc, IconSortDesc } from "@/components/icons";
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
  access,
}: {
  items: StockListItem[];
  /** Открытые игроку классы бумаг (акции — всегда). */
  access: ClassAccess;
}) {
  const [cls, setCls] = useState<AssetClassId>("STOCK");
  const klass = ASSET_CLASSES.find((c) => c.id === cls)!;
  const [key, setKey] = useState<SortKey>("price");
  const [desc, setDesc] = useState(true);

  const shown = useMemo(() => {
    const list = items.filter(
(i) => (klass.types as readonly string[]).includes(i.type) && i.favorite);
    return sortSecurities(list, key, desc);
  }, [items, key, desc, klass]);

  const pick = (k: SortKey) => setKey(k);

  return (
    <>
      <ClassChips
        access={access}
        selected={cls}
        onSelect={setCls}
        extra={[{ label: "Группы" }]}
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
        ) : (
          <EmptyCard title="В избранном пусто" text="Отмечай бумаги звёздочкой на их странице">
            <Link href="/market/catalog" className="mx-auto mt-2 text-[15px] font-semibold text-brand">
              Открыть каталог
            </Link>
          </EmptyCard>
        )
      ) : (
        <ListCard>
          {shown.map((i, idx) => (
            <SecurityRow
              key={i.secid}
              href={`/market/${i.secid}`}
              secid={i.secid}
              name={i.name}
              sub={i.secid}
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
