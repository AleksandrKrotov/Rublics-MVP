// Чистые правила гардероба и жилья: что надето, помещается ли интерьер, можно ли вернуть, прогресс цели.
// Без БД — их проверяют юнит-тесты; сервис (service.ts) и экраны используют эти же функции.
import { wardrobe, type WardrobeItemCode } from "@/config/economy";
import { fitsHousing } from "@/content/housing";
import {
  findItem,
  interiorSlots,
  isInteriorSlot,
  outfitSlots,
  starterFor,
  type InteriorSlot,
  type ItemSlot,
  type OutfitSlot,
  type WardrobeItem,
} from "@/content/wardrobe";

export type OwnedItem = { itemCode: string; equipped: boolean; acquiredAt: Date; refundableUntil: Date | null; pricePaid: number };

/** Надетое: одежда по слотам (стартовая, если платное не надето) и интерьер, который помещается в жильё. */
export type Outfit = Record<OutfitSlot, WardrobeItem | null> & { interior: Partial<Record<InteriorSlot, WardrobeItem>> };

export function resolveOutfit(owned: Pick<OwnedItem, "itemCode" | "equipped">[], stage: number): Outfit {
  const worn = new Map<ItemSlot, WardrobeItem>();
  for (const o of owned) {
    const item = findItem(o.itemCode);
    if (!o.equipped || !item || worn.has(item.slot)) continue;
    if (isInteriorSlot(item.slot) && !fitsHousing(item.slot, stage)) continue;
    worn.set(item.slot, item);
  }
  const out = { interior: {} } as Outfit;
  for (const { slot } of outfitSlots) out[slot] = worn.get(slot) ?? starterFor(slot) ?? null;
  for (const { slot } of interiorSlots) {
    const item = worn.get(slot);
    if (item) out.interior[slot] = item;
  }
  return out;
}

/** Цвета надетого для рисунка персонажа (null — слот пустой). Верх стартовый — цвет толстовки из образа. */
export type OutfitColors = { top: string | null; bottom: string; shoes: string; head: WardrobeItemCode | null; accessory: WardrobeItemCode | null };

export function outfitColors(outfit: Outfit | null): OutfitColors {
  return {
    top: !outfit?.top || outfit.top.code === "hoodie_base" ? null : outfit.top.color,
    bottom: outfit?.bottom?.color ?? starterFor("bottom")!.color,
    shoes: outfit?.shoes?.color ?? starterFor("shoes")!.color,
    head: outfit?.head?.code ?? null,
    accessory: outfit?.accessory?.code ?? null,
  };
}

/** Срок возврата покупки. */
export function refundDeadline(acquiredAt: Date): Date {
  return new Date(acquiredAt.getTime() + wardrobe.refundMinutes * 60_000);
}

export function canRefund(item: Pick<OwnedItem, "refundableUntil">, now: Date): boolean {
  return item.refundableUntil != null && now.getTime() < item.refundableUntil.getTime();
}

/** Копилка-цель: «120 / 300, осталось 180». */
export function goalProgress(coins: number, price: number) {
  const have = Math.max(0, Math.min(coins, price));
  return { have, price, left: Math.max(0, price - coins), pct: price > 0 ? Math.round((have / price) * 100) : 100 };
}

/** Интерьер, который не помещается в жильё стадии `stage` (из надетого). */
export function displacedBy(equippedCodes: string[], stage: number): string[] {
  return equippedCodes.filter((code) => {
    const item = findItem(code);
    return item != null && isInteriorSlot(item.slot) && !fitsHousing(item.slot, stage);
  });
}
