import { describe, expect, it } from "vitest";
import { hidesBottomNav, NAV_ITEMS } from "@/components/bottom-nav";
import { sortSecurities } from "@/components/market/securities-list";
import { companies } from "@/content/companies";
import { instruments } from "../../prisma/seed/instruments";
import type { StockListItem } from "@/lib/market/queries";
import { EXTERNAL_RUBLIK_SOURCES, RUBLIK_SOURCE_LABELS, rublikSourceLabel } from "@/lib/portfolio/flows";

describe("нижнее меню", () => {
  it("как в макете: Портфель · Обучение · Главная (в центре) · Рейтинг · Профиль", () => {
    expect(NAV_ITEMS.map((i) => i.label)).toEqual(["Портфель", "Обучение", "Главная", "Рейтинг", "Профиль"]);
    expect(NAV_ITEMS[0].href).toBe("/market");
  });

  it("на вложенных экранах Портфеля меню нет, на самом Портфеле и других разделах — есть", () => {
    expect(hidesBottomNav("/market")).toBe(false);
    expect(hidesBottomNav("/")).toBe(false);
    expect(hidesBottomNav("/learn")).toBe(false);
    for (const p of ["/market/SBER", "/market/SBER/book", "/market/catalog", "/market/operations"]) {
      expect(hidesBottomNav(p), p).toBe(true);
    }
  });
});

describe("сортировка списка бумаг", () => {
  const item = (secid: string, name: string, last: number | null, changePct: number | null) =>
    ({ secid, name, shortName: name, sector: null, favorite: false, quote: last == null ? null : { last: String(last), changePct } }) as unknown as StockListItem;
  const list = [item("A", "Альфа", 300, 1.2), item("B", "Бета", 4210.5, -0.8), item("C", "Гамма", null, null), item("D", "Дельта", 128, 2.1)];

  it("по цене и изменению, в обе стороны; без цены — в конце", () => {
    expect(sortSecurities(list, "price", true).map((i) => i.secid)).toEqual(["B", "A", "D", "C"]);
    expect(sortSecurities(list, "price", false).map((i) => i.secid)).toEqual(["D", "A", "B", "C"]);
    expect(sortSecurities(list, "chg", true).map((i) => i.secid)).toEqual(["D", "A", "B", "C"]);
    expect(sortSecurities(list, "name", true).map((i) => i.secid)).toEqual(["A", "B", "C", "D"]);
  });
});

describe("пополнения — только игровые источники", () => {
  it("у каждого внешнего источника есть понятная подпись, «банковских переводов» нет", () => {
    for (const s of EXTERNAL_RUBLIK_SOURCES) expect(RUBLIK_SOURCE_LABELS[s], s).toBeTruthy();
    expect(rublikSourceLabel("EXAM")).toBe("Награда за экзамен");
    expect(rublikSourceLabel("MISTAKES_REVIEW")).toBe("Разбор ошибок");
    expect(Object.values(RUBLIK_SOURCE_LABELS).join(" ")).not.toMatch(/банк|перевод/i);
  });
});

describe("контент компаний (src/content/companies)", () => {
  const isoDate = /^\d{4}-\d{2}-\d{2}$/;

  it("карточка есть у каждой бумаги из списка, и только у них", () => {
    expect(companies.map((c) => c.secid).sort()).toEqual(instruments.map((i) => i.secid).sort());
  });

  it("у каждого числа есть источник-ссылка, у отчёта — дата «данные на»", () => {
    for (const c of companies) {
      expect(c.fundamentals.asOf, c.secid).toMatch(isoDate);
      expect(c.issuer && c.about, c.secid).toBeTruthy();
      for (const [key, v] of Object.entries(c.fundamentals)) {
        if (v == null || typeof v !== "object") continue;
        expect(Number.isFinite(v.value), `${c.secid}.${key}`).toBe(true);
        expect(v.source, `${c.secid}.${key}`).toMatch(/^https:\/\//);
        expect(typeof v.verified, `${c.secid}.${key}`).toBe("boolean");
      }
    }
  });

  it("прибыль Лукойла помечена как требующая проверки и не проверена", () => {
    const lkoh = companies.find((c) => c.secid === "LKOH")!;
    expect(lkoh.fundamentals.netIncome?.needsReview).toMatch(/убыт/i);
    expect(lkoh.fundamentals.netIncome?.verified).toBe(false);
  });

  it("дивиденды: дата отсечки, сумма > 0, статус и источник", () => {
    for (const c of companies) {
      for (const d of c.dividends) {
        const id = `${c.secid} ${d.recordDate}`;
        expect(d.recordDate, id).toMatch(isoDate);
        expect(d.amount, id).toBeGreaterThan(0);
        expect(["paid", "approved", "recommended"], id).toContain(d.status);
        expect(d.source, id).toMatch(/^https:\/\//);
        expect(typeof d.verified, id).toBe("boolean");
      }
    }
  });
});
