// Каталог гардероба (макет «13.4 · Профиль — Гардероб»): предметы, слоты, цвета для рисунка и плитки.
// Цены — wardrobe.prices в economy.ts (0 — стартовый предмет: есть у всех, не покупается).
// Рисунки предметов на персонаже — src/components/character/avatar.tsx (поле style: какой частью рисунка
// предмет становится, двигается вместе с персонажем), интерьер — src/components/character/housing.tsx.
import { wardrobe, type WardrobeItemCode } from "@/config/economy";
import { baseTopName, lookOption, type Look } from "@/content/character";

export type OutfitSlot = "head" | "top" | "bottom" | "shoes" | "accessory";
export type InteriorSlot = "poster" | "plant" | "lamp" | "sofa";
export type ItemSlot = OutfitSlot | InteriorSlot;
export type ItemGroup = "clothes" | "accessories" | "interior";

export const outfitSlots: { slot: OutfitSlot; label: string }[] = [
  { slot: "head", label: "Голова" },
  { slot: "top", label: "Верх" },
  { slot: "bottom", label: "Низ" },
  { slot: "shoes", label: "Обувь" },
  { slot: "accessory", label: "Аксессуар" },
];

export const interiorSlots: { slot: InteriorSlot; label: string }[] = [
  { slot: "poster", label: "Постер" },
  { slot: "plant", label: "Растение" },
  { slot: "lamp", label: "Свет" },
  { slot: "sofa", label: "Диван" },
];

export const slotLabel = (slot: ItemSlot) =>
  [...outfitSlots, ...interiorSlots].find((s) => s.slot === slot)?.label ?? "";

export const isInteriorSlot = (slot: ItemSlot): slot is InteriorSlot => interiorSlots.some((s) => s.slot === slot);

export type WardrobeItem = {
  code: WardrobeItemCode;
  name: string;
  slot: ItemSlot;
  /** Основной цвет предмета на рисунке. У стартового худи — цвет толстовки из образа. */
  color: string;
  /** Плитка в магазине: фон и цвет иконки (как в макете). */
  tile: { bg: string; fg: string };
  /** Иконка плитки — path 24×24 (как в макете). */
  icon: string;
  /** Как предмет рисуется на персонаже (одежда и аксессуары). У стартовых — из образа, у интерьера — нет. */
  style?: WearStyle;
};

/** Стиль надетого предмета — часть SVG-персонажа (src/lib/character/appearance.ts). */
export type WearStyle =
  | "hoodie"
  | "sweatshirt"
  | "shirt"
  | "jacket"
  | "jeans"
  | "trousers"
  | "shorts"
  | "skirt"
  | "cargo"
  | "sneakers"
  | "boots"
  | "cap"
  | "beanie"
  | "watch"
  | "glasses"
  | "glasses_round"
  | "headphones";

const ICON = {
  hoodie: "M12 8a2 2 0 10-2-2M12 8v2l8 5a1 1 0 01-.6 1.8H4.6A1 1 0 014 15l8-5",
  cap: "M4 15a8 8 0 0116 0zM12 7V5M4 15h18",
  glasses: "M3 12a3.5 3.5 0 107 0 3.5 3.5 0 00-7 0zM14 12a3.5 3.5 0 107 0 3.5 3.5 0 00-7 0zM10 12h4",
  shoes: "M3 16v-4l5-1 2 2 4 1c3 .5 7 1 7 4v1H3z",
  jeans: "M7 3h10l1 18h-4l-2-10-2 10H6z",
  sofa: "M5 11V8a3 3 0 013-3h8a3 3 0 013 3v3M3 14a2 2 0 014 0v2h10v-2a2 2 0 014 0v4H3zM6 18v2M18 18v2",
  beanie: "M5 15a7 7 0 0114 0zM4 15h16v3H4zM12 6V4",
  headphones: "M4 15v-3a8 8 0 0116 0v3M4 15h3v5H4zM17 15h3v5h-3z",
  poster: "M5 3h14v18H5zM9 15l3-8 3 8M10 13h4",
  plant: "M8 15h8l-1 6H9zM12 15V9M12 11c-3 0-5-2-5-5 3 0 5 2 5 5zM12 9c0-3 2-5 5-5 0 3-2 5-5 5z",
  lamp: "M8 3h8l2 6H6zM12 9v11M8 21h8",
};

const items: WardrobeItem[] = [
  // Стартовые — есть у всех
  { code: "hoodie_base", name: "Худи серое", slot: "top", color: "#8d8d95", tile: { bg: "#ececE8", fg: "#3d3d3d" }, icon: ICON.hoodie },
  { code: "jeans_dark", name: "Джинсы тёмные", slot: "bottom", color: "#2f3d5c", tile: { bg: "#e3e7ef", fg: "#2f3d5c" }, icon: ICON.jeans },
  { code: "sneakers_white", name: "Кеды белые", slot: "shoes", color: "#ffffff", tile: { bg: "#f7f7f5", fg: "#3d3d3d" }, icon: ICON.shoes },
  // Магазин (макет «13.4»)
  { code: "hoodie_violet", name: "Худи «Фиолетовое»", slot: "top", style: "hoodie", color: "#7c4dbd", tile: { bg: "#ede7f5", fg: "#522c80" }, icon: ICON.hoodie },
  { code: "cap_red", name: "Кепка красная", slot: "head", style: "cap", color: "#e9110b", tile: { bg: "#fce2e1", fg: "#e9110b" }, icon: ICON.cap },
  { code: "glasses_round", name: "Очки круглые", slot: "accessory", style: "glasses_round", color: "#1d4ed8", tile: { bg: "#dbeafe", fg: "#1d4ed8" }, icon: ICON.glasses },
  { code: "sneakers_yellow", name: "Кроссовки жёлтые", slot: "shoes", style: "sneakers", color: "#ffca04", tile: { bg: "#fff1b8", fg: "#7a5b00" }, icon: ICON.shoes },
  { code: "jeans_blue", name: "Джинсы синие", slot: "bottom", style: "jeans", color: "#3b6fd8", tile: { bg: "#dbeafe", fg: "#1d4ed8" }, icon: ICON.jeans },
  { code: "sofa_loft", name: "Диван-лофт", slot: "sofa", color: "#5b5b66", tile: { bg: "#ececE8", fg: "#3d3d3d" }, icon: ICON.sofa },
  // Недорогие — чтобы было из чего выбрать
  { code: "beanie_blue", name: "Шапка-бини синяя", slot: "head", style: "beanie", color: "#3b82f6", tile: { bg: "#dbeafe", fg: "#1d4ed8" }, icon: ICON.beanie },
  { code: "headphones", name: "Наушники", slot: "accessory", style: "headphones", color: "#3d3d3d", tile: { bg: "#ececE8", fg: "#3d3d3d" }, icon: ICON.headphones },
  { code: "cargo_green", name: "Карго зелёные", slot: "bottom", style: "cargo", color: "#5f7a46", tile: { bg: "#e4eedb", fg: "#3f5a2a" }, icon: ICON.jeans },
  { code: "poster_rocket", name: "Постер «Ракета»", slot: "poster", color: "#e9110b", tile: { bg: "#fce2e1", fg: "#e9110b" }, icon: ICON.poster },
  { code: "plant_ficus", name: "Фикус", slot: "plant", color: "#4fae6b", tile: { bg: "#dcfce7", fg: "#15803d" }, icon: ICON.plant },
  { code: "lamp_floor", name: "Торшер", slot: "lamp", color: "#ffe08a", tile: { bg: "#fff1b8", fg: "#7a5b00" }, icon: ICON.lamp },
];

export const wardrobeItems: readonly WardrobeItem[] = items;

export const priceOf = (code: WardrobeItemCode): number => wardrobe.prices[code];
export const isStarter = (code: WardrobeItemCode) => priceOf(code) === 0;

export function findItem(code: string): WardrobeItem | undefined {
  return items.find((i) => i.code === code);
}

export function itemGroup(item: WardrobeItem): ItemGroup {
  if (isInteriorSlot(item.slot)) return "interior";
  return item.slot === "head" || item.slot === "accessory" ? "accessories" : "clothes";
}

/** Стартовый предмет слота одежды (верх, низ, обувь); у головы и аксессуара его нет — слот пустой. */
export function starterFor(slot: ItemSlot): WardrobeItem | undefined {
  return items.find((i) => i.slot === slot && isStarter(i.code));
}

/** Слово «интерьер» в подписи предмета: «Интерьер · 300 монет». */
export function itemKindLabel(item: WardrobeItem) {
  return isInteriorSlot(item.slot) ? "Интерьер" : slotLabel(item.slot);
}

/** Название для экрана: стартовые вещи — те, что выбраны в образе («Худи синее», «Чёрные кеды»). */
export function itemName(item: WardrobeItem, look: Look) {
  if (!isStarter(item.code)) return item.name;
  if (item.slot === "top") return baseTopName(look);
  if (item.slot === "bottom") return lookOption("bottom", look.bottom).label;
  if (item.slot === "shoes") return lookOption("shoes", look.shoes).label;
  return item.name;
}
