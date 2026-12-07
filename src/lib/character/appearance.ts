// Образ (Profile.baseLook) + надетое из гардероба → параметры рисунка SVG-персонажа (src/components/character/avatar.tsx).
// Чистая функция без БД: ей пользуются сервер, клиент и юнит-тесты. Надетая вещь гардероба заменяет слот образа.
import { lookOption, lookOptions, type Look } from "@/content/character";
import { findItem, type WearStyle } from "@/content/wardrobe";
import type { OutfitSlot } from "@/content/wardrobe";

export type TopStyle = "hoodie" | "sweatshirt" | "shirt" | "jacket";
export type BottomStyle = "jeans" | "trousers" | "shorts" | "skirt" | "cargo";
export type ShoeStyle = "sneakers" | "boots";
export type HeadStyle = "cap" | "beanie";
export type AccessoryStyle = "watch" | "glasses" | "glasses_round" | "headphones";

/** Вещь на рисунке; code — купленный предмет гардероба (для data-testid), null — из образа. */
type Piece<S> = { style: S; color: string; shade: string; code: string | null };

export type Appearance = {
  skin: { base: string; shade: string; blush: string };
  face: number;
  hair: { style: number; color: string; light: string };
  top: Piece<TopStyle>;
  bottom: Piece<BottomStyle>;
  shoes: Piece<ShoeStyle>;
  head: Piece<HeadStyle> | null;
  accessory: Piece<AccessoryStyle> | null;
};

/** Слоты надетого: код вещи гардероба или null (из образа / пусто). */
export type WornCodes = Partial<Record<OutfitSlot, string | null>>;

function rgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.replace(/./g, "$&$&") : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Смешать цвет с другим: t = 0 — первый, 1 — второй. */
export function mix(a: string, b: string, t: number): string {
  const x = rgb(a);
  const y = rgb(b);
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("")}`;
}

/** Светлый цвет (белые кеды): полоски на нём рисуются тёмными. */
export function isLight(hex: string): boolean {
  const [r, g, b] = rgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.72;
}

const shadeOf = (c: string) => mix(c, "#000000", 0.25);
const piece = <S,>(style: S, color: string, code: string | null = null): Piece<S> => ({ style, color, shade: shadeOf(color), code });
const index = (part: "face" | "hairStyle", id: string) => Math.max(0, lookOptions[part].findIndex((o) => o.id === id));

const BASE_SHOES: Record<string, ShoeStyle> = { white: "sneakers", black: "sneakers", brown: "boots" };

function worn(code: string | null | undefined) {
  if (!code) return null;
  const item = findItem(code);
  return item?.style ? { style: item.style as WearStyle, color: item.color, code: item.code } : null;
}

export function resolveAppearance(look: Look, wornCodes: WornCodes = {}): Appearance {
  const skin = lookOption("skin", look.skin).color;
  const hair = lookOption("hair", look.hair).color;
  const top = worn(wornCodes.top);
  const bottom = worn(wornCodes.bottom);
  const shoes = worn(wornCodes.shoes);
  const head = worn(wornCodes.head);
  const acc = worn(wornCodes.accessory);
  const baseBottom = lookOption("bottom", look.bottom);
  const baseShoes = lookOption("shoes", look.shoes);
  return {
    skin: { base: skin, shade: mix(skin, "#7a3b24", 0.22), blush: mix(skin, "#e9110b", 0.3) },
    face: index("face", look.face),
    hair: { style: index("hairStyle", look.hairStyle), color: hair, light: mix(hair, "#ffffff", 0.3) },
    top: top
      ? piece(top.style as TopStyle, top.color, top.code)
      : piece(look.topStyle as TopStyle, lookOption("top", look.top).color),
    bottom: bottom
      ? piece(bottom.style as BottomStyle, bottom.color, bottom.code)
      : piece(baseBottom.id as BottomStyle, baseBottom.color),
    shoes: shoes
      ? piece(shoes.style as ShoeStyle, shoes.color, shoes.code)
      : piece(BASE_SHOES[baseShoes.id] ?? "sneakers", baseShoes.color),
    head: head ? piece(head.style as HeadStyle, head.color, head.code) : null,
    accessory: acc
      ? piece(acc.style as AccessoryStyle, acc.color, acc.code)
      : look.accessory === "none"
        ? null
        : piece(look.accessory as AccessoryStyle, lookOption("accessory", look.accessory).color),
  };
}
