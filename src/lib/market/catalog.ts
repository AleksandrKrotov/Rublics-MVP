// Каталог и подборки Главной: сортировки, лидеры торгов за день, сводка по секторам.
// Чистые функции (без БД) — общие для сервера и клиента, проверяются юнит-тестами.

import { SECTORS, sectorIdByName, type SectorId } from "@/content/companies/sectors";

export type CatalogItem = {
  secid: string;
  name: string;
  type: string;
  sector: string | null;
  quote: { last: string; changePct: number | null; valueToday: number | null } | null;
};

export const CATALOG_SORTS = [
  { id: "pop", label: "По популярности" },
  { id: "priceDesc", label: "Сначала дороже" },
  { id: "priceAsc", label: "Сначала дешёвые" },
  { id: "up", label: "Рост за день" },
  { id: "down", label: "Падение за день" },
  { id: "az", label: "По алфавиту" },
] as const;
export type CatalogSort = (typeof CATALOG_SORTS)[number]["id"];

const price = (i: CatalogItem) => (i.quote ? Number(i.quote.last) : null);
const change = (i: CatalogItem) => i.quote?.changePct ?? null;
const turnover = (i: CatalogItem) => i.quote?.valueToday ?? null;

/** Сравнение по числу; бумаги без значения — в конце, при равенстве — по алфавиту. */
function byNumber<T extends CatalogItem>(get: (i: T) => number | null, desc: boolean) {
  return (a: T, b: T) => {
    const x = get(a);
    const y = get(b);
    if (x == null || y == null) return x == null ? (y == null ? a.name.localeCompare(b.name, "ru") : 1) : -1;
    return (desc ? y - x : x - y) || a.name.localeCompare(b.name, "ru");
  };
}

/** «По популярности» — по обороту за день (ISS VALTODAY). */
export function sortCatalog<T extends CatalogItem>(items: T[], key: CatalogSort): T[] {
  const cmp =
    key === "pop"
      ? byNumber<T>(turnover, true)
      : key === "priceDesc"
        ? byNumber<T>(price, true)
        : key === "priceAsc"
          ? byNumber<T>(price, false)
          : key === "up"
            ? byNumber<T>(change, true)
            : key === "down"
              ? byNumber<T>(change, false)
              : (a: T, b: T) => a.name.localeCompare(b.name, "ru");
  return [...items].sort(cmp);
}

export const LEADER_KINDS = [
  { id: "turnover", label: "Оборот" },
  { id: "up", label: "Рост" },
  { id: "down", label: "Падение" },
] as const;
export type LeaderKind = (typeof LEADER_KINDS)[number]["id"];

/** Лидеры торгов за день среди наших акций: по обороту, росту (только > 0) или падению (только < 0). */
export function tradeLeaders<T extends CatalogItem>(items: T[], kind: LeaderKind, limit: number): T[] {
  const stocks = items.filter((i) => i.type === "STOCK");
  const list =
    kind === "turnover"
      ? sortCatalog(stocks.filter((i) => (turnover(i) ?? 0) > 0), "pop")
      : kind === "up"
        ? sortCatalog(stocks.filter((i) => (change(i) ?? 0) > 0), "up")
        : sortCatalog(stocks.filter((i) => (change(i) ?? 0) < 0), "down");
  return list.slice(0, limit);
}

export type SectorSummary = { id: SectorId; name: string; count: number; changePct: number | null };

/** Секторы с компаниями: число акций и среднее изменение за день (по акциям с ценой). Больше компаний — выше. */
export function sectorSummaries(items: CatalogItem[]): SectorSummary[] {
  const groups = new Map<SectorId, CatalogItem[]>();
  for (const i of items) {
    if (i.type !== "STOCK") continue;
    const id = sectorIdByName(i.sector);
    if (!id) continue;
    groups.set(id, [...(groups.get(id) ?? []), i]);
  }
  return [...groups.entries()]
    .map(([id, list]) => {
      const changes = list.map(change).filter((c): c is number => c != null);
      return {
        id,
        name: SECTORS[id].name,
        count: list.length,
        changePct: changes.length ? changes.reduce((s, c) => s + c, 0) / changes.length : null,
      };
    })
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "ru"));
}
