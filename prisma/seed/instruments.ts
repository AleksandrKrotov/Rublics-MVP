// Акции каталога — ровно 10 компаний (список команды). Убранные из списка seed удаляет из БД
// (или скрывает, если по ним уже были сделки, заявки или позиции).
// Размер лота, ISIN, цены и статус торгов подтягиваются из MOEX ISS при синхронизации —
// здесь их не задаём, чтобы не хранить устаревшие данные.

export type InstrumentSeed = {
  secid: string;
  board: string;
  name: string;
  shortName: string;
};

// Сектор акции — из карточки компании (src/content/companies, поле sector), seed кладёт его в Instrument.sector
export const instruments: InstrumentSeed[] = [
  { secid: "SBER", board: "TQBR", name: "Сбербанк", shortName: "Сбер" },
  { secid: "T", board: "TQBR", name: "Т-Технологии", shortName: "Т-Технологии" },
  { secid: "LKOH", board: "TQBR", name: "Лукойл", shortName: "Лукойл" },
  { secid: "TATN", board: "TQBR", name: "Татнефть", shortName: "Татнефть" },
  { secid: "GAZP", board: "TQBR", name: "Газпром", shortName: "Газпром" },
  { secid: "YDEX", board: "TQBR", name: "Яндекс", shortName: "Яндекс" },
  { secid: "X5", board: "TQBR", name: "X5", shortName: "X5" },
  { secid: "OZON", board: "TQBR", name: "Ozon", shortName: "Ozon" },
  { secid: "MOEX", board: "TQBR", name: "Московская биржа", shortName: "Мосбиржа" },
  { secid: "GMKN", board: "TQBR", name: "Норникель", shortName: "Норникель" },
];

// Облигации: ОФЗ (режим TQOB). Номинал, НКД, купон и погашение — из ISS (worker), расписание выплат — bondization.
// Корпоративные облигации добавляются сюда же (board — режим торгов, например TQCB), без правок кода.
export type BondSeed = InstrumentSeed & { sector: string; isOfz: boolean };

export const bonds: BondSeed[] = [
  { secid: "SU26238RMFS4", board: "TQOB", name: "ОФЗ 26238", shortName: "ОФЗ 26238", sector: "Гособлигации", isOfz: true },
  { secid: "SU26243RMFS4", board: "TQOB", name: "ОФЗ 26243", shortName: "ОФЗ 26243", sector: "Гособлигации", isOfz: true },
  { secid: "SU26240RMFS0", board: "TQOB", name: "ОФЗ 26240", shortName: "ОФЗ 26240", sector: "Гособлигации", isOfz: true },
  { secid: "SU26207RMFS9", board: "TQOB", name: "ОФЗ 26207", shortName: "ОФЗ 26207", sector: "Гособлигации", isOfz: true },
  // Амортизируемая: номинал выплачивается частями
  { secid: "SU46020RMFS2", board: "TQOB", name: "ОФЗ 46020", shortName: "ОФЗ 46020", sector: "Гособлигации", isOfz: true },
];
