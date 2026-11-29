// Гардероб и жильё: чистые правила — что надето, место под интерьер, срок возврата, копилка-цель, стадии жилья.
import { describe, expect, it } from "vitest";
import { housing, housingStageForLevel, levels, wardrobe } from "@/config/economy";
import { fitsHousing, housingSpots } from "@/content/housing";
import { findItem, interiorSlots, isStarter, starterFor, wardrobeItems } from "@/content/wardrobe";
import { canRefund, displacedBy, goalProgress, outfitColors, refundDeadline, resolveOutfit } from "@/lib/wardrobe/rules";

describe("каталог и цены", () => {
  it("у каждого предмета есть цена в economy.ts и наоборот", () => {
    expect(wardrobeItems.map((i) => i.code).sort()).toEqual(Object.keys(wardrobe.prices).sort());
  });

  it("цены из макета; стартовые — бесплатно", () => {
    expect(wardrobe.prices).toMatchObject({ hoodie_violet: 150, cap_red: 80, glasses_round: 60, sneakers_yellow: 120, jeans_blue: 90, sofa_loft: 300 });
    expect(["hoodie_base", "jeans_dark", "sneakers_white"].every((c) => isStarter(c as never))).toBe(true);
    expect(starterFor("head")).toBeUndefined();
    expect(starterFor("top")?.code).toBe("hoodie_base");
  });
});

describe("жильё по уровню", () => {
  it("5 видов на 10 уровнях, первое — с 1-го, последнее — на 10-м", () => {
    expect(housing.stages).toHaveLength(5);
    expect(housingStageForLevel(1)).toBe(1);
    expect(housingStageForLevel(levels.max)).toBe(housing.stages.length);
    for (const s of housing.stages) {
      expect(housingStageForLevel(s.minLevel)).toBe(s.stage);
      if (s.minLevel > 1) expect(housingStageForLevel(s.minLevel - 1)).toBe(s.stage - 1);
    }
  });

  it("у каждого жилья свои места; в комнате нет дивана, в пентхаусе — постера", () => {
    for (const s of housing.stages) expect(housingSpots[s.stage]).toBeDefined();
    expect(fitsHousing("sofa", 1)).toBe(false);
    expect(fitsHousing("poster", 1)).toBe(true);
    expect(fitsHousing("poster", 5)).toBe(false);
    expect(interiorSlots.every((s) => fitsHousing(s.slot, 4))).toBe(true);
  });

  it("переезд: не поместившийся интерьер — в инвентарь, одежда остаётся", () => {
    expect(displacedBy(["poster_rocket", "sofa_loft", "cap_red"], 5)).toEqual(["poster_rocket"]);
    expect(displacedBy(["poster_rocket", "sofa_loft"], 4)).toEqual([]);
  });
});

describe("что надето", () => {
  it("без покупок — стартовые вещи, голова и аксессуар пустые", () => {
    const o = resolveOutfit([], 1);
    expect([o.top?.code, o.bottom?.code, o.shoes?.code, o.head, o.accessory]).toEqual(["hoodie_base", "jeans_dark", "sneakers_white", null, null]);
    expect(outfitColors(o)).toEqual({ top: null, bottom: findItem("jeans_dark")!.color, shoes: "#ffffff", head: null, accessory: null });
  });

  it("надетый платный предмет заменяет стартовый; снятый — нет", () => {
    const o = resolveOutfit(
      [
        { itemCode: "hoodie_violet", equipped: true },
        { itemCode: "cap_red", equipped: false },
      ],
      1,
    );
    expect(o.top?.code).toBe("hoodie_violet");
    expect(o.head).toBeNull();
    expect(outfitColors(o).top).toBe(findItem("hoodie_violet")!.color);
  });

  it("интерьер без места в жилье не ставится", () => {
    const owned = [
      { itemCode: "sofa_loft", equipped: true },
      { itemCode: "plant_ficus", equipped: true },
    ];
    expect(Object.keys(resolveOutfit(owned, 1).interior)).toEqual(["plant"]);
    expect(Object.keys(resolveOutfit(owned, 3).interior).sort()).toEqual(["plant", "sofa"]);
  });
});

describe("возврат и цель", () => {
  it(`вернуть можно ${wardrobe.refundMinutes} минут, ни секундой дольше`, () => {
    const at = new Date("2026-11-29T10:00:00Z");
    const until = refundDeadline(at);
    expect(until.getTime() - at.getTime()).toBe(wardrobe.refundMinutes * 60_000);
    expect(canRefund({ refundableUntil: until }, new Date(until.getTime() - 1))).toBe(true);
    expect(canRefund({ refundableUntil: until }, until)).toBe(false);
    expect(canRefund({ refundableUntil: null }, at)).toBe(false);
  });

  it("копилка-цель: 120 / 300, осталось 180", () => {
    expect(goalProgress(120, 300)).toEqual({ have: 120, price: 300, left: 180, pct: 40 });
    expect(goalProgress(500, 300)).toEqual({ have: 300, price: 300, left: 0, pct: 100 });
  });
});
