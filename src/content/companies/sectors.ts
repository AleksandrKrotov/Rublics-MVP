// Секторы компаний (Главная — «Секторы компаний», фильтр Каталога, Аналитика — «Отрасли»).
// Сектор каждой компании — в её карточке (index.ts, поле sector) со ссылкой на открытый источник:
// отраслевые индексы Мосбиржи (состав индекса). Цвета и иконки — по макету «7 · Главная».

export const SECTORS = {
  consumer: {
    name: "Потребительский сектор",
    bg: "#522c80",
    icon: "M3 4h3l2.4 11h9.2L20 8H7M9 20h.01M17 20h.01",
  },
  it: {
    name: "ИТ-сектор",
    bg: "#000000",
    icon: "M5 4h14a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2zM8 20h8M12 16v4",
  },
  finance: {
    name: "Финансовый сектор",
    bg: "#1d4ed8",
    icon: "M3 10l9-6 9 6M5 10v8M9 10v8M15 10v8M19 10v8M3 20h18",
  },
  oilgas: {
    name: "Нефть и газ",
    bg: "#e9110b",
    icon: "M12 3s6 6.5 6 11a6 6 0 01-12 0c0-4.5 6-11 6-11z",
  },
  metals: {
    name: "Металлы и добыча",
    bg: "#15803d",
    icon: "M3 20l6-10 4 6 3-4 5 8zM14 6l2-2 2 2-2 2z",
  },
} as const;

export type SectorId = keyof typeof SECTORS;
export const SECTOR_IDS = Object.keys(SECTORS) as SectorId[];

export function isSectorId(v: unknown): v is SectorId {
  return typeof v === "string" && v in SECTORS;
}

/** Сектор по названию (в БД у бумаги хранится название — Instrument.sector). */
export function sectorIdByName(name: string | null | undefined): SectorId | null {
  return SECTOR_IDS.find((id) => SECTORS[id].name === name) ?? null;
}
