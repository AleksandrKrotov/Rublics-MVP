import { describe, expect, it } from "vitest";
import { companionLines } from "@/content/companion-lines";
import { defaultLook, lookFieldDefaults, lookOptions, parseLook } from "@/content/character";
import { findItem, wardrobeItems } from "@/content/wardrobe";
import { resolveAppearance } from "@/lib/character/appearance";
import { COMPANION_GESTURE, lineFor, parseMode } from "@/lib/character/companion";
import { DURATION, GESTURES, mouthFor, NEUTRAL, poseAt, speechDuration } from "@/lib/character/motion";
import { isStarter } from "@/content/wardrobe";

describe("образ персонажа", () => {
  it("старый образ {skin, hair, top} читается и дополняется вариантами прежнего рисунка", () => {
    const look = parseLook({ skin: "dark", hair: "blond", top: "blue" });
    expect(look).toEqual({ skin: "dark", hair: "blond", top: "blue", ...lookFieldDefaults });
  });

  it("неизвестный вариант нового поля — не образ", () => {
    expect(parseLook({ ...defaultLook, bottom: "kilt" })).toBeNull();
    expect(parseLook({ ...defaultLook, extra: 1 })).toBeNull();
  });

  it("у каждого поля по умолчанию есть вариант", () => {
    for (const [part, id] of Object.entries(lookFieldDefaults)) {
      expect(lookOptions[part as keyof typeof lookOptions].some((o) => o.id === id)).toBe(true);
    }
  });
});

describe("рисунок: образ + гардероб", () => {
  it("без покупок — всё из образа: прежний персонаж (худи цвета образа, тёмные джинсы, белые кеды)", () => {
    const a = resolveAppearance(parseLook({ skin: "beige", hair: "brown", top: "red" })!);
    expect(a.top).toMatchObject({ style: "hoodie", color: "#e9110b", code: null });
    expect(a.bottom).toMatchObject({ style: "jeans", color: findItem("jeans_dark")!.color });
    expect(a.shoes).toMatchObject({ style: "sneakers", color: "#ffffff" });
    expect(a.head).toBeNull();
    expect(a.accessory).toBeNull();
  });

  it("надетая вещь заменяет слот образа", () => {
    const a = resolveAppearance({ ...defaultLook, accessory: "watch" }, { head: "cap_red", accessory: "headphones", bottom: "cargo_green" });
    expect(a.head).toMatchObject({ style: "cap", code: "cap_red" });
    expect(a.accessory).toMatchObject({ style: "headphones", code: "headphones" });
    expect(a.bottom).toMatchObject({ style: "cargo", code: "cargo_green" });
  });

  it("каждая платная одежда и аксессуар рисуются на персонаже", () => {
    const wearable = wardrobeItems.filter((i) => ["head", "top", "bottom", "shoes", "accessory"].includes(i.slot) && !isStarter(i.code));
    for (const item of wearable) expect(item.style, item.code).toBeTruthy();
  });
});

describe("жесты", () => {
  it("23 жеста, у каждого длительность; начало и конец — нейтральная поза", () => {
    expect(GESTURES).toHaveLength(23);
    for (const g of GESTURES) {
      expect(DURATION[g]).toBeGreaterThan(0);
      expect(poseAt(g, 0)).toEqual(NEUTRAL);
      expect(poseAt(g, 1)).toEqual(NEUTRAL);
    }
  });

  it("посередине жест двигает персонажа", () => {
    expect(poseAt("victory", 0.33).stars).toBeCloseTo(1);
    expect(poseAt("buy", 0.4).coin).toBeCloseTo(1);
  });

  it("рот: закрыт на паузах и губных, круглый на о/у", () => {
    expect(mouthFor(" ").open).toBe(false);
    expect(mouthFor("м").open).toBe(false);
    expect(mouthFor("О")).toEqual({ open: true, round: true });
    expect(speechDuration("а".repeat(1000))).toBe(3300);
  });
});

describe("помощник", () => {
  it("у каждого события есть жест и реплики", () => {
    for (const event of Object.keys(companionLines) as (keyof typeof companionLines)[]) {
      expect(COMPANION_GESTURE[event]).toBeTruthy();
      expect(companionLines[event].length).toBeGreaterThan(0);
    }
  });

  it("реплики идут по очереди", () => {
    const first = lineFor("correct", () => 0);
    const second = lineFor("correct");
    expect(first).toBe(companionLines.correct[0]);
    expect(second).toBe(companionLines.correct[1]);
  });

  it("режим из cookie: неизвестное — «показывать»", () => {
    expect(parseMode("off")).toBe("off");
    expect(parseMode("quiet")).toBe("quiet");
    expect(parseMode("loud")).toBe("full");
    expect(parseMode(undefined)).toBe("full");
  });
});
