"use client";

// Каталог инструментов — макет «7.3 · Каталог инструментов»: заголовок по классу, поиск,
// сортировка (по умолчанию «По популярности» — оборот за день), фильтр по сектору, число бумаг.

import { useEffect, useMemo, useState } from "react";
import { IconLock, IconSearch, IconStar } from "@/components/icons";
import { ASSET_CLASSES, BackButton, ClassChips, EmptyCard, ListCard, SecurityRow, toneClass, type AssetClassId, type ClassAccess } from "@/components/market/ui";
import { SECTORS, sectorIdByName, type SectorId } from "@/content/companies/sectors";
import { formatDateNumeric, formatPct1, formatRub, plural } from "@/lib/format";
import { CATALOG_SORTS, sortCatalog, type CatalogSort } from "@/lib/market/catalog";
import type { StockListItem } from "@/lib/market/queries";
import { cn } from "@/lib/utils";

const TITLES: Record<AssetClassId, string> = {
  STOCK: "Каталог акций",
  BOND: "Каталог облигаций",
  FUTURE: "Каталог фьючерсов",
  CURRENCY: "Валюта и металлы",
};

const chip = "flex h-9 flex-none items-center gap-1.5 rounded-[18px] px-3.5 text-sm font-medium whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring";

function Svg({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-[18px] flex-none fill-none stroke-current stroke-[1.8] [stroke-linecap:round] [stroke-linejoin:round]">
      <path d={d} />
    </svg>
  );
}

/** Выпадающий список (сортировка, сектор): закрывается по Esc и нажатию мимо. */
function Dropdown({
  label,
  options,
  selected,
  onPick,
  onClose,
  align = "left",
}: {
  align?: "left" | "right";
  label: string;
  options: { id: string; label: string }[];
  selected: string;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <>
      <button type="button" aria-hidden tabIndex={-1} className="fixed inset-0 z-10 cursor-default" onClick={onClose} />
      <div role="listbox" aria-label={label} className={cn("absolute top-11 z-20 flex", align === "left" ? "left-0" : "right-0", " w-[250px] flex-col rounded-2xl bg-white p-1.5 shadow-[0_8px_24px_rgba(0,0,0,.18)]")}>
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            role="option"
            aria-selected={o.id === selected}
            onClick={() => onPick(o.id)}
            className={cn(
              "flex h-11 items-center justify-between rounded-xl px-3 text-left text-[15px]",
              o.id === selected ? "bg-page font-bold" : "font-medium",
            )}
          >
            {o.label}
            {o.id === selected && <span className="text-brand">✓</span>}
          </button>
        ))}
      </div>
    </>
  );
}

export function CatalogList({
  items,
  access,
  initialQuery = "",
  initialClass = "STOCK",
  initialSector = null,
  back,
}: {
  /** Куда ведёт «Назад»: с Главной — на Главную, из Портфеля — в Портфель. */
  back: string;
  items: StockListItem[];
  access: ClassAccess;
  initialQuery?: string;
  initialClass?: AssetClassId;
  initialSector?: SectorId | null;
}) {
  const [cls, setCls] = useState<AssetClassId>(initialClass);
  const klass = ASSET_CLASSES.find((c) => c.id === cls)!;
  const unlocked = access.unlocked.includes(cls);
  const [query, setQuery] = useState(initialQuery);
  const [sort, setSort] = useState<CatalogSort>("pop");
  const [sector, setSector] = useState<SectorId | null>(initialSector);
  const [open, setOpen] = useState<"sort" | "filter" | null>(null);

  const inClass = useMemo(() => items.filter((i) => (klass.types as readonly string[]).includes(i.type)), [items, klass]);
  // Фильтр по сектору — только среди секторов, которые есть у бумаг этого класса
  const sectors = useMemo(() => {
    const ids = new Set(inClass.map((i) => sectorIdByName(i.sector)).filter((id): id is SectorId => id != null));
    return [...ids];
  }, [inClass]);
  const activeSector = sector && sectors.includes(sector) ? sector : null;

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = inClass.filter(
      (i) =>
        (!activeSector || sectorIdByName(i.sector) === activeSector) &&
        (!q || i.secid.toLowerCase().includes(q) || i.name.toLowerCase().includes(q) || i.shortName.toLowerCase().includes(q)),
    );
    return sortCatalog(list, sort);
  }, [inClass, query, activeSector, sort]);

  const hint = access.unlockHint[cls];

  return (
    <>
      <div className="flex items-center gap-2 pt-2">
        <BackButton href={back} />
        <h1 className="m-0 flex-1 text-[28px] font-bold">{TITLES[cls]}</h1>
      </div>

      <label className="flex h-12 items-center gap-2.5 rounded-2xl bg-white px-4 text-t2">
        <IconSearch size={20} />
        <input
          type="search"
          placeholder="Поиск по каталогу"
          aria-label="Поиск по каталогу"
          value={query}
          maxLength={40}
          onChange={(e) => setQuery(e.target.value)}
          className="min-w-0 flex-1 border-0 bg-transparent text-[15px] text-ink outline-none placeholder:text-t2"
        />
      </label>

      <ClassChips access={access} selected={cls} onSelect={setCls} />

      {!unlocked ? (
        <EmptyCard
          title={`${klass.label} пока закрыты`}
          text={hint ? `Откроются ${hint}` : "Скоро появятся в каталоге"}
        >
          <span className="mx-auto mt-1 text-t3">
            <IconLock size={20} />
          </span>
        </EmptyCard>
      ) : (
        <>
          <div className="relative z-[5] flex items-center justify-between gap-2">
            <div className="relative">
              <button
                type="button"
                aria-haspopup="listbox"
                aria-expanded={open === "sort"}
                onClick={() => setOpen((o) => (o === "sort" ? null : "sort"))}
                className={cn(chip, "bg-white")}
              >
                <Svg d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4" />
                {CATALOG_SORTS.find((s) => s.id === sort)!.label}
              </button>
              {open === "sort" && (
                <Dropdown
                  label="Сортировка"
                  options={[...CATALOG_SORTS]}
                  selected={sort}
                  onPick={(id) => {
                    setSort(id as CatalogSort);
                    setOpen(null);
                  }}
                  onClose={() => setOpen(null)}
                />
              )}
            </div>
            {sectors.length > 0 && (
              <div className="relative">
                <button
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={open === "filter"}
                  onClick={() => setOpen((o) => (o === "filter" ? null : "filter"))}
                  className={cn(chip, activeSector ? "bg-ink text-white" : "bg-white")}
                >
                  <Svg d="M4 6h16M7 12h10M10 18h4" />
                  {activeSector ? SECTORS[activeSector].name : "Фильтры"}
                </button>
                {open === "filter" && (
                  <Dropdown
                    label="Сектор"
                    align="right"
                    options={[{ id: "all", label: "Все секторы" }, ...sectors.map((id) => ({ id, label: SECTORS[id].name }))]}
                    selected={activeSector ?? "all"}
                    onPick={(id) => {
                      setSector(id === "all" ? null : (id as SectorId));
                      setOpen(null);
                    }}
                    onClose={() => setOpen(null)}
                  />
                )}
              </div>
            )}
          </div>

          <span className="px-1 text-[15px] font-semibold" data-testid="catalog-count">
            {shown.length} {plural(shown.length, [...klass.forms])}
          </span>

          {shown.length === 0 ? (
            inClass.length === 0 ? (
              <EmptyCard title={`${klass.label} открыты`} text="Бумаги этого класса скоро появятся в каталоге" />
            ) : (
              <EmptyCard title="Ничего не нашлось" text="Попробуй другое название, тикер или сектор" />
            )
          ) : (
            <ListCard>
              {shown.map((i, idx) => {
                const price = i.quote ? Number(i.quote.last) : null;
                return (
                  <SecurityRow
                    key={i.secid}
                    href={`/market/${i.secid}`}
                    secid={i.secid}
                    name={i.name}
                    sub={
                      <span className="inline-flex items-center gap-1">
                        {i.type === "BOND" && i.maturityDate ? `до ${formatDateNumeric(new Date(i.maturityDate))}` : i.secid}
                        {i.favorite && (
                          <span className="text-brand" aria-label="в избранном">
                            <IconStar size={12} filled />
                          </span>
                        )}
                      </span>
                    }
                    right={price != null ? formatRub(price, { decimals: price < 1000 ? 2 : 0 }) : "нет данных"}
                    rightSub={i.quote?.changePct != null ? formatPct1(i.quote.changePct) : undefined}
                    rightSubClass={toneClass(i.quote?.changePct)}
                    divider={idx > 0}
                  />
                );
              })}
            </ListCard>
          )}
        </>
      )}
    </>
  );
}
