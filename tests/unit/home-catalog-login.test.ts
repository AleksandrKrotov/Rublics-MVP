import { describe, expect, it } from "vitest";
import { auth } from "@/config/economy";
import { companies, companySectorName } from "@/content/companies";
import { SECTOR_IDS, SECTORS, sectorIdByName } from "@/content/companies/sectors";
import { LEGAL_DOC_IDS, legalDocBySlug, legalHref } from "@/content/legal";
import { formatTimeLeft, msLeftInMskDay, streakWeek } from "@/lib/learning/streak-week";
import { formatCountdown, maskEmail } from "@/lib/login-format";
import { sectorSummaries, sortCatalog, tradeLeaders, type CatalogItem } from "@/lib/market/catalog";

const item = (secid: string, name: string, last: number | null, changePct: number | null, valueToday: number | null, sector: string | null = null, type = "STOCK"): CatalogItem => ({
  secid,
  name,
  type,
  sector,
  quote: last == null ? null : { last: String(last), changePct, valueToday },
});

describe("каталог: сортировка", () => {
  const list = [
    item("A", "Альфа", 300, 1.2, 5e9),
    item("B", "Бета", 4210.5, -0.8, 1e9),
    item("C", "Гамма", null, null, null),
    item("D", "Дельта", 128, 2.1, 3e9),
  ];
  const names = (l: CatalogItem[]) => l.map((i) => i.name);

  it("«По популярности» — по обороту за день, без данных — в конце", () => {
    expect(names(sortCatalog(list, "pop"))).toEqual(["Альфа", "Дельта", "Бета", "Гамма"]);
  });
  it("цена, изменение, алфавит", () => {
    expect(names(sortCatalog(list, "priceDesc"))).toEqual(["Бета", "Альфа", "Дельта", "Гамма"]);
    expect(names(sortCatalog(list, "priceAsc"))).toEqual(["Дельта", "Альфа", "Бета", "Гамма"]);
    expect(names(sortCatalog(list, "up"))).toEqual(["Дельта", "Альфа", "Бета", "Гамма"]);
    expect(names(sortCatalog(list, "down"))).toEqual(["Бета", "Альфа", "Дельта", "Гамма"]);
    expect(names(sortCatalog(list, "az"))).toEqual(["Альфа", "Бета", "Гамма", "Дельта"]);
  });
  it("не меняет исходный список", () => {
    sortCatalog(list, "az");
    expect(names(list)).toEqual(["Альфа", "Бета", "Гамма", "Дельта"]);
  });
});

describe("Главная: лидеры торгов и секторы", () => {
  const list = [
    item("SBER", "Сбербанк", 300, 1.2, 5e9, "Финансовый сектор"),
    item("GAZP", "Газпром", 128, -0.8, 3e9, "Нефть и газ"),
    item("LKOH", "Лукойл", 6940, 0.4, 2e9, "Нефть и газ"),
    item("TATN", "Татнефть", 600, null, 0, "Нефть и газ"),
    item("OFZ", "ОФЗ 26238", 712, 3, 9e9, "Гособлигации", "BOND"),
  ];
  it("оборот — только акции с оборотом; рост — только > 0; падение — только < 0; лимит", () => {
    expect(tradeLeaders(list, "turnover", 4).map((i) => i.secid)).toEqual(["SBER", "GAZP", "LKOH"]);
    expect(tradeLeaders(list, "turnover", 2).map((i) => i.secid)).toEqual(["SBER", "GAZP"]);
    expect(tradeLeaders(list, "up", 4).map((i) => i.secid)).toEqual(["SBER", "LKOH"]);
    expect(tradeLeaders(list, "down", 4).map((i) => i.secid)).toEqual(["GAZP"]);
  });
  it("секторы: число акций и среднее изменение по бумагам с ценой; облигации не входят", () => {
    const s = sectorSummaries(list);
    expect(s.map((x) => [x.id, x.count])).toEqual([["oilgas", 3], ["finance", 1]]);
    expect(s[0].changePct).toBeCloseTo(-0.2);
    expect(sectorSummaries([item("X", "Икс", null, null, null, "ИТ-сектор")])[0].changePct).toBeNull();
  });
});

describe("секторы компаний (src/content/companies)", () => {
  it("у каждой компании — сектор из списка, ссылка-источник и флаг verified", () => {
    for (const c of companies) {
      expect(SECTOR_IDS, c.secid).toContain(c.sector.value);
      expect(c.sector.source, c.secid).toMatch(/^https:\/\//);
      expect(typeof c.sector.verified, c.secid).toBe("boolean");
      expect(sectorIdByName(companySectorName(c.secid)), c.secid).toBe(c.sector.value);
    }
    expect(companySectorName("NOPE")).toBeNull();
  });
  it("названия секторов уникальны", () => {
    const names = SECTOR_IDS.map((id) => SECTORS[id].name);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe("серия на Главной", () => {
  it("7 дней по Москве, последний — сегодня, с днями недели", () => {
    const w = streakWeek("2026-11-24", ["2026-11-18", "2026-11-20", "2026-11-24", "2026-11-10"]);
    expect(w.map((d) => d.label)).toEqual(["Ср", "Чт", "Пт", "Сб", "Вс", "Пн", "Вт"]);
    expect(w.map((d) => d.done)).toEqual([true, false, true, false, false, false, true]);
    expect(w.filter((d) => d.today).map((d) => d.key)).toEqual(["2026-11-24"]);
  });
  it("время до конца дня по Москве", () => {
    // 16:14 МСК = 13:14 UTC → 7 ч 46 мин
    expect(formatTimeLeft(msLeftInMskDay("2026-11-24", new Date("2026-11-24T13:14:00Z")))).toBe("7 ч 46 мин");
    expect(formatTimeLeft(msLeftInMskDay("2026-11-24", new Date("2026-11-24T20:48:30Z")))).toBe("11 мин");
    expect(formatTimeLeft(msLeftInMskDay("2026-11-24", new Date("2026-11-24T20:59:30Z")))).toBe("меньше минуты");
    expect(msLeftInMskDay("2026-11-24", new Date("2026-11-25T01:00:00Z"))).toBe(0);
  });
});

describe("вход: подписи и документы", () => {
  it("маска почты и таймер повторной отправки", () => {
    expect(maskEmail("masha@mail.ru")).toBe("m•••@mail.ru");
    expect(formatCountdown(42)).toBe("0:42");
    expect(formatCountdown(auth.otpResendCooldownSeconds)).toBe("1:00");
    expect(formatCountdown(0.2)).toBe("0:01");
    expect(formatCountdown(-5)).toBe("0:00");
  });
  it("три документа по адресам /legal/terms, /legal/privacy, /legal/consent; версия — draft", () => {
    expect(LEGAL_DOC_IDS.map(legalHref)).toEqual(["/legal/terms", "/legal/privacy", "/legal/consent"]);
    expect(legalDocBySlug("consent")).toBe("PERSONAL_DATA");
    expect(legalDocBySlug("nope")).toBeNull();
    expect(auth.consentVersion).toBe("draft");
  });
});
