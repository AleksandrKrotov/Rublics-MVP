// ВРЕМЕННЫЙ список: 10 крупнейших компаний РФ по капитализации (ориентировочно).
// Заменить, когда команда объявит точный список.
// Размер лота, ISIN, цены и статус торгов подтягиваются из MOEX ISS при синхронизации —
// здесь их не задаём, чтобы не хранить устаревшие данные.

export type InstrumentSeed = {
  secid: string;
  board: string;
  name: string;
  shortName: string;
  sector: string;
};

export const instruments: InstrumentSeed[] = [
  { secid: "SBER", board: "TQBR", name: "Сбербанк", shortName: "Сбер", sector: "Финансы" },
  { secid: "ROSN", board: "TQBR", name: "Роснефть", shortName: "Роснефть", sector: "Нефть и газ" },
  { secid: "LKOH", board: "TQBR", name: "Лукойл", shortName: "Лукойл", sector: "Нефть и газ" },
  { secid: "GAZP", board: "TQBR", name: "Газпром", shortName: "Газпром", sector: "Нефть и газ" },
  { secid: "SIBN", board: "TQBR", name: "Газпром нефть", shortName: "Газпромнефть", sector: "Нефть и газ" },
  { secid: "NVTK", board: "TQBR", name: "Новатэк", shortName: "Новатэк", sector: "Нефть и газ" },
  { secid: "GMKN", board: "TQBR", name: "Норникель", shortName: "Норникель", sector: "Металлы и добыча" },
  { secid: "PLZL", board: "TQBR", name: "Полюс", shortName: "Полюс", sector: "Металлы и добыча" },
  { secid: "YDEX", board: "TQBR", name: "Яндекс", shortName: "Яндекс", sector: "IT" },
  { secid: "TATN", board: "TQBR", name: "Татнефть", shortName: "Татнефть", sector: "Нефть и газ" },
];

// Облигации: ОФЗ (режим TQOB). Номинал, НКД, купон и погашение — из ISS (worker), расписание выплат — bondization.
// Корпоративные облигации добавляются сюда же (board — режим торгов, например TQCB), без правок кода.
export type BondSeed = InstrumentSeed & { isOfz: boolean };

export const bonds: BondSeed[] = [
  { secid: "SU26238RMFS4", board: "TQOB", name: "ОФЗ 26238", shortName: "ОФЗ 26238", sector: "Гособлигации", isOfz: true },
  { secid: "SU26243RMFS4", board: "TQOB", name: "ОФЗ 26243", shortName: "ОФЗ 26243", sector: "Гособлигации", isOfz: true },
  { secid: "SU26240RMFS0", board: "TQOB", name: "ОФЗ 26240", shortName: "ОФЗ 26240", sector: "Гособлигации", isOfz: true },
  { secid: "SU26207RMFS9", board: "TQOB", name: "ОФЗ 26207", shortName: "ОФЗ 26207", sector: "Гособлигации", isOfz: true },
  // Амортизируемая: номинал выплачивается частями
  { secid: "SU46020RMFS2", board: "TQOB", name: "ОФЗ 46020", shortName: "ОФЗ 46020", sector: "Гособлигации", isOfz: true },
];
